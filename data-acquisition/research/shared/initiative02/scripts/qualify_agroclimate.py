from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parents[1]
DATA = BASE / "staging/agroclimate"
REPORTS = BASE / "reports"

era5 = pd.read_parquet(
    DATA / "era5_2001_2025_candidates.parquet"
)

modis = pd.read_parquet(
    DATA / "modis_2001_2025_candidates.parquet"
)

keys = ["province_code", "period"]

for name, df in [("ERA5", era5), ("MODIS", modis)]:

    assert len(df) == 2400, name
    assert not df.duplicated(keys).any(), name
    assert df["province_code"].nunique() == 8
    assert df["period"].nunique() == 300
    assert df["boundary_sha256"].nunique() == 1

    print(name, "STRUCTURAL CHECK: PASS")

assert (
    era5["boundary_sha256"].iloc[0]
    == modis["boundary_sha256"].iloc[0]
)

assert set(map(tuple, era5[keys].values)) == set(
    map(tuple, modis[keys].values)
)

modis["pixel_quality_class"] = np.select(
    [
        modis["valid_pixel_pct"].isna(),
        modis["valid_pixel_pct"] < 50,
        modis["valid_pixel_pct"] < 80
    ],
    [
        "MISSING",
        "LOW",
        "MODERATE"
    ],
    default="HIGH"
)

modis["feature_eligible_candidate"] = (
    modis["valid_pixel_pct"].ge(50)
)

low = modis[
    modis["pixel_quality_class"] == "LOW"
].sort_values("valid_pixel_pct")

low.to_csv(
    REPORTS / "modis_low_quality_observations.csv",
    index=False
)

modis.to_parquet(
    DATA / "modis_2001_2025_quality_flagged.parquet",
    index=False
)

summary = pd.crosstab(
    modis["province_name"],
    modis["pixel_quality_class"]
)

summary.to_csv(
    REPORTS / "modis_quality_by_province.csv"
)

print("\n===== MODIS QUALITY CLASSES =====")
print(modis["pixel_quality_class"].value_counts())

print("\n===== QUALITY BY PROVINCE =====")
print(summary)

print("\n===== LOW QUALITY SAMPLE =====")
print(low[
    [
        "province_name", "period",
        "ndvi_mean", "evi_mean", "valid_pixel_pct"
    ]
].head(20).to_string(index=False))

print("\n===== FINAL AGROCLIMATE INVENTORY =====")
print("ERA5 rows:", len(era5))
print("MODIS rows:", len(modis))
print("Total rows:", len(era5) + len(modis))
print("Target numeric values:",
      len(era5)*7 + len(modis)*3)
print("Shared boundary hash:",
      era5["boundary_sha256"].iloc[0])
