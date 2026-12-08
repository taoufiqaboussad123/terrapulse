from pathlib import Path
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
OUTPUT = BASE / "staging/hcp"
REPORTS = BASE / "reports"

old = pd.read_parquet(
    PREVIOUS / "staging/consolidated/hcp"
    / "hcp_regional_consolidated.parquet"
)

new = pd.read_parquet(
    OUTPUT / "hcp_recovered_observations.parquet"
)

keys = [
    "region_key",
    "indicator",
    "year",
    "publication_vintage",
    "unit"
]

assert not old.duplicated(keys).any()
assert not new[keys].isna().any().any()

def make_id(row):

    payload = json.dumps(
        [str(row[k]) for k in keys],
        ensure_ascii=False
    )

    return hashlib.sha256(
        payload.encode("utf-8")
    ).hexdigest()

new["observation_id"] = new.apply(
    make_id, axis=1
)

new.to_parquet(
    OUTPUT / "hcp_recovery_provenance.parquet",
    index=False
)

counts = new.groupby(
    "observation_id"
)["value"].nunique(dropna=False)

conflict_ids = set(
    counts[counts > 1].index
)

internal_conflicts = new[
    new["observation_id"].isin(conflict_ids)
].copy()

eligible = new[
    ~new["observation_id"].isin(conflict_ids)
].copy()

unique = eligible.drop_duplicates(keys).copy()

comparison = unique.merge(
    old[keys+["value"]].rename(
        columns={"value": "previous_value"}
    ),
    on=keys,
    how="left",
    indicator=True,
    validate="one_to_one"
)

comparison["status"] = "NEW"

existing = comparison["_merge"].eq("both")

comparison.loc[
    existing
    & comparison["value"].eq(
        comparison["previous_value"]
    ),
    "status"
] = "ALREADY_AVAILABLE"

comparison.loc[
    existing
    & ~comparison["value"].eq(
        comparison["previous_value"]
    ),
    "status"
] = "CONFLICT"

delta = comparison[
    comparison["status"].eq("NEW")
].drop(
    columns=["_merge", "previous_value", "status"]
).copy()

delta["quality_status"] = (
    "complement_pending_semantic_review"
)

conflicts = comparison[
    comparison["status"].eq("CONFLICT")
]

assert not delta.duplicated(keys).any()

delta.to_parquet(
    OUTPUT / "hcp_complement_candidates.parquet",
    index=False
)

delta.to_csv(
    OUTPUT / "hcp_complement_candidates.csv",
    index=False, encoding="utf-8-sig"
)

comparison.to_csv(
    REPORTS / "hcp_initiative02_comparison.csv",
    index=False
)

conflicts.to_csv(
    REPORTS / "hcp_cross_initiative_conflicts.csv",
    index=False
)

internal_conflicts.to_csv(
    REPORTS / "hcp_recovery_internal_conflicts.csv",
    index=False
)

print("\n===== HCP COMPLEMENT =====")
print("Previous observations:", len(old))
print("Recovered source rows:", len(new))
print("Internal conflicting keys:", len(conflict_ids))
print("New unique observations:", len(delta))
print("Already available:",
      comparison["status"].eq("ALREADY_AVAILABLE").sum())
print("Cross-initiative conflicts:", len(conflicts))
print("Duplicate delta keys:", delta.duplicated(keys).sum())

print("\nCOVERAGE BY YEAR:")

print(delta.groupby("year").agg(
    observations=("value", "size"),
    indicators=("indicator", "nunique"),
    regions=("region_key", "nunique")
).to_string())

print("\nCOMBINED AVAILABLE YEARS:")

print(sorted(
    set(old["year"]) | set(delta["year"])
))
