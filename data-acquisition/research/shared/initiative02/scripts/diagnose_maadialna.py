from pathlib import Path
from pypdf import PdfReader
from collections import Counter

import pdfplumber
import pandas as pd
import json
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw" / "maadialna"
REPORTS = BASE / "reports"

manifest = json.loads(
    (REPORTS / "maadialna_manifest.json")
    .read_text(encoding="utf-8")
)

def normalize(text):
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(
        c for c in text
        if not unicodedata.combining(c)
    )

records = []
samples = []

# Test on three archived documents.
selected = sorted(
    manifest,
    key=lambda r: r["observation_date"]
)

selected = [
    selected[i]
    for i in sorted(set([
        0, len(selected)//2, len(selected)-1
    ]))
] if selected else []

for record in selected:

    path = BASE / record["file"]

    print("\nDOCUMENT:", record["observation_date"])

    reader = PdfReader(path)

    with pdfplumber.open(path) as pdf:

        for i, page in enumerate(pdf.pages):

            texts = {
                "pypdf_plain":
                    reader.pages[i].extract_text() or "",

                "pypdf_layout":
                    reader.pages[i].extract_text(
                        extraction_mode="layout"
                    ) or "",

                "pdfplumber":
                    page.extract_text() or "",

                "pdfplumber_layout":
                    page.extract_text(layout=True) or ""
            }

            for method, text in texts.items():

                normalized = normalize(text)

                compact = re.sub(
                    r"[^a-z]", "", normalized
                )

                keywords = [
                    "loukkos", "loukous",
                    "loukos", "loukouss",
                    "khroufa", "kharroub",
                    "battouta", "makhazine",
                    "ghiss", "smir"
                ]

                matches = [
                    k for k in keywords
                    if k in compact
                ]

                records.append({
                    "date": record["observation_date"],
                    "page": i + 1,
                    "method": method,
                    "characters": len(text),
                    "images": len(page.images),
                    "pdf_characters": len(page.chars),
                    "matches": "|".join(matches)
                })

                samples.append(
                    f"\n{'='*70}\n"
                    f"DATE: {record['observation_date']}\n"
                    f"PAGE: {i+1}\n"
                    f"METHOD: {method}\n"
                    f"{text}\n"
                )

df = pd.DataFrame(records)

df.to_csv(
    REPORTS / "maadialna_extraction_diagnostic.csv",
    index=False
)

(REPORTS / "maadialna_text_review.txt").write_text(
    "\n".join(samples),
    encoding="utf-8"
)

if not df.empty:

    print("\n===== EXTRACTION DIAGNOSTIC =====")

    print(df.groupby("method").agg(
        pages=("page", "size"),
        avg_characters=("characters", "mean"),
        min_characters=("characters", "min"),
        max_characters=("characters", "max")
    ).to_string())

    print("\n===== MATCHED PAGES =====")

    print(
        df[df["matches"] != ""].to_string(index=False)
    )

errors = json.loads(
    (REPORTS / "maadialna_errors.json")
    .read_text(encoding="utf-8")
)

print("\n===== DOWNLOAD ERRORS =====")
print(Counter(
    str(e.get("status", "extraction_error"))
    for e in errors
))
