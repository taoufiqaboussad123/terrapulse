# TerraPulse AI — Structure de la synthèse territoriale

**Version de travail — 8 décembre 2026**  
Question directrice : **« Quels territoires bénéficient des progrès du Maroc, et où les écarts persistent-ils ? »**

Cette page doit devenir le parcours de démonstration de TerraPulse, sans remplacer les vues détaillées existantes. Elle rassemble les comparaisons territoriales, puis renvoie vers la carte, l’économie et l’eau-agriculture pour l’exploration.

## Ce que l’audit du site a permis de vérifier

### Vues ouvertes dans le navigateur

- **Carte / population** : bascule vers la grille WorldPop régionale puis chargement de la grille 100 m de Fahs-Anjra. La fiche affiche **94 500 habitants RGPH 2024** et **99 401 habitants estimés** dans la grille expérimentale.
- **Carte / santé** : filtres par type d’établissement et distinction visible entre registre des sites et trajets modélisés.
- **Carte / éducation** : filtres niveaux primaire, collège, lycée et secteur public/privé. La vue affichait **860 inscriptions géolocalisées sur 1 324**, **471 fiches sans coordonnées**, **1 877 579 résidents au-delà de 20 min**, **15 948 sans trajet résolu** et **69 490 avec un itinéraire de repli**. Ces compteurs ont des dénominateurs à réconcilier avant toute comparaison calculée.
- **Carte / bâti** : **770 027 empreintes** et **16 444 lieux Overture**. La date de l’extrait est indiquée comme inconnue. Le scénario 2030 affichait **2 471 ha à urbaniser**, **1 728 ha d’espaces verts exposés** et **382,2 ha de cultures exposées**.
- **Carte / lumières nocturnes** : la vue portait la mention « dérivé, non officiel » ; pour décembre 2025, **0 province sur 8** passait le seuil qualité affiché de 80 % de pixels valides.

Les filtres de territoire, de couche et de résolution ont été manipulés. Les vues **Économie territoriale**, **Coût de la vie**, **Croisement économique**, **Eau & agriculture**, **Vue d’ensemble** et **Provinces** ont été vérifiées dans le code et les données, mais pas parcourues à l’écran pendant cet audit. Les routes FastAPI sont définies dans le backend. Les appels directs à `127.0.0.1:8000` depuis l’environnement d’audit n’ont pas répondu ; cela ne prouve pas que le serveur soit arrêté dans le navigateur de l’utilisateur.

## Règles d’affichage communes

Chaque visuel porte une étiquette de statut : **Recensé**, **Observé**, **Dérivé**, **Estimé**, **Modélisé** ou **Scénario**. À côté du chiffre, afficher période, unité, maille, source et qualité/couverture. Une estimation raster ne doit pas être présentée comme un recensement ; un trajet théorique ne doit pas être appelé temps de déplacement observé.

Ne pas utiliser le « IAR-TTA » de `src/data/ttaData.ts` comme mesure observée : la série et plusieurs émissions NO₂ y sont construites par formules locales. Les poids sectoriels inscrits dans les profils provinciaux sont des hypothèses fixes. Pour la synthèse, connecter les séries observées/dérivées de l’API ou retirer ces valeurs de la comparaison.

## Structure de la page

La page reprend la route existante **Vue d’ensemble** (`OverviewView`) et conserve le menu et les pages détaillées. Elle défile en six étapes ; le choix d’une province synchronise les cartes et les fiches. Au premier écran, l’utilisateur voit une comparaison complète, pas une introduction vide.

### 1. Ouverture — croissance démographique et accès

**Titre à l’écran :** « Le progrès territorial est-il partagé ? »  
**Question :** « Où la population a-t-elle le plus augmenté, et quels territoires restent éloignés des services ? »

- **Visuel principal :** huit provinces sur un graphique à points : variation de population RGPH 2014–2024 en abscisse, part estimée de population au-delà du seuil d’accès sélectionné en ordonnée. Taille du point = population recensée 2024. Une petite carte synchronisée permet de retrouver les territoires.
- **Exemple visible dans les données du front :** Fahs-Anjra passe de **76 447 (2014)** à **94 500 (2024)**, soit **+23,6 %** calculés à partir de ces deux valeurs. Le front affiche par ailleurs **99 401** pour l’estimation WorldPop de la même province : l’écart avec le recensement doit être expliqué avant le pitch.
- **Interaction :** choisir santé ou école et le seuil ; survoler pour voir source et couverture ; cliquer pour ouvrir la fiche provinciale et la carte détaillée.
- **Lecture affichée :** « Cette comparaison met en regard une évolution recensée et un accès modélisé ; elle ne prouve pas que la croissance cause les écarts. »
- **À réutiliser / à faire :** `OverviewView`, `TerritorialMapView`, `PROVINCE_SERVICES_DATA` et les endpoints d’accès. Remplacer les valeurs démographiques statiques du front par le jeu RGPH servi par le backend et afficher les données non résolues.

