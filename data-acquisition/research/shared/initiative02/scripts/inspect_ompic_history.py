from pathlib import Path
from pypdf import PdfReader
import pandas as pd
import json
import hashlib
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"

manifest = json.loads(
    (REPORTS / "historical_document_manifest.json")
    .read_text(encoding="utf-8")
)

def normalize(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

records = []
review = []
seen = set()
errors = []

for source in manifest:

    if source["family"] != "ompic_monthly":
        continue

    sha = source["sha256"]

    if sha in seen:
        continue

    seen.add(sha)

    if source["format"] != ".pdf":
        continue

    try:

        path = BASE / source["file"]

        assert hashlib.sha256(
            path.read_bytes()
        ).hexdigest() == sha

        reader = PdfReader(path)

        for i, page in enumerate(reader.pages, 1):

            text = page.extract_text(
                extraction_mode="layout"
            ) or ""

            clean = normalize(text)

            region_match = bool(re.search(
                r"tanger.{0,30}tetouan",
                clean
            ))

            creation_match = bool(re.search(
                r"creation|immatriculation",
                clean
            ))

            if not (region_match or i == 1):
                continue

            records.append({
                "sha256": sha,
                "source_url": source["source_url"],
                "source_title": source["title"],
                "source_page": i,
                "region_match": region_match,
                "creation_match": creation_match,
                "characters": len(text)
            })

            review.append(
                f"\n{'='*90}\n"
                f"SHA256: {sha}\n"
                f"URL: {source['source_url']}\n"
                f"PAGE: {i}\n\n{text}\n"
            )

    except Exception as exc:

        errors.append({
            "sha256": sha,
            "error": str(exc)
        })

df = pd.DataFrame(records)

df.to_csv(
    REPORTS / "ompic_page_inventory.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "ompic_historical_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

(REPORTS / "ompic_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== OMPIC HISTORICAL INSPECTION =====")
print("Unique documents:", len(seen))
print("Selected pages:", len(df))
print("Errors:", len(errors))

if not df.empty:

    regional = df[df["region_match"]]

    print("Regional candidate pages:", len(regional))

    print(
        "Documents with regional candidates:",
        regional["sha256"].nunique()
    )
