"""Gold access analytics for health facilities and schools in Tanger-Tetouan-Al Hoceima.

Inputs (all already in the lakehouse, plus one OpenStreetMap extract):
  * WorldPop 2025 constrained 100 m grid (population used everywhere in this module);
  * Ministry health facilities (carte sanitaire 2025) with staff and beds;
  * school roster (ministry workbooks, July 2026) and OSM school points;
  * administrative areas and boundaries (146 communes);
  * an OSM .osm.pbf extract of Morocco for the road network (not stored in Git).

Method in short: network travel time from every populated 100 m cell to the nearest
facility (multi-source Dijkstra on the OSM road graph), coverage at 15/30/60 minutes,
facility catchments, two-step floating catchment (2SFCA) supply ratios, percentile-rank
outcome-weighted access indices and gap to expected access (access_models.py), and greedy siting scenarios.

Run from the repository root:

    python data-acquisition/research/shared/access_analytics/build_access_gold.py \
        --pbf path/to/morocco-latest.osm.pbf

Outputs go to data/lakehouse/gold/access_analytics/. Travel times are theoretical
(free-flow speeds by road class): accessibility is not effective availability.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import warnings
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

warnings.filterwarnings("ignore", category=UserWarning)

sys.path.insert(0, str(Path(__file__).resolve().parent))
from access_models import add_models  # noqa: E402

METHOD_VERSION = "access_analytics_v0.2.0"
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
LAKE = REPO / "data" / "lakehouse"
GOLD = LAKE / "gold" / "access_analytics"
CACHE = REPO / "data-acquisition" / "research" / "local" / "access_analytics"

GEO_DIR = LAKE / "silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1"
WORLDPOP = LAKE / "silver/wordpop/mar_pop_2025_CN_100m_R2025A_v1_tta.tif"
HEALTH = LAKE / "candidates/ministry_health_facilities/tta-74a81fc5ef9ccd29/ministry_health_facilities.geoparquet"
ROSTER = LAKE / "candidates/school_roster/tta-08a1a22c2941d379/school_roster.geoparquet"
POVERTY = LAKE / "silver/hcp/pauvrete_multidimensionnelle_2025.xls"
OSM_SCHOOLS = LAKE / "candidates/schools/tta-7b68b707690e67d1/school_facilities.geoparquet"

UTM = 32630
THRESHOLDS = (15, 30, 60)
WALK_KMH = 4.5
DETOUR = 1.3          # straight line -> path factor for the leg between a cell and the road network
CAR_KMH = {"motorway": 100, "trunk": 80, "primary": 65, "secondary": 55, "tertiary": 45, "unclassified": 35,
           "residential": 25, "living_street": 15, "service": 20, "track": 15, "road": 30}
WALK_ONLY = {"path", "footway", "pedestrian", "steps", "cycleway", "bridleway"}
NO_WALK = {"motorway", "trunk"}
# Ministry category codes from the hospital_facilities contract, without psychiatric facilities (HPsyP, HPsyR, CPU)
GENERAL_HOSPITAL_CODES = {"HIR", "HR", "HP", "HPr"}
CATCH_HEALTH_MIN, CATCH_SCHOOL_MIN = 30, 30
MIN_LOCATED_SHARE = 50   # % of roster schools with a usable point below which school distances are not published   # 2SFCA catchments: car for doctors, walking for primary schools


# --------------------------------------------------------------------------
# Road network
# --------------------------------------------------------------------------
def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def extract_roads(pbf: Path, bbox: tuple[float, float, float, float]) -> dict:
    """Read highway ways inside bbox from the pbf. Returns node coordinates and edges."""
    import osmium

    w_, s_, e_, n_ = bbox
    ids: dict[int, int] = {}
    lon, lat, a, b, cls = [], [], [], [], []
    classes: dict[str, int] = {}
    fp = osmium.FileProcessor(str(pbf)).with_locations().with_filter(osmium.filter.KeyFilter("highway"))
    for obj in fp:
        if not obj.is_way():
            continue
        hw = obj.tags.get("highway", "")
        base = hw[:-5] if hw.endswith("_link") else hw
        if base not in CAR_KMH and base not in WALK_ONLY:
            continue
        if obj.tags.get("access") in ("private", "no"):
            continue
        c = classes.setdefault(base, len(classes))
        prev = -1
        for nd in obj.nodes:
            if not nd.location.valid():
                prev = -1
                continue
            x, y = nd.lon, nd.lat
            if not (w_ <= x <= e_ and s_ <= y <= n_):
                prev = -1
                continue
            i = ids.get(nd.ref)
            if i is None:
                i = ids[nd.ref] = len(lon)
                lon.append(x)
                lat.append(y)
            if prev >= 0 and prev != i:
                a.append(prev)
                b.append(i)
                cls.append(c)
            prev = i
    return {"lon": np.array(lon), "lat": np.array(lat), "a": np.array(a, dtype=np.int32), "b": np.array(b, dtype=np.int32),
            "cls": np.array(cls, dtype=np.int16), "classes": np.array(sorted(classes, key=classes.get))}


def load_roads(pbf: Path, bbox) -> tuple[dict, str]:
    digest = sha256(pbf)
    CACHE.mkdir(parents=True, exist_ok=True)
    cache = CACHE / f"roads_{digest[:16]}.npz"
    if cache.exists():
        z = np.load(cache, allow_pickle=False)
        return {k: z[k] for k in z.files}, digest
    roads = extract_roads(pbf, bbox)
    np.savez_compressed(cache, **roads)
    return roads, digest


class Network:
    """Largest connected component of the road graph with car and walking travel times (seconds)."""

    def __init__(self, roads: dict):
        pts = gpd.GeoSeries(gpd.points_from_xy(roads["lon"], roads["lat"]), crs=4326).to_crs(UTM)
        xy = np.c_[pts.x.values, pts.y.values]
        a, b = roads["a"], roads["b"]
        length = np.hypot(*(xy[a] - xy[b]).T)
        names = roads["classes"]
        car_kmh = np.array([CAR_KMH.get(str(c), 0) for c in names], dtype=float)[roads["cls"]]
        walk_ok = np.array([str(c) not in NO_WALK for c in names])[roads["cls"]]
        n = len(xy)
        full = coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)).tocsr()
        _, lab = connected_components(full, directed=False)
        keep = lab == np.bincount(lab).argmax()
        new = -np.ones(n, dtype=np.int64)
        new[keep] = np.arange(keep.sum())
        ok = keep[a] & keep[b]
        self.xy = xy[keep]
        self.lonlat = np.c_[roads["lon"][keep], roads["lat"][keep]]
        self.n = int(keep.sum())
        self.edge_km = float(length[ok].sum() / 1000)

        def graph(mask, seconds):
            m = ok & mask
            return coo_matrix((np.maximum(seconds[m], 0.01), (new[a[m]], new[b[m]])), shape=(self.n, self.n)).tocsr()

        with np.errstate(divide="ignore"):
            self.car = graph(car_kmh > 0, length / (car_kmh / 3.6))
        self.walk = graph(walk_ok, length / (WALK_KMH / 3.6))
        self.usable, self.trees = {}, {}
        for mode, g in (("car", self.car), ("walk", self.walk)):     # nodes of the main component of each mode
            _, lab = connected_components(g, directed=False)
            idx = np.nonzero(lab == np.bincount(lab).argmax())[0]
            self.usable[mode], self.trees[mode] = idx, cKDTree(self.xy[idx])

    def snap(self, xy: np.ndarray, mode: str) -> tuple[np.ndarray, np.ndarray]:
        """Nearest node usable in that mode and the access-leg time in seconds (walking, with detour factor)."""
        d, i = self.trees[mode].query(xy)
        return self.usable[mode][i], d * DETOUR / (WALK_KMH / 3.6)

    def nearest(self, mode: str, sources: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Travel time (s) from every node to its nearest source, and that source's position in `sources`."""
        g = self.car if mode == "car" else self.walk
        src = np.unique(sources)
        dist, _, origin = dijkstra(g, directed=False, indices=src, return_predecessors=True, min_only=True)
        pos: dict[int, int] = {}
        for k, s_ in enumerate(sources):                              # first facility snapped on that node
            pos.setdefault(int(s_), k)
        which = np.array([pos.get(int(o), -1) if o >= 0 else -1 for o in origin])
        return dist, which

    def reach(self, mode: str, node: int, limit_s: float) -> np.ndarray:
        g = self.car if mode == "car" else self.walk
        return dijkstra(g, directed=False, indices=int(node), limit=limit_s)