### 2. Population et urbanisation — où la région se densifie-t-elle ?

**Question :** « La croissance se concentre-t-elle dans les villes, les corridors ou les petites centralités ? »

- **Visuel principal :** carte réelle à deux couches : population estimée par cellule (1 km dans la vue régionale, 100 m dans une province), puis bâti historique GHSL. En dessous, une ligne du temps compare les surfaces urbanisées observées et les scénarios 2030/2040.
- **Exemples affichables :** la fiche Fahs-Anjra oppose **94 500 recensés** à **99 401 estimés** ; sur la carte du bâti, Overture compte **770 027 empreintes** et **16 444 lieux**, mais l’extrait n’a pas de date d’observation connue. Le scénario 2030 affiche **2 471 ha à urbaniser** et **382,2 ha de cultures exposées**.
- **Interaction :** sélectionner province, année et scénario ; cliquer une cellule ou un lieu ouvre sa fiche ; bouton « Carte des territoires » pour l’inspection complète.
- **Lecture affichée :** « Les projections sont des scénarios de croissance spatiale, pas des prévisions certaines de population ou de construction. »
- **À réutiliser / à faire :** `BuildingsMapWorkspace`, `TerritorialMapView`, API `/api/population/experimental` et `/api/growth`. Le modèle d’expansion a une validation temporelle 2010–2020 ; afficher ce résultat et la définition de l’indicateur à côté du scénario.

### 3. Santé et éducation — qui est à portée d’un service ?

**Question :** « Quelles communes cumulent population éloignée et faible couverture des établissements cartographiés ? »

- **Visuel principal :** classement des communes selon le nombre estimé de résidents hors seuil, avec carte synchronisée des écoles et établissements de santé. Présenter santé et école en onglets séparés : les modes et seuils ne sont pas identiques.
- **Exemple affiché :** pour l’école à pied, le site indique **1 877 579 résidents au-delà de 20 min**, dont **15 948 sans trajet résolu**. Il signale **471 fiches scolaires sans coordonnées GPS**. Ne pas confondre absence de trajet calculé, absence d’établissement et absence d’accès réel.
- **Interaction :** filtres public/privé, niveau scolaire, type d’établissement de santé, seuil et province ; clic sur un point ouvre sa fiche et sa provenance ; lien vers les cartes santé/éducation détaillées.
- **Sources et méthode :** registres de sites (candidat Ministère Santé / registre scolaire), population WorldPop calibrée au RGPH et réseau OpenStreetMap. Les temps affichés sont des **itinéraires modélisés** ; la marche utilise 4,5 km/h. L’interface présente deux millésimes WorldPop différents selon le bloc : faire confirmer le millésime avant de publier les totaux.
- **Lecture affichée :** « Le classement mesure une accessibilité théorique au réseau et aux sites localisés ; les fiches manquantes sont visibles séparément. »
- **À réutiliser / à faire :** `HealthMapWorkspace`, `EducationMapWorkspace`, APIs `/api/health/*` et `/api/education/*`. Réconcilier **860/1 324** inscriptions géolocalisées et **471** non localisées avant d’en déduire un taux de couverture.

### 4. Eau et risques — où les aléas rencontrent-ils les populations et les cultures ?

**Question :** « Quels territoires cumulent déficit hydrique, dépendance agricole et exposition aux crues ? »

- **Visuel principal :** petite matrice des provinces/bassins : anomalie de pluie CHIRPS, végétation/agriculture, stock de barrage quand disponible, puis couche de crue comme dépistage expérimental. Focus Larache / plaine du Loukkos uniquement si le périmètre et la couverture sont affichés.
- **Données vérifiées dans les fichiers/API :** séries hydrologiques et agricoles jusqu’à novembre 2026 ; stock de barrage jusqu’au **23 novembre 2026** ; débit GloFAS historique jusqu’au **31 mai 2025**. Les vues P3 « exposition », « masques » et « transitions janvier–février » sont classées **expérimentales ou historiques**.
- **Interaction :** sélectionner indicateur, bassin/province et période ; ouvrir la vue « Eau & agriculture » pour la série et les sources. Pas de chiffre d’inondation pour Larache dans la synthèse tant que la surface valide, le masque et la date ne sont pas vérifiés.
- **Lecture affichée :** « La pluie ou un masque de crue indique une exposition potentielle ; il ne mesure pas à lui seul les dommages, les pertes agricoles ou le risque futur. »
- **À réutiliser / à faire :** `WaMvpExplorerView`, `WaMvpWorkspaces`, `ChirpsSidePanel` et APIs `/api/water-agriculture/*`, `/api/chirps/*`. La vue eau-agriculture n’a pas été validée à l’écran lors de cet audit.

### 5. Économie — activité, emploi/prix, investissements

#### 5.1 Activité et infrastructures

