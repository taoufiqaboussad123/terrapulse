from pathlib import Path
import pandas as pd
import json
import hashlib

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging" / "investment"

source = json.loads(
    (OUTPUT / "source_manifest.json")
    .read_text(encoding="utf-8")
)

original = BASE / source["file"]

assert hashlib.sha256(
    original.read_bytes()
).hexdigest() == source["sha256"]

# Transcription explicite des tableaux sources.
# None signifie non renseigné, jamais zéro.

columns = [
    "project_id", "project_name", "sector",
    "project_status", "total_cost_mdh",
    "cp_2026_mdh", "tefc_pct", "tepc_pct",
    "cp_2027_mdh", "cp_2028_mdh",
    "cp_2029_mdh", "source_page", "notes"
]

projects = [
    (
        "INV001", "Barrage Ghiss", "water",
        "completed_2025", 1201.90,
        None, None, None, None, None, None, 14,
        "Cout hors expropriation"
    ),
    (
        "INV002", "Medina de Tanger", "culture",
        "completed_2025", 850,
        None, None, None, None, None, None, 14, ""
    ),
    (
        "INV003", "Agropole du Loukkos", "agriculture",
        "completed_2025", 116,
        None, None, None, None, None, None, 14,
        "Cout hors site; contribution Etat 100 MDH"
    ),
    (
        "INV004", "Abattoir de Tetouan", "agriculture",
        "completed_2025", 40,
        None, None, None, None, None, None, 14, ""
    ),
    (
        "INV005", "Hopital provincial Ouezzane", "health",
        "ongoing", 594,
        60, 35, 70, 75.73, 282.19, 27.86, 15, ""
    ),
    (
        "INV006", "Barrage Bou Ahmed", "water",
        "ongoing", 2429.05,
        126.1, 0, 3, 277.50, 604, 659.20, 15,
        "Cout hors expropriation"
    ),
    (
        "INV007", "Barrage TFER", "water",
        "ongoing", 1307.5,
        126.6, None, None, 76.60, 334, 539.20, 15,
        "En cours adjudication; cout hors expropriation"
    ),
    (
        "INV008", "Route Tanger Ksar Sghir", "transport",
        "ongoing", 350,
        30, 6.6, 9.3, 50, None, None, 15, ""
    ),
    (
        "INV009", "Route rurale 408 Ouezzane", "transport",
        "ongoing", 120,
        50, 30.6, 16.6, 50, None, None, 15, ""
    ),
    (
        "INV010", "Capacite electrique Tanger Tech",
        "industry", "ongoing", 891,
        150, None, None, 150, 150, None, 15,
        "Marches en cours de lancement"
    ),
    (
        "INV011", "Raccordement Tanger Tech", "industry",
        "ongoing", 935,
        74.05, 72, 65, 41.95, None, None, 15, ""
    ),
    (
        "INV012", "Perimetre Sidi Redouane", "agriculture",
        "ongoing", 750,
        50, 0, 5, 75, 150, 150, 15, ""
    ),
    (
        "INV013", "Dar Khrofa tranche 2", "agriculture",
        "ongoing", 502,
        143, 0, 10, 206, 50, 1, 15, ""
    ),
    (
        "INV014", "Campus universitaire Al Hoceima",
        "education", "ongoing", 335,
        50, 60.6, 95, 20, 20, None, 16, ""
    ),
    (
        "INV015", "Complexe portuaire TMSA", "logistics",
        "public_enterprise_program", 42225,
        None, None, None, 1253, None, None, 18, ""
    ),
    (
        "INV016", "Plateformes industrielles TMSA",
        "industry", "public_enterprise_program", 12686,
        None, None, None, 823, None, None, 18, ""
    ),
    (
        "INV017", "Ports secs TMSA", "logistics",
        "public_enterprise_program", 1089,
        None, None, None, 442, None, None, 18, ""
    ),
    (
        "INV018", "Nouveau terminal aeroport Tanger",
        "transport", "public_enterprise_program", 3000,
        None, None, None, 900, None, None, 18, ""
    ),
    (
        "INV019", "Developpement aeroport Tetouan",
        "transport", "public_enterprise_program", 420,
        None, None, None, 100, None, None, 18, ""
    ),
    (
        "INV020", "Grand Stade de Tanger", "sport",
        "public_enterprise_program", 2781,
        None, None, None, 494, None, None, 18, ""
    )
]

df = pd.DataFrame(projects, columns=columns)

df["publisher"] = source["publisher"]
df["source_document"] = source["document"]
df["sha256"] = source["sha256"]
df["budget_vintage"] = 2027
df["geo_type"] = "region"
df["geography"] = "Tanger-Tetouan-Al Hoceima"
df["execution_reference_date"] = df[
    "project_status"
].map({"ongoing": "2026-06-30"})

df["published_at"] = None
df["extraction_method"] = "manual_table_transcription"
df["quality_status"] = "pending_review"

assert df["project_id"].is_unique

for field in ["tefc_pct", "tepc_pct"]:
    assert df[field].dropna().between(0, 100).all()

df.to_csv(
    OUTPUT / "investment_projects_candidates.csv",
    index=False, encoding="utf-8-sig"
)

df.to_parquet(
    OUTPUT / "investment_projects_candidates.parquet",
    index=False
)

print("\n===== INVESTMENT NORMALIZATION =====")
print("Projects:", len(df))
print("Duplicate IDs:", df["project_id"].duplicated().sum())
print(df.groupby("project_status").size().to_string())

print("\nMissing values:")
print(df[columns[4:11]].isna().sum().to_string())
