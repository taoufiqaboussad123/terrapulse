from pathlib import Path
from pypdf import PdfReader
import pandas as pd
import hashlib
import json
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/bam_history"

OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = json.loads(
    (REPORTS / "historical_document_manifest.json")
    .read_text(encoding="utf-8")
)

NAMES = [
    "tanger",
    "tetouan",
    "larache",
    "al hoceima",
    "alhoceima",
    "chefchaouen",
    "ouezzane",
    "ouazzane",
    "asilah",
    "assilah",
    "fnideq",
    "m diq",
    "mdiq",
    "martil",
    "ksar el kebir",
    "ksar sghir",
    "imzouren",
    "beni bouayach",
    "targuist",
    "bab berred",
    "bab taza",
    "brikcha",
    "dardara",
    "stehat",
    "oued laou",
    "gzenaya",
    "gueznaia",
    "fahs anjra"
]

def normalize(text):

    text = "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

    return re.sub(
        r"[^a-z0-9]+", " ", text
    ).strip()

records = []
documents = []
errors = []
seen = set()
review = []

for source in manifest:

    if source["family"] not in [
        "bam_localities", "bam_banking_areas"
    ]:
        continue

    sha = source["sha256"]

    key = (source["family"], sha)

    if key in seen:
        continue

    seen.add(key)

    path = BASE / source["file"]

    try:

        assert hashlib.sha256(
            path.read_bytes()
        ).hexdigest() == sha

        if source["format"] != ".pdf":

            documents.append({
                "family": source["family"],
                "sha256": sha,
                "format": source["format"],
                "status": "non_pdf_review_required"
            })

            continue

        reader = PdfReader(path)

        total_matches = 0
        total_chars = 0

        for page_number, page in enumerate(
            reader.pages, 1
        ):

            text = page.extract_text(
                extraction_mode="layout"
            ) or ""

            total_chars += len(text)

            lines = text.splitlines()

            matched = []

            for line_number, line in enumerate(lines, 1):

                clean = normalize(line)

                names = [
                    name for name in NAMES
                    if re.search(
                        r"\b" + re.escape(name) + r"\b",
                        clean
                    )
                ]

                if not names:
                    continue

                if not re.search(r"\d", line):
                    continue

                matched.append({
                    "family": source["family"],
                    "sha256": sha,
                    "source_url": source["source_url"],
                    "source_title": source["title"],
                    "source_page": page_number,
                    "source_line": line_number,
                    "matched_names": "|".join(names),
                    "raw_line": line.strip(),
                    "quality_status": "pending_review"
                })

            if not matched:
                continue

            records.extend(matched)

            total_matches += len(matched)

            filename = (
                f"{sha[:16]}_p{page_number}.txt"
            )

            (OUTPUT / filename).write_text(
                text, encoding="utf-8"
            )

            review.append(
                f"\n{'='*90}\n"
                f"FAMILY: {source['family']}\n"
                f"SHA256: {sha}\n"
                f"TITLE: {source['title']}\n"
                f"URL: {source['source_url']}\n"
                f"PAGE: {page_number}\n"
                f"\nHEADER:\n"
                + "\n".join(lines[:18])
                + "\n\nMATCHED ROWS:\n"
                + "\n".join(
                    f"{r['source_line']:04d} | "
                    f"{r['raw_line']}"
                    for r in matched
                )
                + "\n"
            )

        documents.append({
            "family": source["family"],
            "sha256": sha,
            "format": source["format"],
            "pages": len(reader.pages),
            "text_characters": total_chars,
            "matched_rows": total_matches,
            "status": (
                "matched"
                if total_matches
                else "no_match_review_required"
            )
        })

        print(
            "OK:", source["family"],
            sha[:12],
            "Matches:", total_matches
        )

    except Exception as exc:

        errors.append({
            "sha256": sha,
            "family": source["family"],
            "error": str(exc)
        })

        print("FAIL:", sha[:12], str(exc))

df = pd.DataFrame(records)
docs = pd.DataFrame(documents)

df.to_csv(
    REPORTS / "bam_historical_candidate_rows.csv",
    index=False, encoding="utf-8-sig"
)

docs.to_csv(
    REPORTS / "bam_historical_document_summary.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "bam_historical_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

(REPORTS / "bam_historical_extraction_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== BAM HISTORICAL EXTRACTION =====")
print("Documents inspected:", len(seen))
print("Candidate rows:", len(df))
print("Errors:", len(errors))

if not docs.empty:

    print("\nDOCUMENT STATUS:")
    print(docs.groupby(["family", "status"]).size())

if not df.empty:

    print("\nROWS BY FAMILY:")
    print(df.groupby("family").size())
