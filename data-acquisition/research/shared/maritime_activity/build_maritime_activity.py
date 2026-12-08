"""Aggregate ship tracking data into three map layers: port visits, fishing, and passages through the Strait of Gibraltar.

Only totals are written: no ship name, identifier or single trip. Run from the repository root:
    python data-acquisition/research/shared/maritime_activity/build_maritime_activity.py
"""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil

import duckdb
import yaml

ROOT = Path(__file__).resolve().parents[4]
LAKE = ROOT / "data/lakehouse"
GFW = LAKE / "silver/maritime/gfw/v0.1.0"
PORTWATCH = LAKE / "silver/maritime/portwatch/v0.1.0"
OUT = LAKE / "gold/maritime_activity"
CONTRACTS = ROOT / "data/contracts-new"
METHOD_VERSION = "maritime_activity_v0.1.0"
RUN_ID = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
START, END = "2023-01-01", "2026-11-01"     # whole months covered by both sources; END is excluded
CELL = 20                                   # cells per degree: 0.05 degree, about 5.5 km by 4.5 km
MIN_VESSELS = 3                             # a cell with fewer ships could point to one of them
MIN_VISITS = 100                            # over the whole period; below, visits only touch the edge of the collected area
INPUTS = {"port_visit": GFW / "fact_gfw_port_visit.parquet", "fishing_event": GFW / "fact_gfw_fishing_event.parquet",
          "chokepoint_activity": PORTWATCH / "fact_daily_chokepoint_activity.parquet", "chokepoint": PORTWATCH / "dim_chokepoint.parquet"}
# Names shown on the map. The two codes have no name in the source.
PORTS = {
    "mar-tangermed": "Tanger Med", "mar-tangier": "Tanger Ville", "mar-smir": "Marina Smir", "esp-algeciras": "Algésiras", "gib-gibraltar": "Gibraltar",
    "esp-cueta": "Ceuta", "esp-tarifa": "Tarifa", "esp-torreguadiaro": "Torreguadiaro", "esp-puertodejosebanus": "Puerto Banús", "esp-barbate": "Barbate",
    "esp-bancodelhoyoanchorage": "Mouillage Banco del Hoyo", "esp-alcaidesa": "Alcaidesa", "esp-campamento": "Campamento",
    "esp-esp-270": "Point d’escale ESP-270 (sans nom dans la source)", "esp-esp-274": "Point d’escale ESP-274 (sans nom dans la source)"}
TABLES = {
    "fact_port_visit": (["port_id", "year", "vessel_group"], "One port, year and group of ships. The group 'all' is the sum of the others.", {
        "port_id": "Port group of Global Fishing Watch", "port_name": "Name shown on the map", "country_iso3": "Country given by the source",
        "latitude": "Median latitude of the places where ships stopped", "longitude": "Median longitude of the places where ships stopped",
        "year": "Year of arrival, UTC", "months": "Months covered in the year", "vessel_group": "all, passenger (includes pleasure craft), cargo, fishing or other",
        "visits": "Visits detected from AIS", "visits_per_month": "Visits divided by the months covered", "median_hours": "Median length of a visit, hours"}),
    "fact_fishing_cell": (["flag_group", "year", "south", "west"], "One 0.05 degree cell, year and flag, when at least 3 ships fished there.", {
        "flag_group": "all, MAR (Morocco) or ESP (Spain)", "year": "Year in which fishing started, UTC", "months": "Months covered in the year",
        "south": "Southern edge of the cell, degrees", "west": "Western edge of the cell, degrees", "vessels": "Different ships seen fishing",
        "hours": "Hours of apparent fishing", "hours_per_month": "Hours divided by the months covered"}),
    "fact_strait_transit": (["year", "vessel_group"], "One year and group of ships in the Strait of Gibraltar.", {
        "latitude": "Reference point of the source", "longitude": "Reference point of the source", "year": "Year", "days": "Days covered in the year",
        "vessel_group": "all, container, dry_bulk, general_cargo, roro or tanker", "transits": "Passages of merchant ships estimated from AIS",
        "transits_per_day": "Passages divided by the days covered"})}


def sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def build(con: duckdb.DuckDBPyConnection) -> dict:
    src = {name: f"read_parquet('{path.as_posix()}')" for name, path in INPUTS.items()}
    con.execute("SET TimeZone = 'UTC'")
    con.execute("CREATE TABLE port_name (port_id VARCHAR, port_name VARCHAR)")
    con.executemany("INSERT INTO port_name VALUES (?, ?)", list(PORTS.items()))
    con.execute(f"""CREATE TABLE visit AS SELECT * EXCLUDE (type), CASE WHEN type = 'passenger' THEN 'passenger' WHEN type IN ('cargo', 'carrier') THEN 'cargo'
            WHEN type = 'fishing' THEN 'fishing' ELSE 'other' END AS vessel_group
        FROM (SELECT year(start_at) AS year, month(start_at) AS month, duration_hours, lower(payload_json ->> '$.vessel.type') AS type, payload_json ->> '$.port_visit.startAnchorage.id' AS port_id,
                     payload_json ->> '$.port_visit.startAnchorage.flag' AS country_iso3, (payload_json ->> '$.port_visit.startAnchorage.lat')::DOUBLE AS lat,
                     (payload_json ->> '$.port_visit.startAnchorage.lon')::DOUBLE AS lon
              FROM {src['port_visit']} WHERE start_at >= '{START}' AND start_at < '{END}' AND (payload_json ->> '$.vessel.type') IS DISTINCT FROM 'gear')""")
    con.execute(f"""CREATE TABLE port AS SELECT port_id, any_value(country_iso3) AS country_iso3, round(median(lat), 4) AS latitude, round(median(lon), 4) AS longitude
        FROM visit GROUP BY port_id HAVING count(*) >= {MIN_VISITS}""")
    unnamed = con.execute("SELECT port_id FROM port ANTI JOIN port_name USING (port_id)").fetchall()
    if unnamed:
        raise ValueError(f"Ports without a name: {unnamed}")
    con.execute("CREATE TABLE covered AS SELECT year, count(DISTINCT month) AS months FROM visit GROUP BY year")
    con.execute("""CREATE TABLE fact_port_visit AS
        SELECT port_id, port_name, country_iso3, latitude, longitude, year, months, vessel_group, visits, visits / months AS visits_per_month, median_hours
        FROM (SELECT port_id, year, CASE WHEN grouping(vessel_group) = 1 THEN 'all' ELSE vessel_group END AS vessel_group, count(*) AS visits, median(duration_hours) AS median_hours
              FROM visit GROUP BY GROUPING SETS ((port_id, year), (port_id, year, vessel_group))) JOIN port USING (port_id) JOIN port_name USING (port_id) JOIN covered USING (year)""")
    con.execute(f"""CREATE TABLE fishing AS SELECT year(start_at) AS year, floor(lat * {CELL}) / {CELL} AS south, floor(lon * {CELL}) / {CELL} AS west, vessel_id, vessel_flag, duration_hours
        FROM {src['fishing_event']} WHERE start_at >= '{START}' AND start_at < '{END}'""")
    con.execute("""CREATE TABLE fishing_cell AS SELECT flag_group, year, south, west, count(DISTINCT vessel_id) AS vessels, sum(duration_hours) AS hours
        FROM (SELECT *, 'all' AS flag_group FROM fishing UNION ALL SELECT *, vessel_flag FROM fishing WHERE vessel_flag IN ('MAR', 'ESP')) GROUP BY ALL""")
    con.execute(f"""CREATE TABLE fact_fishing_cell AS SELECT flag_group, year, months, south, west, vessels, hours, hours / months AS hours_per_month
        FROM fishing_cell JOIN covered USING (year) WHERE vessels >= {MIN_VESSELS}""")
    con.execute(f"""CREATE TABLE fact_strait_transit AS
        WITH daily AS (SELECT year(observation_date) AS year, observation_date, n_total AS "all", n_container AS container, n_dry_bulk AS dry_bulk,
                              n_general_cargo AS general_cargo, n_roro AS roro, n_tanker AS tanker
                       FROM {src['chokepoint_activity']} WHERE chokepoint_id = 'chokepoint8' AND observation_date >= '{START}' AND observation_date < '{END}')
        SELECT c.lat AS latitude, c.lon AS longitude, year, days, vessel_group, transits, transits / days AS transits_per_day
        FROM (SELECT year, vessel_group, count(DISTINCT observation_date) AS days, sum(n)::BIGINT AS transits
              FROM (UNPIVOT daily ON "all", container, dry_bulk, general_cargo, roro, tanker INTO NAME vessel_group VALUE n) GROUP BY ALL)
        CROSS JOIN (SELECT lat, lon FROM {src['chokepoint']} WHERE chokepoint_id = 'chokepoint8') c""")
    hidden = con.execute(f"SELECT flag_group, 100 * sum(hours) FILTER (vessels < {MIN_VESSELS}) / sum(hours) FROM fishing_cell GROUP BY 1 ORDER BY 1").fetchall()
    return {"hidden_fishing_hours_pct": {flag: round(share, 1) for flag, share in hidden}}


