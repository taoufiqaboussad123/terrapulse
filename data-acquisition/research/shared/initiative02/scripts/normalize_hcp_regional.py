from pathlib import Path
import pandas as pd
import re
import unicodedata
import json

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging" / "hcp_regional"
REPORTS = BASE / "reports"

cells = pd.read_csv(
    STAGING / "raw_table_cells.csv",
    dtype={"raw_value": str},
    keep_default_na=False
)

tables = pd.read_csv(
    STAGING / "table_inventory.csv",
    keep_default_na=False
).set_index("table_id")

REGIONS = {
    "tanger": "Tanger-Tetouan-Al Hoceima",
    "oriental": "Oriental",
    "fes": "Fes-Meknes",
    "rabat": "Rabat-Sale-Kenitra",
    "beni mellal": "Beni Mellal-Khenifra",
    "casablanca": "Casablanca-Settat",
    "marrakech": "Marrakech-Safi",
    "draa": "Draa-Tafilalet",
    "souss": "Souss-Massa",
    "guelmim": "Guelmim-Oued Noun",
    "laayoune": "Laayoune-Sakia El Hamra",
    "dakhla": "Dakhla-Oued Ed Dahab"
}

def normalize(text):
    text = unicodedata.normalize(
        "NFKD", str(text).lower()
    )
    return "".join(
        c for c in text
        if not unicodedata.combining(c)
    )

def identify_region(text):
    text = normalize(text)
    for key, region in REGIONS.items():
        if key in text:
            return key, region
    return None, None

METRICS = {
    "GDP": [
        ("gdp_nominal", "MDH"),
        ("gdp_national_share", "%"),
        ("gdp_per_capita", "DH/person")
    ],
    "GROWTH": [
        ("gdp_real_growth", "%"),
        ("gdp_growth_contribution", "pp")
    ],
    "DCFM": [
        ("household_consumption", "MDH"),
        ("consumption_national_share", "%"),
        ("consumption_per_capita", "DH/person")
    ],
    "SECTOR_VALUE": [
        ("va_primary", "MDH"),
        ("va_secondary", "MDH"),
        ("va_tertiary", "MDH"),
        ("net_product_taxes", "MDH")
    ],
    "SECTOR_STRUCTURE": [
        ("gdp_primary_share", "%"),
        ("gdp_secondary_share", "%"),
        ("gdp_tertiary_share", "%"),
        ("gdp_net_taxes_share", "%")
    ],
    "SECTOR_CONTRIBUTION": [
        ("national_primary_va_share", "%"),
        ("national_secondary_va_share", "%"),
        ("national_tertiary_va_share", "%"),
        ("national_net_taxes_share", "%")
    ]
}

# Explicit mappings from inspected tables.
# Publication vintage, not actual release date.