# --------------------------------------------------------------------------
# Inputs
# --------------------------------------------------------------------------
def load_geography():
    areas = pd.read_parquet(GEO_DIR / "admin_areas.parquet")
    bnd = gpd.read_parquet(GEO_DIR / "admin_boundaries.geoparquet").merge(areas, on="geo_id")
    com = bnd[bnd["geo_type"] == "commune"].copy()
    names = areas.set_index("geo_id")["name"]
    com["province_geo_id"] = com["parent_geo_id"]
    com["province_name"] = com["parent_geo_id"].map(names)
    com["area_km2"] = com.to_crs(UTM).area / 1e6
    region = bnd[bnd["geo_type"] == "region"]
    return com.reset_index(drop=True), areas, region


def load_population(com: gpd.GeoDataFrame) -> pd.DataFrame:
    with rasterio.open(WORLDPOP) as r:
        arr = r.read(1, masked=True)
        rows, cols = np.nonzero(~arr.mask & (arr.filled(0) > 0))
        xs, ys = rasterio.transform.xy(r.transform, rows, cols)
        pop = arr.data[rows, cols].astype(float)
    cells = gpd.GeoDataFrame({"lon": np.array(xs), "lat": np.array(ys), "pop": pop},
                             geometry=gpd.points_from_xy(xs, ys), crs=4326)
    j = gpd.sjoin(cells, com[["geo_id", "geometry"]].to_crs(4326), predicate="within", how="left")
    j = j[~j.index.duplicated()]
    cells["geo_id"] = j["geo_id"].values
    utm = cells.geometry.to_crs(UTM)
    cells["x"], cells["y"] = utm.x.values, utm.y.values
    return pd.DataFrame(cells.drop(columns="geometry"))


