from pathlib import Path
import pandas as pd
import re

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
OUTPUT = BASE / "staging/ompic"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = pd.read_csv(
    REPORTS / "ompic_annual_manifest.csv"
)

inventory = pd.read_csv(
    REPORTS / "ompic_annual_page_inventory.csv"
)

ANNUAL = [
    # year, vintage, PM, PP, source pages
    (2018, 2022, 5447, 14539, 27, 28),
    (2019, 2022, 5788, 11283, 27, 28),
    (2020, 2022, 6170, 4706, 27, 28),
    (2021, 2022, 8044, 4812, 27, 28),
    (2022, 2022, 7038, 6482, 27, 28),
    (2022, 2023, 7104, 6483, 21, 22),
    (2023, 2023, 7669, 6182, 21, 22)
]

YTD = [
    ("2023-12", "18642778", 7009, 5706, 3),
    ("2024-01", "da59e6ba", 692, 472, 3)
]

def get_source(prefix, page):

    selected = inventory[
        inventory["sha256"].str.startswith(prefix)
        & inventory["source_page"].eq(page)
    ]

    assert len(selected) == 1

    return selected.iloc[0]

def verify(source, value):

    text = (
        BASE / source["text_file"]
    ).read_text(encoding="utf-8")

    pattern = r"(?<!\d)" + r"[ \u00a0]*".join(
        str(value)
    ) + r"(?!\d)"

    assert re.search(pattern, text), (
        f"Value {value} not found in source"
    )

def emit(period, vintage, pm, pp,
         source_pm, source_pp, aggregation):

    verify(source_pm, pm)
    verify(source_pp, pp)

    period = pd.Period(period, freq="M")

    result = []

    for indicator, value, source in [
        ("new_legal_entities", pm, source_pm),
        ("new_natural_person_businesses", pp, source_pp),
        ("new_businesses_total", pm+pp, source_pm)
    ]:

        derived = indicator == "new_businesses_total"

        result.append({
            "publisher": "OMPIC",
            "geo_type": "region",
            "geography": "Tanger-Tetouan-Al Hoceima",
            "indicator": indicator,
            "period_start": f"{period.year}-01-01",
            "period_end": str(period.end_time.date()),
            "aggregation": aggregation,
            "value": value,
            "unit": "count",
            "publication_vintage": vintage,
            "source_url": source["source_url"],
            "sha256": source["sha256"],
            "source_page": source["source_page"],
            "secondary_source_page": (
                source_pp["source_page"]
                if derived else None
            ),
            "published_at": None,
            "observation_type": (
                "derived_candidate"
                if derived else "official_candidate"
            ),
            "derivation_method": (
                "legal_entities_plus_natural_persons"
                if derived else None
            ),
            "quality_status": "pending_semantic_review"
        })

    return result

annual = []

for year, vintage, pm, pp, p1, p2 in ANNUAL:

    selected = manifest[
        manifest["title"].eq(
            f"Rapport annuel {vintage}"
        )
    ]

    assert len(selected) == 1

    sha = selected.iloc[0]["sha256"]

    annual.extend(emit(
        f"{year}-12", str(vintage), pm, pp,
        get_source(sha, p1),
        get_source(sha, p2),
        "annual"
    ))

annual = pd.DataFrame(annual)

ytd = []

for period, sha, pm, pp, page in YTD:

    source = get_source(sha, page)

    ytd.extend(emit(
        period, period, pm, pp,
        source, source, "ytd"
    ))

ytd = pd.DataFrame(ytd)

old = pd.read_parquet(
    PREVIOUS / "staging/ompic_history"
    / "ompic_ytd_candidates.parquet"
)

keys = [
    "geo_type", "geography", "indicator",
    "period_start", "period_end",
    "aggregation", "unit"
]

assert not old.duplicated(keys).any()

comparison = ytd.merge(
    old[keys+["value"]].rename(
        columns={"value": "previous_value"}
    ),
    on=keys,
    how="left",
    indicator=True,
    validate="one_to_one"
)

comparison.to_csv(
    REPORTS / "ompic_complement_comparison.csv",
    index=False
)

delta = comparison[
    comparison["_merge"].eq("left_only")
].drop(columns=["_merge", "previous_value"])

combined = pd.concat(
    [old, delta],
    ignore_index=True
)

combined["period"] = pd.to_datetime(
    combined["period_end"]
).dt.to_period("M")

monthly = []

for indicator, group in combined.groupby("indicator"):

    lookup = group.set_index("period")

    for period, current in lookup.iterrows():

        if period.month == 1:

            previous_value = 0
            previous_sha = None

        elif period-1 in lookup.index:

            previous = lookup.loc[period-1]
            previous_value = previous["value"]
            previous_sha = previous["sha256"]

        else:
            continue

        value = current["value"] - previous_value

        if value < 0:
            continue

        monthly.append({
            "publisher": "OMPIC",
            "geo_type": "region",
            "geography": current["geography"],
            "indicator": indicator,
            "period": str(period),
            "aggregation": "monthly",
            "value": value,
            "unit": current["unit"],
            "current_source_sha256": current["sha256"],
            "previous_source_sha256": previous_sha,
            "current_ytd": current["value"],
            "previous_ytd": previous_value,
            "observation_type": "derived_candidate",
            "derivation_method": "consecutive_ytd_difference",
            "quality_status": "pending_semantic_review"
        })

monthly = pd.DataFrame(monthly)

old_monthly = pd.read_parquet(
    PREVIOUS / "staging/ompic_history"
    / "ompic_monthly_derived_candidates.parquet"
)

monthly_keys = [
    "geo_type", "geography", "indicator",
    "period", "aggregation", "unit"
]

monthly_comparison = monthly.merge(
    old_monthly[monthly_keys+["value"]].rename(
        columns={"value": "previous_value"}
    ),
    on=monthly_keys,
    how="left",
    indicator=True,
    validate="one_to_one"
)

monthly_delta = monthly_comparison[
    monthly_comparison["_merge"].eq("left_only")
].drop(columns=["_merge", "previous_value"])

monthly_comparison.to_csv(
    REPORTS / "ompic_monthly_comparison.csv",
    index=False
)

for name, df in [
    ("ompic_annual_candidates", annual),
    ("ompic_ytd_complement_candidates", delta),
    ("ompic_monthly_complement_candidates", monthly_delta)
]:

    df.to_parquet(
        OUTPUT / f"{name}.parquet",
        index=False
    )

    df.to_csv(
        OUTPUT / f"{name}.csv",
        index=False
    )

print("\n===== OMPIC FINAL COMPLEMENT =====")
print("Annual observations:", len(annual))
print("New YTD observations:", len(delta))
print("New monthly derived observations:", len(monthly_delta))

print("\nMONTHLY COMPLEMENT:")
print(monthly_delta[
    ["period", "indicator", "value"]
].to_string(index=False))

print("\nTOTAL NEW CANDIDATES:",
      len(annual)+len(delta)+len(monthly_delta))
