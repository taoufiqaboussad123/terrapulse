from pathlib import Path
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/anp"

OUTPUT.mkdir(parents=True, exist_ok=True)

inventory = pd.read_csv(
    REPORTS / "anp_page_inventory.csv"
)

def norm(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    ).replace("\u2212", "-")

PORTS = {
    "tanger": "TANGER_VILLE",
    "tanger ville": "TANGER_VILLE",
    "tanger-ville": "TANGER_VILLE",
    "al hoceima": "AL_HOCEIMA_PORT",
    "larache": "LARACHE_PORT",
    "m'diq": "MDIQ_PORT"
}

METRICS = {
    "croisiere": "cruise_passengers",
    "entree": "passenger_entries",
    "sortie": "passenger_exits"
}

observations = []
rejections = []

for _, source in inventory.iterrows():

    text = (
        BASE / source["text_file"]
    ).read_text(encoding="utf-8")

    normalized = norm(text)
    top = "\n".join(normalized.splitlines()[:12])

    if not (
        "passagers et croisieres" in top
        and "port (en pax)" in top
    ):
        continue

    year_match = re.search(
        r"port \(en pax\)\s+"
        r"(20\d{2})\s+(20\d{2})",
        normalized
    )

    if not year_match:
        continue

    years = list(map(int, year_match.groups()))

    if years[1] != years[0]+1:
        continue

    title = norm(source["title"])

    if "premier semestre" in top or "s1-2025" in title:

        month = 6
        aggregation = "ytd"

    elif "decembre" in title:

        month = 12
        aggregation = "annual"

    else:
        continue

    port = None

    for idx, raw in enumerate(
        normalized.splitlines(), 1
    ):

        parts = [
            p.strip()
            for p in re.split(r"\s{2,}", raw.strip())
            if p.strip()
        ]

        if not parts:
            continue

        label = parts[0]

        if label in PORTS:

            port = PORTS[label]
            indicator = "total_passengers_including_cruise"

        elif label in METRICS:

            if port is None:
                continue

            indicator = METRICS[label]

        else:

            # Reset the active port when another port
            # or a total appears.
            if len(parts) >= 3:
                port = None

            continue

        if len(parts) != 4:

            rejections.append({
                "sha256": source["sha256"],
                "page": source["source_page"],
                "line": idx,
                "raw": raw,
                "reason": "Unexpected field count"
            })

            continue

        if not all(
            re.fullmatch(
                r"\d+(?: \d{3})*", p
            )
            for p in parts[1:3]
        ):
            continue

        for year, value in zip(years, parts[1:3]):

            period = pd.Period(
                f"{year}-{month:02d}", freq="M"
            )

            observations.append({
                "publisher": "Agence Nationale des Ports",
                "geo_type": "port",
                "geo_code": port,
                "indicator": indicator,
                "period": str(period),
                "period_start": f"{year}-01-01",
                "period_end": str(period.end_time.date()),
                "aggregation": aggregation,
                "value": int(value.replace(" ", "")),
                "raw_value": value,
                "unit": "count",
                "publication_vintage": (
                    f"{years[1]}-{month:02d}"
                ),
                "sha256": source["sha256"],
                "source_url": source["source_url"],
                "source_page": source["source_page"],
                "source_line": idx,
                "published_at": None,
                "observation_type": "official_candidate",
                "quality_status": "pending_visual_review"
            })

df = pd.DataFrame(observations)

pd.DataFrame(
    rejections,
    columns=["sha256", "page", "line", "raw", "reason"]
).to_csv(
    REPORTS / "anp_v1_rejected.csv",
    index=False
)

if df.empty:
    raise RuntimeError("No ANP observations")

keys = [
    "geo_code", "indicator",
    "period_start", "period_end",
    "aggregation", "publication_vintage"
]

df.to_parquet(
    OUTPUT / "anp_v1_provenance.parquet",
    index=False
)

counts = df.groupby(keys)["value"].nunique()

conflicts = counts[
    counts > 1
].reset_index()[keys]

df = df.merge(
    conflicts.assign(conflict=True),
    on=keys, how="left"
)

df[df["conflict"].eq(True)].to_csv(
    REPORTS / "anp_v1_conflicts.csv",
    index=False
)

clean = df[
    ~df["conflict"].eq(True)
].drop_duplicates(keys).drop(columns="conflict")

clean.to_parquet(
    OUTPUT / "anp_v1_candidates.parquet",
    index=False
)

clean.to_csv(
    OUTPUT / "anp_v1_candidates.csv",
    index=False
)

print("\n===== ANP V1 =====")
print("Source observations:", len(df))
print("Unique observations:", len(clean))
print("Conflicting keys:", len(conflicts))
print("Duplicate keys:", clean.duplicated(keys).sum())

print(clean[
    ["geo_code", "indicator",
     "period", "aggregation", "value"]
].sort_values(
    ["geo_code", "period", "indicator"]
).to_string(index=False))

# Accounting check for complete passenger breakdowns.

panel = clean.pivot(
    index=[
        "geo_code", "period_start",
        "period_end", "publication_vintage"
    ],
    columns="indicator",
    values="value"
)

required = [
    "total_passengers_including_cruise",
    "cruise_passengers",
    "passenger_entries",
    "passenger_exits"
]

if set(required).issubset(panel.columns):

    complete = panel.dropna(
        subset=required
    ).copy()

    complete["gap"] = (
        complete[required[1:]].sum(axis=1)
        - complete[required[0]]
    )

    complete.to_csv(
        REPORTS / "anp_v1_passenger_checks.csv"
    )

    print("\nPASSENGER ACCOUNTING CHECK:")
    print(complete["gap"])