def contract(con, name: str, key: list, grain: str, columns: dict) -> None:
    types = {"VARCHAR": "string", "BIGINT": "int64", "DOUBLE": "double"}
    described = {c: types[t] for c, t, *_ in con.execute(f"DESCRIBE {name}").fetchall()}
    if set(described) != set(columns):
        raise ValueError(f"{name}: columns and contract differ: {set(described) ^ set(columns)}")
    publisher = "IMF PortWatch" if name == "fact_strait_transit" else "Global Fishing Watch"
    body = {"dataset": f"maritime_activity_{name}", "status": "draft", "layer": "gold", "file": f"{name}.parquet", "path": f"data/lakehouse/gold/maritime_activity/{name}.parquet",
            "grain": grain, "key": key,
            "provenance": {"coverage": "Strait of Gibraltar and western Alboran Sea, 34.5 to 36.5 N, 7 to 3 W, Spanish side included", "publisher": publisher,
                           "built_by": "data-acquisition/research/shared/maritime_activity/build_maritime_activity.py", "method_version": METHOD_VERSION,
                           "observation_period": "2023-01 to 2026-10", "run_manifest": "data/lakehouse/gold/maritime_activity/manifest.json"},
            "observation_kind": "Estimate from ship tracking (AIS), not an official statistic",
            "columns": {c: {"type": described[c], "description": d} for c, d in columns.items()} | {
                "method_version": {"type": "string", "description": "Method"}, "run_id": {"type": "string", "description": "Build time, UTC"}}}
    (CONTRACTS / f"maritime_activity_{name}.yaml").write_text(yaml.safe_dump(body, allow_unicode=True, sort_keys=False, width=200), encoding="utf-8")


def main() -> int:
    tmp = OUT.with_name(OUT.name + ".tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    tables = {}
    with duckdb.connect() as con:
        facts = build(con)
        for name, (key, grain, columns) in TABLES.items():
            keys = ", ".join(key)
            rows, unique = con.execute(f"SELECT count(*), count(DISTINCT ({keys})) FROM {name}").fetchone()
            if not rows or rows != unique:
                raise ValueError(f"{name}: empty or duplicate key")
            contract(con, name, key, grain, columns)
            con.execute(f"COPY (SELECT *, '{METHOD_VERSION}' AS method_version, '{RUN_ID}' AS run_id FROM {name} ORDER BY {keys}) TO '{(tmp / name).as_posix()}.parquet' (COMPRESSION zstd)")
            tables[name] = {"rows": rows, "key": key, "sha256": sha256(tmp / f"{name}.parquet")}
        print(con.sql("SELECT port_name, year, vessel_group, visits, round(visits_per_month) AS per_month FROM fact_port_visit WHERE year = 2025 AND vessel_group = 'all' ORDER BY visits DESC"))
        print(con.sql("SELECT flag_group, year, count(*) AS cells, round(sum(hours)) AS hours, round(max(hours_per_month)) AS top FROM fact_fishing_cell GROUP BY ALL ORDER BY ALL"))
        print(con.sql("SELECT year, days, transits, round(transits_per_day, 1) AS per_day FROM fact_strait_transit WHERE vessel_group = 'all' ORDER BY year"))
    manifest = {"method_version": METHOD_VERSION, "run_id": RUN_ID, "status": "experimental", "period": {"start": START, "end": "2026-10-31"}, "cell_size_deg": 1 / CELL,
                "min_vessels": MIN_VESSELS, "min_visits": MIN_VISITS, **facts,
                "sources": ["Global Fishing Watch v5.0", "IMF PortWatch"], "reuse": "Reuse conditions of both sources still to be confirmed before any public release.",
                "inputs": {k: {"path": f.relative_to(LAKE).as_posix(), "sha256": sha256(f)} for k, f in INPUTS.items()}, "tables": tables}
    (tmp / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.rmtree(OUT, ignore_errors=True)
    tmp.rename(OUT)
    print(json.dumps(facts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
