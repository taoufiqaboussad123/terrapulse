"""Build the Tanger-Assilah calibrated school or health access pilot."""
import argparse
from pathlib import Path
import json
from tempfile import NamedTemporaryFile

import numpy as np
import osmium
import pandas as pd
import rasterio
from rasterio.features import rasterize
from rasterio.warp import transform
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
import shapely


ROOT = Path(__file__).resolve().parents[4]
LOCAL = ROOT / "data-acquisition/research/local"
PILOT = LOCAL / "tanger_assilah_douars"
DATA = ROOT / "data/lakehouse"
PILOT_RELEASE = DATA / "candidates/regional_population_calibration/calibrated_access/tanger_assilah_pilot"
TERRITORY = "ma:01.511"
RELEASE = "tta-08a1a22c2941d379"
LEVELS = {"all": None, "primary": "primaire", "middle": "collégial", "secondary": "qualifiant"}
THRESHOLDS = (15, 20, 30, 45)
HEALTH_RELEASE = "tta-74a81fc5ef9ccd29"
HEALTH_THRESHOLDS = (15, 30, 45, 60)
CAR_KMH = {
    "motorway": 100, "trunk": 80, "primary": 65, "secondary": 55, "tertiary": 45,
    "unclassified": 35, "residential": 25, "living_street": 15, "service": 20, "track": 15, "road": 30,
}
WALKABLE = {
    "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
    "service", "track", "road", "path", "footway", "pedestrian", "steps", "cycleway", "bridleway",
}


def project(lon, lat):
    return np.column_stack(transform("EPSG:4326", "EPSG:32630", lon, lat))


def walking_network(path, bounds, *, allow_unverified_trunk=False, car=False):
    west, south, east, north = bounds
    ids, lon, lat, edges, car_edges = {}, [], [], [], {}
    ways = osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.KeyFilter("highway"))
    for way in ways:
        if not way.is_way():
            continue
        road_type = way.tags.get("highway", "").removesuffix("_link")
        if car:
            if road_type not in CAR_KMH or any(
                way.tags.get(tag) in {"no", "private"} for tag in ("access", "vehicle", "motor_vehicle", "motorcar")
            ):
                continue
        elif road_type not in WALKABLE and not (allow_unverified_trunk and road_type == "trunk"):
            continue
        if not car and (way.tags.get("access") in {"no", "private"} or way.tags.get("foot") in {"no", "private"}):
            continue
        oneway = way.tags.get("oneway", "yes" if road_type == "motorway" or way.tags.get("junction") == "roundabout" else "no")
        previous = None
        for node in way.nodes:
            if not node.location.valid() or not (west <= node.lon <= east and south <= node.lat <= north):
                previous = None
                continue
            index = ids.get(node.ref)
            if index is None:
                index = ids[node.ref] = len(lon)
                lon.append(node.lon)
                lat.append(node.lat)
            if previous is not None and previous != index:
                if car:
                    speed = CAR_KMH[road_type]
                    # The multi-source search runs backward from destinations.
                    if oneway != "-1":
                        pair = (index, previous)
                        car_edges[pair] = max(speed, car_edges.get(pair, 0))
                    if oneway not in {"yes", "1", "true"}:
                        pair = (previous, index)
                        car_edges[pair] = max(speed, car_edges.get(pair, 0))
                else:
                    edges.append((previous, index))
            previous = index
    if car and car_edges:
        return project(lon, lat), np.asarray(list(car_edges)), np.asarray(list(car_edges.values())) * (1000 / 60)
    if not edges:
        raise ValueError("No walkable paths were found")
    return project(lon, lat), np.unique(np.sort(edges, axis=1), axis=0), 75


def totals(minutes, residents, fallback=None, thresholds=THRESHOLDS):
    known = np.isfinite(minutes)
    total = float(residents.sum())
    fallback = np.full(minutes.shape, np.inf) if fallback is None else fallback
    flagged = ~known & np.isfinite(fallback)
    return {
        "population": total,
        "unknown_population": float(residents[~known].sum()),
        "fallback_population": float(residents[flagged].sum()),
        "thresholds": {
            cutoff: {
                "within_population": float(residents[known & (minutes <= cutoff)].sum()),
                "beyond_population": float(residents[known & (minutes > cutoff)].sum()),
                "fallback_within_population": float(residents[flagged & (fallback <= cutoff)].sum()),
                "fallback_beyond_population": float(residents[flagged & (fallback > cutoff)].sum()),
                "beyond_pct": float(100 * residents[known & (minutes > cutoff)].sum() / total)
                if total and known.any() else None,
            }
            for cutoff in thresholds
        },
    }


