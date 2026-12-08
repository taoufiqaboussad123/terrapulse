from pathlib import Path
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/tourism"

OUTPUT.mkdir(parents=True, exist_ok=True)

inventory = pd.read_csv(
    REPORTS / "tourism_page_inventory.csv"
)

GEO = {
    "tanger": "TANGER",
    "tetouan": "TETOUAN",
    "al hoceima": "AL_HOCEIMA",
    "alhoceima": "AL_HOCEIMA",
    "chefchaouen": "CHEFCHAOUEN",
    "larache": "LARACHE",
    "m'diq-fnideq": "MDIQ_FNIDEQ",
    "mdiq-fnideq": "MDIQ_FNIDEQ",
    "asilah": "ASILAH",
    "assilah": "ASILAH"
}

def norm(text):

    text = "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    )

    return (
        text.replace("\u2019", "'")
        .replace("\u2212", "-")
        .replace("\u2013", "-")
        .replace("\u00a0", " ")
    )

def number(raw):

    raw = raw.strip()

    if raw in ["-", "", "—"]:
        return None

    return float(
        raw.replace(" ", "")
        .replace("%", "")
        .replace(",", ".")
    )

def fields(text):
    return [
        x.strip()
        for x in re.split(r"\s{2,}", text.strip())
        if x.strip()
    ]

NUM = r"[+-]?\d+(?: \d{3})*(?:[.,]\d+)?%?"

MONTHS = {
    1: "jan", 2: "fev", 3: "mar",
    4: "avr", 5: "mai", 6: "juin",
    7: "juil", 8: "aou", 9: "sep",
    10: "oct", 11: "nov", 12: "dec"
}

observations = []
rejections = []

def emit(source, line, geo, year, month,
         aggregation, indicator, raw,
         multiplier=1):

    value = number(raw)

    if value is None:
        return

    value *= multiplier

    if indicator == "hotel_occupancy_rate":
        if not 0 <= value <= 100:
            raise ValueError("Invalid occupancy")

    elif indicator == "average_stay_duration":
        if not 0 < value <= 365:
            raise ValueError("Invalid stay duration")

    elif value < 0:
        raise ValueError("Negative nights")

    unit = {
        "hotel_nights": "night",
        "hotel_occupancy_rate": "%",
        "average_stay_duration": "night"
    }[indicator]

    period = pd.Period(
        f"{year}-{month:02d}", freq="M"
    )

    observations.append({
        "publisher": "Observatoire du Tourisme",
        "geo_type": "tourism_destination",
        "geo_code": GEO[geo],
        "geography": geo,
        "indicator": indicator,
        "period": str(period),
        "period_start": (
            f"{year}-01-01"
            if aggregation == "ytd"
            else str(period.start_time.date())
        ),
        "period_end": str(period.end_time.date()),
        "aggregation": aggregation,
        "value": value,
        "raw_value": raw,
        "unit": unit,
        "precision": (
            "rounded_to_thousand"
            if multiplier == 1000
            else "as_published"
        ),
        "publication_vintage": source["period"],
        "source_document": source["source_document"],
        "source_page": source["source_page"],
        "source_line": line,
        "sha256": source["sha256"],
        "published_at": None,
        "source_url": None,
        "observation_type": "official_candidate",
        "quality_status": "pending_visual_review"
    })

targets = inventory[
    inventory["status"].eq("regional_candidate")
]

