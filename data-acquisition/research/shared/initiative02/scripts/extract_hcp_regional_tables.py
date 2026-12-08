from pathlib import Path
import hashlib
import json
import re
import unicodedata

import pandas as pd
import pdfplumber
from docx import Document

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging" / "hcp_regional"

OUTPUT.mkdir(parents=True, exist_ok=True)

manifest = json.loads(
    (REPORTS / "hcp_regional_manifest.json")
    .read_text(encoding="utf-8-sig")
)

KEYWORDS = [
    "tanger",
    "tetouan",
    "hoceima",
    "produit interieur brut",
    "valeur ajoutee",
    "consommation finale",
    "croissance",
    "pib",
    "primaire",
    "secondaire",
    "tertiaire"
]

def normalize(value):
    text = str(value or "").lower()
    text = unicodedata.normalize("NFKD", text)
    return "".join(
        c for c in text
        if not unicodedata.combining(c)
    )

def relevant(text):
    normalized = normalize(text)
    return [
        keyword for keyword in KEYWORDS
        if keyword in normalized
    ]

cells = []
tables = []
documents = []
errors = []
seen = set()

def register_table(
    record, rows, location,
    table_number, context=""
):
    rows = [
        list(row) for row in rows
        if row is not None
    ]

    if not rows:
        return

    text = " ".join(
        str(cell or "")
        for row in rows
        for cell in row
    )

    matches = relevant(text + " " + context)

    table_id = (
        f"{record['sha256'][:16]}"
        f"_{location}_{table_number}"
    )

    width = max(len(row) for row in rows)

    tables.append({
        "table_id": table_id,
        "sha256": record["sha256"],
        "document": record["title"],
        "source_url": record["source_url"],
        "location": location,
        "table_number": table_number,
        "rows": len(rows),
        "columns": width,
        "economic_candidate": bool(matches),
        "keywords": "|".join(matches),
        "years_detected": "|".join(
            sorted(set(re.findall(
                r"\b(?:19|20)\d{2}\b",
                text + " " + context
            )))
        ),
        "preview": text[:350],
        "context": context[:500]
    })

    for row_number, row in enumerate(rows, 1):
        for column_number, value in enumerate(row, 1):
            cells.append({
                "table_id": table_id,
                "row_number": row_number,
                "column_number": column_number,
                "raw_value": value,
                "is_empty": (
                    value is None
                    or not str(value).strip()
                )
            })

for record in manifest:

    sha = record["sha256"]

    if sha in seen:
        continue

    seen.add(sha)
    path = BASE / record["file"]
    initial_count = len(tables)

    print("PROCESS:", record["title"][:70])

    try:
        actual_hash = hashlib.sha256(
            path.read_bytes()
        ).hexdigest()

        if actual_hash != sha:
            raise ValueError("SHA-256 mismatch")

        extension = path.suffix.lower()

        if extension == ".pdf":

            with pdfplumber.open(path) as pdf:

                for page_number, page in enumerate(
                    pdf.pages, 1
                ):
                    try:
                        context = page.extract_text() or ""

                        extracted = page.extract_tables()

                        for number, rows in enumerate(
                            extracted, 1
                        ):
                            register_table(
                                record,
                                rows,
                                f"page_{page_number}",
                                number,
                                context
                            )

                    except Exception as exc:
                        errors.append({
                            "sha256": sha,
                            "location": f"page_{page_number}",
                            "error": str(exc)
                        })

        elif extension == ".docx":

            doc = Document(path)

            context = "\n".join(
                paragraph.text
                for paragraph in doc.paragraphs
            )

            for number, table in enumerate(doc.tables, 1):

                rows = [
                    [cell.text for cell in row.cells]
                    for row in table.rows
                ]

                register_table(
                    record,
                    rows,
                    "document",
                    number,
                    context
                )

        elif extension in (".xlsx", ".xls"):

            workbook = pd.ExcelFile(path)

            for sheet in workbook.sheet_names:

                frame = pd.read_excel(
                    workbook,
                    sheet_name=sheet,
                    header=None,
                    dtype=object,
                    keep_default_na=False
                )

                register_table(
                    record,
                    frame.values.tolist(),
                    sheet,
                    1,
                    sheet
                )

        else:
            raise ValueError(
                f"Unsupported format: {extension}"
            )

        documents.append({
            "sha256": sha,
            "title": record["title"],
            "format": extension,
            "tables_extracted": len(tables) - initial_count,
            "status": "processed"
        })

        print(
            "  TABLES:",
            len(tables) - initial_count
        )

    except Exception as exc:
        errors.append({
            "sha256": sha,
            "file": str(path),
            "error": str(exc)
        })

        documents.append({
            "sha256": sha,
            "title": record["title"],
            "status": "failed"
        })

        print("  FAILED:", str(exc))

tables_df = pd.DataFrame(tables)
cells_df = pd.DataFrame(cells)

tables_df.to_csv(
    OUTPUT / "table_inventory.csv",
    index=False,
    encoding="utf-8-sig"
)

cells_df.to_csv(
    OUTPUT / "raw_table_cells.csv",
    index=False,
    encoding="utf-8-sig"
)

pd.DataFrame(documents).to_csv(
    OUTPUT / "document_summary.csv",
    index=False,
    encoding="utf-8-sig"
)

candidates = (
    tables_df[tables_df["economic_candidate"]]
    if not tables_df.empty
    else tables_df
)

candidates.to_csv(
    OUTPUT / "economic_table_candidates.csv",
    index=False,
    encoding="utf-8-sig"
)

if not tables_df.empty:
    candidate_ids = set(candidates["table_id"])

    cells_df[
        cells_df["table_id"].isin(candidate_ids)
    ].to_csv(
        OUTPUT / "economic_candidate_cells.csv",
        index=False,
        encoding="utf-8-sig"
    )

(OUTPUT / "extraction_errors.json").write_text(
    json.dumps(
        errors,
        ensure_ascii=False,
        indent=2
    ),
    encoding="utf-8"
)

print("\n===== EXTRACTION SUMMARY =====")
print("Unique documents:", len(seen))
print("Tables extracted:", len(tables))
print("Economic candidates:", len(candidates))
print("Raw cells:", len(cells))
print("Errors:", len(errors))
print("Output:", OUTPUT)
