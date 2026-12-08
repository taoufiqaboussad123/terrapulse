from pathlib import Path
import pandas as pd
import numpy as np
import re

BASE = Path(__file__).resolve().parents[1]
DATA = BASE / "staging/agroclimate"
REPORTS = BASE / "reports"

RULES = {
    "era5": {
        "temperature_mean_c": (-30, 60),
        "temperature_min_c": (-50, 60),
        "temperature_max_c": (-30, 70),
        "soil_moisture_0_7cm": (0, 1),
        "soil_moisture_7_28cm": (0, 1),
        "soil_moisture_28_100cm": (0, 1),
        "precipitation_mm": (0, float("inf"))
    },
    "modis": {
        "ndvi_mean": (-0.2, 1),
        "evi_mean": (-0.2, 1),
        "valid_pixel_pct": (0, 100)
    }
}

EXPECTED_CODES = {
    "1511", "1227", "1573", "1571",
    "1331", "1151", "1405", "1051"
}

results = []
summaries = []

for path in sorted(DATA.glob("*_candidates.parquet")):

    match = re.fullmatch(
        r"(era5|modis)_(\d{4})_(\d{4})_candidates",
        path.stem
    )

    if not match:
        continue

    dataset, start, end = match.groups()

    df = pd.read_parquet(path)
    df["province_code"] = df["province_code"].astype(str)

    periods = pd.period_range(
        f"{start}-01", f"{end}-12", freq="M"
    ).astype(str)

    expected_keys = {
        (code, period)
        for code in EXPECTED_CODES
        for period in periods
    }

    actual_keys = set(zip(
        df["province_code"],
        df["period"].astype(str)
    ))

    duplicates = int(
        df.duplicated(["province_code", "period"]).sum()
    )

    print("\n" + "="*70)
    print("FILE:", path.name)
    print("ROWS:", len(df))
    print("EXPECTED:", len(expected_keys))
    print("DUPLICATES:", duplicates)
    print("MISSING KEYS:", len(expected_keys - actual_keys))
    print("UNEXPECTED KEYS:", len(actual_keys - expected_keys))

    for field, (lower, upper) in RULES[dataset].items():

        if field not in df.columns:
            raise ValueError(f"Missing column: {field}")

        series = pd.to_numeric(
            df[field], errors="coerce"
        )

        invalid = (
            series.notna()
            & (
                ~series.between(lower, upper)
                | ~np.isfinite(series)
            )
        )

        results.append({
            "dataset": path.stem,
            "variable": field,
            "minimum": series.min(),
            "maximum": series.max(),
            "mean": series.mean(),
            "missing": int(series.isna().sum()),
            "invalid": int(invalid.sum())
        })

    summary = {
        "dataset": path.stem,
        "rows": len(df),
        "expected_rows": len(expected_keys),
        "duplicate_keys": duplicates,
        "missing_keys": len(expected_keys - actual_keys),
        "unexpected_keys": len(actual_keys - expected_keys),
        "boundary_versions": df["boundary_sha256"].nunique()
    }

    if dataset == "era5":

        invalid_order = (
            (df["temperature_min_c"] >
             df["temperature_mean_c"])
            |
            (df["temperature_mean_c"] >
             df["temperature_max_c"])
        )

        summary["invalid_temperature_order"] = int(
            invalid_order.sum()
        )

        print(
            "INVALID TEMPERATURE ORDER:",
            invalid_order.sum()
        )

    if dataset == "modis":

        summary["low_quality_rows"] = int(
            (df["valid_pixel_pct"] < 50).sum()
        )

        print(
            "MODIS BELOW 50% VALIDITY:",
            summary["low_quality_rows"]
        )

        print("\nMODIS QUALITY BY PROVINCE:")

        print(df.groupby("province_name")[
            "valid_pixel_pct"
        ].agg(["min", "mean", "max"]).round(2))

    summaries.append(summary)

if not results:
    raise RuntimeError("No candidate datasets found")

audit = pd.DataFrame(results)
summary = pd.DataFrame(summaries)

audit.to_csv(
    REPORTS / "agroclimate_quality.csv",
    index=False
)

summary.to_csv(
    REPORTS / "agroclimate_coverage_audit.csv",
    index=False
)

print("\n===== AGROCLIMATE QUALITY =====")
print(audit.round(4).to_string(index=False))

print("\n===== COVERAGE AUDIT =====")
print(summary.to_string(index=False))

print("\nTOTAL MISSING VALUES:", audit["missing"].sum())
print("TOTAL INVALID VALUES:", audit["invalid"].sum())
