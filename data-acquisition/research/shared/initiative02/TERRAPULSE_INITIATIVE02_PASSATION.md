# TERRAPULSE AI — Initiative 02 : bilan, acquisition, consolidation et Data Contracts

**Clôture au 26 novembre 2026 · v0.1 · Data Acquisition · Recherche partagée — validation collective requise**

> Décision de clôture : arrêter les nouvelles acquisitions à l'état atteint, capitaliser les résultats, préserver les sources et les scripts, fournir les contrats candidats et préparer leur partage Git. Il ne s'agit pas d'une homologation de données ni d'une mise en production. Le document complète DR-001 à DR-004 ; aucun identifiant de nouvelle décision officielle n'est attribué sans accord de l'équipe.

## 1. Résumé exécutif

L'initiative 02 transforme un audit de disponibilité de sources en un socle de données économiques, financières, hydriques et agroclimatiques. Elle a produit douze tables de travail initiales, puis deux consolidations (HCP et finance). Les dix tables principales proposées pour la livraison sont des snapshots candidats ; les sources et versions antérieures restent dans la recherche locale.

| Résultat | Valeur constatée | Portée |
|---|---:|---|
| Comptes régionaux HCP | 1 584 observations distinctes | 12 régions, 20 indicateurs, 7 années non continues |
| Finance consolidée | 9 008 lignes, 8 987 valeurs | BAM localités/rayons + IPAI Tanger |
| Hydrologie | 75 observations | 19 dates Loukkos, extraction OCR |
| Investissement | 20 projets | Échantillon PLF 2027, non exhaustif |
| Transport aérien | 124 observations | Tanger, Tétouan, Al Hoceïma |
| Port / TMPA | 43 observations | Annuel 2022, 2024, 2025 et finances |
| OMPIC | 90 cumuls et 81 flux dérivés | 30 périodes cumulées, 27 mois dérivés |
| ERA5-Land | 2 400 lignes × 7 variables | 8 provinces × 300 mois |
| MODIS | 2 400 lignes × 3 métriques | 8 provinces × 300 mois |
| Archives historiques complémentaires | 382 URL, 380 SHA-256 distincts | 383 URL candidates, une erreur |
| **Total des dix tables principales** | **15 825 lignes** | Mélange de tables longues et larges ; pas un total d'observations indépendantes |

Les tables longues comportent 10 984 valeurs numériques renseignées, hors investissements et hors champs satellitaires. En ajoutant les 24 000 cellules de métriques ERA5/MODIS, on obtient **34 984 valeurs numériques de métriques**, hors investissements. Ce chiffre inclut des valeurs dérivées, des indicateurs de qualité, plusieurs millésimes et des cumuls qui se recouvrent : il ne représente pas 34 984 événements indépendants. Les 21 valeurs IPAI manquantes restent nulles. Les 452 répétitions regroupées (432 HCP et 20 finance) ne sont plus comptées dans les tables consolidées. Le test 2024 satellitaire n'est pas additionné à l'historique complet.

## 2. Contexte et périmètre

TERRAPULSE AI est une plateforme d'intelligence économique territoriale centrée sur Tanger–Tétouan–Al Hoceïma (TTA). Le cadrage DR-001/002 identifie trois décisions métier : D1 orienter les vérifications de terrain, D2 comparer les territoires, D3 assurer une vigilance hydroclimatique agricole. L'initiative actuelle concerne la couche d'acquisition et de recherche, pas la modélisation, le feature engineering opérationnel, les API ou l'interface.

Cinq orientations initiales : consolider les données HCP ; harmoniser les référentiels géographiques ; enrichir les signaux agroclimatiques ; acquérir des indicateurs d'activité réelle ; compléter le contexte macroéconomique et financier. L'harmonisation et certaines séries historiques restent incomplètes à la clôture volontaire.

### 2.1 Baseline antérieure (non recompilée dans les totaux)

DR-003 : huit réponses HCP (IPC I4166, production I4341, surfaces I4343, activité/emploi/chômage ENE, projection I2782, PIB national I4276) totalisaient 2 276 valeurs numériques sur 2 424 combinaisons théoriques. DR-004 a complété l'IPC de juin à octobre 2026 (27 valeurs), soit 2 303/2 454. Les résultats RGPH 2024 et la population légale régionale de 4 030 222 personnes restent distincts des projections et de l'ENE. Les valeurs non publiées et les anomalies de surface agricole n'ont pas été imputées.

La passation DR-004 mentionne CHIRPS (3 360 lignes mensuelles 1991–2025) et Black Marble (1 344 lignes 2012–2025, 669 qualifiées, 675 non qualifiées). L'audit géographique antérieur signalait des incompatibilités de polygones ; ces résultats ne sont pas des produits de l'initiative 02. Les recherches Git de fin d'initiative n'ont pas retrouvé les anciens fichiers géographiques dans la branche courante. Aucun rapprochement géométrique nouveau n'a donc été homologué.

Références internes : `DATA_REQUIREMENTS_DR001.md`, `TERRAPULSE_INDICATOR_REGISTRY_DR002.md`, `HCP_OBSERVATION_QUALITY_STUDY_DR003.md`, `DATA_SOURCES_AUDIT_DR004.md`, `DATA_COVERAGE_DR004.csv`, `TERRAPULSE_PASSATION_DR004.md`. Ce document ne remplace pas ces décisions.

## 3. Organisation technique et reproductibilité

Environnement d'exécution observé : Windows PowerShell, Python 3.12.10, VS Code. Repository local : `C:\Users\TAOUFIQ\Desktop\terrapulse-ai`. Branche de travail : `1-define-the-initial-dataset-shortlist-data-contracts-and-exploration-plan`. Au démarrage, HEAD `fc57337` était signalé aligné avec origin ; le statut final est à revérifier. Aucune modification backend/frontend, aucun passage Silver/Gold et aucun commit n'ont été effectués par l'assistant dans le cadre de cette initiative.

Racine locale : `data-acquisition/research/local/initiative02/` (ci-après `$base`). Organisation :

```text
initiative02/
  scripts/           scripts spécifiques aux sources et audits
  raw/               documents d'origine, SHA-256, métadonnées
  staging/           cellules brutes, extractions, Parquet et CSV candidats
    consolidated/    HCP et finance consolidés + provenance
    agroclimate/     checkpoints mensuels et historiques complets
    geography/       GeoJSON TTA candidat
  reports/           inventaires, erreurs, contrôles, couverture, rejets
```

Pipeline : découverte → téléchargement/archivage → extraction source-spécifique → normalisation → contrôle numérique et structurel → consolidation non destructive → livraison de recherche → homologation collective ultérieure. Les métadonnées retiennent, selon disponibilité, éditeur, URL, SHA-256, document/page/table/ligne/cellule, période, unité et millésime. Les dates de récupération ne sont pas les dates officielles de diffusion. Les fichiers bruts sont préservés localement. Les adaptations n'ont pas été déplacées vers `data-acquisition/src/datasets/` (production).

