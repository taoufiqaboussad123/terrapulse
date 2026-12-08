from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging"
REPORTS = BASE / "reports"

results = []
gaps = []

def audit(name, frame, keys, period_col, frequency):

    df = frame.copy()

    df["audit_period"] = pd.PeriodIndex(
        df[period_col].astype(str),
        freq=frequency
    )

    calendar = pd.period_range(
        df["audit_period"].min(),
        df["audit_period"].max(),
        freq=frequency
    )

    for key, group in df.groupby(keys, dropna=False):

        if not isinstance(key, tuple):
            key = (key,)

        metadata = dict(zip(keys, key))

        present = set(group["audit_period"])

        valid = set(
            group.loc[
                group["value"].notna(),
                "audit_period"
            ]
        )

        missing = set(calendar) - present
        source_missing = present - valid

        results.append({
            "dataset": name,
            **metadata,
            "first_period": str(calendar[0]),
            "last_period": str(calendar[-1]),
            "expected_periods": len(calendar),
            "present_periods": len(present),
            "valid_periods": len(valid),
            "absent_periods": len(missing),
            "source_missing_periods": len(source_missing),
            "coverage_pct": 100*len(valid)/len(calendar)
        })

        for period in sorted(missing):

            gaps.append({
                "dataset": name,
                **metadata,
                "period": str(period),
                "missing_type": "observation_absent"
            })

        for period in sorted(source_missing):

            gaps.append({
                "dataset": name,
                **metadata,
                "period": str(period),
                "missing_type": "source_value_missing"
            })

bam = pd.read_parquet(
    STAGING / "bam_history/bam_history_candidates.parquet"
)

audit(
    "bam_history",
    bam,
    ["geo_type", "geo_code", "indicator"],
    "period", "M"
)

ipai = pd.read_parquet(
    STAGING / "ipai_history/ipai_history_v2_candidates.parquet"
)

audit(
    "ipai_history",
    ipai,
    ["indicator", "category"],
    "period", "Q"
)

ompic = pd.read_parquet(
    STAGING / "ompic_history/ompic_monthly_derived_candidates.parquet"
)

audit(
    "ompic_monthly",
    ompic,
    ["indicator"],
    "period", "M"
)

coverage = pd.DataFrame(results)
missing = pd.DataFrame(gaps)

coverage.to_csv(
    REPORTS / "economic_temporal_coverage.csv",
    index=False
)

missing.to_csv(
    REPORTS / "economic_missing_periods.csv",
    index=False
)

print("\n===== ECONOMIC TEMPORAL COVERAGE =====")

print(coverage.groupby("dataset").agg(
    series=("indicator", "size"),
    expected=("expected_periods", "sum"),
    valid=("valid_periods", "sum"),
    absent=("absent_periods", "sum"),
    source_missing=("source_missing_periods", "sum"),
    average_coverage=("coverage_pct", "mean")
).round(2).to_string())

print("\n===== MISSING BAM BANKING MONTHS =====")

print(
    missing[
        (missing["dataset"] == "bam_history")
        & (missing["geo_type"] == "banking_area")
    ]["period"].drop_duplicates().sort_values().to_string(index=False)
)
