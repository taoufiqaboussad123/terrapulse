from pathlib import Path
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
OUTPUT = BASE / "staging/ipai"
REPORTS = BASE / "reports"

mapping = pd.read_csv(
    OUTPUT / "ipai_manual_mapping.csv"
)

review = (
    REPORTS / "ipai_remaining_review.txt"
).read_text(encoding="utf-8-sig")

def normalize(text):

    text = "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

    return text.replace("\u2212", "-")

blocks = {}

for block in re.split(r"={100,}", review):

    match = re.search(r"BLOCK:\s*(\S+)", block)

    if match:
        blocks[match.group(1)] = block

CATEGORIES = {
    "appartement": "apartment",
    "appartements": "apartment",
    "maison": "house",
    "maisons": "house",
    "villa": "villa",
    "villas": "villa",
    "terrain urbain": "urban_land",
    "local commercial": "commercial_premises",
    "bureau": "office",
    "global": "all"
}

LABEL = "|".join(
    re.escape(k)
    for k in sorted(CATEGORIES, key=len, reverse=True)
)

NUM = r"(?<!\S)(?:[-+]?\d+[.,]\d+|[-–—])(?!\S)"

def quarter_id(q, year):

    year = int(year)

    if year < 100:
        year += 2000

    return year, int(q)

def qindex(period):
    return period[0]*4 + period[1]

def parse_header(text):

    text = normalize(text)

    matches = re.findall(
        r"t([1-4])\s*-\s*(\d{2,4})"
        r"\s*/\s*t([1-4])\s*-\s*(\d{2,4})",
        text
    )

    pairs = [
        (quarter_id(q, y), quarter_id(pq, py))
        for q, y, pq, py in matches
    ]

    current = {a for a, b in pairs}

    if len(current) != 1:
        raise ValueError("Period header not confirmed")

    year, quarter = current.pop()

    gaps = {
        qindex(a)-qindex(b)
        for a, b in pairs
    }

    if (
        re.search(r"\bprix\b", text)
        and re.search(r"\btransactions\b", text)
        and gaps == {1}
    ):

        return year, quarter, [
            "property_price_qoq",
            "property_transactions_qoq"
        ], "price_transactions_qoq"

    if (
        gaps == {1, 4}
        and "transactions" not in text
    ):

        # Explicit price-variation table only.
        # Index-level layouts require separate mapping.

        if not re.search(r"\bprix\b", text):
            raise ValueError("Price semantics not confirmed")

        return year, quarter, [
            "property_price_qoq",
            "property_price_yoy"
        ], "price_qoq_yoy"

    raise ValueError("Legacy layout requires mapping")

observations = []
accepted = []
rejected = []