Dépendances : pandas, pyarrow, numpy, requests, beautifulsoup4, lxml, pypdf, pdfplumber, python-docx, xlrd, olefile, openpyxl, fonttools, pillow, pytesseract, earthengine-api ; Tesseract natif et compte/projet Earth Engine autorisé. La DLL PyMuPDF a initialement été bloquée par Windows Application Control ; pypdf a servi d'alternative. Ne pas désactiver les contrôles de sécurité. Ne pas diffuser les credentials, jetons ou projets privés. Le package n'installe aucune dépendance et ne réexécute aucune acquisition réseau.

## 4. Journal de réalisation et résultats détaillés

### 4.1 Comptes régionaux HCP (étapes 0–7, 55, 58)

Sources d'archives : `https://www.hcp.ma/Comptes-regionaux_r209.html`, pages régionales HCP Tanger et Meknès. Le crawler a recensé 45 URL, 33 fichiers distincts, 695 références de pages PDF (potentiellement répétées) et une erreur de découverte BDS Tanger. Les téléchargements sont archivés par SHA-256.

Extraction : 31 documents sur 33 traités ; 608 tableaux détectés ; 67 sélectionnés par présence de régions et dimensions ; 62 tables ont été soumises au mapping de normalisation (24 acceptées, 38 rejetées). Deux anciens fichiers OLE identifiés à tort comme XLS étaient des documents Word `.doc` (2020 et 2021) ; ils restent archivés et non convertis. `HCP_FINAL_REVIEW.zip` contient notamment les 38 rejets et les cellules brutes : ces données n'ont pas été renormalisées avant l'arrêt.

Mapping par famille : PIB nominal, part nationale et PIB/habitant ; croissance réelle et contribution ; consommation finale des ménages (niveau, part, par habitant) ; valeurs ajoutées primaire/secondaire/tertiaire et impôts nets sur produits ; structure du PIB ; contributions nationales sectorielles. Les valeurs sont au grain région-année-millésime, jamais PIB provincial. Les bases comptables restent à homologuer document par document.

Résultat : 2 016 lignes candidates, 12 régions, 20 indicateurs, années 2017, 2018, 2020, 2021, 2022, 2023, 2024. Les années 2014–2016 et 2019 ne sont pas couvertes par la normalisation acceptée. Les taux de croissance disponibles dans la sortie initiale ne couvrent que 2023 et 2024. 432 répétitions de même clé/valeur ; 57 groupes de révisions entre millésimes ; aucun conflit numérique de même millésime signalé. Les 96 identités PIB (VA primaire + secondaire + tertiaire + taxes nettes, tolérance 3 MDH) et 72 sommes de parts (100 %, tolérance 0,3 point) ont toutes réussi. Ces contrôles ne valident pas à eux seuls la sémantique des en-têtes.

| PIB nominal TTA (MDH) | Année de référence | Millésime du compte |
|---:|---:|---:|
| 111 168 | 2017 | 2018 |
| 119 630 | 2018 | 2018 |
| 122 235 | 2020 | 2021 |
| 134 049 | 2021 | 2021 |
| 134 443 | 2021 | 2022 |
| 139 014 | 2022 | 2022 |
| 156 958 | 2023 | 2024 |
| 171 999 | 2024 | 2024 |

Ces chiffres sont des candidats, pas une série chaînée validée. `publication_vintage` est le millésime du compte, et non une date exacte de diffusion. Ne pas choisir automatiquement le dernier millésime ni comparer des bases différentes sans validation.

Consolidation : 1 584 clés uniques, 2 016 liens de provenance, zéro doublon résiduel. L'identifiant `observation_id` est un SHA-256 de la sérialisation JSON de la clé métier. La ligne représentative est choisie de façon déterministe ; les autres références sont conservées dans la table de provenance.

Scripts : `acquire_hcp_regional.py`, `extract_hcp_regional_tables.py`, `inspect_ole_formats.py`, `rank_hcp_tables.py`, `normalize_hcp_regional.py`, `audit_hcp_regional.py`, `consolidate_hcp.py`.

### 4.2 Banques et immobilier — BAM/ANCFCC (étapes 10, 30–45, 52–56)

Le lot initial de juin 2026 contient 20 observations pour quatre rayons bancaires (Tanger, Tétouan, Larache, Al Hoceïma) : guichets, dépôts, crédits, parts nationales des dépôts et crédits. Les montants sont en milliers de DH, et non MDH. Les codes 86, 96, 55, 12 sont les identifiants natifs utilisés, pas des codes de provinces.

| Rayon au 30/06/2026 | Guichets | Dépôts (milliers DH) | Crédits (milliers DH) |
|---|---:|---:|---:|
| Tanger | 248 | 70 546 639 | 25 816 745 |
| Tétouan | 131 | 29 892 966 | 8 030 894 |
| Larache | 64 | 13 942 489 | 4 911 248 |
| Al Hoceïma | 59 | 12 359 991 | 1 512 071 |

Sources : PDF BAM `Répartition par rayon action des dépôts et crédits 06-2026.pdf`, archive des ventilations par localités et des répartitions par rayon bancaire, portails `https://www.bkam.ma/` et `https://www.ancfcc.gov.ma/IndicePrixImmobiliers/`.

Historique BAM : 286 documents inspectés (au grain famille/document), 3 075 lignes candidates, 2 554 acceptées et 521 rejetées (300 format rayon, 217 unité non confirmée, 4 format localité selon diagnostic précédent). Aucun conflit ni doublon dans la sortie normalisée. 8 686 valeurs de janvier 2014 à juin 2026, 150 périodes distinctes toutes entités confondues. 2 560 valeurs pour 4 rayons, 6 126 pour 16 localités. Couverture sur grille commune : 8 686/10 200 = 85,16 %, 1 514 combinaisons absentes. Les 128 périodes des rayons ne sont pas 150 mois continus ; localités : 137 périodes distinctes. Les listes de localités explorées ne sont pas exhaustives ni homologuées par province.

IPAI : 14 observations initiales T3 2026 Tanger (prix et transactions QoQ pour sept catégories). 63 PDF historiques distincts, 180 pages mentionnant Tanger, 60 blocs isolés. L'extraction initiale V1 a échoué sur les 60 blocs ; V2 a accepté 18 blocs (252 lignes), V3 22 (308 lignes, 21 valeurs absentes, zéro conflit). Réconciliation : 252 accords et 56 nouvelles lignes V3, aucune contradiction signalée. Les 38 blocs restants ne sont pas normalisés. Les anciens bulletins peuvent inclure indice et variations trimestrielles/annuelles, les récents prix et transactions ; ne pas substituer ces concepts. Les tableaux côte à côte, les valeurs sur ligne suivante et les numéros de page expliquent des difficultés. Les tirets sont des données manquantes, pas des zéros. L'indice de niveau n'a pas été reconstitué.

