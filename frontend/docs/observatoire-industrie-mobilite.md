# Observatoire industrie, ports et mobilité — méthode

Cette note documente les indicateurs affichés dans les couches **Industrie & ports** et **Flux d’employés & pression mobilité**. Les variables calculées sont régénérées par `scripts/build_employee_flows.py` à partir des fichiers d’acquisition présents dans le dépôt.

## Industrie et ports

- **Emploi et établissements** : observations HCP CEE 2023–2024 par province et secteur (industrie, construction, commerce, services). L’univers décrit les établissements couverts par le CEE; il ne mesure ni l’emploi informel ni la production.
- **Part sectorielle** : emplois d’un secteur divisés par les emplois CEE de la province.
- **Quotient de localisation (LQ)** : part industrielle provinciale divisée par la part industrielle régionale. `LQ > 1` indique une spécialisation relative par rapport à la TTA, pas à l’ensemble du Maroc.
- **HHI** : somme des carrés des parts d’emploi des quatre secteurs disponibles. **Entropie** : entropie de Shannon normalisée par `ln(4)`. Ces mesures portent uniquement sur ces quatre secteurs.
- **Tanger Med ANP** : valeurs publiées pour S1 2026 reprises du jeu `economyResults.json`. La part nationale globale inclut le transbordement et ne représente pas une part de valeur ajoutée régionale.
- **PortWatch** : séries quotidiennes AIS agrégées en mois pour l’identifiant de port Tanger Med. Les mois incomplets sont signalés; les escales et tonnages estimés ne sont pas de la production régionale.

Les emplois industriels par site ne sont pas disponibles dans le CEE exploité ici : aucun hotspot de production ou LQ de zone industrielle n’est donc calculé. La comparaison des huit provinces est descriptive; un test de Moran à huit unités serait peu informatif et n’est pas présenté.

## Flux d’employés et mobilité

- **Origines** : RGPH 2024, actifs occupés résidents par commune et mode déclaré. La somme des communes rattachées peut différer de très peu du total régional à cause de l’arrondi (1 personne dans l’extraction actuelle).
- **Population WorldPop 100 m** : poids résidentiels pour calculer un centroïde habité dans chaque commune; le nombre d’actifs demeure celui du RGPH, pas une estimation de WorldPop.
- **Emplois-destinations** : emplois permanents CEE 2023–2024 par province.
- **Matrice gravitaire** : actifs des communes répartis vers les provinces d’emploi selon `distance⁻¹·³⁵ × emplois CEE`, puis équilibrés par ajustement itératif aux marges communales et provinciales. Les distances sont géodésiques en ligne droite entre centroïdes WorldPop et chefs-lieux provinciaux. Les destinations sont des marges d’emplois, pas des déplacements enquêtés. Les cellules entières sont arrondies par la méthode des plus grands restes afin de conserver exactement le total CEE.
- **Trajets sur la carte** : les 65 plus grandes relations commune–province sont tracées; le contrôle permet d’en afficher 10, 20 ou 40. Elles restent des flux simulés. Il n’existe pas de GPS individuel ou de navette dans ces données.
- **Stations-service** : 200 points OSM conservés comme lieux cartographiques. Ils ne contiennent ni ventes, ni fréquentation, ni prix observé à la pompe.
- **CNER** : 41 sections/postes et profils disponibles pour 2024. Le TMJA et le profil hebdomadaire sont des références annuelles sur les postes couverts, pas une mesure de congestion en temps réel sur tout le réseau.
- **Simulation carburant** : véhicules-km du modèle gravitaire et part modale RGPH, avec hypothèses explicites (aller-retour, 7 L/100 km, 1,3 personne par voiture, diesel). Le choc de prix calcule une sensibilité de coût à partir du prix national Sadiqi; ce n’est ni la demande réelle ni l’inflation observée.
- **Moran spatial** : densité des actifs occupés résidents RGPH par km², transformée par `log(1+x)`, polygones communaux et voisinage Queen, poids standardisés par ligne, 999 permutations, graine fixe 20261208. Le test local utilise une p-valeur bilatérale et correction Benjamini–Hochberg à 5 %. Le résultat concerne la résidence des actifs; il n’identifie ni leur lieu de travail, ni une cause, ni un cluster industriel.

VIIRS, Sentinel‑5P NO₂, accidents, Google Trends et prix/IPC sont affichés comme contextes ou signaux séparés; ils ne sont pas convertis en trafic, emploi ou consommation de carburant observés.

## Reproduction

Depuis `terrapulse-front` sous PowerShell :

```powershell
..\..\.venv-geo\Scripts\python.exe scripts\build_employee_flows.py
npm.cmd run lint
npm.cmd run build
```

Les résultats générés sont dans `src/data/employeeFlows.json` et `src/data/industryPortDiagnostics.json`.
