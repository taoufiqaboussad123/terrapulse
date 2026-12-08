"""Export the existing TERRAPULSE TTA boundary release to GeoJSON."""
import json

import pyarrow.parquet as parquet
from shapely import from_wkb
from shapely.geometry import mapping, shape
from shapely import orient_polygons

RELEASE = "tta-local-v1-bff6f82cc0895ee1"


def collection(features):
    return {"type": "FeatureCollection", "features": features}


def dumps(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def geometry(feature):
    geom = shape(feature["geometry"])
    if geom.is_empty or not geom.is_valid:
        raise ValueError(f"Invalid geometry: {feature['properties']}")
    x1, y1, x2, y2 = geom.bounds
    if not (-7 < x1 <= x2 < -2 and 34 < y1 <= y2 < 37):
        raise ValueError(f"Geometry outside expected WGS84 TTA extent: {geom.bounds}")
    return geom


def export(repo, raw):
    release = repo / "data/lakehouse/silver/administrative_geography" / RELEASE
    boundaries = {r["geo_id"]: r for r in parquet.read_table(
        release / "admin_boundaries.geoparquet").to_pylist()}
    areas = {r["geo_id"]: r for r in parquet.read_table(
        release / "admin_areas.parquet").to_pylist()}
    groups = {"communes": [], "provinces": []}
    for area in sorted(areas.values(), key=lambda row: row["official_code"]):
        level = area["geo_type"]
        if level not in {"commune", "province", "prefecture"}:
            continue
        parent = areas[area["parent_geo_id"]] if level == "commune" else area
        boundary = boundaries[area["geo_id"]]
        feature = {"type": "Feature", "id": area["geo_id"],
                   "geometry": mapping(orient_polygons(from_wkb(boundary["geometry"]))),
                   "properties": {"name": area["name"], "official_code": area["official_code"],
                                  "geo_type": level, "province_prefecture": parent["name"],
                                  "province_code": parent["official_code"], "boundary_vintage": RELEASE,
                                  "boundary_source_ref": boundary["source_ref"],
                                  "boundary_source_sha256": boundary["source_sha256"]}}
        geometry(feature)
        groups["communes" if level == "commune" else "provinces"].append(feature)
    for key, features in groups.items():
        (raw / f"tta_{key}.geojson").write_text(dumps(collection(features)), encoding="utf-8")
    return tuple(collection(groups[key]) for key in ("communes", "provinces"))
