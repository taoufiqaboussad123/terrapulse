from pathlib import Path
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/anp"

inventory = pd.read_csv(
    REPORTS / "anp_ocr_inventory.csv"
)

v1 = pd.read_parquet(
    OUTPUT / "anp_v1_provenance.parquet"
)

v1["extraction_method"] = "pdf_layout_text"

SOURCES = [
    {
        "sha_prefix": "00bde5d37c53",
        "month": 8,
        "page": 11
    },
    {
        "sha_prefix": "3e2c2f85028c",
        "month": 10,
        "page": 11
    },
    {
        "sha_prefix": "53fc785f09eb",
        "month": 10,
        "page": 11
    },
    {
        "sha_prefix": "01f528cf5dbb",
        "month": 11,
        "page": 11
    }
]

# Order: total, cruises, entries, exits.
# None means the metric is not reported.

VALUES = {
    8: {
        "TANGER_VILLE": {
            2024: [1009678, 36066, 491034, 482578],
            2025: [1188364, 89614, 553937, 544813]
        },
        "AL_HOCEIMA_PORT": {
            2024: [43814, None, 20907, 22907],
            2025: [44133, None, 21112, 23021]
        }
    },
    10: {
        "TANGER_VILLE": {
            2024: [1242021, 57324, 585874, 598823],
            2025: [1469215, 123124, 665375, 680716]
        },
        "AL_HOCEIMA_PORT": {
            2024: [46284, None, 21094, 25190],
            2025: [48144, None, 21472, 26672]
        }
    },
    11: {
        "TANGER_VILLE": {
            2024: [1332173, 76082, 620467, 635624],
            2025: [1581152, 154302, 705409, 721441]
        },
        "AL_HOCEIMA_PORT": {
            2024: [46284, None, 21094, 25190],
            2025: [48144, None, 21472, 26672]
        }
    }
}

METRICS = [
    "total_passengers_including_cruise",
    "cruise_passengers",
    "passenger_entries",
    "passenger_exits"
]

def norm(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

observations = []
checks = []
rejected = []

for config in SOURCES:

    selected = inventory[
        inventory["sha256"].str.startswith(
            config["sha_prefix"]
        )
        & inventory["source_page"].eq(
            config["page"]
        )
    ]

    assert len(selected) == 1

    source = selected.iloc[0]
    month = config["month"]

    text = norm(
        (BASE / source["text_file"])
        .read_text(encoding="utf-8")
    )

    assert "passagers et croisieres" in text
    assert "2024" in text and "2025" in text

    expected_month = {
        8: "aout",
        10: "octobre",
        11: "novembre"
    }[month]

    assert expected_month in text

    compact = re.sub(r"[ \t]", "", text)

    for geo, years in VALUES[month].items():

        for year, values in years.items():

            total, cruise, entries, exits = values

            calculated = entries + exits

            if cruise is not None:
                calculated += cruise

            gap = calculated - total

            found = all(
                re.search(
                    rf"(?<!\d){value}(?!\d)",
                    compact
                )
                for value in values
                if value is not None
            )

            passed = gap == 0 and found

            checks.append({
                "sha256": source["sha256"],
                "geo_code": geo,
                "year": year,
                "month": month,
                "accounting_gap": gap,
                "values_found_in_ocr": found,
                "status": "PASS" if passed else "REJECT"
            })

            if not passed:

                rejected.append(checks[-1])
                continue

            period = pd.Period(
                f"{year}-{month:02d}",
                freq="M"
            )

            for metric, value in zip(
                METRICS, values
            ):

                if value is None:
                    continue

                observations.append({
                    "publisher": "Agence Nationale des Ports",
                    "geo_type": "port",
                    "geo_code": geo,
                    "indicator": metric,
                    "period": str(period),
                    "period_start": f"{year}-01-01",
                    "period_end": str(period.end_time.date()),
                    "aggregation": "ytd",
                    "value": value,
                    "raw_value": str(value),
                    "unit": "count",
                    "publication_vintage": f"2025-{month:02d}",
                    "sha256": source["sha256"],
                    "source_url": source["source_url"],
                    "source_page": source["source_page"],
                    "source_line": None,
                    "published_at": None,
                    "extraction_method": "manual_ocr_transcription",
                    "observation_type": "official_candidate",
                    "quality_status": "pending_visual_review"
                })

v2 = pd.DataFrame(observations)

pd.DataFrame(checks).to_csv(
    REPORTS / "anp_v2_accounting_checks.csv",
    index=False
)

pd.DataFrame(
    rejected,
    columns=[
        "sha256", "geo_code", "year", "month",
        "accounting_gap", "values_found_in_ocr",
        "status"
    ]
).to_csv(
    REPORTS / "anp_v2_rejected.csv",
    index=False
)

assert not v2.empty

v2.to_parquet(
    OUTPUT / "anp_v2_provenance.parquet",
    index=False
)

df = pd.concat([v1, v2], ignore_index=True)

keys = [
    "geo_type",
    "geo_code",
    "indicator",
    "period_start",
    "period_end",
    "aggregation",
    "publication_vintage",
    "unit"
]

assert not df[keys].isna().any().any()

counts = df.groupby(keys)["value"].nunique(
    dropna=False
)

conflicts = counts[
    counts > 1
].reset_index()[keys]

df = df.merge(
    conflicts.assign(conflict=True),
    on=keys,
    how="left"
)

df["conflict"] = df["conflict"].eq(True)

df.to_parquet(
    OUTPUT / "anp_complement_provenance.parquet",
    index=False
)

df[df["conflict"]].to_csv(
    REPORTS / "anp_consolidated_conflicts.csv",
    index=False
)

eligible = df[~df["conflict"]]

clean = eligible.drop_duplicates(keys).drop(
    columns="conflict"
)

assert not clean.duplicated(keys).any()

clean.to_parquet(
    OUTPUT / "anp_complement_candidates.parquet",
    index=False
)

clean.to_csv(
    OUTPUT / "anp_complement_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

print("\n===== ANP CONSOLIDATED =====")
print("V1 observations:", len(v1))
print("V2 source observations:", len(v2))
print("Total source observations:", len(df))
print("Unique candidates:", len(clean))
print("Repeated observations:", len(eligible)-len(clean))
print("Conflicting keys:", len(conflicts))
print("Duplicate output keys:", clean.duplicated(keys).sum())

print("\nACCOUNTING CHECKS:")
print(pd.DataFrame(checks)["status"].value_counts())

print("\nCOVERAGE:")
print(clean.groupby(
    ["geo_code", "indicator"]
).agg(
    observations=("value", "size"),
    periods=("period", "nunique")
).to_string())

print("\nPASSENGER HISTORY:")
print(clean[
    clean["indicator"].eq(
        "total_passengers_including_cruise"
    )
][
    ["geo_code", "period", "aggregation", "value"]
].sort_values(
    ["geo_code", "period"]
).to_string(index=False))
