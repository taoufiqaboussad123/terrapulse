"""Serve Overture building footprints and places for the zoomed-in map."""

from contextlib import asynccontextmanager
from dataclasses import dataclass
import logging
import os
from pathlib import Path

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi import Path as PathParam
from fastapi.responses import JSONResponse
import numpy as np
import shapely

from .access import clean


DATA = Path(__file__).resolve().parents[1] / "data"
SNAPSHOT = "manual-ee16f00e790dc5db"
SILVER_RELEASE = DATA / "lakehouse/silver/overture_maps" / SNAPSHOT
# Byte-identical archive of the Silver snapshot. Unlike Silver, it is tracked by Git.
BRONZE_RELEASE = DATA / "lakehouse/bronze/overture_maps/manual_tta" / SNAPSHOT
TILE_SIZE = 256
MIN_ZOOM = 11
FOOTPRINT_ZOOM = 15
MAX_ZOOM = 19
WEB_MERCATOR_WORLD_M = 40075016.68557849
OVERVIEW_CELL_M = 1000
HEADERS = {"Cache-Control": "public, max-age=300"}
router = APIRouter(prefix="/api/buildings", tags=["buildings"])
logger = logging.getLogger(__name__)


@dataclass
class Buildings:
    release_id: str
    footprints: np.ndarray
    tree: shapely.STRtree
    centroids: np.ndarray  # Web Mercator, scaled so that the world is the unit square
    places: list


def mercator(coordinates):
    """Longitude/latitude degrees to the unit square used by web map tiles (y grows southwards)."""
    x = (coordinates[:, 0] + 180) / 360
    y = (1 - np.arcsinh(np.tan(np.radians(coordinates[:, 1]))) / np.pi) / 2
    return np.column_stack([x, y])


def tile_bounds(z, x, y):
    def latitude(row):
        return float(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * row / 2**z)))))
    return x / 2**z * 360 - 180, latitude(y + 1), (x + 1) / 2**z * 360 - 180, latitude(y)


def geometries(values):
    return shapely.from_wkb(np.array([bytes(value) for value in values], dtype=object))


def load(release: Path) -> Buildings:
    with duckdb.connect() as catalog:
        catalog.execute("CREATE SCHEMA release_input")
        for table in ("tta_building", "tta_place"):
            path = (release / f"{table}.parquet").as_posix().replace("'", "''")
            catalog.execute(f"CREATE VIEW release_input.{table} AS SELECT * FROM read_parquet('{path}')")
        catalog.execute((DATA / "sql/views/buildings/overture.sql").read_text(encoding="utf-8"))
        footprints = geometries(catalog.execute("SELECT geometry FROM buildings.footprints").fetchnumpy()["geometry"])
        rows = catalog.execute("SELECT geometry, name, basic_category, confidence FROM buildings.places ORDER BY id").fetchall()
    points = shapely.get_coordinates(geometries([row[0] for row in rows])).round(6).tolist()
    places = [[*point, *(clean(value) for value in row[1:])] for point, row in zip(points, rows, strict=True)]
    centroids = mercator(shapely.get_coordinates(shapely.centroid(footprints)))
    return Buildings(release.name, footprints, shapely.STRtree(footprints), centroids, places)


@asynccontextmanager
async def buildings_lifespan(app: FastAPI):
    default = SILVER_RELEASE if SILVER_RELEASE.is_dir() else BRONZE_RELEASE
    release = Path(os.environ.get("TERRAPULSE_OVERTURE_RELEASE", default)).resolve()
    app.state.buildings = None
    try:
        app.state.buildings = load(release)
    except (OSError, ValueError, duckdb.Error, shapely.errors.ShapelyError):
        logger.exception("Could not load the Overture snapshot at %s", release)
    yield
    app.state.buildings = None


def opened(request: Request) -> Buildings:
    state = getattr(request.app.state, "buildings", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Overture buildings are unavailable")
    return state


def tile_points(state, z, x, y):
    """One point per building whose centroid falls in the tile, flattened as [x, y, x, y, ...]."""
    pixels = state.centroids * 2**z - (x, y)
    inside = pixels[((pixels >= 0) & (pixels < 1)).all(axis=1)]
    return (inside * TILE_SIZE).round(1).ravel().tolist(), len(inside)


def tile_footprints(state, z, x, y):
    """Unclipped footprints touching the tile: one list of flattened rings per polygon."""
    found = np.sort(state.tree.query(shapely.box(*tile_bounds(z, x, y)), predicate="intersects"))
    parts = shapely.get_parts(state.footprints[found])
    rings, owners = shapely.get_rings(parts, return_index=True)
    coordinates, ring_ids = shapely.get_coordinates(rings, return_index=True)
    pixels = ((mercator(coordinates) * 2**z - (x, y)) * TILE_SIZE).round(1)
    polygons = [[] for _ in parts]
    for owner, ring in zip(owners, np.split(pixels, np.flatnonzero(np.diff(ring_ids)) + 1)):
        polygons[owner].append(ring.ravel().tolist())
    return polygons, len(found)


@router.get("/tiles/{z}/{x}/{y}")
def tile(
    request: Request, z: int = PathParam(ge=MIN_ZOOM, le=MAX_ZOOM), x: int = PathParam(ge=0), y: int = PathParam(ge=0),
):
    """Buildings of one web map tile in tile pixels: centroids below zoom 15, footprints from zoom 15."""
    state = opened(request)
    if x >= 2**z or y >= 2**z:
        raise HTTPException(status_code=404, detail="Tile is outside the map")
    kind, build = ("footprints", tile_footprints) if z >= FOOTPRINT_ZOOM else ("points", tile_points)
    shapes, count = build(state, z, x, y)
    return JSONResponse({"release_id": state.release_id, "kind": kind, "tile_size": TILE_SIZE,
                         "buildings": count, kind: shapes}, headers=HEADERS)


@router.get("/overview")
def overview(request: Request):
    """Count footprint centroids per 1 km Web Mercator display cell."""
    state = opened(request)
    size = OVERVIEW_CELL_M / WEB_MERCATOR_WORLD_M
    cells, counts = np.unique(np.floor(state.centroids / size).astype(np.int32), axis=0, return_counts=True)
    centers = (cells + 0.5) * size
    longitude = centers[:, 0] * 360 - 180
    latitude = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * centers[:, 1]))))
    rows = [[float(lon), float(lat), int(count)] for lon, lat, count in zip(longitude, latitude, counts, strict=True)]
    return JSONResponse({
        "release_id": state.release_id, "cell_size_m": OVERVIEW_CELL_M, "crs": "EPSG:3857",
        "total_buildings": len(state.centroids), "columns": ["longitude", "latitude", "buildings"], "rows": rows,
    }, headers=HEADERS)


@router.get("/places")
def places(request: Request):
    """Overture places (points of interest, not buildings) as compact rows, with the snapshot's provenance."""
    state = opened(request)
    return JSONResponse({
        "release_id": state.release_id, "status": "draft", "source": "Overture Maps Foundation",
        "source_release": None, "observation_period": None, "total_buildings": len(state.footprints),
        "total_records": len(state.places), "columns": ["longitude", "latitude", "name", "category", "confidence"],
        "rows": state.places,
    }, headers=HEADERS)