def _total(cell, only=None) -> int:
    if cell is None:
        return 0
    try:
        return int(sum(int(x.get("nombre", 0) or 0) for x in cell if only is None or only in str(x.get("tableau", "")).lower()))
    except TypeError:
        return 0


def load_health() -> gpd.GeoDataFrame:
    h = gpd.read_parquet(HEALTH)
    h = h[h.geometry.notna()].copy()
    h["doctors"] = h["medical_staff"].map(_total)
    h["paramedics"] = h["paramedical_staff"].map(_total)
    h["beds"] = h["technical_services"].map(lambda c: _total(c, "lits"))
    h["is_primary_care"] = h["source_network_code"] == "RESSP"
    h["is_hospital"] = h["source_category_code"].isin(GENERAL_HOSPITAL_CODES)
    h = h.rename(columns={"source_facility_id": "facility_id", "facility_name": "name", "source_category": "category"})
    return h[["facility_id", "name", "category", "source_category_code", "source_network_code", "milieu", "doctors", "paramedics", "beds",
              "is_primary_care", "is_hospital", "longitude", "latitude", "geometry"]].reset_index(drop=True)


def load_schools():
    ro = gpd.read_parquet(ROSTER)
    ro["facility_id"] = ro["source_file"].str.split("_juillet").str[0] + "#" + ro["source_row"].astype(str)
    ro = ro.rename(columns={"NOM_ETABL": "name"})
    osm = gpd.read_parquet(OSM_SCHOOLS)
    osm = osm[osm["facility_type"].isin(["school", "college"])].copy()
    return ro, osm


def to_xy(g: gpd.GeoDataFrame) -> np.ndarray:
    u = g.geometry.set_crs(4326, allow_override=True).to_crs(UTM)
    return np.c_[u.x.values, u.y.values]


# --------------------------------------------------------------------------
# Analytics
# --------------------------------------------------------------------------
def wquant(v: np.ndarray, w: np.ndarray, q: float) -> float:
    ok = np.isfinite(v) & (w > 0)
    if not ok.any():
        return np.nan
    o = np.argsort(v[ok])
    c = np.cumsum(w[ok][o])
    return float(v[ok][o][np.searchsorted(c, q * c[-1])])


def coverage(cells: pd.DataFrame, col: str, prefix: str, by: str) -> pd.DataFrame:
    out = {}
    for key, g in cells.groupby(by):
        t, w = g[col].values, g["pop"].values
        tot = w.sum()
        fin = np.where(np.isfinite(t), t, 1e9)
        row = {f"{prefix}_time_mean_min": float(np.average(np.minimum(fin, 240), weights=w)),
               f"{prefix}_time_median_min": wquant(fin, w, 0.5)}
        for th in THRESHOLDS:
            row[f"{prefix}_pop_share_within_{th}min"] = float(100 * w[fin <= th].sum() / tot)
        row[f"{prefix}_pop_beyond_60min"] = float(w[fin > 60].sum())
        out[key] = row
    return pd.DataFrame.from_dict(out, orient="index")


