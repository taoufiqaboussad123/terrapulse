from pathlib import Path
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]
INPUT = BASE / "staging/hcp_regional"
OUTPUT = BASE / "staging/consolidated/hcp"
OUTPUT.mkdir(parents=True, exist_ok=True)

df = pd.read_parquet(
    INPUT / "regional_observations_candidates.parquet"
)

keys = [
    "region_key",
    "indicator",
    "year",
    "publication_vintage",
    "unit"
]

assert not df[keys].isna().any().any()
assert not df["value"].isna().any()

conflicts = df.groupby(keys)["value"].nunique()

assert not (conflicts > 1).any()

def observation_id(row):

    payload = json.dumps(
        [str(row[k]) for k in keys],
        ensure_ascii=False
    )

    return hashlib.sha256(
        payload.encode("utf-8")
    ).hexdigest()

df["observation_id"] = df.apply(
    observation_id, axis=1
)

# Preserve every source reference.

provenance = df.copy()

provenance.to_parquet(
    OUTPUT / "hcp_observation_provenance.parquet",
    index=False
)

counts = df.groupby(
    "observation_id"
).size().rename("source_record_count")

unique = df.sort_values(
    ["sha256", "source_row", "source_column"]
).drop_duplicates("observation_id").copy()

unique = unique.merge(
    counts,
    on="observation_id",
    validate="one_to_one"
)

unique["quality_status"] = (
    "deduplicated_pending_semantic_review"
)

assert not unique.duplicated(keys).any()
assert len(unique) == 1584
assert unique["source_record_count"].sum() == len(df)

unique.to_parquet(
    OUTPUT / "hcp_regional_consolidated.parquet",
    index=False
)

unique.to_csv(
    OUTPUT / "hcp_regional_consolidated.csv",
    index=False, encoding="utf-8-sig"
)

print("\n===== HCP CONSOLIDATION =====")
print("Original rows:", len(df))
print("Consolidated rows:", len(unique))
print("Provenance links:", len(provenance))
print("Duplicate keys:", unique.duplicated(keys).sum())

print("\nTTA NOMINAL GDP:")

print(unique[
    unique["region_key"].eq("tanger")
    & unique["indicator"].eq("gdp_nominal")
][
    ["year", "publication_vintage",
     "value", "source_record_count"]
].sort_values(
    ["year", "publication_vintage"]
).to_string(index=False))
