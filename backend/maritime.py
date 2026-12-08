"""Serve aggregated ship tracking data: port visits, fishing cells and passages through the Strait of Gibraltar."""

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request

from .access import fetch


DEFAULT_RELEASE = Path(__file__).resolve().parents[1] / "data/lakehouse/gold/maritime_activity"
TABLES = ("fact_port_visit", "fact_fishing_cell", "fact_strait_transit")
router = APIRouter(prefix="/api/maritime", tags=["maritime"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def maritime_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_MARITIME_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.maritime = None
    with duckdb.connect() as catalog:
        try:
            for name in TABLES:
                path = (release / f"{name}.parquet").as_posix().replace("'", "''")
                catalog.execute(f"CREATE TABLE {name} AS SELECT * EXCLUDE (method_version, run_id) FROM read_parquet('{path}')")
            app.state.maritime = (catalog, json.loads((release / "manifest.json").read_text(encoding="utf-8")))
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the maritime release at %s", release)
        yield


@router.get("/activity")
def activity(request: Request, year: int | None = None, flag: str = Query("all", pattern="^(all|MAR|ESP)$")):
    """Map layers for one year, the latest by default. Visits and hours are monthly averages, because the last year is not complete.

    Each port has one row per group of ships. Fishing cells are given by their south-west corner, for the flag asked.
    """
    state = getattr(request.app.state, "maritime", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Maritime release is unavailable")
    catalog, manifest = state
    years = fetch(catalog, "SELECT DISTINCT year, months FROM fact_port_visit ORDER BY year", [])
    year = years[-1]["year"] if year is None else year
    if year not in {row["year"] for row in years}:
        raise HTTPException(status_code=404, detail=f"No maritime data for {year}")
    ports = fetch(catalog, "SELECT * FROM fact_port_visit WHERE year = ? ORDER BY visits DESC, port_id", [year])
    cells = fetch(catalog, "SELECT south, west, vessels, hours, hours_per_month FROM fact_fishing_cell WHERE year = ? AND flag_group = ? ORDER BY south, west", [year, flag])
    strait = fetch(catalog, "SELECT * FROM fact_strait_transit WHERE year = ? ORDER BY transits DESC, vessel_group", [year])
    keys = ("method_version", "run_id", "status", "period", "cell_size_deg", "min_vessels", "hidden_fishing_hours_pct", "sources", "reuse")
    return {**{key: manifest[key] for key in keys}, "observation_type": "ais_estimate", "is_official": False,
            "year": year, "flag": flag, "years": years, "ports": ports, "fishing_cells": cells, "strait": strait}
