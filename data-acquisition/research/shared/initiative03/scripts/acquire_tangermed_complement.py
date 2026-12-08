from pathlib import Path
from datetime import datetime, timezone
from bs4 import BeautifulSoup
from pypdf import PdfReader
from io import BytesIO

import pandas as pd
import requests
import hashlib
import json
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"

RAW = BASE / "raw/tangermed"
OUTPUT = BASE / "staging/tangermed"
REPORTS = BASE / "reports"

for folder in [RAW, OUTPUT, REPORTS]:
    folder.mkdir(parents=True, exist_ok=True)

SOURCES = {
    2020: {
        "url": (
            "https://www.tangermed.ma/fr/"
            "chiffres-definitifs-du-bilan-portuaire-"
            "arretes-au-31-12-2020/"
        ),
        "published_at": "2021-01-25",
        "format": "html",
        "values": {
            "container_throughput": 5771221,
            "total_cargo": 81000000,
            "tir_trucks": 357331,
            "passengers": 701599,
            "new_vehicles": 358175,
            "ship_calls": 9702,
            "mega_ship_calls": 916,
            "dry_bulk": 303705,
            "liquid_bulk": 7968485
        }
    },
    2021: {
        "url": (
            "https://www.tangermed.ma/fr/"
            "bilan-de-lactivite-portuaire-en-2021/"
        ),
        "published_at": "2021-12-31",
        "format": "html",
        "values": {
            "container_throughput": 7173870,
            "total_cargo": 101054713,
            "tir_trucks": 407459,
            "passengers": 587320,
            "new_vehicles": 429509,
            "ship_calls": 10902,
            "mega_ship_calls": 929,
            "dry_bulk": 342804,
            "liquid_bulk": 8744900
        }
    },
    2023: {
        "url": (
            "https://www.tangermed.ma/wp-content/"
            "uploads/2024/10/Rapport-annuel-2023.pdf"
        ),
        "published_at": None,
        "format": "pdf",
        "values": {
            "container_throughput": 8617410,
            "total_cargo": 122000000,
            "tir_trucks": 477993,
            "passengers": 2700747,
            "new_vehicles": 578446,
            "ship_calls": 16900,
            "mega_ship_calls": 1113,
            "dry_bulk": 581042,
            "liquid_bulk": 9838157
        }
    }
}

UNITS = {
    "container_throughput": "TEU",
    "total_cargo": "tonnes",
    "tir_trucks": "count",
    "passengers": "count",
    "new_vehicles": "count",
    "ship_calls": "count",
    "mega_ship_calls": "count",
    "dry_bulk": "tonnes",
    "liquid_bulk": "tonnes"
}

def normalize(text):

    text = unicodedata.normalize("NFKC", text)

    return re.sub(r"\s+", " ", text).strip()

session = requests.Session()

session.headers["User-Agent"] = (
    "TerrapulseAI-Research/0.1"
)

observations = []
manifest = []
errors = []
verification = []

