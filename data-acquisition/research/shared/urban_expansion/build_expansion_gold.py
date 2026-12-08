"""Gold urban expansion analytics for Tanger-Tetouan-Al Hoceima, 1975-2030.

Inputs:
  * GHSL R2023A global 1 km Mollweide rasters, as downloaded (one zip per product and epoch):
    BUILT_S (built-up surface, m2), BUILT_V (built-up volume, m3), POP (residents), SMOD (degree of urbanisation).
    They stay outside Git; pass their folder with --ghsl.
  * Overture buildings and places (Silver, one undated snapshot): used to check recent built-up surface
    and to count places, never to measure change.
  * Administrative boundaries; Gold access analytics when present (to relate growth to access).

Run from the repository root:

    python data-acquisition/research/shared/urban_expansion/build_expansion_gold.py \
        --ghsl data-acquisition/research/local/ghsl

Outputs go to data/lakehouse/gold/urban_expansion/. Epochs 2025 and 2030 are GHSL projections.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import warnings
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds

warnings.filterwarnings("ignore", category=UserWarning)

METHOD_VERSION = "urban_expansion_v0.1.0"
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
LAKE = REPO / "data" / "lakehouse"
GOLD = LAKE / "gold" / "urban_expansion"
GEO_DIR = LAKE / "silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1"
OVERTURE = LAKE / "silver/overture_maps/manual-ee16f00e790dc5db"
ACCESS = LAKE / "gold/access_analytics/commune_access_indicators.geoparquet"

MOLLWEIDE = "ESRI:54009"
UTM = 32630
PRODUCTS = ("BUILT_S", "BUILT_V", "POP", "SMOD")
FIRST_PROJECTION = 2025                  # GHSL R2023A: 2025 and 2030 are projected epochs
BUILT_THRESHOLD_M2 = 20_000              # a 1 km cell counts as built from the first epoch with >= 2% built-up surface
URBAN_SMOD = 21                          # SMOD classes 21-30 are urban (suburban, semi-dense, dense, urban centre)
SMOD_LABELS = {10: "water", 11: "very_low_density_rural", 12: "low_density_rural", 13: "rural_cluster",
               21: "suburban", 22: "semi_dense_urban", 23: "dense_urban", 30: "urban_centre"}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def load_geography():
    areas = pd.read_parquet(GEO_DIR / "admin_areas.parquet")
    bnd = gpd.read_parquet(GEO_DIR / "admin_boundaries.geoparquet").merge(areas, on="geo_id")
    com = bnd[bnd["geo_type"] == "commune"].copy().reset_index(drop=True)
    com["province_geo_id"] = com["parent_geo_id"]
    com["province_name"] = com["parent_geo_id"].map(areas.set_index("geo_id")["name"])
    com["area_km2"] = com.to_crs(UTM).area / 1e6
    return com, areas, bnd[bnd["geo_type"] == "region"]["geo_id"].iloc[0]


def read_ghsl(folder: Path, com: gpd.GeoDataFrame) -> tuple[pd.DataFrame, dict, dict]:
    """Clip every product and epoch to the region. One row per 1 km cell whose centre falls in a commune."""
    moll = com.to_crs(MOLLWEIDE)
    w, s, e, n = moll.total_bounds
    arrays, files, grid = {}, {}, None
    for path in sorted(folder.glob("GHS_*.zip")):
        m = re.search(r"GHS_([A-Z_]+)_E(\d{4})_GLOBE_(R\d{4}[A-Z])_54009_1000", path.name)
        if not m or m.group(1) not in PRODUCTS:
            continue
        with rasterio.open(f"/vsizip/{path.as_posix()}/{path.name.replace('.zip', '.tif')}") as r:
            win = from_bounds(w - 1000, s - 1000, e + 1000, n + 1000, r.transform).round_offsets().round_lengths()
            a = r.read(1, window=win).astype("float64")
            if r.nodata is not None:
                a[a == r.nodata] = np.nan
            tr = r.window_transform(win)
            if grid is None:
                grid = (tr, a.shape)
            elif grid != (tr, a.shape):
                raise ValueError(f"{path.name} is not on the same grid as the other GHSL rasters")
        arrays[(m.group(1), int(m.group(2)))] = a
        files[path.name] = {"release": m.group(3), "bytes": path.stat().st_size}
    if not arrays:
        raise FileNotFoundError(f"No GHSL zip found in {folder}")
    tr, shape = grid
    rows, cols = np.indices(shape)
    xs, ys = (np.asarray(v) for v in rasterio.transform.xy(tr, rows.ravel(), cols.ravel()))
    pts = gpd.GeoDataFrame({"i": np.arange(rows.size)}, geometry=gpd.points_from_xy(xs, ys), crs=MOLLWEIDE)
    j = gpd.sjoin(pts, moll[["geo_id", "geometry"]], predicate="within")
    j = j[~j.index.duplicated()]
    cells = pd.DataFrame({"geo_id": j["geo_id"].values, "x": xs[j["i"].values], "y": ys[j["i"].values]})
    for (prod, year), a in arrays.items():
        cells[f"{prod}_{year}"] = a.ravel()[j["i"].values]
    years = {p: sorted(y for (q, y) in arrays if q == p) for p in PRODUCTS}
    # lon/lat of the cell centre and of its bounding box, for drawing
    t = Transformer.from_crs(MOLLWEIDE, 4326, always_xy=True)
    cells["cell_longitude"], cells["cell_latitude"] = t.transform(cells["x"].values, cells["y"].values)
    corners = [t.transform(cells["x"].values + dx, cells["y"].values + dy) for dx in (-500, 500) for dy in (-500, 500)]
    cells["lon_min"], cells["lon_max"] = np.min([c[0] for c in corners], axis=0), np.max([c[0] for c in corners], axis=0)
    cells["lat_min"], cells["lat_max"] = np.min([c[1] for c in corners], axis=0), np.max([c[1] for c in corners], axis=0)
    return cells, years, files


def cagr(end, start, years):
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where((start > 0) & (end > 0), 100 * ((end / start) ** (1 / years) - 1), np.nan)


def series(cells: pd.DataFrame, years: dict, by: str) -> pd.DataFrame:
    """Long table: one row per unit and epoch."""
    out = []
    g = cells.groupby(by)
    for year in years["BUILT_S"]:
        d = pd.DataFrame({"built_surface_km2": g[f"BUILT_S_{year}"].sum() / 1e6,
                          "built_volume_mm3": g[f"BUILT_V_{year}"].sum() / 1e6 if year in years["BUILT_V"] else np.nan,
                          "population": g[f"POP_{year}"].sum() if year in years["POP"] else np.nan,
                          "cells": g.size()})
        if year in years["SMOD"]:
            urban = cells[f"SMOD_{year}"] >= URBAN_SMOD
            d["urban_cells"] = urban.groupby(cells[by]).sum()
            d["urban_centre_cells"] = (cells[f"SMOD_{year}"] == 30).groupby(cells[by]).sum()
        d["year"] = year
        out.append(d.reset_index().rename(columns={by: "geo_id"}))
    s = pd.concat(out, ignore_index=True)
    s["mean_building_height_m"] = s["built_volume_mm3"] / s["built_surface_km2"].replace(0, np.nan)
    s["built_m2_per_capita"] = 1e6 * s["built_surface_km2"] / s["population"].replace(0, np.nan)
    s["urban_cells_share_pct"] = 100 * s["urban_cells"] / s["cells"]
    s["is_projection"] = s["year"] >= FIRST_PROJECTION
    return s.sort_values(["geo_id", "year"]).reset_index(drop=True)


def profile(built_growth, pop_growth, ratio):
    """Reading of the land-consumption / population-growth pair over one period."""
    return np.select(
        [built_growth < 5, pop_growth <= 0, ratio > 1.25, ratio < 0.8],
        ["stable", "building_without_population_growth", "sprawl", "densification"], "balanced")


def indicators(S: pd.DataFrame, com_or_units: pd.DataFrame) -> pd.DataFrame:
    """Wide table from the long series. `com_or_units` must hold geo_id and area_km2."""
    def at(col, year):
        return S[S["year"] == year].set_index("geo_id")[col].reindex(com_or_units["geo_id"]).values

    T = com_or_units.copy()
    for y in (1975, 2000, 2010, 2020, 2025, 2030):
        T[f"built_km2_{y}"] = at("built_surface_km2", y)
    for y in (1975, 2000, 2010, 2025, 2030):
        T[f"population_ghsl_{y}"] = at("population", y)
    T["built_gain_km2_2000_2020"] = T["built_km2_2020"] - T["built_km2_2000"]
    T["built_growth_pct_2000_2020"] = 100 * (T["built_km2_2020"] / T["built_km2_2000"].replace(0, np.nan) - 1)
    T["built_cagr_pct_1975_2000"] = cagr(T["built_km2_2000"], T["built_km2_1975"], 25)
    T["built_cagr_pct_2000_2020"] = cagr(T["built_km2_2020"], T["built_km2_2000"], 20)
    T["built_share_of_area_pct_2020"] = 100 * T["built_km2_2020"] / T["area_km2"]
    T["population_gain_2000_2025"] = T["population_ghsl_2025"] - T["population_ghsl_2000"]
    T["population_cagr_pct_2000_2010"] = cagr(T["population_ghsl_2010"], T["population_ghsl_2000"], 10)
    T["population_cagr_pct_2010_2025"] = cagr(T["population_ghsl_2025"], T["population_ghsl_2010"], 15)
    T["population_density_km2_2025"] = T["population_ghsl_2025"] / T["area_km2"]
    for y in (2000, 2025):
        T[f"built_m2_per_capita_{y}"] = 1e6 * T[f"built_km2_{y}"] / T[f"population_ghsl_{y}"].replace(0, np.nan)
    T["mean_building_height_m_2000"], T["mean_building_height_m_2020"] = at("mean_building_height_m", 2000), at("mean_building_height_m", 2020)
    T["mean_building_height_change_m_2000_2020"] = T["mean_building_height_m_2020"] - T["mean_building_height_m_2000"]
    # SDG 11.3.1: ratio of land consumption rate to population growth rate, over 2010-2025 (2025 is a projection)
    with np.errstate(divide="ignore", invalid="ignore"):
        lcr = np.log(T["built_km2_2025"] / T["built_km2_2010"]) / 15
        pgr = np.log(T["population_ghsl_2025"] / T["population_ghsl_2010"]) / 15
        T["land_consumption_rate_pct_2010_2025"] = 100 * lcr
        T["population_growth_rate_pct_2010_2025"] = 100 * pgr
        T["lcrpgr_2010_2025"] = np.where(pgr > 0, lcr / pgr, np.nan)
    T["expansion_profile"] = profile(100 * (T["built_km2_2025"] / T["built_km2_2010"].replace(0, np.nan) - 1),
                                     T["population_growth_rate_pct_2010_2025"].fillna(0), T["lcrpgr_2010_2025"])
    for y in (1975, 2020):
        T[f"urban_cells_share_pct_{y}"] = at("urban_cells_share_pct", y)
    T["cells_turned_urban_1975_2020"] = at("urban_cells", 2020) - at("urban_cells", 1975)
    return T


def overture(com: gpd.GeoDataFrame) -> pd.DataFrame | None:
    """Building count, footprint area and place count per commune from the undated Overture snapshot."""
    buildings = OVERTURE / "tta_building.parquet"
    if not buildings.exists():
        return None
    b = gpd.read_parquet(buildings, columns=["id", "geometry"]).set_crs(4326, allow_override=True).to_crs(UTM)
    b["footprint_m2"] = b.area
    b["geometry"] = b.geometry.centroid
    j = gpd.sjoin(b, com[["geo_id", "geometry"]].to_crs(UTM), predicate="within")
    out = j.groupby("geo_id").agg(overture_buildings=("id", "size"), overture_footprint_km2=("footprint_m2", lambda s: s.sum() / 1e6),
                                  overture_median_footprint_m2=("footprint_m2", "median"))
    places = OVERTURE / "tta_place.parquet"
    if places.exists():
        p = gpd.read_parquet(places, columns=["id", "geometry"]).set_crs(4326, allow_override=True)
        pj = gpd.sjoin(p, com[["geo_id", "geometry"]].to_crs(4326), predicate="within")
        out["overture_places"] = pj.groupby("geo_id").size()
    return out


def build(ghsl: Path) -> dict:
    com, areas, region_id = load_geography()
    cells, years, files = read_ghsl(ghsl, com)
    cells = cells.merge(com[["geo_id", "province_geo_id"]], on="geo_id")
    cells["region_geo_id"] = region_id
    print(f"GHSL cells in the region: {len(cells)} | epochs {years['BUILT_S'][0]}-{years['BUILT_S'][-1]} | population epochs {years['POP']}")

    S = series(cells, years, "geo_id")
    base = com[["geo_id", "geography_vintage", "name", "name_ar", "commune_type", "province_geo_id", "province_name", "area_km2"]]
    T = indicators(S, pd.DataFrame(base))
    ov = overture(com)
    if ov is not None:
        T = T.merge(ov, left_on="geo_id", right_index=True, how="left")
        T[["overture_buildings", "overture_places"]] = T[["overture_buildings", "overture_places"]].fillna(0).astype(int)
        T["overture_footprint_km2"] = T["overture_footprint_km2"].fillna(0.0)
        T["overture_to_ghsl_built_ratio_2025"] = T["overture_footprint_km2"] / T["built_km2_2025"].replace(0, np.nan)
        T["overture_places_per_1000_inhabitants"] = 1000 * T["overture_places"] / T["population_ghsl_2025"].replace(0, np.nan)
    if ACCESS.exists():      # growth against access: where is the population growing while services are far?
        a = pd.read_parquet(ACCESS, columns=["geo_id", "access_index", "health_access_index", "school_access_index",
                                             "hospital_time_median_min", "school_any_time_median_min", "priority_class"])
        T = T.merge(a, on="geo_id", how="left")
        fast = T["population_cagr_pct_2010_2025"] >= T["population_cagr_pct_2010_2025"].quantile(2 / 3)
        weak = T["access_index"] >= T["access_index"].quantile(2 / 3)
        T["growth_access_profile"] = np.select([fast & weak, fast, weak], ["growing_and_poorly_served", "growing_and_served", "stagnant_and_poorly_served"], "stagnant_and_served")
    T["method_version"] = METHOD_VERSION

    # territories: province and region, recomputed from cells
    names = areas.set_index("geo_id")["name"]
    terr_series, terr_ind = [], []
    for level, by in (("province", "province_geo_id"), ("region", "region_geo_id")):
        s = series(cells, years, by)
        s.insert(1, "geo_type", level)
        terr_series.append(s)
        units = pd.DataFrame({"geo_id": sorted(cells[by].unique())})
        units["area_km2"] = units["geo_id"].map(com.groupby(by)["area_km2"].sum() if by == "province_geo_id" else {region_id: com["area_km2"].sum()})
        t = indicators(s, units)
        t.insert(1, "geo_type", level)
        t.insert(2, "name", t["geo_id"].map(names))
        terr_ind.append(t)
    TS, TI = pd.concat(terr_series, ignore_index=True), pd.concat(terr_ind, ignore_index=True)
    TS.insert(2, "name", TS["geo_id"].map(names))
    for d in (S, TS, TI):
        d["method_version"] = METHOD_VERSION
    S.insert(1, "name", S["geo_id"].map(names))

    # 1 km grid for the map: when was each cell first built, what is it today
    built_years = years["BUILT_S"]
    stack = np.column_stack([cells[f"BUILT_S_{y}"].fillna(0).values for y in built_years])
    reached = stack >= BUILT_THRESHOLD_M2
    first = np.where(reached.any(axis=1), np.array(built_years)[reached.argmax(axis=1)], np.nan)
    grid = cells[["cell_longitude", "cell_latitude", "lon_min", "lat_min", "lon_max", "lat_max"]].copy()
    grid["commune_geo_id"] = cells["geo_id"]
    grid["first_built_year"] = first
    for y in (1975, 2000, 2020, 2030):
        grid[f"built_share_pct_{y}"] = cells[f"BUILT_S_{y}"] / 1e4          # m2 in a 1 km2 cell -> %
    grid["built_gain_pct_points_2000_2020"] = grid["built_share_pct_2020"] - grid["built_share_pct_2000"]
    for y in (2000, 2025):
        grid[f"population_{y}"] = cells[f"POP_{y}"]
    grid["population_change_2000_2025"] = grid["population_2025"] - grid["population_2000"]
    with np.errstate(divide="ignore", invalid="ignore"):
        grid["mean_building_height_m_2020"] = np.where(cells["BUILT_S_2020"] > 0, cells["BUILT_V_2020"] / cells["BUILT_S_2020"], np.nan)
    grid["smod_1975"], grid["smod_2020"] = cells["SMOD_1975"].astype("Int64"), cells["SMOD_2020"].astype("Int64")
    grid["turned_urban_1975_2020"] = (cells["SMOD_1975"] < URBAN_SMOD) & (cells["SMOD_2020"] >= URBAN_SMOD)
    grid = grid[(grid["built_share_pct_2030"] > 0) | (grid["population_2025"] > 0)].reset_index(drop=True)
    grid["method_version"] = METHOD_VERSION

    inputs = {p.relative_to(REPO).as_posix(): sha256(p) for p in (GEO_DIR / "admin_boundaries.geoparquet", OVERTURE / "tta_building.parquet", OVERTURE / "tta_place.parquet", ACCESS) if p.exists()}
    manifest = {"method_version": METHOD_VERSION, "status": "research_candidate",
                "source": "GHSL R2023A, 1 km, Mollweide (JRC): GHS-BUILT-S, GHS-BUILT-V, GHS-POP, GHS-SMOD",
                "epochs": years, "projected_epochs": [y for y in built_years if y >= FIRST_PROJECTION],
                "assumptions": {"cell_built_threshold_m2": BUILT_THRESHOLD_M2, "urban_smod_classes": ">= 21", "smod_labels": SMOD_LABELS,
                                "lcrpgr_period": "2010-2025", "cell_assignment": "cell centre within commune polygon"},
                "ghsl_files": files, "inputs": inputs,
                "totals": {"built_km2_2020": float(T["built_km2_2020"].sum()), "population_ghsl_2025": float(T["population_ghsl_2025"].sum())},
                "rows": {"communes": len(T), "commune_series": len(S), "territories": len(TI), "territory_series": len(TS), "grid_cells": len(grid)}}
    return {"communes": T, "series": S, "territories": TI, "territory_series": TS, "grid": grid, "manifest": manifest, "geometry": com[["geo_id", "geometry"]]}


def write(res: dict, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    c = res["communes"]
    gpd.GeoDataFrame(c.merge(res["geometry"], on="geo_id"), geometry="geometry", crs="OGC:CRS84").to_parquet(out / "commune_expansion_indicators.geoparquet", index=False)
    c.to_csv(out / "commune_expansion_indicators.csv", index=False, encoding="utf-8")
    for key, name in (("series", "commune_expansion_series"), ("territories", "territory_expansion_indicators"),
                      ("territory_series", "territory_expansion_series"), ("grid", "expansion_grid_1km")):
        res[key].to_parquet(out / f"{name}.parquet", index=False)
        if key != "grid":
            res[key].to_csv(out / f"{name}.csv", index=False, encoding="utf-8")
    (out / "manifest.json").write_text(json.dumps(res["manifest"], indent=2, ensure_ascii=False), encoding="utf-8")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ghsl", type=Path, default=REPO / "data-acquisition/research/local/ghsl", help="folder holding the GHSL zip files")
    ap.add_argument("--out", type=Path, default=GOLD)
    args = ap.parse_args(argv)
    res = build(args.ghsl)
    write(res, args.out)
    print(json.dumps(res["manifest"]["rows"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
