"""Serve the Gold urban growth outlook: past expansion directions, likely future urban cells, green land at risk."""

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from .access import clean, fetch


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/gold/urban_growth_outlook"
TABLES = ("growth_directions", "growth_cells_100m", "growth_outlook")
SCENARIOS = "^(ghsl_2030|trend_2030|trend_2040)$"
HEADERS = {"Cache-Control": "public, max-age=300"}
router = APIRouter(prefix="/api/growth", tags=["growth"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def growth_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_URBAN_GROWTH_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.growth = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("CREATE SCHEMA release_input")
            for table in TABLES:
                path = (release / f"{table}.parquet").as_posix().replace("'", "''")
                # Loaded in memory, so rebuilding the files does not break a running API.
                catalog.execute(f"CREATE TABLE release_input.{table} AS SELECT * FROM read_parquet('{path}')")
            catalog.execute((DATA / "sql/views/expansion/urban_growth_outlook.sql").read_text(encoding="utf-8"))
            app.state.growth = (catalog, json.loads((release / "manifest.json").read_text(encoding="utf-8")))
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the urban growth outlook at %s", release)
        yield


def opened(request: Request):
    state = getattr(request.app.state, "growth", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Urban growth outlook is unavailable")
    return state


def envelope(manifest, **extra):
    keys = ("method_version", "status", "source", "geography_vintage", "land_cover")
    return {**{key: manifest[key] for key in keys}, **extra}


@router.get("/directions")
def directions(request: Request, arrows_only: bool = True):
    """Where each urban core of 2000 grew by 2020, by compass sector. Arrows mark the sectors that took most of it."""
    catalog, manifest = opened(request)
    where = "WHERE has_arrow" if arrows_only else ""
    rows = fetch(catalog, f"""
        SELECT town, commune_geo_id, sector, bearing_deg, new_urban_ha, share_pct, town_new_urban_ha, town_urban_ha_2000,
               has_arrow, start_longitude, start_latitude, end_longitude, end_latitude
        FROM growth.directions {where} ORDER BY town_new_urban_ha DESC, town, bearing_deg
    """, [])
    return envelope(manifest, observed_period=manifest["past_period"], total_records=len(rows), directions=rows)


@router.get("/cells")
def cells(request: Request, scenario: str = Query("trend_2030", pattern=SCENARIOS)):
    """100 m cells that become urban in one scenario and hold few or no buildings today, as four lon/lat corners."""
    catalog, manifest = opened(request)
    corners = [f"{axis}{i}" for i in range(1, 5) for axis in ("lon", "lat")]
    with catalog.cursor() as cursor:
        rows = cursor.execute(f"""SELECT {', '.join(f'round({c}, 6)' for c in corners)}
                                  FROM growth.future_cells WHERE "{scenario}" """).fetchall()
    return JSONResponse(envelope(manifest, scenario=scenario, description=manifest["scenarios"][scenario], is_projection=True,
                                 cell_size_m=100, total_records=len(rows), columns=corners,
                                 rows=[[clean(value) for value in row] for row in rows]), headers=HEADERS)


@router.get("/outlook")
def outlook(request: Request, geo_type: str | None = Query(None, pattern="^(commune|province|region)$"),
            scenario: str | None = Query(None, pattern=SCENARIOS)):
    """Future urban land and green land at risk by commune, province and region. Green fields are null without land cover."""
    catalog, manifest = opened(request)
    filters = [(column, value) for column, value in (("geo_type", geo_type), ("scenario", scenario)) if value]
    where = "WHERE " + " AND ".join(f"{column} = ?" for column, _ in filters) if filters else ""
    rows = fetch(catalog, f"SELECT * EXCLUDE (geography_vintage, method_version) FROM growth.outlook {where} ORDER BY geo_id, scenario",
                 [value for _, value in filters])
    return envelope(manifest, scenarios=manifest["scenarios"], assumptions=manifest["assumptions"], validation=manifest["validation"],
                    total_records=len(rows), outlook=rows)
