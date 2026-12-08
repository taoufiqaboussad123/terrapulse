# TerraPulse AI — Plan détaillé d’amélioration de l’économie et des croisements

Date : 8 décembre 2026. Document de travail et de reprise. Dernière mise à jour : 8 décembre 2026.

### Démonstrateur de parcours de décision multisectoriel

- Nouvelle entrée de navigation `Démo décision`, composant `DecisionPathwayDemoView.tsx`.
- La démo charge les données économiques du backend et présente une décision hypothétique d’expansion industrielle selon les échelles réellement disponibles : région TTA, huit provinces et 146 communes couvertes par l’expérience gravitaire.
- Les emplois ajoutés sont un paramètre de scénario. Les actifs potentiellement concernés sont alloués avec la matrice gravitaire existante ; distances communales, modes déclarés, véhicules-kilomètres, litres et coût carburant sont dérivés selon les hypothèses affichées.
- Bâti/population, accès aux écoles et aux soins, réserves d’eau potable et agriculture sont présentés comme contexte territorial actuel. Aucun effet causal ou prévision de ces domaines n’est inventé.
- Cette page sert à expliquer le chemin industrie → résidents → mobilité → pressions et capacités territoriales, et les données à vérifier avant d’agir.
- Intégration vérifiée par `npm.cmd run lint` et `npm.cmd run build` ; la carte utilise les huit géométries de province du référentiel territorial de la plateforme.

### Amélioration récente — matrice de fiabilité

- La section « Fiabilité : nos estimations face aux chiffres du HCP » de `CostOfLivingView.tsx` reprend maintenant le thème sombre de l’observatoire, avec contraste renforcé pour les liens, les types et les niveaux de fiabilité.
- Ajout d’une recherche filtrant les neuf indicateurs par nom, source ou formule, en conservant les liens vers les producteurs de données.
- Les méthodes de calcul et un court guide d’interprétation restent visibles afin que le jury puisse distinguer calcul, estimation et prévision.
- Changement d’affichage uniquement : les données sous-jacentes et les niveaux de fiabilité déclarés n’ont pas été recalculés.

### Intégration du coût de la vie au pôle Économie

- Ajout d’un bloc visible sur la page Économie avec les données `costOfLivingData` servies par le backend : réserve potable théorique à Larache–Ouezzane, estimation céréalière régionale, ratio bâti/population (ODD 11.3.1) et crédits/dépôts.
- Réutilisation des fonctions de calcul déjà présentes dans le module coût de la vie ; les périmètres, dates et statuts estimé/calculé sont affichés.
- Les indicateurs déjà intégrés (carburant, change et marchés publics) restent dans la section territoriale complémentaire et le coût carburant nourrit aussi les simulations de mobilité.
- Les offres ANAPEC ne sont pas disponibles en série raccordée ; elles sont affichées comme non branchées, sans valeur fictive.

### Thème sombre du coût de la vie

- La page complète utilise maintenant le fond institutionnel sombre, avec cartes, filtres, bordures, tableaux et niveaux de texte adaptés.
- Les axes et libellés SVG ont été éclaircis et les grilles atténuées afin de conserver le contraste des graphiques.
- Étiquettes de la carte communale d’étalement urbain corrigées : texte sombre en gras, halo clair, taille légèrement augmentée et nom complet au survol.

## Avancement vérifié depuis la création du plan

- Le laboratoire de prévision est intégré aux pages Économie et Croisement. Sur les historiques disponibles, huit des quinze couples série/horizon testés sélectionnent la simple dernière observation ; pour les autres, la tendance sélectionnée ne bat pas le repère sur les douze dernières dates. Le gain négatif et la couverture sont affichés. Aucun avantage prédictif n’est revendiqué.
- Le scénario spatial reconstruit les poids de toutes les communes vers les huit provinces de travail. La somme des poids d’une destination testée vaut 1 à l’arrondi numérique près. Pour 10 000 emplois dans la première destination, l’exemple local calcule environ 3 145 L/jour avec une occupation de 1,3 ; à zéro emploi, il donne zéro litre. Ce sont des simulations, pas du trafic observé.
- L’interface propose désormais une comparaison des huit implantations et un curseur d’occupation des voitures. Les trajets et stations existants restent accessibles.
- `npm.cmd run lint` et `npm.cmd run build` ont réussi après l’ajout du tableau comparatif. La vérification visuelle et le contrôle du contrat CHIRPS restent ouverts.
- Le plan d’acquisition P0 n’a pas encore été exécuté ; les prévisions utilisent les séries déjà présentes dans le backend.

## 1. Objectif et résultat attendu

