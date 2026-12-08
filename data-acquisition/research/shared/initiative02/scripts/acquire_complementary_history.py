from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote
from datetime import datetime, timezone
from bs4 import BeautifulSoup
from pypdf import PdfReader
from io import BytesIO

import requests
import pandas as pd
import hashlib
import json
import time
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/complementary_history"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)

links = pd.read_csv(
    REPORTS / "complementary_source_links.csv",
    keep_default_na=False
)

session = requests.Session()
session.headers["User-Agent"] = "TerrapulseAI-Research/0.1"

def domain_allowed(publisher, url):

    host = (urlparse(url).hostname or "").lower()

    domains = {
        "ancfcc": ["ancfcc.gov.ma"],
        "bam": ["bkam.ma"],
        "ompic": ["ompic.ma", "barometreompic.ma"],
        "tourism": ["observatoiredutourisme.ma"]
    }

    return any(
        host == domain or host.endswith("." + domain)
        for domain in domains[publisher]
    )

def is_document(url):

    path = unquote(urlparse(url).path).lower()

    return (
        path.endswith((".pdf", ".xlsx", ".xls", ".csv"))
        or "/content/download/" in path
    )

def fetch(url, publisher):

    response = session.get(url, timeout=(15, 90))
    response.raise_for_status()

    if not domain_allowed(publisher, response.url):
        raise ValueError("Unexpected redirect domain")

    return response

# Direct IPAI documents.

ipai = links[
    links["publisher"].eq("ancfcc")
    & links["url"].str.contains(
        r"\.pdf(?:$|\?)",
        case=False, regex=True
    )
]

candidates = {}

for _, row in ipai.iterrows():

    candidates[row["url"]] = {
        "publisher": "ancfcc",
        "family": "ipai",
        "parent_url": row["parent_url"],
        "title": row["title"]
    }

# Selected archive pages.

PAGES = {
    "bam_localities": (
        "bam",
        "Ventilation-par-localites-des-guichets"
    ),
    "bam_banking_areas": (
        "bam",
        "Repartition-des-guichets-des-depots"
    ),
    "ompic_monthly": (
        "ompic",
        "bulletin-mensuel-de-la-propriete"
    ),
    "tourism_dashboard": (
        "tourism",
        "/tableaux-de-bord-nationaux/"
    ),
    "tourism_hotels": (
        "tourism",
        "/rapports-des-performances-hotelieres/"
    ),
    "tourism_annual": (
        "tourism",
        "/tourisme-en-chiffres/"
    )
}

archive_pages = []
discovered_links = []
errors = []

for family, (publisher, pattern) in PAGES.items():

    subset = links[
        links["publisher"].eq(publisher)
        & links["url"].str.contains(
            pattern, case=False, regex=False
        )
    ]

    for url in subset["url"].unique():

        try:

            response = fetch(url, publisher)

            content = response.content
            sha = hashlib.sha256(content).hexdigest()

            folder = RAW / publisher / "pages" / sha
            folder.mkdir(parents=True, exist_ok=True)

            path = folder / "source.html"
            path.write_bytes(content)

            archive_pages.append({
                "publisher": publisher,
                "family": family,
                "source_url": url,
                "sha256": sha,
                "file": str(path.relative_to(BASE))
            })

            soup = BeautifulSoup(content, "lxml")

            count = 0

            for anchor in soup.find_all("a", href=True):

                href = urljoin(
                    response.url,
                    anchor["href"]
                )

                if not domain_allowed(publisher, href):
                    continue

                title = anchor.get_text(" ", strip=True)

                if is_document(href):

                    candidates[href] = {
                        "publisher": publisher,
                        "family": family,
                        "parent_url": url,
                        "title": title
                    }

                    count += 1

                elif (
                    "/publication/" in href
                    or re.search(
                        r"page[=/]\d+",
                        href
                    )
                ):

                    discovered_links.append({
                        "publisher": publisher,
                        "family": family,
                        "title": title,
                        "url": href,
                        "parent_url": url
                    })

            print("PAGE OK:", family, "Documents:", count)

        except Exception as exc:

            errors.append({
                "stage": "discovery",
                "family": family,
                "url": url,
                "error": str(exc)
            })

            print("PAGE FAIL:", family, str(exc))

        time.sleep(1.5)

