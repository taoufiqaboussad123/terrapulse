"""Serve monthly NASA Black Marble / World Bank Space2Stats nightlights data for TTA territories."""

from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import re

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request

from .access import fetch


DEFAULT_RELEASE = Path(__file__).resolve().parents[1] / "data/lakehouse/gold/nightlights_analytics"
QUALITY_THRESHOLD = 0.80
SCALE_BREAKS = [0.5, 1.5, 3.5, 7.5]
PERIOD_PATTERN = re.compile(r"^\d{4}-\d{2}(?:-\d{2})?$")

TERRITORY_CROSSWALK: dict[str, tuple[str, str]] = {
    "TTA-AH": ("ma:01.051", "Al Hoceima"),
    "TTA-CH": ("ma:01.151", "Chefchaouen"),
    "TTA-FA": ("ma:01.227", "Fahs-Anjra"),
    "TTA-LA": ("ma:01.331", "Larache"),
    "TTA-MF": ("ma:01.573", "M'diq-Fnideq"),
    "TTA-OU": ("ma:01.405", "Ouezzane"),
    "TTA-TA": ("ma:01.511", "Tanger-Assilah"),
    "TTA-TE": ("ma:01.571", "Tétouan"),
}
GEO_TO_TERRITORY = {geo_id: tid for tid, (geo_id, _) in TERRITORY_CROSSWALK.items()}

router = APIRouter(prefix="/api/nightlights", tags=["nightlights"])
logger = logging.getLogger(__name__)


def _enrich_row(row: dict) -> dict:
    tid = row["territory_id"]
    geo_id, name = TERRITORY_CROSSWALK.get(tid, (None, tid))
    return {"geo_id": geo_id, "name": name, **row}


def _resolve_territory_id(identifier: str) -> str:
    if identifier in TERRITORY_CROSSWALK:
        return identifier
    if identifier in GEO_TO_TERRITORY:
        return GEO_TO_TERRITORY[identifier]
    raise HTTPException(status_code=404, detail=f"Unknown territory identifier: {identifier}")


def _normalize_period(period: str) -> str:
    if not PERIOD_PATTERN.match(period):
        raise HTTPException(status_code=422, detail="period_month must be YYYY-MM or YYYY-MM-01")
    return f"{period}-01" if len(period) == 7 else period


@asynccontextmanager
async def nightlights_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_NIGHTLIGHTS_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.nightlights = None
    catalog = duckdb.connect()
    try:
        for table in ("fact_monthly_nightlights", "quality_summary_by_territory"):
            path = (release / f"{table}.parquet").as_posix().replace("'", "''")
            catalog.execute(f"CREATE TABLE {table} AS SELECT * FROM read_parquet('{path}')")
        periods = [
            row[0]
            for row in catalog.execute(
                "SELECT DISTINCT period_month FROM fact_monthly_nightlights ORDER BY period_month"
            ).fetchall()
        ]
        if not periods:
            raise ValueError("fact_monthly_nightlights is empty")
        stats = catalog.execute(
            "SELECT MIN(ntl_mean), MAX(ntl_mean) FROM fact_monthly_nightlights"
        ).fetchone()
        valid_row = catalog.execute(
            """
            SELECT period_month
            FROM fact_monthly_nightlights
            GROUP BY period_month
            HAVING COUNT(*) FILTER (WHERE quality_screen) = COUNT(*)
            ORDER BY period_month DESC
            LIMIT 1
            """
        ).fetchone()
        if valid_row is None:
            valid_row = catalog.execute(
                """
                SELECT period_month
                FROM fact_monthly_nightlights
                WHERE quality_screen
                ORDER BY period_month DESC
                LIMIT 1
                """
            ).fetchone()
        meta_row = catalog.execute(
            "SELECT source_name, source_unit, geometry_status FROM fact_monthly_nightlights LIMIT 1"
        ).fetchone()
        metadata = {
            "source": meta_row[0],
            "source_unit": meta_row[1],
            "unit": "nW/cm2/sr",
            "geometry_status": meta_row[2],
            "observation_type": "derived",
            "is_official": False,
            "quality_threshold": QUALITY_THRESHOLD,
            "period_start": periods[0],
            "period_end": periods[-1],
            "latest_valid_period": valid_row[0] if valid_row else periods[-1],
            "available_periods": periods,
            "scale": {
                "min": float(stats[0]),
                "max": float(stats[1]),
                "breaks": SCALE_BREAKS,
                "unit": "nW/cm2/sr",
            },
        }
        app.state.nightlights = (catalog, metadata)
    except (OSError, ValueError, duckdb.Error):
        catalog.close()
        logger.exception("Could not load the nightlights release at %s", release)
    try:
        yield
    finally:
        if app.state.nightlights is not None:
            app.state.nightlights[0].close()


