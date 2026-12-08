# Expansion urbaine 1975–2030 (Gold)

Mesure l'évolution du bâti et de la population de Tanger–Tétouan–Al Hoceïma à partir de GHSL, et l'écrit dans `data/lakehouse/gold/urban_expansion/`, prêt à être tracé par le frontend.

| Fichier | Contenu |
| --- | --- |
| [build_expansion_gold.py](build_expansion_gold.py) | Découpage des rasters GHSL, séries par commune, indicateurs, grille de 1 km |

## Entrées

| Donnée | Emplacement | Remarque |
| --- | --- | --- |
| GHSL R2023A, 1 km, Mollweide (JRC) | `data-acquisition/research/local/ghsl/*.zip`, hors dépôt (6,6 Go) | `BUILT_S` (surface bâtie), `BUILT_V` (volume), `POP` (population), `SMOD` (degré d'urbanisation). 12 dates de 1975 à 2030 ; la population manque pour 1995, 2015 et 2020 |
| Bâtiments et lieux Overture | `silver/overture_maps/manual-ee16f00e790dc5db` | Une seule date, sans année de construction : sert de contrôle, pas à mesurer une évolution |
| Géographie | `silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1` | 146 communes |
| Indices d'accès | `gold/access_analytics/commune_access_indicators.geoparquet` | Facultatif : croise croissance et accès aux services |

## Référence vectorielle et indicateurs de comparaison

- **Couche de référence.** Utiliser les entités `building` du thème [Overture Maps Buildings](https://docs.overturemaps.org/guides/buildings/) pour les huit provinces et préfectures de TTA. Overture donne la priorité à OpenStreetMap et complète la couverture avec des sources dont Microsoft. Conserver les attributions et vérifier la couverture de chaque territoire avant publication. Le millésime de l’extrait local reste inconnu.
- **Comparaisons entre communes.** Privilégier la surface couverte par les emprises (m²) et la densité bâtie (surface couverte divisée par la surface de la commune, en %). Pour ces indicateurs, découper les emprises aux limites communales et calculer leur union dans un système de coordonnées équivalent afin de compter les recouvrements une seule fois. Le contrôle Overture actuel affecte chaque emprise entière à la commune de son centroïde. Les nombres de polygones restent utiles pour le contrôle des données.
- **Enrichissement temporel facultatif.** Pour les besoins de hauteur, de volume ou d’évolution annuelle, évaluer [Google Research Open Buildings 2.5D Temporal V1](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1), qui fournit des estimations annuelles de présence et de hauteur de 2016 à 2023 à une résolution effective de 4 m. Agréger par commune ou cellule avec un seuil de présence validé localement, conserver les surfaces sans données et calculer le volume estimé en multipliant les surfaces détectées par les hauteurs correspondantes. Comparer les années sur une couverture commune et publier le résultat comme estimation dérivée.

## Exécution

Depuis la racine du dépôt :

```powershell
python -m pip install geopandas rasterio pyproj pyarrow pytest
python data-acquisition\research\shared\urban_expansion\build_expansion_gold.py --ghsl data-acquisition\research\local\ghsl
python -m pytest tests\test_expansion_api.py -q
```

Résultat attendu : `{"communes": 146, "commune_series": 1752, "territories": 9, "territory_series": 108, "grid_cells": 4777}` et 4 tests réussis. Le calcul prend environ une minute. Redémarrer le backend après une reconstruction.

## Sorties Gold

| Table | Grain | Usage frontend |
| --- | --- | --- |
| `commune_expansion_indicators.geoparquet` (+ `.csv`) | 146 communes, avec géométrie | Carte par commune |
| `commune_expansion_series.parquet` (+ `.csv`) | Commune × date (12 dates) | Courbes de la fiche commune |
| `territory_expansion_indicators.parquet`, `territory_expansion_series.parquet` (+ `.csv`) | 8 provinces et préfectures, région | Comparaisons |
| `expansion_grid_1km.parquet` | 4 777 cellules bâties ou habitées | Carte du front d'urbanisation |
| `manifest.json` | Fichiers GHSL lus, hypothèses, totaux | Traçabilité |

Clé de jointure : `geo_id` et `geography_vintage`. Contrats dans `data/contracts-new/`.

## Méthode

1. **Découpage.** Chaque raster mondial est lu dans son zip sur l'emprise de la région. Une cellule de 1 km est rattachée à la commune qui contient son centre (16 188 cellules).
2. **Séries.** Par commune et par date : surface bâtie (km²), volume bâti, population, hauteur moyenne (`volume / surface`), surface bâtie par habitant, nombre de cellules urbaines (classes SMOD 21 à 30).
3. **Expansion.** Surface gagnée et croissance 2000–2020, rythme annuel moyen 1975–2000 et 2000–2020, part du territoire bâtie.
4. **Étalement ou densification (indicateur ODD 11.3.1).** `lcrpgr = taux de consommation d'espace / taux de croissance de la population`, avec `taux = ln(valeur_2025 / valeur_2010) / 15`. Profil :
   - `stable` : moins de 5 % de bâti supplémentaire ;
   - `building_without_population_growth` : le bâti progresse, la population non ;
   - `sprawl` : ratio supérieur à 1,25 ;
   - `densification` : ratio inférieur à 0,8 ;
   - `balanced` : entre les deux.
5. **Croissance et services.** Une commune est « en croissance » si sa croissance de population 2010–2025 est dans le tiers supérieur, « mal desservie » si son indice d'accès est dans le tiers supérieur. Le croisement donne `growth_access_profile`.
6. **Grille.** `first_built_year` est la première date où la cellule atteint 2 % de surface bâtie (20 000 m²). La grille porte aussi la part bâtie à quatre dates, la population 2000 et 2025, la hauteur moyenne et la classe SMOD.
7. **Contrôle Overture.** Nombre de bâtiments, surface des emprises et nombre de lieux par commune ; `overture_to_ghsl_built_ratio_2025` compare les emprises à la surface bâtie GHSL.

## Résultats de la région

| | 1975 | 2000 | 2020 | 2025 (projection) |
| --- | --- | --- | --- | --- |
| Surface bâtie (km²) | 29,2 | 41,4 | 64,3 | 67,3 |
| Population GHSL (millions) | 1,69 | 2,91 | non fournie | 4,27 |
| Hauteur moyenne du bâti (m) | 7,5 | 7,6 | 6,9 | 6,8 |

72 communes en étalement, 37 en densification, 28 à l'équilibre, 9 stables. 12 communes sont à la fois en croissance et mal desservies.

## Limites

- **2025 et 2030 sont des projections** de GHSL, pas des observations. Les indicateurs 2010–2025 en dépendent.
- **Population.** GHSL répartit des totaux de recensement selon le bâti ; ce n'est pas un comptage. Son total 2025 (4,27 millions) est proche du RGPH 2024 (4,03 millions), contrairement à WorldPop (3,0 millions) utilisé par l'analyse d'accès.
- **Bâti rural sous-estimé.** Overture totalise 120 km² d'emprises contre 67 km² de surface bâtie GHSL. Les deux concordent dans les villes (ratio de 0,8 à 1,2) mais GHSL manque une grande partie de l'habitat rural dispersé (ratio médian de 3,4 par commune).
- **Résolution.** À 1 km, l'extension d'un petit douar est invisible. La grille est fiable pour les villes et leurs périphéries.
- **Overture** est un instantané non daté : aucune évolution n'en est tirée.
