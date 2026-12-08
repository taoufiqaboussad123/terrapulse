from pathlib import Path
import pandas as pd
import re
import unicodedata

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
    "appartement": "apartment",
    "maison": "house",
    "villa": "villa",
    "terrain urbain": "urban_land",
    "local commercial": "commercial_premises",
    "bureau": "office",
    "global": "all"
}

LABEL = "|".join(
    re.escape(k)
    for k in CATEGORIES
)

NUM = r"(?:[-+]?\d+(?:[.,]\d+)?|[-–—])"

def normalize(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

def quarter(q, y):
    y = int(y)
    return (y + 2000 if y < 100 else y, int(q))

def qindex(period):
    return period[0]*4 + period[1]

observations = []
rejected = []
accepted = []

for _, source in inventory.iterrows():

    try:

        block = blocks[source["block_id"]]

        header = normalize(
            block.split("TABLE BLOCK:")[0]
        )

        if "dans quelques grandes villes" not in header:
            raise ValueError("Legacy table requires mapping")

        comparisons = re.findall(
            r"t([1-4])\s*-\s*(\d{2,4})\s*/"
            r"\s*t([1-4])\s*-\s*(\d{2,4})",
            header
        )

        comparisons = {
            (quarter(q, y), quarter(pq, py))
            for q, y, pq, py in comparisons
        }

        current = {c[0] for c in comparisons}

        if len(current) != 1:
            raise ValueError("Unclear reporting quarter")

        year, q = current.pop()

        gaps = {
            qindex(a)-qindex(b)
            for a, b in comparisons
        }

        if (
            re.search(r"\bprix\b", header)
            and re.search(r"\btransactions\b", header)
            and gaps == {1}
        ):

            layout = "price_transactions_qoq"

            metrics = [
                "property_price_qoq",
                "property_transactions_qoq"
            ]

        elif (
            gaps == {1, 4}
            and "transactions" not in header
        ):

            layout = "price_qoq_yoy"

            metrics = [
                "property_price_qoq",
                "property_price_yoy"
            ]

        else:
            raise ValueError("Unconfirmed header semantics")

        table = (
            OUTPUT / "table_blocks"
            / source["block_file"]
        ).read_text(encoding="utf-8")

        lines = {}

        for line in table.splitlines():

            match = re.match(
                r"(\d+)\s+\|\s?(.*)", line
            )

            if match:
                lines[int(match.group(1))] = (
                    normalize(match.group(2))
                )

        anchor_number = int(source["anchor_line"])
        anchor = lines[anchor_number]

        match = re.search(
            r"\btanger\s{2,}(terrain urbain)",
            anchor
        )

        if not match:
            raise ValueError("Tanger anchor not confirmed")

        position = match.start(1)
        city_position = match.start()

        rows = {}

        for number, line in sorted(lines.items()):

            if abs(number-anchor_number) > 14:
                continue

            for label in re.finditer(
                rf"\b({LABEL})\b", line
            ):

                if abs(label.start()-position) > 12:
                    continue

                tail = line[label.end():]

                values = re.match(
                    rf"^\s+({NUM})\s+({NUM})(?=\s|$)",
                    tail
                )

                if not values:
                    continue

                category = CATEGORIES[label.group(1)]

                rows.setdefault(category, []).append({
                    "line": number,
                    "values": values.groups(),
                    "column": label.start(),
                    "raw": line
                })

        # Identify the unique category sequence
        # containing the confirmed Tanger anchor.

        order = [
            "apartment", "house", "villa",
            "urban_land", "commercial_premises",
            "office", "all"
        ]

        selected = {}
        previous_line = anchor_number

        for category in reversed(order[:3]):

            candidates = [
                r for r in rows.get(category, [])
                if r["line"] < previous_line
            ]

            if not candidates:
                raise ValueError("Missing upper categories")

            record = max(
                candidates, key=lambda r: r["line"]
            )

            selected[category] = record
            previous_line = record["line"]

        candidates = [
            r for r in rows.get("urban_land", [])
            if r["line"] == anchor_number
        ]

        if len(candidates) != 1:
            raise ValueError("Ambiguous anchor category")

        selected["urban_land"] = candidates[0]

        previous_line = anchor_number

        for category in order[4:]:

            candidates = [
                r for r in rows.get(category, [])
                if r["line"] > previous_line
            ]

            if not candidates:
                raise ValueError("Missing lower categories")

            record = min(
                candidates, key=lambda r: r["line"]
            )

            selected[category] = record
            previous_line = record["line"]

        numbers = [selected[c]["line"] for c in order]

        if max(numbers)-min(numbers) > 20:
            raise ValueError("Excessive table height")

        if len(set(numbers)) != 7:
            raise ValueError("Overlapping categories")

        for category in order:

            record = selected[category]

            for metric, raw in zip(
                metrics, record["values"]
            ):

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
                    "indicator": metric,
                    "category": category,
                    "value": value,
                    "raw_value": raw,
                    "unit": "%",
                    "layout": layout,
                    "source_url": source["source_url"],
                    "sha256": source["sha256"],
                    "source_page": source["source_page"],
                    "source_line": record["line"],
                    "source_column": record["column"],
                    "block_id": source["block_id"],
                    "published_at": None,
                    "observation_type": "official_candidate",
                    "quality_status": (
                        "source_missing"
                        if value is None
                        else "pending_review"
                    )
                })

        accepted.append({
            "block_id": source["block_id"],
            "period": f"{year}Q{q}",
            "layout": layout,
            "first_line": min(numbers),
            "last_line": max(numbers)
        })

    except Exception as exc:

        rejected.append({
            "block_id": source["block_id"],
            "source_url": source["source_url"],
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

pd.DataFrame(accepted).to_csv(
    REPORTS / "ipai_v2_accepted.csv",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "ipai_v2_rejected.csv",
    index=False
)

print("\n===== IPAI NORMALIZATION V2 =====")
print("Input blocks:", len(inventory))
print("Accepted blocks:", len(accepted))
print("Rejected blocks:", len(rejected))

if not df.empty:

    keys = ["period", "indicator", "category"]

    conflicts = df.groupby(keys)["value"].nunique()
    conflicts = conflicts[conflicts > 1].reset_index()

    df.to_csv(
        OUTPUT / "ipai_history_v2_candidates.csv",
        index=False, encoding="utf-8-sig"
    )

    df.to_parquet(
        OUTPUT / "ipai_history_v2_candidates.parquet",
        index=False
    )

    conflicts.to_csv(
        REPORTS / "ipai_v2_conflicts.csv",
        index=False
    )

    print("Observations:", len(df))
    print("Quarters:", df["period"].nunique())
    print("Missing:", df["value"].isna().sum())
    print("Conflicts:", len(conflicts))

    print("\nBY INDICATOR:")
    print(df.groupby("indicator").size())

    print("\nGLOBAL SERIES:")
    print(df[df["category"] == "all"].pivot_table(
        index="period",
        columns="indicator",
        values="value",
        aggfunc="first"
    ).to_string())

if rejected:
    print("\nREJECTIONS:")
    print(pd.DataFrame(rejected)["reason"].value_counts())
