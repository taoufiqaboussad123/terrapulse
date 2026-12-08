# TERRAPULSE AI — DR-004 | Audit des sources complémentaires

**Snapshot : 25 novembre 2026 — proposition pour revue collective, non publiée en Silver/Gold.**

## 1. Objet et périmètre
Compléter DR-003 sans imputation, sans confondre les méthodes statistiques ni les géographies. Références : DR-002, DR-003 et passation DR-004. Le CSV compagnon distingue les grilles historiques et étendues, les séries RGPH séparées et les sources candidates. Les totaux ne doivent pas être additionnés entre périmètres.

## 2. Registre des sources
| ID | Source | Décision | Localisation | Résultat / limite |
|---|---|---|---|---|
| SRC-001 | HCP IPC régional septembre 2026 | GO_RESTRICTIONS | https://www.hcp.ma/region-tanger/attachment/2927673/ | 24 niveaux locaux nouveaux ; 8 nationaux ; 8 recouvrements exacts |
| SRC-002 | ONCA campagne 2025/26 | HOLD | https://www.onca.gov.ma/fr/blog/lancement-officiel-de-la-campagne-agricole-20252026-depuis-la-region-tanger-tetouan-al-hoceima | Accès direct non abouti ; programmes nationaux rapportés par source secondaire |
| SRC-003 | AgriMaroc agriculture TTA | GO_CONTEXTUEL | https://www.agrimaroc.ma/agriculture-region-tanger-tetouan-al-hoceima/ | Agrégats régionaux et prévisions ; pas de prolongement provincial validé |
| SRC-004 | HCP IPC national octobre 2026 | GO_RESTRICTIONS | ipc_octobre_2026_fr.pdf | 3 niveaux locaux nouveaux ; 2 nationaux ; 5 recouvrements exacts ; 3 niveaux alimentaires locaux absents |
| SRC-005 | HCP RGPH 2024 TTA | GO_RESTRICTIONS | https://www.hcp.ma/region-tanger/attachment/2680158/ | Population et emploi recensés ; 8 provinces x 3 milieux ; autres variables à auditer |
| SRC-006 | IPAI — Bank Al-Maghrib / producteur à confirmer | HOLD | DERI-IPAI Q3 2026 ANG.pdf | Prix immobiliers candidats ; grain, méthodologie et historique à vérifier |
| SRC-007 | Répartition régionale de l’investissement | HOLD | Note-Repartition-Regionale-investissement_Fr.pdf | Producteur, concept, unité, période et grain à vérifier |
| SRC-008 | Dépôts et crédits par rayon d’action | HOLD | Répartition par rayon action des dépôts et crédits 06-2026.pdf | Vérifier périmètres bancaires, encours, unités et correspondance territoriale |
| SRC-009 | Dossier communication octobre 2026 | HOLD | Dossier+communication+Octobre+2026.xlsx | Producteur et contenu non inspectés |

Les références SRC-006 à SRC-009 sont proposées à partir de la capture du repository et non d’une lecture des fichiers. Consulter aussi `audit-sources-quasi-temps-reel.md` avant de poursuivre. Les intitulés et producteurs exacts restent à vérifier.

## 3. Couverture et gains
| Dataset | DR-003 | DR-004 étendu | Absences étendues |
|---|---:|---:|---:|
| I4166 | 678/678 | 705/708 | 3 |
| I4341 | 290/320 | 290/320 | 30 |
| I4343 | 290/320 | 290/320 | 30 |
| IMT_TXCH_02 | 146/216 | 146/216 | 70 |
| IMT_TXACT_02 | 207/216 | 207/216 | 9 |
| IMT_TXEMP_02 | 207/216 | 207/216 | 9 |
| I2782 | 408/408 | 408/408 | 0 |
| I4276 | 50/50 | 50/50 | 0 |
| **Total** | **2276/2424** | **2303/2454** | **151** |

