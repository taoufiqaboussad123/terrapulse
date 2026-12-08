from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
OUTPUT = BASE / "staging/ipai"
REPORTS = BASE / "reports"

path = OUTPUT / "ipai_recovered_candidates.parquet"

if not path.exists():
    print("No IPAI recovery output. Complement skipped.")
    raise SystemExit(0)

old = pd.read_parquet(
    PREVIOUS / "staging/consolidated/finance"
    / "finance_consolidated_candidates.parquet"
)

old = old[old["geo_type"].eq("city")]

new = pd.read_parquet(path)

keys = [
    "geo_type", "geo_code", "period",
    "indicator", "category", "unit"
]

assert not old.duplicated(keys).any()

assert not new[keys].isna().any().any()

conflict_counts = new.groupby(keys)[
    "value"
].nunique(dropna=False)

conflict_keys = conflict_counts[
    conflict_counts > 1
].reset_index()[keys]

new = new.merge(
    conflict_keys.assign(internal_conflict=True),
    on=keys, how="left"
)

internal = new[
    new["internal_conflict"].eq(True)
].copy()

unique = new[
    ~new["internal_conflict"].eq(True)
].drop_duplicates(keys)

comparison = unique.merge(
    old[keys+["value"]].rename(
        columns={"value": "previous_value"}
    ),
    on=keys,
    how="left",
    indicator=True,
    validate="one_to_one"
)

same = np.isclose(
    comparison["value"].astype(float),
    comparison["previous_value"].astype(float),
    equal_nan=True,
    atol=0,
    rtol=0
)

comparison["status"] = np.select(
    [
        comparison["_merge"].eq("left_only"),
        comparison["_merge"].eq("both") & same
    ],
    ["NEW", "ALREADY_AVAILABLE"],
    default="CONFLICT"
)

delta = comparison[
    comparison["status"].eq("NEW")
].drop(columns=[
    "_merge", "status",
    "previous_value", "internal_conflict"
])

conflicts = comparison[
    comparison["status"].eq("CONFLICT")
]

assert not delta.duplicated(keys).any()

new.to_parquet(
    OUTPUT / "ipai_recovery_provenance.parquet",
    index=False
)

delta.to_parquet(
    OUTPUT / "ipai_complement_candidates.parquet",
    index=False
)

comparison.to_csv(
    REPORTS / "ipai_complement_comparison.csv",
    index=False
)

conflicts.to_csv(
    REPORTS / "ipai_cross_initiative_conflicts.csv",
    index=False
)

internal.to_csv(
    REPORTS / "ipai_recovery_internal_conflicts.csv",
    index=False
)

print("\n===== IPAI COMPLEMENT =====")
print("New observations:", len(delta))
print("Numeric values:", delta["value"].notna().sum())
print("Missing values:", delta["value"].isna().sum())
print("Internal conflicting keys:", len(conflict_keys))
print("Cross-initiative conflicts:", len(conflicts))
print("Duplicate keys:", delta.duplicated(keys).sum())

print("\nCOMBINED QUARTERS:")
print(sorted(
    set(old["period"]) | set(delta["period"])
))
