# Données utilisées par la carte

Sources et code des trois analyses affichées sur la carte (accès aux services, expansion urbaine, extension future) et de la couche des bâtiments. État au 2 décembre 2026. Les autres dossiers de `shared/` ont leur propre documentation.

## Code de traitement

| Script | Gros fichiers traités | Résultats |
| --- | --- | --- |
| [build_expansion_gold.py](urban_expansion/build_expansion_gold.py) | GHSL 1 km (6,4 Go) : lit chaque carte mondiale dans son zip et découpe la région | [gold/urban_expansion](../../../data/lakehouse/gold/urban_expansion) |
| [build_growth_outlook.py](urban_expansion/build_growth_outlook.py) | GHSL 100 m, WorldCover, Copernicus DEM, bâtiments Overture | [gold/urban_growth_outlook](../../../data/lakehouse/gold/urban_growth_outlook) |
| [build_access_gold.py](access_analytics/build_access_gold.py) et [access_models.py](access_analytics/access_models.py) | OpenStreetMap Maroc (245 Mo), WorldPop | [gold/access_analytics](../../../data/lakehouse/gold/access_analytics) |

Les bâtiments Overture sont lus directement par [backend/buildings.py](../../../backend/buildings.py), sans traitement préalable.

Chaque dossier de résultats contient un `manifest.json` avec ses entrées et ses hypothèses. Commandes et méthodes : [accès](access_analytics/README.md), [expansion](urban_expansion/README.md), [extension future](urban_expansion/GROWTH_OUTLOOK.md).

## Sources

Chemins depuis la racine du dépôt. « Non » : fichier absent de GitHub, à se transmettre dans l'équipe ou à reprendre chez l'éditeur pour recalculer.

| Donnée | Usage | Emplacement | Sur GitHub |
| --- | --- | --- | --- |
| GHSL R2023A, 1 km, 1975–2030 (surface bâtie, volume, population, degré d'urbanisation) | Expansion urbaine | `data-acquisition/research/local/ghsl/` | Non |
| GHSL R2023A, surface bâtie, 100 m, 6 dates | Directions et extension future | `data-acquisition/research/local/ghsl_100m/` | Non |
| ESA WorldCover 2021 v200, 10 m | Espaces verts et cultures | `data/lakehouse/bronze/worldcover/` | Non |
| Copernicus DEM GLO-30, 30 m | Pente | `data/lakehouse/bronze/dem/` | Non |
| Overture, 770 027 bâtiments et 16 444 lieux | Couche des bâtiments, cellules déjà construites, contrôles | `data/lakehouse/bronze/overture_maps/` (copie identique dans `silver/`) | Oui (copie bronze) |
| OpenStreetMap, extrait Maroc `morocco-261201.osm.pbf` | Réseau routier, temps de trajet | Hors dépôt, passé avec `--pbf` | Non |
| WorldPop 2025, 100 m | Population de l'analyse d'accès | `data/lakehouse/silver/wordpop/` | Non |
| Établissements de santé du ministère | Accès aux soins | `data/lakehouse/candidates/ministry_health_facilities/` | Oui |
| Liste des écoles du ministère, points scolaires OSM | Accès aux écoles | `data/lakehouse/candidates/school_roster/`, `data/lakehouse/candidates/schools/` | Oui |
| HCP, pauvreté multidimensionnelle, année 2024 | Poids des indices d'accès | `data/lakehouse/silver/hcp/` | Non |
| Limites administratives, 146 communes | Toutes les analyses | `data/lakehouse/silver/administrative_geography/` | Non |

Les tuiles WorldCover 2020 et celles situées au nord de la région (N36) sont présentes mais non utilisées. La carte 2020 suit un autre algorithme et n'est pas comparable à celle de 2021.

## Eau et agriculture

Données de `data/lakehouse/bronze/water_agriculture/` (12 Go, absentes de GitHub), traitées par [water_agriculture](water_agriculture/README.md) vers [gold/water_agriculture](../../../data/lakehouse/gold/water_agriculture).

| Donnée | Usage | Période utilisée |
| --- | --- | --- |
| CHIRPS v3 RNL, 0,05°, jour | Pluie, SPI, périodes sèches | 1981 au 31/10/2026 |
| IMERG V07, 0,1°, 30 min | Intensité de pluie | 2018 au 30/11/2026 |
| ERA5-Land, 0,1°, heure | Température, humidité du sol | 1981 au 25/11/2026 |
| FAO WaPOR v3, 100 m | Évapotranspiration, biomasse | 2018 au 20/11/2026 |
| GloFAS v4 (Open-Meteo), 30 points | Débits simulés | 2018 au 31/05/2025 |
| HydroBASINS et HydroRIVERS v1 | Bassins, contrôle des points de débit | Référentiel |

S'y ajoutent des tables déjà présentes en Silver : MODIS, céréales BDS HCP, bulletins Maa Dialna, ménages du RGPH 2014, annuaire des régions 2021.

## Téléchargement du 2 décembre 2026

Un seul jeu de données a été téléchargé pour l'extension future : **GHS-BUILT-S R2023A, 100 m**, Commission européenne, Centre commun de recherche (JRC).

- Source : <https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_S_GLOBE_R2023A/>
- Contenu : 6 fichiers zip (67 Mo), tuile R5_C18, années 1975, 1990, 2000, 2010, 2020 et 2030. 2030 est une projection.
- Fichiers : `GHS_BUILT_S_E{année}_GLOBE_R2023A_54009_100_V1_0_R5_C18.zip`
- Empreintes SHA-256 : `inputs` du [manifest](../../../data/lakehouse/gold/urban_growth_outlook/manifest.json)

WorldCover et Copernicus DEM ont été fournis par l'équipe. GHSL 1 km, OpenStreetMap et Overture étaient déjà disponibles ; la date de leur téléchargement n'est pas documentée ici.