Consolidation finance : 9 028 lignes en entrée (8 686 BAM + 308 IPAI V3 + 34 lot initial), 20 répétitions regroupées, 9 008 lignes, 21 valeurs absentes, zéro conflit et zéro doublon. Le lot bancaire initial recouvre l'historique ; les 14 observations IPAI initiales apportent un trimestre supplémentaire. Répartition : 2 560 rayon bancaire, 6 126 localité, 322 ville (301 numériques), 23 trimestres IPAI au total. La table de provenance conserve 9 028 enregistrements d'entrée ; elle ne recrée pas des références déjà écartées lors des premières déduplications historiques, qui restent dans les fichiers de recherche d'origine.

Les identifiants bancaires restent des chaînes avec zéros initiaux ; `TANGER_CITY` est un identifiant technique local. En cas de valeurs différentes (y compris null contre nombre), la procédure place toutes les sources de la clé en quarantaine. Aucun arbitrage automatique de conflit.

Scripts : `acquire_finance_sources.py`, `discover_complementary_sources.py`, `acquire_complementary_history.py`, `extract_ipai_history.py`, `prepare_ipai_blocks.py`, `normalize_ipai_history*.py`, `reconcile_ipai_parsers.py`, `extract_bam_history.py`, `normalize_bam_history.py`, `qualify_bam_history.py`, `audit_economic_coverage.py`, `consolidate_finance.py`.

### 4.3 Ressources hydriques — Maa Dialna (étapes 8–9, 11, 14, 17)

Source : URL journalières de forme `https://www.maadialna.ma/sites/default/files/barrages/YYYY-MM-DD/fr/etat_global.pdf`. Période testée 27/10/2026–25/11/2026 : 30 dates, 19 documents, 228 pages, 10 réponses non trouvées et une autre erreur ; couverture documentaire 63,33 %. Les quatre méthodes d'extraction textuelle ont produit zéro caractère sur 36 pages de trois PDF testés. Après inspection des documents, le bassin est libellé LOUKOUS et les PDF sont des infographies sans couche texte exploitable.

OCR ciblé Tesseract + extraction des images intégrées via pypdf, avec texte brut et tokens de confiance/position. 19 documents OCR traités, normalisation de 75 observations : 19 stocks, 19 capacités, 19 taux dérivés, 18 taux comparatifs de l'année précédente. Aucun échec de normalisation signalé. Une valeur comparative n'est pas disponible. Des erreurs OCR de chiffres ont été repérées, notamment confusion 72/12 ; le taux de remplissage est calculé à partir des volumes et non repris aveuglément du texte OCR. Vérification de date et cohérence stock/capacité. Exemple visuel 29/10/2026 : environ 1 433,5 Mm³ sur 1 956,5 Mm³. La série entière doit encore être comparée visuellement aux images originales.

Le bassin hydrographique Loukkos est une unité fonctionnelle distincte de TTA et des provinces. Pas de ventilation automatique par province ou barrage. Les 13 barrages individuels restent non structurés. Le champ `previous_year_fill_rate` se rapporte à une comparaison d'année précédente affichée dans le document de la date courante ; il n'est ni une capacité courante ni une observation autonome de stock. Pas d'interpolation des 11 dates absentes.

Scripts : `acquire_maadialna.py`, `diagnose_maadialna.py`, `ocr_maadialna.py`, `normalize_maadialna.py`.

### 4.4 Investissement public — MEF, PLF 2027 (étapes 12, 15)

Source locale : `Note-Repartition-Regionale-investissement_Fr.pdf`, SHA-256 `97785b072378926c53f8254bb61e7e2756e3e965bb5d8134db64cefba3dcf3de`. Pages PDF 14–18 (pages imprimées 6–10) extraites : 76 tableaux/fragments, 1 999 cellules brutes selon inspection précédente. Échantillon normalisé manuellement de 20 projets : 4 achevés en 2025, 10 en cours, 6 programmes d'entreprises publiques, zéro doublon d'identifiant.

Champs : identifiant local, nom, secteur analytique, état du projet, coût total, CP 2026–2029, taux d'exécution financier et physique (TEFC/TEPC tels que transcrits), page, notes et millésime budgétaire. Exemple : barrage Ghiss 1 201,90 MDH hors expropriation ; complexe portuaire TMSA 42 225 MDH de coût et 1 253 MDH de CP 2027 transcrits. Les chiffres sont des candidats à vérifier avec les tableaux d'origine. Les CP sont des crédits de paiement, pas des dépenses constatées. La couverture ne comprend pas tous les nouveaux projets ni tous les tableaux du document. Ne pas agréger aveuglément les coûts de projets qui peuvent recouvrir des programmes plus larges.

Scripts : `extract_investment.py`, `normalize_investment.py`.

### 4.5 Trafic aéroportuaire (étapes 13, 16, 18)

Source locale : `Dossier+communication+Octobre+2026.xlsx`. Attribution ONDA candidate ; date officielle non établie. Quatre feuilles : trafic aérien par aéroport, ventilation nationale/internationale, marchés internationaux, top cinq des routes. Périmètre : TNG Tanger, TTU Tétouan, AHU Al Hoceïma. Marchés/routes détaillés uniquement pour Tanger dans cette extraction. Comparaison octobre 2025/2026 et cumuls janvier–octobre.

124 lignes : 54 indicateurs passagers/mouvements/fret (niveaux et variations), 36 ventilation nationale/internationale, 24 marchés internationaux, 10 routes. Zéro null et zéro doublon. Les variations et parts sont converties en pourcentages en tenant compte des proportions du classeur ; certains contrôles comparent les sommes, variations et parts. Le fichier de contrôle détaillé doit être consulté : le résultat PASS/REVIEW n'a pas été transmis. Exemple passagers octobre 2025 → 2026 : Tanger 245 483 → 275 330 ; Tétouan 32 013 → 38 193 ; Al Hoceïma 12 284 → 11 282. Les cumuls ne sont pas des observations mensuelles ni des flux touristiques (passagers ≠ touristes).

Le crawler ONDA a rencontré HTTP 403. Historique mensuel multiannuel et trafic des autres ports ANP non acquis. Ne pas contourner les restrictions d'accès ; rechercher archives autorisées.

Scripts : `inspect_october_excel.py`, `normalize_air_traffic.py`.

### 4.6 Tanger Med et TMPA (étapes 28–29)

