# MEVA AI — Récapitulatif d'intégration dans Meva-Dev

Ce document liste tous les livrables produits et où les placer dans
`vagnondily/Meva-Dev` pour reprendre le travail.

## 1. Arborescence cible

```
Meva-Dev/
├── docker-compose.yml                  <- remplace l'existant (ajoute data-ingest)
├── server/                             (backend Fastify)
│   ├── db/
│   │   ├── schema.sql                  <- schéma principal (projets, chat, RAG, rapports)
│   │   └── schema_extension.sql        <- rôles, datasets, audit
│   ├── middleware/
│   │   └── auth.middleware.js          <- requireRole / requireMinRole / requireProjectAccess
│   └── routes/
│       ├── chat.route.js               <- orchestration chat + RAG combiné
│       └── datasets.route.js           <- upload dataset -> microservice -> DB
├── services/
│   └── data-ingest/                    (microservice Python, nouveau)
│       ├── data_ingest_service.py
│       ├── requirements.txt
│       └── Dockerfile                  <- à créer (voir §3)
└── client/src/
    ├── styles/
    │   └── design-tokens.css           <- importer une seule fois dans main.jsx
    └── pages/
        ├── ReportCanvas.jsx            <- canvas de rédaction conversationnelle
        ├── KnowledgeTraining.jsx       <- "Formation MEVA"
        ├── DataAnalysis.jsx            <- upload + profiling + analyses
        └── UserManagement.jsx          <- panneau superuser
```

## 2. Ordre d'exécution recommandé

1. Copier `schema.sql` puis `schema_extension.sql` dans `server/db/` — ils
   s'exécutent automatiquement au premier démarrage de Postgres via
   `docker-entrypoint-initdb.d` (voir `docker-compose.yml`).
2. Créer `services/data-ingest/Dockerfile` (§3 ci-dessous) et y placer
   `data_ingest_service.py` + `requirements.txt`.
3. Copier `auth.middleware.js`, `chat.route.js`, `datasets.route.js` dans
   `server/`, en ajustant les imports selon la structure Fastify existante
   (`fastify.register(...)` dans ton `app.js`/`server.js` actuel).
4. Importer `design-tokens.css` une fois dans `client/src/main.jsx` :
   `import "./styles/design-tokens.css";`
5. Copier les 4 pages `.jsx` dans `client/src/pages/`, les brancher sur ton
   routeur existant (React Router probablement, vu la sidebar de ta capture).
6. Ajouter les variables d'environnement (§4) dans `.env`.
7. `docker compose up --build`.

## 3. Dockerfile du microservice (à créer)

```dockerfile
# services/data-ingest/Dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY data_ingest_service.py .

EXPOSE 8000
CMD ["uvicorn", "data_ingest_service:app", "--host", "0.0.0.0", "--port", "8000"]
```

## 4. Variables d'environnement (`.env`)

```
POSTGRES_PASSWORD=change_this
JWT_SECRET=change_this_too
OLLAMA_BASE_URL=http://172.17.0.1:11434
```

`OLLAMA_BASE_URL` pointe vers ton instance Ollama existante sur l'hôte WSL —
elle n'est pas dockerisée, donc pas de service `ollama` dans le compose.

## 5. Ce qui reste à faire (non fourni ici, dépend de ton code existant)

- **Auth réelle** : `auth.middleware.js` suppose que `request.user` est déjà
  peuplé par un plugin JWT/session en amont. Si Meva-Dev a déjà un système
  d'auth, brancher dessus ; sinon, ajouter `@fastify/jwt` + une route
  `/api/auth/login`.
- **Calcul réel des analyses** : `datasets.route.js` contient un
  `TODO` sur `/analyze` — actuellement un squelette. Pour l'implémenter
  simplement, DuckDB peut lire directement les fichiers Parquet générés par
  le microservice (`SELECT AVG(score) FROM read_parquet('...')`) sans
  recharger toute la donnée en mémoire Node.
- **Génération d'infographies (HTML/PNG)** : évoqué plus tôt dans la
  conversation mais pas encore livré en code — prochaine étape logique une
  fois le reste stabilisé.
- **Reste de l'UI** (Data Explorer, Analytics, Visualisations, AI Insights) :
  pas encore repris dans le nouveau design — à faire écran par écran en
  partageant les captures actuelles.
- **Sécurité upload** : `data_ingest_service.py` protège contre les zip
  slip (path traversal), mais ajouter une limite de taille de fichier côté
  Fastify (`@fastify/multipart` avec `limits.fileSize`) avant mise en prod.

## 6. Résumé des tables clés (schema.sql + schema_extension.sql)

| Table | Rôle |
|---|---|
| `projects` / `conversations` / `messages` | isolation d'une discussion par projet |
| `project_documents` / `project_chunks` | RAG des documents propres à un projet |
| `knowledge_documents` / `knowledge_chunks` | base de connaissances globale ("Formation MEVA") |
| `report_drafts` / `report_versions` | canvas de rédaction, versionné |
| `datasets` / `dataset_tables` / `dataset_variables` | fichiers de données ingérés (zip, SPSS, Stata...) |
| `dataset_analyses` | résultats d'analyses statistiques, réutilisables dans un rapport |
| `users` / `project_members` / `admin_audit_log` | rôles, accès par projet, traçabilité admin |