Complétude historique : 93,89 % ; étendue : 93,85 %. Aucun des 148 trous historiques n’est comblé. Les 27 niveaux IPC locaux ajoutés étendent la fenêtre ; les 3 nouvelles absences sont en octobre. Les observations nationales et RGPH ne sont pas incluses dans ces totaux.

### Contrats de données BDS

| Code BDS | Contrat proposé |
|---|---|
| I4166 | [IPC mensuel](../../../../data/contracts/ipc/contract.json) |
| I4341 | [Production céréalière](../../../../data/contracts/hcp_bds_cereal_production/contract.json) |
| I4343 | [Superficie céréalière](../../../../data/contracts/hcp_bds_cereal_area/contract.json) |
| IMT_TXCH_02 | [Chômage ENE](../../../../data/contracts/hcp_bds_ene_unemployment/contract.json) |
| IMT_TXACT_02 | [Activité ENE](../../../../data/contracts/hcp_bds_ene_activity/contract.json) |
| IMT_TXEMP_02 | [Emploi ENE](../../../../data/contracts/hcp_bds_ene_employment/contract.json) |
| I2782 | [Projections de population](../../../../data/contracts/hcp_bds_population_projection/contract.json) |
| I4276 | [PIB national trimestriel](../../../../data/contracts/hcp_bds_national_gdp/contract.json) |

## 4. IPC — observations nouvelles
Base 2017=100 ; octobre raccordé par recouvrement, confirmation documentaire de la base et dates de publication à compléter. Catégories 973 (général), 974 (division 01). Les villes sont distinctes des provinces.

| Ville | Code ville | Catégorie | Période | Valeur | Source | Page PDF |
|---|---|---|---|---:|---|---|
| Al Hoceima | 970 | 973 | 2026M6 | 125.1 | SRC-001 | 2 |
| Al Hoceima | 970 | 973 | 2026M7 | 124.4 | SRC-001 | 2 |
| Al Hoceima | 970 | 973 | 2026M8 | 126.4 | SRC-001 | 2 |
| Al Hoceima | 970 | 973 | 2026M9 | 126.0 | SRC-001 | 2 |
| Al Hoceima | 970 | 974 | 2026M6 | 136.5 | SRC-001 | 2 |
| Al Hoceima | 970 | 974 | 2026M7 | 134.8 | SRC-001 | 2 |
| Al Hoceima | 970 | 974 | 2026M8 | 137.7 | SRC-001 | 2 |
| Al Hoceima | 970 | 974 | 2026M9 | 136.6 | SRC-001 | 2 |
| Tanger | 963 | 973 | 2026M6 | 120.2 | SRC-001 | 3 |
| Tanger | 963 | 973 | 2026M7 | 118.9 | SRC-001 | 3 |
| Tanger | 963 | 973 | 2026M8 | 120.0 | SRC-001 | 3 |
| Tanger | 963 | 973 | 2026M9 | 120.7 | SRC-001 | 3 |
| Tanger | 963 | 974 | 2026M6 | 128.4 | SRC-001 | 3 |
| Tanger | 963 | 974 | 2026M7 | 125.8 | SRC-001 | 3 |
| Tanger | 963 | 974 | 2026M8 | 127.5 | SRC-001 | 3 |
| Tanger | 963 | 974 | 2026M9 | 129.1 | SRC-001 | 3 |
| Tetouan | 961 | 973 | 2026M6 | 121.6 | SRC-001 | 4 |
| Tetouan | 961 | 973 | 2026M7 | 120.7 | SRC-001 | 4 |
| Tetouan | 961 | 973 | 2026M8 | 122.2 | SRC-001 | 4 |
| Tetouan | 961 | 973 | 2026M9 | 122.7 | SRC-001 | 4 |
| Tetouan | 961 | 974 | 2026M6 | 131.2 | SRC-001 | 4 |
| Tetouan | 961 | 974 | 2026M7 | 129.1 | SRC-001 | 4 |
| Tetouan | 961 | 974 | 2026M8 | 131.3 | SRC-001 | 4 |
| Tetouan | 961 | 974 | 2026M9 | 132.6 | SRC-001 | 4 |
| Tanger | 963 | 973 | 2026M10 | 121.4 | SRC-004 | 4 |
| Tetouan | 961 | 973 | 2026M10 | 123.2 | SRC-004 | 4 |
| Al Hoceima | 970 | 973 | 2026M10 | 125.6 | SRC-004 | 4 |

