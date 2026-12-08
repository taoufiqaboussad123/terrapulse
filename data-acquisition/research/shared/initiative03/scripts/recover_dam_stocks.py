from pathlib import Path
import pandas as pd
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
PREVIOUS = BASE.parent / "initiative02"
REPORTS = BASE / "reports"
OUTPUT = BASE / "staging/maadialna"

OUTPUT.mkdir(parents=True, exist_ok=True)

inventory = pd.read_csv(
    PREVIOUS / "reports/maadialna_ocr_inventory.csv"
)

ALIASES = {
    "kharroub": "KHARROUB",
    "tanger med": "TANGER_MED_DAM",
    "charif el idrissi": "CHARIF_EL_IDRISSI",
    "dar khroufa": "DAR_KHROUFA",
    "smir": "SMIR",
    "chefchaouen": "CHEFCHAOUEN_DAM",
    "9 avril 1947": "9_AVRIL_1947",
    "oued el makhazine": "OUED_EL_MAKHAZINE",
    "nakhla": "NAKHLA",
    "nakhia": "NAKHLA",
    "ben abdlekrim khattabi": "ABDELKRIM_KHATTABI",
    "ben abdiekrim khattabi": "ABDELKRIM_KHATTABI",
    "ben abdelkrim khattabi": "ABDELKRIM_KHATTABI",
    "ibn battouta": "IBN_BATTOUTA",
    "joumoua": "JOUMOUA"
}

def norm(text):
    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

records = []
rejections = []

for _, source in inventory.iterrows():

    path = PREVIOUS / source["text_file"]

    text = path.read_text(encoding="utf-8-sig")

    active = False

    for line_number, raw in enumerate(
        text.splitlines(), 1
    ):

        line = norm(raw).strip()

        if "barrages stock" in line:
            active = True
            continue

        if "source :" in line:
            active = False

        if not active or not line:
            continue

        aliases = [
            name for name in ALIASES
            if line.startswith(name + " ")
        ]

        match = re.search(
            r"(?<![\d.,])(\d+[.,]\d{1,2})\s*$",
            line
        )

        if len(aliases) != 1 or match is None:

            rejections.append({
                "date": source["date_candidate"],
                "sha256": source["sha256"],
                "source_line": line_number,
                "raw_line": raw,
                "reason": "Unconfirmed label or stock"
            })

            continue

        alias = aliases[0]
        value = float(
            match.group(1).replace(",", ".")
        )

        records.append({
            "publisher": "Maa Dialna",
            "geo_type": "dam",
            "geo_code": ALIASES[alias],
            "geography": alias,
            "parent_basin": "Loukkos",
            "indicator": "dam_water_stock",
            "period": source["date_candidate"],
            "aggregation": "daily_snapshot",
            "value": value,
            "unit": "million_m3",
            "raw_value": match.group(1),
            "source_url": source["source_url"],
            "sha256": source["sha256"],
            "source_page": source["source_page"],
            "source_line": line_number,
            "raw_line": raw,
            "published_at": None,
            "observation_type": "official_candidate",
            "extraction_method": "ocr_text",
            "quality_status": "pending_visual_review"
        })

df = pd.DataFrame(records)

assert not df.empty

keys = ["geo_code", "indicator", "period"]

counts = df.groupby(keys)["value"].nunique()

conflicts = counts[
    counts > 1
].reset_index()[keys]

df = df.merge(
    conflicts.assign(conflict=True),
    on=keys, how="left"
)

df.to_parquet(
    OUTPUT / "dam_stock_provenance.parquet",
    index=False
)

clean = df[
    ~df["conflict"].eq(True)
].drop_duplicates(keys).drop(columns="conflict")

clean.to_parquet(
    OUTPUT / "dam_stock_complement_candidates.parquet",
    index=False
)

clean.to_csv(
    OUTPUT / "dam_stock_complement_candidates.csv",
    index=False
)

pd.DataFrame(rejections).to_csv(
    REPORTS / "dam_stock_rejected.csv",
    index=False
)

df[df["conflict"].eq(True)].to_csv(
    REPORTS / "dam_stock_conflicts.csv",
    index=False
)

print("\n===== DAM STOCK COMPLEMENT =====")
print("Documents:", len(inventory))
print("Source observations:", len(df))
print("Unique candidates:", len(clean))
print("Rejected lines:", len(rejections))
print("Conflicting keys:", len(conflicts))
print("Duplicate keys:", clean.duplicated(keys).sum())

print("\nCOVERAGE:")
print(clean.groupby("geo_code").agg(
    observations=("value", "size"),
    first_date=("period", "min"),
    last_date=("period", "max"),
    min_stock=("value", "min"),
    max_stock=("value", "max")
).to_string())

print("\nLATEST OBSERVATIONS:")
print(clean[
    clean["period"].eq(clean["period"].max())
][["geo_code", "value"]].to_string(index=False))