Transformer les pages **Économie** et **Croisement économique** en un observatoire territorial exploitable par un décideur du HCP : comprendre la situation, anticiper des évolutions mesurables, localiser les populations exposées et comparer des interventions publiques.

La valeur ajoutée recherchée pour le datathon repose sur quatre démonstrations concrètes :

1. Prévoir un indicateur observable, présenter son incertitude et montrer son résultat sur des dates non utilisées pour sélectionner le modèle.
2. Relier un choc ou une implantation industrielle aux communes de résidence des actifs grâce à la matrice domicile–travail.
3. Comparer des choix d’implantation et de mobilité à hypothèses identiques, avec des coûts et des unités compréhensibles.
4. Mettre ces expositions en regard de l’accessibilité aux services et du contexte hydrique, sans transformer une proximité statistique en causalité.

Un résultat négatif de validation doit rester visible. Le projet ne doit ni inventer des observations ni garantir des prévisions exactes ou une victoire au concours.

## 2. Périmètre à préserver

- Conserver les données, résultats, modèles et fonctionnalités existants.
- Conserver les cartes, trajets domicile–travail, stations de carburant, pôles industriels et ports.
- Maintenir le thème sombre et améliorer la lisibilité, les explications et la hiérarchie des résultats.
- Garder le frontend et le backend dans leurs dépôts respectifs.
- Les données d’exécution viennent du backend ; ne pas réintroduire de dépendance à des fichiers JSON statiques embarqués pour les nouvelles vues.
- Les calculs interactifs légers peuvent utiliser les données reçues de l’API. Les entraînements lourds et les résultats de référence doivent être reproductibles et, à terme, servis par le backend.

## 3. Dépôts et points d’entrée

| Élément | Chemin / point d’entrée |
|---|---|
| Données et recherche | `C:\Users\TAOUFIQ\Desktop\TERRAPULSE-RESEARCH-LAB\data` |
| Frontend | `C:\Users\TAOUFIQ\Desktop\TERRAPULSE-RESEARCH-LAB\data\terrapulse-front` |
| Backend | `C:\Users\TAOUFIQ\Desktop\terrapulse-ai\backend` |
| Dépôt backend / lakehouse | `C:\Users\TAOUFIQ\Desktop\terrapulse-ai` |
| Page économie | `src/components/EconomyBriefing.tsx` |
| Page croisement | `src/components/CrossSectorEconomyView.tsx` |
| Chargement économie | `src/data/EconomyPageDataContext.tsx` |
| API économie | `/api/economy/frontend-data` |

Les chemins source figurant dans ce document sont relatifs au frontend sauf indication contraire. Les fichiers JSON présents dans `src/data` servent notamment de références de structure : leur modification seule ne met pas à jour les données du backend.

## 4. État constaté à la date du plan

### Fonctionnalités et données déjà présentes

- IPC général mensuel de Tanger, Tétouan et Al Hoceïma, avec historique et prévisions existantes.
- Indice mensuel de coût carburant des navettes dérivé de l’IPC carburant.
- PortWatch mensuel : escales, tonnage estimé, couverture et indicateur de mois partiel.
- Facteur latent dynamique d’activité, HMM portuaire, HMM luminosité et HMM multivarié.
- Emplois et établissements CEE par province ; RGPH des actifs résidents et modes de déplacement ; communes et coordonnées ; pondérations WorldPop.
- Matrice gravitaire, stations, sites industriels, diagnostics de spécialisation et concentration.
- CHIRPS, barrage du bassin Loukkos, scénarios de demande d’eau potable.
- Indicateurs d’accès à la santé et aux écoles issus du réseau et de WorldPop.
- Séries ou tableaux complémentaires FAO, industrie nationale, chômage national, comparateurs internationaux et publications portuaires.

### Constats importants pour les améliorations

- Les dates de dernière observation diffèrent fortement entre séries : afficher l’origine de chaque prévision, et non une date globale trompeuse.
- Le facteur latent ne bat pas le repère dernière observation dans le backtest d’émissions actuellement affiché. Il ne faut pas le présenter comme une alerte de crise validée.
- Le HMM multivarié est limité par le dernier mois commun disponible ; un régime historique ne décrit pas automatiquement la situation actuelle.
- Le scénario d’implantation utilisait une distance moyenne et une part voiture régionales : il répondait insuffisamment au changement de province.
- Les arcs `gravityFlows` sont limités à 65 pour l’affichage. Ils ne constituent pas la matrice complète utilisable pour totaliser les effets.
- Une période mensuelle de pluie doit être rattachée à son début lorsque la date de fin désigne le mois suivant.
- Eau potable, stock du bassin et consommation industrielle correspondent à des périmètres différents.

