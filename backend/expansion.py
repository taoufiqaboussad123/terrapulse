"""Serve the Gold urban expansion analytics (GHSL 1975-2030) for map layers and time series."""

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from shapely import from_wkb, to_geojson

from .access import clean, fetch


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/gold/urban_expansion"
TABLES = {
    "commune_expansion_indicators": "commune_expansion_indicators.geoparquet",
    "commune_expansion_series": "commune_expansion_series.parquet",
    "territory_expansion_indicators": "territory_expansion_indicators.parquet",
    "territory_expansion_series": "territory_expansion_series.parquet",
    "expansion_grid_1km": "expansion_grid_1km.parquet",
}
GRID_METRICS = ("first_built_year", "built_share_pct_1975", "built_share_pct_2000", "built_share_pct_2020", "built_share_pct_2030",
                "built_gain_pct_points_2000_2020", "population_2000", "population_2025", "population_change_2000_2025",
                "mean_building_height_m_2020", "smod_1975", "smod_2020", "turned_urban_1975_2020")
router = APIRouter(prefix="/api/expansion", tags=["expansion"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def expansion_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_URBAN_EXPANSION_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.expansion = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("CREATE SCHEMA release_input")
            for table, file in TABLES.items():
                path = (release / file).as_posix().replace("'", "''")
                catalog.execute(f"CREATE VIEW release_input.{table} AS SELECT * FROM read_parquet('{path}')")
            catalog.execute((DATA / "sql/views/expansion/urban_expansion.sql").read_text(encoding="utf-8"))
            manifest = json.loads((release / "manifest.json").read_text(encoding="utf-8"))
            columns = [row[0] for row in catalog.execute("DESCRIBE expansion.commune_indicators").fetchall()]
            vintages = catalog.execute("SELECT DISTINCT geography_vintage FROM expansion.commune_indicators").fetchall()
            if len(vintages) != 1 or not vintages[0][0]:
                raise ValueError("Expected one urban expansion geography vintage")
            app.state.expansion = (catalog, manifest, columns, vintages[0][0])
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the urban expansion analytics at %s", release)
        yield


def opened(request: Request):
    state = getattr(request.app.state, "expansion", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Urban expansion analytics are unavailable")
    return state


def envelope(manifest, vintage, **extra):
    return {"method_version": manifest["method_version"], "status": manifest["status"], "source": manifest["source"],
            "projected_epochs": manifest["projected_epochs"], "geography_vintage": vintage, **extra}


@router.get("/communes")
def communes(
    request: Request, province_geo_id: str | None = None, geography_vintage: str | None = None,
    indicators: str | None = Query(None, description="Comma-separated indicator names. Default: all."), geometry: bool = True,
):
    """Commune expansion indicators as GeoJSON polygons (or plain rows with geometry=false)."""
    catalog, manifest, columns, vintage = opened(request)
    if geography_vintage is not None and geography_vintage != vintage:
        raise HTTPException(status_code=409, detail="Urban expansion geography vintage differs from the map")
    base = ["geo_id", "name", "name_ar", "commune_type", "province_geo_id", "province_name", "expansion_profile"]
    wanted = [c for c in columns if c not in ("geometry", "geography_vintage", "method_version")]
    if indicators:
        asked = [item.strip() for item in indicators.split(",") if item.strip()]
        unknown = sorted(set(asked) - set(columns))
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown indicators: {', '.join(unknown)}")
        wanted = list(dict.fromkeys(base + asked))
    select = ", ".join(f'"{c}"' for c in wanted) + (", geometry" if geometry else "")
    where = "WHERE province_geo_id = ?" if province_geo_id else ""
    rows = fetch(catalog, f"SELECT {select} FROM expansion.commune_indicators {where} ORDER BY geo_id", [province_geo_id] if province_geo_id else [])
    if not geometry:
        return envelope(manifest, vintage, total_records=len(rows), communes=rows)
    features = [{"type": "Feature", "id": row["geo_id"],
                 "geometry": json.loads(to_geojson(from_wkb(bytes(row.pop("geometry"))))), "properties": row} for row in rows]
    return JSONResponse(envelope(manifest, vintage, type="FeatureCollection", total_records=len(features), features=features),
                        media_type="application/geo+json", headers={"Cache-Control": "public, max-age=300"})


@router.get("/territories")
def territories(request: Request, geo_type: str | None = Query(None, pattern="^(province|region)$")):
    """Province, prefecture and region expansion indicators."""
    catalog, manifest, _, vintage = opened(request)
    where = "WHERE geo_type = ?" if geo_type else ""
    rows = fetch(catalog, f"SELECT * FROM expansion.territory_indicators {where} ORDER BY geo_type DESC, geo_id", [geo_type] if geo_type else [])
    return envelope(manifest, vintage, total_records=len(rows), territories=rows)


@router.get("/series")
def series(request: Request, geo_id: str = "ma:01"):
    """Built-up surface, volume, population and urban cells by epoch for one commune, province or the region."""
    catalog, manifest, _, vintage = opened(request)
    rows = fetch(catalog, """
        SELECT geo_id, name, year, is_projection, built_surface_km2, built_volume_mm3, population,
               mean_building_height_m, built_m2_per_capita, urban_cells, urban_centre_cells, urban_cells_share_pct, cells
        FROM expansion.series WHERE geo_id = ? ORDER BY year
    """, [geo_id])
    if not rows:
        raise HTTPException(status_code=404, detail="No expansion series for this geo_id")
    return envelope(manifest, vintage, geo_id=geo_id, name=rows[0]["name"], total_records=len(rows), series=rows)


@router.get("/grid")
def grid(request: Request, commune_geo_id: str | None = None):
    """1 km GHSL cells as compact rows: bounding box, epoch of first building, built-up share, population, urban class."""
    catalog, manifest, _, vintage = opened(request)
    where, params = ("WHERE commune_geo_id = ?", [commune_geo_id]) if commune_geo_id else ("", [])
    metrics = ", ".join(f'round("{m}", 2) AS "{m}"' if not m.startswith(("smod", "turned", "first")) else f'"{m}"' for m in GRID_METRICS)
    with catalog.cursor() as cursor:
        cursor.execute(f"""
            SELECT round(lon_min, 5) AS lon_min, round(lat_min, 5) AS lat_min, round(lon_max, 5) AS lon_max,
                   round(lat_max, 5) AS lat_max, commune_geo_id, {metrics}
            FROM expansion.grid_1km {where}
        """, params)
        columns = [column[0] for column in cursor.description]
        rows = [[clean(value) for value in row] for row in cursor.fetchall()]
    return JSONResponse(envelope(manifest, vintage, cell_size_m=1000, smod_labels=manifest["assumptions"]["smod_labels"],
                                 cell_built_threshold_m2=manifest["assumptions"]["cell_built_threshold_m2"],
                                 total_records=len(rows), columns=columns, rows=rows),
                        headers={"Cache-Control": "public, max-age=300"})
