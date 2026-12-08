# Analyse d'accès aux établissements de santé et aux écoles (Gold)

Issue 8. Calcule, pour Tanger–Tétouan–Al Hoceïma, l'accès de la population aux soins et aux écoles et l'écrit dans `data/lakehouse/gold/access_analytics/`, prêt à être tracé par le frontend.

| Fichier | Contenu |
| --- | --- |
| [build_access_gold.py](build_access_gold.py) | Calcul complet : réseau routier, temps de trajet, couverture, bassins, 2SFCA, indices, scénarios |
| [access_models.py](access_models.py) | Couche économétrique : poids des indices estimés sur les privations HCP, écart à l'accès attendu |
| [test_access_gold.py](test_access_gold.py) | 12 contrôles sur les tables Gold |

## Entrées

| Donnée | Fichier | Contrat |
| --- | --- | --- |
| Population | `silver/wordpop/mar_pop_2025_CN_100m_R2025A_v1_tta.tif` (WorldPop 2025, 100 m) | aucun pour l'instant |
| Santé | `candidates/ministry_health_facilities/tta-74a81fc5ef9ccd29` | `contracts-new/ministry_health_facilities.yaml` |
| Écoles (liste du ministère) | `candidates/school_roster/tta-08a1a22c2941d379` | `contracts-new/school_roster.yaml` |
| Écoles (points OSM) | `candidates/schools/tta-7b68b707690e67d1/school_facilities.geoparquet` | `contracts-new/school_facilities.yaml` |
| Privations (résultats) | `silver/hcp/pauvrete_multidimensionnelle_2025.xls`, année 2024, par commune | aucun pour l'instant |
| Géographie | `silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1` | `admin_areas.yaml`, `admin_boundaries.yaml` |
| Réseau routier | Extrait OpenStreetMap `.osm.pbf` du Maroc, hors dépôt (245 Mo), passé avec `--pbf` | licence ODbL |

## Exécution

Depuis la racine du dépôt :

```powershell
python -m pip install geopandas rasterio scipy osmium pyarrow statsmodels xlrd pytest
python data-acquisition\research\shared\access_analytics\build_access_gold.py --pbf C:\chemin\vers\morocco-261201.osm.pbf
python -m pytest data-acquisition\research\shared\access_analytics -q
```

Résultat attendu : `{"communes": 146, "territories": 9, "facilities": 1179, "grid_cells": 12468, "sites": 30, "estimates": 40}` et 12 tests réussis. Après une reconstruction, redémarrer le backend : il garde en mémoire les anciens fichiers. Le premier lancement lit le fichier OSM (environ 1 minute) et met le réseau en cache dans `research/local/access_analytics/` (ignoré par Git) ; un lancement complet prend ensuite environ 2 minutes.

## Sorties Gold

| Table | Grain | Usage frontend |
| --- | --- | --- |
| `commune_access_indicators.geoparquet` (+ `.csv`) | 146 communes, 97 colonnes, avec géométrie | Carte choroplèthe, fiche commune |
| `territory_access_indicators.parquet` (+ `.csv`) | 8 provinces et préfectures, région | Comparaisons, cartes de synthèse |
| `facility_catchments.geoparquet` | 1 179 établissements par couche | Marqueurs dimensionnés par population desservie |
| `access_grid_1km.parquet` | 12 468 cellules de 1 km | Carte de chaleur des temps d'accès |
| `siting_scenarios.parquet` (+ `.csv`) | 30 sites proposés | Marqueurs « scénarios d'implantation » |
| `access_model_estimates.parquet` (+ `.csv`) | 40 lignes : coefficients, erreurs-types, poids retenus | Page méthode, transparence |
| `manifest.json` | Empreintes des entrées, hypothèses | Traçabilité |

Clé de jointure : `geo_id` et `geography_vintage`, identiques à `admin_areas`. Les contrats sont dans `data/contracts-new/` (un YAML par table).

## Méthode

