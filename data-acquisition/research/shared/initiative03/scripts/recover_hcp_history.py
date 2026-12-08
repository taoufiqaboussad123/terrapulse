from pathlib import Path
from functools import lru_cache

import pandas as pd
import re
import json
import unicodedata

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"

INPUT = PREVIOUS / "staging/hcp_regional"
OUTPUT = BASE / "staging/hcp"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

cells = pd.read_csv(
    INPUT / "raw_table_cells.csv",
    keep_default_na=False
)

inventory = pd.read_csv(
    INPUT / "table_inventory.csv",
    keep_default_na=False
).set_index("table_id")

rejections = json.loads(
    (PREVIOUS / "reports/hcp_normalization_rejected.json")
    .read_text(encoding="utf-8")
)

old = pd.read_parquet(
    PREVIOUS / "staging/hcp_regional"
    / "regional_observations_candidates.parquet"
)

def clean(text):

    text = "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    )

    text = text.replace("\u2212", "-")

    return re.sub(r"\s+", " ", text).strip()

def region_normalize(text):

    return re.sub(
        r"[^a-z0-9]", "", clean(text)
    )

regions = {
    region_normalize(row["region"]): (
        row["region_key"], row["region"]
    )
    for _, row in old[
        ["region_key", "region"]
    ].drop_duplicates().iterrows()
}

assert len(regions) == 12

regions.update({
    "laayounesaguiaalhamra": regions[
        "laayounesakiaelhamra"
    ],
    "laayounesaguiaelhamra": regions[
        "laayounesakiaelhamra"
    ],
    "eddakhlaouededdahab": regions[
        "dakhlaouededdahab"
    ]
})

METRICS = {
    "GDP": [
        ("gdp_nominal", "MDH"),
        ("gdp_national_share", "%"),
        ("gdp_per_capita", "DH/person")
    ],
    "DCFM": [
        ("household_consumption", "MDH"),
        ("consumption_national_share", "%"),
        ("consumption_per_capita", "DH/person")
    ],
    "GROWTH": [
        ("gdp_real_growth", "%"),
        ("gdp_growth_contribution", "pp")
    ],
    "SECTOR_VALUE": [
        ("va_primary", "MDH"),
        ("va_secondary", "MDH"),
        ("va_tertiary", "MDH"),
        ("net_product_taxes", "MDH")
    ],
    "SECTOR_CONTRIBUTION": [
        ("national_primary_va_share", "%"),
        ("national_secondary_va_share", "%"),
        ("national_tertiary_va_share", "%"),
        ("national_net_taxes_share", "%")
    ],
    "SECTOR_STRUCTURE": [
        ("gdp_primary_share", "%"),
        ("gdp_secondary_share", "%"),
        ("gdp_tertiary_share", "%"),
        ("gdp_net_taxes_share", "%")
    ]
}

# Reuse the exact units already registered in initiative02.

units = old.groupby("indicator")["unit"].unique()

for family, metrics in METRICS.items():

    METRICS[family] = [
        (
            indicator,
            units[indicator][0]
            if indicator in units
            and len(units[indicator]) == 1
            else unit
        )
        for indicator, unit in metrics
    ]

VINTAGES = {
    "50a8f35e567b2d34": 2022,
    "658499c584444e6f": 2022,
    "db86307938a80bfb": 2021,
    "b8cf087ccfe4b368": 2018,
    "45d2f54e81aba66d": 2019,
    "6578171960bc5aeb": 2018,
    "26092bebd9211c26": 2017,
    "7c0f9dccad09e210": 2016,
    "0ae1afbb12f9d760": 2015,
    "64dc8be42fcef05d": 2014
}

def identify_row(text):

    match = re.match(
        r"^(\d{1,2})\s+(.+)$",
        text
    )

    if not match:
        return None

    rank = int(match.group(1))

    if not 1 <= rank <= 12:
        return None

    rest = match.group(2)

    number = re.search(
        r"(?<!\S)[+-]?\d", rest
    )

    if not number:
        return None

    label = rest[:number.start()].strip()
    tail = rest[number.start():]

    normalized = region_normalize(label)

    for alias, identity in regions.items():

        if normalized in (alias, alias + alias):
            return identity, tail

    return None