for _, source in mapping.iterrows():

    try:

        block = blocks[source["block_id"]]

        header = block.split("TABLE BLOCK:")[0]

        year, quarter, metrics, layout = parse_header(header)

        lines = {}

        for raw in block.split("TABLE BLOCK:")[1].splitlines():

            match = re.match(
                r"(\d+)\s+\|\s?(.*)", raw
            )

            if match:
                lines[int(match.group(1))] = normalize(
                    match.group(2)
                )

        anchor = int(source["anchor_line"])

        anchor_text = lines[anchor]

        match = re.search(
            r"\btanger\s{2,}(terrain urbain)",
            anchor_text
        )

        if not match:
            raise ValueError("Tanger column not confirmed")

        column = match.start(1)

        rows = []

        for number, line in sorted(lines.items()):

            if abs(number-anchor) > 14:
                continue

            for label in re.finditer(
                rf"\b({LABEL})\b", line
            ):

                if abs(label.start()-column) > 10:
                    continue

                rows.append({
                    "category": CATEGORIES[label.group(1)],
                    "line": number,
                    "column": label.start(),
                    "end": label.end()
                })

        # Candidate category sequence around
        # the confirmed land row.

        order = [
            "apartment", "house", "villa",
            "urban_land", "commercial_premises",
            "office", "all"
        ]

        selected = {}

        anchor_rows = [
            r for r in rows
            if r["category"] == "urban_land"
            and r["line"] == anchor
        ]

        if len(anchor_rows) != 1:
            raise ValueError("Ambiguous land anchor")

        selected["urban_land"] = anchor_rows[0]

        previous = anchor

        for category in reversed(order[:3]):

            candidates = [
                r for r in rows
                if r["category"] == category
                and r["line"] < previous
            ]

            if not candidates:
                raise ValueError(
                    f"Missing category: {category}"
                )

            row = max(
                candidates, key=lambda x:x["line"]
            )

            selected[category] = row
            previous = row["line"]

        previous = anchor

        for category in order[4:]:

            candidates = [
                r for r in rows
                if r["category"] == category
                and r["line"] > previous
            ]

            if not candidates:
                raise ValueError(
                    f"Missing category: {category}"
                )

            row = min(
                candidates, key=lambda x:x["line"]
            )

            selected[category] = row
            previous = row["line"]

        # Establish the numeric column positions
        # using rows with two explicit values.

        numeric_positions = []

        for row in selected.values():

            tail = lines[row["line"]]

            matches = [
                m for m in re.finditer(NUM, tail)
                if m.start() >= row["end"]
            ]

            if len(matches) == 2:

                numeric_positions.append([
                    m.end() for m in matches
                ])

        if len(numeric_positions) < 3:
            raise ValueError("Numeric columns uncertain")

        positions = pd.DataFrame(
            numeric_positions
        ).median().tolist()

        pending = []
        used = set()

        for category in order:

            row = selected[category]

            candidates = []

            for number in [
                row["line"],
                row["line"]-1,
                row["line"]+1
            ]:

                line = lines.get(number, "")

                matches = list(
                    re.finditer(NUM, line)
                )

                values = []

                for position in positions:

                    compatible = [
                        m for m in matches
                        if abs(m.end()-position) <= 5
                    ]

                    if len(compatible) != 1:
                        break

                    values.append(compatible[0])

                if len(values) != 2:
                    continue

                if values[0].start() == values[1].start():
                    continue

                # Never borrow values from a neighbouring
                # explicitly labelled category.

                if number != row["line"]:

                    other = [
                        r for r in rows
                        if r["line"] == number
                    ]

                    if other:
                        continue

                candidates.append((
                    number,
                    [m.group() for m in values],
                    tuple(m.start() for m in values)
                ))

            same_line = [
                c for c in candidates
                if c[0] == row["line"]
            ]

            if same_line:
                candidates = same_line

            if len(candidates) != 1:
                raise ValueError(
                    f"Ambiguous numeric row: {category}"
                )

            number, values, coordinates = candidates[0]

            identity = (number, coordinates)

            if identity in used:
                raise ValueError("Numeric row reused")

            used.add(identity)

            for indicator, raw in zip(metrics, values):

                value = (
                    None
                    if raw in ["-", "–", "—"]
                    else float(raw.replace(",", "."))
                )

                if value is not None and value < -100:
                    raise ValueError("Invalid variation")

                pending.append({
                    "publisher": "Bank Al-Maghrib / ANCFCC",
                    "geo_type": "city",
                    "geo_code": "TANGER_CITY",
                    "geography": "Tanger",
                    "period": f"{year}Q{quarter}",
                    "indicator": indicator,
                    "category": category,
                    "value": value,
                    "raw_value": raw,
                    "unit": "%",
                    "layout": layout,
                    "source_url": source["source_url"],
                    "sha256": source["sha256"],
                    "source_page": source["source_page"],
                    "source_line": number,
                    "category_line": row["line"],
                    "block_id": source["block_id"],
                    "published_at": None,
                    "observation_type": "official_candidate",
                    "quality_status": (
                        "source_missing"
                        if value is None
                        else "pending_visual_review"
                    )
                })

        observations.extend(pending)

        accepted.append({
            "block_id": source["block_id"],
            "period": f"{year}Q{quarter}",
            "layout": layout
        })

    except Exception as exc:

        rejected.append({
            "block_id": source["block_id"],
            "source_url": source["source_url"],
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

pd.DataFrame(accepted).to_csv(
    REPORTS / "ipai_recovery_accepted.csv",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "ipai_recovery_rejected.csv",
    index=False
)

print("\n===== IPAI RECOVERY =====")
print("Input blocks:", len(mapping))
print("Accepted blocks:", len(accepted))
print("Rejected blocks:", len(rejected))
print("Observations:", len(df))

if not df.empty:

    df.to_parquet(
        OUTPUT / "ipai_recovered_candidates.parquet",
        index=False
    )

    df.to_csv(
        OUTPUT / "ipai_recovered_candidates.csv",
        index=False
    )

    print("Periods:", sorted(df["period"].unique()))
    print("Missing values:", df["value"].isna().sum())

if rejected:

    print("\nREJECTION REASONS:")
    print(pd.DataFrame(rejected)["reason"].value_counts())
