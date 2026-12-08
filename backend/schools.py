"""Serve school listings from the reviewed roster and coordinate candidate."""

from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/candidates/school_roster/tta-08a1a22c2941d379"
router = APIRouter(prefix="/api/education", tags=["education"])
logger = logging.getLogger(__name__)


@asynccontextmanager
async def schools_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_SCHOOL_ROSTER_RELEASE", DEFAULT_RELEASE)).resolve()
    app.state.schools = None
    with duckdb.connect() as catalog:
        try:
            catalog.execute("CREATE SCHEMA release_input")
            path = (release / "school_roster.geoparquet").as_posix().replace("'", "''")
            catalog.execute(f"CREATE VIEW release_input.school_roster AS SELECT * FROM read_parquet('{path}')")
            catalog.execute((DATA / "sql/views/education/school_roster.sql").read_text(encoding="utf-8"))
            vintages = catalog.execute("SELECT DISTINCT geography_vintage FROM education.school_roster").fetchall()
            if len(vintages) != 1 or not vintages[0][0]:
                raise ValueError("Expected one school geography vintage")
            app.state.schools = (catalog, release.name, vintages[0][0])
        except (OSError, ValueError, duckdb.Error):
            logger.exception("Could not load the school roster at %s", release)
        yield


@router.get("/schools")
def schools(
    request: Request, commune_geo_id: str | None = None, geography_vintage: str | None = None,
    level: str | None = None, sector: str | None = None, territory_geo_id: str | None = None,
):
    release = getattr(request.app.state, "schools", None)
    if release is None:
        raise HTTPException(status_code=503, detail="School roster is unavailable")
    catalog, release_id, vintage = release
    if geography_vintage is not None and geography_vintage != vintage:
        raise HTTPException(status_code=409, detail="School roster geography vintage differs from the map")

    filters = [("commune_geo_id", commune_geo_id), ("niveau", level), ("secteur", sector)]
    predicates = [f"{column} = ?" for column, value in filters if value is not None]
    params = [value for _, value in filters if value is not None]
    if territory_geo_id is not None:
        predicates.append("starts_with(commune_geo_id, ?)")
        params.append(f"{territory_geo_id}.")
    where = "WHERE " + " AND ".join(predicates) if predicates else ""
    with catalog.cursor() as cursor:
        combinations = cursor.execute("SELECT DISTINCT niveau, secteur FROM education.school_roster").fetchall()
        cursor.execute(f"""
            SELECT source_file, source_sheet, source_row, niveau AS level, secteur AS sector,
                   NOM_ETABL AS name, NOM_ETABA AS name_ar, AdresseL AS address,
                   commune_geo_id, commune, arrondissement, osm_id,
                   coordinate_match_status, osm_coordinate_method,
                   CASE WHEN geometry IS NOT NULL THEN longitude END AS longitude,
                   CASE WHEN geometry IS NOT NULL THEN latitude END AS latitude
            FROM education.school_roster {where}
            ORDER BY source_file, source_sheet, source_row
        """, params)
        columns = [column[0] for column in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]

    features = []
    for row in rows:
        coordinates = [row.pop("longitude"), row.pop("latitude")]
        if None in coordinates:
            continue
        feature_id = ":".join(str(row[key]) for key in ("source_file", "source_sheet", "source_row"))
        features.append({
            "type": "Feature",
            "id": feature_id,
            "geometry": {"type": "Point", "coordinates": coordinates},
            "properties": row,
        })
    return JSONResponse(
        {
            "type": "FeatureCollection", "release_id": release_id, "geography_vintage": vintage,
            "status": "candidate", "total_records": len(rows), "unmapped_records": len(rows) - len(features),
            "levels": sorted({item[0] for item in combinations}),
            "sectors": sorted({item[1] for item in combinations}),
            "features": features,
        },
        media_type="application/geo+json",
        headers={"Cache-Control": "public, max-age=300"},
    )
