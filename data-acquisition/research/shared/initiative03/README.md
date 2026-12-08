# TERRAPULSE AI — Kit de livraison initiative 03

Ce kit ne contient pas les Parquet locaux. Il assemble, contrôle et publie une copie des fichiers que les scripts d'acquisition ont déjà produits sur le poste de travail. Aucun téléchargement de source n'est relancé. Aucun fichier dans `research/local`, `research/shared/initiative02`, Silver ou Gold n'est modifié.

## Exécution (PowerShell)

Depuis la racine du dépôt, extraire les cinq fichiers du ZIP dans un même dossier, puis :

```powershell
$kit = "$HOME\Downloads\TERRAPULSE_INITIATIVE03_DELIVERY"
& "$kit\publish_initiative03.ps1"
```

La première exécution prépare `data-acquisition/research/shared/initiative03` sans indexer ni pousser. Vérifier `DELIVERY_VALIDATION.json`, `DELIVERY_DATASET_CATALOG.csv`, `reports/DELIVERY_CORRECTIONS.csv`, les éventuels fichiers optionnels manquants, les règles AGENTS.md et les droits de redistribution (notamment tourisme après authentification). La préparation n'est pas une homologation sémantique.

```powershell
& "$kit\publish_initiative03.ps1" -Publish
```

La publication est limitée à `research/shared/initiative03`, sur la branche `3-implement-source-acquisition-and-validated-lakehouse-publication`. Aucun force-add, force-push, merge ou changement de branche. Le script vérifie les empreintes des fichiers et des blobs Git indexés. Si la préparation échoue, les fichiers locaux restent intacts. Si un dossier de livraison existe, il est vérifié, jamais écrasé. En cas d'échec de push après commit, vérifier `git status`, `git log -1` et la divergence distante avant toute nouvelle action.

Attendu après les corrections : 10 tables de faits candidates, 3 097 observations (3 086 numériques, 11 nulles IPAI), 2 références (22 lignes). Les archives brutes, images OCR, TSV OCR et textes de pages complets ne sont pas partagés. Les rapports et Parquet de provenance sont de la documentation, pas des tables de faits à ingérer.

Python 3.12+, pandas, numpy et pyarrow requis ; les scripts d'acquisition historiques conservent leurs dépendances propres. Le kit valide les données réelles uniquement lors de son exécution locale.
