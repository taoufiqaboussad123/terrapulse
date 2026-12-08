"""Serve the Gold access analytics (health facilities and schools) for map layers and charts."""

from contextlib import asynccontextmanager
import json
import logging
import math
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from shapely import from_wkb, to_geojson


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/gold/access_analytics"
TABLES = {
    "commune_access_indicators": "commune_access_indicators.geoparquet",
    "territory_access_indicators": "territory_access_indicators.parquet",
    "facility_catchments": "facility_catchments.geoparquet",
    "access_grid_1km": "access_grid_1km.parquet",
    "siting_scenarios": "siting_scenarios.parquet",
    "access_model_estimates": "access_model_estimates.parquet",
}
LAYERS = ("health_primary", "health_primary_walk", "hospital", "school_any", "school_primary",
          "school_lower_secondary", "school_upper_secondary")
router = APIRouter(prefix="/api/access", tags=["access"])
logger = logging.getLogger(__name__)

# Indicators offered for choropleths. direction: which end of the scale is the better-served one.
UNITS = [
    ("_pop_share_within_", "%", "higher_is_better"), ("_time_mean_min", "min", "lower_is_better"),
    ("_time_median_min", "min", "lower_is_better"), ("_pop_beyond_60min", "inhabitants", "lower_is_better"),
    ("_2sfca_per_10k", "per 10,000 inhabitants", "higher_is_better"), ("access_index", "index 0-100", "lower_is_better"),
    ("_time_gap_pct", "% vs expected", "lower_is_better"), ("_time_gap_min", "min vs expected", "lower_is_better"),
    ("_time_expected_min", "min", "neutral"), ("mpi_", "% of population", "lower_is_better"),
    ("_access_profile", "category", "categorical"),
    ("_per_10k", "per 10,000 inhabitants", "higher_is_better"), ("population_per_", "inhabitants per facility", "lower_is_better"),
    ("population_beyond_", "inhabitants", "lower_is_better"), ("population_density_km2", "inhabitants/km2", "neutral"),
    ("population_worldpop_2025", "inhabitants", "neutral"), ("priority_class", "class 1-5", "lower_is_better"),
]
COUNTS = {"health_facilities", "primary_care_facilities", "hospitals", "doctors", "paramedics", "hospital_beds",
          "public_primary_schools", "public_lower_secondary_schools", "public_upper_secondary_schools"}


def describe(column: str):
    if column in COUNTS:
        return {"unit": "count", "direction": "neutral"}
    for marker, unit, direction in UNITS:
        if marker in column:
            return {"unit": unit, "direction": direction}
    return None


def clean(value):
    """JSON has no NaN or infinity: publish them as null."""
    return None if isinstance(value, float) and not math.isfinite(value) else value


@asynccontextmanager
async def access_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_ACCESS_ANALYTICS_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.access = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("CREATE SCHEMA release_input")
            for table, file in TABLES.items():
                path = (release / file).as_posix().replace("'", "''")
                catalog.execute(f"CREATE VIEW release_input.{table} AS SELECT * FROM read_parquet('{path}')")
            catalog.execute((DATA / "sql/views/access/access_analytics.sql").read_text(encoding="utf-8"))
            manifest = json.loads((release / "manifest.json").read_text(encoding="utf-8"))
            columns = [row[0] for row in catalog.execute("DESCRIBE access.commune_indicators").fetchall()]
            vintages = catalog.execute("SELECT DISTINCT geography_vintage FROM access.commune_indicators").fetchall()
            if len(vintages) != 1 or not vintages[0][0]:
                raise ValueError("Expected one access analytics geography vintage")
            app.state.access = (catalog, manifest, columns, vintages[0][0])
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the access analytics at %s", release)
        yield


