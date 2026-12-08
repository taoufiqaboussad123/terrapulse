from pathlib import Path
from datetime import datetime, timezone
from bs4 import BeautifulSoup
from pypdf import PdfReader
from io import BytesIO

import requests
import pandas as pd
import hashlib
import json
import time

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw/tangermed"
OUTPUT = BASE / "staging/tangermed"
REPORTS = BASE / "reports"

for folder in [RAW, OUTPUT, REPORTS]:
    folder.mkdir(parents=True, exist_ok=True)

SOURCES = [
    (
        2022, "annual_activity",
        "https://www.tangermed.ma/fr/"
        "bilan-dactivite-du-complexe-portuaire-"
        "tanger-med-en-2022-2/"
    ),
    (
        2023, "annual_activity",
        "https://www.tangermed.ma/fr/"
        "bilan-dactivite-du-complexe-portuaire-"
        "tanger-med-en-2023/"
    ),
    (
        2024, "annual_activity",
        "https://www.tangermed.ma/fr/"
        "tanger-med-franchit-le-cap-"
        "des-10-millions-de-conteneurs/"
    ),
    (
        2024, "annual_activity_pdf",
        "https://www.tangermed.ma/wp-content/"
        "uploads/2025/01/CP-TMPA-BILAN-DE-"
        "LACTIVITE-PORTUAIRE-EN-2024.pdf"
    ),
    (
        2025, "annual_activity",
        "https://www.tangermed.ma/fr/"
        "le-complexe-portuaire-tanger-med-"
        "depasse-la-barre-des-11-millions-"
        "de-conteneurs/"
    ),
    (
        2025, "annual_activity_pdf",
        "https://www.tangermed.ma/wp-content/"
        "uploads/press-releases/2026/"
        "CP-TMPA-BILAN-DE-LACTIVITE-"
        "PORTUAIRE-EN-2025.pdf"
    ),
    (
        2025, "financial_q4",
        "https://www.tangermed.ma/wp-content/"
        "uploads/documentations/2026/"
        "COMMUNICATION-FINANCIERE-T4-2025.pdf"
    )
]

session = requests.Session()
session.headers["User-Agent"] = (
    "TerrapulseAI-Research/0.1"
)

manifest = []
errors = []
review = []

for year, kind, url in SOURCES:

    try:

        response = session.get(
            url, timeout=(15, 90)
        )

        response.raise_for_status()

        content = response.content
        sha = hashlib.sha256(content).hexdigest()

        folder = RAW / str(year) / sha
        folder.mkdir(parents=True, exist_ok=True)

        if content.startswith(b"%PDF"):

            filename = "source.pdf"

            reader = PdfReader(BytesIO(content))

            text = "\n".join(
                f"\n===== PAGE {i+1} =====\n"
                + (page.extract_text() or "")
                for i, page in enumerate(reader.pages)
            )

            pages = len(reader.pages)

        elif "text/html" in response.headers.get(
            "Content-Type", ""
        ).lower():

            filename = "source.html"

            soup = BeautifulSoup(content, "lxml")

            for element in soup([
                "script", "style", "nav",
                "footer", "header"
            ]):
                element.decompose()

            main = (
                soup.find("article")
                or soup.find("main")
                or soup.body
                or soup
            )

            text = main.get_text("\n", strip=True)
            pages = None

        else:

            raise ValueError(
                "Unsupported source format"
            )

        path = folder / filename
        path.write_bytes(content)

        text_path = folder / "extracted.txt"
        text_path.write_text(
            text, encoding="utf-8"
        )

        manifest.append({
            "publisher": "Tanger Med",
            "reference_year": year,
            "document_type": kind,
            "source_url": url,
            "resolved_url": response.url,
            "published_at": None,
            "retrieved_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "sha256": sha,
            "pages": pages,
            "text_length": len(text),
            "file": str(path.relative_to(BASE)),
            "text_file": str(
                text_path.relative_to(BASE)
            ),
            "quality_status": "pending_review"
        })

        review.append(
            f"\n{'='*80}\n"
            f"YEAR: {year}\n"
            f"TYPE: {kind}\n"
            f"SHA256: {sha}\n"
            f"URL: {url}\n"
            f"{text}\n"
        )

        print(
            "OK:", year, kind,
            "Characters:", len(text)
        )

    except Exception as exc:

        errors.append({
            "year": year,
            "type": kind,
            "url": url,
            "error": str(exc)
        })

        print("FAIL:", year, kind, str(exc))

    time.sleep(1.5)

pd.DataFrame(manifest).to_csv(
    REPORTS / "tangermed_inventory.csv",
    index=False
)

(REPORTS / "tangermed_manifest.json").write_text(
    json.dumps(manifest, indent=2),
    encoding="utf-8"
)

(REPORTS / "tangermed_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

(REPORTS / "tangermed_text_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== TANGER MED ACQUISITION =====")
print("Requested sources:", len(SOURCES))
print("Archived sources:", len(manifest))
print("Errors:", len(errors))
print("Years:", sorted({
    r["reference_year"] for r in manifest
}))
