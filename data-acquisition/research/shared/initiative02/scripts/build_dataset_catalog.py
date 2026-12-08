from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging"
REPORTS = BASE / "reports"

DATASETS = [
    (
        "hcp_regional_accounts",
        "hcp_regional/regional_observations_candidates.parquet",
        "HCP", "region", "annual"
    ),
    (
        "bam_history",
        "bam_history/bam_history_candidates.parquet",
        "Bank Al-Maghrib", "banking_area/locality", "monthly"
    ),
    (
        "finance_initial",
        "finance/finance_observations_candidates.parquet",
        "BAM/ANCFCC", "banking_area/city", "mixed"
    ),
    (
        "ipai_history",
        "ipai_history/ipai_history_v2_candidates.parquet",
        "BAM/ANCFCC", "city", "quarterly"
    ),
    (
        "water_resources",
        "maadialna/water_observations_candidates.parquet",
        "Maa Dialna", "hydraulic_basin", "daily"
    ),
    (
        "public_investment",
        "investment/investment_projects_candidates.parquet",
        "MEF", "region/project", "budget_vintage"
    ),
    (
        "air_traffic",
        "air_traffic/air_traffic_candidates.parquet",
        "ONDA candidate", "airport", "monthly/ytd"
    ),
    (
        "port_traffic_finance",
        "tangermed/tangermed_observations_candidates.parquet",
        "Tanger Med", "port_complex/corporate_entity",
        "annual/quarterly"
    ),
    (
        "business_creation_ytd",
        "ompic_history/ompic_ytd_candidates.parquet",
        "OMPIC", "region", "ytd"
    ),
    (
        "business_creation_monthly",
        "ompic_history/ompic_monthly_derived_candidates.parquet",
        "OMPIC", "region", "monthly"
    ),
    (
        "era5_land",
        "agroclimate/era5_2001_2025_candidates.parquet",
        "ECMWF", "province_candidate", "monthly"
    ),
    (
        "modis_vegetation",
        "agroclimate/modis_2001_2025_quality_flagged.parquet",
        "NASA/MODIS", "province_candidate", "monthly"
    )
]

catalog = []

for dataset, filename, publisher, geography, frequency in DATASETS:

    path = STAGING / filename

    record = {
        "dataset_id": dataset,
        "publisher": publisher,
        "geographic_grain": geography,
        "frequency": frequency,
        "file": str(path.relative_to(BASE)),
        "layer": "research_staging",
        "publication_status": "not_published",
        "validation_status": "pending_final_review"
    }

    if not path.exists():

        record["status"] = "missing_file"
        catalog.append(record)
        continue

    df = pd.read_parquet(path)

    record.update({
        "status": "available",
        "rows": len(df),
        "columns": len(df.columns),
        "sha256": hashlib.sha256(
            path.read_bytes()
        ).hexdigest(),
        "size_bytes": path.stat().st_size,
        "schema": [
            {
                "name": column,
                "dtype": str(df[column].dtype),
                "missing": int(df[column].isna().sum()),
                "nullable_observed": bool(df[column].isna().any())
            }
            for column in df.columns
        ],
        "numeric_value_rows": (
            int(df["value"].notna().sum())
            if "value" in df else None
        )
    })

    if "indicator" in df:

        record["indicators"] = sorted(
            df["indicator"].dropna().unique().tolist()
        )

    catalog.append(record)

manifest = {
    "initiative": "TERRAPULSE_AI_INITIATIVE_02",
    "generated_at": datetime.now(timezone.utc).isoformat(),
    "status": "research_candidates",
    "datasets": catalog
}

(REPORTS / "initiative02_dataset_catalog.json").write_text(
    json.dumps(manifest, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

summary = pd.DataFrame([
    {k: v for k, v in record.items()
     if k not in ["schema", "indicators"]}
    for record in catalog
])

summary.to_csv(
    REPORTS / "initiative02_dataset_catalog.csv",
    index=False
)

print("\n===== INITIATIVE 02 DATASET CATALOG =====")

print(summary[
    [
        "dataset_id", "status",
        "rows", "columns",
        "geographic_grain", "frequency"
    ]
].to_string(index=False))

print("\nRegistered datasets:", len(catalog))
print("Available:", sum(
    r["status"] == "available" for r in catalog
))
print("Missing:", sum(
    r["status"] == "missing_file" for r in catalog
))
