"""Serve CHIRPS v3.0 RNL daily-aggregated monthly rainfall rasters and territory KPIs."""

from contextlib import asynccontextmanager
from functools import lru_cache
from io import BytesIO
import logging
import os
from pathlib import Path
import re

import duckdb
import numpy as np
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request, Response

from .access import fetch


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CHIRPS_DIR = REPO_ROOT / "data/lakehouse/bronze/chirps_v3/rnl"
DEFAULT_WATER_AGRI_RELEASE = REPO_ROOT / "data/lakehouse/gold/water_agriculture"
PERIOD_PATTERN = re.compile(r"^\d{4}-\d{2}(?:-\d{2})?$")
FILE_PATTERN = re.compile(r"chirps-v3\.0\.rnl\.(\d{4})\.(\d{2})\.(\d{2})\.tif$")

TERRITORY_NAMES: dict[str, str] = {
    "ma:01.051": "Al Hoceima",
    "ma:01.151": "Chefchaouen",
    "ma:01.227": "Fahs-Anjra",
    "ma:01.331": "Larache",
    "ma:01.405": "Ouezzane",
    "ma:01.511": "Tanger-Assilah",
    "ma:01.571": "Tétouan",
    "ma:01.573": "M'diq-Fnideq",
}
REGION_ID = "ma:01"

RAINFALL_BREAKS = [0.5, 5.0, 25.0, 60.0, 120.0]
# Transparent for <= 0.5 mm; 5-stop blue-teal-ice palette above 0.5 mm.
RAINFALL_COLORS = [
    (12, 74, 110, 130),
    (2, 132, 199, 175),
    (56, 189, 248, 205),
    (45, 212, 191, 225),
    (224, 242, 254, 245),
]

router = APIRouter(prefix="/api/chirps", tags=["chirps"])
logger = logging.getLogger(__name__)


def _normalize_period(period: str) -> str:
    if not PERIOD_PATTERN.match(period):
        raise HTTPException(status_code=422, detail="period_month must be YYYY-MM or YYYY-MM-01")
    return f"{period}-01" if len(period) == 7 else period


def _index_chirps_dir(chirps_dir: Path) -> dict[str, list[Path]]:
    months: dict[str, list[Path]] = {}
    if not chirps_dir.is_dir():
        return months
    for path in sorted(chirps_dir.glob("*/*.tif")):
        match = FILE_PATTERN.search(path.name)
        if not match:
            continue
        period_month = f"{match.group(1)}-{match.group(2)}-01"
        months.setdefault(period_month, []).append(path)
    return dict(sorted(months.items()))


def _compute_bounds(sample_path: Path) -> list[list[float]]:
    import rasterio
    from rasterio.warp import transform_bounds

    with rasterio.open(sample_path) as dataset:
        extent_3857 = transform_bounds(dataset.crs, "EPSG:3857", *dataset.bounds)
        west, south, east, north = transform_bounds("EPSG:3857", "EPSG:4326", *extent_3857)
    return [[float(south), float(west)], [float(north), float(east)]]


@lru_cache(maxsize=64)
def _monthly_grid(paths_key: tuple[str, ...]) -> tuple[np.ndarray, np.ndarray, tuple[float, float, float, float], object]:
    import rasterio

    total = None
    valid_mask = None
    crs = None
    bounds = None
    for file_path in paths_key:
        with rasterio.open(file_path) as dataset:
            arr = dataset.read(1)
            nodata = dataset.nodata if dataset.nodata is not None else -9999.0
            ok = np.isfinite(arr) & (arr != nodata) & (arr >= 0)
            if total is None:
                total = np.zeros_like(arr, dtype=np.float32)
                valid_mask = ok.copy()
                crs = dataset.crs
                bounds = tuple(dataset.bounds)
            total[ok] += arr[ok]
            valid_mask &= ok
    assert total is not None and valid_mask is not None and bounds is not None
    total[~valid_mask] = np.nan
    return total, valid_mask, bounds, crs