for _, source in targets.iterrows():

    year, month = map(
        int, source["period"].split("-")
    )

    text = (
        BASE / source["text_file"]
    ).read_text(encoding="utf-8")

    lines = text.splitlines()

    active = None
    current_header = ""

    for idx, original in enumerate(lines, 1):

        line = norm(original)

        # Historical tables: destination, nights,
        # occupancy and average stay duration.

        if "destination" in line:

            context = norm("\n".join(
                lines[max(0, idx-5):idx+5]
            ))

            if (
                "nuitees" in context
                and "occupation" in context
                and "duree moyenne" in context
            ):

                current_header = context

                dates = re.findall(
                    r"([a-z]+(?:[-.][a-z]+)?)"
                    r"[.\s-]+(20\d{2}|\d{2})(?!\d)",
                    norm("\n".join(
                        lines[idx-1:idx+4]
                    ))
                )

                years = []

                for label, y in dates:

                    if MONTHS[month] not in label:
                        continue

                    y = int(y)

                    if y < 100:
                        y += 2000

                    if 2010 <= y <= year and y not in years:
                        years.append(y)

                if len(years) == 3:

                    aggregation = (
                        "ytd"
                        if re.search(
                            r"janv?[-. ]+[a-z]{3,}",
                            current_header
                        )
                        else "monthly"
                    )

                    active = (
                        "historical", years,
                        aggregation, 1
                    )

                else:
                    active = None

            elif (
                "par destination" in norm(text)
                and year >= 2025
            ):

                top = norm("\n".join(lines[:16]))

                aggregation = (
                    "ytd"
                    if re.search(
                        r"janvier\s*[-a]\s*[a-z]+",
                        top
                    )
                    else "monthly"
                )

                if "nuitees" in top:

                    multiplier = (
                        1000
                        if re.search(
                            r"par destination\s*"
                            r"\(en milliers\)",
                            top
                        )
                        else 1
                    )

                    active = (
                        "nights", [year],
                        aggregation, multiplier
                    )

                elif "occupation" in top:

                    active = (
                        "occupancy", [year],
                        aggregation, 1
                    )

        parts = fields(line)

        if not parts:
            continue

        geo = parts[0]

        if geo not in GEO:
            continue

        before = len(observations)

        try:

            if active is None:
                raise ValueError(
                    "Header not confirmed"
                )

            layout, years, aggregation, mult = active

            vals = parts[1:]

            if layout == "historical":

                if len(vals) != 10:
                    raise ValueError(
                        f"Expected 10 fields, got {len(vals)}"
                    )

                if not all(
                    re.fullmatch(NUM, x)
                    for x in vals
                ):
                    raise ValueError(
                        "Unexpected numeric fields"
                    )

                for i, y in enumerate(years):

                    if y < 2019:
                        continue

                    for indicator, raw in [
                        ("hotel_nights", vals[i]),
                        ("hotel_occupancy_rate", vals[4+i]),
                        ("average_stay_duration", vals[7+i])
                    ]:

                        emit(
                            source, idx, geo, y, month,
                            aggregation, indicator, raw
                        )

            elif layout == "nights":

                if len(vals) < 3:
                    raise ValueError("Incomplete row")

                if not (
                    re.fullmatch(NUM, vals[0])
                    and re.fullmatch(NUM, vals[1])
                    and vals[1].endswith("%")
                    and vals[2].endswith("%")
                ):
                    raise ValueError(
                        "Unconfirmed nights layout"
                    )

                emit(
                    source, idx, geo, year, month,
                    aggregation, "hotel_nights",
                    vals[0], mult
                )

            elif layout == "occupancy":

                if not vals or not re.fullmatch(
                    r"\d+(?:[.,]\d+)?%", vals[0]
                ):
                    raise ValueError(
                        "Unconfirmed occupancy"
                    )

                emit(
                    source, idx, geo, year, month,
                    aggregation,
                    "hotel_occupancy_rate", vals[0]
                )

        except Exception as exc:

            del observations[before:]

            rejections.append({
                "period": source["period"],
                "sha256": source["sha256"],
                "source_page": source["source_page"],
                "source_line": idx,
                "raw_row": original,
                "reason": str(exc)
            })

df = pd.DataFrame(observations)

pd.DataFrame(rejections).to_csv(
    REPORTS / "tourism_v1_rejected.csv",
    index=False
)

print("\n===== TOURISM V1 =====")

print("Source rows:", len(df))
print("Rejected rows:", len(rejections))

if df.empty:
    raise RuntimeError("No tourism observations")

keys = [
    "geo_code", "indicator",
    "period_start", "period_end",
    "aggregation", "publication_vintage"
]

df.to_parquet(
    OUTPUT / "tourism_v1_provenance.parquet",
    index=False
)

conflict_counts = df.groupby(keys)["value"].nunique()

conflicts = conflict_counts[
    conflict_counts > 1
].reset_index()[keys]

df = df.merge(
    conflicts.assign(conflict=True),
    on=keys, how="left"
)

df[df["conflict"].eq(True)].to_csv(
    REPORTS / "tourism_v1_conflicts.csv",
    index=False
)

clean = df[
    ~df["conflict"].eq(True)
].drop_duplicates(keys).drop(columns="conflict")

clean.to_parquet(
    OUTPUT / "tourism_v1_candidates.parquet",
    index=False
)

clean.to_csv(
    OUTPUT / "tourism_v1_candidates.csv",
    index=False
)

print("Unique observations:", len(clean))
print("Conflicting keys:", len(conflicts))
print("Destinations:", clean["geo_code"].nunique())
print("Duplicate keys:", clean.duplicated(keys).sum())

print("\nBY INDICATOR AND AGGREGATION:")

print(
    clean.groupby(
        ["indicator", "aggregation"]
    ).size()
)

print("\nBY DESTINATION:")
print(clean["geo_code"].value_counts())

print("\nMONTHLY COVERAGE:")

print(
    clean[clean["aggregation"].eq("monthly")]
    .groupby(["geo_code", "indicator"])
    ["period"].nunique()
)

print("\nTANGER SEPTEMBER 2026:")

print(
    clean[
        clean["geo_code"].eq("TANGER")
        & clean["period"].eq("2026-09")
    ][
        ["indicator", "aggregation", "value", "precision"]
    ].to_string(index=False)
)
