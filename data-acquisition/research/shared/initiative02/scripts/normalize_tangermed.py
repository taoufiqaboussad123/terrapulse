from pathlib import Path
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/tangermed"

OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = json.loads(
    (REPORTS / "tangermed_manifest.json")
    .read_text(encoding="utf-8")
)

sources = {}

for record in manifest:

    path = BASE / record["file"]

    assert hashlib.sha256(
        path.read_bytes()
    ).hexdigest() == record["sha256"]

    sources[
        (record["reference_year"], record["document_type"])
    ] = record

observations = []

def add(
    year, indicator, value, unit,
    source_key, published_at,
    page=None, precision="as_published",
    entity="Tanger Med Port Complex",
    geo_type="port_complex",
    aggregation="annual",
    source_label=None
):

    source = sources[source_key]

    observations.append({
        "publisher": "Tanger Med",
        "entity": entity,
        "geo_type": geo_type,
        "geo_code": (
            "TANGER_MED"
            if geo_type == "port_complex"
            else "TMPA"
        ),
        "indicator": indicator,
        "year": year,
        "period_start": (
            f"{year}-01-01"
            if aggregation == "annual"
            else f"{year}-10-01"
        ),
        "period_end": f"{year}-12-31",
        "aggregation": aggregation,
        "value": value,
        "unit": unit,
        "precision": precision,
        "source_label": source_label,
        "source_url": source["source_url"],
        "source_document_type": source["document_type"],
        "source_page": page,
        "sha256": source["sha256"],
        "published_at": published_at,
        "observation_type": "official_candidate",
        "extraction_method": "manual_transcription",
        "quality_status": "pending_review"
    })

PORT = {
    2022: [
        ("container_throughput", 7596845, "TEU"),
        ("total_cargo", 107822662, "tonnes"),
        ("tir_trucks", 459091, "count"),
        ("passengers", 2071504, "count"),
        ("new_vehicles", 478589, "count"),
        ("ship_calls", 14404, "count"),
        ("mega_ship_calls", 961, "count"),
        ("dry_bulk", 404007, "tonnes"),
        ("liquid_bulk", 9260711, "tonnes"),
        ("renault_export_vehicles", 295393, "count"),
        ("stellantis_export_vehicles", 124112, "count")
    ],
    2024: [
        ("container_throughput", 10241392, "TEU"),
        ("total_cargo", 142000000, "tonnes"),
        ("tir_trucks", 516842, "count"),
        ("passengers", 3047387, "count"),
        ("new_vehicles", 600872, "count"),
        ("ship_calls", 17479, "count"),
        ("mega_ship_calls", 1217, "count"),
        ("dry_bulk", 584945, "tonnes"),
        ("liquid_bulk", 7640524, "tonnes"),
        ("renault_export_vehicles", 368843, "count"),
        ("stellantis_export_vehicles", 170519, "count"),
        ("transshipment_vehicles", 34100, "count"),
        ("imported_vehicles", 27410, "count")
    ],
    2025: [
        ("container_throughput", 11106164, "TEU"),
        ("total_cargo", 161000000, "tonnes"),
        ("tir_trucks", 535203, "count"),
        ("passengers", 3220422, "count"),
        ("new_vehicles", 526862, "count"),
        ("ship_calls", 16686, "count"),
        ("mega_ship_calls", 1319, "count"),
        ("dry_bulk", 522493, "tonnes"),
        ("liquid_bulk", 8641481, "tonnes"),
        ("passenger_cars", 895341, "count"),
        ("renault_export_vehicles", 327569, "count"),
        ("stellantis_export_vehicles", 126874, "count"),
        ("transshipment_vehicles", 39751, "count")
    ]
}

PUBLICATION = {
    2022: "2023-01-02",
    2024: "2025-01-22",
    2025: "2026-02-02"
}

PAGE_ONE = {
    2024: {
        "container_throughput", "tir_trucks",
        "passengers", "new_vehicles",
        "renault_export_vehicles",
        "stellantis_export_vehicles",
        "transshipment_vehicles",
        "imported_vehicles"
    },
    2025: {
        "container_throughput", "tir_trucks",
        "passengers", "passenger_cars",
        "dry_bulk", "liquid_bulk"
    }
}

for year, rows in PORT.items():

    source_key = (
        year,
        "annual_activity"
        if year == 2022
        else "annual_activity_pdf"
    )

    for indicator, value, unit in rows:

        page = (
            None if year == 2022
            else 1 if indicator in PAGE_ONE[year]
            else 2
        )

        precision = (
            "rounded_to_million_tonnes"
            if indicator == "total_cargo"
            and year in [2024, 2025]
            else "as_published"
        )

        source_label = indicator

        if indicator == "ship_calls" and year == 2022:
            source_label = "navires ayant accoste"

        add(
            year, indicator, value, unit,
            source_key, PUBLICATION[year],
            page, precision,
            source_label=source_label
        )

# TMPA corporate financial indicators.
# Values in millions of dirhams.

FINANCIAL = [
    (2024, "revenue", 4019, "annual"),
    (2025, "revenue", 4433, "annual"),
    (2024, "revenue", 1016, "quarterly"),
    (2025, "revenue", 1074, "quarterly"),
    (2025, "realized_investment", 589, "annual"),
    (2025, "financial_debt", 9300, "annual")
]

for year, indicator, value, aggregation in FINANCIAL:

    add(
        year, indicator, value, "MDH",
        (2025, "financial_q4"),
        None, 1,
        precision=(
            "rounded_to_100_MDH"
            if indicator == "financial_debt"
            else "as_published"
        ),
        entity="Tanger Med Port Authority",
        geo_type="corporate_entity",
        aggregation=aggregation
    )

df = pd.DataFrame(observations)

keys = [
    "geo_code", "indicator",
    "period_start", "period_end", "aggregation"
]

assert not df.duplicated(keys).any()
assert df["value"].notna().all()
assert df["value"].ge(0).all()

df.to_csv(
    OUTPUT / "tangermed_observations_candidates.csv",
    index=False, encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "tangermed_observations_candidates.parquet",
    index=False
)

coverage = df.pivot_table(
    index=["geo_code", "indicator", "aggregation"],
    columns="year",
    values="value",
    aggfunc="count",
    fill_value=0
).reindex(columns=[2022, 2023, 2024, 2025], fill_value=0)

coverage.to_csv(
    REPORTS / "tangermed_coverage.csv"
)

print("\n===== TANGER MED NORMALIZATION =====")
print("Observations:", len(df))
print("Duplicate keys:", df.duplicated(keys).sum())
print("Missing values:", df["value"].isna().sum())

print("\nBY ENTITY:")
print(df.groupby("entity").size())

print("\nCOVERAGE:")
print(coverage.to_string())

print("\n2023: pending complementary acquisition")
