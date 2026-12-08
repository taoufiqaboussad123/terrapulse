# Pourquoi le coefficient de calibration WorldPop varie entre les villes de Tanger–Tétouan–Al Hoceïma

Note de recherche TERRAPULSE AI · 30 novembre 2026 · statut : **hypothèses et méthode, aucun calcul effectué**.

Le dépôt ne contient encore ni le raster WorldPop ni les tableaux communaux du RGPH 2024 : aucun coefficient n'a été calculé. Les faits sur WorldPop, le RGPH et les données satellitaires ont été vérifiés dans les sources listées à la fin. Les points qui restent des hypothèses sont signalés comme tels.

## 1. Définition

```
k = Population RGPH 2024 / Population WorldPop, sur le même territoire
```

- `k > 1` : WorldPop sous-estime le territoire.
- `k < 1` : WorldPop le surestime.

## 2. Ce que fait réellement WorldPop pour le Maroc (vérifié)

Le produit actuel, **WorldPop Global2 R2025A** (2015–2030, 100 m), fonctionne en trois étapes.

**1. Point de départ : le RGPH 2014, et lui seul.** La fiche officielle des sources de recensement de WorldPop indique pour le Maroc :

| Champ | Valeur |
| --- | --- |
| Recensement utilisé | RGPH 2014, résultats définitifs (HCP) |
| Niveau administratif | Niveau 3 (communes) : 1 657 unités, regroupées en 906 unités homogènes (*nesting*) |
| Second recensement | Aucun : « single time-point » |

Le RGPH 2024 n'est donc **pas** une entrée du modèle.

**2. Projection jusqu'à l'année voulue, calée sur un total national de l'ONU.**
- Les totaux sont projetés année par année, puis alignés au niveau national sur les estimations au 1er janvier des *World Population Prospects 2024* de l'ONU.
- Avec un seul recensement, le modèle ne dispose d'aucune tendance observée commune par commune entre 2014 et 2024. La note de WorldPop dit seulement que la méthode de projection dépend de la situation des données de chaque pays.

**3. Répartition à l'intérieur de chaque unité.**
- Une forêt aléatoire (méthode de Stevens et al., 2015) estime une carte de densité qui sert de poids pour répartir la population de chaque unité entre ses pixels.
- **Variables explicatives** : altitude et pente, climat, intensité des lumières nocturnes, occupation du sol, présence de zones bâties ou urbaines, routes, eau, aires protégées.
- **Produit « contraint »** : la population n'est placée que dans les pixels classés comme bâtis. Ce masque bâti est construit à partir de GHSL (BUILT-S et BUILT-V), des emprises de bâtiments Google Open Buildings V3 et Microsoft, et du World Settlement Footprint.

**Conséquence.** Pour une année donnée, la population WorldPop d'une ville est en substance :

```
répartition des communes en 2014  ×  projection sans tendance communale observée
                                  ×  calage sur le total ONU
                                  ×  répartition intra-commune selon le bâti et les covariables
```

## 3. Décomposition du coefficient

Le coefficient se décompose en trois facteurs multiplicatifs :

```
ln k = ln k_national + ln k_croissance + ln k_répartition
```

| Facteur | Définition | Ce qu'il capte | Varie entre villes ? |
| --- | --- | --- | --- |
| `k_national` | Total RGPH 2024 / total ONU calé dans WorldPop | Écart entre le recensement (36 828 330 habitants au 1er septembre 2024) et l'estimation de l'ONU (environ 38,1 millions pour 2024) | **Non** : identique pour toutes les villes, environ 0,97. À recalculer avec l'année exacte du raster |
| `k_croissance` | (Pop 2024 / Pop 2014 au RGPH) / croissance appliquée par WorldPop à l'unité | Communes qui ont crû plus ou moins vite que ce que le modèle suppose | **Oui, fortement** |
| `k_répartition` | Erreur de répartition à l'intérieur d'une unité | Le modèle suppose un nombre d'habitants voisin par pixel bâti de même profil | Oui, surtout quand la « ville » ne coïncide pas avec des communes entières |

Le facteur national ne peut pas expliquer de différence entre Tétouan et Tanger. **Les écarts entre villes viennent donc forcément de la croissance différenciée 2014–2024 ou de la répartition intra-commune.**

## 4. Les variables qui jouent sur chaque facteur

### 4.1 Croissance 2014–2024 : le premier suspect

Comme WorldPop ne voit aucune donnée communale postérieure à 2014, une commune qui a gagné beaucoup d'habitants (périphéries en urbanisation, zones d'emploi) sera sous-estimée (`k > 1`). Une commune stagnante ou en déclin sera surestimée (`k < 1`).

- **Hypothèse à tester :** les communes périurbaines de Tanger et les communes littorales ont des `k` très différents des centres anciens.
- **Variable :** `ln(Pop_RGPH2024 / Pop_RGPH2014)` par commune. Elle est mesurable directement avec les deux recensements.

