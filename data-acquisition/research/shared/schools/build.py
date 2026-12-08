"""Build both school candidate tables from the archived local research inputs."""

import csv
import hashlib
import json
import struct
from collections import Counter
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import yaml


REPO = Path(__file__).resolve().parents[4]
RESEARCH = REPO / "data-acquisition/research/local/new"
OUTPUT = REPO / "data/lakehouse/candidates/schools"
DATASETS = ("school_facilities", "public_school_counts")
SNAPSHOT = "x.json"
SELECTION = "data/interim/tta_schools_facilities.csv"
COUNTS = "etablissements-scolaires-publics-par-province-maroc-2026.csv"
EDUCATION_TAGS = {"school", "kindergarten", "college", "university", "language_school"}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from enumerate(csv.DictReader(stream), start=1)


def parse_osm(provenance):
    snapshot = json.loads((RESEARCH / SNAPSHOT).read_text(encoding="utf-8-sig"))
    timestamp = snapshot["osm3s"]["timestamp_osm_base"]
    if timestamp != provenance["snapshot_utc"]:
        raise ValueError(f"Unexpected OSM snapshot: {timestamp}")
    elements = {}
    for element in snapshot["elements"]:
        osm_id = f"{element['type']}/{element['id']}"
        if osm_id in elements:
            raise ValueError(f"Duplicate OSM ID: {osm_id}")
        elements[osm_id] = element
    for _, row in read_csv(RESEARCH / SELECTION):
        yield row, elements[row["osm_id"]]


def education_tag(tags):
    amenity = tags.get("amenity")
    key = "amenity" if amenity in EDUCATION_TAGS else "education"
    education = tags.get(key)
    if education in EDUCATION_TAGS:
        return key, education, "facility_tag"
    if tags.get("building") == "school":
        return "building", "school", "school_building"
    raise ValueError("Selected OSM object does not qualify as an education facility")


def point(lon, lat):
    if lon is None and lat is None:
        return None
    if lon is None or lat is None or not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError(f"Invalid coordinate pair: {lon}, {lat}")
    return struct.pack("<BIdd", 1, 1, lon, lat)


def normalize_osm(parsed, observed_at, release_id):
    selection, element = parsed
    tags = element["tags"]
    key, value, classification = education_tag(tags)
    if (value, classification) != (selection["facility_type"], selection["classification"]):
        raise ValueError(f"Education classification changed: {selection['osm_id']}")
    is_node = element["type"] == "node"
    coordinates = element if is_node else element.get("center", {})
    lon, lat = coordinates.get("lon"), coordinates.get("lat")
    geometry = point(lon, lat)
    return {
        "source_dataset": "osm",
        "source_release_id": release_id,
        "source_facility_id": selection["osm_id"],
        "source_row_ref": f"{SNAPSHOT}#elements/{selection['osm_id']}",
        "observed_at": observed_at,
        "facility_name": tags.get("name") or None,
        "name_fr": tags.get("name:fr") or None,
        "name_ar": tags.get("name:ar") or None,
        "source_city": tags.get("addr:city") or None,
        "source_street": tags.get("addr:street") or None,
        "source_tag_key": key,
        "source_tag_value": value,
        "facility_type": value,
        "classification": classification,
        "longitude": lon,
        "latitude": lat,
        "geometry": geometry,
        "coordinate_method": ("osm_node" if is_node else "overpass_center") if geometry else "unavailable",
        "candidate_province_code": selection["province_code"] or None,
        "geo_match_method": "unresolved",
    }


def parse_counts(provenance):
    # The source includes a large WKT field that is outside the count grain.
    csv.field_size_limit(10_000_000)
    for number, row in read_csv(RESEARCH / COUNTS):
        if row["code_reg"] == provenance["source_region_code"]:
            if int(row["millesime"]) != provenance["reference_year"]:
                raise ValueError(f"Unexpected reference year in CSV record {number}")
            yield number, row


def normalize_counts(parsed, columns, release_id):
    number, row = parsed
    for level, column in columns.items():
        value = row[column].strip()
        yield {
            "source_dataset": "ministry_public_school_counts",
            "source_release_id": release_id,
            "source_row_ref": f"{COUNTS}#record={number}&column={column}",
            "source_region_code": row["code_reg"],
            "source_province_code": row["code_prov"],
            "source_province_name": row["province"],
            "reference_year": int(row["millesime"]),
            "school_level": level,
            "school_count": int(value) if value else None,
            "geo_match_method": "unresolved",
        }


def make_table(rows, contract):
    types = {
        "string": pa.string(), "int64": pa.int64(), "float64": pa.float64(),
        "binary": pa.binary(), "timestamp_utc": pa.timestamp("us", tz="UTC"),
    }
    fields = [
        pa.field(name, types[column["type"]], nullable=column.get("nullable", False))
        for name, column in contract["columns"].items()
    ]
    metadata = None
    if "geometry" in contract:
        # GeoParquet defaults to OGC:CRS84 when the CRS is omitted.
        geometry = contract["geometry"]
        column = geometry["column"]
        geo = {"version": "1.1.0", "primary_column": column, "columns": {
            column: {"encoding": geometry["encoding"], "geometry_types": geometry["types"]},
        }}
        metadata = {b"geo": json.dumps(geo).encode("utf-8")}
    rows.sort(key=lambda row: tuple(row[name] for name in contract["key"]))
    return pa.Table.from_pylist(rows, schema=pa.schema(fields, metadata=metadata))


