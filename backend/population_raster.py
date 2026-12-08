from io import BytesIO
from pathlib import Path

import numpy as np
from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

router = APIRouter(prefix="/api/population/experimental", tags=["population"])
REGIONAL_RELEASE = (
    Path(__file__).resolve().parents[1] / "data/lakehouse/candidates/regional_population_calibration"
)
REGION_ID = "ma:01"
PROVINCE_FILES = {
    "ma:01.051": "al_hoceima",
    "ma:01.151": "chefchaouen",
    "ma:01.227": "fahs_anjra",
    "ma:01.331": "larache",
    "ma:01.405": "ouezzane",
    "ma:01.511": "tanger_assilah",
    "ma:01.571": "tetouan",
    "ma:01.573": "m_diq_fnideq",
}
COLORS = [(20, 115, 135, 140), (100, 210, 170, 210), (254, 231, 92, 250)]


def raster_path(geo_id: str) -> Path:
    stem = PROVINCE_FILES.get(geo_id)
    if geo_id == REGION_ID:
        path = REGIONAL_RELEASE / "tta_population_rgph2024_settlement_calibrated_1km.tif"
    elif stem is not None:
        path = REGIONAL_RELEASE / "provinces_100m" / f"{stem}_population_rgph2024_settlement_calibrated_100m.tif"
    else:
        raise HTTPException(404, "No calibrated population raster for this geography")
    if not path.is_file():
        raise HTTPException(404, "The calibrated population raster is unavailable")
    return path


def map_extent(dataset):
    from rasterio.warp import transform_bounds

    return transform_bounds(dataset.crs, "EPSG:3857", *dataset.bounds)


def class_breaks(geo_id: str):
    return (100, 1000) if geo_id == REGION_ID else (10, 100)


@router.get("/{geo_id}/metadata")
def metadata(geo_id: str):
    import rasterio
    from rasterio.warp import transform_bounds

    with rasterio.open(raster_path(geo_id)) as dataset:
        west, south, east, north = transform_bounds("EPSG:3857", "EPSG:4326", *map_extent(dataset))
        tags = dataset.tags()
        population = float(dataset.read(1, masked=True).sum(dtype=np.float64))
    return {
        "bounds": [[south, west], [north, east]],
        "geo_id": geo_id,
        "name": tags["geography"],
        "source": tags["worldpop_source"],
        "year": int(tags["population_year"]),
        "calibration": tags["calibration"],
        "geography_vintage": tags["geography_vintage"],
        "unit": "estimated residents per native cell",
        "resolution_m": 1000 if geo_id == REGION_ID else 100,
        "population": population,
        "class_breaks": class_breaks(geo_id),
        "experimental": True,
    }


@router.get("/{geo_id}/raster.tif")
def geotiff(geo_id: str):
    path = raster_path(geo_id)
    return FileResponse(path, media_type="image/tiff", filename=path.name)


@router.get("/{geo_id}/overlay.png")
def overlay(geo_id: str):
    import rasterio
    from PIL import Image
    from rasterio.enums import Resampling
    from rasterio.warp import calculate_default_transform, reproject

    with rasterio.open(raster_path(geo_id)) as dataset:
        # Use the exact geographic footprint. Leaflet positions the four corners
        # in Web Mercator, so reproject the image before sending it.
        from rasterio.transform import from_bounds
        extent = map_extent(dataset)
        _, width, height = calculate_default_transform(
            dataset.crs, "EPSG:3857", dataset.width, dataset.height, *dataset.bounds
        )
        pixels = np.full((height, width), np.nan, dtype=np.float32)
        reproject(
            source=rasterio.band(dataset, 1),
            destination=pixels,
            dst_transform=from_bounds(*extent, width, height),
            dst_crs="EPSG:3857",
            dst_nodata=np.nan,
            resampling=Resampling.nearest,
        )

    valid = np.isfinite(pixels) & (pixels > 0)
    rgba = np.zeros((*pixels.shape, 4), dtype=np.uint8)
    rgba[valid] = np.asarray(COLORS, dtype=np.uint8)[np.digitize(pixels[valid], class_breaks(geo_id))]
    output = BytesIO()
    Image.fromarray(rgba).save(output, format="PNG")
    return Response(output.getvalue(), media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})