@lru_cache(maxsize=64)
def _render_overlay_png(paths_key: tuple[str, ...]) -> bytes:
    from PIL import Image
    from rasterio.enums import Resampling
    from rasterio.transform import from_bounds
    from rasterio.warp import calculate_default_transform, reproject, transform_bounds

    total, _, src_bounds, src_crs = _monthly_grid(paths_key)
    src_height, src_width = total.shape
    src_transform = from_bounds(*src_bounds, src_width, src_height)

    extent_3857 = transform_bounds(src_crs, "EPSG:3857", *src_bounds)
    _, dst_width, dst_height = calculate_default_transform(
        src_crs, "EPSG:3857", src_width, src_height, *src_bounds
    )
    # 4x nearest-neighbor keeps 0.05 deg cells crisp on Leaflet imageOverlay.
    scale_factor = 4
    out_w = max(1, dst_width * scale_factor)
    out_h = max(1, dst_height * scale_factor)
    pixels = np.full((out_h, out_w), np.nan, dtype=np.float32)
    reproject(
        source=total,
        destination=pixels,
        src_transform=src_transform,
        src_crs=src_crs,
        src_nodata=np.nan,
        dst_transform=from_bounds(*extent_3857, out_w, out_h),
        dst_crs="EPSG:3857",
        dst_nodata=np.nan,
        resampling=Resampling.nearest,
    )

    wet = np.isfinite(pixels) & (pixels > RAINFALL_BREAKS[0])
    rgba = np.zeros((*pixels.shape, 4), dtype=np.uint8)
    bins = np.digitize(pixels[wet], RAINFALL_BREAKS[1:])
    rgba[wet] = np.asarray(RAINFALL_COLORS, dtype=np.uint8)[bins]
    output = BytesIO()
    Image.fromarray(rgba).save(output, format="PNG")
    return output.getvalue()


@asynccontextmanager
async def chirps_lifespan(app: FastAPI):
    chirps_dir = Path(os.environ.get("TERRAPULSE_CHIRPS_DIR", DEFAULT_CHIRPS_DIR)).resolve()
    water_agri_dir = Path(os.environ.get("TERRAPULSE_WATER_AGRICULTURE_RELEASE", DEFAULT_WATER_AGRI_RELEASE)).resolve()
    app.state.chirps = None
    catalog = None
    try:
        months = _index_chirps_dir(chirps_dir)
        if not months:
            raise ValueError(f"No CHIRPS GeoTIFFs found at {chirps_dir}")
        first_file = next(iter(months.values()))[0]
        bounds = _compute_bounds(first_file)
        periods = list(months.keys())

        kpi_path = water_agri_dir / "fact_kpi.parquet"
        if kpi_path.is_file():
            catalog = duckdb.connect()
            escaped = kpi_path.as_posix().replace("'", "''")
            catalog.execute(
                f"""
                CREATE TABLE chirps_kpi AS
                SELECT
                    geo_id,
                    strftime(period_start, '%Y-%m-%d') AS period_month,
                    kpi_id,
                    value
                FROM read_parquet('{escaped}')
                WHERE source_id = 'chirps_v3_rnl'
                  AND frequency = 'monthly'
                  AND kpi_id IN ('CLI_RAINFALL_MM', 'CLI_RAIN_ANOMALY_PCT', 'CLI_SPI_3')
                  AND (geo_id = 'ma:01' OR (geo_id LIKE 'ma:01.%' AND length(geo_id) <= 9))
                """
            )
        metadata = {
            "source": "CHIRPS v3.0 RNL (0.05° / ~5 km)",
            "unit": "mm",
            "observation_type": "satellite_estimate",
            "is_official": False,
            "period_start": periods[0],
            "period_end": periods[-1],
            "available_periods": periods,
            "bounds": bounds,
            "scale": {
                "min": 0.0,
                "max": 200.0,
                "breaks": RAINFALL_BREAKS,
                "unit": "mm",
            },
        }
        app.state.chirps = (months, catalog, metadata)
    except (OSError, ValueError, duckdb.Error):
        if catalog is not None:
            catalog.close()
        logger.exception("Could not initialize CHIRPS layer from %s", chirps_dir)
    try:
        yield
    finally:
        if app.state.chirps is not None and app.state.chirps[1] is not None:
            app.state.chirps[1].close()


def _opened(request: Request):
    state = getattr(request.app.state, "chirps", None)
    if state is None:
        raise HTTPException(status_code=503, detail="CHIRPS rainfall release is unavailable")
    return state


def _paths_for_month(months: dict[str, list[Path]], period_month: str | None) -> tuple[str, tuple[str, ...]]:
    periods = list(months.keys())
    target = periods[-1] if period_month is None else _normalize_period(period_month)
    files = months.get(target)
    if not files:
        raise HTTPException(status_code=404, detail=f"No CHIRPS rainfall data for {target}")
    return target, tuple(str(p) for p in files)


