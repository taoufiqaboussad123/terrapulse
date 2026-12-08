from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote
from bs4 import BeautifulSoup
from collections import deque
from datetime import datetime, timezone

import requests
import pandas as pd
import hashlib
import json
import re
import time

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/onda/discovery"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)

SEEDS = [
    "https://www.onda.ma/en/Je-suis-Professionnel/Statistiques/Statistiques",
    "https://www.onda.ma/Je-suis-Professionnel/Statistiques/Statistiques"
]

DIRECT = [
    "https://www.onda.ma/content/download/17278/224104/version/1/fichier/CP%2Btrafic%2Bf%C3%A9vrier%2B24%2BVF.pdf",
    "https://www.onda.ma/content/download/17213/223653/version/1/fichier/CP%2Btrafic%2Bann%C3%A9e%2B2023.pdf"
]

session = requests.Session()

session.headers["User-Agent"] = (
    "TerrapulseAI-Research/0.1"
)

queue = deque(SEEDS)
visited = set()

documents = [
    {
        "title": unquote(url.split("/")[-1]),
        "url": url,
        "parent_url": None,
        "parent_sha256": None
    }
    for url in DIRECT
]

manifest = []
errors = []

def allowed(url):

    host = (urlparse(url).hostname or "").lower()

    return (
        host == "onda.ma"
        or host.endswith(".onda.ma")
    )

while queue and len(visited) < 60:

    url = queue.popleft()

    if url in visited:
        continue

    visited.add(url)

    try:

        response = session.get(
            url,
            timeout=(15, 90)
        )

        response.raise_for_status()

        if not allowed(response.url):
            raise ValueError("Unexpected redirect")

        content = response.content

        sha = hashlib.sha256(content).hexdigest()

        path = RAW / f"{sha}.html"

        path.write_bytes(content)

        manifest.append({
            "url": url,
            "resolved_url": response.url,
            "sha256": sha,
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "file": str(path.relative_to(BASE))
        })

        soup = BeautifulSoup(content, "lxml")

        count = 0

        for anchor in soup.find_all("a", href=True):

            href = urljoin(
                response.url,
                anchor["href"]
            ).split("#")[0]

            if not allowed(href):
                continue

            title = anchor.get_text(
                " ", strip=True
            )

            searchable = (
                title + " " + unquote(href)
            ).lower()

            if re.search(
                r"\.(pdf|xlsx?|csv)(?:$|\?)",
                href, re.I
            ):

                documents.append({
                    "title": title,
                    "url": href,
                    "parent_url": response.url,
                    "parent_sha256": sha
                })

                count += 1

            elif (
                "statistiques/statistiques"
                in searchable
                and (
                    "offset" in searchable
                    or "page=" in searchable
                    or title.isdigit()
                    or title.lower() in [
                        "suivant", "next"
                    ]
                )
            ):

                if href not in visited:
                    queue.append(href)

        print("OK:", url, "Documents:", count)

        time.sleep(1.5)

    except Exception as exc:

        errors.append({
            "url": url,
            "error": str(exc)
        })

        print("FAIL:", url, str(exc))

df = pd.DataFrame(documents).drop_duplicates("url")

df.to_csv(
    REPORTS / "onda_document_discovery.csv",
    index=False,
    encoding="utf-8-sig"
)

for name, data in [
    ("onda_discovery_manifest.json", manifest),
    ("onda_discovery_errors.json", errors)
]:

    (REPORTS / name).write_text(
        json.dumps(data, indent=2, ensure_ascii=False),
        encoding="utf-8"
    )

print("\n===== ONDA DISCOVERY =====")
print("Pages inspected:", len(visited))
print("Archived pages:", len(manifest))
print("Document links:", len(df))
print("Errors:", len(errors))

print(df[
    ["title", "url"]
].head(30).to_string(index=False))
