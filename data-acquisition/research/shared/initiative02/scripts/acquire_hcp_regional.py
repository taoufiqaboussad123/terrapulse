from pathlib import Path
from urllib.parse import urljoin, urlparse
from datetime import datetime, timezone
from bs4 import BeautifulSoup

import hashlib
import json
import re
import time
import requests
import pandas as pd
from pypdf import PdfReader

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw" / "hcp" / "regional_accounts"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

ARCHIVES = [
    "https://www.hcp.ma/Comptes-regionaux_r209.html",
    "https://www.hcp.ma/region-tanger/Comptes-Regionaux_r16.html",
    "https://www.hcp.ma/region-meknes/Les-Comptes-Regionaux_a157.html",
]

DIRECT = [
    ("Comptes regionaux 2014",
     "https://www.hcp.ma/file/230300/"),
    ("Comptes regionaux 2024",
     "https://www.hcp.ma/region-tanger/attachment/2891718/"),
    ("Note comptes regionaux 2024",
     "https://www.hcp.ma/region-tanger/attachment/2891720/"),
]

session = requests.Session()
session.headers.update({
    "User-Agent": "TerrapulseAI-Research/0.1"
})

documents = {}
errors = []
visited = set()

def get(url):
    response = session.get(url, timeout=(15, 90))
    response.raise_for_status()

    if not (
        urlparse(response.url).hostname or ""
    ).endswith(".hcp.ma"):
        raise ValueError("Unexpected publisher domain")

    return response

def is_hcp(url):
    host = urlparse(url).hostname or ""
    return host == "hcp.ma" or host.endswith(".hcp.ma")

def is_document(url):
    path = urlparse(url).path.lower()
    return (
        "/attachment/" in path
        or "/file/" in path
        or path.endswith((".pdf", ".xlsx", ".xls", ".docx"))
    )

def relevant(text):
    text = text.lower()
    return bool(re.search(
        r"comptes.{0,20}r.gionaux|"
        r"produit int.rieur brut|"
        r"consommation finale des m.nages",
        text
    ))

def discover(url, depth=0):
    if url in visited or depth > 1:
        return

    visited.add(url)

    try:
        response = get(url)

        if response.content.startswith(b"%PDF"):
            documents[url] = "Regional accounts"
            return

        soup = BeautifulSoup(response.content, "lxml")

        for link in soup.find_all("a", href=True):
            href = urljoin(response.url, link["href"])
            title = link.get_text(" ", strip=True)

            if not is_hcp(href):
                continue

            if is_document(href):
                if relevant(title + " " + href) or (
                    depth == 1 and title
                ):
                    documents[href] = title

            elif relevant(title) and depth == 0:
                if re.search(r"20\d{2}", title + href):
                    time.sleep(0.5)
                    discover(href, depth + 1)

    except Exception as exc:
        errors.append({
            "url": url,
            "stage": "discovery",
            "error": str(exc)
        })

for url in ARCHIVES:
    print("DISCOVER:", url)
    discover(url)

for title, url in DIRECT:
    documents[url] = title

print("Candidate documents:", len(documents))

manifest = []
page_index = []

for url, title in documents.items():

    try:
        time.sleep(0.5)
        response = get(url)
        content = response.content

        if content.startswith(b"%PDF"):
            extension = ".pdf"
        elif content.startswith(b"PK"):
            from zipfile import ZipFile
            from io import BytesIO

            with ZipFile(BytesIO(content)) as archive:
                names = archive.namelist()

                if "xl/workbook.xml" in names:
                    extension = ".xlsx"
                elif "word/document.xml" in names:
                    extension = ".docx"
                else:
                    raise ValueError("Unknown ZIP document")
        elif content.startswith(
            bytes.fromhex("D0CF11E0A1B11AE1")
        ):
            extension = ".xls"
        else:
            raise ValueError("Response is not a supported document")

        sha256 = hashlib.sha256(content).hexdigest()
        directory = RAW / sha256
        directory.mkdir(exist_ok=True)

        path = directory / ("source" + extension)

        if not path.exists():
            path.write_bytes(content)

        record = {
            "publisher": "HCP",
            "title": title,
            "source_url": url,
            "resolved_url": response.url,
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "published_at": None,
            "sha256": sha256,
            "file": str(path.relative_to(BASE)),
            "bytes": len(content),
            "format": extension,
            "status": "downloaded_unqualified"
        }

        if extension == ".pdf":
            if True:

                doc = PdfReader(path); record["pages"] = len(doc.pages)

                for number, page in enumerate(doc.pages, 1):
                    text = page.extract_text() or ""

                    years = sorted(set(re.findall(
                        r"\b(?:19|20)\d{2}\b", text
                    )))

                    bases = sorted(set(re.findall(
                        r"base\s*[:=]?\s*(\d{4})",
                        text,
                        re.IGNORECASE
                    )))

                    page_index.append({
                        "sha256": sha256,
                        "page": number,
                        "years_detected": "|".join(years),
                        "bases_detected": "|".join(bases),
                        "contains_pib": bool(re.search(
                            r"\bPIB\b|produit int.rieur brut",
                            text, re.IGNORECASE
                        )),
                        "contains_tta": bool(re.search(
                            r"Tanger", text, re.IGNORECASE
                        )),
                        "text_length": len(text),
                        "text_preview": text[:500]
                    })

        manifest.append(record)
        print("OK:", title[:70], sha256[:12])

    except Exception as exc:
        errors.append({
            "url": url,
            "stage": "download_or_inspection",
            "error": str(exc)
        })
        print("FAIL:", url, str(exc))

with open(
    REPORTS / "hcp_regional_manifest.json",
    "w", encoding="utf-8"
) as file:
    json.dump(manifest, file, ensure_ascii=False, indent=2)

pd.DataFrame(manifest).to_csv(
    REPORTS / "hcp_regional_inventory.csv",
    index=False, encoding="utf-8-sig"
)

pd.DataFrame(page_index).to_csv(
    REPORTS / "hcp_regional_page_index.csv",
    index=False, encoding="utf-8-sig"
)

with open(
    REPORTS / "hcp_regional_errors.json",
    "w", encoding="utf-8"
) as file:
    json.dump(errors, file, ensure_ascii=False, indent=2)

print("\n===== ACQUISITION SUMMARY =====")
print("URLs acquired:", len(manifest))
print("Unique files:", len({r["sha256"] for r in manifest}))
print("PDF pages indexed:", len(page_index))
print("Errors:", len(errors))
print("Reports:", REPORTS)
