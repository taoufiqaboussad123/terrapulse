"""Serve the Gold water and agriculture facts: indicators, maps, series, dam stock, simulated flow and source health."""

from contextlib import asynccontextmanager
import csv
from datetime import date
import io
import json
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from shapely import from_wkb, to_geojson

from .access import clean, fetch


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/gold/water_agriculture"
TABLES = ("dim_territory", "dim_indicator", "fact_discharge_daily", "fact_water_stock", "fact_source_health")
# The release holds 1.5 million values. Only the columns that differ between rows are kept in memory.
KPI_SQL = """CREATE TABLE release_input.fact_kpi AS
    SELECT kpi_id::VARCHAR AS kpi_id, geo_id::VARCHAR AS geo_id, period_start::DATE AS period_start, period_end::DATE AS period_end,
           frequency, category, source_id, mask_id, value, coverage, quality_status, maturity, observation_type
    FROM read_parquet('{path}') WHERE is_current ORDER BY kpi_id, geo_id, period_start"""
DAILY_COLUMNS = ("rain_mm", "rain_30d_mm", "dry_spell_days", "peak_30min_mmh", "peak_1h_mm", "peak_3h_mm", "peak_6h_mm", "peak_24h_mm",
                 "t_mean_c", "t_min_c", "t_max_c", "vpd_kpa", "soil_0_100cm_percentile")
