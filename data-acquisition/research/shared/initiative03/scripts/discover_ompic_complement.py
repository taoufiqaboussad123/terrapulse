from pathlib import Path
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup

import pandas as pd
import requests
import hashlib
import re

BASE = Path(__file__).resolve().parents[1]

RAW = BASE / "raw/ompic/discovery"
REPORTS = BASE / "reports"

RAW.mkdir(parents=True, exist_ok=True)

URLS = [
    "https://www.ompic.ma/fr/ompic/bulletin-mensuel-de-la-propriete-industrielle-et-commerciale",
    "https://www.ompic.ma/fr/rapport-dactivites"
]

records = []

for url in URLS:

    response = requests.get(
        url,
        timeout=(15, 90),
        headers={
            "User-Agent": "TerrapulseAI-Research/0.1"
        }
    )

    response.raise_for_status()

    content = response.content

    sha = hashlib.sha256(content).hexdigest()

    (RAW / f"{sha}.html").write_bytes(content)

    soup = BeautifulSoup(content, "lxml")

    for anchor in soup.find_all("a", href=True):

        href = urljoin(
            response.url, anchor["href"]
        )

        host = urlparse(href).hostname or ""

        if not (
            host == "ompic.ma"
            or host.endswith(".ompic.ma")
        ):
            continue

        title = anchor.get_text(" ", strip=True)

        if not re.search(
            r"\.pdf(?:$|\?)",
            href, re.I
        ):
            continue

        records.append({
            "title": title,
            "url": href,
            "parent_url": url,
            "parent_sha256": sha
        })

df = pd.DataFrame(records).drop_duplicates("url")

df.to_csv(
    REPORTS / "ompic_complement_discovery.csv",
    index=False,
    encoding="utf-8-sig"
)

print("\n===== OMPIC DISCOVERY =====")
print("Document links:", len(df))

print(df[
    ["title", "url"]
].to_string(index=False))
