from pathlib import Path
from pypdf import PdfReader
from datetime import datetime, timezone

import pandas as pd
import requests
import hashlib
import unicodedata
import re
import time

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/ompic/documents"
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/ompic/extracted"

for folder in [RAW, OUTPUT, REPORTS]:
    folder.mkdir(parents=True, exist_ok=True)

links = pd.read_csv(
    REPORTS / "ompic_complement_discovery.csv"
).fillna("")

def norm(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    )

selected = []

for _, row in links.iterrows():

    title = norm(row["title"])
    url = norm(row["url"])

    annual = re.search(
        r"rapport annuel (20\d{2})", title
    )

    if annual and 2014 <= int(annual.group(1)) <= 2025:
        selected.append(row.to_dict())

    elif any(x in url for x in [
        "jan24", "novembre%2023", "dec%2023"
    ]):
        selected.append(row.to_dict())

manifest = []
pages = []
review = []
errors = []

session = requests.Session()
session.headers["User-Agent"] = "TerrapulseAI-Research/0.1"

for row in selected:

    try:

        response = session.get(
            row["url"], timeout=(15, 120)
        )
        response.raise_for_status()

        content = response.content

        if not content.startswith(b"%PDF"):
            raise ValueError("Not a PDF")

        sha = hashlib.sha256(content).hexdigest()

        folder = RAW / sha
        folder.mkdir(parents=True, exist_ok=True)

        path = folder / "source.pdf"
        path.write_bytes(content)

        reader = PdfReader(path)

        manifest.append({
            "publisher": "OMPIC",
            "title": row["title"],
            "source_url": row["url"],
            "sha256": sha,
            "source_file": str(path.relative_to(BASE)),
            "pages": len(reader.pages),
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat()
        })

        count = 0

        for n, page in enumerate(reader.pages, 1):

            text = page.extract_text(
                extraction_mode="layout"
            ) or ""

            clean = norm(text)

            geo_match = (
                "tanger" in clean
                and "tetouan" in clean
            )

            metric_match = bool(re.search(
                r"immatriculation|creation|"
                r"personnes morales|personnes physiques|"
                r"registre du commerce",
                clean
            ))

            if not (geo_match and metric_match):
                continue

            count += 1

            output = OUTPUT / f"{sha}_p{n}.txt"
            output.write_text(text, encoding="utf-8")

            pages.append({
                "title": row["title"],
                "sha256": sha,
                "source_url": row["url"],
                "source_page": n,
                "text_file": str(output.relative_to(BASE))
            })

            review.append(
                "\n" + "="*100
                + f"\nTITLE: {row['title']}"
                + f"\nSHA256: {sha}"
                + f"\nURL: {row['url']}"
                + f"\nPAGE: {n}\n\n"
                + text
            )

        print("OK:", row["title"], "Pages:", count)

        time.sleep(1)

    except Exception as exc:

        errors.append({
            "title": row["title"],
            "url": row["url"],
            "error": str(exc)
        })

        print("FAIL:", row["title"], str(exc))

pd.DataFrame(manifest).to_csv(
    REPORTS / "ompic_annual_manifest.csv",
    index=False
)

pd.DataFrame(pages).to_csv(
    REPORTS / "ompic_annual_page_inventory.csv",
    index=False
)

pd.DataFrame(
    errors,
    columns=["title", "url", "error"]
).to_csv(
    REPORTS / "ompic_annual_errors.csv",
    index=False
)

(REPORTS / "ompic_annual_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== OMPIC COMPLEMENT ACQUISITION =====")
print("Requested documents:", len(selected))
print("Archived documents:", len(manifest))
print("Candidate pages:", len(pages))
print("Errors:", len(errors))
