from pathlib import Path

import pandas as pd
import pypdfium2 as pdfium
import pytesseract
import hashlib
import shutil
import os

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/tourism/ocr"

OUTPUT.mkdir(parents=True, exist_ok=True)

exe = (
    os.environ.get("TESSERACT_CMD")
    or shutil.which("tesseract")
    or r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)

pytesseract.pytesseract.tesseract_cmd = exe

langs = pytesseract.get_languages(config="")

language = "fra" if "fra" in langs else "eng"

print("OCR language:", language)

inventory = pd.read_csv(
    REPORTS / "tourism_page_inventory.csv"
)

# Render the poorly extracted pages.
targets = inventory[
    inventory["status"].eq("ocr_required")
]

records = []
errors = []
review = []

for _, row in targets.iterrows():

    document = None
    page = None
    bitmap = None

    try:

        path = BASE / row["source_file"]

        folder = OUTPUT / row["sha256"]

        folder.mkdir(
            parents=True, exist_ok=True
        )

        page_number = int(row["source_page"])

        image_path = (
            folder / f"page_{page_number:02d}.png"
        )

        text_path = (
            folder / f"page_{page_number:02d}.txt"
        )

        tokens_path = (
            folder / f"page_{page_number:02d}_tokens.tsv"
        )

        if not all(
            p.exists() and p.stat().st_size > 0
            for p in [image_path, text_path, tokens_path]
        ):

            assert hashlib.sha256(
                path.read_bytes()
            ).hexdigest() == row["sha256"]

            document = pdfium.PdfDocument(str(path))

            page = document[page_number-1]

            bitmap = page.render(scale=3.5)

            image = bitmap.to_pil().convert("RGB")

            image.save(image_path)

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

        records.append({
            "period": row["period"],
            "source_document": row["source_document"],
            "sha256": row["sha256"],
            "source_page": page_number,
            "characters": len(text),
            "contains_tanger": "tanger" in text.lower(),
            "ocr_language": language,
            "ocr_method": "tesseract_psm11",
            "image_file": str(image_path.relative_to(BASE)),
            "text_file": str(text_path.relative_to(BASE)),
            "tokens_file": str(tokens_path.relative_to(BASE)),
            "quality_status": "pending_visual_review"
        })

        if "tanger" in text.lower():

            review.append(
                "\n" + "="*100
                + f"\nPERIOD: {row['period']}"
                + f"\nSHA256: {row['sha256']}"
                + f"\nPAGE: {page_number}"
                + "\n\n" + text
            )

        print(
            "OK:", row["period"],
            "Page:", page_number
        )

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
    REPORTS / "tourism_ocr_inventory.csv",
    index=False
)

pd.DataFrame(
    errors,
    columns=["sha256", "source_page", "error"]
).to_csv(
    REPORTS / "tourism_ocr_errors.csv",
    index=False
)

(REPORTS / "tourism_ocr_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== TOURISM OCR =====")
print("Target pages:", len(targets))
print("Processed pages:", len(df))
print("Errors:", len(errors))

if not df.empty:

    print(
        "Pages containing Tanger:",
        df["contains_tanger"].sum()
    )
