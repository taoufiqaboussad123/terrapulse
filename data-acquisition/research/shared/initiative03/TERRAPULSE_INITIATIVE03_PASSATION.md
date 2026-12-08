# TERRAPULSE AI — Passation technique de l'initiative 03

**Date de clôture des recherches :** 26 novembre 2026
**Branche cible :** `3-implement-source-acquisition-and-validated-lakehouse-publication`
**Périmètre :** acquisition, extraction, normalisation candidate, contrôle qualité et remise au responsable de l'intégration.
**Statut :** candidat à l'intégration, non homologué ; aucun changement des couches Silver/Gold.

## 1. Résumé exécutif

L'initiative 02 a livré 15 825 lignes de dix tables économiques, financières, géographiques (données agroclimatiques spatialisées) et d'investissement. L'initiative 03 complète les séries historiques HCP et IPAI et développe les données touristiques, portuaires, bancaires, entrepreneuriales et hydriques. Les travaux ne remplacent pas les données antérieures. Les effectifs initiaux confirmés par les exécutions locales sont de 3 094 observations sur dix tables. La revue documentaire de clôture corrige un stock OCR et la période de référence d'un bulletin OMPIC ; le kit doit produire 3 097 observations (3 086 numériques et 11 nulles IPAI). Le total arithmétique des deux livraisons est alors 18 922 lignes de faits candidates, sans présumer de leur homologation, de la comparabilité des millésimes ni de leur éligibilité aux modèles.

| Dataset | Avant revue finale | Livraison attendue | Grain et période |
|---|---:|---:|---|
| HCP | 1968 | 1968 | 12 régions ; annualité 2014–2022 en complément ; 20 indicateurs |
| IPAI | 182 | 182 | Tanger ville ; trimestre et catégorie ; 13 trimestres supplémentaires |
| Tanger Med | 27 | 27 | Complexe portuaire ; annuel 2020, 2021, 2023 |
| Tourisme | 525 | 525 | Quatre destinations ; mensuel/YTD ; millésime documentaire |
| ANP | 70 | 70 | Tanger Ville et Al Hoceima ; cumul/annuel ; 2024–2025 |
| OMPIC annuel | 21 | 21 | TTA ; 2018–2023 ; révisions conservées |
| OMPIC YTD | 6 | 6 | TTA ; octobre 2023 et janvier 2024 après correction |
| OMPIC mensuel | 6 | 9 | TTA ; novembre 2023, janvier/février 2024 ; dérivé |
| BAM | 80 | 80 | Deux localités bancaires ; stock fin de mois |
| Barrages | 209 | 209 | Douze barrages du bassin Loukkos ; 19 dates documentaires |
| **Total** | **3094** | **3097** | 10 tables de faits |

Deux tables de référence supplémentaires : 8 provinces/préfectures candidates et 14 associations spatiales (22 lignes hors total). Ne pas additionner les lignes de provenance, les comparatifs, les références ou les rejets aux observations économiques.

## 2. Architecture et responsabilités

```
research/local/initiative02  (lecture seule)
research/local/initiative03  (archives, scripts, staging, rapports ; lecture seule lors de la livraison)
                  | contrôles, comparaison, corrections documentées
                  v
research/shared/initiative03 (seules données candidates, provenance, rapports, contrats)
                  | remise au responsable de l'intégration
                  v
Bronze/Silver/Gold (hors périmètre de cette initiative)
```

Les chemins des dix tables sont définis dans `DATA_CONTRACTS_INITIATIVE03.json`, qui constitue un contrat de recherche et non un contrat de production. Les scripts sont repris du poste local. Certains diagnostics et correctifs ont été exécutés directement dans PowerShell ; les corrections finales sont encapsulées dans `prepare_delivery.py`. Les fichiers raw et les pages complètes ne sont pas republiés. Conserver localement les originaux afin de reproduire les extractions et de vérifier les valeurs visuellement.

## 3. HCP — Comptes régionaux

### Acquisition et reconstruction

