"""Gold urban growth outlook: past expansion directions, likely future urban cells and the green land they cover.

Inputs:
  * GHS-BUILT-S R2023A, 100 m, Mollweide, tile R5_C18 (one zip per epoch, outside Git), --ghsl.
  * Overture buildings (Silver, one undated snapshot): tells which "future" cells already hold buildings today.
  * Administrative boundaries.
  * ESA WorldCover 2021 v200, 10 m (optional, outside Git), --worldcover. Without it the green land columns are null
    and water is not excluded from the trend scenarios.
  * Copernicus DEM GLO-30, 30 m (outside Git), --dem: slope, used by the growth model and to rule out steep land.

Run from the repository root:

    python data-acquisition/research/shared/urban_expansion/build_growth_outlook.py

Outputs go to data/lakehouse/gold/urban_growth_outlook/. Method and limits: GROWTH_OUTLOOK.md.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.vrt import WarpedVRT
from rasterio.warp import reproject, transform_bounds
from rasterio.windows import from_bounds
from scipy import ndimage
from sklearn.ensemble import HistGradientBoostingClassifier

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_expansion_gold import GEO_DIR, LAKE, MOLLWEIDE, OVERTURE, REPO, UTM, load_geography, sha256  # noqa: E402

METHOD_VERSION = "urban_growth_outlook_v0.2.0"
GOLD = LAKE / "gold/urban_growth_outlook"
LOCAL = REPO / "data-acquisition/research/local"
EPOCHS = (1975, 1990, 2000, 2010, 2020, 2030)
URBAN_M2 = 1_000                 # a 100 m cell is urban from 10% built-up surface
TOWN_MIN_HA = 30                 # urban cores of 2000 that get direction arrows
TOWN_MIN_GAIN_HA = 30
TOWN_REACH_M = 3_000             # new urban cells further from any core are not assigned to a town
ARROW_MIN_SHARE = 0.125          # a sector gets an arrow when it took more than an even share (1/8) of the growth
ARROW_MIN_HA = 10
STEEP_PERCENTILE = 99            # land steeper than 99% of the past growth is ruled out of the trend scenarios
SECTORS = ("nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest")
SCENARIOS = ("ghsl_2030", "trend_2030", "trend_2040")
# WorldCover classes counted as green land. Bare, built-up, water, snow and moss are not.
GREEN = {"trees": (10, 95), "shrubland": (20,), "grassland": (30,), "cropland": (40,), "wetland": (90,)}
SEED = 0
MODELS = 10                      # scores are averaged over this many seeds: one model alone moves by several points


def read_epoch(folder: Path, year: int, bounds):
    name = f"GHS_BUILT_S_E{year}_GLOBE_R2023A_54009_100_V1_0_R5_C18"
    with rasterio.open(f"/vsizip/{(folder / name).as_posix()}.zip/{name}.tif") as source:
        window = from_bounds(*bounds, source.transform).round_offsets().round_lengths()
        band = source.read(1, window=window)
        return np.where(band == source.nodata, 0, band).astype("float32"), band == source.nodata, source.window_transform(window)


def footprints_per_cell(transform, shape):
    """Overture footprint area (m2) per 100 m cell, each building counted at its centroid."""
    buildings = gpd.read_parquet(OVERTURE / "tta_building.parquet", columns=["geometry"]).to_crs(MOLLWEIDE)
    centre = buildings.centroid
    col = np.floor((centre.x.values - transform.c) / 100).astype(int)
    row = np.floor((transform.f - centre.y.values) / 100).astype(int)
    inside = (col >= 0) & (row >= 0) & (col < shape[1]) & (row < shape[0])
    area = np.zeros(shape)
    np.add.at(area, (row[inside], col[inside]), buildings.area.values[inside])
    return area


def slope_per_cell(tiles, transform, shape):
    """Mean slope (degrees) of each 100 m cell. The gradient is taken at 30 m in UTM, where angles and distances hold."""
    cells = rasterio.transform.array_bounds(*shape, transform)
    w, s, e, n = transform_bounds(MOLLWEIDE, UTM, *cells)
    res = 30.0
    left, top = np.floor(w / res) * res - 300, np.ceil(n / res) * res + 300
    width, height = int((e - left) / res) + 20, int((top - s) / res) + 20
    utm = rasterio.Affine(res, 0, left, 0, -res, top)
    height_m = np.full((height, width), np.nan, "float32")
    for tile in tiles:
        with rasterio.open(tile) as source, WarpedVRT(source, crs=f"EPSG:{UTM}", transform=utm, width=width, height=height,
                                                      resampling=Resampling.bilinear, nodata=-9999, tolerance=0.01) as vrt:
            band = vrt.read(1)
        height_m = np.where(np.isnan(height_m) & (band != -9999), band, height_m)
    dy, dx = np.gradient(height_m, res)
    slope = np.degrees(np.arctan(np.hypot(dx, dy))).astype("float32")
    out = np.full(shape, np.nan, "float32")
    reproject(slope, out, src_transform=utm, src_crs=f"EPSG:{UTM}", dst_transform=transform, dst_crs=MOLLWEIDE,
              src_nodata=np.nan, dst_nodata=np.nan, resampling=Resampling.average)
    return out


# --- past directions -----------------------------------------------------------------------------------------

def bearing_sector(dx, dy):
    """Index in SECTORS of a displacement east (dx) and north (dy)."""
    return np.round(np.degrees(np.arctan2(dx, dy)) / 45).astype(int) % 8


def directions(urban_start, new, commune, names, geo_ids, transform):
    """Growth of each urban core by compass sector. Arrows run from the old edge to the outer part of the growth."""
    labels, count = ndimage.label(ndimage.binary_dilation(urban_start, np.ones((3, 3))), np.ones((3, 3)))
    labels = np.where(urban_start, labels, 0)
    size = np.bincount(labels.ravel(), minlength=count + 1)
    size[0] = 0
    cores = [i for i in np.argsort(-size, kind="stable") if size[i] >= TOWN_MIN_HA]
    seeds = np.where(np.isin(labels, cores), labels, 0)
    distance, index = ndimage.distance_transform_edt(seeds == 0, return_indices=True)
    nearest = np.where(distance * 100 <= TOWN_REACH_M, seeds[tuple(index)], 0)
    to_lonlat = Transformer.from_crs(MOLLWEIDE, 4326, always_xy=True)
    rows, used, assigned = [], {}, 0
    for core in cores:
        cy, cx = np.nonzero(seeds == core)
        gy, gx = np.nonzero((nearest == core) & new)
        if len(gy) < TOWN_MIN_GAIN_HA:
            continue
        assigned += len(gy)
        communes = np.bincount(commune[cy, cx])
        communes[0] = 0
        c = communes.argmax() - 1
        used[c] = used.get(c, 0) + 1
        town = names[c] if used[c] == 1 else f"{names[c]} (noyau {used[c]})"
        # Work in local metres east/north: Mollweide is sheared away from its central meridian.
        def lonlat(r, q):
            return to_lonlat.transform(transform.c + 100 * (q + 0.5), transform.f - 100 * (r + 0.5))
        lon, lat = lonlat(cy, cx)
        lon0, lat0 = lon.mean(), lat.mean()
        kx, ky = 111_320 * np.cos(np.radians(lat0)), 111_132
        ex, ey = (lon - lon0) * kx, (lat - lat0) * ky
        lon, lat = lonlat(gy, gx)
        nx, ny = (lon - lon0) * kx, (lat - lat0) * ky
        core_sector, new_sector = bearing_sector(ex, ey), bearing_sector(nx, ny)
        for s, label in enumerate(SECTORS):
            grown = new_sector == s
            hectares = int(grown.sum())
            share = hectares / len(gy)
            row = {"town": town, "commune_geo_id": geo_ids[c], "sector": label, "bearing_deg": 45 * s, "new_urban_ha": hectares,
                   "share_pct": 100 * share, "town_new_urban_ha": len(gy), "town_urban_ha_2000": int(size[core]),
                   "has_arrow": share > ARROW_MIN_SHARE and hectares >= ARROW_MIN_HA,
                   "start_longitude": np.nan, "start_latitude": np.nan, "end_longitude": np.nan, "end_latitude": np.nan}
            if row["has_arrow"]:
                # Mean direction of the growth inside the sector, not the sector axis.
                ux, uy = nx[grown].mean(), ny[grown].mean()
                ux, uy = np.array([ux, uy]) / np.hypot(ux, uy)
                old = np.hypot(ex, ey)[core_sector == s]
                start = np.percentile(old, 75) if len(old) else 0.0
                end = max(np.percentile(np.hypot(nx, ny)[grown], 85), start + 600)
                row |= {"start_longitude": lon0 + ux * start / kx, "start_latitude": lat0 + uy * start / ky,
                        "end_longitude": lon0 + ux * end / kx, "end_latitude": lat0 + uy * end / ky}
            rows.append(row)
    return pd.DataFrame(rows), assigned


# --- future cells --------------------------------------------------------------------------------------------

def features(built, previous, slope=None):
    """Predictors known at one date: built-up surface around the cell, distance to the urban edge, recent growth nearby, slope."""
    urban = built >= URBAN_M2
    recent = (urban & (previous < URBAN_M2)).astype("float32")
    layers = [built, ndimage.distance_transform_edt(~urban).astype("float32")]
    layers += [ndimage.uniform_filter(built, 2 * r + 1, mode="constant") for r in (1, 3, 5, 10, 20)]
    layers += [ndimage.uniform_filter(recent, 2 * r + 1, mode="constant") for r in (3, 10, 20)]
    if slope is not None:
        layers.append(slope)
    return np.stack(layers, axis=-1)


def fit(before, start, end, land, slope=None):
    candidates = land & (start < URBAN_M2)
    x, y = features(start, before, slope)[candidates], (end >= URBAN_M2)[candidates]
    return [HistGradientBoostingClassifier(max_iter=200, learning_rate=0.08, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=1.0,
                                           early_stopping=False, random_state=SEED + i).fit(x, y) for i in range(MODELS)]


def allocate(score, candidates, province, demand):
    """In each province, the `demand` candidate cells with the highest score."""
    chosen = np.zeros(score.shape, bool)
    for p, wanted in demand.items():
        cells = np.flatnonzero((candidates & (province == p)).ravel())
        best = cells[np.argsort(-score.ravel()[cells], kind="stable")[:wanted]]
        chosen.ravel()[best] = True
    return chosen


def steep_limit(slope, new):
    return float(np.nanpercentile(slope[new], STEEP_PERCENTILE))


def predict(models, built, previous, candidates, slope=None):
    score = np.zeros(built.shape)
    x = features(built, previous, slope)[candidates]
    score[candidates] = np.mean([model.predict_proba(x)[:, 1] for model in models], axis=0)
    return score


def count_by(province, mask):
    return {int(p): int(((province == p) & mask).sum()) for p in np.unique(province) if p}


def accuracy(chosen, truth):
    hits = int((chosen & truth).sum())
    near = ndimage.distance_transform_edt(~truth) <= 3
    return {"hits": hits, "hit_rate_pct": 100 * hits / int(truth.sum()),
            "figure_of_merit_pct": 100 * hits / int((chosen | truth).sum()),
            "within_300m_pct": 100 * int((chosen & near).sum()) / int(chosen.sum())}


def validate(built, land, province, slope):
    """Trained on 2000-2010 only, asked to place the growth of 2010-2020, then compared with what happened."""
    candidates, truth = land & (built[2010] < URBAN_M2), land & (built[2010] < URBAN_M2) & (built[2020] >= URBAN_M2)
    demand = count_by(province, truth)
    distance = ndimage.distance_transform_edt(built[2010] < URBAN_M2)
    noise = np.random.default_rng(SEED).random(distance.shape)
    # The slope limit is learnt on the training period too.
    limit = steep_limit(slope, land & (built[2000] < URBAN_M2) & (built[2010] >= URBAN_M2))
    with_slope = predict(fit(built[1990], built[2000], built[2010], land, slope), built[2010], built[2000], candidates, slope)
    scores = {"model": np.where(slope > limit, -1, with_slope),
              "model_without_slope": predict(fit(built[1990], built[2000], built[2010], land), built[2010], built[2000], candidates),
              "baseline_nearest_to_urban_edge": -distance + 0.01 * noise,
              "baseline_random_within_500m_of_urban": np.where(distance <= 5, noise, -1)}
    return {"train": "2000-2010", "test": "2010-2020", "new_urban_ha_test": int(truth.sum()),
            **{name: accuracy(allocate(score, candidates, province, demand), truth) for name, score in scores.items()}}


def trend(built, land, province, buildable, slope):
    """Continue the 2000-2020 pace of each province, placed where the model expects new urban cells."""
    pace = count_by(province, land & (built[2000] < URBAN_M2) & (built[2020] >= URBAN_M2))
    demand = {p: round(n / 2) for p, n in pace.items()}             # 20 observed years -> 10 projected years
    models = fit(built[2000], built[2010], built[2020], land, slope)
    typical = float(built[2020][land & (built[2010] < URBAN_M2) & (built[2020] >= URBAN_M2)].mean())
    previous, current, reached = built[2010], built[2020], {}
    for year in (2030, 2040):
        candidates = buildable & (current < URBAN_M2)
        chosen = allocate(predict(models, current, previous, candidates, slope), candidates, province, demand)
        previous, current = current, np.where(chosen, typical, current).astype("float32")
        reached[year] = chosen
    return {"trend_2030": reached[2030], "trend_2040": reached[2030] | reached[2040]}, typical


# --- green land ----------------------------------------------------------------------------------------------

def worldcover_tiles(folder: Path, bounds) -> list[Path]:
    """The 2021 tiles that touch the lon/lat bounds. The 2020 map uses another algorithm (v100) and is never mixed in."""
    tiles = []
    for path in sorted(folder.rglob("ESA_WorldCover_10m_2021_v200_*_Map.tif")) if folder.is_dir() else []:
        with rasterio.open(path) as source:
            if not rasterio.coords.disjoint_bounds(source.bounds, bounds):
                tiles.append(path)
    return tiles


def green_per_cell(tiles, transform, shape, block=100):
    """Hectares of each green class and of water per 100 m cell, plus the share of the cell covered by the land-cover map."""
    crs = rasterio.crs.CRS.from_string(MOLLWEIDE)
    fine = transform * transform.scale(0.1)
    totals = {name: np.zeros(shape, "float32") for name in (*GREEN, "water", "covered")}
    sources = [rasterio.open(t) for t in tiles]
    vrts = [WarpedVRT(s, crs=crs, transform=fine, width=shape[1] * 10, height=shape[0] * 10, resampling=Resampling.nearest, nodata=0)
            for s in sources]
    try:
        for top in range(0, shape[0], block):
            rows = min(block, shape[0] - top)
            window = rasterio.windows.Window(0, top * 10, shape[1] * 10, rows * 10)
            codes = np.zeros((rows * 10, shape[1] * 10), "uint8")
            for vrt in vrts:
                codes = np.where(codes == 0, vrt.read(1, window=window), codes)
            cells = codes.reshape(rows, 10, shape[1], 10)
            for name, classes in (*GREEN.items(), ("water", (80,)), ("covered", None)):
                hit = cells > 0 if classes is None else np.isin(cells, classes)
                totals[name][top:top + rows] = hit.sum(axis=(1, 3)) / 100
    finally:
        for dataset in (*vrts, *sources):
            dataset.close()
    return totals


# --- assembly ------------------------------------------------------------------------------------------------

def summary(scenarios, occupied, green, typical, unit, unit_ids):
    """One row per unit and scenario. Land already holding buildings today is counted apart and never as a loss."""
    n = len(unit_ids) + 1
    def total(values):
        return np.bincount(unit.ravel(), weights=np.asarray(values, dtype=float).ravel(), minlength=n)[1:]
    rows = []
    for name, cells in scenarios.items():
        future = cells & ~occupied
        d = pd.DataFrame({"geo_id": unit_ids, "scenario": name, "new_urban_ha": total(future), "already_built_ha": total(cells & occupied)})
        for label in GREEN:
            d[f"{label}_at_risk_ha"] = total(green[label] * future) if green else np.nan
            d[f"{label}_today_ha"] = total(green[label]) if green else np.nan
        d["green_at_risk_ha"] = d[[f"{label}_at_risk_ha" for label in GREEN]].sum(axis=1, min_count=1)
        d["green_today_ha"] = d[[f"{label}_today_ha" for label in GREEN]].sum(axis=1, min_count=1)
        d["green_sealed_low_ha"] = d["green_at_risk_ha"] * typical / 10_000
        rows.append(d)
    return pd.concat(rows, ignore_index=True)


def build(ghsl: Path, worldcover: Path, dem: Path) -> dict:
    com, areas, region_id = load_geography()
    moll = com.to_crs(MOLLWEIDE)
    built = {}
    for year in EPOCHS:
        built[year], nodata, transform = read_epoch(ghsl, year, moll.total_bounds)
    shape = built[2020].shape
    commune = rasterize(zip(moll.geometry, range(1, len(com) + 1)), shape, transform=transform, dtype="int32")
    land = (commune > 0) & ~nodata
    provinces = sorted(com["province_geo_id"].unique())
    lookup = np.array([0, *(provinces.index(p) + 1 for p in com["province_geo_id"])])
    province = np.where(land, lookup[commune], 0)
    occupied = footprints_per_cell(transform, shape) >= URBAN_M2

    tiles = worldcover_tiles(worldcover, tuple(com.to_crs(4326).total_bounds))
    green = green_per_cell(tiles, transform, shape) if tiles else None
    if green:
        covered = float(green["covered"][land].mean())
        if covered < 0.99:
            raise ValueError(f"WorldCover tiles cover only {covered:.1%} of the region")

    dem_tiles = []
    for path in sorted(dem.rglob("Copernicus_DSM_COG_10_*_DEM.tif")):
        with rasterio.open(path) as source:
            if not rasterio.coords.disjoint_bounds(source.bounds, tuple(com.to_crs(4326).total_bounds)):
                dem_tiles.append(path)
    if not dem_tiles:
        raise FileNotFoundError(f"No Copernicus DEM tile in {dem}")
    slope = slope_per_cell(dem_tiles, transform, shape)
    if np.isnan(slope[land]).any():
        raise ValueError("The Copernicus DEM tiles do not cover the whole region")

    new_past = land & (built[2000] < URBAN_M2) & (built[2020] >= URBAN_M2)
    arrows, assigned = directions(land & (built[2000] >= URBAN_M2), new_past, commune, com["name"].tolist(), com["geo_id"].tolist(), transform)
    checks = validate(built, land, province, slope)
    limit = steep_limit(slope, new_past)
    buildable = land & (slope <= limit) & ((green["water"] < 0.5) if green else True)
    projected, typical = trend(built, land, province, buildable, slope)
    scenarios = {"ghsl_2030": land & (built[2020] < URBAN_M2) & (built[2030] >= URBAN_M2), **projected}

    anything = np.logical_or.reduce(list(scenarios.values())) & ~occupied
    r, q = np.nonzero(anything)
    cells = pd.DataFrame({"commune_geo_id": com["geo_id"].values[commune[r, q] - 1]})
    to_lonlat = Transformer.from_crs(MOLLWEIDE, 4326, always_xy=True)
    for i, (dx, dy) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)), start=1):
        cells[f"lon{i}"], cells[f"lat{i}"] = to_lonlat.transform(transform.c + 100 * (q + dx), transform.f - 100 * (r + dy))
    for name, mask in scenarios.items():
        cells[name] = mask[r, q]
    cells["slope_deg"] = slope[r, q]
    for label in GREEN:
        cells[f"{label}_ha"] = green[label][r, q] if green else np.nan

    S = summary(scenarios, occupied, green, typical, np.where(land, commune, 0), com["geo_id"].tolist())
    P = summary(scenarios, occupied, green, typical, province, provinces)
    R = summary(scenarios, occupied, green, typical, land.astype("int32"), [region_id])
    outlook = pd.concat([S.assign(geo_type="commune"), P.assign(geo_type="province"), R.assign(geo_type="region")], ignore_index=True)
    outlook.insert(1, "name", outlook["geo_id"].map(areas.set_index("geo_id")["name"]))
    vintage = com["geography_vintage"].iloc[0]
    for table in (arrows, cells, outlook):
        table["geography_vintage"] = vintage
        table["method_version"] = METHOD_VERSION

    inputs = {p.relative_to(REPO).as_posix(): sha256(p) for p in (GEO_DIR / "admin_boundaries.geoparquet", OVERTURE / "tta_building.parquet")}
    manifest = {
        "method_version": METHOD_VERSION, "status": "research_candidate", "geography_vintage": vintage,
        "source": "GHS-BUILT-S R2023A, 100 m (JRC); Overture buildings" + ("; ESA WorldCover 2021 v200" if tiles else "") + "; Copernicus DEM GLO-30",
        "land_cover": "ESA WorldCover 2021 v200, 10 m" if tiles else None,
        "past_period": [2000, 2020], "models_averaged": MODELS,
        "scenarios": {
            "ghsl_2030": "GHSL's own 2030 projection",
            "trend_2030": "2000-2020 pace of each province continued to 2030, placed by the growth model",
            "trend_2040": "Same, continued to 2040 (includes the 2030 cells)"},
        "assumptions": {"urban_cell_built_share_pct": URBAN_M2 / 100, "town_min_ha_2000": TOWN_MIN_HA, "town_reach_m": TOWN_REACH_M,
                        "arrow_min_share_pct": 100 * ARROW_MIN_SHARE, "typical_built_share_of_new_cell_pct": typical / 100,
                        "already_built": "Overture footprints cover at least 10% of the cell", "green_classes": GREEN},
        "slope": {"limit_deg": limit, "limit_rule": f"{STEEP_PERCENTILE}th percentile of the cells urbanised 2000-2020",
                  "land_above_limit_pct": 100 * float((slope[land] > limit).mean()),
                  "median_deg": {"region": float(np.median(slope[land])), "urbanised_2000_2020": float(np.median(slope[new_past])),
                                 **{name: float(np.median(slope[mask & ~occupied])) for name, mask in scenarios.items()}},
                  "cells_above_limit": {name: int((mask & ~occupied & (slope > limit)).sum()) for name, mask in scenarios.items()}},
        "validation": checks,
        "totals": {"new_urban_ha_2000_2020": int(new_past.sum()), "assigned_to_a_town_ha": assigned},
        "inputs": {**inputs, **{p.name: sha256(p) for p in [*sorted(ghsl.glob("GHS_BUILT_S_*_100_*.zip")), *tiles, *dem_tiles]}},
        "rows": {"directions": len(arrows), "cells": len(cells), "outlook": len(outlook)}}
    return {"growth_directions": arrows, "growth_cells_100m": cells, "growth_outlook": outlook, "manifest": manifest}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ghsl", type=Path, default=LOCAL / "ghsl_100m", help="folder holding the 100 m GHSL zip files")
    ap.add_argument("--worldcover", type=Path, default=LAKE / "bronze/worldcover", help="folder holding the ESA WorldCover 2021 tiles")
    ap.add_argument("--dem", type=Path, default=LAKE / "bronze/dem", help="folder holding the Copernicus DEM GLO-30 tiles")
    ap.add_argument("--out", type=Path, default=GOLD)
    args = ap.parse_args(argv)
    result = build(args.ghsl, args.worldcover, args.dem)
    args.out.mkdir(parents=True, exist_ok=True)
    manifest = result.pop("manifest")
    for name, table in result.items():
        table.to_parquet(args.out / f"{name}.parquet", index=False)
    result["growth_outlook"].to_csv(args.out / "growth_outlook.csv", index=False, encoding="utf-8")
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"rows": manifest["rows"], "slope": manifest["slope"], "validation": manifest["validation"], "totals": manifest["totals"]}, indent=1))
    if manifest["land_cover"] is None:
        print(f"No WorldCover 2021 tile in {args.worldcover}: green land columns are null.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