SOURCES = [
    ("50a8f35e567b2d34", 2022, "document", {
        1: "GROWTH", 2: "GDP", 3: "DCFM",
        4: "SECTOR_VALUE",
        5: "SECTOR_CONTRIBUTION",
        6: "SECTOR_STRUCTURE"
    }),
    ("658499c584444e6f", 2022, "document", {
        1: "GROWTH", 2: "GDP", 3: "DCFM",
        4: "SECTOR_VALUE",
        5: "SECTOR_CONTRIBUTION",
        6: "SECTOR_STRUCTURE"
    }),
    ("db86307938a80bfb", 2021, "document", {
        1: "GROWTH", 2: "GDP",
        3: "SECTOR_VALUE", 6: "DCFM"
    }),
    ("b8cf087ccfe4b368", 2018, "document", {
        1: "GROWTH", 2: "GDP", 3: "DCFM",
        4: "SECTOR_VALUE",
        5: "SECTOR_CONTRIBUTION",
        6: "SECTOR_STRUCTURE"
    }),
    ("2a2f998f9ee30f6b", 2024, "page", {
        "10_1": "GROWTH",
        "10_2": "GDP",
        "11_1": "SECTOR_VALUE",
        "11_2": "SECTOR_CONTRIBUTION",
        "12_1": "SECTOR_STRUCTURE",
        "12_2": "DCFM"
    }),
    ("45d2f54e81aba66d", 2019, "page", {
        "7_1": "GROWTH",
        "8_1": "GDP",
        "9_1": "DCFM",
        "10_1": "SECTOR_VALUE",
        "11_1": "SECTOR_CONTRIBUTION",
        "12_1": "SECTOR_STRUCTURE"
    }),
    ("6578171960bc5aeb", 2018, "page", {
        "9_1": "GROWTH",
        "10_1": "GDP",
        "11_1": "DCFM",
        "12_1": "SECTOR_VALUE",
        "13_1": "SECTOR_CONTRIBUTION",
        "14_1": "SECTOR_STRUCTURE"
    }),
    ("26092bebd9211c26", 2017, "page", {
        "9_1": "GROWTH",
        "10_1": "GDP",
        "11_1": "DCFM",
        "12_1": "SECTOR_VALUE",
        "13_1": "SECTOR_CONTRIBUTION",
        "14_1": "SECTOR_STRUCTURE"
    }),
    ("7c0f9dccad09e210", 2016, "page", {
        "9_1": "GROWTH",
        "10_1": "GDP",
        "11_1": "DCFM",
        "12_1": "SECTOR_VALUE",
        "13_1": "SECTOR_CONTRIBUTION",
        "14_1": "SECTOR_STRUCTURE"
    }),
    ("0ae1afbb12f9d760", 2015, "page", {
        "7_1": "GDP",
        "8_1": "DCFM",
        "9_1": "SECTOR_VALUE",
        "10_1": "SECTOR_CONTRIBUTION",
        "11_1": "SECTOR_STRUCTURE"
    }),
    ("64dc8be42fcef05d", 2014, "page", {
        "4_1": "GDP",
        "5_1": "DCFM",
        "6_1": "SECTOR_VALUE",
        "7_1": "SECTOR_CONTRIBUTION",
        "8_1": "SECTOR_STRUCTURE"
    })
]

def parse_number(text):
    text = str(text).strip()
    text = text.replace("\u00a0", "")
    text = text.replace("\u202f", "")
    text = text.replace(" ", "")
    text = text.replace(",", ".")
    text = text.replace("\u2212", "-")

    if re.fullmatch(r"-?\d+(?:\.\d+)?", text):
        return float(text)

    return None

observations = []
rejected = []
accepted_tables = []

groups = {
    key: frame
    for key, frame in cells.groupby("table_id")
}