def two_step(net: Network, mode: str, nodes: np.ndarray, supply: np.ndarray, pop_node: np.ndarray, minutes: float) -> np.ndarray:
    """2SFCA accessibility score per node (supply units per inhabitant reachable within the catchment)."""
    demand_nodes = np.nonzero(pop_node > 0)[0]
    reach, ratio = [], []
    for nd, s in zip(nodes, supply):
        d = net.reach(mode, nd, minutes * 60)[demand_nodes]
        inside = demand_nodes[np.isfinite(d)]
        dem = pop_node[inside].sum()
        reach.append(inside.astype(np.int32))
        ratio.append(s / dem if dem > 0 else 0.0)
    score = np.zeros(net.n)
    for inside, r in zip(reach, ratio):
        score[inside] += r
    return score


def pct_rank(s: pd.Series, higher_is_worse: bool = True) -> pd.Series:
    r = s.rank(pct=True, method="average")
    return 100 * (r if higher_is_worse else 1 - r + 1 / s.notna().sum())


def siting(net: Network, mode: str, minutes: float, pop_node: np.ndarray, t_node: np.ndarray, n_sites: int, n_candidates: int = 250) -> pd.DataFrame:
    """Greedy maximal covering: sites that bring the most people who are currently beyond the threshold within it."""
    uncovered = np.where(t_node > minutes * 60, pop_node, 0.0)
    cell = np.floor(net.xy / 2000).astype(np.int64)                 # candidates = 2 km blocks with the most uncovered people
    key = cell[:, 0] * 100000 + cell[:, 1]
    df = pd.DataFrame({"key": key, "u": uncovered, "node": np.arange(net.n)})
    df = df[df["u"] > 0]
    if df.empty:
        return pd.DataFrame()
    top = df.groupby("key")["u"].sum().nlargest(n_candidates).index
    cand = df[df["key"].isin(top)].sort_values("u", ascending=False).groupby("key")["node"].first().values
    sets = []
    for nd in cand:
        d = net.reach(mode, nd, minutes * 60)
        sets.append(np.nonzero(np.isfinite(d) & (uncovered > 0))[0])
    remaining = uncovered.copy()
    rows, cum = [], 0.0
    for rank in range(1, n_sites + 1):
        gains = np.array([remaining[s].sum() for s in sets])
        best = int(gains.argmax())
        if gains[best] <= 0:
            break
        cum += gains[best]
        rows.append({"rank": rank, "longitude": net.lonlat[cand[best], 0], "latitude": net.lonlat[cand[best], 1],
                     "newly_covered_population": float(gains[best]), "cumulative_covered_population": cum})
        remaining[sets[best]] = 0
    out = pd.DataFrame(rows)
    out["uncovered_population_before"] = float(uncovered.sum())
    return out