Contrôles : 8 recouvrements septembre/BDS (septembre 2025) et 5 recouvrements septembre/octobre PDF, tous exacts sur les catégories ciblées. PRI-03/04 sont calculables selon la disponibilité des niveaux ; ne pas confondre taux calculé et publié.

## 5. RGPH — résultats provinciaux
Date de référence 1er septembre 2024. Population légale distincte de municipale ; RGPH distinct de ENE/EMO. Codes HCP à rapprocher du référentiel géographique validé.

| Code HCP | Territoire | Milieu | Population légale | Activité % | Chômage % | Projection I2782 | Écart habitants | Feuille / ligne |
|---|---|---|---:|---:|---:|---:|---:|---|
| 1511 | Préfecture de Tanger-Assilah | ensemble | 1494413 | 51.9 | 15.3 | 1318247 | 176166 | Population / 6 |
| 1573 | Préfecture de M'diq-Fnideq | ensemble | 254064 | 45.3 | 29 | 286664 | -32600 | Population / 27 |
| 1571 | Province de Tétouan | ensemble | 611928 | 46.7 | 23.3 | 594108 | 17820 | Population / 33 |
| 1227 | Province de Fahs-Anjra | ensemble | 100789 | 46.8 | 15.8 | 87502 | 13287 | Population / 60 |
| 1331 | Province de Larache | ensemble | 510211 | 42.5 | 20.7 | 515116 | -4905 | Population / 71 |
| 1051 | Province d'Al Hoceima | ensemble | 371527 | 38.3 | 24.6 | 393704 | -22177 | Population / 96 |
| 1151 | Province de Chefchaouen | ensemble | 412713 | 45 | 16.6 | 494172 | -81459 | Population / 143 |
| 1405 | Province d'Ouezzane | ensemble | 274577 | 34.3 | 29.6 | 294571 | -19994 | Population / 181 |
| 1511 | Préfecture de Tanger-Assilah | urbain | 1402668 | 52.1 | 15.3 | 1254349 | 148319 | Population_Urbaine / 6 |
| 1573 | Préfecture de M'diq-Fnideq | urbain | 240745 | 45.4 | 28.3 | 274362 | -33617 | Population_Urbaine / 27 |
| 1571 | Province de Tétouan | urbain | 440054 | 45.9 | 25.9 | 433164 | 6890 | Population_Urbaine / 33 |
| 1227 | Province de Fahs-Anjra | urbain | 3763 | 47.9 | 28.6 | 0 | 3763 | Population_Urbaine / 60 |
| 1331 | Province de Larache | urbain | 275450 | 43.3 | 21.6 | 282384 | -6934 | Population_Urbaine / 71 |
| 1051 | Province d'Al Hoceima | urbain | 138977 | 40.9 | 21.4 | 145657 | -6680 | Population_Urbaine / 96 |
| 1151 | Province de Chefchaouen | urbain | 62632 | 47.7 | 22.2 | 65237 | -2605 | Population_Urbaine / 143 |
| 1405 | Province d'Ouezzane | urbain | 74526 | 38.8 | 23.2 | 74438 | 88 | Population_Urbaine / 181 |
| 1511 | Préfecture de Tanger-Assilah | rural | 91745 | 48.3 | 15.7 | 63898 | 27847 | Population_Rurale / 6 |
| 1573 | Préfecture de M'diq-Fnideq | rural | 13319 | 43.2 | 44.2 | 12302 | 1017 | Population_Rurale / 27 |
| 1571 | Province de Tétouan | rural | 171874 | 48.9 | 16.5 | 160944 | 10930 | Population_Rurale / 33 |
| 1227 | Province de Fahs-Anjra | rural | 97026 | 46.7 | 15.3 | 87502 | 9524 | Population_Rurale / 60 |
| 1331 | Province de Larache | rural | 234761 | 41.3 | 19.5 | 232732 | 2029 | Population_Rurale / 71 |
| 1051 | Province d'Al Hoceima | rural | 232550 | 36.7 | 26.8 | 248047 | -15497 | Population_Rurale / 96 |
| 1151 | Province de Chefchaouen | rural | 350081 | 44.5 | 15.5 | 428935 | -78854 | Population_Rurale / 143 |
| 1405 | Province d'Ouezzane | rural | 200051 | 32.7 | 32.4 | 220133 | -20082 | Population_Rurale / 181 |