### Travaux engagés pendant cette session

| Travail | État exact |
|---|---|
| `src/utils/forecastValidation.ts` | Créé : préparation mensuelle, trois modèles, sélection chronologique, test et intervalles empiriques |
| `src/components/ForecastDecisionLab.tsx` | Créé : sélecteurs série/horizon, indicateurs, graphique de test, protocole et export CSV |
| Intégration du laboratoire | Ajoutée à Économie et à Croisement → Prévisions et veille |
| Alignement des pluies | Code modifié : `period_start`, fréquence mensuelle, exclusion des valeurs nulles et mois dupliqués ; vérifier le contrat réel de fréquence de l’API |
| `src/utils/spatialScenario.ts` | Créé et raccordé au scénario ; calcul par commune, occupation modifiable et comparaison des destinations |
| Vérification TypeScript | `npm.cmd run lint` réussi après ces ajouts |
| Tests numériques et build | Contrôles chiffrés exécutés sur les 15 couples série/horizon ; TypeScript et build réussis |
| Vérification visuelle | Reste à effectuer |
| Nouvelles acquisitions pendant cette session | Aucune à ce stade |

Ce tableau décrit des changements locaux ; il ne signifie pas que la version servie dans le navigateur a été redémarrée, construite ou déployée.

## 5. Phase A — Audit de qualité et traçabilité

### Actions

1. Inventorier les séries effectivement reçues de chaque API, et les comparer aux artefacts locaux.
2. Pour chaque série : identifier géographie, unité, fréquence, période, date de publication si disponible, source, statut et valeurs manquantes.
3. Contrôler doublons mensuels, ruptures de série, changements de base, valeurs négatives impossibles et mois partiels.
4. Vérifier le sens inclusif/exclusif de `period_start` / `period_end` et les codes de fréquence de CHIRPS.
5. Distinguer date d’observation, date de téléchargement et date d’exécution du modèle.
6. Contrôler les jointures territoriales, notamment les variantes orthographiques et codes de communes.

### Livrable

Un registre de provenance exploitable par les composants : source, période, unité, statut, traitement, modèle et version. Les données absentes doivent apparaître comme indisponibles, jamais comme zéro.

### Acceptation

Chaque résultat visible possède une définition, un périmètre et une date. Les agrégations ne mélangent pas implicitement données nationales, régionales, provinciales et communales.

## 6. Phase B — Prévisions vérifiables

### Cibles immédiates

| Cible | Données | Utilité |
|---|---|---|
| IPC général par ville | Historique HCP | Anticiper l’évolution locale de l’indice des prix |
| Coût carburant des navettes | Indice mobilité issu de l’IPC carburant | Suivre l’évolution du coût à structure de déplacements constante |
| Escales portuaires mensuelles | PortWatch, mois complets | Anticiper un signal d’activité maritime |

### Protocole déjà codé, à tester

- Horizons séparés : un, deux et trois mois.
- Au moins 60 mois consécutifs ; une rupture réduit la série à son dernier segment continu ; doublons rejetés.
- Trois candidats : dernière observation, même mois de l’année précédente, tendance sur six mois amortie à 0,8.
- Sélection par erreur absolue moyenne sur une première séquence d’origines glissantes.
- Évaluation du modèle sélectionné sur les douze dernières dates cibles, exclues de la sélection.
- À chaque origine, seules les observations antérieures à la cible sont utilisées.
- MAE comparée à la persistance, à horizon identique.
- Bande cible à 80 % calculée à partir des erreurs absolues de sélection ; couverture constatée sur le test affichée.
- Export de la prévision, de l’origine, du modèle et des résultats de validation.

### Points méthodologiques à documenter

Les données historiques sont dans leur version actuelle : sans archives de publications, ce n’est pas un backtest intégralement en temps réel. Les erreurs à horizons multiples peuvent se chevaucher. La bande empirique n’a pas de garantie de couverture sous rupture de régime.

### Améliorations suivantes, conditionnelles aux résultats

1. Tester des candidats supplémentaires seulement si les séries le permettent : ETS, régression autorégressive régularisée, saisonnalité.
2. Ajouter énergie et prix internationaux avec retards de publication explicités.
3. Utiliser une validation imbriquée si le nombre de modèles ou de réglages augmente.
4. Évaluer séparément les périodes de choc et les périodes ordinaires.
5. Ne retenir comme amélioration prédictive qu’un gain mesuré ; conserver le benchmark lorsqu’il est meilleur.

### Livrables