7 documents archivés sur 7, sans erreur d'acquisition, années 2022–2025. Le texte de l'article 2023 ne contient pas le bilan chiffré ; aucune valeur annuelle 2023 n'a été inventée à partir de pourcentages arrondis. Trois bilans détaillés normalisés : 2022 (article daté 02/01/2023), 2024 (communiqué du 22/01/2025), 2025 (communiqué du 02/02/2026). 37 observations physiques et 6 financières TMPA, soit 43, zéro null et zéro doublon.

| Indicateur | 2022 | 2024 | 2025 |
|---|---:|---:|---:|
| Conteneurs EVP | 7 596 845 | 10 241 392 | 11 106 164 |
| Tonnage (t) | 107 822 662 | 142 000 000 | 161 000 000 |
| Camions TIR | 459 091 | 516 842 | 535 203 |
| Passagers | 2 071 504 | 3 047 387 | 3 220 422 |
| Véhicules neufs | 478 589 | 600 872 | 526 862 |
| Navires/escales | 14 404 | 17 479 | 16 686 |
| Méga-navires | 961 | 1 217 | 1 319 |
| Vrac solide (t) | 404 007 | 584 945 | 522 493 |
| Vrac liquide (t) | 9 260 711 | 7 640 524 | 8 641 481 |

Tonnages 2024/2025 arrondis au million ; libellé navires ayant accosté en 2022 à vérifier avant comparaison stricte avec escales. Détails véhicules export Renault et Stellantis, import/transbordement selon disponibilité. Finance TMPA : CA annuel 4 019 MDH (2024), 4 433 MDH (2025) ; CA T4 1 016 et 1 074 MDH ; investissement réalisé 589 MDH (2025), dette 9 300 MDH (fin 2025, arrondie). La dette est un stock de fin de période. Le trafic du complexe portuaire et les comptes de TMPA ne sont ni les comptes consolidés du groupe Tanger Med ni le PIB régional.

Sources : `https://www.tangermed.ma/fr/` et liens exacts dans `reports/tangermed_manifest.json`, notamment `COMMUNICATION-FINANCIERE-T4-2025.pdf`. Scripts : `acquire_tangermed.py`, `normalize_tangermed.py`.

### 4.7 OMPIC — Créations d'entreprises (étapes 36, 40, 46, 49)

Archive de 33 URL, 32 documents uniques, 160 pages sélectionnées, 128 pages candidates régionales, aucune erreur d'inspection. Extraction des immatriculations au registre du commerce (personnes morales et personnes physiques) pour la région TTA. Ne pas assimiler aux certificats négatifs, brevets, entreprises actives ou stocks d'entreprises. Le total des deux catégories est calculé.

90 observations YTD sur 30 périodes, 2 pages rejetées, zéro conflit. Exemple cumul janvier–août 2026 : 5 379 personnes morales + 3 358 personnes physiques = 8 737 créations (candidats). 81 flux mensuels dérivés sur 27 mois, 9 problèmes (3 indicateurs sur chacun de trois mois : novembre 2023, février 2024 et mai 2024, selon diagnostic précédent). Pas de calcul si le cumul du mois précédent manque ; pas de différence interannuelle. Une différence négative est un signal de révision et doit être isolée.

L'audit a signalé 100 % de couverture des 81 combinaisons dans la fenêtre des mois dérivés. Ce dénominateur ne couvre pas tout l'historique YTD ; ne pas le présenter comme une exhaustivité de publication. Les différences de deux publications peuvent inclure des révisions, même positives. Les flux dérivés gardent les deux SHA-256 et cumuls.

Scripts : `inspect_ompic_history.py`, `normalize_ompic_history.py`, `derive_ompic_monthly.py`.

### 4.8 Référentiel géographique (étapes 20, 22–23, 57)

Acquisition des limites ADM1 et ADM2 geoBoundaries `https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM1/` et `/ADM2/`, avec métadonnées de source, version, licence et empreinte. Le mapping initial échouait car les noms administratifs contiennent des préfixes/suffixes en français/anglais/arabe. La correction a reconnu les huit provinces. Les identifiants numériques ci-dessous sont ceux utilisés dans le mapping candidat de l'initiative, et nécessitent confirmation dans le référentiel HCP de l'équipe.

| Territoire | Code candidat HCP | ID territoire projet (DR-004) | Clé geoBoundaries normalisée |
|---|---|---|---|
| Tanger-Assilah | 1511 | TTA-TA | prefectureoftangierassilah |
| Fahs-Anjra | 1227 | TTA-FA | fahsanjraprovince |
| M'diq-Fnideq | 1573 | TTA-MF | prefecturedemdiqfnideq |
| Tétouan | 1571 | TTA-TE | tetouanprovince |
| Larache | 1331 | TTA-LA | laracheprovince |
| Chefchaouen | 1151 | TTA-CH | chefchaouenprovince |
| Ouezzane | 1405 | TTA-OU | provincedouezzane |
| Al Hoceïma | 1051 | TTA-AH | alhoceimaprovince |

GeoJSON candidat : `staging/geography/tta_provinces_candidates.geojson` ; SHA-256 exact utilisé par les deux collections satellites : `cf3ddf1c7ffea698dbb61c4ca2905f145b0137c69fbbdd44922c796046ecd5ab`. Ce hash porte sur le GeoJSON TTA candidat complet, pas uniquement sur la géométrie et pas sur le fichier ADM2 national. La correspondance des noms n'établit ni l'égalité géométrique ni l'identité administrative officielle des codes. Les archives ADM1/ADM2 et métadonnées sont disponibles localement ; la livraison inclut le GeoJSON candidat, sous réserve de vérification des conditions de redistribution par l'équipe.

**Politique de jointure :** ne pas joindre rayon bancaire, localité bancaire, ville, aéroport, port, bassin et province sur un simple libellé. Le futur registre géographique doit contenir `geo_id`, `geo_type`, code natif, source, niveau, validité temporelle, version géométrique et relation explicite. Pour comparer deux jeux de polygones, retrouver les deux fichiers originaux, normaliser le CRS dans une projection adaptée aux surfaces, vérifier validité/topologie, mesurer intersection/union (IoU), couverture réciproque et écarts de superficie, documenter seuils et exceptions, puis homologuer. Aucun seuil d'acceptation nouveau n'est adopté ici. Le fichier `boundary_sha256` interdit de mélanger silencieusement les géométries. Ne pas supposer que les anciennes limites CHIRPS ou Black Marble sont équivalentes aux nouvelles.

Script : `acquire_geography.py`. L'échec de recherche géographique à l'étape 57 est enregistré comme blocage de clôture, pas comme preuve d'absence définitive des anciennes limites dans le repository ou dans d'autres branches.

### 4.9 ERA5-Land et MODIS (étapes 21–27)