@router.get("/monthly")
def monthly(
    request: Request,
    period_month: str | None = Query(None, description="Month as YYYY-MM or YYYY-MM-01. Defaults to latest."),
):
    """Monthly CHIRPS v3 rainfall grid stats, overlay URL, and territory rollups."""
    months, catalog, metadata = _opened(request)
    target, paths_key = _paths_for_month(months, period_month)
    total, valid_mask, _, _ = _monthly_grid(paths_key)
    valid_vals = total[valid_mask]
    grid_stats = {
        "day_count": len(paths_key),
        "valid_pixels": int(valid_mask.sum()),
        "min_mm": float(valid_vals.min()) if valid_vals.size else None,
        "max_mm": float(valid_vals.max()) if valid_vals.size else None,
        "mean_mm": float(valid_vals.mean()) if valid_vals.size else None,
    }

    regional_summary = {
        "rainfall_mm": grid_stats["mean_mm"],
        "anomaly_pct": None,
        "spi_3": None,
    }
    territories: list[dict] = []

    if catalog is not None:
        rows = fetch(
            catalog,
            """
            SELECT
                geo_id,
                MAX(CASE WHEN kpi_id = 'CLI_RAINFALL_MM' THEN value END) AS rainfall_mm,
                MAX(CASE WHEN kpi_id = 'CLI_RAIN_ANOMALY_PCT' THEN value END) AS anomaly_pct,
                MAX(CASE WHEN kpi_id = 'CLI_SPI_3' THEN value END) AS spi_3
            FROM chirps_kpi
            WHERE period_month = ?
            GROUP BY geo_id
            ORDER BY geo_id
            """,
            [target],
        )
        by_geo = {row["geo_id"]: row for row in rows}
        if REGION_ID in by_geo:
            regional_summary = {
                "rainfall_mm": by_geo[REGION_ID]["rainfall_mm"],
                "anomaly_pct": by_geo[REGION_ID]["anomaly_pct"],
                "spi_3": by_geo[REGION_ID]["spi_3"],
            }
        for geo_id, name in TERRITORY_NAMES.items():
            kpi_row = by_geo.get(geo_id, {})
            territories.append(
                {
                    "geo_id": geo_id,
                    "name": name,
                    "rainfall_mm": kpi_row.get("rainfall_mm"),
                    "anomaly_pct": kpi_row.get("anomaly_pct"),
                    "spi_3": kpi_row.get("spi_3"),
                }
            )
    else:
        for geo_id, name in TERRITORY_NAMES.items():
            territories.append(
                {
                    "geo_id": geo_id,
                    "name": name,
                    "rainfall_mm": None,
                    "anomaly_pct": None,
                    "spi_3": None,
                }
            )

    return {
        **metadata,
        "period_month": target,
        "overlay_url": f"/api/chirps/overlay.png?period_month={target}",
        "grid_stats": grid_stats,
        "regional_summary": regional_summary,
        "territories": territories,
    }


@router.get("/overlay.png")
def overlay(
    request: Request,
    period_month: str | None = Query(None, description="Month as YYYY-MM or YYYY-MM-01. Defaults to latest."),
):
    """Web Mercator PNG overlay of monthly accumulated CHIRPS v3 rainfall."""
    months, _, _ = _opened(request)
    _, paths_key = _paths_for_month(months, period_month)
    png_bytes = _render_overlay_png(paths_key)
    return Response(
        png_bytes,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/series")
def series(
    request: Request,
    geo_id: str = Query(REGION_ID, description="Region (ma:01) or territory geo_id (e.g. ma:01.511)."),
    start_month: str | None = Query(None, description="Optional inclusive start month (YYYY-MM or YYYY-MM-01)."),
    end_month: str | None = Query(None, description="Optional inclusive end month (YYYY-MM or YYYY-MM-01)."),
):
    """Monthly CHIRPS rainfall, 1991-2020 anomaly %, and SPI-3 series for one territory."""
    _, catalog, metadata = _opened(request)
    if geo_id != REGION_ID and geo_id not in TERRITORY_NAMES:
        raise HTTPException(status_code=404, detail=f"Unknown territory geo_id: {geo_id}")
    if catalog is None:
        raise HTTPException(status_code=503, detail="CHIRPS territory KPI table is unavailable")

    conditions = ["geo_id = ?"]
    params: list[str] = [geo_id]
    if start_month is not None:
        conditions.append("period_month >= ?")
        params.append(_normalize_period(start_month))
    if end_month is not None:
        conditions.append("period_month <= ?")
        params.append(_normalize_period(end_month))

    rows = fetch(
        catalog,
        f"""
        SELECT
            period_month,
            MAX(CASE WHEN kpi_id = 'CLI_RAINFALL_MM' THEN value END) AS rainfall_mm,
            MAX(CASE WHEN kpi_id = 'CLI_RAIN_ANOMALY_PCT' THEN value END) AS anomaly_pct,
            MAX(CASE WHEN kpi_id = 'CLI_SPI_3' THEN value END) AS spi_3
        FROM chirps_kpi
        WHERE {' AND '.join(conditions)}
        GROUP BY period_month
        ORDER BY period_month
        """,
        params,
    )
    return {
        "source": metadata["source"],
        "unit": metadata["unit"],
        "observation_type": metadata["observation_type"],
        "is_official": metadata["is_official"],
        "territory": {
            "geo_id": geo_id,
            "name": "Tanger-Tétouan-Al Hoceïma" if geo_id == REGION_ID else TERRITORY_NAMES[geo_id],
        },
        "series": rows,
    }
