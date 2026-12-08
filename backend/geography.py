"""Read administrative geography from the selected Silver release."""

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path
from typing import Literal

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from shapely import from_wkb, to_geojson


DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_RELEASE = DATA / "lakehouse/silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1"
Level = Literal["region", "territory", "province", "prefecture", "commune", "arrondissement"]
router = APIRouter(prefix="/api/geography", tags=["geography"])
logger = logging.getLogger(__name__)


def open_catalog(release: Path):
    connection = duckdb.connect()
    try:
        connection.execute("SET enable_geoparquet_conversion = false")
        connection.execute("CREATE SCHEMA release_input")
        for name, filename in (
            ("admin_areas", "admin_areas.parquet"),
            ("admin_boundaries", "admin_boundaries.geoparquet"),
        ):
            path = (release / filename).as_posix().replace("'", "''")
            connection.execute(f"CREATE VIEW release_input.{name} AS SELECT * FROM read_parquet('{path}')")
            connection.execute((DATA / "sql/views/geo" / f"{name}.sql").read_text(encoding="utf-8"))

        vintages = connection.execute(
            "SELECT DISTINCT geography_vintage FROM geo.admin_areas"
        ).fetchall()
        boundary_vintages = connection.execute(
            "SELECT DISTINCT boundary_version FROM geo.admin_boundaries"
        ).fetchall()
        if len(vintages) != 1 or vintages != boundary_vintages:
            raise ValueError("Expected one matching geography and boundary vintage")
        return connection, vintages[0][0]
    except Exception:
        connection.close()
        raise


@asynccontextmanager
async def geography_lifespan(app: FastAPI):
    release = Path(os.environ.get("TERRAPULSE_GEOGRAPHY_RELEASE", DEFAULT_RELEASE))
    app.state.geography = None
    try:
        app.state.geography = open_catalog(release.resolve())
    except (OSError, duckdb.Error, ValueError):
        logger.exception("Could not load the geography release at %s", release)
    try:
        yield
    finally:
        if app.state.geography is not None:
            app.state.geography[0].close()


def read_geography(request: Request, level: Level | None, parent_geo_id: str | None, *, boundaries=False):
    catalog = getattr(request.app.state, "geography", None)
    if catalog is None:
        raise HTTPException(status_code=503, detail="Geography release is unavailable")
    connection, vintage = catalog
    conditions = []
    params = []
    if level == "territory":
        conditions.append("a.geo_type IN ('province', 'prefecture')")
    elif level is not None:
        conditions.append("a.geo_type = ?")
        params.append(level)
    if parent_geo_id is not None:
        conditions.append("a.parent_geo_id = ?")
        params.append(parent_geo_id)

    sql = """SELECT a.*, EXISTS (
            SELECT 1 FROM geo.admin_areas child
            WHERE child.geography_vintage = a.geography_vintage
              AND child.parent_geo_id = a.geo_id
        ) AS has_children"""
    if boundaries:
        sql += ", b.boundary_method, b.source_ref AS boundary_source_ref, b.geometry"
    sql += " FROM geo.admin_areas a"
    if boundaries:
        sql += """
            JOIN geo.admin_boundaries b
              ON a.geo_id = b.geo_id AND a.geography_vintage = b.boundary_version
        """
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    sql += " ORDER BY a.name, a.geo_id"

    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        columns = [column[0] for column in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
    return vintage, rows


@router.get("/areas")
def areas(request: Request, level: Level | None = None, parent_geo_id: str | None = None):
    vintage, rows = read_geography(request, level, parent_geo_id)
    return {"geography_vintage": vintage, "areas": rows}


@router.get("/boundaries", response_class=JSONResponse)
def boundaries(request: Request, level: Level = "territory", parent_geo_id: str | None = None):
    vintage, rows = read_geography(request, level, parent_geo_id, boundaries=True)
    features = []
    for row in rows:
        geometry = json.loads(to_geojson(from_wkb(row.pop("geometry"))))
        features.append({
            "type": "Feature",
            "id": row["geo_id"],
            "geometry": geometry,
            "properties": row,
        })
    return JSONResponse(
        {"type": "FeatureCollection", "geography_vintage": vintage, "features": features},
        media_type="application/geo+json",
        headers={"Cache-Control": "public, max-age=300"},
    )