def build(pbf: Path) -> dict:
    com, areas, region = load_geography()
    w, s, e, n = region.total_bounds
    roads, pbf_sha = load_roads(pbf, (w - 0.1, s - 0.1, e + 0.1, n + 0.1))
    net = Network(roads)
    print(f"network: {net.n} nodes, {net.edge_km:,.0f} km of roads and paths")

    cells = load_population(com)
    cells = cells[cells["geo_id"].notna()].reset_index(drop=True)
    leg = {}
    for mode in ("car", "walk"):
        cells[f"node_{mode}"], leg[mode] = net.snap(cells[["x", "y"]].values, mode)
    health = load_health()
    roster, osm = load_schools()
    geo = roster[roster.geometry.notna()]
    print(f"population cells: {len(cells)} | WorldPop total {cells['pop'].sum():,.0f} | health {len(health)} | roster {len(roster)} ({len(geo)} located)")

    pop_node = {m: np.bincount(cells[f"node_{m}"], weights=cells["pop"], minlength=net.n) for m in ("car", "walk")}
    layers = {  # name -> (mode, facility frame)
        "health_primary": ("car", health[health["is_primary_care"]]),
        "health_primary_walk": ("walk", health[health["is_primary_care"]]),
        "hospital": ("car", health[health["is_hospital"]]),
        "school_any": ("walk", pd.concat([geo[["facility_id", "name", "geometry"]],
                                           osm.rename(columns={"source_facility_id": "facility_id", "facility_name": "name"})[["facility_id", "name", "geometry"]]],
                                          ignore_index=True)),
        "school_primary": ("walk", geo[(geo["niveau"] == "primaire") & (geo["secteur"] == "public")]),
        "school_lower_secondary": ("walk", geo[geo["niveau"] == "collégial"]),
        "school_upper_secondary": ("walk", geo[geo["niveau"] == "qualifiant"]),
    }
    node_time, catch = {}, {}
    for name, (mode, fac) in layers.items():
        fac = gpd.GeoDataFrame(fac, geometry="geometry")
        fnode, _ = net.snap(to_xy(fac), mode)
        d, which = net.nearest(mode, fnode)
        node_time[name] = d
        cells[f"t_{name}"] = (d[cells[f"node_{mode}"].values] + leg[mode]) / 60
        cells[f"f_{name}"] = which[cells[f"node_{mode}"].values]
        catch[name] = (fac.reset_index(drop=True), fnode)

    # ---- 2SFCA supply ratios
    doc = health[health["doctors"] > 0]
    dnode, _ = net.snap(to_xy(doc), "car")
    a_doc = two_step(net, "car", dnode, doc["doctors"].values.astype(float), pop_node["car"], CATCH_HEALTH_MIN)
    prim, pnode = catch["school_primary"]
    a_sch = two_step(net, "walk", pnode, np.ones(len(prim)), pop_node["walk"], CATCH_SCHOOL_MIN)
    cells["doctors_2sfca_per_10k"] = 1e4 * a_doc[cells["node_car"].values]
    cells["primary_schools_2sfca_per_10k"] = 1e4 * a_sch[cells["node_walk"].values]

    # ---- commune table
    T = com[["geo_id", "geography_vintage", "name", "name_ar", "commune_type", "province_geo_id", "province_name", "area_km2"]].set_index("geo_id")
    T["population_worldpop_2025"] = cells.groupby("geo_id")["pop"].sum()
    T["population_density_km2"] = T["population_worldpop_2025"] / T["area_km2"]
    hj = gpd.sjoin(health.set_crs(4326, allow_override=True), com[["geo_id", "geometry"]].to_crs(4326), predicate="within")
    T = T.join(hj.groupby("geo_id").agg(health_facilities=("facility_id", "size"), primary_care_facilities=("is_primary_care", "sum"),
                                        hospitals=("is_hospital", "sum"), doctors=("doctors", "sum"), paramedics=("paramedics", "sum"), hospital_beds=("beds", "sum")))
    pub = roster[roster["secteur"] == "public"]
    lv = {"primaire": "public_primary_schools", "collégial": "public_lower_secondary_schools", "qualifiant": "public_upper_secondary_schools"}
    sc = pub[pub["niveau"].isin(lv)].pivot_table(index="commune_geo_id", columns="niveau", values="facility_id", aggfunc="size").rename(columns=lv)
    T = T.join(sc)
    T["public_lower_secondary_schools_per_10k"] = np.nan      # filled below once population is known
    lvl_ok = roster[roster["secteur"] == "public"].assign(ok=lambda d: d.geometry.notna())
    prov_of = com.set_index("geo_id")["province_geo_id"]
    lvl_share = 100 * lvl_ok.assign(prov=lvl_ok["commune_geo_id"].map(prov_of)).pivot_table(index="prov", columns="niveau", values="ok", aggfunc="mean")
    T["school_roster_located_share"] = 100 * roster.assign(ok=roster.geometry.notna()).groupby("commune_geo_id")["ok"].mean()
    anyfac = gpd.GeoDataFrame(catch["school_any"][0], geometry="geometry").set_crs(4326, allow_override=True)
    pts = gpd.sjoin(anyfac, com[["geo_id", "geometry"]].to_crs(4326), predicate="within").groupby("geo_id").size()
    n_pub = pub.groupby("commune_geo_id").size()
    T["school_points_per_roster_school"] = (pts.reindex(T.index).fillna(0) / n_pub.reindex(T.index)).clip(upper=1) * 100
    T["school_distance_reliable"] = T["school_points_per_roster_school"].fillna(0) >= MIN_LOCATED_SHARE
    count_cols = ["health_facilities", "primary_care_facilities", "hospitals", "doctors", "paramedics", "hospital_beds"] + list(lv.values())
    T[count_cols] = T[count_cols].fillna(0).astype(int)
    P = T["population_worldpop_2025"]
    T["health_facilities_per_10k"] = 1e4 * T["health_facilities"] / P
    T["doctors_per_10k"] = 1e4 * T["doctors"] / P
    T["paramedics_per_10k"] = 1e4 * T["paramedics"] / P
    T["hospital_beds_per_10k"] = 1e4 * T["hospital_beds"] / P
    T["population_per_primary_care_facility"] = P / T["primary_care_facilities"].replace(0, np.nan)
    T["population_per_public_primary_school"] = P / T["public_primary_schools"].replace(0, np.nan)
    T["public_schools_per_10k"] = 1e4 * T[list(lv.values())].sum(axis=1) / P

    def access_block(frame, by):
        parts = [coverage(frame, f"t_{name}", name, by) for name in layers]
        wavg = frame.groupby(by).apply(lambda g: pd.Series({c: np.average(g[c], weights=g["pop"]) for c in ("doctors_2sfca_per_10k", "primary_schools_2sfca_per_10k")}), include_groups=False)
        return pd.concat(parts + [wavg], axis=1)

    T = T.join(access_block(cells, "geo_id"))
    T["public_lower_secondary_schools_per_10k"] = 1e4 * T["public_lower_secondary_schools"] / P
    # Distances to schools mean nothing where most schools have no coordinates: keep them missing rather than wrong.
    level_of = {"school_primary": "primaire", "school_lower_secondary": "collégial", "school_upper_secondary": "qualifiant"}
    for layer, niveau in level_of.items():
        bad = T["province_geo_id"].map(lvl_share[niveau]).fillna(0) < MIN_LOCATED_SHARE
        T.loc[bad, [c for c in T.columns if c.startswith(layer + "_")]] = np.nan
    T.loc[~T["school_distance_reliable"], [c for c in T.columns if c.startswith("school_any_")]] = np.nan
    T["primary_schools_2sfca_per_10k"] = T["primary_schools_2sfca_per_10k"].where(T["province_geo_id"].map(lvl_share["primaire"]).fillna(0) >= MIN_LOCATED_SHARE)

    # ---- model-based indices and gap to expected access (see access_models.py)
    T, estimates = add_models(T, com, POVERTY)
    T["population_beyond_30min_primary_care"] = P * (100 - T["health_primary_pop_share_within_30min"]) / 100
    T["population_beyond_30min_walk_school"] = P * (100 - T["school_any_pop_share_within_30min"]) / 100   # missing where unreliable
    T["method_version"] = METHOD_VERSION
    communes = T.reset_index()

    # ---- province and region rollups (recomputed from cells, not averaged from communes)
    cells = cells.merge(com[["geo_id", "province_geo_id"]], on="geo_id")
    reliable = cells["geo_id"].map(T["school_distance_reliable"]).values
    for c in [c for c in cells.columns if c.startswith("t_school")]:
        cells[c] = cells[c].astype(float)
    cells["region_geo_id"] = region["geo_id"].iloc[0]
    sums = ["population_worldpop_2025", "area_km2"] + count_cols + ["population_beyond_30min_primary_care", "population_beyond_30min_walk_school"]
    terr = []
    for level, by, grp in [("province", "province_geo_id", T.groupby("province_geo_id")), ("region", "region_geo_id", [(region["geo_id"].iloc[0], T)])]:
        agg = pd.DataFrame({k: g[sums].sum() for k, g in grp}).T
        agg["communes"] = pd.Series({k: len(g) for k, g in (grp if level == "region" else T.groupby("province_geo_id"))})
        agg = agg.join(access_block(cells, by))
        sch = [c for c in agg.columns if c.startswith("school_")]
        agg[sch] = access_block(cells[reliable], by).reindex(agg.index)[sch]      # school distances: reliable communes only
        for layer, niveau in level_of.items():                                    # per level: provinces with enough located schools
            good = cells["province_geo_id"].map(lvl_share[niveau]).fillna(0).values >= MIN_LOCATED_SHARE
            cols = [c for c in sch if c.startswith(layer + "_")]
            agg[cols] = coverage(cells[good], f"t_{layer}", layer, by).reindex(agg.index)[cols]
            agg[f"{layer}_distance_population_share"] = 100 * cells[good].groupby(by)["pop"].sum().reindex(agg.index).fillna(0) / agg["population_worldpop_2025"]
        agg["school_distance_population_share"] = 100 * cells[reliable].groupby(by)["pop"].sum().reindex(agg.index).fillna(0) / agg["population_worldpop_2025"]
        agg.insert(0, "geo_type", level)
        terr.append(agg)
    R = pd.concat(terr).rename_axis("geo_id").reset_index()
    R.insert(1, "name", R["geo_id"].map(areas.set_index("geo_id")["name"]))
    R.insert(1, "geography_vintage", com["geography_vintage"].iloc[0])
    Pr = R["population_worldpop_2025"]
    R["population_density_km2"] = Pr / R["area_km2"]
    for a, b in [("health_facilities_per_10k", "health_facilities"), ("doctors_per_10k", "doctors"), ("paramedics_per_10k", "paramedics"), ("hospital_beds_per_10k", "hospital_beds")]:
        R[a] = 1e4 * R[b] / Pr
    R["population_per_primary_care_facility"] = Pr / R["primary_care_facilities"].replace(0, np.nan)
    R["population_per_public_primary_school"] = Pr / R["public_primary_schools"].replace(0, np.nan)
    R["method_version"] = METHOD_VERSION

    # ---- facility catchments (population whose nearest facility of that layer this is)
    fac_rows = []
    for name in ("health_primary", "hospital", "school_primary", "school_lower_secondary", "school_upper_secondary"):
        fac, fnode = catch[name]
        pop_by = cells.groupby(f"f_{name}")["pop"].sum()
        tmean = cells.groupby(f"f_{name}").apply(lambda g: np.average(np.minimum(g[f"t_{name}"], 240), weights=g["pop"]), include_groups=False)
        f = pd.DataFrame({"layer": name, "travel_mode": layers[name][0], "facility_id": fac["facility_id"].values, "name": fac["name"].values,
                          "longitude": fac.geometry.x.values, "latitude": fac.geometry.y.values})
        first = pd.Series(np.arange(len(fac)), index=fnode).groupby(level=0).first()      # facilities sharing a node: catchment goes to the first
        idx = pd.Series(np.arange(len(fac)))
        owner = idx.map(lambda i: first[fnode[i]] == i)
        f["catchment_population"] = idx.map(pop_by).where(owner).fillna(0.0).values
        f["catchment_mean_time_min"] = idx.map(tmean).where(owner).values
        f["shares_network_node"] = (~owner).values
        for c in ("doctors", "paramedics", "beds", "category"):
            f[c] = fac[c].values if c in fac else None
        fac_rows.append(f)
    F = pd.concat(fac_rows, ignore_index=True)
    F["catchment_population_per_doctor"] = F["catchment_population"] / pd.to_numeric(F["doctors"], errors="coerce").replace(0, np.nan)
    fj = gpd.sjoin(gpd.GeoDataFrame(F, geometry=gpd.points_from_xy(F["longitude"], F["latitude"]), crs=4326), com[["geo_id", "geometry"]].to_crs(4326), predicate="within", how="left")
    F["commune_geo_id"] = fj[~fj.index.duplicated()]["geo_id"].values
    F["method_version"] = METHOD_VERSION

    # ---- 1 km grid for map rendering
    cells["gx"], cells["gy"] = np.floor(cells["x"] / 1000), np.floor(cells["y"] / 1000)
    tcols = [f"t_{k}" for k in layers]
    # School travel times are not published where schools lack coordinates (same rule as the commune table).
    cells.loc[~reliable, [c for c in tcols if c.startswith("t_school")]] = np.nan
    for layer, niveau in level_of.items():
        cells.loc[cells["province_geo_id"].map(lvl_share[niveau]).fillna(0).values < MIN_LOCATED_SHARE, f"t_{layer}"] = np.nan

    def cell_agg(g):
        w = g["pop"].values
        row = {"longitude": np.average(g["lon"], weights=w), "latitude": np.average(g["lat"], weights=w), "population": w.sum(),
               "commune_geo_id": g["geo_id"].iloc[0]}
        row.update({c.replace("t_", "") + "_time_min": float(np.average(np.minimum(g[c], 240), weights=w)) for c in tcols})
        return pd.Series(row)

    grid = cells.groupby(["gx", "gy"]).apply(cell_agg, include_groups=False).reset_index()
    centre = gpd.GeoSeries(gpd.points_from_xy((grid["gx"] + 0.5) * 1000, (grid["gy"] + 0.5) * 1000), crs=UTM).to_crs(4326)
    grid["cell_longitude"], grid["cell_latitude"] = centre.x.values, centre.y.values      # centre of the 1 km block, for drawing squares
    grid["cell_size_m"] = 1000
    grid = grid.drop(columns=["gx", "gy"])
    grid["method_version"] = METHOD_VERSION

    # ---- siting scenarios
    sites = []
    for scen, layer, mode, minutes, k in [("primary_care_30min_car", "health_primary", "car", 30, 10), ("hospital_60min_car", "hospital", "car", 60, 5),
                                          ("school_30min_walk", "school_any", "walk", 30, 15)]:
        pn = pop_node[mode]
        if layer.startswith("school"):
            ok = cells[reliable]
            pn = np.bincount(ok["node_walk"], weights=ok["pop"], minlength=net.n)
        s_ = siting(net, mode, minutes, pn, node_time[layer], k)
        if len(s_):
            s_.insert(0, "scenario", scen)
            sites.append(s_)
    S = pd.concat(sites, ignore_index=True)
    sj = gpd.sjoin(gpd.GeoDataFrame(S, geometry=gpd.points_from_xy(S["longitude"], S["latitude"]), crs=4326), com[["geo_id", "name", "province_name", "geometry"]].to_crs(4326), predicate="within", how="left")
    sj = sj[~sj.index.duplicated()]
    S["commune_geo_id"], S["commune_name"], S["province_name"] = sj["geo_id"].values, sj["name"].values, sj["province_name"].values
    S["method_version"] = METHOD_VERSION

    manifest = {"method_version": METHOD_VERSION, "status": "research_candidate", "population_source": "WorldPop R2025A constrained 100 m, 2025",
                "population_total": float(cells["pop"].sum()), "road_network": {"pbf_file": pbf.name, "pbf_sha256": pbf_sha, "nodes": net.n, "km": round(net.edge_km)},
                "assumptions": {"car_kmh": CAR_KMH, "walk_kmh": WALK_KMH, "access_leg_detour": DETOUR, "thresholds_min": THRESHOLDS,
                                "2sfca_catchment_min": {"doctors_car": CATCH_HEALTH_MIN, "primary_schools_walk": CATCH_SCHOOL_MIN}},
                "inputs": {p.relative_to(REPO).as_posix(): sha256(p) for p in (WORLDPOP, HEALTH, ROSTER, OSM_SCHOOLS, POVERTY, GEO_DIR / "admin_areas.parquet", GEO_DIR / "admin_boundaries.geoparquet")},
                "rows": {"communes": len(communes), "territories": len(R), "facilities": len(F), "grid_cells": len(grid), "sites": len(S), "estimates": len(estimates)}}
    return {"communes": communes, "territories": R, "facilities": F, "grid": grid, "sites": S, "estimates": estimates.assign(method_version=METHOD_VERSION), "manifest": manifest, "geometry": com[["geo_id", "geometry"]]}


