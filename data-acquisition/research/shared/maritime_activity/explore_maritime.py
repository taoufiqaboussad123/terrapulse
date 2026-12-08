"""Write one page of charts covering every collected maritime table, to understand the data. Not part of the dashboard.

Only totals are written. Run from the repository root:
    python data-acquisition/research/shared/maritime_activity/explore_maritime.py
"""
from collections import defaultdict
import json
from pathlib import Path

import duckdb

from build_maritime_activity import END, GFW, LAKE, PORTS, PORTWATCH, START

HERE = Path(__file__).resolve().parent
OUT = HERE / "maritime_explorer.html"
SHIPS = {"container": "Container ships", "dry_bulk": "Dry bulk", "general_cargo": "General cargo", "roro": "Vehicle carriers and ro-ro", "tanker": "Tankers"}
GROUPS = {"passenger": "Passenger and pleasure", "cargo": "Cargo", "fishing": "Fishing", "other": "Other (service, fuel…)"}
SEA = {"PASSENGER": "Passenger and pleasure", "CARGO": "Cargo", "OTHER_NON_FISHING": "Other, not fishing", "FISHING": "Fishing", "BUNKER": "Fuel supply"}
FLAGS = {"ESP": "Spain", "CYP": "Cyprus", "MAR": "Morocco", "MLT": "Malta", "GBR": "United Kingdom", "LBR": "Liberia", "MHL": "Marshall Islands", "PAN": "Panama", "PRT": "Portugal",
         "SGP": "Singapore", "GIB": "Gibraltar", "NLD": "Netherlands", "FRA": "France", "DEU": "Germany", "ITA": "Italy", "HKG": "Hong Kong", "DNK": "Denmark", "BEL": "Belgium", "BHS": "Bahamas",
         "ATG": "Antigua and Barbuda", "POL": "Poland", "NOR": "Norway", "USA": "United States", "GRC": "Greece"}
GEAR = {"TRAWLERS": "trawlers", "FISHING": "gear unknown", "FIXED_GEAR": "fixed gear", "SET_GILLNETS": "set nets", "DRIFTING_LONGLINES": "longlines"}