def opened(request: Request):
    state = getattr(request.app.state, "access", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Access analytics are unavailable")
    return state


def envelope(manifest, vintage, **extra):
    return {"method_version": manifest["method_version"], "status": manifest["status"],
            "population_source": manifest["population_source"], "geography_vintage": vintage, **extra}


def fetch(catalog, sql, params=()):
    with catalog.cursor() as cursor:
        cursor.execute(sql, list(params))
        names = [column[0] for column in cursor.description]
        return [{name: clean(value) for name, value in zip(names, row)} for row in cursor.fetchall()]


def geojson(payload):
    return JSONResponse(payload, media_type="application/geo+json", headers={"Cache-Control": "public, max-age=300"})


def points(rows):
    return [{"type": "Feature",
             "geometry": {"type": "Point", "coordinates": [row.pop("longitude"), row.pop("latitude")]},
             "properties": row} for row in rows]


@router.get("/indicators")
def indicators(request: Request):
    """Catalog of commune indicators that can colour a map, with unit and reading direction."""
    _, manifest, columns, vintage = opened(request)
    items = [{"indicator": column, **meta} for column in columns if (meta := describe(column))]
    return envelope(manifest, vintage, assumptions=manifest["assumptions"], layers=LAYERS, indicators=items)


@router.get("/communes")
def communes(
    request: Request, province_geo_id: str | None = None, geography_vintage: str | None = None,
    indicators: str | None = Query(None, description="Comma-separated indicator names. Default: all."),
    geometry: bool = True,
):
    """Commune indicators as GeoJSON polygons (or plain rows with geometry=false)."""
    catalog, manifest, columns, vintage = opened(request)
    if geography_vintage is not None and geography_vintage != vintage:
        raise HTTPException(status_code=409, detail="Access analytics geography vintage differs from the map")
    base = ["geo_id", "name", "name_ar", "commune_type", "province_geo_id", "province_name",
            "school_distance_reliable", "access_index_basis", "priority_class", "priority_label"]
    wanted = [c for c in columns if c not in ("geometry", "geography_vintage", "method_version")]
    if indicators:
        asked = [item.strip() for item in indicators.split(",") if item.strip()]
        unknown = sorted(set(asked) - set(columns))
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown indicators: {', '.join(unknown)}")
        wanted = list(dict.fromkeys(base + asked))
    select = ", ".join(f'"{c}"' for c in wanted) + (", geometry" if geometry else "")
    where = "WHERE province_geo_id = ?" if province_geo_id else ""
    rows = fetch(catalog, f"SELECT {select} FROM access.commune_indicators {where} ORDER BY geo_id",
                 [province_geo_id] if province_geo_id else [])
    if not geometry:
        return envelope(manifest, vintage, total_records=len(rows), communes=rows)
    features = [{"type": "Feature", "id": row["geo_id"],
                 "geometry": json.loads(to_geojson(from_wkb(bytes(row.pop("geometry"))))), "properties": row} for row in rows]
    return geojson(envelope(manifest, vintage, type="FeatureCollection", total_records=len(features), features=features))


@router.get("/territories")
def territories(request: Request, geo_type: str | None = Query(None, pattern="^(province|region)$")):
    """Province, prefecture and region rollups (recomputed from population cells)."""
    catalog, manifest, _, vintage = opened(request)
    where = "WHERE geo_type = ?" if geo_type else ""
    rows = fetch(catalog, f"SELECT * FROM access.territory_indicators {where} ORDER BY geo_type DESC, geo_id", [geo_type] if geo_type else [])
    return envelope(manifest, vintage, total_records=len(rows), territories=rows)


@router.get("/facilities")
def facilities(request: Request, layer: str | None = None, commune_geo_id: str | None = None):
    """Facilities with the population for which they are the nearest of their layer."""
    catalog, manifest, _, vintage = opened(request)
    if layer is not None and layer not in LAYERS:
        raise HTTPException(status_code=422, detail=f"Unknown layer. Use one of: {', '.join(LAYERS)}")
    filters = [("layer", layer), ("commune_geo_id", commune_geo_id)]
    where = " AND ".join(f"{column} = ?" for column, value in filters if value is not None)
    rows = fetch(catalog, f"""
        SELECT layer, travel_mode, facility_id, name, category, commune_geo_id, catchment_population,
               catchment_mean_time_min, doctors, paramedics, beds, catchment_population_per_doctor,
               shares_network_node, longitude, latitude
        FROM access.facility_catchments {'WHERE ' + where if where else ''}
        ORDER BY layer, facility_id
    """, [value for _, value in filters if value is not None])
    return geojson(envelope(manifest, vintage, type="FeatureCollection", total_records=len(rows), features=points(rows)))


@router.get("/grid")
def grid(
    request: Request, layer: str = "hospital", commune_geo_id: str | None = None, min_population: float = 0,
    format: str = Query("geojson", pattern="^(geojson|table)$"),
):
    """1 km WorldPop cells with population and travel time.

    `format=geojson` returns points for one `layer`. `format=table` returns every layer at once as
    compact rows (cell centre, population, one travel time per layer), meant for drawing the grid.
    """
    catalog, manifest, _, vintage = opened(request)
    if layer not in LAYERS:
        raise HTTPException(status_code=422, detail=f"Unknown layer. Use one of: {', '.join(LAYERS)}")
    params, where = [min_population], "population >= ?"
    if commune_geo_id:
        where += " AND commune_geo_id = ?"
        params.append(commune_geo_id)
    if format == "table":
        times = ", ".join(f'round("{name}_time_min", 1) AS "{name}"' for name in LAYERS)
        with catalog.cursor() as cursor:
            cursor.execute(f"""
                SELECT round(cell_longitude, 5) AS cell_longitude, round(cell_latitude, 5) AS cell_latitude,
                       round(population, 1) AS population, commune_geo_id, {times}
                FROM access.grid_1km WHERE {where}
            """, params)
            columns = [column[0] for column in cursor.description]
            rows = [[clean(value) for value in row] for row in cursor.fetchall()]
        return JSONResponse(
            envelope(manifest, vintage, cell_size_m=1000, unit="minutes", layers=LAYERS, total_records=len(rows),
                     total_population=round(sum(row[2] for row in rows)), columns=columns, rows=rows),
            headers={"Cache-Control": "public, max-age=300"},
        )
    rows = fetch(catalog, f"""
        SELECT round(longitude, 5) AS longitude, round(latitude, 5) AS latitude, commune_geo_id,
               round(population, 1) AS population, round("{layer}_time_min", 1) AS travel_time_min
        FROM access.grid_1km WHERE {where}
    """, params)
    return geojson(envelope(manifest, vintage, type="FeatureCollection", layer=layer, unit="minutes",
                            total_records=len(rows), features=points(rows)))


@router.get("/siting-scenarios")
def siting_scenarios(request: Request, scenario: str | None = None):
    """Proposed sites ranked by the population they would bring within the threshold."""
    catalog, manifest, _, vintage = opened(request)
    known = [row["scenario"] for row in fetch(catalog, "SELECT DISTINCT scenario FROM access.siting_scenarios ORDER BY 1")]
    if scenario is not None and scenario not in known:
        raise HTTPException(status_code=422, detail=f"Unknown scenario. Use one of: {', '.join(known)}")
    where = "WHERE scenario = ?" if scenario else ""
    rows = fetch(catalog, f"""
        SELECT scenario, rank, commune_geo_id, commune_name, province_name, newly_covered_population,
               cumulative_covered_population, uncovered_population_before, longitude, latitude
        FROM access.siting_scenarios {where} ORDER BY scenario, rank
    """, [scenario] if scenario else [])
    return geojson(envelope(manifest, vintage, type="FeatureCollection", scenarios=known, total_records=len(rows), features=points(rows)))


@router.get("/models")
def models(request: Request, model: str | None = Query(None, pattern="^(outcome_weights|index_weight|expected_access)$")):
    """Regression estimates behind the indices: index weights, outcome regressions and expected-access models."""
    catalog, manifest, _, vintage = opened(request)
    where = "WHERE model = ?" if model else ""
    rows = fetch(catalog, f"SELECT * FROM access.model_estimates {where} ORDER BY model, name, outcome, term", [model] if model else [])
    return envelope(manifest, vintage, total_records=len(rows), estimates=rows)