Les 38 tableaux rejetés par le premier normaliseur ont été retraités à partir des cellules archivées de l'initiative 02. Le premier essai a échoué (38 rejets), notamment à cause des variantes des libellés régionaux, de lignes physiques fusionnées ou scindées et de l'ambiguïté des séparateurs de milliers. Les alias Laâyoune-Saguia al Hamra et Ed Dakhla-Oued ed Dahab ont été ajoutés ; les taux liés aux impôts nets ne sont pas systématiquement contraints à la positivité. Pour GDP/DCFM, les colonnes de pourcentages servent d'ancrage ; les populations et agrégats nationaux implicites sont de simples filtres de plausibilité et non des mesures publiées.

Résultat : 32 tableaux acceptés sur 38, 2 496 lignes sources, 1 968 nouvelles observations uniques, 432 clés déjà présentes, 96 répétitions supplémentaires parmi les lignes récupérées. Aucun conflit interne ou inter-initiative détecté lors de la comparaison, aucun doublon de clé de sortie. L'ensemble HCP atteint 3 552 observations candidates sur 2014–2024.

| Année | Nouvelles lignes (tous millésimes) | Indicateurs | Régions |
|---|---:|---:|---:|
|2014|216|18|12|
|2015|432|18|12|
|2016|456|20|12|
|2017|264|20|12|
|2018|264|20|12|
|2019|240|20|12|
|2020|24|2|12|
|2021|48|2|12|
|2022|24|2|12|

### Indicateurs

PIB nominal (MDH), PIB par habitant (DH/person), part du PIB national (%), croissance réelle (%), contribution à la croissance (pp), consommation des ménages (MDH), consommation par habitant (DH/person), part nationale de consommation (%), valeurs ajoutées primaire/secondaire/tertiaire et impôts nets (MDH), structures sectorielles du PIB (%) et contributions à la valeur ajoutée nationale par secteur (%). Les unités et identifiants précis figurent dans le JSON de contrats.

### Contrôles et limites

192 identités PIB = VA primaire + VA secondaire + VA tertiaire + impôts nets réussies à ±3 MDH ; 168 identités de structure réussies à ±0,3 pp. Ces contrôles portent sur les groupes complets disponibles dans la combinaison initiative 02 + 03, pas sur toutes les observations. Quatre tableaux restent incomplets pour Fès, un tableau de croissance présente une segmentation ambiguë et un tableau de contribution sectorielle présente un titre à vérifier. Les bases comptables et dates exactes de publication restent non confirmées. Ne pas choisir automatiquement le dernier millésime entre bases potentiellement différentes.

PIB nominal TTA, dernier millésime disponible par année, MDH : 2014 90 858 ; 2015 99 073 ; 2016 103 308 ; 2017 111 168 ; 2018 119 630 ; 2019 125 785 ; 2020 122 235 ; 2021 134 443 ; 2022 139 014 ; 2023 156 958 ; 2024 171 999. Série candidate continue, comparabilité non homologuée.

**Intégration :** joindre par `region_key, indicator, year, publication_vintage, unit`. Les identifiants calculés localement peuvent avoir une convention différente ; préférer la clé métier. Conserver les lignes de provenance, y compris celles déjà livrées, sans les compter comme faits supplémentaires. Scripts : `recover_hcp_history.py`, `build_hcp_complement.py`, `audit_hcp_complement.py`.

## 4. IPAI — Prix et transactions immobilières

38 blocs historiques rejetés par V3 ont été réexaminés ; 13 blocs acceptés et 25 rejetés. Les rejets résiduels concernent 20 anciens formats avec sémantique non confirmée et cinq en-têtes de période non confirmés. L'extracteur repère le tableau Tanger, ses catégories et ses colonnes de variation ; il ne réutilise pas la même ligne numérique pour deux catégories. L'absence de catégorie ou l'ambiguïté d'une ligne bloque le bloc.

182 nouvelles lignes dont 171 valeurs numériques et 11 valeurs absentes à la source ; aucun conflit ni doublon. Les périodes supplémentaires sont 2016Q4, les quatre trimestres 2017 et 2018, 2020Q2, 2020Q4, 2021Q1 et 2024Q2. L'inventaire combiné atteint 504 observations sur 36 trimestres. Les catégories immobilières et les horizons de variation restent distincts ; ne pas reconstruire des niveaux d'indice à partir des variations. Les valeurs absentes ne sont pas zéro. Les anciens formats qui contiennent des niveaux d'indice n'ont pas été homologués. Les cinq trimestres manquants sur 2016Q3–2026Q3 sont 2019Q1/Q2, 2020Q3 et 2023Q2/Q3 : 41 trimestres calendaires, 36 présents. La couverture d'un trimestre n'implique pas la présence de toutes les catégories.

