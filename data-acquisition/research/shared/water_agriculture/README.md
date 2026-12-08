# Eau et agriculture : tables Gold P0

Première livraison de la spécification `TERRAPULSE_WATER_AGRICULTURE_GOLD_SPECIFICATION` : les faits P0, le registre des indicateurs et l'état des sources. Candidat de recherche, à relire avant publication.

## Exécution

Depuis la racine du dépôt. Il faut les données de `data/lakehouse/bronze/water_agriculture/`, les tuiles WorldCover 2021 et les tables Silver listées dans [DATASETS.md](../DATASETS.md).

```powershell
python data-acquisition/research/shared/water_agriculture/extract_daily.py
python data-acquisition/research/shared/water_agriculture/extract_wapor.py
python data-acquisition/research/shared/water_agriculture/build_gold.py
python -m pytest data-acquisition/research/shared/water_agriculture -q
```

Les deux premiers scripts écrivent les moyennes par territoire dans `data/lakehouse/silver/water_agriculture/`. Le troisième écrit `data/lakehouse/gold/water_agriculture/` et ne remplace la version précédente que si tous les contrôles bloquants passent.

## Tables

| Table | Contenu |
| --- | --- |
| `dim_territory` | Région, 8 provinces, 146 communes, 30 bassins HydroBASINS de niveau 8, 30 points GloFAS, agence du Loukkos |
| `dim_indicator` | 55 indicateurs : unité, définition, référence, priorité, agrégation permise |
| `fact_kpi` | Toutes les valeurs d'indicateurs, une ligne par territoire, période, source et masque |
| `fact_hydroclimate_daily` | Pluie, intensité, température, humidité du sol par jour depuis 1981 |
| `fact_agri_period` | WaPOR par décade, mois et année, céréales officielles, NDVI |
| `fact_discharge_daily` | Débits simulés GloFAS |
| `fact_water_stock` | Réserves du Loukkos, total et par barrage (19 bulletins) |
| `fact_source_health`, `bridge_lineage` | Dernière date, ancienneté et empreinte de chaque source |
| `geo_hydrology.geoparquet` | Contours des bassins et points de débit |

Schémas : `data/contracts-new/water_agriculture_*.yaml`. `fact_hydroclimate_daily` (138 Mo) n'est pas sur GitHub ; les autres tables suffisent pour les indicateurs mensuels, de campagne et annuels.

## API et écrans

L'API `/api/water-agriculture` ([backend](../../../../backend/README.md)) sert ces tables. La page « Eau et agriculture » ([frontend](../../../../frontend/README.md)) les affiche.

## Règles

- Moyenne pondérée par la surface des cellules valides. Sous 50 % de couverture, la valeur est retirée (`insufficient_coverage`) ; de 50 à 90 %, elle est marquée `partial_coverage`.
- Un jour ou une demi-heure manquante laisse la période vide. Une valeur absente n'est jamais un zéro.
- Références : 1991–2020 pour la pluie, 2001–2020 pour la température, le sol et le NDVI, 2018–2025 pour WaPOR. Campagne : septembre à août. Heures en UTC.
- Les identifiants de `KPI_CATALOG_GOLD.md` sont conservés, ainsi que leurs formules pour les céréales, le NDVI et les barrages. Une seule définition change : `CLI_SEASON_RAIN_CUM_PCT` vaut 100 à la normale, comme le demande la spécification, alors que le catalogue publiait l'écart (0 à la normale).
- Masque cultures : part de la classe 40 de WorldCover 2021 dans chaque cellule de 100 m. Il désigne des cultures en général, pour une seule année. Il n'indique pas l'espèce cultivée.

## Contrôles

Le détail chiffré est dans `manifest.json`, section `validation`.

| Contrôle | Résultat |
| --- | --- |
| CHIRPS et la table mensuelle déjà publiée | Corrélation 0,9999, écart moyen absolu 0,5 mm par mois |
| ERA5-Land et la table mensuelle déjà extraite | Température à 0,01 °C près, pluie à 0,1 mm près |
| AETI et la somme de ses composantes E, T et I | Identiques |
| Total du Loukkos moins les 12 barrages lus par OCR | Reste stable, 23,2 à 23,8 Mm³ sur 19 jours : les chiffres numérisés sont cohérents entre eux |
| Recensement 2014 | 146 communes sur 146 ; la moyenne pondérée des communes redonne le chiffre régional |
| ONEE 2020 | La somme des provinces redonne le total régional |

Les sources de pluie ne s'accordent pas entre elles. Depuis 2018, IMERG donne environ 15 % de pluie de moins que CHIRPS en moyenne des provinces, avec un écart moyen de 22 mm par mois. Les deux séries restent séparées. La couche de pluie de WaPOR reproduit CHIRPS et ne constitue pas une confirmation indépendante.

## Limites

- **Échelle.** Une cellule ERA5-Land couvre environ 100 km², une cellule CHIRPS environ 25 km². `climate_support` signale les communes plus petites qu'une cellule : leur valeur est celle d'une zone plus large.
- **Intensités IMERG.** Elles décrivent la moyenne du territoire et sous-estiment les pics locaux. Elles ne servent pas à dimensionner un ouvrage ni à cartographier une inondation.
- **Débits.** GloFAS s'arrête au 31/05/2025. Seuls les points `plausible` ont un débit moyen compris entre 0,5 et 2 fois la référence HydroRIVERS. Ce critère n'est pas celui des 11 correspondances favorables du travail WA02.
- **Barrages.** 19 jours, du 29/10 au 23/11/2026, lus par OCR et en attente de revue visuelle.
- **Accès à l'eau.** Chiffres de 2014. Le classeur ménages du RGPH 2024 n'est pas sur ce poste.
- **NDVI.** Les données s'arrêtent en décembre 2025.
- **SPI en été.** Les normales sont très faibles : un SPI court à la fin de l'été réagit à quelques millimètres.
- **Cultures.** NPP et biomasse concernent toute la végétation et ne sont pas des rendements.

## Non construit

- `fact_event`, `fact_prediction` et `fact_scenario` : la spécification les place après la validation des faits P0.
- L'humidité relative du sol WaPOR (unité non résolue), le rayonnement et l'épaisseur de neige ERA5-Land (anomalies signalées), ERA5-Land Hydro (1981–1984 et 2025 seulement).
- L'actualisation automatique. `fact_source_health` propose une fréquence de vérification ; le seuil d'ancienneté de 62 jours est provisoire.
- Les statistiques nationales CKAN et les documents SRAT, qui ne sont pas qualifiés à l'échelle régionale.