queue = pd.DataFrame([
    {"url": url, **metadata}
    for url, metadata in candidates.items()
])

queue.to_csv(
    REPORTS / "historical_document_queue.csv",
    index=False, encoding="utf-8-sig"
)

pd.DataFrame(discovered_links).drop_duplicates().to_csv(
    REPORTS / "historical_followup_links.csv",
    index=False, encoding="utf-8-sig"
)

manifest_path = REPORTS / "historical_document_manifest.json"

manifest = (
    json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest_path.exists()
    else []
)

known = {
    record["source_url"]: record
    for record in manifest
}

# Limit each family to 80 documents per execution.

for family, group in queue.groupby("family"):

    pending = [
        row for _, row in group.iterrows()
        if row["url"] not in known
    ]

    for row in pending[:80]:

        url = row["url"]
        publisher = row["publisher"]

        try:

            response = fetch(url, publisher)

            content = response.content

            if content.startswith(b"%PDF"):
                extension = ".pdf"

            elif content.startswith(b"PK"):
                extension = ".xlsx"

            elif content.startswith(bytes.fromhex(
                "D0CF11E0A1B11AE1"
            )):
                extension = ".ole"

            elif (
                "csv" in response.headers.get(
                    "Content-Type", ""
                ).lower()
            ):
                extension = ".csv"

            else:
                raise ValueError("Unrecognized document format")

            sha = hashlib.sha256(content).hexdigest()

            folder = RAW / publisher / family / sha
            folder.mkdir(parents=True, exist_ok=True)

            path = folder / ("source" + extension)
            path.write_bytes(content)

            record = {
                "publisher": publisher,
                "family": family,
                "title": row["title"],
                "source_url": url,
                "parent_url": row["parent_url"],
                "resolved_url": response.url,
                "sha256": sha,
                "bytes": len(content),
                "format": extension,
                "file": str(path.relative_to(BASE)),
                "published_at": None,
                "retrieved_at": datetime.now(
                    timezone.utc
                ).isoformat(),
                "quality_status": "pending_review"
            }

            if extension == ".pdf":

                try:

                    reader = PdfReader(BytesIO(content))

                    text = "\n".join(
                        f"\n===== PAGE {i+1} =====\n"
                        + (page.extract_text() or "")
                        for i, page in enumerate(reader.pages)
                    )

                    text_path = folder / "extracted.txt"

                    text_path.write_text(
                        text, encoding="utf-8"
                    )

                    record.update({
                        "pages": len(reader.pages),
                        "text_length": len(text),
                        "contains_tanger": "tanger" in text.lower(),
                        "text_file": str(
                            text_path.relative_to(BASE)
                        )
                    })

                except Exception as exc:

                    record["extraction_error"] = str(exc)

            manifest.append(record)
            known[url] = record

            print(
                "OK:", family,
                len(content), "bytes"
            )

        except Exception as exc:

            errors.append({
                "stage": "download",
                "family": family,
                "url": url,
                "error": str(exc)
            })

            print("FAIL:", family, str(exc))

        finally:

            tmp = manifest_path.with_suffix(".tmp")

            tmp.write_text(
                json.dumps(
                    manifest, indent=2,
                    ensure_ascii=False
                ),
                encoding="utf-8"
            )

            tmp.replace(manifest_path)

        time.sleep(1.5)

df = pd.DataFrame(manifest)

df.to_csv(
    REPORTS / "historical_document_inventory.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "historical_archive_pages.json").write_text(
    json.dumps(archive_pages, indent=2),
    encoding="utf-8"
)

(REPORTS / "historical_acquisition_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== HISTORICAL ACQUISITION =====")
print("Candidate documents:", len(queue))
print("Archived URLs:", len(df))
print("Errors:", len(errors))

if not df.empty:

    print("Unique documents:", df["sha256"].nunique())

    print("\nBY FAMILY:")
    print(df.groupby("family").agg(
        archived=("source_url", "size"),
        unique_documents=("sha256", "nunique")
    ))

print("Follow-up links:", len(discovered_links))
