# Catalogue des KPI de la couche Gold — TERRAPULSE AI

Version `gold_kpi_v0.1.0` · 26 novembre 2026 · statut : **candidat de recherche, non publié**.

Ce catalogue définit les indicateurs clés (KPI) à exposer dans la plateforme pour Tanger–Tétouan–Al Hoceïma (TTA), par domaine, avec leur nom, leur formule, la méthode économique ou statistique retenue, leur lecture, et les données encore manquantes pour les compléter. Le script [build_gold_kpis.py](build_gold_kpis.py) calcule tous les KPI dont les entrées existent déjà dans `data/lakehouse`.

**Bilan de l'exécution sur le lakehouse du 26/11/2026 :** 126 KPI définis, **115 calculés** (63 331 observations), 11 KPI tourisme définis et codés mais en attente de la table Silver correspondante.

| Domaine | KPI définis | Calculés | Grain le plus fin disponible | Profondeur |
| --- | --- | --- | --- | --- |
| Économie (comptes régionaux) | 17 | 17 | Région, annuel | 2017–2018, 2020–2024 |
| Consommation | 5 | 5 | Région, annuel | idem |
| Prix | 9 | 9 | 3 villes + Maroc, mensuel | 2017-01 → 2026-05 |
| Population | 6 | 6 | 8 provinces, annuel | 2014–2030 (projections) |
| Emploi | 8 | 8 | 8 provinces × milieu, annuel | 2017–2025 |
| Agriculture | 12 | 12 | 8 provinces, campagne / mensuel | 2014-15 → 2023-24 ; NDVI 2001–2025 |
| Climat et eau | 11 | 11 | 8 provinces, mensuel ; bassin, quotidien | 1991–2025 ; 19 jours pour l'eau |
| Finance | 13 | 13 | 16 localités bancaires, mensuel | 2014-01 → 2026-06 |
| Immobilier | 3 | 3 | Ville de Tanger, trimestriel | 2016T3 → 2026T3 (23 trimestres) |
| Entreprises | 7 | 7 | Région, mensuel | 2023-11 → 2026-08 |
| Transport et logistique | 13 | 13 | 3 aéroports, Tanger Med | 2 mois (aérien) ; 3 années (port) |
| Investissement public | 8 | 8 | Région, projet | PLF 2027 |
| Activité / industrie (proxy) | 3 | 3 | 8 provinces, mensuel | 2012–2025 |
| Tourisme | 11 | 0 | Destination, mensuel | en attente de structuration |

## 1. Conventions de la couche Gold

### Table de sortie

Une seule table longue, `output/gold_kpi_observations_candidates.parquet`.

| Colonne | Rôle |
| --- | --- |
| `kpi_id` | Identifiant stable du KPI, préfixé par domaine (`ECO_`, `PRX_`, `DEM_`, `EMP_`, `AGR_`, `CLI_`, `EAU_`, `FIN_`, `IMMO_`, `ENT_`, `AIR_`, `PORT_`, `INV_`, `ACT_`, `TOU_`) |
| `domain`, `kpi_name`, `unit`, `frequency` | Métadonnées d'affichage |
| `geo_level`, `geo_id`, `geo_name` | Géographie **native** de la source (voir ci-dessous) |
| `period` | `YYYY`, `YYYYQn`, `YYYY-MM`, `YYYY-MM-DD`, campagne `YYYY-YYYY`, fenêtre `YYYY/YYYY`, cumul `YYYY-MM/YYYY-MM` |
| `category` | Ventilation (secteur, milieu, céréale, division IPC, type de bien…), `all` sinon |
| `value` | Valeur numérique finie. Une entrée manquante donne une ligne **absente**, jamais zéro |
| `observation_type` | `official`, `official_projection`, `official_ocr`, `derived`, `estimate`, `quality_check` |
| `vintage` | Millésime de publication pour les comptes régionaux HCP |
| `input_status` | `approved_silver_inputs` ou `candidate_inputs_pending_homologation` |
| `sources`, `method_version` | Jeux Silver utilisés et version de méthode |

Clé métier : `kpi_id, geo_id, period, category, vintage`.

### Géographies

| `geo_level` | `geo_id` | Remarque |
| --- | --- | --- |
| `province` | `TTA-AH`, `TTA-CH`, `TTA-FA`, `TTA-LA`, `TTA-MF`, `TTA-OU`, `TTA-TA`, `TTA-TE` | Appariement par libellé depuis les dimensions BDS, ERA5 et MODIS |
| `region` | `TTA`, `REG-…` pour les 11 autres régions | Comptes régionaux, agrégats provinciaux |
| `national` | `MAR` | Référence |
| `city` | `IPC-TNG`, `IPC-TET`, `IPC-AHU`, `IPAI-TANGER_CITY` | Villes de l'IPC et de l'IPAI, non assimilées aux provinces |
| `banking_area`, `banking_locality` | `BAM-<code>` | Rayons d'action et localités BAM |
| `region_banking_perimeter` | `TTA-BAM4` | Somme des 4 rayons d'action (Tanger, Tétouan, Larache, Al Hoceïma) |
| `airport`, `port_complex`, `corporate_entity`, `hydraulic_basin` | `APT-…`, `PORT-…`, `BASIN-LOUKKOS` | Périmètre de l'infrastructure |

### Règles appliquées par le code

1. **Aucune imputation.** Les trous restent des trous. Les glissements utilisent une jointure exacte sur la période décalée, et les fenêtres glissantes exigent une fenêtre complète.
2. **Pas d'arithmétique entre millésimes** des comptes régionaux. Croissances et shift-share ne sont calculés qu'à l'intérieur d'un même millésime (2017→2018, 2020→2021, 2021→2022, 2023→2024).
3. **Pas de table de passage géographique implicite.** Les localités bancaires, villes IPC, aéroports et ports ne sont pas réaffectés aux provinces.
4. **Valeurs officielles reprises telles quelles**, valeurs dérivées et estimations étiquetées. Les estimations portent le badge *Estimation TERRAPULSE* à l'affichage.
5. **Rien n'est écrit dans `data/lakehouse/gold`.** La publication reste une décision d'équipe.

