from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote
from datetime import datetime, timezone
from bs4 import BeautifulSoup

import requests
import pandas as pd
import hashlib
import json
import unicodedata
import time

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/source_discovery"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

SOURCES = [
    (
        "tangermed",
        "https://www.tangermed.ma/fr/"
    ),
    (
        "onda",
        "https://www.onda.ma/en/Je-suis-Professionnel/"
        "Statistiques/Statistiques"
    ),
    (
        "anp",
        "https://www.anp.org.ma/"
    ),
    (
        "ompic",
        "https://www.ompic.ma/"
    ),
    (
        "tourism",
        "https://www.observatoiredutourisme.ma/"
    ),
    (
        "bam",
        "https://www.bkam.ma/"
    ),
    (
        "ancfcc",
        "https://www.ancfcc.gov.ma/IndicePrixImmobiliers/"
    )
]

KEYWORDS = [
    "statistique", "statistics",
    "trafic", "traffic", "bilan",
    "rapport", "report", "barometre",
    "conjoncture", "publication",
    "indicateur", "bulletin",
    "chiffres", "financiere",
    "creation", "entreprise",
    "tourisme", "nuitees",
    "immobilier", "ipai",
    "depots", "credits", "guichets",
    "activite", "annual"
]

def normalize(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

session = requests.Session()

session.headers["User-Agent"] = (
    "TerrapulseAI-Research/0.1"
)

records = []
manifest = []
errors = []

for publisher, url in SOURCES:

    try:

        response = session.get(
            url, timeout=(10, 45)
        )

        response.raise_for_status()

        content = response.content
        sha = hashlib.sha256(content).hexdigest()

        folder = RAW / publisher / sha
        folder.mkdir(parents=True, exist_ok=True)

        path = folder / "landing.html"
        path.write_bytes(content)

        soup = BeautifulSoup(content, "lxml")

        manifest.append({
            "publisher": publisher,
            "source_url": url,
            "resolved_url": response.url,
            "sha256": sha,
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "file": str(path.relative_to(BASE))
        })

        count = 0

        for link in soup.find_all("a", href=True):

            href = urljoin(
                response.url,
                link["href"]
            )

            parsed = urlparse(href)

            if parsed.scheme not in ["http", "https"]:
                continue

            title = link.get_text(" ", strip=True)

            search = normalize(
                title + " " + unquote(href)
            )

            matches = [
                k for k in KEYWORDS
                if k in search
            ]

            document = parsed.path.lower().endswith(
                (".pdf", ".xls", ".xlsx", ".csv", ".zip")
            )

            if not matches and not document:
                continue

            records.append({
                "publisher": publisher,
                "parent_url": response.url,
                "title": title,
                "url": href,
                "document_candidate": document,
                "keywords": "|".join(matches),
                "relevance_score": len(matches),
                "parent_sha256": sha,
                "quality_status": "pending_review"
            })

            count += 1

        print("OK:", publisher, "Links:", count)

    except Exception as exc:

        errors.append({
            "publisher": publisher,
            "url": url,
            "error": str(exc)
        })

        print("FAIL:", publisher, str(exc))

    time.sleep(2)

df = pd.DataFrame(records)

if not df.empty:

    df = df.drop_duplicates([
        "publisher", "url"
    ])

    df = df.sort_values(
        ["publisher", "relevance_score"],
        ascending=[True, False]
    )

    df.to_csv(
        REPORTS / "complementary_source_links.csv",
        index=False, encoding="utf-8-sig"
    )

    print("\nLINKS BY PUBLISHER:")
    print(df.groupby("publisher").size())

(REPORTS / "complementary_source_manifest.json").write_text(
    json.dumps(manifest, indent=2),
    encoding="utf-8"
)

(REPORTS / "complementary_source_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== SOURCE DISCOVERY =====")
print("Requested portals:", len(SOURCES))
print("Archived portals:", len(manifest))
print("Candidate links:", len(df))
print("Errors:", len(errors))
