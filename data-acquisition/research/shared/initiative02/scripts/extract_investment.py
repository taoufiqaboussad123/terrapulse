from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import shutil
import pandas as pd
import pdfplumber

BASE = Path(__file__).resolve().parents[1]

ROOT = next(
    p for p in BASE.parents
    if (p / "AGENTS.md").exists()
)

SHARED = (
    ROOT / "data-acquisition/research/shared/economics"
)

OUTPUT = BASE / "staging" / "investment"
OUTPUT.mkdir(parents=True, exist_ok=True)

source = SHARED / "Note-Repartition-Regionale-investissement_Fr.pdf"

sha = hashlib.sha256(source.read_bytes()).hexdigest()

archive = BASE / "raw/investment" / sha / source.name
archive.parent.mkdir(parents=True, exist_ok=True)

shutil.copy2(source, archive)

TABLE_TYPES = {
    14: "completed_2025",
    15: "ongoing",
    16: "ongoing",
    17: "new_planned",
    18: "public_enterprise_program"
}

cells = []
inventory = []
errors = []

with pdfplumber.open(archive) as pdf:

    for page_number, project_status in TABLE_TYPES.items():

        page = pdf.pages[page_number - 1]

        try:

            tables = page.extract_tables()

            print(
                "PAGE:", page_number,
                "TABLES:", len(tables),
                "STATUS:", project_status
            )

            if not tables:
                errors.append({
                    "page": page_number,
                    "error": "no_table_detected"
                })

            for index, table in enumerate(tables, 1):

                table_id = f"investment_p{page_number}_t{index}"

                inventory.append({
                    "table_id": table_id,
                    "source_page": page_number,
                    "printed_page": page_number - 8,
                    "project_status": project_status,
                    "rows": len(table),
                    "columns": max(map(len, table))
                })

                for row_number, row in enumerate(table, 1):

                    for column_number, value in enumerate(row, 1):

                        cells.append({
                            "table_id": table_id,
                            "source_page": page_number,
                            "row_number": row_number,
                            "column_number": column_number,
                            "raw_value": value,
                            "sha256": sha
                        })

            (OUTPUT / f"page_{page_number}.txt").write_text(
                page.extract_text(layout=True) or "",
                encoding="utf-8"
            )

        except Exception as exc:

            errors.append({
                "page": page_number,
                "error": str(exc)
            })

pd.DataFrame(cells).to_csv(
    OUTPUT / "raw_investment_cells.csv",
    index=False,
    encoding="utf-8-sig"
)

pd.DataFrame(inventory).to_csv(
    OUTPUT / "investment_table_inventory.csv",
    index=False,
    encoding="utf-8-sig"
)

manifest = {
    "publisher": "Ministere de l'Economie et des Finances",
    "document": source.name,
    "sha256": sha,
    "file": str(archive.relative_to(BASE)),
    "budget_vintage": 2027,
    "geo_type": "region",
    "geography": "Tanger-Tetouan-Al Hoceima",
    "source_pages": list(TABLE_TYPES),
    "retrieved_at": datetime.now(timezone.utc).isoformat(),
    "published_at": None,
    "quality_status": "pending_review"
}

(OUTPUT / "source_manifest.json").write_text(
    json.dumps(manifest, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

(OUTPUT / "extraction_errors.json").write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== INVESTMENT EXTRACTION =====")
print("Tables:", len(inventory))
print("Raw cells:", len(cells))
print("Errors:", len(errors))
print("Output:", OUTPUT)
