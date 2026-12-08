"""Serve the drinking water volumes observed until 2021 and the scenarios of needs up to 2030."""

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request

from .access import fetch
from .water_agriculture import FORMATS, table


DEFAULT_RELEASE = Path(__file__).resolve().parents[1] / "data/lakehouse/gold/water_needs"
TABLES = ("dim_zone", "fact_water_volume", "fact_water_need", "fact_commune")
REGION = "ma:01"
router = APIRouter(prefix="/api/water-needs", tags=["water needs"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def water_needs_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_WATER_NEEDS_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.water_needs = None
    with duckdb.connect() as catalog:
        try:
            for name in TABLES:
                path = (release / f"{name}.parquet").as_posix().replace("'", "''")
                catalog.execute(f"CREATE TABLE {name} AS SELECT * EXCLUDE (method_version, run_id) FROM read_parquet('{path}')")
            app.state.water_needs = (catalog, json.loads((release / "manifest.json").read_text(encoding="utf-8")))
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the water needs release at %s", release)
        yield


def opened(request: Request):
    state = getattr(request.app.state, "water_needs", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Water needs release is unavailable")
    return state


def envelope(manifest, **extra):
    return {**{key: manifest[key] for key in ("method_version", "run_id", "status", "base_year", "last_year")}, **extra}


@router.get("/scenarios")
def scenarios(request: Request, geo_id: str = REGION, format: str = Query("json", pattern=FORMATS)):
    """Volumes delivered in the zone that contains a territory, and its needs for each year and scenario.

    A zone is a province or prefecture, except Tétouan and M'Diq-Fnideq, whose water is sold together. A commune gets the
    zone it belongs to and its own population and household access: no volume is published for communes.
    The zones table gives the last year of every scenario, so that places can be compared.
    """
    catalog, manifest = opened(request)
    commune = next(iter(fetch(catalog, "SELECT * FROM fact_commune WHERE geo_id = ?", [geo_id])), None)
    found = fetch(catalog, "SELECT DISTINCT zone_id, zone_name FROM dim_zone WHERE geo_id = ? OR zone_id = ?", [geo_id, commune["zone_id"] if commune else geo_id])
    if not found:
        raise HTTPException(status_code=404, detail=f"No water needs for {geo_id}")
    zone = found[0]
    needs = fetch(catalog, "SELECT * FROM fact_water_need WHERE zone_id = ? ORDER BY scenario, year", [zone["zone_id"]])
    if format == "csv":
        return table([{"zone_name": zone["zone_name"], **row} for row in needs], f"besoins_eau_{zone['zone_id'].replace(':', '_')}")
    end = {row["scenario"]: row for row in needs if row["year"] == manifest["last_year"]}
    # Fewer losses change the production, not the water delivered: that scenario is kept out of the range.
    delivered = sorted((row for name, row in end.items() if name != "fewer_losses"), key=lambda row: row["delivered_need_m3"])
    observed = fetch(catalog, "SELECT * FROM fact_water_volume WHERE zone_id = ? ORDER BY year", [zone["zone_id"]])
    summary = {"observed": observed[-1], "trend": end["trend"], "low": delivered[0], "high": delivered[-1], "extra_people": end["trend"]["population"] - observed[-1]["population"]}
    if zone["zone_id"] == REGION:
        summary |= {"production_fewer_losses_m3": end["fewer_losses"]["production_need_m3"],
                    "production_saved_m3": end["trend"]["production_need_m3"] - end["fewer_losses"]["production_need_m3"]}
    last = fetch(catalog, """
        SELECT n.*, z.zone_name, z.geo_ids, v.delivered_m3 AS delivered_base_m3, v.litres_per_person_day AS litres_base
        FROM fact_water_need n
        JOIN (SELECT zone_id, zone_name, list(geo_id ORDER BY geo_id) AS geo_ids FROM dim_zone GROUP BY ALL) z USING (zone_id)
        JOIN fact_water_volume v ON v.zone_id = n.zone_id AND v.year = ?
        WHERE n.year = ? AND n.zone_id <> ? ORDER BY n.scenario, n.extra_delivered_m3 DESC""", [manifest["base_year"], manifest["last_year"], REGION])
    return envelope(manifest, zone=zone, commune=commune, scenarios=manifest["scenarios"], derived=manifest["derived"], past_test=manifest["past_test"],
                    observation_type="scenario", is_official=False, summary=summary, observed=observed, needs=needs, zones=last)


@router.get("/communes")
def communes(request: Request, format: str = Query("json", pattern=FORMATS)):
    """Population of the two censuses, inhabitants added by 2030 at the same pace, and households with piped water in 2014."""
    catalog, manifest = opened(request)
    rows = fetch(catalog, "SELECT * FROM fact_commune ORDER BY extra_people_2030 DESC")
    if format == "csv":
        return table(rows, "eau_population_communes")
    return envelope(manifest, total_records=len(rows), communes=rows)
