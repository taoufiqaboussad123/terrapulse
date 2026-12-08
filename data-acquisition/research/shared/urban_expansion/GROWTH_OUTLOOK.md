# Directions d'expansion, extension future et espaces verts exposés (Gold)

[build_growth_outlook.py](build_growth_outlook.py) écrit `data/lakehouse/gold/urban_growth_outlook/`.

## Entrées

| Donnée | Emplacement |
| --- | --- |
| GHS-BUILT-S R2023A, **100 m**, tuile R5_C18, 1975, 1990, 2000, 2010, 2020, 2030 ([JRC](https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_S_GLOBE_R2023A/)) | `data-acquisition/research/local/ghsl_100m/*.zip`, hors dépôt (67 Mo) |
| ESA WorldCover **2021 v200**, 10 m, tuiles N33W006 et N33W009 | `data/lakehouse/bronze/worldcover/`, hors dépôt (deux tuiles dépassent 100 Mo) |
| Copernicus DEM GLO-30, 30 m, tuiles N34 et N35, W004 à W007 | `data/lakehouse/bronze/dem/`, hors dépôt |
| Bâtiments Overture, limites administratives | `silver/` |

## Reproduire

```powershell
python -m pip install geopandas rasterio pyproj pyarrow scipy scikit-learn pytest
python data-acquisition\research\shared\urban_expansion\build_growth_outlook.py
python -m pytest tests\test_growth_api.py -q
```

Environ cinq minutes. Redémarrer ensuite le backend.

## Méthode

1. **Cellule urbaine** : cellule de 100 m (1 ha) dont au moins 10 % de la surface est bâtie.
2. **Directions passées.** Les noyaux urbains de 2000 (30 ha et plus) reçoivent les cellules devenues urbaines entre 2000 et 2020 à moins de 3 km. Ces cellules sont réparties en huit secteurs autour du centre du noyau. Une flèche est tracée pour un secteur qui a pris plus d'un huitième de la croissance et au moins 10 ha. Elle part de l'ancienne limite urbaine et va jusqu'à la partie extérieure de la croissance. Sur 7 723 ha urbanisés, 5 600 ha appartiennent à un noyau fléché ; le reste est dispersé.
3. **Extension future.** Trois scénarios :
   - `ghsl_2030` : la projection 2030 du JRC, telle quelle ;
   - `trend_2030` : chaque province garde son rythme de 2000–2020 ; un modèle (moyenne de 10 gradient boosting) place ces hectares selon le bâti alentour, la distance à la limite urbaine, la croissance récente à proximité et la pente ;
   - `trend_2040` : la même chose, dix ans de plus. Les cellules en eau sont exclues, ainsi que celles dont la pente moyenne dépasse **17,1°**. Ce seuil n'est pas réglementaire : 99 % des cellules urbanisées entre 2000 et 2020 sont moins pentues. Il écarte 36 % du territoire. La pente est calculée à 30 m en UTM, puis moyennée par cellule.
4. **Déjà construit.** Une cellule projetée où les emprises Overture couvrent déjà 10 % est comptée à part (`already_built_ha`) : ce n'est ni une extension future ni une perte.
5. **Espaces verts.** Surface WorldCover 2021 (arbres, arbustes, prairies, cultures, zones humides) dans les cellules futures. `green_at_risk_ha` suppose la cellule entière convertie (estimation haute) ; `green_sealed_low_ha` ne compte que la surface des bâtiments, 14,5 % d'une cellule nouvellement urbaine (estimation basse).

## Contrôle du modèle

Entraîné sur 2000–2010 seulement, il doit placer les 3 088 ha urbanisés entre 2010 et 2020.

| | Cellule exacte | À moins de 300 m |
| --- | --- | --- |
| Modèle avec pente | 41,4 % | 83,1 % |
| Modèle sans pente | 41,0 % | 82,8 % |
| Au plus près de la limite urbaine | 14 % | 57 % |
| Au hasard à moins de 500 m | 3 % | 28 % |

Le nombre d'hectares par province est donné au modèle dans ce test : il mesure la localisation, pas la quantité. **La pente n'améliore pas la précision de façon mesurable** : sur 10 graines aléatoires, un modèle seul obtient 38,8 % avec pente et 38,7 % sans (écart-type d'environ 1,5 point). Le bâti existant occupe déjà les terrains plats et porte cette information. La pente sert à écarter les cellules trop raides (77 cellules de la tendance 2040 en v0.1.0). Les 10 modèles sont moyennés parce qu'un seul varie de 36 à 41 % selon la graine.

## Résultats de la région

| | GHSL 2030 | Tendance 2030 | Tendance 2040 |
| --- | --- | --- | --- |
| Nouvelles cellules urbaines (ha) | 1 416 | 2 471 | 5 290 |
| Déjà construites aujourd'hui (ha) | 58 | 1 392 | 2 436 |
| Espaces verts exposés, estimation haute (ha) | 1 230 | 1 728 | 3 954 |
| Espaces verts sous bâtiments, estimation basse (ha) | 179 | 251 | 575 |
| dont cultures, estimation haute (ha) | 409 | 382 | 900 |

Les cultures exposées d'ici 2040 représentent 0,3 % des 285 459 ha de cultures de la région, mais 7,3 % à Bni Bouayach, 6,3 % à Imzouren, 4,9 % à Martil, 3,9 % à Tétouan et à M'diq, 3,5 % à Tanger (communes de plus de 100 ha de cultures).

## Limites

- **Scénarios, pas prévisions.** Ni plan d'aménagement, ni zone protégée, ni projet routier n'entrent dans le modèle. Une cellule violette indique un secteur probable, pas une parcelle.
- **Désaccord entre scénarios.** GHSL et la tendance ne partagent que quelques dizaines de cellules en 2030 : GHSL crée surtout des noyaux isolés, la tendance prolonge et comble les bords existants. Les totaux sont plus solides que les emplacements.
- **GHSL est lui-même modélisé.** Ses dates sont interpolées entre des images satellite, ce qui rend 2010–2020 plus facile à prédire que la réalité. L'habitat rural dispersé est sous-estimé.
- **Pente.** Le Copernicus DEM est un modèle de surface : arbres et bâtiments y créent de fausses pentes. `ghsl_2030` est gardé tel quel ; 77 de ses cellules dépassent le seuil.
- **Prairies.** La classe « prairies » de WorldCover comprend des friches et terrains vagues périurbains. Les cultures sont la classe à utiliser pour l'agriculture ; WorldCover ne dit ni la culture, ni l'irrigation, ni le rendement.
- **Les cartes WorldCover 2020 et 2021 ne sont pas comparables** (algorithmes différents) : aucune perte passée n'en est tirée.

## Usage pour l'agriculture

`growth_outlook` se joint par `geo_id` : `cropland_at_risk_ha / cropland_today_ha` donne la part des cultures exposées par commune ou province, à croiser avec les superficies et productions HCP. Les deux sources ne mesurent pas la même chose : appliquer la part, pas les hectares.
