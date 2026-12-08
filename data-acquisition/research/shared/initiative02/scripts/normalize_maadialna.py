from pathlib import Path
from datetime import date
import pandas as pd
import re
import json
import unicodedata

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging" / "maadialna"
REPORTS = BASE / "reports"

inventory = pd.read_csv(
    REPORTS / "maadialna_ocr_inventory.csv"
)

MONTHS = {
    "janvier": 1, "fevrier": 2,
    "mars": 3, "avril": 4,
    "mai": 5, "juin": 6,
    "juillet": 7, "aout": 8,
    "septembre": 9, "octobre": 10,
    "novembre": 11, "decembre": 12
}

def normalize(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

def number(raw):
    return float(
        raw.replace(" ", "")
        .replace("\u00a0", "")
        .replace(",", ".")
    )

NUM = r"\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?"

observations = []
errors = []

for _, source in inventory.iterrows():

    day = str(source["date_candidate"])

    try:
        text = (
            BASE / source["text_file"]
        ).read_text(encoding="utf-8")

        clean = normalize(text)

        header = re.search(
            r"barrages\s+(\d{1,2})\s+"
            r"([a-z]+)\s+(\d{4})",
            clean
        )

        if not header:
            raise ValueError("Date not detected")

        detected_date = date(
            int(header.group(3)),
            MONTHS[header.group(2)],
            int(header.group(1))
        ).isoformat()

        if detected_date != day:
            raise ValueError("Date mismatch")

        match = re.search(
            rf"({NUM})\s+millions\s+de\s+"
            rf"[^\n]*?\bsur\s+({NUM})",
            clean
        )

        if not match:
            raise ValueError("Stock/capacity not detected")

        stock = number(match.group(1))
        capacity = number(match.group(2))

        if not 0 <= stock <= capacity:
            raise ValueError("Invalid stock")

        if capacity <= 0:
            raise ValueError("Invalid capacity")

        fill = 100 * stock / capacity

        def add(indicator, value, unit, kind, raw):

            observations.append({
                "publisher": "Ministry of Water / Maa Dialna",
                "indicator": indicator,
                "geo_type": "hydraulic_basin",
                "geography": "Loukkos",
                "period": day,
                "value": value,
                "raw_value": raw,
                "unit": unit,
                "observation_type": kind,
                "source_url": source["source_url"],
                "sha256": source["sha256"],
                "source_page": source["source_page"],
                "source_text_file": source["text_file"],
                "published_at": None,
                "quality_status": "pending_visual_review"
            })

        add(
            "reservoir_stock", stock, "Mm3",
            "official_ocr_candidate", match.group(1)
        )

        add(
            "reservoir_capacity", capacity, "Mm3",
            "official_ocr_candidate", match.group(2)
        )

        add(
            "reservoir_fill_rate_derived",
            fill, "%",
            "derived_from_ocr_candidates", None
        )

        previous = re.search(
            r"meme\s+jour\s+2025\s*:\s*"
            r"(\d{1,3}[.,]\d{1,2})",
            clean
        )

        if previous:

            value = number(previous.group(1))

            if 0 <= value <= 100:

                add(
                    "previous_year_fill_rate",
                    value, "%",
                    "official_ocr_candidate",
                    previous.group(1)
                )

        print(
            "OK:", day,
            "Stock:", stock,
            "Capacity:", capacity,
            "Derived fill:", round(fill, 2)
        )

    except Exception as exc:

        errors.append({
            "date": day,
            "sha256": source["sha256"],
            "error": str(exc)
        })

        print("FAIL:", day, str(exc))

df = pd.DataFrame(observations)

if df.empty:
    raise RuntimeError("No observations extracted")

df = df.sort_values(["period", "indicator"])

df.to_csv(
    OUTPUT / "water_observations_candidates.csv",
    index=False, encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "water_observations_candidates.parquet",
    index=False
)

coverage = df.pivot_table(
    index="period",
    columns="indicator",
    values="value",
    aggfunc="count",
    fill_value=0
)

coverage.to_csv(
    REPORTS / "maadialna_coverage.csv"
)

(REPORTS / "maadialna_normalization_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== WATER NORMALIZATION =====")
print("Dates:", df["period"].nunique())
print("Observations:", len(df))
print("Errors:", len(errors))
print(df.groupby("indicator").size().to_string())

print("\n===== COVERAGE =====")
print(coverage.to_string())
