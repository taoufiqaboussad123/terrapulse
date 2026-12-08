from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging/ipai_history"
REPORTS = BASE / "reports"

v2 = pd.read_parquet(
    OUTPUT / "ipai_history_v2_candidates.parquet"
)

v3 = pd.read_parquet(
    OUTPUT / "ipai_history_v3_candidates.parquet"
)

keys = [
    "period", "indicator", "category"
]

comparison = v2.merge(
    v3,
    on=keys,
    suffixes=("_v2", "_v3"),
    how="outer",
    indicator=True
)

both = comparison["_merge"].eq("both")

equal = np.isclose(
    comparison["value_v2"].astype(float),
    comparison["value_v3"].astype(float),
    equal_nan=True
)

comparison["status"] = np.select(
    [
        both & equal,
        both & ~equal,
        comparison["_merge"].eq("left_only"),
        comparison["_merge"].eq("right_only")
    ],
    [
        "AGREEMENT",
        "CONFLICT",
        "V2_ONLY",
        "V3_ONLY"
    ],
    default="UNKNOWN"
)

comparison.to_csv(
    REPORTS / "ipai_parser_reconciliation.csv",
    index=False
)

print("\n===== IPAI PARSER RECONCILIATION =====")
print(comparison["status"].value_counts())

print("\nCONFLICTS:")

print(comparison[
    comparison["status"] == "CONFLICT"
][keys+[
    "value_v2", "value_v3"
]].to_string(index=False))

print("\nNEW V3 QUARTERS:")

print(sorted(
    set(v3["period"]) - set(v2["period"])
))

print("\nNo automatic replacement performed.")