def _opened(request: Request):
    state = getattr(request.app.state, "nightlights", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Nightlights release is unavailable")
    return state


@router.get("/summary")
def summary(request: Request):
    """Quality summary and latest month snapshot for all 8 TTA territories."""
    catalog, metadata = _opened(request)
    latest = metadata["period_end"]
    rows = fetch(
        catalog,
        """
        SELECT
            q.territory_id,
            f.wb_adm2_code,
            q.observations,
            q.accepted,
            q.rejected,
            q.mean_good_share,
            f.period_month AS latest_period_month,
            f.ntl_mean AS latest_ntl_mean,
            f.ntl_mean_screened AS latest_ntl_mean_screened,
            f.quality_screen AS latest_quality_screen,
            f.ntl_quality_prop_0_good AS latest_good_share,
            f.ntl_3m_trailing_mean AS latest_ntl_3m_trailing_mean,
            f.ntl_yoy_diff AS latest_ntl_yoy_diff,
            f.ntl_screened_yoy_diff AS latest_ntl_screened_yoy_diff
        FROM quality_summary_by_territory q
        JOIN fact_monthly_nightlights f
          ON f.territory_id = q.territory_id AND f.period_month = ?
        ORDER BY q.territory_id
        """,
        [latest],
    )
    return {
        **metadata,
        "territories": [_enrich_row(row) for row in rows],
    }


@router.get("/monthly")
def monthly(
    request: Request,
    period_month: str | None = Query(None, description="Month as YYYY-MM, YYYY-MM-01, or 'latest_valid'. Defaults to latest."),
    geo_id: str | None = Query(None, description="Optional territory geo_id (e.g. ma:01.511) or territory_id (e.g. TTA-TA)."),
):
    """Monthly nightlight radiance and quality metrics per territory for a given calendar month."""
    catalog, metadata = _opened(request)
    if period_month is None:
        target_period = metadata["period_end"]
    elif period_month == "latest_valid":
        target_period = metadata["latest_valid_period"]
    else:
        target_period = _normalize_period(period_month)
    if target_period not in metadata["available_periods"]:
        raise HTTPException(status_code=404, detail=f"No nightlights data for {target_period}")

    conditions = ["period_month = ?"]
    params: list[str] = [target_period]
    if geo_id is not None:
        conditions.append("territory_id = ?")
        params.append(_resolve_territory_id(geo_id))

    rows = fetch(
        catalog,
        f"""
        SELECT
            territory_id,
            wb_adm2_code,
            period_month,
            year,
            month,
            ntl_mean,
            ntl_mean_screened,
            quality_screen,
            ntl_quality_prop_0_good,
            ntl_yoy_diff,
            ntl_3m_trailing_mean,
            ntl_screened_yoy_diff,
            CAST(source_available_at AS VARCHAR) AS source_available_at,
            geometry_status,
            source_name,
            source_unit
        FROM fact_monthly_nightlights
        WHERE {' AND '.join(conditions)}
        ORDER BY territory_id
        """,
        params,
    )
    regional = fetch(
        catalog,
        """
        SELECT
            COUNT(*)::INTEGER AS territory_count,
            COUNT(*) FILTER (WHERE quality_screen)::INTEGER AS accepted_count,
            COUNT(*) FILTER (WHERE NOT quality_screen)::INTEGER AS rejected_count,
            AVG(ntl_quality_prop_0_good) AS mean_good_share,
            AVG(ntl_mean) AS mean_unscreened_radiance,
            AVG(ntl_mean_screened) AS mean_screened_radiance
        FROM fact_monthly_nightlights
        WHERE period_month = ?
        """,
        [target_period],
    )[0]
    return {
        **metadata,
        "period_month": target_period,
        "regional_summary": regional,
        "territories": [_enrich_row(row) for row in rows],
    }


@router.get("/series")
def series(
    request: Request,
    geo_id: str = Query(..., description="Territory geo_id (e.g. ma:01.511) or territory_id (e.g. TTA-TA)."),
    start_month: str | None = Query(None, description="Optional inclusive start month (YYYY-MM or YYYY-MM-01)."),
    end_month: str | None = Query(None, description="Optional inclusive end month (YYYY-MM or YYYY-MM-01)."),
):
    """Full monthly nightlights time series and quality summary for one territory."""
    catalog, metadata = _opened(request)
    tid = _resolve_territory_id(geo_id)
    conditions = ["territory_id = ?"]
    params: list[str] = [tid]
    if start_month is not None:
        conditions.append("period_month >= ?")
        params.append(_normalize_period(start_month))
    if end_month is not None:
        conditions.append("period_month <= ?")
        params.append(_normalize_period(end_month))

    quality_rows = fetch(
        catalog,
        "SELECT territory_id, observations, accepted, rejected, mean_good_share FROM quality_summary_by_territory WHERE territory_id = ?",
        [tid],
    )
    rows = fetch(
        catalog,
        f"""
        SELECT
            period_month,
            year,
            month,
            ntl_mean,
            ntl_mean_screened,
            quality_screen,
            ntl_quality_prop_0_good,
            ntl_yoy_diff,
            ntl_3m_trailing_mean,
            ntl_screened_yoy_diff,
            CAST(source_available_at AS VARCHAR) AS source_available_at
        FROM fact_monthly_nightlights
        WHERE {' AND '.join(conditions)}
        ORDER BY period_month
        """,
        params,
    )
    wb_code = fetch(
        catalog,
        "SELECT DISTINCT wb_adm2_code FROM fact_monthly_nightlights WHERE territory_id = ? LIMIT 1",
        [tid],
    )[0]["wb_adm2_code"]
    territory_info = {
        **_enrich_row(quality_rows[0]),
        "wb_adm2_code": wb_code,
    }
    return {
        **metadata,
        "territory": territory_info,
        "series": rows,
    }