**Intégration :** ajouter les 182 clés nouvelles au volet ville de finance après validation visuelle. Clé : `geo_type, geo_code, period, indicator, category, unit`. Conserver le caractère technique de `TANGER_CITY` et vérifier l'équivalence avec le code de l'initiative 02. Scripts : `recover_ipai_history.py`, `build_ipai_complement.py`.

## 5. Tanger Med — Trafic annuel

Trois sources (bilans 2020, 2021 et rapport annuel 2023) ont été archivées, 27 observations textuellement retrouvées sur 27 attendues, zéro erreur ni doublon. Les neuf indicateurs communs couvrent désormais six années 2020–2025 en combinant les deux initiatives.

| Année | EVP | Marchandises tonnes | TIR | Passagers | Véhicules neufs |
|---|---:|---:|---:|---:|---:|
|2020|5771221|81000000|357331|701599|358175|
|2021|7173870|101054713|407459|587320|429509|
|2022|7596845|107822662|459091|2071504|478589|
|2023|8617410|122000000|477993|2700747|578446|
|2024|10241392|142000000|516842|3047387|600872|
|2025|11106164|161000000|535203|3220422|526862|

Autres indicateurs : escales, grands navires, vrac solide et liquide. Certains tonnages sont arrondis au million et certains nombres d'escales sont approximatifs ; les libellés doivent être comparés aux définitions exactes des publications. La présence textuelle du nombre dans le PDF ne garantit pas sa bonne association à l'indicateur. Les dates de publication exactes ne sont pas toutes vérifiées. Tanger Med et Tanger Ville sont distincts ; TMPA (finance) et complexe portuaire (trafic) sont distincts.

**Intégration :** clé `geo_code, indicator, period_start, period_end, aggregation`. Script : `acquire_tangermed_complement.py`. Sources/empreintes dans `tangermed_complement_manifest.json`.

## 6. Tourisme — Observatoire du Tourisme

Acquisition manuelle authentifiée de 59 PDF pour 93 mois attendus de janvier 2019 à septembre 2026. Couverture documentaire : 10 mois en 2019, aucun en 2020–2021, quatre en 2022, douze en 2023–2025, neuf en 2026. Les 34 bulletins manquants sont septembre/octobre 2019, les 24 mois de 2020–2021 et janvier–août 2022. 448 pages extraites ; 157 pages avec correspondance régionale textuelle, 205 pages OCR, 86 autres. Les 205 OCR sont traités sans erreur technique ; 146 mentionnent Tanger. 98 pages ont été présélectionnées pour lecture des coordonnées.