def validate_facilities(rows):
    counts = Counter(row["classification"] for row in rows)
    types = Counter(row["facility_type"] for row in rows)
    if (counts != {"facility_tag": 1498, "school_building": 77}
            or types != {"school": 1533, "college": 19, "university": 18, "kindergarten": 5}):
        raise ValueError(f"Unexpected education coverage: {dict(counts)}, {dict(types)}")
    for row in rows:
        if row["geometry"] != point(row["longitude"], row["latitude"]):
            raise ValueError(f"Inconsistent geometry: {row['source_facility_id']}")
    return {"by_classification": dict(counts), "by_facility_type": dict(types),
            "missing_geometry": sum(r["geometry"] is None for r in rows)}


def validate_counts(rows, levels):
    provinces = {}
    for row in rows:
        count = row["school_count"]
        if count is not None and count < 0:
            raise ValueError(f"Negative count: {row['source_row_ref']}")
        provinces.setdefault(row["source_province_code"], {})[row["school_level"]] = count
    if len(provinces) != 8:
        raise ValueError("Expected counts for eight provinces or prefectures")
    checked = 0
    for code, counts in provinces.items():
        if counts.keys() != levels.keys():
            raise ValueError(f"Missing school levels for {code}")
        if None not in counts.values():
            if counts["total"] != sum(counts[level] for level in levels if level != "total"):
                raise ValueError(f"Published total disagrees with component counts for {code}")
            checked += 1
    return {"provinces_or_prefectures": len(provinces), "totals_checked": checked,
            "missing_counts": sum(r["school_count"] is None for r in rows)}


def validate(directory, tables, contracts, views):
    reports = {}
    with duckdb.connect() as database:
        database.execute("CREATE SCHEMA release_input")
        for name, expected in tables.items():
            contract = contracts[name]
            path = directory / contract["file"]
            actual = pq.read_table(path)
            actual.validate(full=True)
            if not actual.equals(expected, check_metadata=True):
                raise ValueError(f"Parquet round trip differs for {name}")
            rows = actual.to_pylist()
            required = [field.name for field in actual.schema if not field.nullable]
            if any(row[column] in (None, "") for row in rows for column in required):
                raise ValueError(f"Missing required value in {name}")
            if len({tuple(row[field] for field in contract["key"]) for row in rows}) != len(rows):
                raise ValueError(f"Duplicate key in {name}")
            if any(row["geo_id"] is not None or row["geography_vintage"] is not None
                   or row["geo_match_method"] != "unresolved" for row in rows):
                raise ValueError(f"Unexpected geographic assignment in {name}")
            metrics = (validate_facilities(rows) if name == "school_facilities"
                       else validate_counts(rows, contract["provenance"]["source_columns"]))
            database.read_parquet(str(path)).create_view(f"staged_{name}")
            database.execute(f"CREATE VIEW release_input.{name} AS SELECT * FROM staged_{name}")
            database.execute(views[name].read_text(encoding="utf-8"))
            public_view = f"education.{name}"
            columns = database.sql(f"SELECT * FROM {public_view} LIMIT 0").columns
            count = database.execute(f"SELECT count(*) FROM {public_view}").fetchall()[0][0]
            if columns != actual.column_names or count != len(rows):
                raise ValueError(f"DuckDB view differs from {name}")
            reports[name] = {"rows": len(rows), "duckdb_view": public_view, **metrics}
    return reports


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def digest(hashes):
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode("utf-8")).hexdigest()[:16]


def main():
    contract_paths = {name: REPO / f"data/contracts-new/{name}.yaml" for name in DATASETS}
    views = {name: REPO / f"data/sql/views/education/{name}.sql" for name in DATASETS}
    inputs = [RESEARCH / source for source in (SNAPSHOT, SELECTION, COUNTS)]
    paths = inputs + list(contract_paths.values()) + list(views.values()) + [Path(__file__).resolve()]
    hashes = {path: sha256(path) for path in paths}
    contracts = {name: yaml.safe_load(path.read_text(encoding="utf-8")) for name, path in contract_paths.items()}
    facilities, counts = (contracts[name]["provenance"] for name in DATASETS)
    timestamp = datetime.fromisoformat(facilities["snapshot_utc"])
    osm_release = f"{timestamp.date()}-{digest({p: hashes[RESEARCH / p] for p in (SNAPSHOT, SELECTION)})}"
    counts_release = f"{counts['reference_year']}-{hashes[RESEARCH / COUNTS][:16]}"
    rows = {
        "school_facilities": [normalize_osm(row, timestamp, osm_release) for row in parse_osm(facilities)],
        "public_school_counts": [
            observation for row in parse_counts(counts)
            for observation in normalize_counts(row, counts["source_columns"], counts_release)
        ],
    }
    tables = {name: make_table(rows[name], contracts[name]) for name in DATASETS}
    input_hashes = {path.relative_to(REPO).as_posix(): value for path, value in hashes.items()}
    version = f"tta-{digest(input_hashes)}"
    destination = OUTPUT / version
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        report = validate(destination, tables, contracts, views)
    else:
        with TemporaryDirectory(prefix=".stage-", dir=OUTPUT) as temporary:
            staged = Path(temporary) / version
            staged.mkdir()
            for name, table in tables.items():
                pq.write_table(table, staged / contracts[name]["file"])
            report = validate(staged, tables, contracts, views)
            if any(sha256(path) != value for path, value in hashes.items()):
                raise ValueError("An input changed during the build")
            manifest = {
                "version": version, "input_sha256": input_hashes,
                "output_sha256": {
                    contract["file"]: sha256(staged / contract["file"]) for contract in contracts.values()
                },
                "provenance": {name: contract["provenance"] for name, contract in contracts.items()},
                "validation": report,
            }
            (staged / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
            try:
                staged.rename(destination)
            except OSError:
                if not destination.is_dir():
                    raise
                report = validate(destination, tables, contracts, views)
    print(destination)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
