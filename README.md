# TerraPulse AI — lancement local sous Windows

La plateforme fonctionne sur votre machine avec un backend FastAPI et un frontend Vite. Aucun compte ni déploiement Hugging Face n’est requis.

Installez Python et Node.js avec npm, puis ouvrez le dossier du projet dans VS Code. Utilisez deux terminaux PowerShell.

## Terminal 1 — Backend

Depuis le dossier racine du projet :

```powershell
cd .\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Laissez ce terminal ouvert. La documentation de l’API est accessible à l’adresse [127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

## Terminal 2 — Frontend

Depuis le dossier racine du projet, dans un nouveau terminal :

```powershell
cd .\frontend
npm.cmd ci
npm.cmd run dev
```

Ouvrez [TerraPulse](http://localhost:3000). Le frontend transmet les requêtes `/api` au backend sur le port 8000.

Les installations sont nécessaires au premier lancement et après un changement de dépendances. Pour arrêter la plateforme, appuyez sur **Ctrl+C** dans chacun des deux terminaux.