Tableau de prévisions, graphique observé/prédit, scores, couverture des intervalles, export et script de vérification reproductible. Ensuite, si nécessaire, matérialiser les sorties dans le lakehouse Parquet et les exposer par l’API.

## 7. Phase C — Scénario spatial d’implantation et de mobilité

### Modèle de départ

Reconstituer l’allocation complète commune → province de travail avec les mêmes principes que le modèle existant : emplois CEE en destination, actifs RGPH en origine, centroïdes communaux pondérés par WorldPop, attraction gravitaire et équilibrage des marges.

Le module créé reprend l’exposant de distance 1,35, le plancher de distance de 5 km et 120 itérations d’équilibrage du script existant. Les distances sont géographiques entre centroïdes, pas des itinéraires routiers observés.

### Interface à réaliser

- Choisir la province d’implantation et le nombre hypothétique d’emplois.
- Afficher les communes/provinces de résidence auxquelles le scénario alloue ces emplois.
- Utiliser les parts de voiture propres aux communes au lieu d’une moyenne régionale unique.
- Calculer voyageurs en voiture, véhicules-km aller-retour, litres et coût carburant.
- Ajouter une hypothèse d’occupation des voitures pour comparer une organisation de référence et du covoiturage.
- Comparer toutes les provinces pour un même nombre d’emplois et les mêmes paramètres.
- Afficher le coût total et le surcoût dû au choc diesel séparément.
- Conserver l’accès aux trajets et stations déjà présents.

### Formules

Pour chaque origine, travailleurs simulés = emplois du scénario × poids d’allocation vers la destination. Véhicules-km = travailleurs × part voiture × distance aller-retour / occupation. Litres = véhicules-km × consommation supposée. Coût = litres × prix de référence × multiplicateur du choc.

Le scénario maintient la structure résidentielle et les modes constants ; il ne prédit pas les migrations ou le comportement des nouvelles recrues. Les gains de covoiturage sont des économies conditionnelles de carburant, pas des gains nets de bien-être.

### Vérifications impératives

- Somme des origines égale aux emplois simulés, à la tolérance numérique près.
- Marges de la matrice reproduites avant application du scénario.
- Zéro emploi donne zéro flux et zéro coût, sans division par zéro.
- Une occupation plus élevée réduit les véhicules-km à demande identique.
- Une hausse du diesel augmente le coût sans modifier mécaniquement les emplois.
- Aucun total calculé à partir des seuls arcs visibles de la carte.
- Les paramètres d’eau invalides ou négatifs ne produisent pas de résultats.

## 8. Phase D — Diagnostic territorial et croisements utiles

### Industrie et accès aux services

Mettre côte à côte spécialisation industrielle, concentration des emplois, origine des travailleurs et accès de la population aux services. Construire des comparaisons provinciales et, si les identifiants concordent, communales.

Ne pas appliquer directement un taux d’accessibilité de population à des travailleurs pour annoncer un nombre de salariés mal desservis. Une telle estimation exige une pondération résidentielle adaptée et doit être présentée comme une approximation.

### Eau et activité

- Corriger l’alignement mensuel puis refaire les statistiques descriptives pluie/activité.
- Vérifier la sensibilité aux décalages, à la saisonnalité, aux tendances et aux périodes de choc.
- Réserver une période de validation avant de rechercher un pouvoir prédictif de la pluie.
- Ne pas déduire de consommation ou de pertes d’emplois industriels d’un niveau de barrage sans exposition sectorielle documentée.

### Cartes et priorités

Afficher des indicateurs comparables et des légendes explicites. Favoriser les profils multi-indicateurs et les comparaisons d’options plutôt qu’un score unique à pondérations arbitraires. Les recommandations doivent préciser la donnée qui les soutient et l’action qu’un décideur pourrait évaluer.

## 9. Phase E — Nouvelles données, uniquement si elles débloquent un calcul

| Priorité | Acquisition envisagée | Usage attendu | Condition préalable |
|---|---|---|---|
| P0 | Dernières observations HCP IPC, PortWatch et carburant | Réduire le retard des origines de prévision | Vérifier dates, définitions, couverture et absence de doublons |
| P0 | Mise à jour VIIRS mensuelle avec contrôle qualité | Rendre plus récente la fenêtre multivariée | Respecter QA, unités, emprise et série historique homogène |
| P1 | Prix énergie et alimentaires internationaux historiques | Tester des variables explicatives retardées | Série assez longue et cohérence des dates de publication |
| P1 | Comptages routiers ou transports collectifs agrégés | Calibrer distances, horaires et charge | Couverture TTA, représentativité et licence accessibles |
| P1 | Emploi/chômage HCP par période et territoire | Calibrer des relations emploi–activité | Historique suffisant, définitions constantes |
| P2 | Offres d’emploi agrégées par métier et territoire | Indicateur avancé de demande de travail | Déduplication et stabilité du périmètre ; pas assimilation au chômage |
| P2 | Consommations eau/énergie par secteur ou zone | Modéliser l’exposition industrielle aux ressources | Données territorialisées réelles disponibles |

