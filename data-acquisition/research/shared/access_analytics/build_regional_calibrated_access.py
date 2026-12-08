"""Build calibrated health and school access for the eight TTA territories."""
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

import numpy as np
import pandas as pd
import rasterio
from rasterio.features import rasterize
import shapely

from build_calibrated_school_access import (
    CAR_KMH, DATA, HEALTH_RELEASE, HEALTH_THRESHOLDS, LEVELS, LOCAL, RELEASE, THRESHOLDS,
    prepare_routing, project, totals, walking_network,
)


CALIBRATION = DATA / "candidates/regional_population_calibration"
OUTPUT = CALIBRATION / "calibrated_access"
HEALTH_LAYERS = {
    "primary_walk": None, "hospital_car": {"HIR", "HR", "HP", "HPr"},
    "hospital_regional": {"HIR", "HR"}, "hospital_provincial": {"HP"}, "hospital_proximity": {"HPr"},
}


def save_artifact(path, metadata, grids):
    with NamedTemporaryFile(dir=OUTPUT, suffix=".npz", delete=False) as staged:
        temporary = staged.name
        np.savez_compressed(staged, metadata=json.dumps(metadata, allow_nan=False), **grids)
    Path(temporary).replace(path)


def main():
    OUTPUT.mkdir(exist_ok=True)
    region = CALIBRATION / "tta_population_rgph2024_settlement_calibrated_1km.tif"
    with rasterio.open(region) as dataset:
        vintage = dataset.tags()["geography_vintage"]
        expected_population = float(dataset.read(1, masked=True).sum(dtype=np.float64))
    geo = DATA / "silver/administrative_geography" / vintage
    areas = pd.read_parquet(geo / "admin_areas.parquet")
    shapes = pd.read_parquet(geo / "admin_boundaries.geoparquet", columns=["geo_id", "geometry"])
    communes = areas[areas.geo_type.eq("commune")].merge(shapes, on="geo_id", validate="one_to_one")
    communes["geometry"] = shapely.from_wkb(communes.geometry.to_numpy())
    province_ids = set(areas.loc[areas.parent_geo_id.eq("ma:01"), "geo_id"])

    territories, origins = {}, []
    offset = 0
    for path in sorted((CALIBRATION / "provinces_100m").glob("*.tif")):
        with rasterio.open(path) as dataset:
            tags = dataset.tags()
            geo_id = tags["province_geo_id"]
            if geo_id in territories or tags["geography_vintage"] != vintage or dataset.crs.to_epsg() != 4326:
                raise ValueError(f"Unexpected population raster: {path}")
            local = list(communes[communes.parent_geo_id.eq(geo_id)].itertuples(index=False))
            if not local:
                raise ValueError(f"Missing boundaries for {geo_id}")
            raster = dataset.read(1, masked=True).filled(0)
            rows, cols = np.where(raster > 0)
            residents = raster[rows, cols]
            labels = rasterize(
                [(commune.geometry, i) for i, commune in enumerate(local, 1)],
                out_shape=raster.shape, transform=dataset.transform,
            )[rows, cols]
            if (labels == 0).any():
                raise ValueError(f"Populated cells outside commune boundaries in {geo_id}")
            origins.append(project(*rasterio.transform.xy(dataset.transform, rows, cols)))
            territories[geo_id] = {
                "source": path.name, "shape": raster.shape, "bounds": list(dataset.bounds),
                "rows": rows, "cols": cols, "people": residents, "labels": labels, "communes": local,
                "slice": slice(offset, offset + len(rows)),
            }
            offset += len(rows)
    if territories.keys() != province_ids:
        raise ValueError("Population files do not cover exactly the eight territories")
    population = np.concatenate([item["people"] for item in territories.values()])
    np.testing.assert_allclose(population.sum(), expected_population, rtol=0, atol=1e-6)

    school = pd.read_parquet(DATA / "candidates/school_roster" / RELEASE / "school_roster.geoparquet")
    school = school[school.niveau.isin([value for value in LEVELS.values() if value])].copy()
    health = pd.read_parquet(
        DATA / "candidates/ministry_health_facilities" / HEALTH_RELEASE / "ministry_health_facilities.geoparquet"
    )
    health = health[health.source_dataset.eq("carte_sanitaire")].copy()
    west, south, east, north = shapely.total_bounds(communes.geometry.to_numpy())
    bounds = west - .15, south - .15, east + .15, north + .15
    west, south, east, north = bounds
    for roster in (school, health):
        roster["located"] = roster.geometry.notna() & roster.longitude.notna() & roster.latitude.notna()
        roster["in_network"] = roster.located & roster.longitude.between(west, east) & roster.latitude.between(south, north)
    roads = LOCAL / "map/morocco-261201.osm.pbf"
    origins = np.concatenate(origins)
    print(f"Routing {len(origins):,} populated cells across {len(territories)} territories", flush=True)

    print("Building the regional walking network", flush=True)
    strict = prepare_routing(walking_network(roads, bounds), origins)
    school_times = {
        layer: strict(school[school.in_network & (school.niveau.eq(level) if level else True)])
        for layer, level in LEVELS.items()
    }
    health_times = {"primary_walk": strict(health[health.in_network & health.source_network_code.eq("RESSP")])}
    del strict
    print("Building the regional walking fallback network", flush=True)
    fallback = prepare_routing(walking_network(roads, bounds, allow_unverified_trunk=True), origins)
    fallback_times = {
        layer: np.where(
            np.isfinite(school_times[layer]), np.inf,
            fallback(school[school.in_network & (school.niveau.eq(level) if level else True)]),
        )
        for layer, level in LEVELS.items()
    }
    del fallback
    print("Building the regional driving network", flush=True)
    drive = prepare_routing(walking_network(roads, bounds, car=True), origins, directed=True)
    for layer, codes in HEALTH_LAYERS.items():
        if codes:
            health_times[layer] = drive(health[health.in_network & health.source_category_code.isin(codes)])
    del drive

    for domain, times, thresholds in (("school", school_times, THRESHOLDS), ("health", health_times, HEALTH_THRESHOLDS)):
        layers_by_area = {"ma:01": {}}
        metadata = {
            "geography_vintage": vintage,
            "population_source": "WorldPop 2024 calibrated to RGPH 2024",
            "osm_source": roads.name, "walking_speed_kmh": 4.5, "connector_multiplier": 1.3,
            "territory_thresholds": thresholds,
        }
        if domain == "school":
            metadata.update(school_release=RELEASE, fallback_method="Trunk and trunk-link roads without explicit access or foot restrictions")
        else:
            metadata.update(health_release=HEALTH_RELEASE, car_speed_by_road_type=CAR_KMH)
        for geo_id, item in territories.items():
            layers, grids = {}, {}
            scope = item["slice"]
            for layer, minutes in times.items():
                alternates = fallback_times[layer][scope] if domain == "school" else None
                residents = item["people"]
                local_times = minutes[scope]
                territory = totals(local_times, residents, alternates, thresholds)
                commune_results = []
                for i, commune in enumerate(item["communes"], 1):
                    mask = item["labels"] == i
                    commune_results.append({
                        "geo_id": commune.geo_id, "name": commune.name,
                        **totals(local_times[mask], residents[mask], alternates[mask] if alternates is not None else None, thresholds),
                    })
                np.testing.assert_allclose(sum(row["population"] for row in commune_results), residents.sum(), rtol=0, atol=1e-6)
                if domain == "school":
                    level = LEVELS[layer]
                    local = school[school.commune_geo_id.isin([row.geo_id for row in item["communes"]])]
                    local = local[local.niveau.eq(level)] if level else local
                else:
                    local = health[health.source_province_code.astype(str).str.zfill(3).eq(geo_id[-3:])]
                    codes = HEALTH_LAYERS[layer]
                    local = local[local.source_category_code.isin(codes)] if codes else local[local.source_network_code.eq("RESSP")]
                layers[layer] = {
                    "territory": territory, "communes": commune_results,
                    "local_roster_listings": len(local), "local_located_listings": int(local.located.sum()),
                }
                for key, values in ((layer, local_times), (f"{layer}_fallback", alternates)):
                    if values is not None:
                        grid = np.full(item["shape"], np.nan, dtype=np.float32)
                        grid[item["rows"], item["cols"]] = values
                        grids[key] = grid
            layers_by_area[geo_id] = layers
            save_artifact(OUTPUT / f"{domain}_{geo_id.replace(':', '_')}.npz", {
                **metadata, "geo_id": geo_id, "bounds": item["bounds"], "population_raster": item["source"], "layers": layers,
            }, grids)
            print(f"Published {domain} {geo_id}", flush=True)
        for layer, minutes in times.items():
            parts = [layers_by_area[geo_id][layer] for geo_id in territories]
            layers_by_area["ma:01"][layer] = {
                "territory": totals(minutes, population, fallback_times.get(layer) if domain == "school" else None, thresholds),
                "communes": [commune for part in parts for commune in part["communes"]],
                "local_roster_listings": sum(part["local_roster_listings"] for part in parts),
                "local_located_listings": sum(part["local_located_listings"] for part in parts),
            }
        save_artifact(OUTPUT / f"{domain}_ma_01.npz", {
            **metadata, "geo_id": "ma:01", "bounds": list(shapely.total_bounds(communes.geometry.to_numpy())),
            "layers": layers_by_area["ma:01"],
        }, {})


if __name__ == "__main__":
    main()