def parse_gdp_consumption(text, specs):

    # Expected sequence:
    # amount1 amount2 share1 share2 per_capita1 per_capita2

    tokens = text.split()

    if len(specs) != 6:
        return None

    if [unit for _, unit in specs] != [
        "MDH", "MDH", "%", "%",
        "DH/person", "DH/person"
    ]:
        return None

    integer = r"(?:\d{1,3}(?: \d{3})+|\d+)"
    decimal = r"\d+[,.]\d+"

    pattern = (
        rf"^({integer}) "
        rf"({integer}) "
        rf"({decimal}) "
        rf"({decimal}) "
        rf"({integer}) "
        rf"({integer})$"
    )

    # Enumerate possible segmentations without
    # accepting arbitrary monetary splits.

    decimals = [
        i for i, token in enumerate(tokens)
        if re.fullmatch(decimal, token)
    ]

    if len(decimals) != 2:
        return None

    first, second = decimals

    if second != first + 1:
        return None

    def amount_pairs(parts):

        candidates = []

        for cut in range(1, len(parts)):

            left = " ".join(parts[:cut])
            right = " ".join(parts[cut:])

            if not all(
                re.fullmatch(integer, x)
                for x in (left, right)
            ):
                continue

            # Enforce canonical thousands formatting:
            # no leading zero in a multi-group integer.

            if any(
                len(x.split()) > 1
                and x.split()[0].startswith("0")
                for x in (left, right)
            ):
                continue

            a = int(left.replace(" ", ""))
            b = int(right.replace(" ", ""))

            if min(a, b) <= 0:
                continue

            candidates.append((left, right, a, b))

        return candidates

    amounts = amount_pairs(tokens[:first])
    per_capita = amount_pairs(tokens[second+1:])

    share1 = float(tokens[first].replace(",", "."))
    share2 = float(tokens[second].replace(",", "."))

    if not (0 < share1 <= 100 and 0 < share2 <= 100):
        return None

    solutions = []

    for ar1, ar2, a1, a2 in amounts:

        for pr1, pr2, p1, p2 in per_capita:

            # GDP or consumption divided by per-capita
            # value gives implied population.

            pop1 = a1 * 1_000_000 / p1
            pop2 = a2 * 1_000_000 / p2

            # Broad screening bounds, not population
            # estimates for publication.

            if not (
                50_000 <= pop1 <= 10_000_000
                and 50_000 <= pop2 <= 10_000_000
            ):
                continue

            if not 0.85 <= pop2/pop1 <= 1.15:
                continue

            # Implied national monetary aggregate.

            national1 = a1 / (share1/100)
            national2 = a2 / (share2/100)

            if not (
                300_000 <= national1 <= 2_000_000
                and 300_000 <= national2 <= 2_000_000
            ):
                continue

            solutions.append((
                (ar1, float(a1)),
                (ar2, float(a2)),
                (tokens[first], share1),
                (tokens[second], share2),
                (pr1, float(p1)),
                (pr2, float(p2))
            ))

    if len(solutions) == 1:
        return solutions[0]

    return None


def parse_values(text, specs):

    recovered = parse_gdp_consumption(text, specs)

    if recovered is not None:
        return recovered


    tokens = text.split()

    @lru_cache(None)
    def solve(position, index):

        if index == len(specs):

            return (
                [()]
                if position == len(tokens)
                else []
            )

        if position >= len(tokens):
            return []

        indicator, unit = specs[index]

        solutions = []

        # Monetary values can contain separated
        # thousands groups.

        max_width = (
            1 if unit in ("%", "pp") else 4
        )

        for width in range(1, max_width + 1):

            parts = tokens[position:position+width]

            if len(parts) != width:
                continue

            if width == 1:

                if not re.fullmatch(
                    r"[+-]?\d+(?:[.,]\d+)?",
                    parts[0]
                ):
                    continue

            else:

                if not re.fullmatch(
                    r"[+-]?\d{1,3}", parts[0]
                ):
                    continue

                if not all(
                    re.fullmatch(r"\d{3}", p)
                    for p in parts[1:]
                ):
                    continue

            raw = " ".join(parts)

            value = float(
                "".join(parts).replace(",", ".")
            )

            if unit == "%":

                if indicator == "gdp_real_growth":

                    if value < -100:
                        continue

                elif indicator in (
                    "gdp_net_taxes_share",
                    "national_net_taxes_share"
                ):
                    # Net taxes can be negative.
                    # No arbitrary positivity constraint.
                    pass

                elif not 0 <= value <= 100:
                    continue

            elif unit != "pp" and value < 0:

                if indicator != "net_product_taxes":
                    continue

            for suffix in solve(
                position + width, index + 1
            ):

                solutions.append(
                    ((raw, value),) + suffix
                )

                if len(solutions) > 1:
                    return solutions

        return solutions

    solutions = solve(0, 0)

    if len(solutions) != 1:
        raise ValueError(
            "Missing or ambiguous numeric segmentation"
        )

    return solutions[0]

observations = []
accepted = []
rejected = []
special_tables = []