Configuration Earth Engine : installation `earthengine-api`, authentification utilisateur, projet Cloud enregistré. Erreur initiale `InvalidHeader` liée à un espace en tête de la variable `EE_PROJECT` ; résolue par correction de l'identifiant et `.strip()`. Aucun secret n'est inclus dans la livraison. Le test 2024 a acquis 96 lignes pour chaque dataset sans erreur ; la reprise des checkpoints mensuels a permis de compléter 2001–2025.

**ERA5-Land** : `ECMWF/ERA5_LAND/MONTHLY_AGGR` ; 1 image par mois attendu ; réduction spatiale `ee.Reducer.mean()` sur les polygones candidats, projection de la bande source et échelle nominale 11 132 m. Températures K→°C par soustraction de 273,15 ; précipitations m→mm par multiplication par 1 000 ; humidité volumique inchangée. `temperature_min_c` et `temperature_max_c` sont les moyennes spatiales d'extrema mensuels, non les extrema de toute la province. Les valeurs ERA5 sont issues d'une réanalyse, non de mesures directes de stations dans chaque province. Catalogue : https://developers.google.com/earth-engine/datasets/catalog/ECMWF_ERA5_LAND_MONTHLY_AGGR .

**MODIS** : `MODIS/061/MOD13Q1`, composites 16 jours, échelle nominale 250 m, projection native. Seuls les pixels `SummaryQA = 0` et dont NDVI/EVI bruts sont tous deux dans [-2000, 10000] sont retenus ; facteur 0,0001. Le mois est celui de la date de début du composite, pas une pondération exacte des 16 jours sur deux mois. Moyenne des composites valides par pixel, puis moyenne spatiale provinciale. `valid_pixel_fraction` est la moyenne des indicatrices de validité dans l'espace et parmi les composites ; `valid_pixel_pct = 100 × fraction`. La fraction couvre la province entière, pas uniquement ses terres agricoles. La couverture effective et la représentativité des pixels ne sont pas synonymes. Catalogue : https://developers.google.com/earth-engine/datasets/catalog/MODIS_061_MOD13Q1 .

Chaque ligne contient le code candidat, le nom, année/mois/période, collection, nombre d'images, échelle, hash de limite, méthode `initiative02_v1`, date de récupération, date de disponibilité source (inconnue), statut de qualité. Les fichiers mensuels Parquet constituent les checkpoints de reprise ; ils ne sont pas dupliqués dans la livraison Git.

Résultat complet : 2 400 lignes par dataset, 8 provinces × 300 mois, mêmes clés et même hash géographique, 24 000 valeurs numériques (7 + 3 métriques par province-mois). Zéro valeur manquante ou hors limites dans les contrôles transmis ; identités de clés/versions réussies lors de la qualification. Les bornes sont des contrôles exploratoires, pas des limites climatologiques exhaustives.

| Métrique | Min 2001–2025 | Max | Moyenne | Moyenne 2024 |
|---|---:|---:|---:|---:|
| Température moyenne °C | 5,4740 | 28,7194 | 16,9482 | 17,7403 |
| Température min °C | -4,0974 | 19,7732 | 8,6215 | 9,3530 |
| Température max °C | 13,8234 | 44,7971 | 27,2823 | 28,4829 |
| Humidité 0–7 cm | 0,1235 | 0,4519 | 0,2731 | 0,2646 |
| Humidité 7–28 cm | 0,1490 | 0,4555 | 0,2769 | 0,2662 |
| Humidité 28–100 cm | 0,1581 | 0,4714 | 0,2720 | 0,2496 |
| Précipitation mm | 0,0904 | 456,3902 | 57,4091 | 54,1190 |
| NDVI | 0,2390 | 0,7007 | 0,4671 | 0,4880 |
| EVI | 0,1258 | 0,4415 | 0,2637 | 0,2756 |
| Pixels/composites valides % | 2,3692 | 99,9876 | 91,7849 | 93,8329 |

Qualification MODIS : HIGH (≥80 %) 2 127/2 400 ; MODERATE (≥50 % et <80 %) 228 ; LOW (<50 %) 45. Éligibilité candidate ≥50 % : 2 355 lignes (98,125 %). Les 45 LOW ne sont pas supprimées ; elles restent indisponibles pour certains usages selon ce seuil exploratoire. Ne pas en déduire une probabilité d'erreur. Les comparaisons de moyennes ci-dessus sont non pondérées entre provinces et mois ; elles ne prouvent pas une tendance statistiquement significative ni un effet causal. Aucun feature engineering final (anomalies, sécheresse, saisonnalité, lags) ni modèle n'a été produit.

Scripts : `acquire_agroclimate.py`, `audit_agroclimate.py`, `qualify_agroclimate.py`.

### 4.10 Découverte des sources et audits transverses (étapes 30–54)

7 portails demandés, 6 archivés, 291 liens candidats, 1 erreur. Répartition reportée : BAM 152, ANCFCC 85, tourisme 37, OMPIC 17. Deux portails archivés sans lien candidat selon la méthode initiale. La première exécution historique a archivé 256 URL (254 contenus distincts), puis la seconde 382 URL (380 distincts) sur 383. Le plafond de 80 téléchargements par famille et par exécution explique les documents BAM initialement manquants. L'erreur restante concerne un lien IPAI T3 2019 qui ne retourne pas un document exploitable selon le diagnostic. Ce n'est pas une preuve de non-publication du trimestre. Les sources touristiques ne sont pas acquises ; l'ONDA et l'ANP restent à compléter.

Le catalogue technique des 12 tables initiales a été généré avec schéma observé, nombre de lignes, empreinte et disponibilité. L'audit de clés initial a donné 11/12 PASS, zéro clé nulle et 432 doublons de clés HCP. La consolidation HCP puis finance a supprimé les répétitions de la vue candidate, sans écraser les sources. IPAI V3 a remplacé V2 comme candidat de consolidation, mais les parsers historiques restent conservés. Le catalogue initial et l'audit initial demeurent des preuves historiques ; le script de livraison produit un nouveau catalogue portant sur les 10 tables finales.

## 5. Data Contracts — version 0.1, statut DRAFT

Le fichier compagnon `DATA_CONTRACTS_INITIATIVE02.json` est le registre machine-lisible des dix contrats. Il ne s'agit pas d'une migration ni d'un schéma Silver homologué. Les règles portent sur les fichiers effectivement construits ; les contrôles de structure sont distincts de l'examen statistique et de la validation source. Les types physiques exacts doivent être relevés par `prepare_delivery.py` dans `DELIVERY_VALIDATION.json`, car les Parquet complets sont sur le poste local et ne sont pas tous accessibles à l'assistant. Les contrats décrivent les unités et les types logiques attendus, pas une promesse que toutes les règles sémantiques ont déjà été contrôlées.

### 5.1 Règles communes

