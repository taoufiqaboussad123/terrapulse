# Observatoire TTA — frontend

Application React et Vite pour explorer les indicateurs territoriaux de Tanger-Tétouan-Al Hoceïma.

## Prérequis

- Node.js et npm compatibles avec les versions indiquées par Vite 8.
- Le service API TerraPulse pour les vues qui chargent des données à la demande. Le frontend seul ne fournit pas ce service.

## Installation et développement

Depuis ce dossier :

```powershell
npm ci
npm run dev
```

Vite affiche l’adresse locale à ouvrir. Par défaut, les requêtes `/api` sont relayées vers `http://127.0.0.1:8000`. Pour utiliser une autre API en développement, définir `TERRAPULSE_API_URL` avant de lancer Vite.

Certaines pages s’appuient sur des instantanés JSON versionnés dans `src/data`. Les vues interactives qui interrogent `/api` ont besoin du backend; sans lui, les appels concernés ne renvoient pas de données.

## Build et aperçu

```powershell
npm run build
npm run preview
```

Le build de production est écrit dans `dist/`. Il s’agit d’un frontend statique : l’hébergement et le routage des requêtes API doivent être configurés séparément. `npm run preview` sert uniquement à examiner localement le build.

## Configuration

- `TERRAPULSE_API_URL` : cible du proxy `/api` en développement, par défaut `http://127.0.0.1:8000`.
- `VITE_SHOW_ECONOMIC_RESEARCH=true` : active la présentation de recherche économique.
- `.env.example` documente les variables de l’environnement AI Studio. Ne pas y placer de secret réel; les fichiers `.env*` sont ignorés par Git, sauf `.env.example`.

Les dépendances exactes sont verrouillées dans `package-lock.json`; utiliser `npm ci` pour installer le jeu prévu par le dépôt.

## Dépôt et données

Ce dossier est un dépôt Git autonome à l’intérieur du dépôt de recherche. Les jeux de données et scripts d’acquisition du projet parent ne sont pas inclus dans ce dépôt frontend. Les fichiers compilés (`dist/`), dépendances installées (`node_modules/`), journaux et fichiers d’environnement locaux sont exclus par `.gitignore`.

Les indicateurs présentés sont des signaux et des estimations de recherche. Consulter les notes méthodologiques de `docs/` et les libellés de l’interface avant toute interprétation ou réutilisation des chiffres.

