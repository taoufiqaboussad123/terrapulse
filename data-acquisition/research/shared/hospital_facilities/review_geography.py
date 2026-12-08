"""Propose commune matches from hospital coordinates without modifying either release."""

import argparse
import csv
import math
from collections import Counter
from pathlib import Path

import pyarrow.parquet as pq
from shapely import from_wkb
from shapely.affinity import scale


def load_geography(directory):
    rows = pq.read_table(directory / "admin_areas.parquet").to_pylist()
    areas = {row["geo_id"]: row for row in rows}
    communes = {row["geo_id"] for row in rows if row["geo_type"] == "commune"}
    vintages = {row["geography_vintage"] for row in rows}
    if not communes or len(areas) != len(rows) or len(vintages) != 1:
        raise ValueError("Expected unique administrative areas and communes from one geography vintage")
    vintage = vintages.pop()
    shapes = {}
    for row in pq.read_table(directory / "admin_boundaries.geoparquet").to_pylist():
        geo_id = row["geo_id"]
        if geo_id not in communes:
            continue
        if row["boundary_version"] != vintage or geo_id in shapes:
            raise ValueError(f"Mismatched vintage or duplicate boundary for {geo_id}")
        shape = from_wkb(row["geometry"])
        if shape.is_empty or not shape.is_valid or shape.geom_type not in {"Polygon", "MultiPolygon"}:
            raise ValueError(f"Invalid commune boundary for {geo_id}")
        shapes[geo_id] = shape
    if shapes.keys() != communes:
        raise ValueError("A commune is missing its boundary")
    return vintage, areas, shapes


def spatial_evidence(row, shapes, threshold):
    if row["geometry"] is None:
        return [], None, ["missing_coordinates"]
    point = from_wkb(row["geometry"])
    if point.geom_type != "Point" or point.is_empty or (point.x, point.y) != (row["longitude"], row["latitude"]):
        raise ValueError(f"Invalid point for {row['source_facility_id']}")
    matches = sorted(geo_id for geo_id, shape in shapes.items() if shape.covers(point))
    flags = []
    if not matches:
        flags.append("outside_commune_polygons")
    elif len(matches) > 1:
        flags.append("multiple_commune_polygons")
    elif not shapes[matches[0]].contains(point):
        flags.append("on_boundary")

    # Local equirectangular approximation for review, with metres per degree at the point.
    metres_per_degree = math.pi * 6_371_008.8 / 180
    nearby = [shapes[geo_id] for geo_id in matches] or list(shapes.values())
    distance = min(
        scale(shape.boundary, xfact=metres_per_degree * math.cos(math.radians(point.y)),
              yfact=metres_per_degree, origin=point).distance(point)
        for shape in nearby
    )
    if distance <= threshold:
        flags.append("near_boundary")
        if row["coordinate_method"] == "overpass_center":
            flags.append("approximate_osm_center_near_boundary")
    return matches, round(distance, 1), flags


def review(rows, geography, threshold):
    vintage, areas, shapes = geography
    records = []
    for row in rows:
        matches, distance, flags = spatial_evidence(row, shapes, threshold)
        proposed = matches[0] if len(matches) == 1 and "on_boundary" not in flags else None
        commune = areas.get(proposed, {})
        parent = areas.get(commune.get("parent_geo_id"), {})
        records.append({
            "source_dataset": row["source_dataset"],
            "source_release_id": row["source_release_id"],
            "source_facility_id": row["source_facility_id"],
            "source_row_ref": row["source_row_ref"],
            "facility_name": row["facility_name"],
            "source_province_code": row["source_province_code"],
            "source_delegation": row["source_delegation"],
            "source_commune": row["source_commune"],
            "source_commune_code": row["source_commune_code"],
            "candidate_province_code": row["candidate_province_code"],
            "longitude": row["longitude"],
            "latitude": row["latitude"],
            "coordinate_method": row["coordinate_method"],
            "proposed_geo_id": proposed,
            "proposed_geography_vintage": vintage if proposed else None,
            "proposed_commune_name": commune.get("name"),
            "proposed_commune_code": commune.get("official_code"),
            "proposed_parent_name": parent.get("name"),
            "evidence": "point_in_commune" if proposed else "no_unique_interior_match",
            "spatial_commune_geo_ids": "|".join(matches),
            "approx_boundary_distance_m": distance,
            "review_flags": "|".join(flags),
        })
    return records


def write_csv(path, records):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hospitals", type=Path, required=True)
    parser.add_argument("--geography-release", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--border-metres", type=float, default=250,
                        help="Flag points within this approximate distance of a commune border (default: 250)")
    args = parser.parse_args()
    if not math.isfinite(args.border_metres) or args.border_metres < 0:
        parser.error("--border-metres must be finite and nonnegative")

    geography = load_geography(args.geography_release)
    hospitals = pq.read_table(args.hospitals).to_pylist()
    records = review(hospitals, geography, args.border_metres)
    if not records:
        raise ValueError("Expected a hospital candidate with facility listings")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    output = args.output_dir / "hospital_commune_matches.csv"
    write_csv(output, records)
    flags = Counter(flag for row in records for flag in row["review_flags"].split("|") if flag)
    proposed = sum(row["proposed_geo_id"] is not None for row in records)
    print(f"{len(records)} listings, {proposed} commune proposals, {len(records) - proposed} unresolved")
    print(f"{sum(bool(row['review_flags']) for row in records)} listings flagged: {dict(sorted(flags.items()))}")
    print(f"Review CSV: {output.resolve()}")


if __name__ == "__main__":
    main()
