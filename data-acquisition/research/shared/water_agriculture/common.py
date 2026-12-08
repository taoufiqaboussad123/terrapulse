"""Shared paths, territories and area weights for the water and agriculture Gold tables."""
from __future__ import annotations

import hashlib
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
from scipy import sparse

REPO = Path(__file__).resolve().parents[4]
LAKE = REPO / "data/lakehouse"
RAW = LAKE / "bronze/water_agriculture/water_agriculture"
SILVER = LAKE / "silver/water_agriculture"        # per-territory extracts, outside Git, rebuilt from RAW
GOLD = LAKE / "gold/water_agriculture"
GEOGRAPHY_VINTAGE = "tta-local-v1-bff6f82cc0895ee1"
GEO_DIR = LAKE / "silver/administrative_geography" / GEOGRAPHY_VINTAGE
BASIN_VINTAGE = "hydrobasins_v1c_lev08"
REGION = "ma:01"
EQUAL_AREA = 6933
LEVELS = {"region": "region", "province": "province", "prefecture": "province", "commune": "commune"}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def hydro_layer(folder: str, archive: str, layer: str) -> gpd.GeoDataFrame:
    # The spatial index inside these zips is not readable, so the layer is read whole and filtered afterwards.
    return gpd.read_file(f"zip://{(RAW / 'hydrography' / folder / archive).as_posix()}!{layer}")


def territories() -> gpd.GeoDataFrame:
    """Region, provinces, communes and the level 8 river basins that touch the region, in a fixed order (EPSG:4326)."""
    areas = pd.read_parquet(GEO_DIR / "admin_areas.parquet")
    adm = gpd.read_parquet(GEO_DIR / "admin_boundaries.geoparquet")[["geo_id", "geometry"]].merge(areas, on="geo_id")
    adm = adm[adm["geo_type"].isin(LEVELS)].to_crs(4326)
    adm = adm.assign(level=adm["geo_type"].map(LEVELS), geometry_version=GEOGRAPHY_VINTAGE)
    region = adm.loc[adm["geo_id"] == REGION, "geometry"].iloc[0]
    b = hydro_layer("hydrobasins", "hybas_af_lev01-12_v1c.zip", "hybas_af_lev08_v1c.shp")
    b = b[b.intersects(region)].to_crs(4326)
    ids = "hybas:" + b["HYBAS_ID"].astype("int64").astype(str)
    down = b["NEXT_DOWN"].astype("int64")
    basin = gpd.GeoDataFrame({
        "geo_id": ids, "geo_type": "hydrobasin_l08", "name": "Bassin " + b["HYBAS_ID"].astype("int64").astype(str),
        "level": "basin", "geometry_version": BASIN_VINTAGE, "upstream_area_km2": b["UP_AREA"].astype(float),
        "downstream_geo_id": np.where(down > 0, "hybas:" + down.astype(str), None)}, geometry=b.geometry, crs=4326)
    t = pd.concat([adm, basin], ignore_index=True)
    t["_o"] = t["level"].map({"region": 0, "province": 1, "commune": 2, "basin": 3})
    t = gpd.GeoDataFrame(t.sort_values(["_o", "geo_id"]).drop(columns="_o").reset_index(drop=True), crs=4326)
    ea = t.to_crs(EQUAL_AREA)
    t["area_km2"] = ea.area / 1e6
    t["share_in_region"] = (ea.intersection(ea.geometry.iloc[0]).area / ea.area).clip(0, 1)
    return t


def weights(t: gpd.GeoDataFrame, transform, shape) -> sparse.csr_matrix:
    """Intersection area (m2) of each territory (row) with each cell of a lon/lat grid (column, row-major)."""
    h, w = shape
    r, c = (a.ravel() for a in np.indices(shape))
    x0, y0, dx, dy = transform.c, transform.f, transform.a, transform.e
    from shapely import box
    cells = gpd.GeoDataFrame({"cell": np.arange(h * w)}, crs=4326,
                             geometry=box(x0 + c * dx, y0 + (r + 1) * dy, x0 + (c + 1) * dx, y0 + r * dy)).to_crs(EQUAL_AREA)
    terr = gpd.GeoDataFrame({"terr": np.arange(len(t))}, geometry=t.geometry.values, crs=4326).to_crs(EQUAL_AREA)
    j = gpd.overlay(terr, cells, how="intersection", keep_geom_type=True)
    return sparse.csr_matrix((j.area.values, (j["terr"], j["cell"])), shape=(len(t), h * w))


def area_mean(W: sparse.csr_matrix, x: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Area-weighted mean over the valid cells of x (time, cells). Returns (mean, valid area in m2), both (time, terr)."""
    ok = np.isfinite(x)
    area = (W @ ok.T.astype("float64")).T
    total = (W @ np.where(ok, x, 0).T.astype("float64")).T
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(area > 0, total / area, np.nan), area
