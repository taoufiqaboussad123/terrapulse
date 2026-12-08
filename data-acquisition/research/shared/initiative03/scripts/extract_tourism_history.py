from pathlib import Path
from pypdf import PdfReader
from collections import Counter

import pandas as pd
import hashlib
import unicodedata
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/tourism"
OUTPUT = BASE / "staging/tourism"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

if not RAW.exists():
    raise FileNotFoundError(RAW)

MONTHS = {
    "janvier": 1, "fevrier": 2,
    "mars": 3, "avril": 4,
    "mai": 5, "juin": 6,
    "juillet": 7, "aout": 8,
    "septembre": 9, "octobre": 10,
    "novembre": 11, "decembre": 12
}

def normalize(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

GEO = [
    "tanger", "tetouan", "al hoceima",
    "alhoceima", "chefchaouen",
    "larache", "asilah", "assilah",
    "bab sebta", "tanger med",
    "tanger ville", "mdiq", "m'diq",
    "fnideq", "tta"
]

KEYWORDS = [
    "nuitees", "occupation",
    "arrivees", "destination",
    "hebergement", "ehtc"
]

documents = []
pages = []
errors = []
review = []
seen = set()

for path in sorted(RAW.rglob("*.pdf")):

    try:

        sha = hashlib.sha256(
            path.read_bytes()
        ).hexdigest()

        if sha in seen:
            continue

        seen.add(sha)

        match = re.search(
            r"(" + "|".join(MONTHS) + r")-(20\d{2})",
            normalize(path.name)
        )

        if not match:
            raise ValueError("Unknown filename period")

        month, year = match.groups()

        period = f"{year}-{MONTHS[month]:02d}"

        folder = OUTPUT / "extracted" / sha

        folder.mkdir(
            parents=True, exist_ok=True
        )

        reader = PdfReader(path)

        document_pages = []

        for page_number, page in enumerate(
            reader.pages, 1
        ):

            text = page.extract_text(
                extraction_mode="layout"
            ) or ""

            clean = normalize(text)

            geographic_matches = [
                name for name in GEO
                if re.search(
                    r"\b" + re.escape(name) + r"\b",
                    clean
                )
            ]

            keyword_matches = [
                k for k in KEYWORDS
                if k in clean
            ]

            meaningful_chars = len(
                re.sub(r"\s+", "", text)
            )

            if meaningful_chars < 300:

                status = "ocr_required"

            elif geographic_matches:

                status = "regional_candidate"

            else:

                status = "no_regional_match"

            text_path = (
                folder / f"page_{page_number:02d}.txt"
            )

            text_path.write_text(
                text, encoding="utf-8"
            )

            record = {
                "period": period,
                "sha256": sha,
                "source_document": path.name,
                "source_file": str(
                    path.relative_to(BASE)
                ),
                "source_page": page_number,
                "characters": meaningful_chars,
                "geographic_matches": "|".join(
                    geographic_matches
                ),
                "keywords": "|".join(
                    keyword_matches
                ),
                "status": status,
                "text_file": str(
                    text_path.relative_to(BASE)
                )
            }

            document_pages.append(record)
            pages.append(record)

            if status == "regional_candidate":

                review.append(
                    "\n" + "="*100
                    + f"\nPERIOD: {period}"
                    + f"\nSHA256: {sha}"
                    + f"\nDOCUMENT: {path.name}"
                    + f"\nPAGE: {page_number}"
                    + "\n\n" + text
                )

        documents.append({
            "publisher": "Observatoire du Tourisme",
            "period": period,
            "period_source": "filename_pending_review",
            "source_document": path.name,
            "source_file": str(
                path.relative_to(BASE)
            ),
            "sha256": sha,
            "pages": len(reader.pages),
            "ocr_pages": sum(
                p["status"] == "ocr_required"
                for p in document_pages
            ),
            "regional_pages": sum(
                p["status"] == "regional_candidate"
                for p in document_pages
            ),
            "published_at": None,
            "source_url": None,
            "access_method": "manual_authenticated_download"
        })

        print(
            "OK:", period,
            "Pages:", len(reader.pages)
        )

    except Exception as exc:

        errors.append({
            "file": str(path),
            "error": str(exc)
        })

        print("FAIL:", path.name, str(exc))

docs = pd.DataFrame(documents)
page_df = pd.DataFrame(pages)

docs.to_csv(
    REPORTS / "tourism_document_inventory.csv",
    index=False
)

page_df.to_csv(
    REPORTS / "tourism_page_inventory.csv",
    index=False
)

pd.DataFrame(
    errors, columns=["file", "error"]
).to_csv(
    REPORTS / "tourism_extraction_errors.csv",
    index=False
)

(REPORTS / "tourism_text_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

assert not docs.empty, "No tourism documents extracted"

calendar = pd.period_range(
    "2019-01", "2026-09", freq="M"
)

coverage = pd.DataFrame({
    "period": calendar.astype(str)
})

coverage["document_available"] = (
    coverage["period"].isin(docs["period"])
)

coverage.to_csv(
    REPORTS / "tourism_document_coverage.csv",
    index=False
)

print("\n===== TOURISM EXTRACTION =====")
print("Unique documents:", len(docs))
print("Pages:", len(page_df))
print("Available periods:", docs["period"].nunique())
print("Missing periods:", (~coverage["document_available"]).sum())
print("Errors:", len(errors))

print("\nPAGE STATUS:")
print(page_df["status"].value_counts())

print("\nDOCUMENTS BY YEAR:")
print(docs["period"].str[:4].value_counts().sort_index())

print("\nMISSING PERIODS:")
print(coverage[
    ~coverage["document_available"]
]["period"].tolist())
