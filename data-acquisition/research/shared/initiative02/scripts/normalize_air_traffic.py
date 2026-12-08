from pathlib import Path
import pandas as pd
import hashlib
import json
import math

BASE = Path(__file__).resolve().parents[1]
INPUT = BASE / "staging" / "october_economics"
OUTPUT = BASE / "staging" / "air_traffic"
OUTPUT.mkdir(parents=True, exist_ok=True)

ROOT = next(
    p for p in BASE.parents
    if (p / "AGENTS.md").exists()
)

SOURCE = (
    ROOT / "data-acquisition/research/shared/economics"
    / "Dossier+communication+Octobre+2026.xlsx"
)

sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()

inventory = pd.read_csv(INPUT / "sheet_inventory.csv")

assert inventory["sha256"].eq(sha).all()

AIRPORTS = {
    "TANGER": ("TNG", "Tanger"),
    "TETOUAN": ("TTU", "Tetouan"),
    "ALHOCEIMA": ("AHU", "Al Hoceima")
}

observations = []
checks = []

def load(number):
    return pd.read_csv(
        INPUT / f"sheet_{number:03d}.csv",
        header=None,
        dtype=str,
        keep_default_na=False
    )

def value(raw):
    return float(raw) if str(raw).strip() else None

def add(
    airport, indicator, year, aggregation,
    raw, unit, sheet, row, column,
    category="all", multiplier=1
):

    numeric = value(raw)

    observations.append({
        "publisher_candidate": "ONDA",
        "geo_type": "airport",
        "airport_code": airport[0],
        "airport_name": airport[1],
        "indicator": indicator,
        "category": category,
        "period_start": (
            f"{year}-10-01"
            if aggregation == "monthly"
            else f"{year}-01-01"
        ),
        "period_end": f"{year}-10-31",
        "aggregation": aggregation,
        "comparison_year": (
            year - 1 if indicator.endswith("_yoy")
            else None
        ),
        "value": (
            numeric * multiplier
            if numeric is not None else None
        ),
        "raw_value": raw,
        "unit": unit,
        "source_document": SOURCE.name,
        "source_sheet": sheet,
        "source_row": row,
        "source_column": column,
        "sha256": sha,
        "published_at": None,
        "observation_type": "official_candidate",
        "quality_status": "pending_review"
    })

def check(name, airport, observed, expected, tol=1e-6):

    if observed is None or expected is None:
        status = "NOT_TESTED"
        gap = None
    else:
        gap = observed - expected
        status = "PASS" if abs(gap) <= tol else "REVIEW"

    checks.append({
        "check": name,
        "airport": airport[0],
        "observed": observed,
        "expected": expected,
        "gap": gap,
        "status": status
    })

def check_growth(name, airport, current, previous, growth):

    a, b, g = map(value, [current, previous, growth])

    expected = (
        (a / b - 1) * 100
        if a is not None and b not in (None, 0)
        else None
    )

    check(
        name, airport,
        g * 100 if g is not None else None,
        expected
    )

# SHEET 1: passengers, movements and freight.

sheet = load(1)

metrics = [
    ("air_passengers", "count", 1),
    ("aircraft_movements", "count", 7),
    ("air_freight", "tonnes", 13)
]

totals = {}

for i, row in sheet.iterrows():

    name = row.iloc[0].strip().upper()

    if name not in AIRPORTS:
        continue

    airport = AIRPORTS[name]

    for metric, unit, offset in metrics:

        for j, aggregation in [(0, "monthly"), (3, "ytd")]:

            current = row.iloc[offset+j]
            previous = row.iloc[offset+j+1]
            growth = row.iloc[offset+j+2]

            add(
                airport, metric, 2026, aggregation,
                current, unit, 1, i+1, offset+j+1
            )

            add(
                airport, metric, 2025, aggregation,
                previous, unit, 1, i+1, offset+j+2
            )

            add(
                airport, metric+"_yoy", 2026,
                aggregation, growth, "%",
                1, i+1, offset+j+3,
                multiplier=100
            )

            check_growth(
                metric+"_"+aggregation,
                airport, current, previous, growth
            )

            if metric == "air_passengers":

                totals[(airport[0], 2026, aggregation)] = (
                    value(current)
                )

                totals[(airport[0], 2025, aggregation)] = (
                    value(previous)
                )

# SHEET 2: domestic/international passengers.

sheet = load(2)
international = {}