| Dimension | Contrat |
|---|---|
| Clé métier | Tous les champs de clé renseignés ; unicité dans la table finale ; identifiants conservés comme chaînes lorsque zéros initiaux significatifs |
| Valeur | Nombre fini ou null explicite ; jamais zéro par défaut ; les absences de lignes se distinguent des valeurs nulles présentes |
| Temps | Année `YYYY`, trimestre `YYYYQn`, mois `YYYY-MM`, date ISO `YYYY-MM-DD`, intervalles inclusifs `period_start/end` selon table ; stock de fin de période distinct du flux |
| Vintage | Millésime de compte/budget séparé de la période observée ; pas d'écrasement d'une révision |
| Disponibilité | `published_at` / `source_available_at` null si inconnu ; `retrieved_at` ne remplace pas la date de diffusion ; pas de backtest point-in-time tant que dates inconnues |
| Unité | `%` = 0–100 pour parts et taux de couverture ; variation signée en pourcentage ; `pp` pour points de pourcentage ; DH, milliers DH et MDH distincts ; Mm³ = 10^6 m³ |
| Géographie | Grain natif explicite ; aucune jointure transversale sans crosswalk approuvé ; limite candidate versionnée par hash |
| Provenance | SHA-256 du document, URL/nom et emplacement exact si disponibles ; satellite : collection, méthode, nombre d'images, version de limite ; dérivé : liens vers entrées et formule |
| Qualité | Ne pas remplacer le statut `pending_*` par `validated` sur la seule base d'un PASS structurel ; statuts source_missing et classes MODIS préservés |
| Publication | `publication_allowed = false` pour tous les contrats ; pas de Silver/Gold avant validation collective |

Champs logiques : `indicator`, `unit`, `category`, `geo_type`, `geo_code`, `geography`, `publisher` sont des chaînes ; `value` numérique nullable selon source ; année/millésime entier ; dates/period chaînes ISO typées à l'intégration ; `sha256`/`boundary_sha256` chaînes hexadécimales de 64 caractères ; `source_page`, `source_row`, `source_column` entiers lorsque disponibles, null autorisé pour HTML ou extraction non cellulaire ; `observation_type` distingue source et dérivation. `source_record_count` entier positif ; `observation_id` identifiant déterministe de la clé métier dans les consolidations. Des variantes de nom de colonne existantes sont explicitement conservées, sans créer de nouvelle table universelle artificielle.

### 5.2 Contrats par dataset — table physique et clé

Toutes les références de fichiers ci-dessous sont relatives à la racine de l'initiative livrée.

| ID | Fichier Parquet (`staging/…`) | Clé métier | Grain / fréquence | Lignes |
|---|---|---|---|---:|
| hcp_regional | `consolidated/hcp/hcp_regional_consolidated.parquet` | region_key, indicator, year, publication_vintage, unit | région / annuel | 1 584 |
| finance | `consolidated/finance/finance_consolidated_candidates.parquet` | geo_type, geo_code, indicator, category, period, unit | rayon/localité/ville / mensuel ou trimestriel | 9 008 |
| water | `maadialna/water_observations_candidates.parquet` | geography, period, indicator | bassin / jour | 75 |
| investment | `investment/investment_projects_candidates.parquet` | project_id, budget_vintage | projet / millésime | 20 |
| air | `air_traffic/air_traffic_candidates.parquet` | airport_code, indicator, category, period_start, period_end, aggregation | aéroport / mois ou YTD | 124 |
| port | `tangermed/tangermed_observations_candidates.parquet` | geo_code, indicator, period_start, period_end, aggregation | port/entreprise / année ou trimestre | 43 |
| ompic_ytd | `ompic_history/ompic_ytd_candidates.parquet` | indicator, period_start, period_end | région TTA / YTD | 90 |
| ompic_monthly | `ompic_history/ompic_monthly_derived_candidates.parquet` | indicator, period | région TTA / mois | 81 |
| era5 | `agroclimate/era5_2001_2025_candidates.parquet` | province_code, period, boundary_sha256 | province candidate / mois | 2 400 |
| modis | `agroclimate/modis_2001_2025_quality_flagged.parquet` | province_code, period, boundary_sha256 | province candidate / mois | 2 400 |

Les clés OMPIC et eau supposent le périmètre fixe actuel ; les futurs contrats multi-régions/multi-bassins devront inclure un identifiant territorial canonique. La clé HCP nécessite éventuellement `accounting_base` et un identifiant de diffusion après homologation. Les futures versions des méthodes satellitaires devront être isolées par `method_version` ; le snapshot actuel contient une méthode unique. Les contrats candidats ne résolvent pas ces questions par déduction.

### 5.3 Dictionnaire des métriques et règles spécifiques

**HCP — format long.**

| Indicateur(s) | Unité | Définition / contrôle |
|---|---|---|
| gdp_nominal | MDH | PIB régional à prix courants ; vérifier base et millésime |
| gdp_national_share | % | Part du PIB national |
| gdp_per_capita | DH/person | PIB par habitant ; dénominateur source |
| gdp_real_growth | % | Croissance réelle, pas croissance nominale |
| gdp_growth_contribution | pp | Contribution à la croissance nationale |
| household_consumption | MDH | Dépenses de consommation finale des ménages |
| consumption_national_share | % | Part nationale de consommation |
| consumption_per_capita | DH/person | Consommation par habitant |
| va_primary, va_secondary, va_tertiary, net_product_taxes | MDH | Identité comptable avec PIB ; tolérance 3 MDH, provisoire |
| gdp_primary_share, gdp_secondary_share, gdp_tertiary_share, gdp_net_taxes_share | % | Structure du PIB ; somme 100 ±0,3 point si les quatre présentes |
| national_primary_va_share, national_secondary_va_share, national_tertiary_va_share, national_net_taxes_share | % | Contribution régionale à l'agrégat national correspondant, pas structure interne |

**Finance — format long.** `bank_branches` count entier non négatif ; `bank_deposits`, `bank_credits` thousand_DH non négatifs ; `national_deposit_share`, `national_credit_share` %, entre 0 et 100. `property_price_qoq`, `property_price_yoy`, `property_transactions_qoq` en %, signés, borne inférieure théorique -100 pour une variation sur dénominateur positif. Vérifier base IPAI, seuil de diffusion, définition et comparaison ; ne pas remplacer une variation par un niveau. Catégories : apartment, house, villa, urban_land, commercial_premises, office, all. `all` est un agrégat publié, pas une somme de variations. 21 nulls attendus dans le snapshot. Les données de rayons bancaires et localités sont deux périmètres potentiellement chevauchants ; ne pas les additionner.

**Eau — format long.** `reservoir_stock`, `reservoir_capacity` en Mm3 ; `reservoir_fill_rate_derived` et `previous_year_fill_rate` en %. Stock ≥0, capacité >0, stock ≤ capacité, taux 0–100. Le taux calculé doit correspondre à 100 × stock / capacité. Provenance OCR et date visible obligatoires avant homologation.

