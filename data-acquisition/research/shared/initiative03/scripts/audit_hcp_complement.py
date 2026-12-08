from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
REPORTS = BASE / "reports"

old = pd.read_parquet(
    PREVIOUS / "staging/consolidated/hcp"
    / "hcp_regional_consolidated.parquet"
)

delta = pd.read_parquet(
    BASE / "staging/hcp"
    / "hcp_complement_candidates.parquet"
)

df = pd.concat(
    [old, delta],
    ignore_index=True
)

keys = [
    "region_key",
    "year",
    "publication_vintage"
]

assert not df.duplicated(
    keys + ["indicator"]
).any()

panel = df.pivot(
    index=keys,
    columns="indicator",
    values="value"
)

CHECKS = [
    {
        "name": "gdp_accounting_identity",
        "components": [
            "va_primary",
            "va_secondary",
            "va_tertiary",
            "net_product_taxes"
        ],
        "reference": "gdp_nominal",
        "tolerance": 3.0,
        "unit": "MDH"
    },
    {
        "name": "sector_share_identity",
        "components": [
            "gdp_primary_share",
            "gdp_secondary_share",
            "gdp_tertiary_share",
            "gdp_net_taxes_share"
        ],
        "reference": 100.0,
        "tolerance": 0.3,
        "unit": "pp"
    }
]

results = []

for check in CHECKS:

    required = check["components"].copy()

    if isinstance(check["reference"], str):
        required.append(check["reference"])

    if not set(required).issubset(panel.columns):
        continue

    complete = panel.dropna(
        subset=required
    )

    for key, row in complete.iterrows():

        expected = (
            row[check["reference"]]
            if isinstance(check["reference"], str)
            else check["reference"]
        )

        actual = sum(
            row[col]
            for col in check["components"]
        )

        gap = actual - expected

        results.append({
            **dict(zip(keys, key)),
            "check": check["name"],
            "expected": expected,
            "actual": actual,
            "gap": gap,
            "unit": check["unit"],
            "tolerance": check["tolerance"],
            "status": (
                "PASS"
                if abs(gap) <= check["tolerance"]
                else "REVIEW"
            )
        })

result = pd.DataFrame(results)

result.to_csv(
    REPORTS / "hcp_complement_accounting_checks.csv",
    index=False
)

print("\n===== HCP ACCOUNTING CHECKS =====")

if not result.empty:

    print(
        result.groupby(
            ["check", "status"]
        ).size().to_string()
    )

    print("\nFAILED CHECKS:")

    print(result[
        result["status"].eq("REVIEW")
    ].to_string(index=False))

print("\n===== COMBINED HCP INVENTORY =====")
print("Initiative02:", len(old))
print("Initiative03 complement:", len(delta))
print("Combined:", len(df))
print("Years:", sorted(df["year"].unique()))

print("\n===== TTA GDP HISTORY =====")

print(
    df[
        df["region_key"].eq("tanger")
        & df["indicator"].eq("gdp_nominal")
    ][
        ["year", "publication_vintage", "value"]
    ].sort_values(
        ["year", "publication_vintage"]
    ).to_string(index=False)
)
