from pathlib import Path
import pandas as pd
import unicodedata
import re

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/bam"

OUTPUT.mkdir(parents=True, exist_ok=True)

rejected = pd.read_csv(
    PREVIOUS / "reports/bam_normalization_rejected.csv",
    keep_default_na=False
)

old = pd.read_parquet(
    PREVIOUS / "staging/bam_history"
    / "bam_history_candidates.parquet"
)

def norm(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    )

def load_page(sha, page):

    path = (
        PREVIOUS / "staging/bam_history"
        / f"{sha[:16]}_p{page}.txt"
    )

    if not path.exists():
        return ""

    return path.read_text(encoding="utf-8-sig")

def confirmed_header(sha, page):

    for n in range(page, max(0,page-4), -1):

        text = norm(load_page(sha, n))

        header = " ".join(text.splitlines()[:15])

        if re.search(
            r"nombre de guichets\s+bancaires",
            header
        ) and "autres localites" in header:

            return n

        if any(word in header for word in [
            "montant des depots",
            "montant des credits",
            "rayon d'action",
            "en milliers de"
        ]):
            return None

    return None

# Inspect the existing metric names instead
# of inventing a new incompatible indicator.

print("\n===== EXISTING BAM SCHEMA =====")
print(old.columns.tolist())

for col in [
    "indicator", "unit", "geo_type",
    "geo_code", "geography"
]:

    if col in old.columns:

        print(col, old[col].drop_duplicates().tolist()[:50])

records = []
remaining = []

targets = rejected[
    rejected["rejection_reason"].eq(
        "Unit not confirmed"
    )
]

for _, row in targets.iterrows():

    try:

        name = norm(row["matched_names"]).strip()

        if name not in [
            "gueznaia", "bab taza", "bab berred"
        ]:
            raise ValueError("Locality not confirmed")

        match = re.fullmatch(
            r"\s*" + re.escape(name)
            + r"\s+(\d+)\s*",
            norm(row["raw_line"])
        )

        if not match:
            raise ValueError("Not a single count")

        page = int(row["source_page"])

        header_page = confirmed_header(
            row["sha256"], page
        )

        if header_page is None:
            raise ValueError("Count header not confirmed")

        dates = re.findall(
            r"(?<!\d)(0[1-9]|1[0-2])[- /](20\d{2})(?!\d)",
            row["source_title"]
        )

        if len(set(dates)) != 1:
            raise ValueError("Period not confirmed")

        month, year = dates[0]

        period = pd.Period(
            f"{year}-{month}", freq="M"
        )

        records.append({
            "publisher": "Bank Al-Maghrib",
            "geo_type": "locality",
            "geography": name,
            "indicator": "bank_branch_count",
            "period": str(period),
            "period_end": str(period.end_time.date()),
            "aggregation": "end_of_period",
            "value": int(match.group(1)),
            "unit": "count",
            "source_url": row["source_url"],
            "source_title": row["source_title"],
            "sha256": row["sha256"],
            "source_page": page,
            "source_line": row["source_line"],
            "header_source_page": header_page,
            "raw_line": row["raw_line"],
            "observation_type": "official_candidate",
            "quality_status": "pending_contract_alignment"
        })

    except Exception as exc:

        remaining.append({
            **row.to_dict(),
            "recovery_reason": str(exc)
        })

df = pd.DataFrame(records)

pd.DataFrame(remaining).to_csv(
    REPORTS / "bam_count_recovery_rejected.csv",
    index=False
)

print("\n===== BAM COUNT RECOVERY =====")
print("Input rows:", len(targets))
print("Recovered source rows:", len(df))
print("Remaining rejected:", len(remaining))

if not df.empty:

    keys = ["geography", "indicator", "period"]

    counts = df.groupby(keys)["value"].nunique()

    conflicts = counts[counts > 1].reset_index()[keys]

    df = df.merge(
        conflicts.assign(conflict=True),
        on=keys,
        how="left"
    )

    clean = df[
        ~df["conflict"].eq(True)
    ].drop_duplicates(keys).drop(columns="conflict")

    df.to_parquet(
        OUTPUT / "bam_count_recovery_provenance.parquet",
        index=False
    )

    clean.to_parquet(
        OUTPUT / "bam_count_recovered_candidates.parquet",
        index=False
    )

    print("Unique candidates:", len(clean))
    print("Conflicting keys:", len(conflicts))

    print("\nBY LOCALITY:")

    print(clean.groupby("geography").agg(
        observations=("value", "size"),
        first_period=("period", "min"),
        last_period=("period", "max")
    ).to_string())

if remaining:

    print("\nREMAINING REASONS:")

    print(
        pd.DataFrame(remaining)["recovery_reason"]
        .value_counts().to_string()
    )
