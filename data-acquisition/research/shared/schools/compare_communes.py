"""Assign common commune labels to OSM and roster listings and compare coverage."""

import argparse
import csv
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import pyarrow.parquet as pq
from shapely import Point, STRtree, from_wkb


REPO = Path(__file__).resolve().parents[4]
INTERIM = REPO / "data-acquisition/research/local/new/data/interim"
GEOGRAPHY = REPO / "data/lakehouse/silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1"
PROVINCE_ALIASES = {"tangerassila": "tangerassilah"}
LOCAL_ALIASES = {
    ("ma:01.511", "tangermedina"): "medina",
    ("ma:01.511", "charfmghogha"): "mghogha",
    ("ma:01.511", "charfsouani"): "souani",
    ("ma:01.405", "moqrisset"): "moqrissat",
    ("ma:01.405", "ounnana"): "ouannana",
    ("ma:01.051", "bniabdallah"): "bniabdellah",
}
MATCH_FIELDS = ("geography_vintage", "commune_geo_id", "commune", "commune_province",
                "arrondissement_geo_id", "arrondissement", "commune_match_status")


def label_key(value):
    text = (value or "").split(":", 1)[-1]
    text = re.sub(r"\s*\([^)]*\)\s*$", "", text)
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if c.isalnum())


def parent(row, areas):
    return areas[row["parent_geo_id"]]


def load_geography(directory):
    rows = pq.read_table(directory / "admin_areas.parquet").to_pylist()
    areas = {row["geo_id"]: row for row in rows}
    vintages = {row["geography_vintage"] for row in rows}
    if len(vintages) != 1 or len(areas) != len(rows):
        raise ValueError("Expected one geography vintage and unique area IDs")
    polygons = {}
    for row in pq.read_table(directory / "admin_boundaries.geoparquet").to_pylist():
        key = row["geo_id"]
        if areas[key]["geo_type"] not in {"commune", "arrondissement"}:
            continue
        if key in polygons or row["boundary_version"] not in vintages:
            raise ValueError(f"Duplicate or mismatched boundary: {key}")
        shape = from_wkb(row["geometry"])
        if shape.is_empty or not shape.is_valid or shape.geom_type not in {"Polygon", "MultiPolygon"}:
            raise ValueError(f"Invalid boundary: {key}")
        polygons[key] = shape
    expected = {key for key, row in areas.items() if row["geo_type"] in {"commune", "arrondissement"}}
    if polygons.keys() != expected:
        raise ValueError("Missing commune or arrondissement boundaries")
    return areas, polygons, vintages.pop()


def matched(commune, arrondissement, areas, vintage, status):
    return dict(
        geography_vintage=vintage,
        commune_geo_id=commune["geo_id"] if commune else None,
        commune=commune["name"] if commune else None,
        commune_province=parent(commune, areas)["name"] if commune else None,
        arrondissement_geo_id=arrondissement["geo_id"] if arrondissement else None,
        arrondissement=arrondissement["name"] if arrondissement else None,
        commune_match_status=status,
    )


def assign_osm(rows, areas, polygons, vintage):
    commune_ids = [key for key in polygons if areas[key]["geo_type"] == "commune"]
    tree = STRtree([polygons[key] for key in commune_ids])
    children = defaultdict(list)
    for key in polygons:
        if areas[key]["geo_type"] == "arrondissement":
            children[areas[key]["parent_geo_id"]].append(key)
    for row in rows:
        lon, lat = row["longitude"], row["latitude"]
        commune = arrondissement = None
        status = "missing_coordinates"
        if lon and lat:
            x, y = float(lon), float(lat)
            if not (-180 <= x <= 180 and -90 <= y <= 90):
                raise ValueError(f"Invalid point: {row['osm_id']}")
            point = Point(x, y)
            candidates = tree.query(point, predicate="covered_by")
            if len(candidates) == 0:
                status = "outside_commune_polygons"
            elif len(candidates) > 1:
                status = "multiple_commune_polygons"
            else:
                key = commune_ids[candidates[0]]
                if not polygons[key].contains(point):
                    status = "on_commune_boundary"
                else:
                    commune = areas[key]
                    candidate_children = [k for k in children[key] if polygons[k].covers(point)]
                    if len(candidate_children) == 1 and polygons[candidate_children[0]].contains(point):
                        arrondissement = areas[candidate_children[0]]
                    status = "point_in_commune"
        elif lon or lat:
            status = "incomplete_coordinates"
        yield {**row, **matched(commune, arrondissement, areas, vintage, status)}


