from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging" / "hcp_regional"
REPORTS = BASE / "reports"

df = pd.read_csv(
    STAGING / "regional_observations_candidates.csv"
)

keys = [
    "region_key",
    "indicator",
    "year",
    "publication_vintage",
    "unit"
]

duplicates = df[
    df.duplicated(keys + ["value"], keep=False)
]

duplicates.to_csv(
    REPORTS / "hcp_exact_value_duplicates.csv",
    index=False
)

unique = df.drop_duplicates(keys + ["value"])

revisions = unique.groupby(
    ["region_key", "indicator", "year", "unit"]
).agg(
    vintages=("publication_vintage", "nunique"),
    distinct_values=("value", "nunique"),
    min_value=("value", "min"),
    max_value=("value", "max")
).reset_index()

revisions = revisions[
    (revisions["vintages"] > 1)
    & (revisions["distinct_values"] > 1)
].copy()

revisions["value_range"] = (
    revisions["max_value"] - revisions["min_value"]
)

revisions.to_csv(
    REPORTS / "hcp_historical_revisions.csv",
    index=False
)

issues = []

for key, group in unique.groupby([
    "region_key", "year", "publication_vintage"
]):

    if group["indicator"].duplicated().any():
        issues.append({
            "region": key[0],
            "year": key[1],
            "vintage": key[2],
            "check": "ambiguous_values",
            "status": "REVIEW"
        })
        continue

    values = group.set_index("indicator")["value"]

    def check(name, metrics, target, tolerance):

        if not all(m in values for m in metrics):
            return

        if target not in values:
            return

        expected = values[target]
        observed = sum(values[m] for m in metrics)
        gap = observed - expected

        issues.append({
            "region": key[0],
            "year": key[1],
            "vintage": key[2],
            "check": name,
            "observed": observed,
            "expected": expected,
            "gap": gap,
            "status": (
                "PASS" if abs(gap) <= tolerance
                else "REVIEW"
            )
        })

    check(
        "GDP_accounting_identity",
        [
            "va_primary",
            "va_secondary",
            "va_tertiary",
            "net_product_taxes"
        ],
        "gdp_nominal",
        3
    )

    shares = [
        "gdp_primary_share",
        "gdp_secondary_share",
        "gdp_tertiary_share",
        "gdp_net_taxes_share"
    ]

    if all(s in values for s in shares):

        total = sum(values[s] for s in shares)

        issues.append({
            "region": key[0],
            "year": key[1],
            "vintage": key[2],
            "check": "sector_shares_sum",
            "observed": total,
            "expected": 100,
            "gap": total - 100,
            "status": (
                "PASS" if abs(total - 100) <= 0.3
                else "REVIEW"
            )
        })

audit = pd.DataFrame(issues)

audit.to_csv(
    REPORTS / "hcp_accounting_checks.csv",
    index=False
)

print("\n===== HCP QUALITY AUDIT =====")
print("Original rows:", len(df))
print("Unique candidate values:", len(unique))
print("Repeated rows:", len(df) - len(unique))
print("Historical revision groups:", len(revisions))

if not audit.empty:
    print(audit.groupby(["check", "status"]).size())

print("\n===== REVIEW SAMPLE =====")

if not audit.empty:
    print(
        audit[audit["status"] == "REVIEW"]
        .head(15).to_string(index=False)
    )
