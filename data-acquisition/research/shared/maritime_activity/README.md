# Activité maritime sur la carte

Trois couches pour la carte des territoires, de janvier 2023 à octobre 2026 : les escales dans les ports, les zones de pêche et les passages dans le détroit de Gibraltar. Ce sont des **estimations tirées des signaux AIS**, pas des statistiques officielles.

| Couche | Source | Table |
| --- | --- | --- |
| Escales par port, année et type de navire | Global Fishing Watch v5.0 | `fact_port_visit` |
| Heures de pêche par cellule de 0,05° et pavillon | Global Fishing Watch v5.0 | `fact_fishing_cell` |
| Passages de navires de commerce dans le détroit | FMI PortWatch | `fact_strait_transit` |

## Reproduire

Les données d'entrée sont dans `data/lakehouse/silver/maritime/` (hors Git).

```
python data-acquisition/research/shared/maritime_activity/build_maritime_activity.py
python -m pytest tests/test_maritime_api.py -q
```

## Explorer toutes les données

`maritime_explorer.html` montre en graphiques toutes les tables maritimes collectées (en anglais, à ouvrir dans un navigateur). C'est une page d'exploration, hors du tableau de bord. Pour la refaire :

```
python data-acquisition/research/shared/maritime_activity/explore_maritime.py
```

## Méthode

- **Moyennes par mois** : 2026 s'arrête fin octobre. La comparaison avec une année complète garde un effet de saison.
- **Escales** : chaque escale est comptée au port d'arrivée. Le point est la position médiane des arrêts. Les ports de moins de 100 escales sur la période sont écartés.
- **Type « passagers »** : la source y range aussi la plaisance. Dans les marinas (Puerto Banús, Marina Smir), il s'agit surtout de bateaux de plaisance.
- **Pêche** : chaque épisode est rattaché à la cellule de son point de référence. Les cellules où moins de 3 navires ont pêché sont masquées, pour ne désigner personne (voir `hidden_fishing_hours_pct` dans le manifeste).
- **Aucune donnée individuelle** : ni nom, ni identifiant, ni trajet de navire n'est publié.

## Limites

- La zone collectée va de 34,5 à 36,5° N et de 7 à 3° O. Elle comprend des eaux espagnoles et coupe les zones de pêche au sud et à l'ouest : ce n'est pas la zone maritime de la région.
- Les petits bateaux sans AIS n'apparaissent pas. Une zone vide ne veut donc pas dire qu'on n'y pêche pas, par exemple devant Al Hoceïma.
- Une escale AIS n'est pas une escale au sens des ports. Les navires de service sont aussi comptés.
- La présence des navires en mer n'est pas cartographiée : la table collectée n'a pas de position.
- **Les tonnages de PortWatch ne sont pas utilisés.** Une note du FMI décrit un calage des tonnages de conteneurs sur le trafic officiel. Ils baissent d'environ 3 % à Tanger Med sur les neuf premiers mois de 2026, alors que le port annonce +7 %.
- Les conditions de réutilisation des deux sources restent à confirmer avant toute diffusion publique.
