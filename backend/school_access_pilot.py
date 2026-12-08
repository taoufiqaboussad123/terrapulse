"""Serve calibrated 100 m school and health access across TTA."""
from io import BytesIO
import json
from typing import Literal

import numpy as np
from fastapi import APIRouter, HTTPException, Request, Response
from shapely import from_wkb, to_geojson

from .geography import read_geography
from .population_raster import PROVINCE_FILES, REGIONAL_RELEASE, REGION_ID

router = APIRouter(prefix="/api/education/calibrated-access", tags=["education"])
health_router = APIRouter(prefix="/api/health/calibrated-access", tags=["health"])
REGIONAL_ACCESS = REGIONAL_RELEASE / "calibrated_access"
PILOT_RELEASE = REGIONAL_ACCESS / "tanger_assilah_pilot"
ARTIFACT = PILOT_RELEASE / "calibrated_school_access.npz"
HEALTH_ARTIFACT = PILOT_RELEASE / "calibrated_health_access.npz"
PILOT_ID = "ma:01.511"
Layer = Literal["all", "primary", "middle", "secondary"]
Threshold = Literal["15", "20", "30", "45"]
HealthLayer = Literal["primary_walk", "hospital_car", "hospital_regional", "hospital_provincial", "hospital_proximity"]
HealthThreshold = Literal["15", "30", "45", "60"]


def open_pilot(artifact=ARTIFACT):
    try:
        return np.load(artifact, allow_pickle=False)
    except FileNotFoundError as exc:
        raise HTTPException(503, "Calibrated access has not been built") from exc


def access_artifact(domain: str, geo_id: str, *, raster: bool = False):
    if geo_id not in PROVINCE_FILES and (geo_id != REGION_ID or raster):
        raise HTTPException(404, "Calibrated access is unavailable for this geography")
    path = REGIONAL_ACCESS / f"{domain}_{geo_id.replace(':', '_')}.npz"
    if geo_id == PILOT_ID and not path.is_file():
        return ARTIFACT if domain == "school" else HEALTH_ARTIFACT
    return path


@router.get("/summary")
def summary(request: Request, layer: Layer = "all", threshold: Threshold = "30", geo_id: str = PILOT_ID):
    return build_summary(request, layer, threshold, access_artifact("school", geo_id))


@health_router.get("/summary")
def health_summary(request: Request, layer: HealthLayer = "primary_walk", threshold: HealthThreshold = "30", geo_id: str = PILOT_ID):
    return build_summary(request, layer, threshold, access_artifact("health", geo_id))


def build_summary(request, layer, threshold, artifact):
    with open_pilot(artifact) as pilot:
        metadata = json.loads(pilot["metadata"].item())
    selected = metadata.pop("layers").get(layer)
    if selected is None:
        raise HTTPException(503, "The calibrated access artifact must be rebuilt for this layer")
    area = metadata["geo_id"]
    vintage, boundaries = read_geography(request, "commune", None if area == REGION_ID else area, boundaries=True)
    if vintage != metadata["geography_vintage"]:
        raise HTTPException(409, "The access and map geography vintages differ")
    geometry = {row["geo_id"]: row["geometry"] for row in boundaries}

    def metrics(row):
        return {
            "population": row["population"], "unknown_population": row["unknown_population"],
            "fallback_population": row.get("fallback_population", 0),
            **row["thresholds"][threshold],
        }

    west, south, east, north = metadata["bounds"]
    return {
        **metadata, "bounds": [[south, west], [north, east]], "layer": layer, "threshold_min": int(threshold),
        "territory": metrics(selected["territory"]),
        "local_roster_listings": selected["local_roster_listings"],
        "local_located_listings": selected["local_located_listings"],
        "communes": {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature", "id": row["geo_id"],
                    "geometry": json.loads(to_geojson(from_wkb(geometry[row["geo_id"]]))),
                    "properties": {"name": row["name"], **metrics(row)},
                }
                for row in selected["communes"]
            ],
        },
    }


@router.get("/overlay.png")
def overlay(layer: Layer = "all", threshold: Threshold = "30", geo_id: str = PILOT_ID):
    return build_overlay(layer, threshold, access_artifact("school", geo_id, raster=True))


@health_router.get("/overlay.png")
def health_overlay(layer: HealthLayer = "primary_walk", threshold: HealthThreshold = "30", geo_id: str = PILOT_ID):
    return build_overlay(layer, threshold, access_artifact("health", geo_id, raster=True))


def build_overlay(layer, threshold, artifact):
    from PIL import Image
    from rasterio.enums import Resampling
    from rasterio.transform import from_bounds
    from rasterio.warp import calculate_default_transform, reproject, transform_bounds

    with open_pilot(artifact) as pilot:
        bounds = json.loads(pilot["metadata"].item())["bounds"]
        if layer not in pilot:
            raise HTTPException(503, "The calibrated access artifact must be rebuilt for this layer")
        minutes = pilot[layer]
        fallback_key = f"{layer}_fallback"
        fallback = np.isfinite(pilot[fallback_key]) if fallback_key in pilot else np.zeros(minutes.shape, dtype=bool)
    classes = np.zeros(minutes.shape, dtype=np.uint8)
    classes[np.isfinite(minutes) & (minutes <= int(threshold))] = 1
    classes[np.isfinite(minutes) & (minutes > int(threshold))] = 2
    classes[np.isinf(minutes)] = 3
    classes[np.isinf(minutes) & fallback] = 4
    height, width = minutes.shape
    _, width_out, height_out = calculate_default_transform("EPSG:4326", "EPSG:3857", width, height, *bounds)
    extent = transform_bounds("EPSG:4326", "EPSG:3857", *bounds)
    pixels = np.zeros((height_out, width_out), dtype=np.uint8)
    reproject(
        classes, pixels, src_transform=from_bounds(*bounds, width, height), src_crs="EPSG:4326",
        dst_transform=from_bounds(*extent, width_out, height_out), dst_crs="EPSG:3857",
        resampling=Resampling.nearest,
    )
    colors = np.array([
        [0, 0, 0, 0], [45, 212, 191, 160], [251, 146, 60, 240],
        [148, 163, 184, 215], [192, 132, 252, 255],
    ], dtype=np.uint8)
    output = BytesIO()
    Image.fromarray(colors[pixels]).save(output, format="PNG")
    return Response(output.getvalue(), media_type="image/png")