### 4.2 Répartition intra-commune : les caractéristiques du bâti et des ménages

À l'intérieur d'une unité, le modèle place les habitants selon le bâti et les covariables. La densité réelle d'habitants par m² d'emprise bâtie se décompose ainsi :

```
habitants / m² d'emprise bâtie
  = nombre d'étages
  × part résidentielle du bâti
  × logements par m² de plancher        (taille et type de logement)
  × taux d'occupation (1 − vacants − résidences secondaires)
  × taille des ménages
```

| Caractéristique demandée | Effet attendu sur `k` | Mesure |
| --- | --- | --- |
| **Densité du bâti** | Le modèle utilise déjà l'extension du bâti ; l'erreur vient de ce qu'il ne voit pas | Surface bâtie GHSL BUILT-S, emprises Google ou Microsoft |
| **Nombre d'étages** | Plus d'étages → `k` plus élevé, si le modèle ne capte pas la hauteur. BUILT-V sert au masque bâti ; son rôle comme variable de densité reste à vérifier dans la fiche des covariables | Hauteur GHSL BUILT-H, volume GHSL BUILT-V, hauteur Google Open Buildings 2.5D. Le RGPH ne publie pas le nombre d'étages |
| **Taille des ménages** | Ménages plus grands → `k` plus élevé, à bâti égal | RGPH 2024 par commune (population / ménages) |
| **Type de logement** | Part d'appartements (verticalité) → `k` plus élevé ; maisons rurales ou villas (faible densité) → `k` plus bas | Fiches communales RGPH 2024 : maison marocaine moderne, appartement, villa, maison traditionnelle, logement sommaire, logement rural |
| **Urbain / rural** | Effet indirect, car corrélé à toutes les variables précédentes. À garder comme contrôle, pas comme explication | Statut de la commune (municipalité ou commune rurale) |
| *Ajout recommandé :* **part de bâti non résidentiel** | Zones industrielles, port, zones franches → population placée là où personne ne vit → `k` plus bas | Bande « non résidentiel » de GHSL BUILT-V |
| *Ajout recommandé :* **logements vacants et résidences secondaires** | Bâti vu comme habité mais vide → `k` plus bas | RGPH 2024 ; disponibilité au niveau communal à confirmer dans la base de données du HCP |

## 5. Tétouan face à Tanger

Ce sont des **hypothèses**, à confirmer par les données.

- **Croissance.** Si les communes de Tanger et de sa périphérie ont crû plus vite entre 2014 et 2024 que celles de Tétouan, Tanger est plus sous-estimée. Cela joue *contre* un `k` élevé à Tétouan. Si Tétouan a pourtant un `k` plus élevé, c'est que la répartition l'emporte.
- **Bâti non résidentiel.** Tanger concentre ports, zones franches et grandes zones industrielles. Si une partie de ce bâti entre dans le masque, WorldPop y place des habitants et surestime Tanger : `k` plus bas.
- **Tissu compact.** Un bâti ancien dense et fortement occupé à Tétouan donnerait plus d'habitants par m² d'emprise que la moyenne du modèle : `k` plus élevé.
- **Taille des ménages et vacance.** À mesurer : je n'ai pas vérifié les valeurs 2024 des deux villes.

Une seule méthode permet de trancher : la décomposition de la section 6.

## 6. Méthode

**Étape 1 : coefficient par commune (146 communes dans la région).**
- Agréger le raster WorldPop sur les limites communales.
- Utiliser des limites compatibles avec le découpage de 2014 et les 906 unités regroupées de WorldPop. Sinon, les écarts de limites se confondent avec les vrais écarts.
- Calculer `k_croissance` séparément, si le raster WorldPop 2014 est disponible : rapport entre la croissance RGPH et la croissance WorldPop de chaque commune entre 2014 et 2024.

**Étape 2 : décomposition exacte entre deux villes.**

```
ln(k_TE / k_TA) = Δ ln k_croissance
                + Δ ln(étages) + Δ ln(part résidentielle) + Δ ln(logements/m²)
                + Δ ln(taux d'occupation) + Δ ln(taille des ménages) + résidu
```

Chaque terme donne directement la part de l'écart Tétouan–Tanger due à un facteur.

**Étape 3 : régression sur les 146 communes.**

```
ln k_c = β₀ + β₁ ln(Pop2024/Pop2014) + β₂ ln(hauteur bâtie) + β₃ ln(taille ménage)
       + β₄ part appartements + β₅ part logement rural ou sommaire
       + β₆ part bâti non résidentiel + β₇ taux de vacance + β₈ urbain + ε
```

