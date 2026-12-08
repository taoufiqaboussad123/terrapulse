# Besoins en eau potable jusqu'en 2030

Combien d'eau potable faudra-t-il livrer en 2030, et où ? Ce sont des **scénarios** calculés à partir de volumes et de recensements officiels, pas des prévisions officielles. Candidat de recherche, à relire avant publication.

```powershell
python data-acquisition/research/shared/water_needs/build_water_needs.py
python -m pytest data-acquisition/research/shared/water_needs -q
```

Le script lit des fichiers déjà présents dans le dépôt ou sur le poste et écrit `data/lakehouse/gold/water_needs/`.

## Sources

| Donnée | Document | Échelle | Années |
| --- | --- | --- | --- |
| Eau produite et vendue par l'ONEE | HCP, *Le Maroc des régions 2018*, tableau « Eau potable » | Région | 2016, 2017 |
| Idem | HCP, *Annuaire statistique des régions 2021*, tableau 5-20 (déjà dans `water_agriculture`) | Province | 2020 |
| Idem | HCP, *Annuaire statistique du Maroc 2022* (PDF), tableau 5-20 | Province | 2021 |
| Population légale | HCP, recensements 2014 et 2024 | Commune | 1er septembre |
| Projection de population | HCP, BDS I2782, faite avant le recensement 2024 | Province | 2014–2030 |
| Ménages raccordés à l'eau courante | HCP, recensement 2014 | Commune | 2014 |

Les chemins et empreintes sont dans `manifest.json`.

## Méthode

- **Eau livrée** = ventes de l'ONEE à ses abonnés + ventes aux régies et concessionnaires. L'eau *produite* dans une province n'est pas celle qu'elle utilise : Fahs-Anjra produit 72 millions de m³ et en utilise 3.
- **Zones.** Une zone est une province. Tétouan et M'Diq-Fnideq sont regroupées, car l'eau vendue à leur distributeur est enregistrée à M'Diq-Fnideq.
- **Besoin** = population × eau livrée par habitant de la zone en 2021. La région est la somme des zones.
- **Population.** Même nombre d'habitants en plus (ou en moins) chaque année qu'entre 2014 et 2024. Les communes s'additionnent donc exactement aux provinces.

| Scénario | Population | Eau par habitant | Part livrée de l'eau produite |
| --- | --- | --- | --- |
| Tendance | Rythme 2014–2024 | Comme en 2021 | 83,5 % (2021) |
| Croissance prévue par le HCP | Recensement 2024 × croissance de la projection | Comme en 2021 | 83,5 % |
| Usage en hausse | Rythme 2014–2024 | +1,6 % par an, rythme régional de 2016–2017 à 2020–2021 | 83,5 % |
| Moins de pertes | Rythme 2014–2024 | Comme en 2021 | Monte à 90 % en 2030 (hypothèse de calcul) |

## Résultats pour 2030

| Zone | Livré en 2021 (Mm³) | Eau en plus, tendance | Fourchette des scénarios |
| --- | --- | --- | --- |
| Région | 140,2 | +25,7 | +21,0 à +51,0 |
| Tanger-Assilah | 76,9 | +21,8 | +17,0 à +36,9 |
| Tétouan et M'Diq-Fnideq | 33,3 | +3,8 | +3,8 à +9,5 |
| Fahs-Anjra | 3,1 | +0,7 | +0,5 à +1,3 |
| Larache | 13,2 | +0,3 | +0,2 à +2,4 |
| Ouezzane | 3,3 | −0,3 | −0,3 à +0,2 |
| Chefchaouen | 3,0 | −0,3 | −0,3 à +0,1 |
| Al Hoceïma | 7,3 | −0,5 | −0,5 à +0,6 |

La fourchette sépare les scénarios. Ce n'est pas un intervalle de confiance.

## Contrôles

- Les provinces redonnent les totaux régionaux publiés de 2021, pour les quatre colonnes lues dans le PDF.
- Les 146 communes et les 8 provinces redonnent la population régionale de 2014 et de 2024.
- **Test sur le passé.** Avec les volumes de 2016–2017 et un usage constant par habitant, on aurait donné 5 % d'eau de moins que le réel en 2020 et 7 % de moins en 2021. La tendance est plutôt une estimation basse.
- **Projection HCP et recensement 2024.** Écart de −12 % à Tanger-Assilah, −13 % à Fahs-Anjra, +13 % à M'Diq-Fnideq et +20 % à Chefchaouen, mais −1 % pour la région. Seule la croissance est donc reprise.

## Limites

- L'eau livrée comprend les ménages, les entreprises, le tourisme et les pertes des distributeurs après livraison.
- Les puits et les sources hors réseau ne sont pas comptés. À Chefchaouen, 20 litres par habitant et par jour signalent surtout un faible accès au réseau : un raccordement plus large augmenterait le besoin, ce qu'aucun scénario ne calcule.
- Aucun volume n'est publié par commune. Les communes n'ont que la population et l'accès des ménages de 2014 ; l'accès de 2024 n'est pas dans nos fichiers.
- Par province, le point de départ est une seule année. À Fahs-Anjra, le volume a augmenté de 69 % entre 2020 et 2021 : son scénario est fragile.
- Prolonger la croissance d'une commune est incertain quand elle a été exceptionnelle (Gueznaia, +276 % en dix ans).
- Les ressources (barrages, nappes, dessalement) et l'irrigation ne sont pas comparées au besoin.

## Tables

`fact_water_volume` (volumes observés), `fact_water_need` (scénarios), `fact_population`, `fact_commune`, `dim_zone`. Schémas : `data/contracts-new/water_needs_*.yaml`. API : `/api/water-needs`.