**Investissement — format large.** `total_cost_mdh`, `cp_2026_mdh`, `cp_2027_mdh`, `cp_2028_mdh`, `cp_2029_mdh` en MDH, `tefc_pct`, `tepc_pct` en %, champs financiers nullables. `project_name`, `sector`, `project_status`, `notes`, `execution_reference_date`, `budget_vintage`, `source_page` conservés. Les libellés TEFC/TEPC doivent être confirmés à partir de la note source avant tout indicateur d'exécution. Ne pas estimer une dépense réalisée en multipliant automatiquement un coût total par un taux sans vérifier définitions.

**Air — format long.** `air_passengers`, `aircraft_movements`, `international_market_passengers`, `route_passengers` en count ; `air_freight` tonnes ; `air_passengers_yoy`, `aircraft_movements_yoy`, `air_freight_yoy`, `international_market_passengers_yoy`, `route_passenger_share` en %. Catégories nationales/internationales, marchés/routes et total séparés. Contrôler rapprochement des totaux entre feuilles, calcul des variations si base non nulle et parts route/international, avec tolérance d'arrondi adaptée ; 124 valeurs non nulles constatées. Clés aéroport IATA TNG, TTU, AHU ; ce ne sont pas des codes de villes ou de provinces.

**Port/TMPA — format long.** `container_throughput` TEU ; `total_cargo`, `dry_bulk`, `liquid_bulk` tonnes ; `tir_trucks`, `passengers`, `new_vehicles`, `ship_calls`, `mega_ship_calls`, `passenger_cars`, `renault_export_vehicles`, `stellantis_export_vehicles`, `transshipment_vehicles`, `imported_vehicles` count ; `revenue`, `realized_investment`, `financial_debt` MDH. Périmètres `TANGER_MED` et `TMPA` distincts. Conserver `precision` et `source_label`, statut exact du stock de dette et agrégation. Comptages non négatifs ; méga-navires sous-ensemble des escales quand définitions compatibles ; trafic vrac inclus dans tonnage total, non additif avec les EVP.

**OMPIC — deux formats longs.** `new_legal_entities`, `new_natural_person_businesses`, `new_businesses_total` count entier non négatif. Total dérivé = somme des deux catégories. Le cumul commence le 1er janvier ; flux mensuel = différence de deux cumuls consécutifs de même année (janvier = cumul). `current_source_sha256`, `previous_source_sha256`, `current_ytd`, `previous_ytd` obligatoires dans la structure dérivée ; hash précédent null autorisé pour janvier. Pas de reconstruction de mois manquant. Les révisions rendent les flux candidats.

**ERA5 — format large.** `temperature_mean_c`, `temperature_min_c`, `temperature_max_c` °C, ordre min≤moyenne≤max ; `soil_moisture_0_7cm`, `soil_moisture_7_28cm`, `soil_moisture_28_100cm` m³/m³ dans [0,1] ; `precipitation_mm` mm ≥0. Les bornes d'audit exploratoires de température : moyenne [-30,60], min [-50,60], max [-30,70] °C. Une image/mois attendue, 8×300 clés et aucune valeur manquante dans le snapshot. Les extrêmes mensuels spatialisés doivent conserver leur définition.

**MODIS — format large.** `ndvi_mean`, `evi_mean` indices sans dimension dans [-0,2,1] (soit -0,2 à 1) ; `valid_pixel_pct` % dans [0,100]. `valid_pixel_fraction` est un auxiliaire redondant, non compté dans les trois métriques principales. `pixel_quality_class` HIGH/MODERATE/LOW (MISSING possible dans une version future), `feature_eligible_candidate` booléen. Retenir les 45 LOW dans le stockage ; éligibilité provisoire, pas validation. 8×300 clés, zéro null sur les trois métriques.

### 5.4 Contrat des tables auxiliaires de provenance

- `staging/consolidated/hcp/hcp_observation_provenance.parquet` : 2 016 lignes, FK logique `observation_id` vers HCP consolidé, cardinalité N→1. Conserve les colonnes de la source candidate, y compris la position. Somme des `source_record_count` = 2 016.
- `staging/consolidated/finance/finance_observation_provenance.parquet` : 9 028 lignes, FK logique `observation_id` vers finance consolidée (aucun conflit dans ce snapshot), cardinalité N→1, `source_dataset` et `source_record_index`. Somme des `source_record_count` = 9 028.
- `staging/geography/tta_provinces_candidates.geojson` : FeatureCollection de 8 entités candidates, code unique, hash du fichier identique à celui des satellites ; source shape ID, boundary ID et empreinte source conservés dans les propriétés. Les métadonnées geoBoundaries et conditions de licence doivent rester accessibles.
- Les manifestes historiques conservent les chemins relatifs vers `raw/` dans la recherche locale. Ces fichiers bruts ne sont pas tous dans le partage Git ; le manifeste n'est pas un substitut aux originaux. Pour reproduire une extraction, accéder aux archives locales ou au stockage autorisé avec contrôle du SHA-256.

## 6. Règles de consolidation, d'exploitation et de validation

La consolidation ne constitue pas un modèle d'observations universel. Une fusion par `geo_code` seul, par nom seul ou par année seule serait incorrecte. Ne jamais additionner des taux/parts, des snapshots bancaires, des cumuls mensuels ou des budgets sans règle métier. Les chiffres portuaires, créations d'entreprises, nuitées futures, immobilier et luminosité nocturne sont des proxys d'activité, pas du PIB mesuré.

Étapes avant un futur passage Silver : vérifier les en-têtes HCP et bases comptables, contrôler les tableaux IPAI visuellement et les seuils de diffusion, valider les codes/units/positions BAM, vérifier l'OCR hydrique et l'échantillon investissements, examiner les contrôles aéroportuaires, homologuer les géométries et le registre d'indicateurs avec l'équipe. Pour un modèle, définir le cutoff de disponibilité source, fréquence cible, règles de vintage, agrégations justifiées et fenêtres temporelles ; exclure les données futures et préserver les indicateurs de manque/qualité. Aucun de ces modèles n'a été implémenté ici.

### 6.1 Points ouverts et arbitrage de clôture