## 2. Boîte à outils méthodologique

Notations : `x_t` valeur à la période `t`, `r` territoire, `s` secteur, `N` référence nationale.

| Méthode | Formule | Intuition |
| --- | --- | --- |
| Glissement annuel | `100 × (x_t / x_{t−12} − 1)` (ou `t−4`, `t−1` selon la fréquence) | Neutralise la saisonnalité sans modèle |
| Moyenne annuelle glissante | `100 × (moy(x_t…x_{t−11}) / moy(x_{t−12}…x_{t−23}) − 1)` | Définition usuelle de l'inflation annuelle moyenne |
| Taux de croissance annuel moyen | `100 × ((x_T / x_0)^(1/(T−0)) − 1)` | Croissance lissée entre deux dates éloignées |
| Écart à une référence | `x_r − x_N` en points de pourcentage | Compare des taux sans ratio de ratios |
| Indice relatif | `100 × x_r / x_N` | Niveau de vie ou de prix relatif, Maroc = 100 |
| Quotient de localisation | `LQ_{r,s} = (VA_{r,s}/VA_r) / (VA_{N,s}/VA_N)` | `> 1` : la région est spécialisée dans le secteur |
| Herfindahl–Hirschman | `HHI = Σ p_i²` | Concentration : `1/n` (équiréparti) → `1` (tout sur un poste) |
| Indice de Krugman | `K_r = Σ_s |p_{r,s} − p_{N,s}|` | Distance de la structure régionale à la structure nationale, de 0 à 2 |
| Shift-share (Dunn) | `ΔVA_r = Σ_s VA⁰_{r,s}·g_N + Σ_s VA⁰_{r,s}·(g_{N,s} − g_N) + Σ_s VA⁰_{r,s}·(g_{r,s} − g_{N,s})` | Sépare l'effet national, l'effet de structure et l'effet propre à la région |
| Sigma-convergence | `CV_t = écart-type_r(y_{r,t}) / moyenne_r(y_{r,t})` | Une baisse dans le temps signale un resserrement des écarts régionaux |
| Anomalie standardisée | `z_t = (x_t − μ_m) / σ_m`, `μ_m, σ_m` du même mois calendaire sur la période de référence | Écart à la saison normale, comparable entre territoires |
| SPI (McKee et al.) | Cumul sur `k` mois, loi gamma ajustée par mois calendaire sur 1991–2020 avec masse en zéro, puis transformation en quantile normal | Sécheresse météorologique : `≤ −1` modérée, `≤ −1,5` sévère, `≤ −2` extrême |
| Vegetation Condition Index (Kogan) | `VCI = 100 × (NDVI − NDVI_min,m) / (NDVI_max,m − NDVI_min,m)` | Position dans l'historique du mois : `< 35` stress végétal |
| Coefficient de variation | `CV = 100 × σ / μ` | Instabilité brute |
| Cuddy–Della Valle | `CDV = CV × √(1 − R²_ajusté)` de la tendance linéaire | Instabilité nette de la tendance |
| Déflation | `100 × ((1 + g_nominal) / (1 + π) − 1)` | Croissance réelle |
| Gini saisonnier | Gini des 12 valeurs mensuelles d'une année | 0 : activité étalée, proche de 1 : concentrée sur quelques mois |
| Moyenne pondérée | `Σ w_i x_i / Σ w_i` | Agrégation de taux |
| Panel à effets fixes (MCO, erreurs robustes HC1) | `ln y_{r,t} = α_r + β ln P_{r,t} + γ V_{r,t} + ε_{r,t}` | `β` est une élasticité à l'intérieur de chaque province |

## 3. Catalogue par domaine