def assign_roster(rows, areas, vintage):
    provinces = defaultdict(list)
    localities = defaultdict(list)
    for area in areas.values():
        kind = area["geo_type"]
        if kind in {"province", "prefecture"}:
            provinces[label_key(area["name"])].append(area)
        elif kind in {"commune", "arrondissement"}:
            commune = parent(area, areas) if kind == "arrondissement" else area
            province = parent(commune, areas)["geo_id"]
            localities[province, label_key(area["name"])].append(area)
    for row in rows:
        province_key = label_key(row["LL_PROV"])
        province_matches = provinces[PROVINCE_ALIASES.get(province_key, province_key)]
        commune = arrondissement = None
        status = "province_unmatched_or_ambiguous"
        if len(province_matches) == 1:
            key = (province_matches[0]["geo_id"], label_key(row["LL_COM"]))
            lookup = LOCAL_ALIASES.get(key, key[1])
            matches = localities[key[0], lookup]
            status = "commune_label_unmatched_or_ambiguous"
            if len(matches) == 1:
                area = matches[0]
                arrondissement = area if area["geo_type"] == "arrondissement" else None
                commune = parent(area, areas) if arrondissement else area
                status = "source_label_alias" if lookup != key[1] or province_key in PROVINCE_ALIASES else "source_label"
        yield {**row, **matched(commune, arrondissement, areas, vintage, status)}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames or set(reader.fieldnames).intersection(MATCH_FIELDS):
            raise ValueError(f"Expected original, unannotated input: {path}")
        return reader.fieldnames, list(reader)


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--osm", type=Path, default=INTERIM / "tta_schools_facilities.csv")
    parser.add_argument("--roster", type=Path, default=INTERIM / "tta_etablissements_juillet_2026.csv")
    parser.add_argument("--geography-release", type=Path, default=GEOGRAPHY)
    parser.add_argument("--output-dir", type=Path, default=INTERIM / "school_commune_review")
    args = parser.parse_args()
    areas, polygons, vintage = load_geography(args.geography_release)
    osm_fields, osm_source = read_csv(args.osm)
    roster_fields, roster_source = read_csv(args.roster)
    osm = list(assign_osm(osm_source, areas, polygons, vintage))
    roster = list(assign_roster(roster_source, areas, vintage))
    osm_counts = Counter(row["commune_geo_id"] for row in osm)
    roster_counts = Counter(row["commune_geo_id"] for row in roster)
    counts = [
        (key, area["name"], parent(area, areas)["name"], roster_counts[key], osm_counts[key],
         osm_counts[key] - roster_counts[key])
        for key, area in sorted(areas.items()) if area["geo_type"] == "commune"
    ]
    args.output_dir.mkdir(parents=True, exist_ok=True)
    write_csv(args.output_dir / "osm_schools_with_commune.csv", [*osm_fields, *MATCH_FIELDS], osm)
    write_csv(args.output_dir / "roster_with_commune.csv", [*roster_fields, *MATCH_FIELDS], roster)
    fields = ("commune_geo_id", "commune", "province", "roster_listings", "osm_objects", "osm_minus_roster")
    write_csv(args.output_dir / "counts_by_commune.csv", fields, (dict(zip(fields, row)) for row in counts))
    for label, rows in (("OSM", osm), ("Roster", roster)):
        print(f"{label}: {len(rows)} rows, {dict(Counter(row['commune_match_status'] for row in rows))}")
    print(f"Reports: {args.output_dir.resolve()}")


if __name__ == "__main__":
    main()
