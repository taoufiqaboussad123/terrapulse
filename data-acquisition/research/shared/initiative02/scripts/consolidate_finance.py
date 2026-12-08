from pathlib import Path
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging"
OUTPUT = STAGING / "consolidated/finance"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)

initial = pd.read_parquet(
    STAGING / "finance/finance_observations_candidates.parquet"
)

bam = pd.read_parquet(
    STAGING / "bam_history/bam_history_candidates.parquet"
)

ipai = pd.read_parquet(
    STAGING / "ipai_history/ipai_history_v3_candidates.parquet"
)

bam["category"] = "all"
ipai["geo_code"] = "TANGER_CITY"

initial["category"] = initial[
    "category"
].fillna("all")

initial.loc[
    initial["geo_type"].eq("city"),
    "geo_code"
] = "TANGER_CITY"

frames = []

for name, frame in [
    ("finance_initial", initial),
    ("bam_history", bam),
    ("ipai_v3", ipai)
]:

    copy = frame.copy()

    copy["source_dataset"] = name
    copy["source_record_index"] = range(len(copy))

    frames.append(copy)

df = pd.concat(
    frames,
    ignore_index=True,
    sort=False
)

df["geo_code"] = df["geo_code"].astype(str)
df["period"] = df["period"].astype(str)

# Keep native BAM identifiers, including leading zeros.

mask = df["geo_type"].eq("banking_area")

df.loc[mask, "geo_code"] = (
    df.loc[mask, "geo_code"].str.zfill(2)
)

mask = df["geo_type"].eq("banking_locality")

df.loc[mask, "geo_code"] = (
    df.loc[mask, "geo_code"].str.zfill(3)
)

keys = [
    "geo_type",
    "geo_code",
    "indicator",
    "category",
    "period",
    "unit"
]

assert not df[keys].isna().any().any()

def make_id(row):

    payload = json.dumps(
        [str(row[k]) for k in keys],
        ensure_ascii=False
    )

    return hashlib.sha256(
        payload.encode("utf-8")
    ).hexdigest()

df["observation_id"] = df.apply(
    make_id, axis=1
)

# Missing versus numeric is also a disagreement
# requiring review, not silent replacement.

stats = df.groupby("observation_id")[
    "value"
].nunique(dropna=False)

conflict_ids = set(stats[stats > 1].index)

conflicts = df[
    df["observation_id"].isin(conflict_ids)
].copy()

eligible = df[
    ~df["observation_id"].isin(conflict_ids)
].copy()

eligible["source_priority"] = eligible[
    "source_dataset"
].map({
    "finance_initial": 1,
    "bam_history": 2,
    "ipai_v3": 2
})

counts = eligible.groupby(
    "observation_id"
).size().rename("source_record_count")

consolidated = eligible.sort_values(
    "source_priority",
    ascending=False,
    kind="stable"
).drop_duplicates(
    "observation_id"
).copy()

consolidated = consolidated.merge(
    counts,
    on="observation_id",
    validate="one_to_one"
)

consolidated["quality_status"] = (
    "pending_semantic_review"
)

consolidated.loc[
    consolidated["value"].isna(),
    "quality_status"
] = "source_missing"

assert not consolidated.duplicated(keys).any()

df.to_parquet(
    OUTPUT / "finance_observation_provenance.parquet",
    index=False
)

consolidated.to_parquet(
    OUTPUT / "finance_consolidated_candidates.parquet",
    index=False
)

consolidated.to_csv(
    OUTPUT / "finance_consolidated_candidates.csv",
    index=False, encoding="utf-8-sig"
)

conflicts.to_csv(
    REPORTS / "finance_consolidation_conflicts.csv",
    index=False, encoding="utf-8-sig"
)

print("\n===== FINANCE CONSOLIDATION =====")
print("Input rows:", len(df))
print("Consolidated rows:", len(consolidated))
print("Repeated rows:", len(eligible)-len(consolidated))
print("Conflicting keys:", len(conflict_ids))
print("Quarantined rows:", len(conflicts))
print("Missing values:", consolidated["value"].isna().sum())
print("Duplicate keys:", consolidated.duplicated(keys).sum())

print("\nBY GEOGRAPHIC GRAIN:")

print(consolidated.groupby("geo_type").agg(
    observations=("indicator", "size"),
    valid_values=("value", "count"),
    entities=("geo_code", "nunique"),
    periods=("period", "nunique")
).to_string())

if not conflicts.empty:

    print("\nCONFLICT SAMPLE:")

    print(conflicts[
        keys+["value", "source_dataset"]
    ].head(30).to_string(index=False))
