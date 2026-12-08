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

def normalize(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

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

NUM = r"(?:[-+]?\d+(?:[.,]\d+)?|[-–—])"

def quarter(q, y):
    y = int(y)
    return y + 2000 if y < 100 else y, int(q)

def qindex(q):
    return q[0]*4 + q[1]

def parse_header(header):

    header = normalize(header)

    comparisons = re.findall(
        r"t([1-4])\s*-\s*(\d{2,4})"
        r"\s*/\s*t([1-4])\s*-\s*(\d{2,4})",
        header
    )

    pairs = {
        (quarter(q, y), quarter(pq, py))
        for q, y, pq, py in comparisons
    }

    current = {a for a, b in pairs}

    if len(current) != 1:
        raise ValueError("Reporting period requires manual mapping")

    year, q = current.pop()

    gaps = {
        qindex(a)-qindex(b)
        for a, b in pairs
    }

    if (
        "dans quelques grandes villes" in header
        and re.search(r"\bprix\b", header)
        and re.search(r"\btransactions\b", header)
        and gaps == {1}
    ):
        return year, q, "price_transactions_qoq", [
            "property_price_qoq",
            "property_transactions_qoq"
        ]

    if (
        "dans quelques grandes villes" in header
        and gaps == {1, 4}
        and "transactions" not in header
    ):
        return year, q, "price_qoq_yoy", [
            "property_price_qoq",
            "property_price_yoy"
        ]

    raise ValueError("Legacy or ambiguous header")

def parse_numbers(text, expected):

    tokens = re.findall(
        rf"(?<!\S){NUM}(?!\S)",
        text
    )

    if len(tokens) == expected:
        return tokens

    # Ignore an isolated trailing PDF page number.
    if (
        len(tokens) == expected + 1
        and tokens[-1] in ["3", "4", "5", "6"]
        and re.search(r"\s{6,}[3456]\s*$", text)
    ):
        return tokens[:-1]

    return None

observations = []
accepted = []
rejected = []

for _, source in inventory.iterrows():

    try:

        block = blocks[source["block_id"]]

        header = block.split("TABLE BLOCK:")[0]

        year, q, layout, metrics = parse_header(header)

        raw = (
            OUTPUT / "table_blocks"
            / source["block_file"]
        ).read_text(encoding="utf-8")

        lines = {}

        for line in raw.splitlines():

            match = re.match(
                r"(\d+)\s+\|\s?(.*)", line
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
            raise ValueError("Tanger anchor not confirmed")

        city_column = match.start()
        category_column = match.start(1)

        candidates = {}

        for number, line in sorted(lines.items()):

            if abs(number-anchor) > 14:
                continue

            for label in re.finditer(
                rf"\b({LABEL})\b", line
            ):

                if abs(
                    label.start()-category_column
                ) > 14:
                    continue

                tail = line[label.end():]

                tokens = parse_numbers(
                    tail, len(metrics)
                )

                source_lines = [number]

                if tokens is None:

                    next_line = lines.get(number+1, "")

                    continuation = next_line[
                        category_column:
                    ]

                    if not re.search(
                        rf"\b({LABEL})\b",
                        continuation
                    ):

                        extra = parse_numbers(
                            continuation,
                            len(metrics)
                        )

                        if (
                            extra is not None
                            and not tail.strip()
                        ):

                            tokens = extra
                            source_lines.append(number+1)

                if tokens is None:
                    continue

                category = CATEGORIES[label.group(1)]

                candidates.setdefault(
                    category, []
                ).append({
                    "line": number,
                    "column": label.start(),
                    "raw_values": tokens,
                    "source_lines": source_lines
                })

        order = [
            "apartment", "house", "villa",
            "urban_land", "commercial_premises",
            "office", "all"
        ]

        selected = {}

        anchor_rows = [
            r for r in candidates.get("urban_land", [])
            if r["line"] == anchor
        ]

        if len(anchor_rows) != 1:
            raise ValueError("Ambiguous land row")

        selected["urban_land"] = anchor_rows[0]

        previous = anchor

        for category in reversed(order[:3]):

            options = [
                r for r in candidates.get(category, [])
                if r["line"] < previous
            ]

            if not options:
                raise ValueError(
                    "Missing category: " + category
                )

            record = max(options, key=lambda r:r["line"])

            selected[category] = record
            previous = record["line"]

        previous = anchor

        for category in order[4:]:

            options = [
                r for r in candidates.get(category, [])
                if r["line"] > previous
            ]

            if not options:
                raise ValueError(
                    "Missing category: " + category
                )

            record = min(options, key=lambda r:r["line"])

            selected[category] = record
            previous = record["line"]

        row_numbers = [
            selected[c]["line"] for c in order
        ]

        if max(row_numbers)-min(row_numbers) > 20:
            raise ValueError("Table boundaries ambiguous")

        if len(set(row_numbers)) != 7:
            raise ValueError("Overlapping category rows")

        pending = []

        for category in order:

            row = selected[category]

            for indicator, raw_value in zip(
                metrics, row["raw_values"]
            ):

                value = (
                    None
                    if raw_value in ["-", "–", "—"]
                    else float(raw_value.replace(",", "."))
                )

                if value is not None and value < -100:
                    raise ValueError("Variation below -100 percent")

                pending.append({
                    "publisher": "Bank Al-Maghrib / ANCFCC",
                    "geo_type": "city",
                    "geography": "Tanger",
                    "period": f"{year}Q{q}",
                    "indicator": indicator,
                    "category": category,
                    "value": value,
                    "raw_value": raw_value,
                    "unit": "%",
                    "layout": layout,
                    "source_url": source["source_url"],
                    "sha256": source["sha256"],
                    "source_page": source["source_page"],
                    "source_line": row["line"],
                    "source_lines": "|".join(
                        map(str, row["source_lines"])
                    ),
                    "source_column": row["column"],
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
            "period": f"{year}Q{q}",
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
    REPORTS / "ipai_v3_accepted.csv",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "ipai_v3_rejected.csv",
    index=False
)

print("\n===== IPAI NORMALIZATION V3 =====")
print("Accepted blocks:", len(accepted))
print("Rejected blocks:", len(rejected))

if not df.empty:

    keys = ["period", "indicator", "category"]

    conflicts = df.groupby(keys)["value"].nunique()
    conflicts = conflicts[conflicts > 1].reset_index()

    conflicts.to_csv(
        REPORTS / "ipai_v3_conflicts.csv",
        index=False
    )

    df.to_csv(
        OUTPUT / "ipai_history_v3_candidates.csv",
        index=False, encoding="utf-8-sig"
    )

    df.to_parquet(
        OUTPUT / "ipai_history_v3_candidates.parquet",
        index=False
    )

    print("Observations:", len(df))
    print("Quarters:", df["period"].nunique())
    print("Missing:", df["value"].isna().sum())
    print("Conflicts:", len(conflicts))

    print("\nLAYOUTS:")
    print(df.groupby("layout").size())

    print("\nGLOBAL SERIES:")
    print(df[df["category"] == "all"].pivot_table(
        index="period",
        columns="indicator",
        values="value",
        aggfunc="first"
    ).to_string())

if rejected:
    print("\nREJECTION REASONS:")
    print(pd.DataFrame(rejected)["reason"].value_counts())
