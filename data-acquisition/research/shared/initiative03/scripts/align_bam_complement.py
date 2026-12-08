from pathlib import Path
import pandas as pd
import unicodedata

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
OUTPUT = BASE / "staging/bam"
REPORTS = BASE / "reports"

old = pd.read_parquet(
    PREVIOUS / "staging/bam_history"
    / "bam_history_candidates.parquet"
)

new = pd.read_parquet(
    OUTPUT / "bam_count_recovered_candidates.parquet"
)

def norm(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    ).strip()

reference = old[
    old["geo_type"].eq("banking_locality")
][["geography", "geo_code"]].drop_duplicates()

reference["name_key"] = reference[
    "geography"
].map(norm)

counts = reference.groupby(
    "name_key"
)["geo_code"].nunique()

valid_names = counts[counts.eq(1)].index

reference = reference[
    reference["name_key"].isin(valid_names)
].drop_duplicates("name_key")

new["name_key"] = new["geography"].map(norm)

new = new.drop(columns="geography").merge(
    reference,
    on="name_key",
    how="left",
    validate="many_to_one"
)

unmapped = new[new["geo_code"].isna()].copy()

unmapped.to_csv(
    REPORTS / "bam_unmapped_localities.csv",
    index=False
)

new = new[new["geo_code"].notna()].copy()

new["geo_type"] = "banking_locality"
new["indicator"] = "bank_branches"
new["period"] = new["period_end"]
new["published_at"] = None

keys = [
    "geo_type", "geo_code", "indicator",
    "period", "unit"
]

counts = old.groupby(keys)["value"].nunique()

assert not counts.gt(1).any(), (
    "Conflicts in previous BAM dataset"
)

old_unique = old.drop_duplicates(keys)

comparison = new.merge(
    old_unique[keys+["value"]].rename(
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
    existing & comparison["value"].eq(
        comparison["previous_value"]
    ),
    "status"
] = "ALREADY_AVAILABLE"

comparison.loc[
    existing & ~comparison["value"].eq(
        comparison["previous_value"]
    ),
    "status"
] = "CONFLICT"

delta = comparison[
    comparison["status"].eq("NEW")
].copy()

delta["quality_status"] = (
    "pending_semantic_review"
)

delta = delta.drop(columns=[
    "_merge", "status",
    "previous_value", "name_key"
])

assert not delta.duplicated(keys).any()

delta.to_parquet(
    OUTPUT / "bam_complement_candidates.parquet",
    index=False
)

delta.to_csv(
    OUTPUT / "bam_complement_candidates.csv",
    index=False
)

comparison.to_csv(
    REPORTS / "bam_complement_comparison.csv",
    index=False
)

print("\n===== BAM FINAL COMPLEMENT =====")
print("Recovered observations:", len(new)+len(unmapped))
print("Unmapped localities:", len(unmapped))
print("Mapped observations:", len(new))
print("New observations:", len(delta))
print("Already available:",
      comparison["status"].eq("ALREADY_AVAILABLE").sum())
print("Conflicts:",
      comparison["status"].eq("CONFLICT").sum())
print("Duplicate keys:", delta.duplicated(keys).sum())

print("\nBAM GEOGRAPHIC MAPPING:")
print(reference.to_string(index=False))

print("\nUNMAPPED:")
print(unmapped["name_key"].value_counts())

print("\nCOMPLEMENT COVERAGE:")
print(delta.groupby(
    ["geo_code", "geography"]
)["period"].nunique())