LEVELS = "^(region|province|commune|basin|river_point)$"
IDENTIFIER = "^[A-Za-z0-9_]+$"
FORMATS = "^(json|csv)$"
HEADERS = {"Cache-Control": "public, max-age=300"}
VALUE_COLUMNS = "period_start, period_end, frequency, category, source_id, mask_id, value, coverage, quality_status, maturity, observation_type"
router = APIRouter(prefix="/api/water-agriculture", tags=["water and agriculture"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def water_agriculture_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_WATER_AGRICULTURE_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.water_agriculture = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("SET enable_geoparquet_conversion = false")
            catalog.execute("CREATE SCHEMA release_input")
            for table in TABLES:
                path = (release / f"{table}.parquet").as_posix().replace("'", "''")
                # Loaded in memory, so rebuilding the files does not break a running API.
                catalog.execute(f"CREATE TABLE release_input.{table} AS SELECT * FROM read_parquet('{path}')")
            catalog.execute(KPI_SQL.format(path=(release / "fact_kpi.parquet").as_posix().replace("'", "''")))
            catalog.execute((DATA / "sql/views/water_agriculture/water_agriculture.sql").read_text(encoding="utf-8"))
            manifest = json.loads((release / "manifest.json").read_text(encoding="utf-8"))
            geometry = (release / "geo_hydrology.geoparquet").as_posix().replace("'", "''")
            manifest["hydrology"] = [
                {"type": "Feature", "id": geo_id, "geometry": json.loads(to_geojson(from_wkb(bytes(shape)).simplify(0.002))),
                 "properties": {"geo_id": geo_id, "match_status": match}}
                for geo_id, match, shape in
                catalog.execute(f"SELECT geo_id, match_status, geometry FROM read_parquet('{geometry}')").fetchall()]
            # 138 MB kept outside Git: read from disk when present, and every other endpoint works without it.
            daily = release / "fact_hydroclimate_daily"
            manifest["daily"] = daily if any(daily.glob("year=*/*.parquet")) else None
            app.state.water_agriculture = (catalog, manifest)
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the water and agriculture release at %s", release)
        yield


def opened(request: Request):
    state = getattr(request.app.state, "water_agriculture", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Water and agriculture release is unavailable")
    return state


def envelope(manifest, **extra):
    return {**{key: manifest[key] for key in ("method_version", "status", "geography_vintage", "basin_vintage", "run_id")}, **extra}


def iso(rows):
    """DuckDB dates to ISO text: JSONResponse does not convert them."""
    return [{key: value.isoformat() if isinstance(value, date) else value for key, value in row.items()} for row in rows]


def table(rows, name):
    out = io.StringIO()
    if rows:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    # The byte order mark lets Excel read the accents.
    return Response("﻿" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})


def indicator(catalog, kpi_id):
    rows = fetch(catalog, "SELECT * EXCLUDE (method_version) FROM release_input.dim_indicator WHERE kpi_id = ?", [kpi_id])
    if not rows:
        raise HTTPException(status_code=404, detail=f"Unknown indicator {kpi_id}")
    return rows[0]


def territory(catalog, geo_id):
    rows = fetch(catalog, "SELECT * FROM water.territories WHERE geo_id = ?", [geo_id])
    if not rows:
        raise HTTPException(status_code=404, detail=f"Unknown territory {geo_id}")
    return rows[0]


def conditions(**filters):
    """SQL and parameters for the filters that are set."""
    used = {column: value for column, value in filters.items() if value is not None}
    return "".join(f" AND {column} = ?" for column in used), list(used.values())


@router.get("/indicators")
def indicators(request: Request):
    """Definition of each indicator and the levels, sources, masks, categories and periods it is published for."""
    catalog, manifest = opened(request)
    rows = fetch(catalog, """
        SELECT i.* EXCLUDE (method_version), a.* EXCLUDE (kpi_id)
        FROM release_input.dim_indicator i LEFT JOIN (
            SELECT kpi_id, list_sort(list(DISTINCT level)) AS levels, list_sort(list(DISTINCT frequency)) AS frequencies,
                   list_sort(list(DISTINCT source_id)) AS sources, list_sort(list(DISTINCT mask_id)) AS masks,
                   list_sort(list(DISTINCT category)) AS categories, min(period_start)::VARCHAR AS first_period_start,
                   max(period_end)::VARCHAR AS last_period_end
            FROM water.kpi JOIN water.territories USING (geo_id) WHERE value IS NOT NULL GROUP BY kpi_id) a USING (kpi_id)
        ORDER BY i.kpi_id""")
    return JSONResponse(envelope(manifest, rules=manifest["rules"], not_built=manifest["not_built"], withheld=manifest["withheld"],
                                 total_records=len(rows), indicators=rows), headers=HEADERS)


@router.get("/territories")
def territories(request: Request, level: str | None = Query(None, pattern=LEVELS)):
    """Region, provinces, communes, river basins and simulated flow points."""
    catalog, manifest = opened(request)
    where, params = conditions(level=level)
    rows = fetch(catalog, f"SELECT * FROM water.territories WHERE true{where} ORDER BY level, share_in_region * area_km2 DESC, name_fr", params)
    return JSONResponse(envelope(manifest, total_records=len(rows), territories=rows), headers=HEADERS)


@router.get("/hydrology")
def hydrology(request: Request, level: str = Query("basin", pattern="^(basin|river_point)$")):
    """Outlines of the level 8 river basins, or the simulated flow points, as GeoJSON."""
    catalog, manifest = opened(request)
    known = {row["geo_id"]: row for row in fetch(catalog, "SELECT * FROM water.territories WHERE level = ?", [level])}
    features = [{**feature, "properties": {**feature["properties"], **known[feature["id"]], "name": known[feature["id"]]["name_fr"]}}
                for feature in manifest["hydrology"] if feature["id"] in known]
    return JSONResponse(envelope(manifest, type="FeatureCollection", total_records=len(features), features=features),
                        media_type="application/geo+json", headers=HEADERS)


@router.get("/latest")
def latest(request: Request, geo_id: str, as_of: date | None = None):
    """Last value of every indicator for one territory. With as_of, the last period that had ended by that day.

    Each value keeps its own period. age_days counts from the end of that period to as_of, or to today.
    """
    catalog, manifest = opened(request)
    place = territory(catalog, geo_id)
    rows = fetch(catalog, """
        SELECT k.* EXCLUDE (geo_id), i.label_fr, i.unit, i.baseline,
               date_diff('day', period_end, coalesce(?::DATE, current_date)) AS age_days
        FROM water.kpi k JOIN release_input.dim_indicator i USING (kpi_id)
        WHERE geo_id = ? AND value IS NOT NULL AND period_end <= coalesce(?::DATE, current_date)
        QUALIFY row_number() OVER (PARTITION BY k.kpi_id, frequency, category, source_id, mask_id ORDER BY period_end DESC) = 1
        ORDER BY k.kpi_id, frequency, category, source_id, mask_id""", [as_of, geo_id, as_of])
    return envelope(manifest, territory=place, as_of=as_of, total_records=len(rows), values=rows)


@router.get("/map")
def map_values(request: Request, kpi_id: str = Query(pattern=IDENTIFIER), level: str = Query("province", pattern=LEVELS),
               period_end: date | None = None, as_of: date | None = None, frequency: str | None = Query(None, pattern=IDENTIFIER),
               category: str | None = None, source_id: str | None = Query(None, pattern=IDENTIFIER),
               mask_id: str = Query("all_land", pattern=IDENTIFIER), format: str = Query("json", pattern=FORMATS)):
    """One indicator for every territory of a level, for one period: the last one with a value unless period_end is given.

    Periods are named by their end, because every campaign-to-date period starts on 1 September.
    Territories without a value are listed with a null value. Filters must leave one series; otherwise the answer is 422.
    """
    catalog, manifest = opened(request)
    definition = indicator(catalog, kpi_id)
    where, params = conditions(level=level, kpi_id=kpi_id, mask_id=mask_id, frequency=frequency, category=category, source_id=source_id)
    series = "FROM water.kpi JOIN water.territories USING (geo_id) WHERE true" + where
    found = fetch(catalog, f"SELECT DISTINCT frequency, category, source_id {series} ORDER BY ALL", params)
    if len(found) > 1:
        raise HTTPException(status_code=422, detail={"message": "Choose one frequency, category and source", "available": found})
    periods = fetch(catalog, f"""SELECT period_start, period_end, count(value) AS territories {series}
                                 GROUP BY ALL HAVING count(value) > 0 ORDER BY period_end""", params)
    usable = [row for row in periods if (row["period_end"] == period_end if period_end else as_of is None or row["period_end"] <= as_of)]
    shown = usable[-1] if usable else None
    if period_end and shown is None:
        raise HTTPException(status_code=404, detail=f"No value of {kpi_id} for a period ending on {period_end}")
    rows = fetch(catalog, f"""
        SELECT t.geo_id, t.name_fr, t.parent_geo_id, t.climate_support, k.value, k.coverage, k.quality_status, k.maturity
        FROM water.territories t LEFT JOIN (SELECT geo_id, value, coverage, quality_status, maturity {series} AND period_end = ?) k USING (geo_id)
        WHERE t.level = ? ORDER BY k.value DESC NULLS LAST, t.name_fr""",
                 [*params, shown and shown["period_end"], level])
    chosen = {**(found[0] if found else {"frequency": None, "category": None, "source_id": None}), "mask_id": mask_id}
    if format == "csv":
        return table([{"kpi_id": kpi_id, **row, "unit": definition["unit"], "period_start": shown and shown["period_start"],
                       "period_end": shown and shown["period_end"], **chosen} for row in rows], f"{kpi_id}_{level}")
    return envelope(manifest, indicator=definition, level=level, **chosen, period_start=shown and shown["period_start"],
                    period_end=shown and shown["period_end"], periods=[{"start": row["period_start"], "end": row["period_end"]} for row in periods],
                    total_records=len(rows), missing_records=sum(row["value"] is None for row in rows), values=rows)


@router.get("/series")
def series(request: Request, geo_id: str, kpi_id: str = Query(description="One or more identifiers, separated by commas",
                                                              pattern=r"^[A-Za-z0-9_]+(,[A-Za-z0-9_]+){0,11}$"),
           start: date | None = None, end: date | None = None, frequency: str | None = Query(None, pattern=IDENTIFIER),
           source_id: str | None = Query(None, pattern=IDENTIFIER), mask_id: str | None = Query(None, pattern=IDENTIFIER),
           format: str = Query("json", pattern=FORMATS)):
    """Full history of some indicators for one territory. Missing periods stay in the series with a null value."""
    catalog, manifest = opened(request)
    place = territory(catalog, geo_id)
    ids = kpi_id.split(",")
    definitions = [indicator(catalog, item) for item in ids]
    where, params = conditions(frequency=frequency, source_id=source_id, mask_id=mask_id)
    rows = fetch(catalog, f"""
        SELECT kpi_id, {VALUE_COLUMNS} FROM water.kpi
        WHERE geo_id = ? AND kpi_id IN ({', '.join('?' * len(ids))}){where}
          AND period_start >= coalesce(?::DATE, period_start) AND period_end <= coalesce(?::DATE, period_end)
        ORDER BY kpi_id, frequency, category, source_id, mask_id, period_end""", [geo_id, *ids, *params, start, end])
    if format == "csv":
        units = {item["kpi_id"]: item["unit"] for item in definitions}
        return table([{"geo_id": geo_id, "name_fr": place["name_fr"], **row, "unit": units[row["kpi_id"]]} for row in rows],
                     f"{ids[0] if len(ids) == 1 else 'series'}_{geo_id.replace(':', '_')}")
    return envelope(manifest, territory=place, indicators=definitions, total_records=len(rows), values=rows)


@router.get("/season")
def season(request: Request, geo_id: str, as_of: date | None = None):
    """Rain accumulated since September, month by month, against the 1991-2020 normal, with the previous campaign."""
    catalog, manifest = opened(request)
    place = territory(catalog, geo_id)
    rows = fetch(catalog, """
        SELECT * EXCLUDE (geo_id) FROM water.season_progress
        WHERE geo_id = ? AND period_end <= coalesce(?::DATE, current_date)
        QUALIFY campaign_start >= max(campaign_start) OVER () - 1 ORDER BY period_start""", [geo_id, as_of])
    normal = fetch(catalog, """
        SELECT month(period_start) AS month, any_value(normal_mm) AS normal_mm, max(normal_cumulative_mm) AS normal_cumulative_mm
        FROM water.season_progress WHERE geo_id = ? GROUP BY 1 ORDER BY (month + 3) % 12""", [geo_id])
    return envelope(manifest, territory=place, baseline=manifest["rules"]["rain_baseline"], source_id="chirps_v3_rnl",
                    total_records=len(rows), months=rows, normal=normal)


@router.get("/dams")
def dams(request: Request, as_of: date | None = None, format: str = Query("json", pattern=FORMATS)):
    """Loukkos basin stock and the dams named in the bulletins. The basin total also covers dams without their own line."""
    catalog, manifest = opened(request)
    readings = fetch(catalog, "SELECT * FROM water.stock WHERE date <= coalesce(?::DATE, date) ORDER BY scope_type, scope_name, date", [as_of])
    if format == "csv":
        return table(readings, "reserves_barrages_loukkos")
    summary = fetch(catalog, "SELECT * FROM water.stock_summary(?) ORDER BY last_stock_mm3 DESC", [as_of])
    return envelope(manifest, observation_type="official_candidate", quality_status="pending_visual_review",
                    basin=next((row for row in summary if row["scope_type"] == "basin_agency"), None),
                    dams=[row for row in summary if row["scope_type"] == "dam"], total_records=len(readings), readings=readings)


@router.get("/discharge")
def discharge(request: Request, geo_id: str, start: date | None = None, end: date | None = None):
    """Simulated daily flow at one GloFAS point, with its percentile for the season. Historical only: it stops in May 2025."""
    catalog, manifest = opened(request)
    place = territory(catalog, geo_id)
    rows = fetch(catalog, """SELECT * EXCLUDE (geo_id) FROM water.discharge
        WHERE geo_id = ? AND date >= coalesce(?::DATE, date) AND date <= coalesce(?::DATE, date) ORDER BY date""", [geo_id, start, end])
    if not rows:
        raise HTTPException(status_code=404, detail=f"No simulated flow for {geo_id} in this period")
    return envelope(manifest, territory=place, match_status=rows[0].get("match_status"), observation_type="simulation",
                    total_records=len(rows), values=[{k: v for k, v in row.items() if k != "match_status"} for row in rows])


@router.get("/daily")
def daily(request: Request, geo_id: str, end: date | None = None, days: int = Query(365, ge=1, le=3660)):
    """Daily rain, dry spell, rain peaks, temperature, vapour pressure deficit and soil percentile for one territory.

    Each source gives its own columns and stops on its own day. Answers 503 when the daily table, kept outside Git, is absent.
    """
    catalog, manifest = opened(request)
    place = territory(catalog, geo_id)
    if manifest["daily"] is None:
        raise HTTPException(status_code=503, detail="The daily table is not on this server; see the water_agriculture README to rebuild it")
    path = (manifest["daily"] / "year=*/*.parquet").as_posix().replace("'", "''")
    last = end or fetch(catalog, "SELECT max(observation_end)::DATE - 1 AS day FROM water.sources WHERE source_id IN ('chirps_v3_rnl', 'imerg_v07', 'era5_land_arco')")[0]["day"]
    rows = fetch(catalog, f"""
        SELECT date::DATE AS date, source_id, {', '.join(DAILY_COLUMNS)}
        FROM read_parquet('{path}', hive_partitioning = true)
        WHERE geo_id = ? AND year BETWEEN year(?::DATE - ?::INT) AND year(?::DATE) AND date::DATE > ?::DATE - ?::INT AND date::DATE <= ?::DATE
        ORDER BY source_id, date""", [geo_id, last, days, last, last, days, last])
    by_source = {}
    for row in rows:
        by_source.setdefault(row.pop("source_id"), []).append(row)
    # A column a source never fills says nothing about the territory: leave it out.
    sources = {source: [{"date": row["date"], **{c: row[c] for c in DAILY_COLUMNS if any(r[c] is not None for r in items)}} for row in items]
               for source, items in by_source.items()}
    return envelope(manifest, territory=place, end=last, days=days, total_records=len(rows), sources=sources)


@router.get("/sources")
def sources(request: Request):
    """Publisher, observation period, age and state of each source, and the checks run on the release."""
    catalog, manifest = opened(request)
    rows = fetch(catalog, "SELECT * FROM water.sources ORDER BY observation_end DESC, source_id")
    return JSONResponse(envelope(manifest, rules=manifest["rules"], not_built=manifest["not_built"], withheld=manifest["withheld"],
                                 total_records=len(rows), sources=iso(rows)), headers=HEADERS)
