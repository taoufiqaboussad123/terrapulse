from pathlib import Path
from datetime import datetime
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/ompic_history"

OUTPUT.mkdir(parents=True, exist_ok=True)

text = (
    REPORTS / "ompic_historical_review.txt"
).read_text(encoding="utf-8-sig")

def normalize(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

observations = []
rejected = []

REGION = (
    r"^\s*tanger\s*-\s*tetouan\s*-\s*"
    r"al\s*hoceima\s+"
    r"(\d+(?: \d{3})*)\s{2,}"
)

for block in re.split(r"={90,}", text):

    sha = re.search(
        r"SHA256:\s*([a-f0-9]{64})", block
    )

    url = re.search(r"URL:\s*(.+)", block)
    page = re.search(r"PAGE:\s*(\d+)", block)

    if not all([sha, url, page]):
        continue

    clean = normalize(block)

    if "immatriculations au registre du commerce" not in clean:
        continue

    try:

        date_match = re.search(
            r"du\s+(\d{2}/\d{2}/\d{4})"
            r"\s+au\s+(\d{2}/\d{2}/\d{4})",
            clean
        )

        if not date_match:
            raise ValueError("Explicit period missing")

        start, end = [
            datetime.strptime(d, "%d/%m/%Y").date()
            for d in date_match.groups()
        ]

        if start.month != 1 or start.day != 1:
            raise ValueError("Unsupported accumulation period")

        if start.year != end.year or end < start:
            raise ValueError("Inconsistent period")

        sections = re.split(
            r"repartition regionale des personnes "
            r"(morales|physiques)",
            clean
        )

        found = {}

        for index in range(1, len(sections)-1, 2):

            category = sections[index]
            section = sections[index+1]

            matches = []

            for line in section.splitlines():

                match = re.search(REGION, line)

                if match:

                    count = int(
                        match.group(1).replace(" ", "")
                    )

                    matches.append((count, line.strip()))

            if len(matches) != 1:
                continue

            found[category] = matches[0]

        if set(found) != {"morales", "physiques"}:
            raise ValueError("Incomplete regional tables")

        common = {
            "publisher": "OMPIC",
            "geo_type": "region",
            "geography": "Tanger-Tetouan-Al Hoceima",
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "aggregation": "ytd",
            "unit": "count",
            "source_url": url.group(1).strip(),
            "sha256": sha.group(1),
            "source_page": int(page.group(1)),
            "published_at": None,
            "quality_status": "pending_review"
        }

        for category, (count, raw) in found.items():

            observations.append({
                **common,
                "indicator": (
                    "new_legal_entities"
                    if category == "morales"
                    else "new_natural_person_businesses"
                ),
                "value": count,
                "raw_line": raw,
                "observation_type": "official_candidate"
            })

        observations.append({
            **common,
            "indicator": "new_businesses_total",
            "value": sum(v[0] for v in found.values()),
            "raw_line": None,
            "observation_type": "derived_candidate"
        })

    except Exception as exc:

        rejected.append({
            "sha256": sha.group(1),
            "source_url": url.group(1),
            "source_page": page.group(1),
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

if df.empty:
    raise RuntimeError("No OMPIC observations found")

keys = ["indicator", "period_start", "period_end"]

df = df.drop_duplicates(keys + ["value"])

conflicts = df.groupby(keys)["value"].nunique()
conflicts = conflicts[conflicts > 1].reset_index()

df.to_csv(
    OUTPUT / "ompic_ytd_candidates.csv",
    index=False, encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "ompic_ytd_candidates.parquet",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "ompic_normalization_rejected.csv",
    index=False
)

conflicts.to_csv(
    REPORTS / "ompic_conflicts.csv",
    index=False
)

print("\n===== OMPIC NORMALIZATION =====")
print("Observations:", len(df))
print("Periods:", df["period_end"].nunique())
print("Rejected pages:", len(rejected))
print("Conflicts:", len(conflicts))

print("\nCUMULATIVE SERIES:")
print(df.pivot_table(
    index="period_end",
    columns="indicator",
    values="value",
    aggfunc="first"
).to_string())