for prefix, vintage, kind, mapping in SOURCES:

    for suffix, family in mapping.items():

        table_id = f"{prefix}_{kind}_{suffix}"

        if table_id not in groups:
            rejected.append({
                "table_id": table_id,
                "reason": "table_missing"
            })
            continue

        group = groups[table_id]

        matrix = group.pivot(
            index="row_number",
            columns="column_number",
            values="raw_value"
        ).fillna("")

        metrics = METRICS[family]
        expected = len(metrics) * 2

        pending = []
        seen_regions = set()
        issues = []

        for row_number, row in matrix.iterrows():

            raw = [
                str(value).strip()
                for value in row.tolist()
            ]

            populated = [v for v in raw if v]

            if not populated:
                continue

            region_positions = [
                i for i, v in enumerate(raw)
                if identify_region(v)[0]
            ]

            if len(region_positions) != 1:
                continue

            pos = region_positions[0]
            key, region = identify_region(raw[pos])

            # Only accept separate numeric cells.
            # Combined PDF rows are kept for manual review.

            region_cell = normalize(raw[pos])

            if re.search(r"\d", region_cell):
                issues.append({
                    "row": int(row_number),
                    "region": region,
                    "reason": "combined_region_numeric_cell"
                })
                continue

            payload = raw[pos + 1:]

            # Empty trailing formatting columns.
            while len(payload) > expected and not payload[-1]:
                payload.pop()

            if len(payload) != expected:
                issues.append({
                    "row": int(row_number),
                    "region": region,
                    "reason": "unexpected_column_count",
                    "expected": expected,
                    "actual": len(payload)
                })
                continue

            values = [parse_number(v) for v in payload]

            if any(v is None for v in values):
                issues.append({
                    "row": int(row_number),
                    "region": region,
                    "reason": "unparsed_numeric_cell"
                })
                continue

            if key in seen_regions:
                issues.append({
                    "row": int(row_number),
                    "region": region,
                    "reason": "duplicate_region"
                })
                continue

            seen_regions.add(key)

            meta = tables.loc[table_id]

            for j, (metric, unit) in enumerate(metrics):

                for offset, year in enumerate(
                    [vintage - 1, vintage]
                ):

                    if year < 2014:
                        continue

                    index = j * 2 + offset

                    pending.append({
                        "publisher": "HCP",
                        "indicator": metric,
                        "geo_type": "region",
                        "region_key": key,
                        "region": region,
                        "year": year,
                        "publication_vintage": vintage,
                        "value": values[index],
                        "raw_value": payload[index],
                        "unit": unit,
                        "accounting_base": None,
                        "published_at": None,
                        "source_url": meta["source_url"],
                        "sha256": meta["sha256"],
                        "source_document": meta["document"],
                        "source_location": meta["location"],
                        "table_id": table_id,
                        "source_row": int(row_number),
                        "source_column": int(
                            matrix.columns[pos + 1 + index]
                        ),
                        "observation_type": "official_candidate",
                        "quality_status": "pending_validation"
                    })

        if len(seen_regions) != 12 or issues:
            rejected.append({
                "table_id": table_id,
                "family": family,
                "regions_parsed": len(seen_regions),
                "reason": "incomplete_or_ambiguous_table",
                "issues": issues
            })
            continue

        observations.extend(pending)

        accepted_tables.append({
            "table_id": table_id,
            "family": family,
            "vintage": vintage,
            "observations": len(pending)
        })

        print("OK:", table_id, family, len(pending))

df = pd.DataFrame(observations)

if df.empty:
    raise RuntimeError("No unambiguous observations extracted")

df = df.sort_values([
    "region", "indicator",
    "year", "publication_vintage"
])

df.to_csv(
    STAGING / "regional_observations_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

df[df["region_key"] == "tanger"].to_csv(
    STAGING / "tta_observations_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

df.to_parquet(
    STAGING / "regional_observations_candidates.parquet",
    index=False
)

# Preserve different source vintages.
# No automatic reconciliation or deduplication.

keys = [
    "region_key", "indicator", "unit",
    "year", "publication_vintage"
]

comparisons = df.groupby(keys).agg(
    source_count=("value", "size"),
    distinct_values=("value", "nunique"),
    minimum=("value", "min"),
    maximum=("value", "max")
).reset_index()

conflicts = comparisons[
    comparisons["distinct_values"] > 1
]

conflicts.to_csv(
    REPORTS / "hcp_same_vintage_conflicts.csv",
    index=False,
    encoding="utf-8-sig"
)

coverage = (
    df.groupby(["indicator", "year"])
    ["region_key"].nunique()
    .unstack(fill_value=0)
    .reindex(columns=range(2014, 2025), fill_value=0)
)

coverage.to_csv(
    REPORTS / "hcp_regional_coverage.csv",
    encoding="utf-8-sig"
)

pd.DataFrame(accepted_tables).to_csv(
    REPORTS / "hcp_normalized_tables.csv",
    index=False,
    encoding="utf-8-sig"
)

(REPORTS / "hcp_normalization_rejected.json").write_text(
    json.dumps(rejected, ensure_ascii=False, indent=2),
    encoding="utf-8"
)

print("\n===== NORMALIZATION SUMMARY =====")
print("Accepted tables:", len(accepted_tables))
print("Rejected tables:", len(rejected))
print("Candidate observations:", len(df))
print("Regions:", df["region_key"].nunique())
print("Indicators:", df["indicator"].nunique())
print("Years:", sorted(df["year"].unique()))
print("Same-vintage conflicts:", len(conflicts))

print("\n===== COVERAGE =====")
print(coverage.to_string())