def write(res: dict, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    c = res["communes"]
    gpd.GeoDataFrame(c.merge(res["geometry"], on="geo_id"), geometry="geometry", crs="OGC:CRS84").to_parquet(out / "commune_access_indicators.geoparquet", index=False)
    c.to_csv(out / "commune_access_indicators.csv", index=False, encoding="utf-8")
    res["territories"].to_parquet(out / "territory_access_indicators.parquet", index=False)
    res["territories"].to_csv(out / "territory_access_indicators.csv", index=False, encoding="utf-8")
    f = res["facilities"]
    gpd.GeoDataFrame(f, geometry=gpd.points_from_xy(f["longitude"], f["latitude"]), crs="OGC:CRS84").to_parquet(out / "facility_catchments.geoparquet", index=False)
    res["grid"].to_parquet(out / "access_grid_1km.parquet", index=False)
    res["sites"].to_parquet(out / "siting_scenarios.parquet", index=False)
    res["sites"].to_csv(out / "siting_scenarios.csv", index=False, encoding="utf-8")
    res["estimates"].to_parquet(out / "access_model_estimates.parquet", index=False)
    res["estimates"].to_csv(out / "access_model_estimates.csv", index=False, encoding="utf-8")
    (out / "manifest.json").write_text(json.dumps(res["manifest"], indent=2, ensure_ascii=False), encoding="utf-8")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--pbf", type=Path, required=True, help="OpenStreetMap .osm.pbf extract covering the region")
    ap.add_argument("--out", type=Path, default=GOLD)
    args = ap.parse_args(argv)
    res = build(args.pbf)
    write(res, args.out)
    print(json.dumps(res["manifest"]["rows"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
