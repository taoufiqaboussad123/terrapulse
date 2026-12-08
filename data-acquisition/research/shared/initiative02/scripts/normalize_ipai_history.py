from pathlib import Path
import pandas as pd
import re

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/ipai_history"

inventory = pd.read_csv(
    REPORTS / "ipai_table_blocks_inventory.csv"
)

review = (
    REPORTS / "ipai_table_blocks_review.txt"
).read_text(encoding="utf-8-sig")

blocks = {}

for block in re.split(r"={100,}", review):

    match = re.search(r"BLOCK:\s*(\S+)", block)

    if match:
        blocks[match.group(1)] = block

CATEGORIES = {
    "Appartement": "apartment",
    "Maison": "house",
    "Villa": "villa",
    "Terrain urbain": "urban_land",
    "Local commercial": "commercial_premises",
    "Bureau": "office",
    "Global": "all"
}

NUM = r"(?:[-+]?\d+[,.]\d+|[-+]?\d+|[-–—])"

observations = []
rejected = []

for _, source in inventory.iterrows():

    try:

        block = blocks[source["block_id"]]

        header = block.split("TABLE BLOCK:")[0]

        if not (
            re.search(r"\bPrix\b", header)
            and re.search(r"\bTransactions\b", header)
        ):
            raise ValueError("Historical layout requires mapping")

        periods = re.findall(
            r"T([1-4])\s*-\s*(\d{2,4})"
            r"\s*/\s*T([1-4])\s*-\s*(\d{2,4})",
            header
        )

        periods = set(periods)

        if len(periods) != 1:
            raise ValueError("Ambiguous quarter header")

        q, year, previous_q, previous_year = periods.pop()

        q = int(q)
        year = int(year)
        previous_q = int(previous_q)
        previous_year = int(previous_year)

        if year < 100:
            year += 2000

        if previous_year < 100:
            previous_year += 2000

        if (
            year*4+q
            - (previous_year*4+previous_q)
            != 1
        ):
            raise ValueError("Not a quarterly comparison")

        table = (
            OUTPUT / "table_blocks"
            / source["block_file"]
        ).read_text(encoding="utf-8")

        lines = []

        for line in table.splitlines():

            match = re.match(
                r"(\d+)\s+\|\s?(.*)", line
            )

            if match:

                lines.append((
                    int(match.group(1)),
                    match.group(2)
                ))

        anchor = next(
            text for number, text in lines
            if number == source["anchor_line"]
        )

        anchor_match = re.search(
            r"\bTanger\s{2,}Terrain urbain",
            anchor
        )

        if not anchor_match:
            raise ValueError("Tanger column not confirmed")

        position = anchor_match.end() - len("Terrain urbain")

        rows = []

        for line_number, line in lines:

            if abs(line_number-source["anchor_line"]) > 8:
                continue

            for label, category in CATEGORIES.items():

                for match in re.finditer(
                    re.escape(label)+r"\s{2,}",
                    line
                ):

                    if abs(match.start()-position) > 8:
                        continue

                    tail = line[match.end():].strip()

                    values = re.match(
                        rf"^({NUM})\s{{2,}}({NUM})"
                        rf"(?:\s{{2,}}\d+)?\s*$",
                        tail
                    )

                    if not values:
                        continue

                    rows.append({
                        "category": category,
                        "line": line_number,
                        "raw": line,
                        "price": values.group(1),
                        "transactions": values.group(2)
                    })

        categories = [r["category"] for r in rows]

        if len(categories) != 7 or len(set(categories)) != 7:
            raise ValueError("Incomplete or ambiguous categories")

        for row in rows:

            for field, indicator in [
                ("price", "property_price_qoq"),
                ("transactions", "property_transactions_qoq")
            ]:

                raw = row[field]

                value = (
                    None
                    if raw in ["-", "–", "—"]
                    else float(raw.replace(",", "."))
                )

                observations.append({
                    "publisher": "Bank Al-Maghrib / ANCFCC",
                    "geo_type": "city",
                    "geography": "Tanger",
                    "period": f"{year}Q{q}",
                    "indicator": indicator,
                    "category": row["category"],
                    "value": value,
                    "raw_value": raw,
                    "unit": "%",
                    "source_url": source["source_url"],
                    "source_page": source["source_page"],
                    "source_line": row["line"],
                    "sha256": source["sha256"],
                    "published_at": None,
                    "observation_type": "official_candidate",
                    "quality_status": (
                        "source_missing"
                        if value is None
                        else "pending_review"
                    )
                })

    except Exception as exc:

        rejected.append({
            "block_id": source["block_id"],
            "source_url": source["source_url"],
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

pd.DataFrame(rejected).to_csv(
    REPORTS / "ipai_normalization_rejected.csv",
    index=False
)

print("\n===== IPAI NORMALIZATION =====")

print("Input blocks:", len(inventory))
print("Rejected blocks:", len(rejected))

if not df.empty:

    keys = ["period", "indicator", "category"]

    conflicts = df.groupby(keys)["value"].nunique()
    conflicts = conflicts[conflicts > 1].reset_index()

    df = df.drop_duplicates(keys + ["value"])

    df.to_csv(
        OUTPUT / "ipai_history_candidates.csv",
        index=False, encoding="utf-8-sig"
    )

    df.to_parquet(
        OUTPUT / "ipai_history_candidates.parquet",
        index=False
    )

    conflicts.to_csv(
        REPORTS / "ipai_historical_conflicts.csv",
        index=False
    )

    print("Observations:", len(df))
    print("Quarters:", df["period"].nunique())
    print("Missing values:", df["value"].isna().sum())
    print("Conflicts:", len(conflicts))
    print("Periods:", sorted(df["period"].unique()))

else:
    print("No blocks passed strict parsing")

if rejected:

    print("\nREJECTION REASONS:")
    print(pd.DataFrame(rejected)["reason"].value_counts())
