from pathlib import Path
import hashlib
import shutil
import json
import pandas as pd

BASE = Path(__file__).resolve().parents[1]

ROOT = next(
    p for p in BASE.parents
    if (p / "AGENTS.md").exists()
)

SHARED = (
    ROOT / "data-acquisition"
    / "research" / "shared" / "economics"
)

OUTPUT = BASE / "staging" / "finance"
OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = []
observations = []

def archive(pattern, folder, publisher):

    matches = list(SHARED.glob(pattern))

    if len(matches) != 1:
        raise ValueError(
            f"Expected one source: {pattern}, "
            f"found {len(matches)}"
        )

    source = matches[0]

    sha = hashlib.sha256(
        source.read_bytes()
    ).hexdigest()

    destination = (
        BASE / "raw" / folder
        / sha / source.name
    )

    destination.parent.mkdir(
        parents=True, exist_ok=True
    )

    shutil.copy2(source, destination)

    record = {
        "publisher": publisher,
        "source_document": source.name,
        "sha256": sha,
        "file": str(destination.relative_to(BASE)),
        "published_at": None,
        "acquisition_method": "repository_archive"
    }

    manifest.append(record)

    return record

bam = archive(
    "*rayon*06-2026.pdf",
    "bam",
    "Bank Al-Maghrib"
)

ipai = archive(
    "DERI-IPAI*2026*.pdf",
    "ipai",
    "Bank Al-Maghrib / ANCFCC"
)

def add(
    source, indicator, geo_type,
    geo_code, geography, period,
    value, unit, page, category="all"
):

    observations.append({
        "publisher": source["publisher"],
        "indicator": indicator,
        "geo_type": geo_type,
        "geo_code": geo_code,
        "geography": geography,
        "period": period,
        "category": category,
        "value": value,
        "unit": unit,
        "published_at": None,
        "source_document": source["source_document"],
        "sha256": source["sha256"],
        "source_page": page,
        "observation_type": "official_candidate",
        "extraction_method": "manual_table_transcription",
        "quality_status": "pending_review"
    })

# Code, banking area, branches,
# deposits (thousand DH), deposit share,
# credits (thousand DH), credit share.

BAM = [
    ("86", "Tanger", 248,
     70546639, 4.95, 25816745, 1.99),

    ("96", "Tetouan", 131,
     29892966, 2.10, 8030894, 0.62),

    ("55", "Larache", 64,
     13942489, 0.98, 4911248, 0.38),

    ("12", "Al Hoceima", 59,
     12359991, 0.87, 1512071, 0.12)
]

METRICS = [
    ("bank_branches", "count"),
    ("bank_deposits", "thousand_DH"),
    ("national_deposit_share", "%"),
    ("bank_credits", "thousand_DH"),
    ("national_credit_share", "%")
]

for code, area, *values in BAM:

    for (indicator, unit), value in zip(
        METRICS, values
    ):

        add(
            bam, indicator,
            "banking_area", code, area,
            "2026-06-30", value, unit, 1
        )

# Category, QoQ price variation,
# QoQ transaction variation.

IPAI = [
    ("apartment", 0.2, -19.7),
    ("house", 2.6, -9.3),
    ("villa", 3.5, -80.4),
    ("urban_land", -5.0, -32.5),
    ("commercial_premises", -1.3, -35.0),
    ("office", 5.6, 55.6),
    ("all", -0.7, -22.6)
]

for category, price, transactions in IPAI:

    add(
        ipai, "property_price_qoq",
        "city", None, "Tanger",
        "2026Q3", price, "%", 4, category
    )

    add(
        ipai, "property_transactions_qoq",
        "city", None, "Tanger",
        "2026Q3", transactions, "%", 4, category
    )

df = pd.DataFrame(observations)

keys = [
    "indicator", "geo_type",
    "geography", "period", "category"
]

assert len(df) == 34
assert not df.duplicated(keys).any()
assert df["value"].notna().all()

assert len(
    df[df["geo_type"] == "banking_area"]
) == 20

assert len(
    df[df["geo_type"] == "city"]
) == 14

df.to_csv(
    OUTPUT / "finance_observations_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "finance_observations_candidates.parquet",
    index=False
)

(OUTPUT / "source_manifest.json").write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2),
    encoding="utf-8"
)

print("\n===== FINANCE ACQUISITION =====")
print("Sources archived:", len(manifest))
print("Observations:", len(df))
print("Duplicate keys:", df.duplicated(keys).sum())

print(df.groupby(
    ["publisher", "geo_type"]
).size().to_string())

print("\nOutput:", OUTPUT)
