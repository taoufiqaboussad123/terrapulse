from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote
from bs4 import BeautifulSoup
from datetime import datetime, timezone

import requests
import pandas as pd
import hashlib
import json
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/anp"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)

URLS = [
    "https://www.anp.org.ma/fra/Statistiques/Forms/AllItems.aspx",
    "https://anp.org.ma/fr/services/statistiques",
    "https://www.anp.org.ma/fr/services/rapportsannuels"
]

session = requests.Session()
session.headers["User-Agent"] = "TerrapulseAI-Research/0.1"

records = []
manifest = []
errors = []

for url in URLS:

    try:

        response = session.get(url, timeout=(15, 90))
        response.raise_for_status()

        content = response.content
        sha = hashlib.sha256(content).hexdigest()

        folder = RAW / "discovery" / sha
        folder.mkdir(parents=True, exist_ok=True)

        path = folder / "source.html"
        path.write_bytes(content)

        soup = BeautifulSoup(content, "lxml")

        manifest.append({
            "source_url": url,
            "resolved_url": response.url,
            "sha256": sha,
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "file": str(path.relative_to(BASE))
        })

        count = 0

        for anchor in soup.find_all("a", href=True):

            href = urljoin(
                response.url,
                anchor["href"]
            )

            host = urlparse(href).hostname or ""

            if not (
                host == "anp.org.ma"
                or host.endswith(".anp.org.ma")
            ):
                continue

            title = anchor.get_text(" ", strip=True)

            searchable = (
                title + " " + unquote(href)
            ).lower()

            if not re.search(
                r"\.pdf|\.xlsx?|statistique|trafic|"
                r"rapport|allitems|portnet",
                searchable
            ):
                continue

            records.append({
                "title": title,
                "url": href,
                "parent_url": response.url,
                "parent_sha256": sha,
                "document_candidate": bool(
                    re.search(
                        r"\.(pdf|xlsx?|csv)(?:$|\?)",
                        href,
                        re.I
                    )
                )
            })

            count += 1

        print("OK:", url, "Links:", count)

    except Exception as exc:

        errors.append({
            "url": url,
            "error": str(exc)
        })

        print("FAIL:", url, str(exc))

df = pd.DataFrame(
    records,
    columns=[
        "title", "url", "parent_url",
        "parent_sha256", "document_candidate"
    ]
).drop_duplicates("url")

df.to_csv(
    REPORTS / "anp_document_discovery.csv",
    index=False,
    encoding="utf-8-sig"
)

(REPORTS / "anp_discovery_manifest.json").write_text(
    json.dumps(manifest, indent=2),
    encoding="utf-8"
)

(REPORTS / "anp_discovery_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== ANP DISCOVERY =====")
print("Archived pages:", len(manifest))
print("Candidate links:", len(df))
print("Direct documents:", df["document_candidate"].sum())
print("Errors:", len(errors))

print(df[df["document_candidate"]][
    ["title", "url"]
].head(20).to_string(index=False))
