from pathlib import Path

import pandas as pd
import pypdfium2 as pdfium
import pytesseract
import hashlib
import shutil
import os
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/anp/ocr"

OUTPUT.mkdir(parents=True, exist_ok=True)

pytesseract.pytesseract.tesseract_cmd = (
    os.environ.get("TESSERACT_CMD")
    or shutil.which("tesseract")
    or r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)

langs = pytesseract.get_languages(config="")
language = "fra" if "fra" in langs else "eng"

inventory = pd.read_csv(
    REPORTS / "anp_page_inventory.csv"
)

manifest = pd.read_csv(
    REPORTS / "anp_document_inventory.csv"
).drop_duplicates("sha256").set_index("sha256")

targets = inventory[
    inventory["status"].eq("ocr_required")
]

records = []
errors = []
review = []

def norm(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

for _, row in targets.iterrows():

    document = page = bitmap = None

    try:

        source = manifest.loc[row["sha256"]]

        path = BASE / source["file"]

        folder = OUTPUT / row["sha256"]
        folder.mkdir(parents=True, exist_ok=True)

        n = int(row["source_page"])

        text_path = folder / f"page_{n:02d}.txt"
        tokens_path = folder / f"page_{n:02d}_tokens.tsv"

        if not (
            text_path.exists()
            and tokens_path.exists()
            and tokens_path.stat().st_size > 0
        ):

            assert hashlib.sha256(
                path.read_bytes()
            ).hexdigest() == row["sha256"]

            document = pdfium.PdfDocument(str(path))
            page = document[n-1]
            bitmap = page.render(scale=3.5)

            image = bitmap.to_pil().convert("RGB")

            text = pytesseract.image_to_string(
                image,
                lang=language,
                config="--psm 11"
            )

            tokens = pytesseract.image_to_data(
                image,
                lang=language,
                config="--psm 11"
            )

            text_path.write_text(
                text, encoding="utf-8"
            )

            tokens_path.write_text(
                tokens, encoding="utf-8"
            )

        text = text_path.read_text(
            encoding="utf-8"
        )

        match = bool(re.search(
            r"\b(tanger|larache|hoceima|mdiq|m'diq)\b",
            norm(text)
        ))

        records.append({
            "title": row["title"],
            "sha256": row["sha256"],
            "source_url": row["source_url"],
            "source_page": n,
            "regional_match": match,
            "text_file": str(text_path.relative_to(BASE)),
            "tokens_file": str(tokens_path.relative_to(BASE)),
            "quality_status": "pending_visual_review"
        })

        if match:

            review.append(
                "\n" + "="*100
                + f"\nTITLE: {row['title']}"
                + f"\nSHA256: {row['sha256']}"
                + f"\nPAGE: {n}"
                + "\n\n" + text
            )

        print("OK:", row["title"], "page", n)

    except Exception as exc:

        errors.append({
            "sha256": row["sha256"],
            "source_page": row["source_page"],
            "error": str(exc)
        })

        print("FAIL:", str(exc))

    finally:

        if bitmap is not None:
            bitmap.close()

        if page is not None:
            page.close()

        if document is not None:
            document.close()

df = pd.DataFrame(records)

df.to_csv(
    REPORTS / "anp_ocr_inventory.csv",
    index=False
)

pd.DataFrame(
    errors,
    columns=["sha256", "source_page", "error"]
).to_csv(
    REPORTS / "anp_ocr_errors.csv",
    index=False
)

(REPORTS / "anp_ocr_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== ANP OCR =====")
print("Target pages:", len(targets))
print("Processed pages:", len(df))
print("Errors:", len(errors))

if not df.empty:
    print("Regional pages:", df["regional_match"].sum())