- **Estimation :** moindres carrés ordinaires avec écarts-types robustes et coefficients standardisés.
- **Importance relative :** décomposition de Shapley du R² (méthode LMG), adaptée aux variables corrélées (hauteur, appartements et urbain le sont fortement). Vérifier aussi les VIF.
- **Robustesse :** forêt aléatoire avec valeurs SHAP.
- **Contrôle :** la croissance 2014–2024 doit toujours figurer dans le modèle. Sans elle, on attribuerait au bâti une erreur de projection.

## 7. Données à réunir

| Donnée | Source |
| --- | --- |
| Raster WorldPop Global2 R2025A, années 2014 (ou 2015) et 2024, produit contraint 100 m | data.worldpop.org ; Google Earth Engine `WorldPop/GP/100m/R2025A_v1/pop` |
| Population légale 2024 et 2014 par commune | HCP : tableaux de la population légale par région, province et commune |
| Ménages et types de logement par commune | Fiches communales et base de données du RGPH 2024 (HCP) |
| Surface, hauteur et volume bâtis, part non résidentielle | GHSL BUILT-S, BUILT-H, BUILT-V R2023A (JRC) |
| Hauteur des bâtiments (contrôle) | Google Open Buildings 2.5D Temporal (2016–2023, erreur moyenne annoncée de 1,5 m). La présence du Maroc dans la liste des pays est à confirmer |
| Limites communales | HCP ou geoBoundaries niveau 3, compatibles avec le découpage de 2014 |
| Variables du modèle WorldPop, pour savoir ce qu'il voit déjà | Fiche des covariables Global2 R2025A |

## 8. À retenir

1. Pour le Maroc, WorldPop part du **RGPH 2014 communal**, sans autre recensement, avec un total national calé sur l'ONU. Le RGPH 2024 n'est pas utilisé.
2. Le facteur national (environ 0,97) est commun à toutes les villes : il n'explique aucune différence entre elles.
3. **Les différences entre villes viennent de deux sources.** La première est la croissance réelle 2014–2024, que le modèle ne voit pas commune par commune. C'est le suspect principal. La seconde est la répartition intra-commune : hauteur, part non résidentielle, vacance, taille des ménages et type de logement.
4. Pour savoir laquelle domine, il faut calculer le coefficient par commune, puis faire la décomposition et la régression de la section 6.

## Sources

- [WorldPop, Global2 Release Statement R2025A v1](https://data.worldpop.org/repo/prj/Global_2015_2030/R2025A/doc/Global2_Release_Statement_R2025A_v1.pdf) : méthode, calage sur l'ONU, covariables, masque bâti.
- [WorldPop, sources des recensements Global2 R2025A](https://data.worldpop.org/repo/prj/Global_2015_2030/R2025A/doc/census/global2_census_data_sources_R2025A_v1.xlsx) : ligne Maroc (RGPH 2014, niveau 3, un seul recensement).
- [WorldPop, méthodes contrainte et non contrainte](https://worldpop.org/?p=4010).
- [Stevens et al. (2015), PLoS ONE](https://doi.org/10.1371/journal.pone.0107042) : méthode de répartition par forêt aléatoire.
- [Google Earth Engine, WorldPop R2025A](https://developers.google.com/earth-engine/datasets/catalog/WorldPop_GP_100m_R2025A_v1_pop).
- [HCP, population légale du RGPH 2024](https://www.hcp.ma/Population-legale-du-Royaume-du-Maroc-repartie-par-regions-provinces-et-prefectures-et-communes-selon-les-resultats-du_a3974.html) : 36 828 330 habitants au 1er septembre 2024.
- [Statistics Times, démographie du Maroc (WPP 2024)](https://www.statisticstimes.com/demographics/country/morocco-demographics.php) : estimation de l'ONU à 38,08 millions pour 2024.
- [HCP, indicateurs de la région TTA à partir du RGPH 2024](https://www.hcp.ma/region-tanger/Indicateurs-demographiques-et-socioeconomiques-de-la-region-TTA-a-partir-du-RGPH-2024_a680.html) : 146 communes, 4 030 222 habitants.
- [HCP, fiches communales](https://www.hcp.ma/reg-chaouia/docs/Publications/Fiches%20communales%20Province%20Settat%20-Milieu%20Urbain.pdf) : exemple de types de logement publiés par commune.
- [Hespress, RGPH 2024 et logement](https://fr.hespress.com/401962-rgph-2024-plus-de-60-des-menages-vivent-dans-des-maisons-modernes.html) : répartition des ménages urbains par type de logement.
- [JRC, GHSL Data Package 2023](https://publications.jrc.ec.europa.eu/repository/bitstream/JRC133256/JRC133256_01.pdf) et [GHS-BUILT-V dans Earth Engine](https://developers.google.com/earth-engine/datasets/catalog/JRC_GHSL_P2023A_GHS_BUILT_V) : volume total et non résidentiel.
- [Google Research, Open Buildings 2.5D Temporal](https://research.google/blog/open-buildings-25d-temporal-dataset-tracks-building-changes-across-the-global-south/).
