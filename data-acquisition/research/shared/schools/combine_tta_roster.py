"""Combine the July 2026 establishment workbooks into one regional CSV."""

import argparse
import csv
from pathlib import Path
from tempfile import NamedTemporaryFile

from openpyxl import load_workbook


REPO = Path(__file__).resolve().parents[4]
RESEARCH = REPO / "data-acquisition/research/local/new/data"
INPUT = RESEARCH / "raw/etablissement-open-data"
OUTPUT = RESEARCH / "interim/tta_etablissements_juillet_2026.csv"
REGION = "Tanger-Tetouan-Al Hoceima"
SOURCE_COLUMNS = ("NOM_ETABL", "NOM_ETABA", "AdresseL", "AdresseA", "LL_COM", "LL_PROV", "LL_REG")
OUTPUT_COLUMNS = (*SOURCE_COLUMNS, "niveau", "secteur", "source_file", "source_sheet", "source_row")

# Filename, exact worksheet, level and sector in the source publication.
SOURCES = (
    ("etablissements_publics_primaire_juillet-2026.xlsx", "Etablissements_Publics_Primaire", "primaire", "public"),
    ("etablissements_publics_collegial_juillet-2026.xlsx", "Etab_Publics_Collegial", "collégial", "public"),
    ("etablissement_publics_qualifiant_juillet-2026.xlsx", "Etab_Publics_Qualifiant", "qualifiant", "public"),
    ("etablissements_publics_bts_juillet-2026.xlsx", "Etablissements_Publics_BTS", "BTS", "public"),
    ("etablissements_publics_cpge_juillet-2026.xlsx", "Etablissements_Publics_CPGE", "CPGE", "public"),
    ("etablissements_prives_cpge_juillet-2026.xlsx", "Etablissements_Privés_CPGE", "CPGE", "privé"),
)


def read_tta_rows(directory, source):
    filename, sheet_name, niveau, secteur = source
    workbook = load_workbook(directory / filename, read_only=True, data_only=True)
    try:
        rows = workbook[sheet_name].iter_rows(values_only=True)
        header = next(rows, ())
        if len(header) != len(SOURCE_COLUMNS) or set(header) != set(SOURCE_COLUMNS):
            raise ValueError(f"Unexpected columns in {filename}, sheet {sheet_name}: {header}")
        positions = {column: header.index(column) for column in SOURCE_COLUMNS}
        for number, values in enumerate(rows, start=2):
            region = values[positions["LL_REG"]]
            if isinstance(region, str) and region.strip() == REGION:
                yield {
                    **{column: values[index] for column, index in positions.items()},
                    "niveau": niveau,
                    "secteur": secteur,
                    "source_file": filename,
                    "source_sheet": sheet_name,
                    "source_row": number,
                }
    finally:
        workbook.close()


def write_csv(output, rows):
    output.parent.mkdir(parents=True, exist_ok=True)
    # Stage next to the destination so an incomplete write cannot replace it.
    with NamedTemporaryFile(
        mode="w", encoding="utf-8-sig", newline="", dir=output.parent, delete=False
    ) as stream:
        staged = Path(stream.name)
        try:
            writer = csv.DictWriter(stream, fieldnames=OUTPUT_COLUMNS)
            writer.writeheader()
            writer.writerows(rows)
            stream.close()
            staged.replace(output)
        finally:
            stream.close()
            staged.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=INPUT)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    combined = []
    for source in SOURCES:
        rows = list(read_tta_rows(args.input_dir, source))
        if not rows:
            raise ValueError(f"No TTA listings in {source[0]}; check the source before continuing")
        combined.extend(rows)
        print(f"{source[0]}: {len(rows)} rows")
    write_csv(args.output, combined)
    print(f"{len(combined)} listings written to {args.output.resolve()}")


if __name__ == "__main__":
    main()
