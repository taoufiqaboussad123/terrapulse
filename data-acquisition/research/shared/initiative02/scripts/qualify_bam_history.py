from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"

df = pd.read_parquet(
    BASE / "staging/bam_history/bam_history_candidates.parquet"
)

keys = [
    "geo_type", "geo_code",
    "indicator", "period", "unit"
]

assert not df.duplicated(keys).any()

coverage = df.groupby([
    "geo_type", "geo_code",
    "geography", "indicator"
]).agg(
    observations=("value", "size"),
    periods=("period", "nunique"),
    first_period=("period", "min"),
    last_period=("period", "max")
).reset_index()

coverage.to_csv(
    REPORTS / "bam_entity_coverage.csv",
    index=False
)

print("\n===== BAM COVERAGE =====")
print(coverage.to_string(index=False))

print("\n===== BAM SUMMARY =====")
print("Observations:", len(df))
print("Unique periods:", df["period"].nunique())
print("Missing values:", df["value"].isna().sum())
print("Duplicate keys:", df.duplicated(keys).sum())

print(df.groupby("geo_type").agg(
    entities=("geo_code", "nunique"),
    observations=("value", "size"),
    periods=("period", "nunique")
))

areas = df[
    df["geo_type"] == "banking_area"
]

panel = areas.pivot(
    index="period",
    columns=["geography", "indicator"],
    values="value"
)

panel.to_csv(
    REPORTS / "bam_banking_area_panel.csv"
)

print("\n===== BANKING AREA PANEL =====")
print("Periods:", len(panel))
print("Columns:", len(panel.columns))
print("Missing cells:", panel.isna().sum().sum())

print("\nLATEST PERIOD:")
print(panel.tail(1).T.to_string())

rejected = pd.read_csv(
    REPORTS / "bam_normalization_rejected.csv"
)

print("\n===== REJECTED ROW SAMPLES =====")

for reason, group in rejected.groupby("rejection_reason"):

    print("\nREASON:", reason)

    print(group[
        ["family", "source_title", "raw_line"]
    ].head(5).to_string(index=False))