for year, config in SOURCES.items():

    try:

        response = session.get(
            config["url"],
            timeout=(15, 120)
        )

        response.raise_for_status()

        content = response.content

        if config["format"] == "pdf":

            if not content.startswith(b"%PDF"):
                raise ValueError("Expected PDF")

        sha = hashlib.sha256(content).hexdigest()

        folder = RAW / str(year) / sha

        folder.mkdir(
            parents=True, exist_ok=True
        )

        file = folder / (
            "source." + config["format"]
        )

        file.write_bytes(content)

        if config["format"] == "pdf":

            reader = PdfReader(BytesIO(content))

            pages = [
                (i, normalize(page.extract_text() or ""))
                for i, page in enumerate(
                    reader.pages, 1
                )
            ]

        else:

            soup = BeautifulSoup(content, "lxml")

            article = (
                soup.find("article")
                or soup.find("main")
                or soup.body
            )

            text = article.get_text(" ", strip=True)

            text = re.split(
                r"Partager cet article|Lire notre actualité",
                text,
                maxsplit=1,
                flags=re.I
            )[0]

            pages = [(None, normalize(text))]

        (folder / "extracted.txt").write_text(
            "\n\n".join(
                f"PAGE {page}\n{text}"
                for page, text in pages
            ),
            encoding="utf-8"
        )

        manifest.append({
            "reference_year": year,
            "publisher": "Tanger Med",
            "source_url": config["url"],
            "resolved_url": response.url,
            "sha256": sha,
            "published_at": config["published_at"],
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "file": str(file.relative_to(BASE))
        })

        for indicator, value in config["values"].items():

            precision = "as_published"

            if indicator == "total_cargo" and year in [2020, 2023]:

                pattern = (
                    rf"\b{value // 1000000}"
                    r"\s+millions?\b"
                )

                precision = "rounded_to_million_tonnes"

            else:

                grouped = f"{value:,}".replace(",", " ")

                pattern = (
                    r"(?<!\d)(?:"
                    + re.escape(grouped).replace(
                        r"\ ", r"\s*"
                    )
                    + r")(?!\d)"
                )

            if year == 2021 and indicator == "mega_ship_calls":
                precision = "approximate_as_published"

            matches = []

            for page, text in pages:

                match = re.search(
                    pattern, text, flags=re.I
                )

                if match:

                    matches.append({
                        "page": page,
                        "context": text[
                            max(0, match.start()-100):
                            match.end()+100
                        ]
                    })

            verification.append({
                "year": year,
                "indicator": indicator,
                "value": value,
                "matched_pages": len(matches),
                "status": (
                    "FOUND"
                    if matches
                    else "NOT_FOUND"
                )
            })

            if not matches:
                continue

            match = matches[0]

            observations.append({
                "publisher": "Tanger Med",
                "entity": "Tanger Med Port Complex",
                "geo_type": "port_complex",
                "geo_code": "TANGER_MED",
                "indicator": indicator,
                "year": year,
                "period_start": f"{year}-01-01",
                "period_end": f"{year}-12-31",
                "aggregation": "annual",
                "value": value,
                "unit": UNITS[indicator],
                "precision": precision,
                "source_url": config["url"],
                "source_page": match["page"],
                "sha256": sha,
                "published_at": config["published_at"],
                "source_context": match["context"],
                "observation_type": "official_candidate",
                "extraction_method": "manual_transcription_verified_text",
                "quality_status": "pending_semantic_review"
            })

        print("OK:", year)

    except Exception as exc:

        errors.append({
            "year": year,
            "error": str(exc)
        })

        print("FAIL:", year, str(exc))

(REPORTS / "tangermed_complement_manifest.json").write_text(
    json.dumps(manifest, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

(REPORTS / "tangermed_complement_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

pd.DataFrame(verification).to_csv(
    REPORTS / "tangermed_text_verification.csv",
    index=False
)

df = pd.DataFrame(observations)

if df.empty:
    raise RuntimeError("No verified port observations")

old = pd.read_parquet(
    PREVIOUS / "staging/tangermed"
    / "tangermed_observations_candidates.parquet"
)

keys = [
    "geo_code", "indicator",
    "period_start", "period_end", "aggregation"
]

assert not df.duplicated(keys).any()

comparison = df.merge(
    old[keys+["value"]].rename(
        columns={"value": "previous_value"}
    ),
    on=keys,
    how="left",
    indicator=True,
    validate="one_to_one"
)

delta = comparison[
    comparison["_merge"].eq("left_only")
].drop(columns=["_merge", "previous_value"])

delta.to_parquet(
    OUTPUT / "tangermed_complement_candidates.parquet",
    index=False
)

delta.to_csv(
    OUTPUT / "tangermed_complement_candidates.csv",
    index=False
)

comparison.to_csv(
    REPORTS / "tangermed_complement_comparison.csv",
    index=False
)

print("\n===== TANGER MED COMPLEMENT =====")
print("Archived sources:", len(manifest))
print("Expected observations:", 27)
print("Verified text observations:", len(df))
print("New observations:", len(delta))
print("Errors:", len(errors))
print("Duplicate keys:", delta.duplicated(keys).sum())

combined = pd.concat([old, delta], ignore_index=True)

print("\nCOMBINED PORT HISTORY:")

print(combined[
    combined["geo_type"].eq("port_complex")
].pivot_table(
    index="year",
    columns="indicator",
    values="value",
    aggfunc="first"
).to_string())
