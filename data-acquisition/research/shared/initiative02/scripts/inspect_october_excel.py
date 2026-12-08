from pathlib import Path
import pandas as pd
import hashlib
import json

BASE = Path(__file__).resolve().parents[1]

ROOT = next(
    p for p in BASE.parents
    if (p / "AGENTS.md").exists()
)

SOURCE = (
    ROOT / "data-acquisition/research/shared/economics"
    / "Dossier+communication+Octobre+2026.xlsx"
)

OUTPUT = BASE / "staging" / "october_economics"
OUTPUT.mkdir(parents=True, exist_ok=True)

if not SOURCE.exists():
    raise FileNotFoundError(SOURCE)

sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()

summary = []

with pd.ExcelFile(SOURCE, engine="openpyxl") as excel:

    for index, sheet in enumerate(excel.sheet_names, 1):

        df = pd.read_excel(
            excel,
            sheet_name=sheet,
            header=None,
            dtype=object,
            keep_default_na=False
        )

        filename = f"sheet_{index:03d}.csv"

        df.to_csv(
            OUTPUT / filename,
            index=False,
            header=False,
            encoding="utf-8-sig"
        )

        print("\n" + "=" * 70)
        print("SHEET:", sheet)
        print("SHAPE:", df.shape)
        print(df.head(12).to_string(index=False, header=False))

        summary.append({
            "sheet": sheet,
            "rows": df.shape[0],
            "columns": df.shape[1],
            "non_empty_cells": int(
                df.astype(str).ne("").sum().sum()
            ),
            "file": filename,
            "source_document": SOURCE.name,
            "sha256": sha,
            "quality_status": "pending_review"
        })

pd.DataFrame(summary).to_csv(
    OUTPUT / "sheet_inventory.csv",
    index=False,
    encoding="utf-8-sig"
)

(OUTPUT / "source_manifest.json").write_text(
    json.dumps(summary, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

print("\n===== OCTOBER EXCEL INSPECTION =====")
print("Sheets:", len(summary))
print("Source:", SOURCE.name)
print("Output:", OUTPUT)