for item in rejections:

    table_id = item["table_id"]
    family = item["family"]

    try:

        meta = inventory.loc[table_id]

        vintage = VINTAGES[
            table_id.split("_")[0]
        ]

        group = cells[
            cells["table_id"].eq(table_id)
        ]

        rows = []

        for row_number, row in group.groupby(
            "row_number"
        ):

            row = row.sort_values("column_number")

            nonempty = [
                clean(v)
                for v in row["raw_value"]
                if clean(v)
            ]

            rows.append((
                int(row_number),
                " ".join(nonempty)
            ))

        reconstructed = []
        i = 0

        while i < len(rows):

            row_number, text = rows[i]

            match = re.fullmatch(
                r"(\\d{1,2})\\s+(.+)",
                text
            )

            if match:

                label = region_normalize(
                    match.group(2)
                )

                if label in regions:

                    j = i + 1

                    while j < len(rows) and not rows[j][1]:
                        j += 1

                    if j < len(rows):

                        next_number, next_text = rows[j]

                        if re.fullmatch(
                            r"[+\\-\\d., ]+",
                            next_text
                        ):

                            reconstructed.append((
                                row_number,
                                text + " " + next_text
                            ))

                            i = j + 1
                            continue

            reconstructed.append((
                row_number, text
            ))

            i += 1

        rows = reconstructed

        header = " ".join(
            text for _, text in rows[:3]
        )

        # Exclude the misleading table title
        # until the national totals are checked.

        if table_id == "64dc8be42fcef05d_page_7_1":

            raise ValueError(
                "Sector contribution title requires verification"
            )

        metrics = METRICS[family]

        specs = [
            spec for spec in metrics
            for _ in range(2)
        ]

        years = [
            year for _ in metrics
            for year in [vintage-1, vintage]
        ]

        # 2016 growth table contains two additional
        # GDP values: current value and volume.
        # Do not interpret the volume as nominal GDP.

        special_growth = (
            table_id ==
            "7c0f9dccad09e210_page_9_1"
        )

        parsing_specs = (
            [
                ("gdp_value_previous_year", "MDH"),
                ("gdp_volume_current_year", "MDH")
            ] + specs
            if special_growth
            else specs
        )

        pending = []
        parsed_regions = set()

        for row_number, text in rows:

            result = identify_row(text)

            if result is None:
                continue

            (region_key, region), numeric_text = result

            if region_key in parsed_regions:
                raise ValueError("Repeated region")

            try:

                values = parse_values(
                    numeric_text,
                    tuple(parsing_specs)
                )

            except ValueError as exc:

                raise ValueError(
                    f"{exc}; region={region}; "
                    f"row={row_number}; "
                    f"raw={numeric_text}"
                ) from exc

            if special_growth:
                values = values[2:]

            for index, (
                (indicator, unit),
                year,
                (raw, value)
            ) in enumerate(zip(
                specs, years, values
            ), 1):

                if year < 2014:
                    continue

                pending.append({
                    "publisher": "HCP",
                    "indicator": indicator,
                    "geo_type": "region",
                    "region_key": region_key,
                    "region": region,
                    "year": year,
                    "publication_vintage": vintage,
                    "value": value,
                    "raw_value": raw,
                    "unit": unit,
                    "accounting_base": None,
                    "published_at": None,
                    "source_url": meta["source_url"],
                    "sha256": meta["sha256"],
                    "source_document": meta["document"],
                    "source_location": meta["location"],
                    "table_id": table_id,
                    "source_row": row_number,
                    "source_column": None,
                    "reconstructed_value_position": index,
                    "observation_type": "official_candidate",
                    "quality_status": "pending_semantic_review",
                    "extraction_method": "reconstructed_row"
                })

            parsed_regions.add(region_key)

        if len(parsed_regions) != 12:

            raise ValueError(
                f"Only {len(parsed_regions)} regions recovered; "
                f"missing={sorted(set(k for k, v in regions.values()) - parsed_regions)}"
            )

        observations.extend(pending)

        accepted.append({
            "table_id": table_id,
            "family": family,
            "vintage": vintage,
            "regions": len(parsed_regions),
            "observations": len(pending)
        })

    except Exception as exc:

        rejected.append({
            "table_id": table_id,
            "family": family,
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

pd.DataFrame(accepted).to_csv(
    REPORTS / "hcp_recovery_accepted.csv",
    index=False
)

pd.DataFrame(rejected).to_csv(
    REPORTS / "hcp_recovery_rejected.csv",
    index=False
)

print("\n===== HCP RECOVERY =====")

print("Input tables:", len(rejections))
print("Accepted tables:", len(accepted))
print("Rejected tables:", len(rejected))
print("Recovered observations:", len(df))

if not df.empty:

    df.to_parquet(
        OUTPUT / "hcp_recovered_observations.parquet",
        index=False
    )

    df.to_csv(
        OUTPUT / "hcp_recovered_observations.csv",
        index=False, encoding="utf-8-sig"
    )

    print("Years:", sorted(df["year"].unique()))
    print("Regions:", df["region_key"].nunique())

    print("\nBY INDICATOR:")
    print(df.groupby("indicator").size())

    print("\nTTA NOMINAL GDP:")

    print(df[
        df["region"].str.contains(
            "Tanger", case=False
        )
        & df["indicator"].eq("gdp_nominal")
    ][
        ["year", "publication_vintage", "value"]
    ].sort_values(
        ["year", "publication_vintage"]
    ).to_string(index=False))

if rejected:

    print("\nREJECTION REASONS:")

    print(
        pd.DataFrame(rejected)["reason"]
        .value_counts().to_string()
    )