Avant toute acquisition : vérifier les fichiers déjà présents, la documentation du producteur, la licence, la fréquence, la géographie et le coût. Enregistrer provenance et date de collecte. Ne pas multiplier les sources sans lien avec un modèle ou une décision.

Ne pas collecter les lieux de résidence individuels de salariés depuis des profils sociaux. Utiliser des données agrégées, publiques ou autorisées.

## 10. Phase F — Moteurs avancés : conditions de passage

- **HMM / facteur dynamique** : actualiser les émissions, comparer vraisemblance prédictive et prévisions aux benchmarks, vérifier la stabilité des états et leur interprétation.
- **Transitions emploi–chômage–inactivité** : nécessitent des flux observés ou hypothèses identifiables. Des stocks trimestriels seuls ne déterminent pas une matrice de transition unique.
- **Okun / Phillips** : tester à la fréquence et géographie appropriées, avec énergie et chocs ; ne pas imposer de coefficient territorial sans calibration.
- **Transfert international bayésien** : harmoniser les définitions et documenter les critères de similarité ; tester hors échantillon le transfert avant de l’utiliser sur TTA.
- **Chocs à probabilités de transition variables** : distinguer simulation conditionnelle et effet causal estimé ; exiger assez de variations historiques pour identifier les coefficients.

Ces extensions ne doivent pas retarder les démonstrations immédiates et vérifiables des phases B et C.

## 11. Présentation finale dans la plateforme

### Page Économie

1. Prévisions vérifiables accessibles en haut de page.
2. Situation observée, dates et comparaison historique.
3. Signaux latents et régimes avec leur dernier mois réellement disponible.
4. Industrie, ports, emploi, mobilité et prix.
5. Accès aux méthodes, sources et exports sans encombrer les cartes principales.

### Page Croisement économique

1. Diagnostic multisectoriel synthétique.
2. Atlas des activités, flux et accès aux services.
3. Analyse descriptive et associations temporelles correctement alignées.
4. Prévisions et veille avec les mêmes résultats que la page Économie.
5. Comparateur d’implantations et scénarios de mobilité.
6. Implications décisionnelles reliées aux preuves disponibles.

### Démonstration au jury

Choisir une série → montrer sa prévision et son test → changer l’horizon → sélectionner une implantation → localiser les origines des actifs → appliquer un choc diesel et une solution de mobilité → comparer les coûts → exporter les résultats et ouvrir la méthode.

## 12. Validation et livraison

- Tests numériques : absence de fuite temporelle, ordre des mois, doublons, ruptures, horizon, intervalle, cas constant et scénario nul.
- Vérification sur les données disponibles : rapport par cible et horizon, sans ne montrer que les résultats favorables.
- `npm.cmd run lint` puis `npm.cmd run build`.
- Tests API : chargement, valeurs nulles, panne partielle, contrat des champs.
- Vérification visuelle : écrans large et étroit, thème sombre, libellés français, accents, tableaux et graphiques.
- Vérification des interactions : horizon, série, province, emplois, diesel, occupation, export.
- Contrôle du périmètre : routes et stations conservées ; pas de processus utilisateur arrêté par erreur ; pas de commit ou déploiement prétendu sans réalisation.

## 13. Prochaines actions de reprise, dans l’ordre

1. Tester `forecastValidation.ts` sur séries synthétiques et données locales de référence ; enregistrer les scores réels.
2. Vérifier le contrat de fréquence CHIRPS dans le backend et confirmer l’alignement mensuel.
3. Raccorder `spatialScenario.ts` au stress-test, remplacer les moyennes régionales et corriger le cas zéro emploi.
4. Ajouter le paramètre de covoiturage, les comparaisons d’implantation et les exports de scénario.
5. Ajouter un diagnostic automatique fondé sur les résultats calculés, sans surinterprétation.
6. Exécuter typecheck, build et contrôle visuel ; corriger les problèmes rencontrés.
7. Décider les acquisitions P0 à partir des dates réelles de l’API, puis recalculer les modèles concernés.
8. Mettre à jour ce document avec les résultats validés, les fichiers modifiés et les travaux effectivement terminés.
