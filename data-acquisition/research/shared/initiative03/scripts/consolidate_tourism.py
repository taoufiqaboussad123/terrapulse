from pathlib import Path
import pandas as pd

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging/tourism"
REPORTS = BASE / "reports"

v1 = pd.read_parquet(
    OUTPUT / "tourism_v1_provenance.parquet"
)

v1["extraction_method"] = "pdf_layout_text"

v2_path = OUTPUT / "tourism_v2_provenance.parquet"

if not v2_path.exists():
    raise FileNotFoundError(v2_path)

v2 = pd.read_parquet(v2_path)

df = pd.concat(
    [v1, v2],
    ignore_index=True
)

keys = [
    "geo_type",
    "geo_code",
    "indicator",
    "period_start",
    "period_end",
    "aggregation",
    "publication_vintage",
    "unit"
]

assert not df[keys].isna().any().any()

counts = df.groupby(keys)["value"].nunique(
    dropna=False
)

conflicts = counts[
    counts > 1
].reset_index()[keys]

df = df.merge(
    conflicts.assign(conflict=True),
    on=keys,
    how="left"
)

df["conflict"] = df["conflict"].eq(True)

df.to_parquet(
    OUTPUT / "tourism_complement_provenance.parquet",
    index=False
)

df[df["conflict"]].to_csv(
    REPORTS / "tourism_consolidated_conflicts.csv",
    index=False
)

eligible = df[~df["conflict"]].copy()

# Prefer direct textual extraction only when
# the observations have identical values.

eligible["method_rank"] = eligible[
    "extraction_method"
].map({
    "pdf_layout_text": 0,
    "ocr_coordinate_table": 1
}).fillna(2)

clean = eligible.sort_values(
    "method_rank"
).drop_duplicates(keys).drop(
    columns=["method_rank", "conflict"]
)

assert not clean.duplicated(keys).any()

clean.to_parquet(
    OUTPUT / "tourism_complement_candidates.parquet",
    index=False
)

clean.to_csv(
    OUTPUT / "tourism_complement_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

coverage = clean.groupby([
    "geo_code", "indicator", "aggregation"
]).agg(
    observations=("value", "size"),
    periods=("period", "nunique"),
    first_period=("period", "min"),
    last_period=("period", "max")
).reset_index()

coverage.to_csv(
    REPORTS / "tourism_consolidated_coverage.csv",
    index=False
)

print("\n===== TOURISM CONSOLIDATED =====")

print("V1 observations:", len(v1))
print("V2 observations:", len(v2))
print("Total source observations:", len(df))
print("Unique candidates:", len(clean))
print("Conflicting keys:", len(conflicts))
print("Repeated eligible rows:",
      len(eligible)-len(clean))
print("Duplicate output keys:",
      clean.duplicated(keys).sum())

print("\nCOVERAGE:")
print(coverage.to_string(index=False))

tanger = clean[
    clean["geo_code"].eq("TANGER")
    & clean["indicator"].eq("hotel_nights")
    & clean["aggregation"].eq("monthly")
].sort_values(
    "publication_vintage"
).drop_duplicates(
    "period", keep="last"
).sort_values("period")

print("\nTANGER MONTHLY NIGHTS HISTORY:")
print(
    tanger[
        ["period", "value", "publication_vintage"]
    ].to_string(index=False)
)

calendar = pd.period_range(
    "2019-01", "2026-09", freq="M"
).astype(str)

missing = sorted(
    set(calendar)-set(tanger["period"])
)

print("\nMissing monthly periods:", len(missing))
print(missing)
