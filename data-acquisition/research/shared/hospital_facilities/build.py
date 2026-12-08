"""Build a hospital candidate or the full Ministry health facility registry."""

import argparse
import csv
import hashlib
import json
import struct
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import yaml


REPO = Path(__file__).resolve().parents[4]
RESEARCH = REPO / "data-acquisition/research/local/new"
CONTRACT = REPO / "data/contracts-new/hospital_facilities.yaml"
VIEW = REPO / "data/sql/views/health/hospital_facilities.sql"
OUTPUT = REPO / "data/lakehouse/candidates/hospital_facilities"
MINISTRY = "data/raw/carte_sanitaire_2025"
REGISTRY = f"{MINISTRY}/ws_etab_csv.ashx"
LOCALITIES = f"{MINISTRY}/ws_ds_com_csv.ashx"
OSM = "x.json"
OSM_SELECTION = "data/interim/tta_health_facilities.csv"
OSM_SUPPLEMENT = "etablissements-sante-osm.csv"
REGION = "Tanger-Tetouan-Al Hoceima"
EXPECTED = {"carte_sanitaire": 23, "osm": 64}
REGISTRY_NETWORK_COUNTS = {"RH": 46, "RESSP": 299, "REMS": 19, "RISUM": 1}


def read_rows(relative_path, delimiter=","):
    with (RESEARCH / relative_path).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=delimiter))


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def unique_index(rows, key):
    index = {}
    for row in rows:
        value = key(row)
        if value in index:
            raise ValueError(f"Duplicate source ID: {value}")
        index[value] = row
    return index


def locality_key(row):
    return tuple(row[field].strip() for field in ("region", "delegation", "commune", "cs"))


def parse_ministry(categories=None):
    localities = defaultdict(list)
    for row in read_rows(LOCALITIES, "\t"):
        localities[locality_key(row)].append(row)
    for row in read_rows(REGISTRY, "\t"):
        if row["region"] != REGION or (categories is not None and row["abr_categorie"] not in categories):
            continue
        matches = localities[locality_key(row)]
        yield row, matches[0] if len(matches) == 1 else {}


def normalize_ministry(parsed, period, digest):
    row, locality = parsed
    return {
        "source_dataset": "carte_sanitaire",
        "source_release_id": f"{period}-{digest[:16]}",
        "source_facility_id": row["code"],
        "source_row_ref": f"{REGISTRY}#code={row['code']}",
        "observation_period": period,
        "facility_name": row["nom"],
        "source_category": row["categorie"],
        "source_category_code": row["abr_categorie"],
        "source_network": row["reseau"],
        "source_network_code": row["abr_reseau"],
        "milieu": row["milieu"],
        "id_categorie": row["id_categorie"],
        "id_reseau": row["id_reseau"],
        "nombre": source_count(row["nombre"]),
        "source_region": row["region"],
        "source_province": row["province"],
        "source_delegation": row["delegation"],
        "source_commune": row["commune"],
        "source_health_district": row["cs"],
        "source_region_code": locality.get("code_reg"),
        "source_province_code": locality.get("code_prov"),
        "source_commune_code": locality.get("code"),
        "source_health_district_code": locality.get("code_cs"),
        **point(row["lon"], row["lat"], "ministry_reported"),
    }


def parse_osm(expected_snapshot):
    snapshot = json.loads((RESEARCH / OSM).read_text(encoding="utf-8-sig"))
    if snapshot["osm3s"]["timestamp_osm_base"] != expected_snapshot:
        raise ValueError("Unexpected OSM snapshot timestamp")
    elements = unique_index(snapshot["elements"], lambda row: f"{row['type']}/{row['id']}")
    supplement = unique_index(read_rows(OSM_SUPPLEMENT), lambda row: row["osm_id"])
    for row in read_rows(OSM_SELECTION):
        if row["facility_type"] != "hospital":
            continue
        osm_id = row["osm_id"]
        element = elements[osm_id]
        tags = element["tags"]
        if (tags.get("healthcare") or tags.get("amenity")) != "hospital":
            raise ValueError(f"OSM object no longer matches hospital selection: {osm_id}")
        yield row, element, supplement.get(osm_id, {})