def prepare_routing(network, origins, *, directed=False):
    xy, edges, speed = network
    start, end = edges.T
    edge_time = np.maximum(np.linalg.norm(xy[start] - xy[end], axis=1) / speed, 1e-6)
    tree = cKDTree(xy)
    origin_distance, origin_nodes = tree.query(origins)

    def route(schools):
        if schools.empty:
            return np.full(len(origins), np.inf)
        distance, nodes = tree.query(project(schools.longitude.to_numpy(), schools.latitude.to_numpy()))
        unique, inverse = np.unique(nodes, return_inverse=True)
        connectors = np.full(len(unique), np.inf)
        np.minimum.at(connectors, inverse, np.maximum(distance * 1.3 / 75, 1e-6))
        graph = coo_matrix(
            (np.r_[edge_time, connectors], (np.r_[start, np.full(len(unique), len(xy))], np.r_[end, unique])),
            shape=(len(xy) + 1, len(xy) + 1),
        ).tocsr()
        return dijkstra(graph, directed=directed, indices=len(xy))[origin_nodes] + origin_distance * 1.3 / 75

    return route


def main(health=False):
    source = PILOT / "tanger_assilah_population_rgph2024_douar_calibrated_100m.tif"
    roads = LOCAL / "map/morocco-261201.osm.pbf"
    with rasterio.open(source) as raster:
        if raster.crs.to_epsg() != 4326:
            raise ValueError("Expected a WGS84 population raster")
        raster_population = raster.read(1, masked=True).filled(0)
        affine = raster.transform
        vintage = raster.tags()["geography_vintage"]
        bounds = list(raster.bounds)
    geography = DATA / "silver/administrative_geography" / vintage
    areas = pd.read_parquet(geography / "admin_areas.parquet")
    areas = areas.loc[areas.parent_geo_id.eq(TERRITORY), ["geo_id", "name"]]
    polygons = pd.read_parquet(geography / "admin_boundaries.geoparquet", columns=["geo_id", "geometry"])
    communes = areas.merge(polygons, on="geo_id", validate="one_to_one").sort_values("geo_id")
    if len(communes) != len(areas) or communes.empty:
        raise ValueError("Missing commune boundaries")
    shapes = shapely.from_wkb(communes.geometry.to_numpy())
    labels = rasterize(zip(shapes, range(1, len(shapes) + 1)), out_shape=raster_population.shape, transform=affine)
    rows, cols = np.where(raster_population > 0)
    population = raster_population[rows, cols]
    commune_labels = labels[rows, cols]
    if (commune_labels == 0).any():
        raise ValueError("Populated raster cells fall outside the commune boundaries")

    west, south, east, north = shapely.total_bounds(shapes)
    route_bounds = west - .15, south - .15, east + .15, north + .15
    west, south, east, north = route_bounds
    thresholds = HEALTH_THRESHOLDS if health else THRESHOLDS
    if health:
        roster_path = DATA / "candidates/ministry_health_facilities" / HEALTH_RELEASE / "ministry_health_facilities.geoparquet"
        schools = pd.read_parquet(roster_path).rename(columns={"geo_id": "commune_geo_id"})
        schools = schools[schools.source_dataset.eq("carte_sanitaire")].copy()
        schools["niveau"] = np.select(
            [schools.source_network_code.eq("RESSP"), schools.source_category_code.isin({"HIR", "HR", "HP", "HPr"})],
            ["primary_walk", "hospital_car"], default="other",
        )
        levels = {
            "primary_walk": "primary_walk", "hospital_car": "hospital_car",
            "hospital_regional": {"HIR", "HR"}, "hospital_provincial": {"HP"}, "hospital_proximity": {"HPr"},
        }
    else:
        roster_path = DATA / "candidates/school_roster" / RELEASE / "school_roster.geoparquet"
        schools = pd.read_parquet(roster_path)
        schools = schools[schools.niveau.isin(list(LEVELS.values())[1:])].copy()
        levels = LEVELS
    schools["located"] = schools.geometry.notna() & schools.longitude.notna() & schools.latitude.notna()
    # The Ministry candidate has a source province code but no canonical commune join.
    local = schools[schools.source_province_code.eq("511")] if health else schools[schools.commune_geo_id.isin(communes.geo_id)]
    schools = schools[schools.located & schools.longitude.between(west, east) & schools.latitude.between(south, north)]
    print(f"Building the walking network from {roads.name}", flush=True)
    origins = project(*rasterio.transform.xy(affine, rows, cols))
    strict = prepare_routing(walking_network(roads, route_bounds), origins)
    print("Building the driving network" if health else "Building the fallback network with unverified trunk roads", flush=True)
    alternative = prepare_routing(
        walking_network(roads, route_bounds, car=health, allow_unverified_trunk=not health),
        origins, directed=health,
    )
    print(f"Routing from {len(population):,} populated cells", flush=True)
    results, grids = {}, {}
    commune_rows = list(communes.itertuples(index=False))
    for layer, level in levels.items():
        if isinstance(level, set):
            selected = schools[schools.source_category_code.isin(level)]
            local_level = local[local.source_category_code.isin(level)]
        else:
            selected = schools if level is None else schools[schools.niveau.eq(level)]
            local_level = local if level is None else local[local.niveau.eq(level)]
        minutes = alternative(selected) if layer.startswith("hospital_") else strict(selected)
        fallback_minutes = np.full(minutes.shape, np.inf) if health else np.where(np.isfinite(minutes), np.inf, alternative(selected))
        grid = np.full(raster_population.shape, np.nan, dtype=np.float32)
        grid[rows, cols] = minutes
        grids[layer] = grid
        fallback_grid = np.full(raster_population.shape, np.nan, dtype=np.float32)
        fallback_grid[rows, cols] = fallback_minutes
        grids[f"{layer}_fallback"] = fallback_grid
        territory = totals(minutes, population, fallback_minutes, thresholds)
        by_commune = []
        for i, commune in enumerate(commune_rows, 1):
            mask = commune_labels == i
            by_commune.append({
                "geo_id": commune.geo_id, "name": commune.name,
                **totals(minutes[mask], population[mask], fallback_minutes[mask], thresholds),
            })
        np.testing.assert_allclose(sum(c["population"] for c in by_commune), raster_population.sum(), rtol=0, atol=1e-6)
        for cutoff in thresholds:
            metric = territory["thresholds"][cutoff]
            np.testing.assert_allclose(
                metric["within_population"] + metric["beyond_population"] + territory["unknown_population"],
                territory["population"], rtol=0, atol=1e-6,
            )
            np.testing.assert_allclose(
                metric["fallback_within_population"] + metric["fallback_beyond_population"],
                territory["fallback_population"], rtol=0, atol=1e-6,
            )
        results[layer] = {
            "territory": territory, "communes": by_commune,
            "local_roster_listings": len(local_level), "local_located_listings": int(local_level.located.sum()),
        }
    metadata = {
        "geo_id": TERRITORY, "geography_vintage": vintage, "bounds": bounds,
        "population_source": "WorldPop 2024 calibrated to RGPH 2024 commune and douar counts",
        "population_raster": source.name, "osm_source": roads.name,
        "walking_speed_kmh": 4.5, "connector_multiplier": 1.3, "territory_thresholds": thresholds,
        "layers": results,
    }
    if health:
        metadata.update(health_release=HEALTH_RELEASE, car_speed_by_road_type=CAR_KMH)
    else:
        metadata.update(school_release=RELEASE, fallback_method="Trunk and trunk-link roads without explicit access or foot restrictions")
    PILOT_RELEASE.mkdir(parents=True, exist_ok=True)
    target = PILOT_RELEASE / ("calibrated_health_access.npz" if health else "calibrated_school_access.npz")
    with NamedTemporaryFile(dir=PILOT_RELEASE, suffix=".npz", delete=False) as staged:
        path = Path(staged.name)
        np.savez_compressed(staged, metadata=json.dumps(metadata), **grids)
    path.replace(target)
    print(f"{len(population):,} populated cells, {population.sum():,.0f} residents, {len(communes)} communes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--health", action="store_true")
    main(health=parser.parse_args().health)
