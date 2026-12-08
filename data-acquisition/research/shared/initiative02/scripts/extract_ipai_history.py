from pathlib import Path
from pypdf import PdfReader

import pandas as pd
import json
import hashlib

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/ipai_history"

OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = json.loads(
    (REPORTS / "historical_document_manifest.json")
    .read_text(encoding="utf-8")
)

records = []
review = []
seen = set()

for record in manifest:

    if record["family"] != "ipai":
        continue

    if record["format"] != ".pdf":
        continue

    sha = record["sha256"]

    if sha in seen:
        continue

    seen.add(sha)

    path = BASE / record["file"]

    assert hashlib.sha256(
        path.read_bytes()
    ).hexdigest() == sha

    reader = PdfReader(path)

    for i, page in enumerate(reader.pages, 1):

        text = page.extract_text(
            extraction_mode="layout"
        ) or ""

        if not any(
            name in text.lower()
            for name in ["tanger", "tangier"]
        ):
            continue

        filename = f"{sha[:16]}_page_{i}.txt"

        (OUTPUT / filename).write_text(
            text, encoding="utf-8"
        )

        records.append({
            "sha256": sha,
            "source_url": record["source_url"],
            "page": i,
            "text_length": len(text),
            "text_file": filename
        })

        review.append(
            f"\n{'='*80}\n"
            f"SHA256: {sha}\n"
            f"URL: {record['source_url']}\n"
            f"PAGE: {i}\n\n{text}\n"
        )

df = pd.DataFrame(records)

df.to_csv(
    REPORTS / "ipai_tanger_page_inventory.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "ipai_tanger_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== IPAI HISTORICAL EXTRACTION =====")
print("Unique PDF documents:", len(seen))
print("Tanger pages:", len(df))

if not df.empty:
    print("Documents containing Tanger:",
          df["sha256"].nunique())