def normalize_osm(parsed, period, digest):
    row, element, supplement = parsed
    tags = element["tags"]
    is_node = element["type"] == "node"
    location = element if is_node else element.get("center", {})
    osm_id = row["osm_id"]
    return {
        "source_dataset": "osm",
        "source_release_id": f"{period}-{digest[:16]}",
        "source_facility_id": osm_id,
        "source_row_ref": f"{OSM}#elements/{osm_id}",
        "observation_period": period,
        "facility_name": tags.get("name") or supplement.get("name"),
        "name_fr": tags.get("name:fr"),
        "name_ar": tags.get("name:ar"),
        "source_category": "hospital",
        "candidate_province_code": row["province_code"],
        "source_city": tags.get("addr:city") or supplement.get("ville"),
        "source_street": tags.get("addr:street"),
        "supplemental_source_ref": (
            f"{OSM_SUPPLEMENT}#osm_id={osm_id}" if supplement else None
        ),
        **point(location.get("lon"), location.get("lat"), "osm_node" if is_node else "overpass_center"),
    }


def point(lon, lat, method):
    lon = None if lon in ("", None) else float(lon)
    lat = None if lat in ("", None) else float(lat)
    if lon is None and lat is None:
        return dict(longitude=None, latitude=None, geometry=None, coordinate_method="unavailable")
    if lon is None or lat is None or not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError(f"Invalid coordinate pair: {lon}, {lat}")
    return dict(longitude=lon, latitude=lat, geometry=struct.pack("<BIdd", 1, 1, lon, lat),
                coordinate_method=method)


def source_count(value):
    if value is None or not str(value).strip():
        return None
    count = int(str(value))
    if count < 0:
        raise ValueError(f"Negative Ministry count: {value}")
    return count


def parse_details(source):
    path = RESEARCH / source
    with path.open(encoding="utf-8-sig", newline="") as stream:
        first = stream.read(1)
        stream.seek(0)
        if first == "[":
            return json.load(stream)
        return list(csv.DictReader(stream, delimiter="\t"))


def attach_details(rows, details):
    facilities = unique_index(rows, lambda row: row["source_facility_id"])
    for name, column in details.items():
        source = column["source"]
        grouped = defaultdict(list)
        for index, record in enumerate(parse_details(source), start=1):
            if record["region"] != REGION:
                continue
            code = record["code"]
            if code not in facilities:
                raise ValueError(f"Unmatched facility code {code!r} in {source} record {index}")
            values = {
                field: record[field] if record[field] != "" else None
                for field in column["fields"] if field not in {"nombre", "source_row_ref"}
            }
            grouped[code].append({
                **values, "nombre": source_count(record["nombre"]),
                "source_row_ref": f"{source}#record={index}",
            })
        for code, row in facilities.items():
            row[name] = grouped.get(code, [])


def arrow_field(name, column):
    types = {"string": pa.string(), "float64": pa.float64(), "binary": pa.binary(),
             "int64": pa.int64()}
    if column["type"] == "list_struct":
        fields = [arrow_field(key, value) for key, value in column["fields"].items()]
        field_type = pa.list_(pa.field("element", pa.struct(fields), nullable=False))
    else:
        field_type = types[column["type"]]
    return pa.field(name, field_type, nullable=column.get("nullable", False))


def make_table(rows, contract):
    fields = [
        arrow_field(name, column)
        for name, column in contract["columns"].items()
    ]
    # GeoParquet's default CRS, when omitted, is OGC:CRS84.
    geo = {
        "version": "1.1.0",
        "primary_column": "geometry",
        "columns": {"geometry": {"encoding": "WKB", "geometry_types": ["Point"]}},
    }
    schema = pa.schema(fields, metadata={b"geo": json.dumps(geo).encode("utf-8")})
    normalized = [
        {**{name: None if value == "" else value for name, value in row.items()},
         "geo_match_method": "unresolved"}
        for row in rows
    ]
    normalized.sort(key=lambda row: tuple(row[name] for name in contract["key"]))
    return pa.Table.from_pylist(normalized, schema=schema)


