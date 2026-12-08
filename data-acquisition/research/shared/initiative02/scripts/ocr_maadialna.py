from pathlib import Path
from io import BytesIO
from PIL import Image, ImageOps
from pypdf import PdfReader

import pytesseract
import pandas as pd
import hashlib
import shutil
import json
import re

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging" / "maadialna"

OUTPUT.mkdir(parents=True, exist_ok=True)

executable = shutil.which("tesseract")

if not executable:
    candidate = Path(
        r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    )
    if candidate.exists():
        executable = str(candidate)

if not executable:
    raise RuntimeError("Tesseract is not installed")

pytesseract.pytesseract.tesseract_cmd = executable

languages = pytesseract.get_languages(config="")
language = "fra+eng" if "fra" in languages else "eng"

manifest = json.loads(
    (REPORTS / "maadialna_manifest.json")
    .read_text(encoding="utf-8")
)

records = []
errors = []

for record in manifest:

    day = record["observation_date"]
    sha = record["sha256"]
    path = BASE / record["file"]

    try:
        assert hashlib.sha256(
            path.read_bytes()
        ).hexdigest() == sha

        reader = PdfReader(path)
        found = False

        # Try page 5 first, then the other pages.
        order = sorted(
            range(len(reader.pages)),
            key=lambda i: i != 4
        )

        for i in order:

            for img in reader.pages[i].images:

                image = Image.open(
                    BytesIO(img.data)
                ).convert("RGB")

                width, height = image.size

                # Read the upper section first.
                header = image.crop(
                    (0, 0, width, int(height * 0.30))
                )

                header = ImageOps.grayscale(header)
                header = ImageOps.autocontrast(header)

                text_header = pytesseract.image_to_string(
                    header,
                    lang=language,
                    config="--psm 11"
                )

                compact = re.sub(
                    r"[^a-z]", "", text_header.lower()
                )

                if not any(name in compact for name in [
                    "loukous", "loukkos",
                    "loukos", "loukouss"
                ]):
                    continue

                folder = OUTPUT / day / sha
                folder.mkdir(
                    parents=True, exist_ok=True
                )

                image.save(folder / "loukkos.png")

                gray = ImageOps.autocontrast(
                    ImageOps.grayscale(image)
                )

                gray = gray.resize(
                    (gray.width * 2, gray.height * 2)
                )

                text = pytesseract.image_to_string(
                    gray,
                    lang=language,
                    config="--psm 6"
                )

                (folder / "ocr.txt").write_text(
                    text, encoding="utf-8"
                )

                tokens = pytesseract.image_to_data(
                    gray,
                    lang=language,
                    config="--psm 6",
                    output_type=pytesseract.Output.DATAFRAME
                )

                tokens.to_csv(
                    folder / "ocr_tokens.csv",
                    index=False
                )

                records.append({
                    "date_candidate": day,
                    "sha256": sha,
                    "source_url": record["source_url"],
                    "source_page": i + 1,
                    "ocr_language": language,
                    "text_file": str(
                        (folder / "ocr.txt")
                        .relative_to(BASE)
                    ),
                    "quality_status": "pending_ocr_review"
                })

                print("OK:", day, "PAGE:", i + 1)
                found = True
                break

            if found:
                break

        if not found:
            raise ValueError("Loukkos page not detected")

    except Exception as exc:
        errors.append({
            "date": day,
            "sha256": sha,
            "error": str(exc)
        })
        print("FAIL:", day, str(exc))

pd.DataFrame(records).to_csv(
    REPORTS / "maadialna_ocr_inventory.csv",
    index=False
)

(REPORTS / "maadialna_ocr_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== MAADIALNA OCR =====")
print("Documents processed:", len(manifest))
print("Loukkos pages detected:", len(records))
print("Errors:", len(errors))