for i, row in sheet.iterrows():

    name = row.iloc[0].strip().upper()

    if name not in AIRPORTS:
        continue

    airport = AIRPORTS[name]

    layouts = [
        (2025, "monthly", 1),
        (2026, "monthly", 4),
        (2025, "ytd", 9),
        (2026, "ytd", 12)
    ]

    for year, aggregation, offset in layouts:

        inter = value(row.iloc[offset])
        domestic = value(row.iloc[offset+1])
        total = value(row.iloc[offset+2])

        international[(airport[0], year, aggregation)] = inter

        for j, category in enumerate([
            "international", "domestic"
        ]):

            add(
                airport, "air_passengers",
                year, aggregation,
                row.iloc[offset+j], "count",
                2, i+1, offset+j+1, category
            )

        check(
            f"domestic_plus_international_{year}_{aggregation}",
            airport,
            inter + domestic
            if inter is not None and domestic is not None
            else None,
            total
        )

        check(
            f"cross_sheet_total_{year}_{aggregation}",
            airport, total,
            totals.get((airport[0], year, aggregation))
        )

    for aggregation, old, new, variation in [
        ("monthly", 1, 4, 7),
        ("ytd", 9, 12, 15)
    ]:

        for j, category in enumerate([
            "international", "domestic"
        ]):

            add(
                airport, "air_passengers_yoy",
                2026, aggregation,
                row.iloc[variation+j], "%",
                2, i+1, variation+j+1,
                category, multiplier=100
            )

            check_growth(
                f"{category}_{aggregation}",
                airport,
                row.iloc[new+j],
                row.iloc[old+j],
                row.iloc[variation+j]
            )

# SHEET 3: international geographic markets.
# Only the Tanger block is included in this release.

sheet = load(3)
active = False
airport = AIRPORTS["TANGER"]

market_values = {}

for i, row in sheet.iterrows():

    label = row.iloc[0].strip()
    block = row.iloc[1].strip()

    if block.startswith("Trafic "):
        active = block == "Trafic TNG"
        continue

    if not active or not label or label == "Passagers":
        continue

    if label.lower().startswith("total"):
        category = "international_total"
    else:
        category = label

    for aggregation, offset in [
        ("monthly", 1), ("ytd", 4)
    ]:

        for j, year in [(0, 2025), (1, 2026)]:

            raw = row.iloc[offset+j]

            add(
                airport, "international_market_passengers",
                year, aggregation, raw, "count",
                3, i+1, offset+j+1, category
            )

            market_values[
                (category, year, aggregation)
            ] = value(raw)

        add(
            airport, "international_market_passengers_yoy",
            2026, aggregation, row.iloc[offset+2],
            "%", 3, i+1, offset+3,
            category, multiplier=100
        )

        check_growth(
            f"market_{category}_{aggregation}",
            airport, row.iloc[offset+1],
            row.iloc[offset], row.iloc[offset+2]
        )

for year in [2025, 2026]:

    for aggregation in ["monthly", "ytd"]:

        parts = [
            v for (category, y, a), v in market_values.items()
            if y == year and a == aggregation
            and category != "international_total"
        ]

        total = market_values.get(
            ("international_total", year, aggregation)
        )

        check(
            f"market_sum_{year}_{aggregation}",
            airport,
            sum(parts) if parts and None not in parts else None,
            total
        )

        check(
            f"international_cross_sheet_{year}_{aggregation}",
            airport, total,
            international.get(("TNG", year, aggregation))
        )

# SHEET 4: top 5 international routes at Tanger.

sheet = load(4)
active = False

denominator = international[("TNG", 2026, "monthly")]

for i, row in sheet.iterrows():

    label = row.iloc[0].strip()

    if label.upper().startswith("TOP 5"):
        active = "TNG" in label.upper()
        continue

    if not active or not label:
        continue

    if label.upper().startswith("TOTAL"):
        active = False
        continue

    if not label.upper().startswith("TANGER-"):
        continue

    passengers = value(row.iloc[1])
    published_share = value(row.iloc[2])

    add(
        airport, "route_passengers", 2026,
        "monthly", row.iloc[1], "count",
        4, i+1, 2, label
    )

    expected_share = 100 * passengers / denominator

    if math.isclose(
        published_share, expected_share, abs_tol=1e-6
    ):
        multiplier = 1

    elif math.isclose(
        published_share*100, expected_share, abs_tol=1e-6
    ):
        multiplier = 100

    else:
        multiplier = None

    check(
        "route_share_"+label,
        airport,
        published_share * multiplier
        if multiplier is not None else published_share,
        expected_share
    )

    if multiplier is not None:

        add(
            airport, "route_passenger_share", 2026,
            "monthly", row.iloc[2], "%",
            4, i+1, 3, label,
            multiplier=multiplier
        )

df = pd.DataFrame(observations)
audit = pd.DataFrame(checks)

keys = [
    "airport_code", "indicator", "category",
    "period_start", "period_end", "aggregation"
]

assert not df.empty
assert not df.duplicated(keys).any()

df.to_csv(
    OUTPUT / "air_traffic_candidates.csv",
    index=False, encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "air_traffic_candidates.parquet",
    index=False
)

audit.to_csv(
    OUTPUT / "air_traffic_quality_checks.csv",
    index=False
)

print("\n===== AIR TRAFFIC NORMALIZATION =====")
print("Observations:", len(df))
print("Airports:", df["airport_code"].nunique())
print("Missing values:", df["value"].isna().sum())
print("Duplicate keys:", df.duplicated(keys).sum())

print("\nOBSERVATIONS BY AIRPORT:")
print(df.groupby("airport_name").size())

print("\nQUALITY CHECKS:")
print(audit["status"].value_counts())

print("\nREVIEW:")
print(
    audit[audit["status"] != "PASS"]
    .to_string(index=False)
)
