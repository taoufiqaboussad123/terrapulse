"""Adapters for HCP CEE and RGPH workbooks."""
import re
import unicodedata

from openpyxl import load_workbook

CEE_URL = "https://www.hcp.ma/region-tanger/attachment/2815882/"
RGPH_URL = "https://www.hcp.ma/downloads/RGPH-2024_t22752.html"
TANGER = "01.511.01.0"
ARRONDISSEMENTS = {"01.511.01.03", "01.511.01.05", "01.511.01.06", "01.511.01.07"}
FIELDS = {
    "establishment_count": 7, "public_service_establishment_count": 8,
    "nonprofit_establishment_count": 9, "active_weekly_souk_count": 10,
    "for_profit_establishment_count": 11, "for_profit_permanent_jobs": 12,
    "industrial_establishment_count": 13, "construction_establishment_count": 14,
    "trade_establishment_count": 15, "service_establishment_count": 16,
}


def key(text):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", text).lower())


def count(value):
    if value is None:
        return None
    if not isinstance(value, (int, float)) or value < 0 or abs(value - round(value)) > 1e-6:
        raise ValueError(f"Unexpected HCP count {value!r}")
    return round(value)


def unique_put(rows, code, value):
    if code in rows:
        raise ValueError(f"Duplicate HCP code {code}")
    rows[code] = value


def cee(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook["CEE"]
        if next(sheet.values)[0] != "Recensement Général de la Population et de l'Habitat 2024":
            raise ValueError("Unexpected CEE workbook")
        rows = {}
        published = {}
        for number, row in enumerate(sheet.values, 1):
            if number == 7 and (row[13], row[14], row[15], row[16]) != (
                    "Industrie", "Construction", "Commerce", "Services"):
                raise ValueError("Unexpected CEE sector columns")
            if row[0] != "01" or not row[5]:
                continue
            code = row[5].rstrip(".")
            values = {field: count(row[index]) for field, index in FIELDS.items()}
            label = row[6].split(": ", 1)[-1]
            value = (label, f"CEE!{number}", values)
            if row[4] and not row[3]:
                unique_put(rows, code, value)
            if code.count(".") <= 1:
                unique_put(published, code, value)
        parts = [rows.pop(code) for code in sorted(ARRONDISSEMENTS)]
        values = {field: sum(part[2][field] for part in parts)
                  if all(part[2][field] is not None for part in parts) else None
                  for field in FIELDS}
        unique_put(rows, TANGER, ("Tanger", ", ".join(part[1] for part in parts), values))
        return rows, published
    finally:
        workbook.close()


def numeric_code(code):
    return str(int(code.replace(".", "")))


def rgph(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook["Population_légale"]
        rows = {}
        for number, row in enumerate(sheet.values, 1):
            label, _, _, population, households, _, code = row
            if not isinstance(label, str) or not label.startswith(("Commune de ", "Commune d'")):
                continue
            name = re.sub(r"^Commune (de |d')", "", label)
            unique_put(rows, str(code), (name, f"{sheet.title}!{number}", {
                "rgph_2024_population": count(population),
                "rgph_2024_households": count(households),
            }))
        return rows
    finally:
        workbook.close()