Légende du statut : **Calculé** (présent dans la sortie), **En attente** (formule et code prêts, donnée d'entrée absente).

### 3.1 Économie — comptes régionaux (HCP), région, annuel

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `ECO_GDP_NOMINAL` | PIB régional aux prix courants (MDH) | Valeur officielle | Taille de l'économie régionale | Calculé |
| `ECO_GDP_REAL_GROWTH` | Croissance réelle du PIB (%) | Valeur officielle (2023, 2024) | TTA : 4,9 % en 2024 | Calculé |
| `ECO_GDP_NOMINAL_GROWTH` | Croissance nominale (%) | `100 × (PIB_t / PIB_{t−1} − 1)` dans un même millésime | Inclut l'effet prix | Calculé |
| `ECO_GROWTH_GAP_NAT` | Écart de croissance région − Maroc (pp) | Croissance réelle régionale − croissance annuelle nationale reconstituée à partir du PIB trimestriel chaîné (somme des 4 trimestres) | Positif : la région croît plus vite que le pays (+0,5 pp en 2024) | Calculé |
| `ECO_GDP_NAT_SHARE` | Part dans le PIB national (%) | Valeur officielle | Poids économique (10,7 % en 2024) | Calculé |
| `ECO_GDP_PER_CAPITA` | PIB par habitant (DH) | Valeur officielle | Productivité apparente par habitant | Calculé |
| `ECO_GDP_PC_REL` | PIB par habitant relatif (Maroc = 100) | `100 × PIBhab_r / (Σ PIB / Σ Pop)`, population implicite `PIB / PIBhab` pour rester dans le même millésime | TTA : 97,5 en 2024, légèrement sous la moyenne nationale | Calculé |
| `ECO_SECTOR_SHARE_GDP` | Structure sectorielle du PIB (%) | `100 × VA_s / PIB`, recalculée à partir des VA (comble 2020–2021 où les parts publiées manquent) | Poids du primaire, secondaire, tertiaire et des impôts nets | Calculé |
| `ECO_LOCATION_QUOTIENT` | Quotient de localisation | Voir §2, référence = somme des 12 régions | Secondaire TTA : 1,32 (spécialisation industrielle) | Calculé |
| `ECO_SECTOR_HHI` | Concentration sectorielle | HHI des 3 parts de VA | Diversification du tissu productif | Calculé |
| `ECO_KRUGMAN_INDEX` | Spécialisation de Krugman | Voir §2 | 0,18 en 2024 : structure proche du pays, écart porté par l'industrie | Calculé |
| `ECO_SHIFT_SHARE` | Décomposition shift-share (MDH) | Voir §2, sur la VA nominale, même millésime | 2023→2024 : effet régional +856 MDH, effet de structure +614 MDH | Calculé |
| `ECO_SIGMA_CONVERGENCE` | Sigma-convergence | CV du PIB/hab entre les 12 régions | 0,48 (2021) → 0,42 (2024) : resserrement | Calculé |
| `ECO_ACCOUNTING_GAP` | Contrôle comptable (MDH) | `PIB − (VA_I + VA_II + VA_III + impôts nets)` | Doit rester dans ±3 MDH (règle du contrat) | Calculé |
| `ECO_VINTAGE_REVISION` | Révision entre millésimes (%) | `100 × (valeur_dernier / valeur_premier − 1)` pour une même année | PIB 2021 révisé de +0,3 % | Calculé |
| `ECO_NAT_GDP_GROWTH_YOY` | Croissance du PIB national, glissement annuel (%) | `t / t−4` sur volumes chaînés CVS | Contexte Maroc trimestriel | Calculé |
| `ECO_NAT_GDP_GROWTH_QOQ` | Croissance du PIB national t/t−1 (%) | `t / t−1`, série CVS | Dynamique conjoncturelle | Calculé |

### 3.2 Consommation

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `ECO_HH_CONSUMPTION` | Dépenses de consommation finale des ménages (MDH) | Valeur officielle | Taille du marché de consommation | Calculé |
| `ECO_CONS_PER_CAPITA` | DCFM par habitant (DH) | Valeur officielle | Niveau de vie apparent | Calculé |
| `ECO_CONS_PC_REL` | DCFM par habitant relative (Maroc = 100) | Comme `ECO_GDP_PC_REL` | Niveau de vie relatif | Calculé |
| `ECO_CONS_TO_GDP` | Ratio DCFM / PIB (%) | `100 × DCFM / PIB` | Propension moyenne apparente à consommer. Un ratio inférieur au ratio national signale une région exportatrice de valeur ajoutée | Calculé |
| `ECO_NAT_DEMAND_SHARE` | Poids des composantes de la demande nationale (%) | `100 × composante / PIB` sur volumes chaînés. Les parts ne somment pas à 100 (non-additivité du chaînage) | Contexte : consommation, FBC, échanges extérieurs | Calculé |

Les indicateurs de prix (§3.3) et de dépôts bancaires (§3.8) complètent la lecture du pouvoir d'achat.

### 3.3 Prix — IPC base 2017, Tanger, Tétouan, Al Hoceïma et Maroc, mensuel

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `PRX_CPI_INDEX` | Indice général | Valeur officielle | Les niveaux ne se comparent pas entre villes (chaque ville = 100 en 2017) | Calculé |
| `PRX_INFLATION_YOY` | Inflation en glissement annuel (%) | Glissement 12 mois, indice général et 12 divisions | Rythme de hausse des prix. Tanger : 1,6 % en mai 2026 | Calculé |
| `PRX_INFLATION_MOM` | Variation mensuelle (%) | `t / t−1`, non désaisonnalisée | Choc du mois | Calculé |
| `PRX_INFLATION_AVG12` | Inflation en moyenne annuelle glissante (%) | Voir §2 | Tendance lissée, comparable aux chiffres annuels HCP | Calculé |
| `PRX_INFLATION_GAP_NAT` | Écart d'inflation ville − Maroc (pp) | Glissement ville − glissement national, général et alimentation (division 01) | Tension locale sur les prix | Calculé |
| `PRX_CORE_MEDIAN_PROXY` | Inflation médiane des divisions (%) | Médiane non pondérée des 12 glissements de divisions | Proxy d'inflation sous-jacente, robuste aux chocs alimentaires ou énergétiques. **Estimation** tant que les pondérations manquent | Calculé |
| `PRX_INFLATION_VOL12` | Volatilité de l'inflation mensuelle (pp) | Écart-type des 12 dernières variations mensuelles | Instabilité des prix | Calculé |
| `PRX_FOOD_RELATIVE_PRICE` | Prix relatif de l'alimentation | `100 × IPC_alimentation / IPC_général` | Hausse : l'alimentation renchérit plus vite que le panier, pression sur les ménages modestes | Calculé |
| `PRX_CITY_DISPERSION` | Dispersion entre les 3 villes (pp) | Max − min des 3 glissements | Hétérogénéité intra-régionale | Calculé |

### 3.4 Population — projections HCP, 8 provinces × milieu, annuel

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `DEM_POPULATION` | Population projetée | Valeur officielle ; région = somme des 8 provinces | Dénominateur de tous les ratios par habitant | Calculé |
| `DEM_URBANISATION_RATE` | Taux d'urbanisation (%) | `100 × urbain / ensemble` | Tanger-Assilah : 95 % | Calculé |
| `DEM_POP_GROWTH` | Croissance annuelle (%) | `t / t−1` | Dynamique démographique | Calculé |
| `DEM_POP_CAGR_5Y` | Accroissement annuel moyen sur 5 ans (%) | TCAM, voir §2 | Tendance lissée | Calculé |
| `DEM_SHARE_OF_REGION` | Poids de la province dans la région (%) | `100 × Pop_p / Pop_TTA` | Répartition interne | Calculé |
| `DEM_SHARE_OF_NATION` | Poids de la région dans le Maroc (%) | `100 × Pop_TTA / Σ provinces` | 10,7 % | Calculé |

### 3.5 Emploi — ENE, 8 provinces × milieu, annuel

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `EMP_UNEMPLOYMENT_RATE` | Taux de chômage (%) | Valeur officielle | M'Diq-Fnideq : 15,3 % en 2025 | Calculé |
| `EMP_ACTIVITY_RATE` | Taux d'activité (%) | Valeur officielle | Participation au marché du travail | Calculé |
| `EMP_EMPLOYMENT_RATE` | Taux d'emploi (%) | Valeur officielle | Part de la population en âge de travailler occupée | Calculé |
| `EMP_UNEMP_GAP_MEDIAN` | Écart à la médiane des provinces du Maroc (pp) | Taux provincial − médiane des provinces renseignées la même année | Position relative, à défaut de taux national officiel dans le jeu | Calculé |
| `EMP_UNEMP_CHANGE_PP` | Variation annuelle du chômage (pp) | `u_t − u_{t−1}` | Sens de l'évolution | Calculé |
| `EMP_URBAN_RURAL_GAP` | Écart urbain − rural (pp) | `u_urbain − u_rural` | Dualité du marché du travail | Calculé |
| `EMP_RATE_COHERENCE_GAP` | Contrôle de cohérence (pp) | `emploi − activité × (1 − chômage/100)` | Doit rester sous 0,15 pp (arrondis). Vérifié : max 0,09 | Calculé |
| `EMP_UNEMP_TTA_PROXY` | Taux de chômage régional reconstitué (%) | Moyenne des taux provinciaux pondérée par `population × taux d'activité` | **Estimation** : 7 provinces sur 8 (Fahs-Anjra absente), pondération par population totale faute de population de 15 ans et plus | Calculé |

### 3.6 Agriculture — céréales (BDS), NDVI MODIS, 8 provinces

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `AGR_CEREAL_AREA` | Superficie céréalière (1 000 ha) | Valeur officielle par céréale ; total = somme des 4 céréales | Effort de mise en culture | Calculé |
| `AGR_CEREAL_PRODUCTION` | Production céréalière (1 000 qx) | Valeur officielle ; total = somme | Volume récolté | Calculé |
| `AGR_CEREAL_YIELD` | Rendement (qx/ha) | `production / superficie` si superficie > 0 | TTA : 20,1 qx/ha en 2023-24 | Calculé |
| `AGR_YIELD_GAP_5Y` | Écart à la moyenne des 5 campagnes précédentes (%) | `100 × (rdt_t / moy(rdt_{t−1…t−5}) − 1)`, au moins 3 campagnes | Bonne ou mauvaise campagne par rapport à la norme récente | Calculé |
| `AGR_PRODUCTION_GROWTH` | Variation de la production (%) | `t / t−1` | Choc de campagne | Calculé |
| `AGR_SHARE_OF_REGION` | Part de la province dans la production régionale (%) | `100 × Prod_p / Prod_TTA` | Géographie de la production | Calculé |
| `AGR_SHARE_OF_NATION` | Part de la région dans la production nationale (%) | `100 × Prod_TTA / Prod_Maroc` | 18,1 % en 2023-24, année sèche au niveau national | Calculé |
| `AGR_CEREAL_MIX_HHI` | Concentration de l'assolement | HHI des parts de superficie par céréale | Dépendance à une seule céréale | Calculé |
| `AGR_YIELD_INSTABILITY` | Instabilité du rendement (%) | CV et indice de Cuddy–Della Valle sur 10 campagnes | Exposition au risque climatique | Calculé |
| `AGR_NDVI` | NDVI moyen | Mois éligibles seulement (≥ 50 % de pixels valides) | Vigueur de la végétation | Calculé |
| `AGR_NDVI_ANOMALY_Z` | Anomalie standardisée du NDVI | z-score par mois calendaire, référence 2001–2020 | Signal précoce de stress avant la récolte | Calculé |
| `AGR_VCI` | Vegetation Condition Index (0–100) | Voir §2 | `< 35` : stress, `> 65` : conditions favorables | Calculé |

### 3.7 Climat et eau — CHIRPS, ERA5-Land, Maa Dialna

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `CLI_RAINFALL_MM` | Pluviométrie mensuelle (mm) | Moyenne spatiale CHIRPS | Niveau observé | Calculé |
| `CLI_RAIN_ANOMALY_PCT` | Écart à la normale 1991–2020 (%) | `100 × (P − normale) / normale`, non calculé si normale < 5 mm | Mois sec ou humide. Les mois d'été sont exclus car le ratio n'a pas de sens | Calculé |
| `CLI_SPI_3` | SPI 3 mois | Voir §2 | Sécheresse agricole de court terme | Calculé |
| `CLI_SPI_12` | SPI 12 mois | Voir §2 | Sécheresse hydrologique | Calculé |
| `CLI_SEASON_RAIN_CUM_PCT` | Cumul de campagne vs normale (%) | Cumul depuis septembre rapporté au cumul normal à la même date | Indicateur de campagne agricole le plus parlant pour un décideur | Calculé |
| `CLI_TEMP_ANOMALY_C` | Anomalie de température (°C) | Température moyenne − moyenne 2001–2020 du même mois | Stress thermique | Calculé |
| `CLI_SOIL_MOISTURE_Z` | Anomalie d'humidité du sol 7–28 cm | z-score, référence 2001–2020 | Sécheresse édaphique, plus proche du besoin des cultures que la pluie | Calculé |
| `EAU_RESERVOIR_STOCK` | Réserve des barrages du Loukkos (Mm³) | Valeur OCR en attente de revue visuelle | Disponibilité en eau | Calculé |
| `EAU_FILL_RATE` | Taux de remplissage (%) | `100 × réserve / capacité` | 72 % au 23/11/2026 | Calculé |
| `EAU_FILL_YOY_PP` | Écart au taux de la même date N−1 (pp) | `taux − taux N−1 publié` | +27 pp : situation nettement meilleure qu'un an plus tôt | Calculé |
| `EAU_STOCK_DAILY_CHANGE` | Variation journalière moyenne (Mm³/jour) | `Δ réserve / Δ jours` entre deux relevés consécutifs | Rythme de vidange ou de remplissage | Calculé |

### 3.8 Finance et immobilier — BAM, BAM/ANCFCC

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `FIN_DEPOSITS` | Encours des dépôts (MDH) | Valeur officielle / 1 000 ; `TTA-BAM4` = somme des 4 rayons | Épargne collectée localement (126,7 Md DH en juin 2026) | Calculé |
| `FIN_CREDITS` | Encours des crédits (MDH) | Idem | Financement distribué par les guichets locaux | Calculé |
| `FIN_DEPOSITS_YOY` | Croissance annuelle des dépôts (%) | Glissement 12 mois | Dynamique de l'épargne (+9,5 %) | Calculé |
| `FIN_CREDITS_YOY` | Croissance annuelle des crédits (%) | Glissement 12 mois | Cycle du crédit | Calculé |
| `FIN_DEPOSITS_REAL_YOY` | Croissance réelle des dépôts (%) | Déflation par l'IPC de la ville du même nom (Larache : IPC national) | Épargne en pouvoir d'achat | Calculé |
| `FIN_LOAN_TO_DEPOSIT` | Ratio crédits / dépôts (%) | `100 × crédits / dépôts` | Réemploi local de l'épargne. Un ratio bas indique une place exportatrice d'épargne ; les crédits sont rattachés au guichet, pas au lieu d'investissement | Calculé |
| `FIN_BRANCHES` | Guichets bancaires | Valeur officielle | Maillage bancaire | Calculé |
| `FIN_DEPOSITS_PER_BRANCH` | Dépôts par guichet (MDH) | `dépôts / guichets` | Productivité du réseau | Calculé |
| `FIN_NAT_DEPOSIT_SHARE` | Part nationale des dépôts (%) | Valeur officielle | Poids financier de la place | Calculé |
| `FIN_NAT_CREDIT_SHARE` | Part nationale des crédits (%) | Valeur officielle | Idem | Calculé |
| `FIN_DEPOSIT_CONCENTRATION_HHI` | Concentration spatiale des dépôts | HHI des parts des 4 rayons | Polarisation sur Tanger | Calculé |
| `FIN_DEPOSITS_PER_CAPITA` | Dépôts par habitant (DH) | Dépôts `TTA-BAM4` de décembre / population TTA | **Estimation** : le périmètre bancaire n'est pas certifié égal à la région | Calculé |
| `FIN_BRANCH_DENSITY` | Guichets pour 10 000 habitants | `guichets × 10 000 / population` | Inclusion financière, même réserve | Calculé |
| `IMMO_PRICE_QOQ` | Variation trimestrielle des prix (%) | Valeur officielle IPAI, Tanger, par type de bien | Tension immobilière | Calculé |
| `IMMO_PRICE_4Q_COMPOUND` | Variation composée sur 4 trimestres (%) | `100 × (Π(1 + q_i/100) − 1)` si les 4 trimestres existent | Approximation du glissement annuel, sans reconstituer de niveau d'indice | Calculé |
| `IMMO_TRANSACTIONS_QOQ` | Variation trimestrielle des transactions (%) | Valeur officielle | Liquidité du marché | Calculé |

### 3.9 Entreprises — OMPIC, région

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `ENT_CREATIONS_MONTHLY` | Créations mensuelles | Différence de cumuls consécutifs (Silver), valeurs négatives écartées | Flux d'entrepreneuriat | Calculé |
| `ENT_CREATIONS_YOY` | Glissement annuel des créations (%) | `t / t−12` | Dynamique | Calculé |
| `ENT_CREATIONS_MA3` | Moyenne mobile 3 mois | Fenêtre complète exigée | Lisse le bruit mensuel | Calculé |
| `ENT_LEGAL_ENTITY_SHARE` | Part des personnes morales (%) | `100 × PM / total` | Formalisation et taille des projets (62 % en août 2026) | Calculé |
| `ENT_CREATION_RATE_10K` | Créations sur 12 mois pour 10 000 habitants | `Σ 12 mois × 10 000 / population` | Intensité entrepreneuriale comparable entre régions (36) | Calculé |
| `ENT_CREATIONS_YTD` | Cumul depuis janvier | Valeur officielle | Lecture des bulletins OMPIC | Calculé |
| `ENT_CREATIONS_YTD_YOY` | Variation du cumul vs même mois N−1 (%) | Glissement sur cumul | −7,6 % à fin août 2026 | Calculé |

### 3.10 Transport et logistique — aéroports, Tanger Med

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `AIR_PASSENGERS` | Passagers aériens | Valeur officielle ; `category` = `monthly:` ou `ytd:` + segment | Connectivité et tourisme | Calculé |
| `AIR_PASSENGERS_YOY` | Variation annuelle publiée (%) | Valeur officielle | Dynamique | Calculé |
| `AIR_MOVEMENTS` | Mouvements d'avions | Valeur officielle | Offre | Calculé |
| `AIR_FREIGHT` | Fret aérien (t) | Valeur officielle | Logistique à haute valeur | Calculé |
| `AIR_INTERNATIONAL_SHARE` | Part de l'international (%) | `100 × international / total` | Ouverture (Tanger : 92 %) | Calculé |
| `AIR_PAX_PER_MOVEMENT` | Emport moyen | `passagers / mouvements` | Taille des appareils et remplissage (135 à Tanger) | Calculé |
| `AIR_EUROPE_MARKET_SHARE` | Part de l'Europe dans l'international (%) | `100 × Europe / international` | Dépendance à un marché (99 %) | Calculé |
| `AIR_ROUTE_CONCENTRATION` | Part des premières routes (%) | Somme des parts publiées (5 routes) | Dépendance à quelques lignes | Calculé |
| `PORT_ACTIVITY` | Activité de Tanger Med | Valeur officielle ; `category` = EVP, tonnage, camions TIR, passagers, véhicules, escales, CA, investissement, dette | Hub logistique | Calculé |
| `PORT_ACTIVITY_CAGR` | Croissance annuelle moyenne (%) | TCAM entre deux années disponibles | EVP : +16,1 %/an 2022–2024, +8,4 % en 2025 | Calculé |
| `PORT_TEU_PER_CALL` | EVP par escale | `EVP / escales` | Massification (527 → 666) | Calculé |
| `PORT_INVESTMENT_RATE` | Taux d'investissement de TMPA (%) | `100 × investissement réalisé / CA` | Effort d'investissement | Calculé |
| `PORT_DEBT_TO_REVENUE` | Dette / CA | `dette financière / CA` | Levier (stock de fin de période sur flux annuel) | Calculé |

### 3.11 Investissement public — note de répartition régionale MEF, PLF 2027

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `INV_PORTFOLIO_COST` | Coût total du portefeuille (MDH) | Somme des coûts des 20 projets recensés | 72,6 Md DH | Calculé |
| `INV_SECTOR_SHARE` | Répartition sectorielle (%) | `100 × coût_secteur / coût total` | Logistique 60 %, industrie 20 % | Calculé |
| `INV_SECTOR_HHI` | Concentration sectorielle | HHI des parts | 0,41 : portefeuille concentré | Calculé |
| `INV_PROJECT_CONCENTRATION` | Poids des 3 plus grands projets (%) | `100 × top 3 / total` | 80 % | Calculé |
| `INV_PROGRAMMED_CREDITS` | Crédits de paiement programmés (MDH) | Somme par année ; `category` indique le nombre de projets renseignés | Profil de décaissement | Calculé |
| `INV_EXECUTION_RATE` | Taux d'exécution pondéré par le coût (%) | `Σ taux × coût / Σ coût`, financier (`tefc`) et physique (`tepc`) | Avancement réel du portefeuille | Calculé |
| `INV_EXECUTION_GAP` | Écart physique − financier (pp) | Différence des deux taux | Positif : les travaux avancent plus vite que les paiements | Calculé |
| `INV_COST_PER_CAPITA` | Coût par habitant (DH) | `coût total / population TTA` | Effort public rapporté à la population | Calculé |

### 3.12 Activité et industrie — proxy par la luminosité nocturne

Aucune série industrielle territoriale n'existe encore dans le lakehouse. En attendant, l'industrie se lit par : `ECO_LOCATION_QUOTIENT` et `ECO_SECTOR_SHARE_GDP` (secondaire), `PORT_ACTIVITY` (exports Renault et Stellantis, camions TIR), et les KPI ci-dessous.

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `ACT_NTL_RADIANCE` | Radiance nocturne (nW/cm²/sr) | Mois ayant passé le filtre qualité | Proxy d'activité et d'urbanisation | Calculé |
| `ACT_NTL_INDEX_2019` | Indice de luminosité (2019 = 100) | Moyenne annuelle des mois qualifiés (≥ 6 mois) rapportée à 2019 | Trajectoire de l'activité provinciale. À lire avec prudence : ~50 % des mois sont rejetés | Calculé |
| `ACT_NTL_GROWTH` | Croissance annuelle (%) | `t / t−1` sur la moyenne annuelle | Idem | Calculé |

### 3.13 Tourisme — Observatoire du Tourisme (en attente de la table Silver)

Le zip `TOURISM_ANP_REVIEW` contient l'inventaire de 59 tableaux de bord mensuels et leur texte extrait (2019-01 → 2026-09, avec trous : 2019-09, 2019-10, 2020-01 → 2022-08). Les tableaux par destination donnent, pour **Tanger** et **M'diq-Fnideq** : nuitées en EHTC, taux d'occupation, durée moyenne de séjour ; et pour les postes frontières **Aéroport Tanger Ibn Battouta, Port de Tanger Ville, Tanger Med** : arrivées. Il n'existe pas encore de table structurée. Le code attend le schéma suivant à l'emplacement `silver/observatoire_tourisme/tourism/tourism_observations_candidates.parquet` :

`geo_type, geo_code, geography, indicator, period (YYYY-MM), aggregation ('monthly'), value, unit`, avec `indicator ∈ {nights, arrivals, border_arrivals, occupancy_rate, average_stay}` et `geo_code = 'MAR'` pour le total national.

| KPI | Nom | Formule et méthode | Lecture | Statut |
| --- | --- | --- | --- | --- |
| `TOU_NIGHTS` | Nuitées en EHTC | Valeur officielle | Volume d'activité hôtelière | En attente |
| `TOU_ARRIVALS` | Arrivées en EHTC | Valeur officielle | Fréquentation | En attente |
| `TOU_BORDER_ARRIVALS` | Arrivées aux postes frontières | Valeur officielle par poste | Flux d'entrée (touristes étrangers et MRE) | En attente |
| `TOU_OCCUPANCY_RATE` | Taux d'occupation (%) | Valeur officielle | Tension sur la capacité | En attente |
| `TOU_AVERAGE_STAY` | Durée moyenne de séjour publiée (nuits) | Valeur officielle | Type de tourisme (transit vs séjour) | En attente |
| `TOU_NIGHTS_YOY` | Glissement annuel des nuitées (%) | `t / t−12` | Dynamique | En attente |
| `TOU_BORDER_ARRIVALS_YOY` | Glissement annuel des arrivées (%) | `t / t−12` | Dynamique | En attente |
| `TOU_RECOVERY_VS_2019` | Indice de récupération (même mois 2019 = 100) | `100 × nuitées_t / nuitées_même mois 2019` | Rattrapage post-Covid | En attente |
| `TOU_NIGHTS_NAT_SHARE` | Part dans les nuitées nationales (%) | `100 × destination / Maroc` | Poids touristique | En attente |
| `TOU_SEASONALITY_GINI` | Saisonnalité (Gini mensuel) | Voir §2, années complètes | Dépendance à la haute saison | En attente |
| `TOU_STAY_DERIVED` | Durée de séjour dérivée (nuits) | `nuitées / arrivées` | Contrôle de la valeur publiée | En attente |

Le code tourisme est testé sur des données synthétiques (voir [test_build_gold_kpis.py](test_build_gold_kpis.py)). `AIR_PASSENGERS` et `PORT_ACTIVITY` (passagers) donnent déjà un signal partiel de fréquentation.

## 4. Modèles économétriques

### Calculé : élasticité du rendement céréalier à la pluie

Panel 8 provinces × 9 campagnes (72 observations), effets fixes province, erreurs robustes HC1. Sortie : `output/model_agri_yield_weather.csv`.

`ln(rendement) = α_province + β · ln(pluie oct.–avr.) + γ · NDVI fév.–avr. + ε`

| Spécification | β pluie | Écart-type | γ NDVI | R² |
| --- | --- | --- | --- | --- |
| Pluie seule | 0,79 | 0,26 | — | 0,54 |
| Pluie + NDVI | 0,71 | 0,30 | 1,59 (t = 0,65, non significatif) | 0,54 |

Lecture : +10 % de pluie de campagne s'accompagne d'environ +8 % de rendement à l'intérieur d'une province. Le NDVI n'ajoute pas d'information significative une fois la pluie prise en compte. C'est une association sur 9 campagnes, sans validation hors échantillon : à présenter comme résultat exploratoire.

### Proposés, non calculés (données insuffisantes aujourd'hui)

| Modèle | Spécification | Ce qu'il manque |
| --- | --- | --- |
| Loi d'Okun régionale | `Δu_t = a + b · g_t` | Croissance réelle régionale sur plus de 2 années |
| Bêta-convergence | `ln(y_T/y_0)/T = a + b · ln(y_0)` sur les 12 régions | Série de PIB/hab à base comptable homogène |
| Élasticité PIB–lumières (Henderson et al.) | `ln PIB_r,t = a_r + φ · ln NTL_r,t` | Somme des radiances par province et surfaces validées |
| Désagrégation provinciale du PIB | Répartition descendante du PIB régional par des clés (lumières, population, dépôts) | Idem, plus une validation sur une cible observée |
| Prévision IPC à un mois | SARIMA ou modèle à composantes, par ville | IPC à jour (juin–octobre 2026) et dates de publication |
| Estimation avancée du chômage EMO | Régression pont sur indicateurs mensuels | Historique EMO régional rétropolé |
| Transmission des prix alimentaires | `π_alim,ville = a + Σ b_k · π_alim,Maroc,t−k` | Calculable dès maintenant, à ajouter en v0.2 |

## 5. Données manquantes, par ordre de priorité

### Priorité 1 — bloque des KPI déjà définis ou fausse leur lecture

| # | Manque | KPI concernés | Où le trouver |
| --- | --- | --- | --- |
| 1 | **Table tourisme structurée** (nuitées, arrivées, taux d'occupation, DMS par destination ; arrivées par poste frontière). Le zip ne contient que textes et inventaires | Les 11 `TOU_*` | Parser les 59 PDF de l'[Observatoire du Tourisme](https://www.observatoiredutourisme.ma/) déjà téléchargés (pages régionales repérées dans `tourism_page_inventory.csv`). Compléter 2019-09/10 et 2020–2022 par les notes de conjoncture HCP TTA et le ministère du Tourisme |
| 2 | **IPC de juin à octobre 2026** (la BDS s'arrête à mai 2026) et **pondérations IPC base 2017** par division et par ville | `PRX_*` à jour ; contributions par division, inflation sous-jacente pondérée, agrégat non alimentaire | [Bulletins IPC régionaux HCP](https://www.hcp.ma/region-tanger/Indice-des-Prix-a-la-Consommation_r12.html), note méthodologique IPC base 2017 |
| 3 | **Chômage de Fahs-Anjra**, taux ENE **régional et national officiels**, **population de 15 ans et plus** par province, **EMO trimestrielle** régionale | `EMP_UNEMP_TTA_PROXY` (estimation à remplacer), effectifs de chômeurs, suivi infra-annuel | BDS `IMT_TXCH_*` (ventilation régionale), [note EMO T3 2026](https://www.hcp.ma/attachment/2928207/), rétropolations EMO 2017–2025, RGPH 2024 |
| 4 | **Comptes régionaux incomplets** : année 2019 absente, rien avant 2017, croissance réelle seulement 2023–2024, base comptable non confirmée, pas de détail par branche | `ECO_*` en série longue, Okun, convergence | Notes HCP « Comptes régionaux » 2019 et 2020, tableaux 1 à 19 de la [note 2024](https://www.hcp.ma/region-tanger/attachment/2891718/), BDS |
| 5 | **Table de passage géographique validée** (localités BAM → provinces, villes IPC, aéroports, ports) et **superficies** provinciales | Densité de population, dépôts par habitant par province, densité bancaire provinciale | `staging/geography/tta_provinces_candidates.geojson` à homologuer ; découpage administratif HCP |
| 6 | **RGPH 2024 observé** par province (population, âge, ménages) et millésime des projections | Tous les ratios par habitant ; taux de dépendance | [Portail RGPH 2024 TTA](https://www.hcp.ma/region-tanger/RGPH-2024_r25.html) |

### Priorité 2 — ouvre un domaine demandé (industrie, consommation) ou allonge une série trop courte

| # | Manque | Utilité | Où le trouver |
| --- | --- | --- | --- |
| 7 | **Industrie** : production, emploi, exportations | KPI industriels directs au lieu de proxys | IPIEM et IPPIEM (HCP, national) ; exportations par bureau douanier (Office des Changes, ADII) ; emplois déclarés (CNSS) ; zones industrielles (TMSA, Tanger Free Zone) ; consommation électrique par province (ONEE) ; ventes de ciment par région (APC) |
| 8 | **Consommation des ménages** détaillée | Structure du budget, crédit à la consommation, biens durables | Enquête nationale sur le niveau de vie (HCP) ; crédits par objet (BAM) ; immatriculations (AIVAM) ; transferts MRE (Office des Changes) ; confiance des ménages (HCP, national) |
| 9 | **Agriculture hors céréales** et campagne 2024-25 | Fruits rouges et cultures sucrières du Loukkos, olivier, maraîchage, élevage, pêche | DRA TTA et ORMVA du Loukkos ; ministère de l'Agriculture ; débarquements par port (ONP) ; BDS |
| 10 | **Historique des barrages** (19 jours seulement, bassin agrégé) | Anomalies saisonnières de remplissage, détail par barrage | Archives quotidiennes [Maa Dialna](https://www.maadialna.ma/), ABH Loukkos, data.gov.ma |
| 11 | **Ports** : Tanger Med 2023 et séries infra-annuelles ; ports ANP (Tanger Ville, Larache, Al Hoceïma, Jebha) | Série continue, passagers et croisières | Communiqués trimestriels Tanger Med ; 30 documents ANP inventoriés dans le zip (`anp_document_inventory.csv`) à structurer |
| 12 | **Trafic aérien** : seulement octobre 2025 et 2026 | Saisonnalité, lien avec le tourisme | Statistiques mensuelles ONDA |
| 13 | **Immobilier** : niveaux d'indice IPAI, nombre de transactions, 18 trimestres manquants, autres villes ; autorisations de construire | Glissement annuel exact, KPI construction | BAM/ANCFCC (séries IPAI) ; notes de conjoncture HCP TTA ; agences urbaines |
| 14 | **Entreprises** : radiations et défaillances, ventilation par province et par secteur | Solde net de créations, taux de survie | OMPIC (baromètre), Inforisk, recensement économique HCP |

### Priorité 3 — enrichissements

| # | Manque | Où le trouver |
| --- | --- | --- |
| 15 | Historique des notes de répartition régionale de l'investissement (PLF 2020–2026), IDE, projets approuvés | MEF, AMDIE, CRI TTA |
| 16 | **Dates de publication** (`published_at` vide presque partout) | Nécessaires à toute prévision en temps réel ; à relever sur les pages sources |
| 17 | Indicateurs sociaux : pauvreté, éducation, santé | Carte de la pauvreté et annuaires statistiques HCP |
| 18 | Somme des radiances nocturnes par province | Retraitement Black Marble, pour la désagrégation du PIB |

## 6. Points d'attention relevés dans les données

- **Banque** : 128 mois renseignés sur 150 pour les rayons d'action. Les glissements annuels manquent là où le mois de référence est absent. Le rayon Tanger (`BAM-86`) est proche de la somme des localités Tanger et Asilah, ce qui suggère que les rayons agrègent les localités ; à confirmer avant tout cumul.
- **Emploi** : séries rurales lacunaires (Ouezzane, Chefchaouen), Fahs-Anjra sans taux de chômage.
- **IPAI** : 23 trimestres sur 41, donc peu de variations composées sur 4 trimestres.
- **Luminosité nocturne** : le filtre qualité rejette environ la moitié des mois ; l'indice 2019 = 100 de Tétouan tombe à 68 en 2024, ce qui ressemble davantage à un effet de sélection des mois qu'à une chute d'activité.
- **Projections de population** : millésime inconnu, probablement antérieur au RGPH 2024.
- **Investissement** : la signification de `tefc_pct` (lu comme exécution financière) et `tepc_pct` (lu comme exécution physique) n'est documentée nulle part dans le dépôt. À confirmer sur la note MEF ; si l'ordre est inversé, le signe de `INV_EXECUTION_GAP` s'inverse.
- **Eau** : valeurs issues d'OCR, en attente de revue visuelle.
- **Entrées candidates** : tous les jeux Initiative 02 portent `publication_allowed: false`. Les KPI qui en dérivent héritent du statut `candidate_inputs_pending_homologation`.

## 7. Exécution

```powershell
python -m pip install -r data-acquisition\research\shared\gold_kpi_catalog\requirements.txt
python data-acquisition\research\shared\gold_kpi_catalog\build_gold_kpis.py
python -m pytest data-acquisition\research\shared\gold_kpi_catalog -q
```

Résultat attendu : `63331 observations | 115/126 KPIs computed`, et 7 tests réussis.

| Sortie (`output/`) | Contenu |
| --- | --- |
| `gold_kpi_observations_candidates.parquet` | Table longue des KPI |
| `kpi_registry.csv` | Un KPI par ligne : métadonnées, nombre de lignes, couverture temporelle, statut |
| `model_agri_yield_weather.csv` | Coefficients du modèle rendement–pluie |
| `run_manifest.json` | Empreintes SHA-256 des entrées lues, entrées manquantes |

## 8. Suite proposée

1. Structurer le tourisme (priorité 1, n° 1) : les 11 KPI se calculeront sans modifier le code.
2. Valider avec l'équipe les 115 KPI, puis rédiger les contrats `data/contracts/gold_kpi_*` et déplacer la logique validée vers `backend/`.
3. Récupérer l'IPC récent et les pondérations, puis ajouter contributions et inflation sous-jacente pondérée.
4. Homologuer la géographie pour débloquer les ratios par habitant au niveau provincial.
