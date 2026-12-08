from pathlib import Path
import pandas as pd
import unicodedata
import re

BASE = Path(__file__).resolve().parents[1]
STAGING = BASE / "staging" / "hcp_regional"
REPORTS = BASE / "reports"

tables = pd.read_csv(
    STAGING / "table_inventory.csv",
    keep_default_na=False
)

cells = pd.read_csv(
    STAGING / "raw_table_cells.csv",
    dtype={"raw_value": str},
    keep_default_na=False
)

def normalize(text):
    text = unicodedata.normalize(
        "NFKD", str(text).lower()
    )
    return "".join(
        c for c in text
        if not unicodedata.combining(c)
    )

REGIONS = [
    "tanger",
    "oriental",
    "fes",
    "rabat",
    "beni mellal",
    "casablanca",
    "marrakech",
    "draa",
    "souss",
    "guelmim",
    "laayoune",
    "dakhla"
]

KEYWORDS = {
    "produit interieur brut": 5,
    "pib": 4,
    "valeur ajoutee": 5,
    "consommation finale": 5,
    "dpcm": 4,
    "dcfm": 4,
    "prix courants": 4,
    "prix constants": 4,
    "volume": 3,
    "croissance": 3,
    "habitant": 3,
    "primaire": 2,
    "secondaire": 2,
    "tertiaire": 2
}

groups = {
    key: group
    for key, group in cells.groupby("table_id")
}

results = []

for _, table in tables.iterrows():

    table_id = table["table_id"]

    if table_id not in groups:
        continue

    group = groups[table_id]

    raw_text = normalize(
        " ".join(group["raw_value"])
    )

    context = normalize(table["context"])

    regions = [
        region for region in REGIONS
        if region in raw_text
    ]

    keywords = [
        word for word in KEYWORDS
        if word in raw_text or word in context
    ]

    score = sum(KEYWORDS[w] for w in keywords)
    score += 5 * len(regions)

    if table["rows"] >= 10:
        score += 10

    if table["columns"] >= 3:
        score += 5

    if table["columns"] == 1:
        score -= 15

    if table["rows"] < 3:
        score -= 10

    if "tanger" in raw_text:
        score += 10

    result = table.to_dict()

    result.update({
        "score": score,
        "regions_detected": len(regions),
        "region_names": "|".join(regions),
        "economic_keywords": "|".join(keywords),
        "contains_tta_in_cells": "tanger" in raw_text
    })

    results.append(result)

ranked = pd.DataFrame(results)

ranked = ranked.sort_values(
    ["score", "regions_detected"],
    ascending=False
)

ranked.to_csv(
    REPORTS / "hcp_ranked_tables.csv",
    index=False,
    encoding="utf-8-sig"
)

selected = ranked[
    (ranked["regions_detected"] >= 5)
    & (ranked["rows"] >= 8)
    & (ranked["columns"] >= 3)
].copy()

selected.to_csv(
    REPORTS / "hcp_selected_tables.csv",
    index=False,
    encoding="utf-8-sig"
)

with open(
    REPORTS / "hcp_tables_review.txt",
    "w",
    encoding="utf-8"
) as report:

    for _, table in selected.iterrows():

        report.write("\n" + "=" * 100 + "\n")

        for field in [
            "table_id",
            "document",
            "location",
            "score",
            "years_detected",
            "economic_keywords",
            "context"
        ]:
            report.write(
                f"{field}: {table[field]}\n"
            )

        matrix = groups[table["table_id"]].pivot(
            index="row_number",
            columns="column_number",
            values="raw_value"
        ).fillna("")

        report.write(
            matrix.to_string(index=True)
        )

        report.write("\n")

print("\n===== TABLE SELECTION =====")
print("Total tables:", len(ranked))
print("Selected tables:", len(selected))

print("\nTOP 25:")
print(
    ranked[
        [
            "table_id",
            "rows",
            "columns",
            "regions_detected",
            "score"
        ]
    ].head(25).to_string(index=False)
)

print("\nReports:", REPORTS)
