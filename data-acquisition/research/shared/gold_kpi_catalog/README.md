# Catalogue des KPI Gold (candidat de recherche)

Définition et calcul des indicateurs clés par domaine pour la couche Gold de TERRAPULSE AI.

| Fichier | Contenu |
| --- | --- |
| [KPI_CATALOG_GOLD.md](KPI_CATALOG_GOLD.md) | Catalogue : 126 KPI par domaine, formules, méthodes, lecture, données manquantes par priorité |
| [build_gold_kpis.py](build_gold_kpis.py) | Calcul des KPI à partir de `data/lakehouse` (Silver et Gold existants) |
| [test_build_gold_kpis.py](test_build_gold_kpis.py) | Contrôles : clés uniques, identités comptables, cohérence catalogue ↔ code, tourisme sur données synthétiques |
| `output/` | Table des KPI, registre, modèle agricole, manifeste d'exécution |

## Entrées

Tous les Parquet de `data/lakehouse/silver` et `data/lakehouse/gold` au 26/11/2026, plus le manifeste BDS pour les libellés de dimensions. Les empreintes SHA-256 des fichiers lus sont dans `output/run_manifest.json`.

## Exécution

Depuis la racine du dépôt :

```powershell
python -m pip install -r data-acquisition\research\shared\gold_kpi_catalog\requirements.txt
python data-acquisition\research\shared\gold_kpi_catalog\build_gold_kpis.py
python -m pytest data-acquisition\research\shared\gold_kpi_catalog -q
```

## Résultat attendu

`63331 observations | 115/126 KPIs computed`. Les 11 KPI tourisme attendent `silver/observatoire_tourisme/tourism/tourism_observations_candidates.parquet` (schéma décrit dans le catalogue, §3.13).

## Statut

Candidat de recherche. Rien n'est écrit dans `data/lakehouse/gold` et la plupart des entrées Initiative 02 portent encore `publication_allowed: false`.