- **Question :** « Où se concentrent les signaux d’activité et les infrastructures qui les portent ? »
- **Visuel :** carte des pôles industriels et ports, avec série temporelle séparant lumière nocturne dérivée, escales AIS estimées et observations portuaires disponibles.
- **Exemple/couverture :** la couche lumineuse observée dans le navigateur était non officielle et **0/8 provinces** satisfaisaient le seuil qualité pour décembre 2025. Ne pas en tirer une variation économique régionale ce mois-là.
- **Interaction / lien :** choisir mois, seuil qualité et couche ; cliquer sur un port ou pôle pour ouvrir « Économie territoriale » ou la carte détaillée.
- **Réutilisation :** `EconomyBriefing`, `IndustryPortObservatory`, `TerritorialMapView`, API `/api/nightlights/*` et `/api/maritime/*`.

#### 5.2 Emploi et prix

- **Question :** « Les territoires créent-ils des emplois accessibles, et comment évoluent les prix suivis ? »
- **Visuel :** comparaison emploi industriel CEE par province, puis série HCP des prix avec l’IPC et un scénario carburant séparé. HCP BDS fournit des indicateurs d’emploi, chômage et activité annuels, l’IPC mensuel et des comptes nationaux trimestriels ; conserver la maille originale de chaque série.
- **Interaction / lien :** choisir indicateur et période ; comparer province seulement quand la source porte effectivement cette maille ; ouvrir Économie ou Coût de la vie.
- **Réutilisation :** `EconomyBriefing`, `CostOfLivingView`, `CrossSectorEconomyView` et `/api/economy/frontend-data`. Le coût local dérivé et les chocs simulés doivent rester étiquetés comme calculs/scénarios, pas comme IPC provincial observé.

#### 5.3 Investissements et marchés publics

- **Question :** « Où les projets et créations d’entreprises se concentrent-ils ? »
- **Visuel :** carte des projets d’investissement publics et des créations d’entreprises, accompagnée d’un total par province et période.
- **Couverture :** les données MEF, OMPIC, ANP/Tanger Med, tourisme et financement figurent dans le catalogue économique comme **jeux candidats de recherche**. Ne montrer une valeur que si le filtre territoire/période et la définition sont renseignés dans la réponse API.
- **Interaction / lien :** filtre année, province et statut du projet ; ouvrir « Croisement économique » pour relier projet, emploi, population et accessibilité.
- **À réutiliser / à faire :** `CrossSectorEconomyView`, API `/api/economy/datasets`. Ne pas assimiler annonces, projets financés et investissements réalisés.

### 6. Synthèse — fiche des huit territoires

**Question :** « Quel constat est solide pour chaque territoire, et quelle donnée manque encore ? »

Afficher huit fiches comparables avec quatre lignes : **population/urbanisation**, **accès santé-école**, **eau/risques**, **activité/emploi**. Pour chacune : valeur, statut de preuve, période, source, couverture et lien détail. Ajouter une pastille « évolution persistante » uniquement si le même indicateur, la même maille et une méthode comparable existent sur plusieurs dates.

**Interaction :** cliquer une fiche met à jour la carte régionale et ouvre la province détaillée. La synthèse ne transforme pas les indicateurs en score global tant que les pondérations ne sont pas justifiées.

**À réutiliser / à faire :** `ProvinceView`, `TerritorialChallengesSection`, `AccessWatchlist` et les cartes existantes. Les diagnostics automatiques doivent reprendre les résultats et leur statut, sans formuler de causalité ni de recommandation que les données ne démontrent pas.

## Parcours de démonstration — 10 minutes

| Temps | Démonstration | Message au jury |
|---|---|---|
| 0:00–1:00 | Comparaison démographie / accès, huit provinces | On met en regard recensement et accessibilité modélisée, sans les confondre. |
| 1:00–2:30 | Population 100 m, bâti historique et scénario 2030 | La croissance est localisée ; le scénario indique des zones à surveiller, pas un futur certain. |
| 2:30–4:00 | Filtres santé et école, fiche commune | Les temps de trajet révèlent des écarts potentiels et rendent visibles les données non localisées. |
| 4:00–5:15 | Pluie, barrage, Larache et dépistage de crue | On distingue aléa, exposition et impact mesuré ; la carte de crue reste expérimentale. |
| 5:15–8:30 | Ports/industrie, emploi/prix, investissements | Les signaux haute fréquence éclairent l’activité, tandis que les statistiques HCP gardent leur période et maille propres. |
| 8:30–10:00 | Fiche d’un territoire et statut des preuves | Le décideur sait ce qui est recensé, estimé, modélisé et ce qui reste à vérifier. |

## À trancher avant la construction

1. Valider le choix du premier comparateur : variation démographique RGPH contre accès santé ou école.
2. Réconcilier les totaux de registres scolaires, les fiches non géolocalisées et le millésime WorldPop utilisé.
3. Brancher les cartes de synthèse aux réponses backend ; retirer de la page les valeurs économiques générées par formules.
4. N’afficher que les indicateurs dont la période, l’unité, la maille et la qualité sont présentes dans les métadonnées.