1. **Réseau.** Voies `highway` d'OSM dans l'emprise de la région : 2,76 millions de nœuds, 47 369 km. Vitesses en voiture par classe de voie (autoroute 100 km/h, nationale 65, secondaire 55, tertiaire 45, résidentielle 25, piste 15). Marche à 4,5 km/h sur toutes les voies sauf autoroutes et voies rapides.
2. **Temps de trajet.** Chaque cellule peuplée de 100 m est rattachée au nœud le plus proche ; le trajet entre la cellule et la route se fait à pied (distance × 1,3). Un Dijkstra multi-sources donne le temps jusqu'à l'établissement le plus proche.
3. **Couches.** Soins primaires (réseau RESSP, voiture et marche), hôpitaux généraux (codes `HIR`, `HR`, `HP`, `HPr`, voiture), écoles tous niveaux (liste du ministère géolocalisée et points OSM, marche), primaire, collège, lycée (marche).
4. **Couverture.** Part de la population à moins de 15, 30 et 60 minutes, temps moyen et médian pondérés par la population, population au-delà de 60 minutes.
5. **Bassins.** Population dont l'établissement est le plus proche, et population par médecin dans ce bassin.
6. **2SFCA.** Offre accessible par habitant : médecins à 30 minutes en voiture, écoles primaires à 30 minutes à pied. Corrige le défaut des ratios par commune, qui ignorent les habitants soignés ou scolarisés dans la commune voisine.
7. **Indices pondérés par les résultats (a).** Les privations HCP 2024 (mortalité infantile, scolarisation des enfants, taux de pauvreté) sont régressées sur les mesures d'accès standardisées, avec trois contrôles : commune rurale, densité, distance au chef-lieu de province. Une mesure n'entre dans un indice que si son coefficient a le signe attendu et un t ≥ 1,64 pour au moins un résultat ; son poids est la moyenne de ses coefficients positifs. L'indice est le rang centile du score pondéré (0 = mieux desservi, 100 = moins bien desservi).

   | Indice | Mesures retenues (poids) | Mesures écartées |
   | --- | --- | --- |
   | `health_access_index` | Rareté des médecins accessibles en 30 min, 2SFCA (0,75) ; temps à pied vers un centre de soins (0,25) | Temps vers l'hôpital : non significatif une fois les médecins accessibles pris en compte (les deux sont corrélés à 0,77) |
   | `school_access_index` | Temps à pied vers une école (1,00) | Habitants par école primaire (signe contraire à l'attendu) ; collèges pour 10 000 habitants (non significatif) |
   | `access_index` | Moyenne simple des deux indices | — |

   `priority_class` : quintiles de `access_index`. L'indice global vaut l'indice santé seul pour les 19 communes sans distances scolaires.
8. **Écart à l'accès attendu (b).** Le logarithme du temps médian est régressé sur la structure seule : commune rurale, densité, superficie, distance au chef-lieu (R² de 0,64 pour l'hôpital et 0,65 pour l'école). La valeur prédite est le temps « normal » d'une commune comparable ; l'écart donne `*_time_gap_min`, `*_time_gap_pct` et un profil :
   - `under_served` : au moins +25 % et +5 minutes par rapport à l'attendu, et au moins la moitié du seuil (30 min pour l'hôpital, 15 min pour l'école) ;
   - `remote_by_geography` : au-delà du seuil (60 min hôpital, 30 min école) sans être pire que l'attendu ;
   - `better_than_expected` : au moins −20 % et −5 minutes ;
   - `as_expected` : le reste.
9. **Scénarios d'implantation.** Couverture maximale gloutonne : chaque site ajouté est celui qui ramène le plus d'habitants non couverts sous le seuil (soins primaires 30 minutes, hôpital 60 minutes, école 30 minutes à pied).

## Limites

- **Population.** Tous les ratios utilisent WorldPop 2025, qui totalise 3,0 millions d'habitants dans la région (4,03 millions au RGPH 2024) et place peu d'habitants dans les grandes villes (193 000 à Tanger, 47 000 à Tétouan). Les ratios par habitant des communes urbaines sont donc flatteurs : 29 médecins pour 10 000 habitants à Tanger-Assilah.
- **Coordonnées des écoles.** 866 des 1 337 établissements de la liste ont des coordonnées. Elles manquent presque toutes à Ouezzane (0 à 4 %) et en grande partie à Al Hoceïma (28 à 32 % pour le primaire et le collège). Les distances scolaires sont laissées vides là où moins de 50 % des écoles ont un point : 19 communes, dont l'indice scolaire repose alors sur les seuls effectifs (`school_index_basis = counts_only`).
- **Temps théoriques.** Vitesses à vide par classe de voie, sans relief, sens uniques, trafic ni état des pistes. L'accessibilité théorique n'est pas la disponibilité effective des soins.
- **Modèles.** 146 communes en coupe : les coefficients sont des associations, pas des effets causaux. Le lien entre temps d'accès à l'école et non-scolarisation disparaît quand on contrôle le niveau de 2014. Les résidus sont corrélés entre communes voisines (I de Moran de 0,15 à 0,25, p < 0,01), donc les t sont optimistes. Le relief n'est pas dans les contrôles, faute de modèle de terrain dans le dépôt.
- **Âge.** La population totale sert de dénominateur pour les écoles ; les rasters WorldPop par âge permettraient de cibler les 6–17 ans.
- **Offre privée.** Les cliniques et écoles privées ne sont pas dans les effectifs.