def validate(path, expected_table, contract, view, expected_counts):
    actual = pq.read_table(path)
    if not actual.equals(expected_table, check_metadata=True):
        raise ValueError("Parquet round trip differs from normalized table")
    actual.validate(full=True)
    for field in actual.schema:
        if not field.nullable and actual[field.name].null_count:
            raise ValueError(f"Missing required field: {field.name}")
    rows = actual.to_pylist()
    unique_index(rows, lambda row: tuple(row[name] for name in contract["key"]))
    counts = Counter(row["source_dataset"] for row in rows)
    if counts != expected_counts:
        raise ValueError(f"Unexpected source counts: {dict(counts)}")
    for row in rows:
        expected = point(row["longitude"], row["latitude"], row["coordinate_method"])
        if row["geometry"] != expected["geometry"] or row["coordinate_method"] != expected["coordinate_method"]:
            raise ValueError(f"Inconsistent geometry for {row['source_row_ref']}")
        if row["geo_id"] is not None or row["geography_vintage"] is not None:
            raise ValueError("Canonical geography assignments are pending verification")

    dataset = contract["dataset"]
    public_view = f"health.{dataset}"
    missing_geometry = actual["geometry"].null_count
    report = {"source_counts": dict(counts), "missing_geometry": missing_geometry,
              "unresolved_geography": len(rows), "duckdb_view": public_view}
    if dataset == "ministry_health_facilities":
        networks = Counter(row["source_network_code"] for row in rows)
        if networks != REGISTRY_NETWORK_COUNTS or missing_geometry != 1:
            raise ValueError(f"Unexpected registry coverage: {dict(networks)}, {missing_geometry} missing geometry")
        report["network_counts"] = dict(networks)
        details = {}
        for name, column in contract["columns"].items():
            if column["type"] != "list_struct":
                continue
            children = [child for row in rows for child in row[name]]
            references = {child["source_row_ref"] for child in children}
            if len(children) != column["expected_rows"] or len(references) != len(children):
                raise ValueError(f"Unexpected detail row coverage in {name}: {len(children)} rows")
            details[name] = len(children)
        report["detail_rows"] = details
    with duckdb.connect() as database:
        database.execute("CREATE SCHEMA release_input")
        database.read_parquet(str(path)).create_view("staged_facilities")
        database.execute(f"CREATE VIEW release_input.{dataset} AS SELECT * FROM staged_facilities")
        database.execute(view.read_text(encoding="utf-8"))
        columns = database.sql(f"SELECT * FROM {public_view} LIMIT 0").columns
        count = database.execute(f"SELECT count(*) FROM {public_view}").fetchone()[0]
        if columns != actual.column_names or count != len(rows):
            raise ValueError("Shared DuckDB view differs from the candidate")
    return report


def input_digest(hashes, names):
    return hashlib.sha256(json.dumps({name: hashes[name] for name in names},
                                    sort_keys=True).encode("utf-8")).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ministry-registry", action="store_true",
                        help="Build all 365 regional Carte Sanitaire registry listings")
    args = parser.parse_args()
    dataset = "ministry_health_facilities" if args.ministry_registry else "hospital_facilities"
    contract_path = CONTRACT.with_name(f"{dataset}.yaml")
    view = VIEW.with_name(f"{dataset}.sql")
    output = OUTPUT.with_name(dataset)
    expected_counts = {"carte_sanitaire": 365} if args.ministry_registry else EXPECTED
    contract = yaml.safe_load(contract_path.read_text(encoding="utf-8"))
    sources = contract["provenance"]["sources"]
    ministry_files = [REGISTRY, LOCALITIES]
    details = {name: column for name, column in contract["columns"].items()
               if column["type"] == "list_struct"}
    ministry_files.extend(column["source"] for column in details.values())
    osm_files = [] if args.ministry_registry else [OSM, OSM_SELECTION, OSM_SUPPLEMENT]
    paths = {name: RESEARCH / name for name in ministry_files + osm_files}
    paths.update(contract=contract_path, view=view, builder=Path(__file__))
    hashes = {name: sha256(path) for name, path in paths.items()}
    ministry = sources["carte_sanitaire"]
    ministry_hash = input_digest(hashes, ministry_files)
    rows = [
        normalize_ministry(row, ministry["observation_period"], ministry_hash)
        for row in parse_ministry(ministry.get("categories"))
    ]
    attach_details(rows, details)
    if osm_files:
        osm_snapshot = sources["osm"]["snapshot_utc"]
        osm_hash = input_digest(hashes, osm_files)
        rows.extend(normalize_osm(row, osm_snapshot[:10], osm_hash) for row in parse_osm(osm_snapshot))
    table = make_table(rows, contract)
    version = f"tta-{input_digest(hashes, hashes)[:16]}"
    destination = output / version
    filename = contract["file"]
    output.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        report = validate(destination / filename, table, contract, view, expected_counts)
    else:
        with TemporaryDirectory(prefix=".stage-", dir=output) as temporary:
            staged = Path(temporary) / version
            staged.mkdir()
            pq.write_table(table, staged / filename)
            report = validate(staged / filename, table, contract, view, expected_counts)
            if any(sha256(path) != hashes[name] for name, path in paths.items()):
                raise ValueError("An input changed during the build")
            manifest = {
                "version": version,
                "inputs": {
                    name: {"path": paths[name].relative_to(REPO).as_posix(), "sha256": digest}
                    for name, digest in hashes.items()
                },
                "provenance": contract["provenance"],
                "output_sha256": sha256(staged / filename),
                "validation": report,
            }
            (staged / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
            try:
                staged.rename(destination)
            except OSError:
                if not destination.is_dir():
                    raise
                report = validate(destination / filename, table, contract, view, expected_counts)
    print(destination / filename)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