def main() -> int:
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    for name, folder in (("fact_daily_port_activity", PORTWATCH), ("fact_daily_chokepoint_activity", PORTWATCH), ("dim_port", PORTWATCH), ("dim_chokepoint", PORTWATCH),
                         ("fact_gfw_port_visit", GFW), ("fact_gfw_vessel_presence", GFW), ("fact_gfw_fishing_event", GFW), ("fact_gfw_fishing_effort", GFW),
                         ("fact_gfw_fishing_grid", GFW), ("dim_gfw_anchorage", GFW), ("bridge_event_anchorage", GFW), ("daily_coverage", GFW)):
        con.execute(f"CREATE VIEW {name} AS SELECT * FROM read_parquet('{(folder / name).as_posix()}.parquet')")
    def q(sql: str) -> list:
        return con.execute(sql).fetchall()

    def rows(name: str) -> int:
        return q(f"SELECT count(*) FROM {name}")[0][0]

    def share(pairs: list, names: dict, top: int = 8) -> list:
        """Largest shares in %, the rest added up under Other."""
        total = sum(n for _, n in pairs)
        pairs = sorted(((k, n) for k, n in pairs), key=lambda p: -p[1])
        out = [[names.get(k, k or "Unknown"), 100 * n / total] for k, n in pairs[:top]]
        rest = 100 * sum(n for _, n in pairs[top:]) / total
        return out + ([["Other flags", rest]] if rest else [])

    r3 = lambda v: None if v is None else round(v, 3)
    month = "strftime({}, '%Y-%m')"
    pw = [m for m, in q(f"SELECT DISTINCT {month.format('observation_date')} FROM fact_daily_port_activity ORDER BY 1")]
    gfw = [m for m, in q(f"SELECT DISTINCT {month.format('observation_date')} FROM fact_gfw_vessel_presence ORDER BY 1")]
    data = {"pwMonths": pw, "gfwMonths": gfw}

    # Cargo ports and the Strait (PortWatch)
    data["portRank"] = [[p, v] for p, v in q("SELECT port_name, avg(portcalls) FROM fact_daily_port_activity WHERE year = 2025 GROUP BY 1 ORDER BY 2 DESC, 1")]
    data["zero"] = [[p, v] for p, v in q("SELECT port_name, 100 * avg((portcalls = 0)::INT) FROM fact_daily_port_activity GROUP BY 1 ORDER BY 2, 1")]
    calls, tonnes = defaultdict(lambda: {"All cargo ships": [], **{n: [] for n in SHIPS.values()}}), defaultdict(lambda: {"Unloaded (import)": [], "Loaded (export)": []})
    for port, _, total, *types, imported, exported in q(f"""SELECT port_name, {month.format('observation_date')} AS m, avg(portcalls), {', '.join(f'avg(portcalls_{s})' for s in SHIPS)},
            sum("import") / 1e6, sum(export) / 1e6 FROM fact_daily_port_activity GROUP BY 1, 2 HAVING port_name <> 'Al Hoceima' ORDER BY 1, 2"""):
        for name, value in zip(("All cargo ships", *SHIPS.values()), (total, *types)):
            calls[port][name].append(r3(value))
        tonnes[port]["Unloaded (import)"].append(r3(imported))
        tonnes[port]["Loaded (export)"].append(r3(exported))
    data |= {"calls": calls, "tonnes": tonnes}
    strait = {"All merchant ships": [], **{n: [] for n in SHIPS.values()}}
    for _, *values in q(f"SELECT {month.format('observation_date')} AS m, avg(n_total), {', '.join(f'avg(n_{s})' for s in SHIPS)} FROM fact_daily_chokepoint_activity WHERE chokepoint_id = 'chokepoint8' GROUP BY 1 ORDER BY 1"):
        for name, value in zip(strait, values):
            strait[name].append(r3(value))
    data["strait"] = strait
    official = (LAKE / "silver/tangermed/tangermed_port/tangermed_observations_candidates.parquet").as_posix()
    data["official"] = q(f"""SELECT o.year::INT, p.mt, o.value::DOUBLE / 1e6 FROM read_parquet('{official}') o
        JOIN (SELECT year, sum("import" + export) / 1e6 AS mt FROM fact_daily_port_activity WHERE port_id = 'port1265' GROUP BY 1) p ON p.year = o.year::INT
        WHERE o.indicator = 'total_cargo' AND o.geo_code = 'TANGER_MED' ORDER BY 1""")

    # Stops in port (Global Fishing Watch)
    con.execute("CREATE TABLE port_name (port_id VARCHAR, port_name VARCHAR)")
    con.executemany("INSERT INTO port_name VALUES (?, ?)", [(k, v.replace("Point d’escale ", "").replace("(sans nom dans la source)", "(no name)").replace("Mouillage ", "Anchorage ").replace("Algésiras", "Algeciras"))
                                                           for k, v in PORTS.items()])
    con.execute(f"""CREATE TABLE stop AS SELECT port_name, vessel_flag, duration_hours, start_at::DATE AS day, {month.format('start_at')} AS m,
            CASE WHEN type = 'passenger' THEN 'passenger' WHEN type IN ('cargo', 'carrier') THEN 'cargo' WHEN type = 'fishing' THEN 'fishing' ELSE 'other' END AS g
        FROM (SELECT *, lower(payload_json ->> '$.vessel.type') AS type, payload_json ->> '$.port_visit.startAnchorage.id' AS port_id FROM fact_gfw_port_visit
              WHERE start_at >= '{START}' AND start_at < '{END}') JOIN port_name USING (port_id) WHERE type IS DISTINCT FROM 'gear'""")
    count = {(p, g, m): n for p, g, m, n in q("SELECT port_name, g, m, count(*) FROM stop GROUP BY ALL")}
    days = dict(q("SELECT m, day(last_day((m || '-01')::DATE)) FROM (SELECT DISTINCT m FROM stop)"))
    ports = [p for p, in q("SELECT port_name FROM stop GROUP BY 1 ORDER BY count(*) DESC")]
    data["stops"] = {p: {n: [r3(count.get((p, g, m), 0) / days[m]) for m in gfw] for g, n in GROUPS.items()} for p in ports}
    flags = defaultdict(list)
    for p, flag, n in q("SELECT port_name, vessel_flag, count(*) FROM stop GROUP BY ALL"):
        flags[p].append((flag, n))
    data["stopFlags"] = {p: share(flags[p], FLAGS) for p in ports}
    data["hours"] = [[p, v] for p, v in q("SELECT port_name, median(duration_hours) FROM stop GROUP BY 1 ORDER BY 2 DESC")]
    data["season"] = []
    for p in ports:
        by_month = [sum(count.get((p, "passenger", f"{y}-{i:02d}"), 0) for y in (2023, 2024, 2025)) / sum(days[f"{y}-{i:02d}"] for y in (2023, 2024, 2025)) for i in range(1, 13)]
        mean = sum(by_month) / 12
        if mean * 365.25 >= 100:     # fewer stops a year would only show noise
            data["season"].append([p, [round(100 * v / mean) for v in by_month]])

    # Ships in the area
    sea = {(t, m): n for t, m, n in q(f"""SELECT vessel_type, {month.format('observation_date')} AS m, count(DISTINCT (observation_date, vessel_id)) / count(DISTINCT observation_date) FROM fact_gfw_vessel_presence GROUP BY ALL""")}
    data["sea"] = {n: [r3(sea.get((t, m))) for m in gfw] for t, n in SEA.items()}
    data["seaFlags"] = share(q("SELECT flag, sum(hours) FROM fact_gfw_vessel_presence GROUP BY 1"), FLAGS, 10)

    # Fishing: hours are divided by the days with data, so missing days do not look like less fishing
    covered = dict(q(f"SELECT {month.format('observation_date')}, count(DISTINCT observation_date) FROM fact_gfw_fishing_effort GROUP BY 1"))
    effort = {(a, m): (h, v) for a, m, h, v in q(f"SELECT flag, {month.format('observation_date')} AS m, sum(hours), count(DISTINCT vessel_id) FROM fact_gfw_fishing_effort GROUP BY ALL")}
    pair = {"Morocco": "MAR", "Spain": "ESP"}
    data["fish"] = {n: [r3(effort.get((a, m), (0, 0))[0] / covered[m]) for m in gfw] for n, a in pair.items()}
    data["boats"] = {n: [effort.get((a, m), (0, 0))[1] for m in gfw] for n, a in pair.items()}
    gear = q("SELECT CASE flag WHEN 'MAR' THEN 'Morocco' WHEN 'ESP' THEN 'Spain' ELSE 'Other flags' END, gear_type, sum(hours) FROM fact_gfw_fishing_effort GROUP BY ALL ORDER BY 3 DESC")
    total = sum(h for *_, h in gear)
    data["gear"] = [[f"{a}, {GEAR.get(g, g)}", 100 * h / total] for a, g, h in gear if 100 * h / total >= 0.1]
    missing = dict(q(f"SELECT {month.format('observation_date')}, count(*) FROM daily_coverage WHERE dataset = 'fishing_effort' AND status <> 'OBSERVED' GROUP BY 1"))
    data["miss"] = [[str(y), [missing.get(f"{y}-{i:02d}", 0) if f"{y}-{i:02d}" in gfw else None for i in range(1, 13)]] for y in range(2023, 2027)]

    pw_period, gfw_period = "Jan 2019 – 27 Nov 2026", "Jan 2023 – Oct 2026"
    data["files"] = [
        ["Daily port activity", "PortWatch · fact_daily_port_activity", "One port on one day", rows("fact_daily_port_activity"), pw_period, "Ship arrivals at Tanger Med and other cargo ports. Not for recent tonnes."],
        ["Daily strait activity", "PortWatch · fact_daily_chokepoint_activity", "One day in the Strait of Gibraltar", rows("fact_daily_chokepoint_activity"), pw_period, "Merchant traffic passing the region"],
        ["Port stops", "Global Fishing Watch · fact_gfw_port_visit", "One ship stopping in one port", rows("fact_gfw_port_visit"), gfw_period, "Comparing ports, summer peak, length of stops"],
        ["Ships in the area", "Global Fishing Watch · fact_gfw_vessel_presence", "One ship on one day", rows("fact_gfw_vessel_presence"), gfw_period, "How busy the sea is. No position, so no map."],
        ["Fishing events", "Global Fishing Watch · fact_gfw_fishing_event", "One fishing trip segment, with its position", rows("fact_gfw_fishing_event"), gfw_period, "The fishing squares on the map"],
        ["Fishing effort", "Global Fishing Watch · fact_gfw_fishing_effort", "One fishing ship on one day", rows("fact_gfw_fishing_effort"), gfw_period, "Hours by flag and gear"],
        ["Fishing grid", "Global Fishing Watch · fact_gfw_fishing_grid", "One 0.1° square on one day", rows("fact_gfw_fishing_grid"), gfw_period, "Same fishing hours as above, in coarse squares. Not charted again here."],
        ["Reference lists", "dim_port, dim_chokepoint, dim_gfw_anchorage", "One port, strait or anchorage", sum(map(rows, ("dim_port", "dim_chokepoint", "dim_gfw_anchorage"))), "–", "Names and positions"],
        ["Links between stops and anchorages", "Global Fishing Watch · bridge_event_anchorage", "One anchorage used in one stop", rows("bridge_event_anchorage"), gfw_period, "Technical"]]
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("</", "<\\/")
    OUT.write_text((HERE / "explore_template.html").read_text(encoding="utf-8").replace("/*DATA*/", text), encoding="utf-8", newline="\n")
    effort_hours, grid_hours, event_hours = (q(f"SELECT sum({c}) FROM {t}")[0][0] for t, c in (("fact_gfw_fishing_effort", "hours"), ("fact_gfw_fishing_grid", "hours"), ("fact_gfw_fishing_event", "duration_hours")))
    print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB; fishing hours: effort {effort_hours:,.0f}, grid {grid_hours:,.0f}, events {event_hours:,.0f}")
    for key in ("portRank", "hours", "season", "seaFlags", "gear", "official"):
        print(key, data[key])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
