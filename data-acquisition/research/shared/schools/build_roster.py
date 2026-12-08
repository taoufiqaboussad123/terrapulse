"""Build a GeoParquet candidate from the reviewed school roster."""

import csv
import json
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import pyarrow.parquet as pq
import yaml

from build import REPO, digest, make_table, point, sha256


RESEARCH = REPO / "data-acquisition/research/local/new"
REVIEW = RESEARCH / "data/interim/school_commune_review"
ROSTER = REVIEW / "roster_with_reviewed_osm_coordinates.csv"
OSM = REVIEW / "osm_schools_with_commune.csv"
CONTRACT = REPO / "data/contracts-new/school_roster.yaml"
VIEW = REPO / "data/sql/views/education/school_roster.sql"
OUTPUT = REPO / "data/lakehouse/candidates/school_roster"
ACCEPTED = {"exact_name_in_commune", "reviewed_name_in_commune", "user_reviewed_name_in_commune"}


def read_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def normalize(row, osm_by_id):
    record = {field: value if value != "" else None for field, value in row.items()}
    record["source_row"] = int(row["source_row"])
    for field in ("latitude", "longitude"):
        record[field] = float(row[field]) if row[field] else None
    record["geometry"] = point(record["longitude"], record["latitude"])
    if record["geometry"] is None:
        if record["osm_id"] or record["osm_coordinate_method"] or record["coordinate_match_status"] in ACCEPTED:
            raise ValueError(f"Missing coordinates for accepted match: {row['source_file']}#{row['source_row']}")
        return record
    if record["coordinate_match_status"] not in ACCEPTED:
        raise ValueError(f"Coordinates without an accepted match: {row['source_file']}#{row['source_row']}")
    osm = osm_by_id[record["osm_id"]]
    for field in ("geography_vintage", "commune_geo_id"):
        if not record[field] or record[field] != osm[field]:
            raise ValueError(f"Geography differs for {record['osm_id']}")
    if (record["latitude"], record["longitude"], record["osm_coordinate_method"]) != (
        float(osm["latitude"]), float(osm["longitude"]), osm["coordinate_method"]
    ):
        raise ValueError(f"Coordinates or method differ for {record['osm_id']}")
    return record


def validate(path, expected, contract):
    actual = pq.read_table(path)
    actual.validate(full=True)
    if not actual.equals(expected, check_metadata=True):
        raise ValueError("Roster GeoParquet differs from the normalized table")
    for field in actual.schema:
        if not field.nullable and actual[field.name].null_count:
            raise ValueError(f"Missing required field: {field.name}")
    rows = actual.to_pylist()
    if len({tuple(row[field] for field in contract["key"]) for row in rows}) != len(rows):
        raise ValueError("Duplicate workbook record reference")
    if Counter(row["niveau"] for row in rows) != {
        "primaire": 890, "collégial": 250, "qualifiant": 184, "BTS": 6, "CPGE": 7
    }:
        raise ValueError("The candidate does not contain the full July 2026 TTA roster")
    with duckdb.connect() as database:
        database.execute("CREATE SCHEMA release_input")
        database.read_parquet(str(path)).create_view("staged_roster")
        database.execute("CREATE VIEW release_input.school_roster AS SELECT * FROM staged_roster")
        database.execute(VIEW.read_text(encoding="utf-8"))
        columns = database.sql("SELECT * FROM education.school_roster LIMIT 0").columns
        counts = database.execute("SELECT count(*), count(geometry) FROM education.school_roster").fetchall()[0]
    missing = actual["geometry"].null_count
    if columns != actual.column_names or counts != (len(rows), len(rows) - missing):
        raise ValueError("DuckDB view differs from school_roster")
    return {
        "rows": len(rows), "with_coordinates": len(rows) - missing, "missing_geometry": missing,
        "by_level": dict(Counter(row["niveau"] for row in rows)),
        "by_coordinate_status": dict(Counter(row["coordinate_match_status"] for row in rows)),
        "duckdb_view": "education.school_roster",
    }


def main():
    inputs = (ROSTER, OSM, CONTRACT, VIEW, Path(__file__).resolve(), Path(__file__).with_name("build.py"))
    hashes = {path.relative_to(REPO).as_posix(): sha256(path) for path in inputs}
    contract = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
    osm_rows = read_rows(OSM)
    osm_by_id = {row["osm_id"]: row for row in osm_rows}
    if len(osm_by_id) != len(osm_rows):
        raise ValueError("Duplicate OSM object ID")
    table = make_table([normalize(row, osm_by_id) for row in read_rows(ROSTER)], contract)
    version = f"tta-{digest(hashes)}"
    destination = OUTPUT / version
    filename = contract["file"]
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        report = validate(destination / filename, table, contract)
    else:
        with TemporaryDirectory(prefix=".stage-", dir=OUTPUT) as temporary:
            staged = Path(temporary) / version
            staged.mkdir()
            pq.write_table(table, staged / filename)
            report = validate(staged / filename, table, contract)
            if any(sha256(REPO / path) != digest_value for path, digest_value in hashes.items()):
                raise ValueError("An input changed during the build")
            manifest = {"version": version, "inputs": hashes, "output_sha256": sha256(staged / filename),
                        "provenance": contract["provenance"], "validation": report}
            (staged / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
            try:
                staged.rename(destination)
            except OSError:
                if not destination.is_dir():
                    raise
                report = validate(destination / filename, table, contract)
    print(destination / filename)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
