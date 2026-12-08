"""Serve the selected candidate facility layer without merging source records."""

from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/candidates/ministry_health_facilities/tta-74a81fc5ef9ccd29"
router = APIRouter(prefix="/api/health", tags=["health"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def health_facilities_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_HEALTH_FACILITIES_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.health_facilities = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("CREATE SCHEMA release_input")
            path = (release / "ministry_health_facilities.geoparquet").as_posix().replace("'", "''")
            catalog.execute(
                f"CREATE VIEW release_input.ministry_health_facilities AS SELECT * FROM read_parquet('{path}')"
            )
            catalog.execute(
                (DATA / "sql/views/health/ministry_health_facilities.sql").read_text(encoding="utf-8")
            )
            app.state.health_facilities = (catalog, release.name)
        except (duckdb.Error, OSError):
            logger.exception("Could not load the facility release at %s", release)
        yield


@router.get("/facilities")
def health_facilities(request: Request):
    release = getattr(request.app.state, "health_facilities", None)
    if release is None:
        raise HTTPException(status_code=503, detail="Health facilities release is unavailable")
    catalog, release_id = release
    with catalog.cursor() as cursor:
        cursor.execute("""
            SELECT source_dataset, source_release_id, source_facility_id, source_row_ref,
                   observation_period, source_category, source_category_code, coordinate_method, facility_name,
                   source_network, source_network_code, source_province_code, geo_id, geography_vintage,
                   CASE WHEN geometry IS NOT NULL THEN longitude END AS longitude,
                   CASE WHEN geometry IS NOT NULL THEN latitude END AS latitude
            FROM health.ministry_health_facilities
            ORDER BY source_dataset, source_release_id, source_facility_id
        """)
        columns = [column[0] for column in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]

    features = []
    for row in rows:
        point = [row.pop("longitude"), row.pop("latitude")]
        if None in point:
            continue
        feature_id = ":".join(row[key] for key in ("source_dataset", "source_release_id", "source_facility_id"))
        features.append({
            "type": "Feature",
            "id": feature_id,
            "geometry": {"type": "Point", "coordinates": point},
            "properties": row,
        })
    return JSONResponse(
        {
            "type": "FeatureCollection", "release_id": release_id, "status": "candidate",
            "total_records": len(rows), "unmapped_records": len(rows) - len(features),
            "features": features,
        },
        media_type="application/geo+json",
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.get("/facility-details")
def facility_details(request: Request, source_facility_id: str, source_release_id: str):
    release = getattr(request.app.state, "health_facilities", None)
    if release is None:
        raise HTTPException(status_code=503, detail="Health facilities release is unavailable")
    catalog, release_id = release
    with catalog.cursor() as cursor:
        cursor.execute("""
            SELECT facility_name, source_category, source_network, observation_period,
                   source_province, source_commune, milieu,
                   primary_care, technical_services, biomedical_equipment,
                   mobility_resources, medical_staff, paramedical_staff,
                   administrative_staff, technical_staff
            FROM health.ministry_health_facilities
            WHERE source_dataset = 'carte_sanitaire'
              AND source_facility_id = ? AND source_release_id = ?
        """, [source_facility_id, source_release_id])
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Facility not found")
        facility = dict(zip((column[0] for column in cursor.description), row))
    return {"release_id": release_id, "facility": facility}