Population légale : 4 030 222 ; cohérence urbain + rural vérifiée pour 8/8 provinces. Fahs-Anjra : 3 763 habitants urbains recensés contre zéro projeté ; chômage RGPH ensemble 15,8 %. Millésime et périmètres des projections à confirmer avant interprétation. Les 70 absences de chômage ENE restent ouvertes. DEM-04 nécessite une superficie homologuée.

Conventions : `…` non applicable, `.` indisponible, `*` annotation de provenance locale, zéro numérique conservé. Les taux sont arrondis ; plusieurs mesures d’emploi excluent les personnes sans-abri.

## 6. Agriculture et nouvelles pistes économiques
AgriMaroc rapporte des superficies céréalières régionales 2024/25 et une situation intermédiaire 2025/26. Ne pas substituer ces agrégats ou prévisions aux valeurs finales provinciales I4341/I4343. Les 60 absences historiques restent ouvertes. Les sources immobilières, bancaires et d’investissement peuvent enrichir le contexte économique, sous réserve de vérifier leur définition, unité, période, statut et géographie. Aucun gain chiffré attribué.

## 7. Provenance et reproductibilité
Empreintes SHA-256 des fichiers utilisés lors des audits :

- `note_ipc_francais_septembre_2026.pdf` : `5ff2a010d5003d7c18ba5d2cd6dc1aca83fab0de23697ad7299572aea83cacbc`
- `ipc_octobre_2026_fr.pdf` : `d7b060ac010965e91220c5a728e685343c36f86fe5fd1f30d6448fb025b6c636`
- `rgph_2024_tta.xlsx` : `51e2c80e0fa7b1a3d498a0cc699b560a8cff4f90a61c10415762b7fc9990969c`

La génération consolide les résultats des audits locaux (IPC_COMPARISON_DR004.csv, IPC_OCTOBER_COMPARISON_DR004.csv, RGPH_PROVINCES_DR004.csv), embarqués dans le générateur. Elle ne réexécute pas les acquisitions. Conserver les originaux et scripts locaux audit_ipc.py, audit_ipc_october.py, audit_rgph.py ainsi que HCP_QUALITY_STUDY.zip pour reproduire les contrôles amont. Vérifier les licences avant partage des bruts.

## 8. Actions restantes
1. Récupérer les trois IPC alimentaires locaux d’octobre et contrôler les sous-catégories.
2. Rechercher production et superficies finales par province/culture ; qualifier les trous historiques.
3. Auditer RGPH 2014, géographies, ménages et définitions comparées ENE/RGPH.
4. Auditer les nouvelles sources de l’équipe sans doublonner son travail ; définir leurs mappings DR-002 ou nouveaux codes candidats.
5. Compléter les comptes régionaux, EMO et les contrats de données ; soumettre à revue collective.

Aucun commit, PR, imputation, changement backend/frontend ni publication Silver/Gold effectué par le générateur.
