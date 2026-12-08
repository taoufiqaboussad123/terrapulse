from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging/ompic_history"
REPORTS = BASE / "reports"

df = pd.read_parquet(
    OUTPUT / "ompic_ytd_candidates.parquet"
)

assert not df.duplicated([
    "indicator", "period_end"
]).any()

df["end_date"] = pd.to_datetime(df["period_end"])
df["year"] = df["end_date"].dt.year
df["month"] = df["end_date"].dt.month

df = df.sort_values([
    "indicator", "year", "month"
])

records = []
issues = []

for (indicator, year), group in df.groupby([
    "indicator", "year"
]):

    previous = None

    for _, row in group.iterrows():

        month = row["month"]
        current = row["value"]

        if not row["end_date"].is_month_end:

            issues.append({
                "indicator": indicator,
                "period": row["period_end"],
                "reason": "Not a complete calendar month"
            })

            previous = None
            continue

        if month == 1:

            monthly = current
            previous_hash = None

        elif (
            previous is not None
            and previous["month"] == month-1
        ):

            monthly = current - previous["value"]
            previous_hash = previous["sha256"]

        else:

            issues.append({
                "indicator": indicator,
                "period": row["period_end"],
                "reason": "Previous month unavailable"
            })

            previous = row
            continue

        if monthly < 0:

            issues.append({
                "indicator": indicator,
                "period": row["period_end"],
                "reason": "Negative difference: possible revision"
            })

            previous = row
            continue

        records.append({
            "publisher": "OMPIC",
            "geo_type": "region",
            "geography": row["geography"],
            "indicator": indicator,
            "period": f"{year}-{month:02d}",
            "aggregation": "monthly",
            "value": monthly,
            "unit": "count",
            "current_source_sha256": row["sha256"],
            "previous_source_sha256": previous_hash,
            "current_ytd": current,
            "previous_ytd": (
                previous["value"] if month > 1 else 0
            ),
            "observation_type": "derived_candidate",
            "derivation_method": "consecutive_ytd_difference",
            "quality_status": "pending_revision_review"
        })

        previous = row

monthly = pd.DataFrame(records)

assert not monthly.empty

assert not monthly.duplicated([
    "indicator", "period"
]).any()

monthly.to_csv(
    OUTPUT / "ompic_monthly_derived_candidates.csv",
    index=False
)

monthly.to_parquet(
    OUTPUT / "ompic_monthly_derived_candidates.parquet",
    index=False
)

pd.DataFrame(issues).to_csv(
    REPORTS / "ompic_monthly_issues.csv",
    index=False
)

print("\n===== OMPIC MONTHLY DERIVATION =====")
print("YTD observations:", len(df))
print("Monthly observations:", len(monthly))
print("Months:", monthly["period"].nunique())
print("Issues:", len(issues))

print(monthly.pivot(
    index="period",
    columns="indicator",
    values="value"
).to_string())