V1 : 453 observations textuelles, 21 lignes rejetées. V2 : 72 observations issues de 32 pages, 36 contrôles de variation annuelle réussis et un rejet ; 11 rejets de lignes/pages. La tolérance de variation (1 point) et le seuil OCR (60) sont exploratoires. Consolidation : 525 observations uniques, aucun conflit ni répétition de clé. Quatre destinations (Tanger, Tétouan, M'diq-Fnideq, Al Hoceima). Ne pas assimiler destinations et provinces. Trois indicateurs : nuitées en établissements classés, taux d'occupation, durée moyenne de séjour. Les agrégations mensuelles et YTD ne sont pas interchangeables. La précision originale (par exemple milliers arrondis) est conservée.

Tanger : 59 mois distincts de nuitées mensuelles sur 93 ; 34 mois d'occupation ; 22 mois de durée moyenne. 53 périodes cumulées de nuitées ; 30 d'occupation ; 19 de durée moyenne. Ces couvertures ne coïncident pas nécessairement avec les 59 bulletins : les comparaisons historiques et révisions augmentent le nombre de lignes. Septembre 2026 : 221 310 nuitées mensuelles ; 1 833 813 cumulées ; occupation 68 % mensuelle, 61 % cumulée. Al Hoceima n'a que deux observations (août 2023/2024). Tétouan et M'diq-Fnideq ont surtout les anciennes séries ; ne pas présenter la couverture comme complète.

**Intégration :** `geo_type, geo_code, indicator, period_start, period_end, aggregation, publication_vintage, unit`. Garder les révisions et la provenance de l'OCR ; ne pas estimer les mois absents ni substituer les arrivées aux frontières aux arrivées hôtelières. Les taux par province, graphiques non interprétables et flux touristiques aux frontières ne sont pas normalisés. Les droits de redistribution des documents téléchargés après connexion doivent être vérifiés. Le kit ne copie pas les PDF, images ou textes complets. Les SHA-256 et numéros de page permettent la vérification locale. Scripts : extraction, OCR, normalisations V1/V2 et consolidation dans `scripts/`.

## 7. ANP — Passagers et croisières

30 URL archivées, 29 PDF uniques, 328 pages inspectées, aucune erreur de téléchargement. 86 pages textuelles régionales et 101 pages nécessitant OCR. Les 101 OCR sont traités ; huit pages régionales. V1 : 28 observations ; V2 : 56 lignes sources ; 14 répétitions (deux documents d'octobre) ; 70 observations uniques sans conflit. 4 contrôles V1 et 16 contrôles V2 réussis. Les sommes passagers = entrées + sorties + croisières sont vérifiées lorsque les champs existent. Pour Al Hoceima, la croisière est non publiée, et non zéro.

| Période | Tanger Ville 2024 | Tanger Ville 2025 | Al Hoceima 2024 | Al Hoceima 2025 |
|---|---:|---:|---:|---:|
| Juin YTD |482335|580761|1560|916|
| Août YTD |1009678|1188364|43814|44133|
| Octobre YTD |1242021|1469215|46284|48144|
| Novembre YTD |1332173|1581152|46284|48144|
| Décembre annuel |1430780|1687887|46284|48144|

Les chiffres Al Hoceima constants d'octobre à décembre sont des valeurs publiées candidates, à contrôler visuellement. Les cumuls sont des flux depuis janvier, non des observations mensuelles indépendantes. Les séries historiques de marchandises et autres ports ne sont pas normalisées malgré les archives disponibles. Aucun comblement des mois absents.

**Intégration :** grain port ; même clé d'intervalle/millésime que le tourisme. Les 84 lignes de provenance ne sont pas 84 faits. Scripts : `discover_anp_history.py`, `acquire_anp_history.py`, `ocr_anp_history.py`, `normalize_anp_v1.py`, `consolidate_anp.py`.

## 8. OMPIC — Création d'entreprises

53 liens découverts ; 15 PDF prioritaires archivés, 44 pages candidates, aucune erreur. Les rapports annuels 2022 (PDF p.27–28) et 2023 (PDF p.21–22) fournissent sept couples année/millésime. Les totaux sont dérivés de la somme PM + PP.

| Année | Millésime | PM | PP | Total dérivé |
|---|---|---:|---:|---:|
|2018|2022|5447|14539|19986|
|2019|2022|5788|11283|17071|
|2020|2022|6170|4706|10876|
|2021|2022|8044|4812|12856|
|2022|2022|7038|6482|13520|
|2022|2023|7104|6483|13587|
|2023|2023|7669|6182|13851|

### Correction de la période RCC

La date de référence doit venir de la section « Immatriculations au registre du commerce », pas du nom du bulletin. Le PDF `18642778f0666359b3fa044d3ca4f71d473d921dc743b8c058e5c2e626c69d98` intitulé Décembre 2023, page 3, indique 01/01/2023–30/11/2023, PM 7009, PP 5706. Les trois observations anciennement étiquetées décembre sont des données de novembre déjà présentes dans l'initiative 02 et doivent être mises en quarantaine avec leur erreur de période. Les trois dérivations décembre = 0 avaient déjà été mises en quarantaine localement : elles restent exclues.

Le PDF `16263b5df8d9ad83ec632cea781d37880a8a00099a31d1b5aba6f37c1ef1c62f` intitulé Novembre 2023, page 3, indique 01/01/2023–31/10/2023, PM 6292, PP 5155. Ces trois lignes remplacent le faux décembre dans le complément YTD. Le kit vérifie les textes locaux et la concordance du novembre existant (12715) avant de dériver le mois de novembre.

| Nouvelle période | Agrégation | PM | PP | Total |
|---|---|---:|---:|---:|
|2023-10|YTD|6292|5155|11447|
|2024-01|YTD|692|472|1164|
|2023-11|mensuel dérivé|717|551|1268|
|2024-01|mensuel dérivé|692|472|1164|
|2024-02|mensuel dérivé|758|561|1319|

La livraison attendue est donc de 21 + 6 + 9 = 36 observations OMPIC (33 avant revue finale). Les cumuls mensuels passent de 30 à 32 périodes, et les mensuels dérivés de 27 à 30 périodes, sous réserve du contrôle des clés. Le cumul de décembre 2023 reste indisponible au sens du bulletin mensuel ; le rapport annuel 2023 est distinct. Ne pas en dériver décembre sans arbitrage de la comparabilité et des révisions. Un total annuel et un cumul de décembre ne sont pas deux flux à additionner. Les bulletins manquants (notamment début 2023, mars/avril 2024 et septembre 2026) restent documentés.

**Intégration :** annualité avec millésime ; YTD et mensuel dans leurs grains propres. Les dérivations conservent les deux empreintes sources et les deux cumuls. Le rapport `DELIVERY_CORRECTIONS.csv` et la quarantaine de période expliquent la différence avec les rapports locaux antérieurs.

## 9. BAM — Guichets bancaires

521 rejets initiaux : 300 lignes de format bancaire historique, 217 unités non confirmées, quatre lignes de localité mal classées. Les 284 pages sources des rejets ont été retrouvées. Le parser de récupération limite les observations aux lignes à valeur unique dans un contexte d'en-tête « autres localités / nombre de guichets bancaires » reconnu. 146 lignes récupérées sur 217, 71 lignes encore sans en-tête confirmé. 66 observations Gueznaia restent sans code bancaire certain et sont exclues du complément, conservées dans le rapport de correspondance non résolue.

80 observations alignées sur la nomenclature `banking_locality`, `bank_branches`, `count`. Bab Berred (code chaîne 151) : 14 mois de 2025-05 à 2026-06. Bab Taza (156) : 66 périodes entre 2014-01 et 2026-06, non continues. Aucun conflit/doublon lors de l'alignement. Le kit refait la comparaison contre la finance consolidée initiative 02 (mois normalisé, et vérification de la catégorie native) avant publication. Les 300 lignes de montants historiques et quatre autres rejets ne sont pas récupérés. Ne pas attribuer aux localités le code du rayon bancaire. Le nombre de guichets est un stock fin de période et non un flux. Les chaînes de code préservent les zéros initiaux.

**Intégration :** convertir le complément BAM dans le grain du contrat finance existant en conservant la catégorie héritée du dataset précédent. Ne pas fusionner le type bancaire avec une commune ou un rayon. Scripts : `recover_bam_counts.py`, `align_bam_complement.py`.

## 10. Hydrique — Barrages individuels du Loukkos

À partir de 19 bulletins journaliers déjà acquis (29 octobre–23 novembre 2026), le parser OCR récupère 209 stocks sur 247 cellules théoriques (13 barrages × 19 bulletins), 38 lignes non reconnues, aucun conflit ou doublon de clé. Douze barrages sont représentés ; Mly Lahssen Ben Lmahdi n'est pas normalisé. Les taux de remplissage et capacités individuelles ne sont pas extraits. Les observations sont des stocks en millions de m³, pas des flux de consommation ou de pluie. La couverture sur 19 dates ne signifie pas 19 jours consécutifs.

| Barrage | Observations |
|---|---:|
|9 Avril 1947|19|
|Abdelkrim Khattabi|19|
|Charif El Idrissi|19|
|Chefchaouen|16|
|Dar Khroufa|19|
|Ibn Battouta|19|
|Joumoua|18|
|Kharroub|19|
|Nakhla|11|
|Oued El Makhazine|18|
|Smir|13|
|Tanger Med barrage|19|

### Correction visuelle Dar Khroufa

La page Loukkos (PDF p.5, 18/11/2026) de SHA `cbb38b82d2d2bd4bddca7fa7ee5ed92e9f3333595954b8eae0fa0250a98d3386` affiche **369.39** Mm³ dans la colonne Stock, alors que l'OCR a lu **569.39**. La revue de l'image originale fournie confirme une erreur d'un chiffre. Le kit corrige uniquement la copie de livraison et garde `raw_value`, `raw_line`, `value_before_review`, la provenance originale et le journal de correction. Les 208 autres stocks ne sont pas déclarés visuellement homologués. Ne pas déduire de nouvelles observations ou imputer les valeurs rejetées.

**Intégration :** `geo_code, indicator, period`. `parent_basin=Loukkos` ne signifie pas appartenance à la région TTA. Les codes des barrages sont des identifiants techniques candidats, distincts de ceux des ports. Unités `million_m3` et `Mm3` sont numériquement équivalentes mais leur harmonisation doit être explicite. Ne pas additionner des stocks individuels à un stock de bassin, ni comparer leur somme à la capacité sans périmètre complet. Script : `recover_dam_stocks.py`.

## 11. Géographie et métadonnées

Les huit codes candidats sont 1511 Tanger-Assilah, 1227 Fahs-Anjra, 1571 Tétouan, 1573 M'diq-Fnideq, 1331 Larache, 1151 Chefchaouen, 1051 Al Hoceima, 1405 Ouezzane. GeoJSON de référence déjà livré dans l'initiative 02 : SHA-256 `cf3ddf1c7ffea698dbb61c4ca2905f145b0137c69fbbdd44922c796046ecd5ab`. geoBoundaries ADM1/ADM2, millésime 2017, source déclarée OpenStreetMap/Wambacher, licence ODbL 1.0. L'empreinte de la géométrie dérivée (8 entités) diffère de celle de la source ADM2 complète (75 entités), et cette distinction doit être préservée. Pas de nouvelle géométrie ni d'homologation administrative.

14 associations candidates : HCP et OMPIC au grain région ; IPAI Tanger ville ; quatre destinations touristiques ; deux ports ANP ; complexe portuaire Tanger Med ; trois aéroports ; bassin Loukkos. Les liens vers provinces sont des associations spatiales candidates et non des égalités de grains. Les codes parents HCP/OMPIC/Loukkos sont nuls à dessein. Aucun code n'est inventé pour Gueznaia ni pour les barrages. Les relations nécessitent un contrôle SIG et sémantique avant jointure analytique.

## 12. ONDA et périmètre non clôturé sémantiquement

L'historique ONDA n'a pas pu être étendu : deux pages d'archives échouent et deux URL directes retournent HTTP 403. Aucun nouveau document, aucune observation ajoutée. L'inventaire local était initialement vide parce que les anciens fichiers se trouvent dans `staging/air_traffic` plutôt que dans un dossier nommé ONDA. Les 124 observations déjà acquises dans l'initiative 02 restent intactes ; aucune tentative de contournement du contrôle d'accès.

| Limite | Traitement / statut |
|---|---|
| HCP six tableaux historiques et base comptable | Rejets documentés, validation sémantique requise |
| IPAI 25 blocs anciens et périodes manquantes | Rejets documentés, pas de niveau d'indice reconstruit |
| Tourisme 34 bulletins absents, couvertures incomplètes | Manquants conservés, revue visuelle et droits à vérifier |
| ANP marchandises et anciennes périodes | Archives acquises mais non normalisées |
| BAM 375 rejets non récupérés (300 + 71 + 4), 66 non mappés | Hors faits livrés ; contexte et quarantaine |
| OMPIC décembre 2023 mal daté | Corrigé dans la copie ; aucun flux décembre dérivé |
| Barrages 38 rejets, 12/13 barrages | Pas d'imputation ; correction OCR ciblée, revue visuelle restante |
| ONDA historique | HTTP 403, acquisition bloquée |
| Géographie | Codes/millésime/correspondances non homologués |

Les autres domaines déjà livrés (ERA5-Land, MODIS, investissement, bassin hydraulique, finance TMPA) ne sont pas réacquis. Les limites ne sont pas des demandes de modification Silver/Gold dans cette branche.

## 13. Contrats et protocole d'intégration

Chaque table de faits est longue : indicateur, valeur, unité, clé temporelle, géographie, provenance et statut qualité. Certaines tables ont des millésimes ou catégories indispensables à leur identité. Voir `DATA_CONTRACTS_INITIATIVE03.json` pour le grain, la clé, les unités et les effectifs attendus. `DELIVERY_VALIDATION.json` fournit le schéma effectivement lu (types et nullités) lors de la génération locale. Les `quality_status`, `observation_type`, `derivation_method` et champs d'empreinte doivent être conservés, non remplacés par un statut validé. Une valeur numérique correcte structurellement n'est pas nécessairement sémantiquement correcte.

1. Vérifier l'intégrité du manifeste SHA-256 et le catalogue ; identifier la version de la livraison.
2. Ne charger que les dix chemins inscrits dans les contrats ; les Parquet de provenance ne sont pas des faits supplémentaires. Les deux références sont des dimensions candidates, non des faits.
3. Comparer les clés des compléments HCP, IPAI, BAM, Tanger Med et OMPIC aux tables initiative 02. Le kit effectue ces comparaisons contre les données locales et refuse les recouvrements ; reproduire sur la version réellement intégrée par le camarade. Pour BAM, la comparaison réduit le temps au mois pour éviter les faux nouveaux dus au format de date.
4. Conserver les catégories, millésimes et granularités. Ne pas agréger des stocks dans le temps, cumuls chevauchants, annuels et décembre YTD, observations historiques et révisées, niveaux géographiques non équivalents.
5. Contrôler les observations corrigées, les cas en quarantaine et les droits de redistribution ; vérifier les valeurs OCR et les définitions des séries. Les rapports antérieurs aux corrections sont historiques, pas le résultat final. La source de vérité de livraison est la table candidate finale + le journal de corrections.
6. Homologuer les unités, catégories, bases comptables, dates de publication effectives, géographies et identifiants avant de définir le contrat Silver. Pour les futurs modèles, gérer la disponibilité à date (`published_at` souvent nul), révisions et risques de fuite temporelle.
7. Ne pas imputer les manquants à zéro ni inventer des dates de publication ; l'absence de document est distincte d'une absence de chiffre. Conserver les valeurs publiées arrondies avec leur précision et identifier toutes les dérivations.

## 14. Contrôles et reproductibilité

Les validations locales observées avant revue finale : HCP 360/360 identités, ANP 20/20 identités documentaires, tourisme 36/37 variations OCR (la ligne rejetée est exclue). Les sorties d'exécution précédentes indiquent zéro doublon et zéro conflit dans les tables finales candidates ; cela ne remplace pas les contrôles du kit sur les Parquet réels. Le kit relit les effectifs attendus, non-nullité et unicité des clés, unités, valeurs finies, nombre de nulls, format des empreintes, plages élémentaires, référentiel et non-recouvrement avec l'initiative 02. Les observations OMPIC corrigées et Dar Khroufa sont produites uniquement dans la copie. Le journal indique les valeurs initiales, la justification et le document. Le kit écrit `DELIVERY_DATASET_CATALOG.csv`, `DELIVERY_VALIDATION.json`, `DELIVERY_MANIFEST.json`, `reports/CROSS_INITIATIVE_KEY_AUDIT.json` et `reports/DELIVERY_CORRECTIONS.csv`.

L'exécution réelle du kit se fait sur le poste de travail ; la conversation n'a pas accès aux Parquet complets produits localement. Le total 3 097 est donc attendu et non un résultat d'exécution déjà constaté. En cas d'écart de schéma, de valeurs ou de clés, la préparation doit s'arrêter sans écraser les sources. Les scripts de collecte et les rapports sont des aides à la reproduction ; l'intégration ne doit pas relancer aveuglément des scripts historiques sur les sources locales, ni traiter leurs sorties antérieures comme des corrections définitives.

## 15. Publication et clôture

Préparer depuis la racine du dépôt avec le script PowerShell du kit, sans `-Publish`. Examiner le catalogue, le journal de corrections, les rapports et les éventuels fichiers optionnels manquants. Confirmer les politiques AGENTS.md/.gitignore, les droits de redistribution (notamment les données touristiques authentifiées), et la conformité de la livraison. Puis relancer avec `-Publish` pour un commit limité à `research/shared/initiative03`. Le script contrôle la branche exacte, la synchronisation distante, le périmètre des fichiers indexés et l'identité des octets Git. Il ne fait pas de merge ni de force-push et ne touche à aucun autre chemin. Un échec de push après commit nécessite une vérification manuelle du statut ; ne pas réinitialiser arbitrairement le dépôt.

L'initiative est clôturée pour les acquisitions prioritaires, sous réserve de l'exécution du kit et de l'homologation ultérieure. Aucun statut de production ni droit de redistribution universel n'est affirmé.
