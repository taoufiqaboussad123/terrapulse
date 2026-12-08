from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlparse
from pypdf import PdfReader

import requests
import pandas as pd
import hashlib
import unicodedata
import json
import time
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/anp"
OUTPUT = BASE / "staging/anp"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)

links = pd.read_csv(
    REPORTS / "anp_document_discovery.csv"
)

links = links[
    links["document_candidate"].astype(str)
    .str.lower().eq("true")
].drop_duplicates("url")

session = requests.Session()

session.headers["User-Agent"] = (
    "TerrapulseAI-Research/0.1"
)

def normalize(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

def allowed(url):

    host = (urlparse(url).hostname or "").lower()

    return (
        host == "anp.org.ma"
        or host.endswith(".anp.org.ma")
    )

PORTS = [
    "tanger",
    "tanger ville",
    "larache",
    "al hoceima",
    "alhoceima",
    "al-hoceima",
    "mdiq",
    "m'diq"
]

manifest_path = REPORTS / "anp_document_manifest.json"

manifest = (
    json.loads(
        manifest_path.read_text(encoding="utf-8")
    )
    if manifest_path.exists()
    else []
)

known = {
    r["source_url"]: r for r in manifest
}

errors = []
pages = []
review = []
seen = set()

for _, row in links.iterrows():

    url = row["url"]

    try:

        if url in known:

            record = known[url]

            path = BASE / record["file"]

            content = path.read_bytes()

            sha = hashlib.sha256(content).hexdigest()

            assert sha == record["sha256"]

        else:

            if not allowed(url):
                raise ValueError("Unexpected source domain")

            response = session.get(
                url, timeout=(15, 120)
            )

            response.raise_for_status()

            if not allowed(response.url):
                raise ValueError("Unexpected redirect")

            content = response.content

            if not content.startswith(b"%PDF"):
                raise ValueError("Response is not PDF")

            sha = hashlib.sha256(content).hexdigest()

            folder = RAW / "documents" / sha

            folder.mkdir(
                parents=True, exist_ok=True
            )

            path = folder / "source.pdf"

            path.write_bytes(content)

            record = {
                "publisher": "Agence Nationale des Ports",
                "title": row["title"],
                "source_url": url,
                "resolved_url": response.url,
                "sha256": sha,
                "file": str(path.relative_to(BASE)),
                "bytes": len(content),
                "retrieved_at": datetime.now(
                    timezone.utc
                ).isoformat(),
                "published_at": None
            }

            manifest.append(record)
            known[url] = record

            tmp = manifest_path.with_suffix(".tmp")

            tmp.write_text(
                json.dumps(
                    manifest,
                    indent=2,
                    ensure_ascii=False
                ),
                encoding="utf-8"
            )

            tmp.replace(manifest_path)

            time.sleep(1.5)

        if sha in seen:
            continue

        reader = PdfReader(path)

        seen.add(sha)

        folder = OUTPUT / "extracted" / sha

        folder.mkdir(
            parents=True, exist_ok=True
        )

        matched_pages = 0

        for page_number, page in enumerate(
            reader.pages, 1
        ):

            text = page.extract_text(
                extraction_mode="layout"
            ) or ""

            clean = normalize(text)

            matches = [
                name for name in PORTS
                if re.search(
                    r"\b" + re.escape(name) + r"\b",
                    clean
                )
            ]

            chars = len(
                re.sub(r"\s+", "", text)
            )

            status = (
                "ocr_required"
                if chars < 150
                else "regional_candidate"
                if matches
                else "no_regional_match"
            )

            filename = (
                folder / f"page_{page_number:02d}.txt"
            )

            filename.write_text(
                text, encoding="utf-8"
            )

            pages.append({
                "title": row["title"],
                "sha256": sha,
                "source_url": url,
                "source_page": page_number,
                "characters": chars,
                "port_matches": "|".join(matches),
                "status": status,
                "text_file": str(
                    filename.relative_to(BASE)
                )
            })

            if status == "regional_candidate":

                matched_pages += 1

                review.append(
                    "\n" + "="*100
                    + f"\nTITLE: {row['title']}"
                    + f"\nURL: {url}"
                    + f"\nSHA256: {sha}"
                    + f"\nPAGE: {page_number}"
                    + "\n\n" + text
                )

        print(
            "OK:", row["title"],
            "Regional pages:", matched_pages
        )

    except Exception as exc:

        errors.append({
            "title": row["title"],
            "source_url": url,
            "error": str(exc)
        })

        print("FAIL:", row["title"], str(exc))

df = pd.DataFrame(pages)

pd.DataFrame(manifest).to_csv(
    REPORTS / "anp_document_inventory.csv",
    index=False
)

df.to_csv(
    REPORTS / "anp_page_inventory.csv",
    index=False
)

(REPORTS / "anp_acquisition_errors.json").write_text(
    json.dumps(errors, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

(REPORTS / "anp_text_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== ANP HISTORICAL ACQUISITION =====")
print("Requested documents:", len(links))
print("Archived URLs:", len(known))
print("Unique archived documents:", len({
    r["sha256"] for r in manifest
}))
print("Documents inspected:", len(seen))
print("Pages:", len(df))
print("Errors:", len(errors))

if not df.empty:

    print("\nPAGE STATUS:")
    print(df["status"].value_counts())

    print(
        "Regional documents:",
        df[df["status"].eq("regional_candidate")]
        ["sha256"].nunique()
    )
