from pathlib import Path
import pandas as pd
import json

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging"
REPORTS = BASE / "reports"

CONTRACTS = {
    "hcp_regional": (
        "hcp_regional/regional_observations_candidates.parquet",
        ["region_key", "indicator", "year",
         "publication_vintage", "unit"]
    ),
    "bam_history": (
        "bam_history/bam_history_candidates.parquet",
        ["geo_type", "geo_code", "indicator",
         "period", "unit"]
    ),
    "finance_initial": (
        "finance/finance_observations_candidates.parquet",
        ["geo_type", "geography", "indicator",
         "period", "category"]
    ),
    "ipai_v2": (
        "ipai_history/ipai_history_v2_candidates.parquet",
        ["period", "indicator", "category"]
    ),
    "water_resources": (
        "maadialna/water_observations_candidates.parquet",
        ["geography", "period", "indicator"]
    ),
    "public_investment": (
        "investment/investment_projects_candidates.parquet",
        ["project_id", "budget_vintage"]
    ),
    "air_traffic": (
        "air_traffic/air_traffic_candidates.parquet",
        ["airport_code", "indicator", "category",
         "period_start", "period_end", "aggregation"]
    ),
    "port_traffic_finance": (
        "tangermed/tangermed_observations_candidates.parquet",
        ["geo_code", "indicator", "period_start",
         "period_end", "aggregation"]
    ),
    "ompic_ytd": (
        "ompic_history/ompic_ytd_candidates.parquet",
        ["indicator", "period_start", "period_end"]
    ),
    "ompic_monthly": (
        "ompic_history/ompic_monthly_derived_candidates.parquet",
        ["indicator", "period"]
    ),
    "era5_land": (
        "agroclimate/era5_2001_2025_candidates.parquet",
        ["province_code", "period", "boundary_sha256"]
    ),
    "modis_vegetation": (
        "agroclimate/modis_2001_2025_quality_flagged.parquet",
        ["province_code", "period", "boundary_sha256"]
    )
}

records = []
drafts = []

for dataset, (filename, keys) in CONTRACTS.items():

    df = pd.read_parquet(STAGING / filename)

    missing_columns = [
        k for k in keys if k not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"{dataset}: missing {missing_columns}"
        )

    null_keys = int(
        df[keys].isna().any(axis=1).sum()
    )

    duplicate_keys = int(
        df.duplicated(keys).sum()
    )

    records.append({
        "dataset": dataset,
        "rows": len(df),
        "null_keys": null_keys,
        "duplicate_keys": duplicate_keys,
        "status": (
            "PASS"
            if null_keys == 0 and duplicate_keys == 0
            else "REVIEW"
        )
    })

    drafts.append({
        "dataset_id": dataset,
        "file": filename,
        "candidate_business_key": keys,
        "layer": "research_staging",
        "status": "draft_not_approved",
        "publication_allowed": False,
        "missing_values_policy": "preserve",
        "provenance_required": True,
        "fields": [
            {
                "name": col,
                "observed_dtype": str(df[col].dtype),
                "observed_null_count": int(
                    df[col].isna().sum()
                )
            }
            for col in df.columns
        ]
    })

summary = pd.DataFrame(records)

summary.to_csv(
    REPORTS / "initiative02_business_keys_audit.csv",
    index=False
)

(REPORTS / "initiative02_contracts_draft.json").write_text(
    json.dumps(drafts, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

print("\n===== BUSINESS KEY AUDIT =====")
print(summary.to_string(index=False))

print("\n===== CONTRACT DRAFTS =====")
print("Datasets:", len(drafts))
print("Structural PASS:", summary["status"].eq("PASS").sum())
print("Review required:", summary["status"].eq("REVIEW").sum())
