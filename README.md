# MEVA AI — Assistant analyste virtuel M&E (WFP Madagascar)

Assistant IA local (Ollama + `meva-qwen` / `meva-embed`) pour la
rédaction de rapports, l'analyse statistique avancée (SPSS, Stata,
Excel, CSV, JSON, archives zip) et la génération d'infographies,
avec une base de connaissances entraînable ("Formation MEVA") et une
gestion d'utilisateurs par rôle.

## Architecture

```
┌─────────────┐      ┌──────────────┐      ┌────────────────────┐
│   client     │◄────►│   backend    │◄────►│  data-ingest (py)  │
│ React/Vite   │      │ Fastify/Node │      │  FastAPI + pandas  │
└─────────────┘      └──────┬───────┘      │  + pyreadstat      │
                             │              └────────────────────┘
                      ┌──────┴───────┐
                      │  PostgreSQL   │
                      │  + pgvector   │
                      └──────┬───────┘
                             │
                      ┌──────┴───────┐
                      │ Ollama (hôte) │  meva-qwen · meva-embed
                      └──────────────┘
```

- **client/** — interface React (canvas de rédaction, Formation MEVA,
  analyse avancée, gestion des utilisateurs)
- **server/** — API Fastify (chat + RAG combiné, upload de datasets,
  auth par rôle)
- **services/data-ingest/** — microservice Python pour le parsing de
  fichiers de données (zip, SPSS, Stata, Excel, CSV, JSON)
- **Ollama** tourne directement sur l'hôte WSL, pas dans Docker

## Installation sur WSL Ubuntu

Prérequis : Docker (Desktop avec intégration WSL, ou Engine natif),
Ollama déjà lancé avec `meva-qwen` et `meva-embed` pullés.

```bash
git clone https://github.com/vagnondily/Meva-Dev.git
cd Meva-Dev
chmod +x install.sh
./install.sh
```

Le script vérifie qu'Ollama est joignable, crée `.env` à partir de
`.env.example`, puis build et démarre tous les services.

## Accès

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 (ou http://localhost via nginx) |
| Backend API | http://localhost:4000 |
| Microservice d'ingestion | http://localhost:8000 |
| PostgreSQL | localhost:5432 |

## Premier démarrage

Créer le compte superuser initial :

```bash
curl -X POST http://localhost:4000/api/auth/bootstrap-superuser \
  -H "Content-Type: application/json" \
  -d '{"name":"Vagno","email":"vagno@wfp.org","password":"change_me"}'
```

Cette route se désactive d'elle-même une fois qu'un superuser existe.

## Ce qui est réellement fonctionnel (pas simulé)

- **Chat + RAG** : streaming réel de `meva-qwen`, retrieval combiné
  (données de projet + base de connaissances), embeddings mis en cache
  Redis (`server/lib/cache.js`)
- **Canvas de rédaction** : historique de conversation et brouillon de
  rapport chargés/sauvegardés en base réelle (auto-save débouncé)
- **Formation MEVA** : upload réel → extraction de texte (PDF/DOCX via le
  microservice, texte/CSV/SPS en direct) → chunking → embedding → résumé
  généré par `meva-qwen` → stocké dans `knowledge_chunks`
- **Analyse avancée** : upload réel (zip/SPSS/Stata/Excel/CSV/JSON) →
  microservice Python → profil de variables persisté en base
- **Utilisateurs** : CRUD réel réservé au superuser, mots de passe
  hashés (bcrypt), audit trail (`admin_audit_log`)
- **Cache Redis** : embeddings (7j), résultats de retrieval (5min),
  liste utilisateurs (1min), liste datasets (2min) — tous invalidés
  correctement à l'écriture

## Ce qui reste un squelette (volontairement, à itérer)

- `/api/dataset-tables/:tableId/analyze` : renvoie un résultat encore
  statique — le vrai calcul (DuckDB sur les fichiers Parquet, ou appel
  au microservice Python) reste à implémenter
- Export du rapport en DOCX WFP (actuellement export Markdown brut)
- Flux d'invitation par email (le mot de passe temporaire est affiché
  une fois à l'écran plutôt qu'envoyé par SMTP)
- Sélecteur de projet dans l'UI (un projet par défaut est auto-créé au
  premier login — pas encore d'écran pour en créer/changer d'autres)



```bash
cd client && npm install && npm run dev
```

Le proxy Vite redirige automatiquement `/api` vers le backend
(`VITE_API_URL`, par défaut `http://localhost:4000`).

## État du projet

Voir `INTEGRATION_README.md` pour le détail de ce qui est fonctionnel,
ce qui reste en squelette (calcul réel des analyses statistiques,
génération d'infographies HTML/PNG), et les prochaines étapes.