| Sujet | État précis | Action future, hors livraison actuelle |
|---|---|---|
| HCP comptes régionaux | 38 tables rejetées, 2 DOC non convertis ; trous 2014–2016 et 2019 ; bases non confirmées | Parser historique avec mapping d'en-têtes exact et vérification comptable |
| BAM | 521 lignes rejetées, 1 514 combinaisons absentes dans la grille auditée | Corriger formats/unités, vérifier périodicité et correspondance des localités |
| IPAI | 38 blocs rejetés sur 60 ; 3 PDF sans bloc parmi 63 ; 1 URL d'archive non exploitable ; 21 nulls | Récupérer les anciennes structures et vérifier chaque catégorie/colonne/millésime |
| OMPIC | Deux pages rejetées ; trois mois de calcul non disponibles selon diagnostic | Rechercher les cumuls manquants et révisions ; conserver la distinction YTD/flux |
| Eau | 11 dates non archivées, une comparaison absente, OCR non homologué | Vérification visuelle et extraction individuelle des barrages |
| Investissement | 20 projets, couverture partielle | Valider TEFC/TEPC, coût/CP, compléter les tableaux et nouveaux projets |
| Air | Un dossier octobre, 3 aéroports ; contrôle qualité détaillé non communiqué ; HTTP 403 portail | Confirmer éditeur, date et résultats des contrôles ; accès aux archives autorisées |
| Port | 2023 non chiffré, autres années/ports manquants | Chercher le bilan 2023 et les séries ANP ; confirmer périmètres et précision |
| Tourisme | Pas de document acquis | Rechercher nuitées/arrivées/taux d'occupation avec grain destination |
| Géographie | 8 polygones candidats ; anciennes limites non retrouvées | Retrouver sources CHIRPS/Black Marble, IoU et validation d'équipe |
| MODIS | 45 LOW | Revoir seuil selon tâche, conserver flags |
| Dates de publication | Nombreuses dates non connues | Compléter les dates de disponibilité avant backtest |
| Contrats | Draft, non approuvés | Revue d'équipe, intégration dans `data/contracts/` seulement après approbation |

Le dernier ZIP HCP a bien été reçu, mais la récupération des années manquantes n'a pas été réalisée, conformément à la demande d'arrêt. Ne pas inclure de résultat d'un parser expérimental non exécuté dans cette livraison.

## 7. Livrables et procédure Git

### 7.1 Contenu de la livraison proposée

Destination proposée (décision de packaging, à vérifier avec `AGENTS.md`) : `data-acquisition/research/shared/initiative02/`. C'est une livraison de **recherche candidate** : aucun fichier n'est placé dans les répertoires Silver/Gold, ni dans `data/contracts/` officiel. La livraison est composée de :

- `TERRAPULSE_INITIATIVE02_PASSATION.md` (ce document) et `DATA_CONTRACTS_INITIATIVE02.json` (contrats draft) ;
- 10 tables Parquet principales, 2 tables de provenance et 1 GeoJSON candidat ;
- scripts Python d'acquisition, normalisation, audit et consolidation disponibles localement, issus des étapes ci-dessus ;
- rapports de couverture, inventaires et manifestes sélectionnés, contrôles, rejets et conflits disponibles ;
- `DELIVERY_VALIDATION.json` (audit structurel, types observés, liste des fichiers optionnels non trouvés), `DELIVERY_DATASET_CATALOG.csv` (catalogue actualisé) et `DELIVERY_MANIFEST.json` (empreintes et tailles des fichiers du paquet, hors lui-même) générés sur le poste local.

Les documents PDF/XLS bruts, fichiers OCR volumineux, CSV de cellules brutes, versions intermédiaires et checkpoints ne sont pas copiés dans Git par défaut. Ils demeurent localement, et doivent être sauvegardés sur un stockage autorisé par l'équipe. Les scripts repris peuvent avoir été conçus pour fonctionner sous `research/local/initiative02` avec les archives d'origine ; le paquet partagé seul n'est pas une garantie de réexécution intégrale. Les copies de scripts sont fournies pour audit et capitalisation ; un inventaire des fichiers optionnels absents est produit. Les rapports peuvent contenir des candidats non validés et des compteurs anciens ; le catalogue de livraison prévaut pour les dix tables finales.

### 7.2 Préparer et vérifier sur le poste local

Extraire le ZIP compagnon, par exemple dans `$HOME\Downloads\TERRAPULSE_INITIATIVE02_DELIVERY`, hors du repository, puis ouvrir PowerShell à la racine du repository. Relire `AGENTS.md`, les README et les licences (notamment limites géographiques et redistribution statistique). Vérifier l'absence de secrets dans les scripts et métadonnées. Le script ne copie pas tout le dossier local ni les credentials.

```powershell
Set-Location 'C:\Users\TAOUFIQ\Desktop\terrapulse-ai'
$kit = "$HOME\Downloads\TERRAPULSE_INITIATIVE02_DELIVERY"
& "$kit\publish_initiative02.ps1"
```

Si la politique PowerShell bloque l'exécution du `.ps1`, ne pas la contourner : utiliser directement Python puis les commandes Git autorisées après revue manuelle.

```powershell
python "$kit\prepare_delivery.py" `
  --base 'data-acquisition/research/local/initiative02' `
  --output 'data-acquisition/research/shared/initiative02'
```

Résultat attendu : dix datasets, 15 825 lignes, contrôles de clés PASS. Le script échoue si une table obligatoire est absente, si le nombre de lignes diffère, si une unité/colonne est incompatible, si un hash géographique ou une provenance ne correspond pas. Il ne modifie pas les données locales et ne corrige pas automatiquement une erreur. Inspecter `DELIVERY_VALIDATION.json`, les fichiers optionnels manquants et le manifeste. Une validation structurelle ne vaut pas approbation sémantique. Les scripts de packaging ont été écrits à partir des schémas et résultats de la conversation ; ils n'ont pas été exécutés sur l'ensemble des Parquet du poste local.

### 7.3 Commit/push (après revue explicite)

```powershell
& "$kit\publish_initiative02.ps1" -Publish
```

Le script vérifie la branche attendue, l'index Git vide, la présence et l'intégrité de la livraison, les fichiers ignorés/volumineux, l'état distant, puis sélectionne uniquement le dossier partagé. Il effectue un commit de recherche et un push normal, sans force, sans merge de main, sans PR et sans ajout global de tous les fichiers de travail. Si l'équipe exige une autre destination ou une validation préalable, arrêter avant `-Publish`. En cas d'échec, consulter `git status` et résoudre la cause sans supprimer les données brutes ni forcer le push. Une éventuelle PR et le passage Silver/Gold sont hors de cette clôture.

## 8. Passation à l'équipe / prochaine session

Commencer par lire ce document et le JSON des contrats, puis examiner `DELIVERY_VALIDATION.json` généré localement. Ne pas repartir de zéro : les 10 tables finales, 2 provenances, les limites candidates et les rapports résument l'état de recherche. Les résultats numériques proviennent des sorties locales communiquées pendant l'initiative et des documents inspectés ; ils n'ont pas tous été reproduits indépendamment par l'assistant sur les fichiers Parquet. Respecter les statuts candidats, les grains et les limites de comparabilité. La prochaine phase doit prioriser l'homologation et la revue d'équipe avant toute intégration Silver/Gold ou modélisation.
