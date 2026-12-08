from pathlib import Path
from calendar import monthrange
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/bam_history"

source = pd.read_csv(
    REPORTS / "bam_historical_candidate_rows.csv",
    keep_default_na=False
)

def normalize(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

def numeric(text):
    return float(
        re.sub(r"\s+", "", text)
        .replace(",", ".")
        .replace("%", "")
    )

AREA_CODES = {
    "12": "AL HOCEIMA",
    "55": "LARACHE",
    "86": "TANGER",
    "96": "TETOUAN"
}

INT = r"(?:\d{1,3}(?: \d{3})+|\d+)"
PCT = r"\d+(?:[.,]\d+)?\s*%"

observations = []
rejected = []

for _, row in source.iterrows():

    try:

        family = row["family"]

        title = row["source_title"]

        date_match = re.search(
            r"\b(0[1-9]|1[0-2])[- /](20\d{2})\b",
            title
        )

        if not date_match:
            raise ValueError("Unknown period")

        month, year = map(int, date_match.groups())

        period = (
            f"{year}-{month:02d}-"
            f"{monthrange(year, month)[1]}"
        )

        text = re.sub(
            r"[\u00a0\u202f]", " ",
            row["raw_line"].strip()
        )

        page_path = OUTPUT / (
            f"{row['sha256'][:16]}"
            f"_p{row['source_page']}.txt"
        )

        page_text = normalize(
            page_path.read_text(encoding="utf-8")
        )

        if not re.search(
            r"milliers\s+de\s+dh",
            page_text
        ):
            raise ValueError("Unit not confirmed")

        if family == "bam_banking_areas":

            pattern = (
                rf"^(\d{{2}})\s+([A-Z ]+?)"
                rf"\s{{2,}}(\d+)"
                rf"\s{{2,}}({INT})"
                rf"\s{{2,}}({PCT})"
                rf"\s{{2,}}({INT})"
                rf"\s{{2,}}({PCT})$"
            )

            match = re.fullmatch(pattern, text)

            if not match:
                raise ValueError("Unsupported banking area row")

            code, name, *values = match.groups()

            name = name.strip()

            if AREA_CODES.get(code) != name:
                raise ValueError("Area not in approved shortlist")

            metrics = [
                ("bank_branches", "count"),
                ("bank_deposits", "thousand_DH"),
                ("national_deposit_share", "%"),
                ("bank_credits", "thousand_DH"),
                ("national_credit_share", "%")
            ]

            geo_type = "banking_area"

        elif family == "bam_localities":

            pattern = (
                rf"^(\d{{3}})\s+(.+?)"
                rf"\s{{2,}}(\d+)"
                rf"\s{{2,}}({INT})"
                rf"\s{{2,}}({INT})$"
            )

            match = re.fullmatch(pattern, text)

            if not match:
                raise ValueError("Unsupported locality row")

            code, name, *values = match.groups()

            metrics = [
                ("bank_branches", "count"),
                ("bank_deposits", "thousand_DH"),
                ("bank_credits", "thousand_DH")
            ]

            geo_type = "banking_locality"

        else:
            raise ValueError("Unknown source family")

        values = [numeric(v) for v in values]

        for (indicator, unit), value in zip(metrics, values):

            if value < 0:
                raise ValueError("Negative value")

            if unit == "%" and value > 100:
                raise ValueError("Invalid percentage")

        for (indicator, unit), value in zip(metrics, values):

            observations.append({
                "publisher": "Bank Al-Maghrib",
                "geo_type": geo_type,
                "geo_code": code,
                "geography": name.strip(),
                "indicator": indicator,
                "period": period,
                "value": value,
                "unit": unit,
                "source_url": row["source_url"],
                "source_title": title,
                "sha256": row["sha256"],
                "source_page": row["source_page"],
                "source_line": row["source_line"],
                "raw_line": text,
                "published_at": None,
                "observation_type": "official_candidate",
                "quality_status": "pending_review"
            })

    except Exception as exc:

        rejected.append({
            **row.to_dict(),
            "rejection_reason": str(exc)
        })

df = pd.DataFrame(observations)

if df.empty:
    raise RuntimeError("No observations normalized")

keys = [
    "geo_type", "geo_code",
    "indicator", "period", "unit"
]

conflicts = df.groupby(keys)["value"].nunique()
conflicts = conflicts[conflicts > 1].reset_index()

unique = df.drop_duplicates(keys + ["value"])

unique.to_csv(
    OUTPUT / "bam_history_candidates.csv",
    index=False, encoding="utf-8-sig"
)

unique.to_parquet(
    OUTPUT / "bam_history_candidates.parquet",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "bam_normalization_rejected.csv",
    index=False, encoding="utf-8-sig"
)

conflicts.to_csv(
    REPORTS / "bam_historical_conflicts.csv",
    index=False
)

print("\n===== BAM HISTORICAL NORMALIZATION =====")
print("Input rows:", len(source))
print("Accepted source rows:", len(source)-len(rejected))
print("Rejected source rows:", len(rejected))
print("Numeric observations:", len(unique))
print("Conflicts:", len(conflicts))
print("Start:", unique["period"].min())
print("End:", unique["period"].max())

print("\nBY GEOGRAPHY TYPE:")
print(unique.groupby("geo_type").agg(
    observations=("value", "size"),
    entities=("geo_code", "nunique"),
    periods=("period", "nunique")
))

if rejected:
    print("\nREJECTION REASONS:")
    print(pd.DataFrame(rejected)[
        "rejection_reason"
    ].value_counts())
