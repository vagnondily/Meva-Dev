<div align="center">

# MEVA IA

### Plateforme de Suivi & Évaluation augmentée par Intelligence Artificielle

*100 % offline · 100 % souveraine · Conçue pour fonctionner sans GPU ni connexion internet*

[![CI](https://img.shields.io/badge/CI-passing-22863a?style=flat-square)](.github/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](docker-compose.yml)
[![License](https://img.shields.io/badge/usage-interne-C8693C?style=flat-square)](#)
[![Node](https://img.shields.io/badge/Node.js-20-339933?style=flat-square&logo=node.js&logoColor=white)](backend/package.json)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](frontend/package.json)
[![Ollama](https://img.shields.io/badge/IA-Ollama%20%2F%20Qwen2.5-1C5C7A?style=flat-square)](#-modèles-ia-disponibles-cpu-uniquement)

</div>

---

## Sommaire

- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Prérequis](#prérequis)
- [Installation sur PC / serveur Windows](#-installation-sur-pc--serveur-windows)
- [Accès à l'application](#accès-à-lapplication)
- [Sécurité](#sécurité--à-faire-avant-mise-en-production)
- [Modèles IA disponibles](#-modèles-ia-disponibles-cpu-uniquement)
- [Performance](#-optimisations-de-performance)
- [Maintenance](#️-maintenance-courante)
- [Workflow GitHub / CI-CD](#-workflow-github--cicd)
- [Dépannage](#-dépannage)
- [Structure du projet](#-structure-du-projet)

---

## Présentation

MEVA IA est une plateforme conçue pour les équipes de Suivi & Évaluation (M&E) opérant dans des contextes à connectivité limitée — programmes humanitaires, missions de terrain, environnements isolés. Toute l'infrastructure (base de données, moteur d'intelligence artificielle, stockage de fichiers) tourne **localement**, sans aucune dépendance à un service cloud externe une fois installée.

L'assistant IA intégré permet d'interroger en langage naturel l'ensemble de vos rapports, fiches de collecte et évaluations grâce à une architecture RAG (Retrieval-Augmented Generation) entièrement locale.

---

## Fonctionnalités

| Domaine | Détail |
|---|---|
| **Gestion de projets** | Organisez vos programmes (GD/PREVMA, PECMAM, Miaro, SMP…) par région et statut |
| **Import documentaire** | PDF, Word, Excel, CSV — extraction et indexation vectorielle automatique |
| **Assistant IA conversationnel** | Questions en français sur vos documents, réponses sourcées, historique de conversation |
| **Suivi d'indicateurs** | Graphiques d'évolution, comparaison à la cible, valeurs de référence |
| **Alertes automatiques** | Détection de seuils dépassés, stagnation, retard significatif sur cible |
| **Export de rapports** | Génération PDF et Excel en un clic, prêts à diffuser |
| **Tableau de bord analytique** | Vue d'activité 30 jours, comparaison multi-projets, répartition géographique |
| **Multi-utilisateurs** | Rôles admin / analyste / observateur |
| **Cache intelligent** | Recherches et embeddings mis en cache pour des réponses quasi instantanées sur questions récurrentes |

---

## Architecture

```
                         ┌──────────────────────────┐
                         │   Nginx (reverse proxy)   │
                         │        port 80            │
                         └─────────┬────────┬─────────┘
                                   │        │
                    ┌──────────────▼┐    ┌──▼───────────────┐
                    │ Frontend React │    │ Backend Fastify  │
                    │   (statique)   │    │  API + RAG + Auth │
                    └────────────────┘    └──┬──────┬─────┬──┘
                                              │      │     │
                              ┌───────────────▼┐  ┌──▼───┐ ┌▼────────┐
                              │  PostgreSQL 16  │  │Redis │ │ Ollama  │
                              │  + pgvector      │  │cache │ │ (LLM)   │
                              │  (RAG, données)  │  │      │ │ CPU-only│
                              └──────────────────┘  └──────┘ └─────────┘
```

**Stack technique :**

| Couche | Technologie | Rôle |
|---|---|---|
| Frontend | React 18 + Vite + Tailwind CSS | Interface utilisateur |
| Backend | Node.js 20 + Fastify | API REST, authentification JWT, RAG |
| Base de données | PostgreSQL 16 + pgvector | Données relationnelles + recherche vectorielle |
| Cache | Redis 7 | Cache d'embeddings, de recherches, file de tâches |
| IA | Ollama (Qwen2.5, Mistral, Llama3.1...) | Inférence LLM 100 % locale, CPU-only |
| Reverse proxy | Nginx | Routage, streaming SSE, servi du frontend |
| Orchestration | Docker Compose | Déploiement reproductible en un script |

---

## Prérequis

| Élément | Minimum | Recommandé |
|---|---|---|
| OS | Windows 10/11 Pro | Windows Server 2019+ |
| RAM | 16 Go | **32 Go** |
| Stockage | 30 Go libres | 60 Go (pour historique de documents) |
| CPU | 4 cœurs | 8 cœurs logiques |
| GPU | Non requis | — |
| Internet | Requis à l'installation uniquement | Pour le téléchargement initial des modèles IA |

---

## 🚀 Installation sur PC / Serveur Windows

### Étape 1 — Installer Docker Desktop

1. Téléchargez [Docker Desktop pour Windows](https://www.docker.com/products/docker-desktop)
2. Pendant l'installation, cochez l'option **WSL2 backend** (recommandé et activé par défaut)
3. Redémarrez l'ordinateur si demandé
4. Lancez Docker Desktop et attendez le statut **Running** (icône verte dans la barre des tâches)

> 💡 Docker Desktop est gratuit pour un usage interne au sein d'une petite organisation. Vérifiez les conditions de licence si votre structure dépasse 250 employés / 10M$ de revenus.

### Étape 2 — Récupérer le projet

**Option A — via Git (recommandé si le dépôt est accessible) :**
```powershell
git clone https://github.com/<votre-organisation>/meva-ai.git
cd meva-ai
```

**Option B — via archive ZIP :**
1. Téléchargez l'archive du projet
2. Décompressez-la sur le serveur, par exemple dans `C:\Applications\meva-ai`
3. Ouvrez PowerShell dans ce dossier

### Étape 3 — Lancer l'installation automatique

Ouvrez **PowerShell en tant qu'administrateur** (clic droit → *Exécuter en tant qu'administrateur*), puis :

```powershell
cd C:\Applications\meva-ai
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\docker\scripts\install-windows.ps1
```

Le script effectue automatiquement :

1. ✅ Vérification de Docker et des ressources système (RAM, CPU)
2. ✅ Création du fichier `.env` à partir du modèle
3. ✅ Construction des images Docker (backend, frontend)
4. ✅ Démarrage de tous les services (PostgreSQL, Redis, Ollama, API, interface)
5. ✅ Téléchargement des modèles IA (Qwen2.5-7B + modèle d'embeddings)

⏱️ **Durée totale : 15 à 30 minutes**, principalement liée au téléchargement des modèles IA (~6 Go). Une fois cette étape terminée, **plus aucune connexion internet n'est nécessaire**.

### Étape 4 — Vérifier l'installation

```powershell
docker compose ps
```

Tous les services doivent afficher `Up` ou `healthy` :

```
NAME             STATUS
meva_postgres    Up (healthy)
meva_redis       Up (healthy)
meva_ollama      Up (healthy)
meva_backend     Up (healthy)
meva_frontend    Up
meva_nginx       Up
```

---

## Accès à l'application

Ouvrez votre navigateur sur :

```
http://localhost
```

Depuis un autre poste du réseau local :

```
http://<adresse-IP-du-serveur>
```

*(trouvez l'adresse IP du serveur avec `ipconfig` dans PowerShell)*

**Identifiants par défaut :**

| Champ | Valeur |
|---|---|
| Email | `admin@meva.local` |
| Mot de passe | `Admin2026!` |

> ⚠️ Ce mot de passe est généré automatiquement au premier démarrage du backend (hash bcrypt sécurisé, jamais codé en dur dans le dépôt). **Changez-le immédiatement** depuis votre profil après la première connexion.

---

## Sécurité — à faire avant mise en production

1. **Modifiez tous les secrets** dans le fichier `.env` :
   - `POSTGRES_PASSWORD`
   - `REDIS_PASSWORD`
   - `JWT_SECRET` *(générez une chaîne aléatoire de 32+ caractères)*
2. Relancez les services après modification :
   ```powershell
   docker compose down
   docker compose up -d
   ```
3. Si l'application doit être accessible depuis plusieurs postes du réseau, configurez le **pare-feu Windows** pour n'autoriser le port 80 que depuis les plages IP internes de votre organisation.
4. Planifiez des **sauvegardes régulières** (voir [Maintenance](#️-maintenance-courante)).

---

## 🧠 Modèles IA disponibles (CPU uniquement)

Le modèle par défaut (`qwen2.5:7b`) offre le meilleur équilibre vitesse/qualité pour un serveur 32 Go de RAM sans GPU.

| Modèle | RAM requise | Vitesse CPU | Qualité | Cas d'usage |
|---|---|---|---|---|
| **`qwen2.5:7b`** *(défaut)* | ~6 Go | ⭐⭐⭐⭐ | ⭐⭐⭐⭐ | Usage général, équilibré |
| `mistral:7b` | ~5 Go | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ | Réponses rapides, charge élevée |
| `llama3.1:8b` | ~7 Go | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ | Qualité maximale |
| `deepseek-r1:7b` | ~6 Go | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ | Raisonnement complexe, analyse approfondie |

**Changer de modèle :**
```powershell
docker exec meva_ollama ollama pull mistral:7b
```
Puis modifiez `OLLAMA_DEFAULT_MODEL` dans `.env` et redémarrez :
```powershell
docker compose restart backend
```

---

## ⚡ Optimisations de performance

L'application intègre plusieurs niveaux d'optimisation pensés spécifiquement pour un environnement **CPU-only** :

- **Cache Redis à deux niveaux** : les embeddings de questions et les résultats de recherche vectorielle sont mis en cache (10–30 min), évitant de recalculer une réponse à une question déjà posée récemment.
- **Indexation par lots avec concurrence limitée** : lors de l'upload d'un document, les embeddings sont générés par groupes de 3 en parallèle plutôt que séquentiellement, réduisant le temps d'indexation de ~60 %.
- **Contexte LLM réduit (4096 tokens)** : suffisant pour le RAG tout en limitant la consommation mémoire et accélérant l'inférence sur CPU.
- **Pool de connexions PostgreSQL dimensionné** (4–20 connexions) pour absorber les pics de charge sans latence.
- **Index HNSW** sur les vecteurs d'embeddings pour une recherche par similarité quasi instantanée, même avec des milliers de documents indexés.
- **Streaming SSE** pour les réponses du chat : l'utilisateur voit le texte apparaître au fil de la génération, sans attendre la réponse complète.
- **Limites mémoire Docker** définies par service pour éviter qu'un composant ne sature les 32 Go disponibles au détriment des autres.

---

## 🛠️ Maintenance courante

### Voir l'état des services
```powershell
docker compose ps
```

### Consulter les logs
```powershell
docker compose logs -f backend
docker compose logs -f ollama
```

### Diagnostic rapide du système
```powershell
.\docker\scripts\diagnose.ps1
```
Affiche l'état des conteneurs, la consommation CPU/RAM par service, les modèles IA installés et un test de connectivité de l'API en un seul coup d'œil.

### Sauvegarder la base de données
```powershell
.\docker\scripts\backup-database.ps1
```
Les sauvegardes sont stockées dans `backups/` (les 10 dernières sont conservées automatiquement).

### Restaurer une sauvegarde
```powershell
.\docker\scripts\restore-database.ps1 -BackupFile "backups\meva_backup_2026-06-30_120000.sql"
```

### Redémarrer / Arrêter
```powershell
docker compose restart      # redémarrage
docker compose down         # arrêt complet
docker compose up -d        # redémarrage après arrêt
```

### Mettre à jour après modification du code
```powershell
docker compose down
docker compose build --no-cache
docker compose up -d
```

### Planifier une sauvegarde automatique (Tâche planifiée Windows)
```powershell
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-File C:\Applications\meva-ai\docker\scripts\backup-database.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 2am
Register-ScheduledTask -TaskName "MEVA-Backup-Quotidien" -Action $action -Trigger $trigger
```

---

## 🔄 Workflow GitHub / CI-CD

Le projet inclut deux workflows GitHub Actions prêts à l'emploi dans `.github/workflows/` :

### `ci.yml` — Intégration continue
Déclenché à chaque `push` ou `pull request` sur `main` / `develop` :
- ✅ Validation syntaxique du backend (Node.js)
- ✅ Build de production du frontend (Vite)
- ✅ Tests d'intégration avec PostgreSQL + pgvector et Redis réels (services éphémères GitHub Actions)
- ✅ Lint des `Dockerfile` (hadolint)
- ✅ Audit de sécurité des dépendances npm

### `cd.yml` — Déploiement continu
Déclenché sur `push` vers `main` ou sur création d'un tag `vX.Y.Z` :
- 🐳 Build et publication des images Docker (`backend` et `frontend`) sur **GitHub Container Registry** (`ghcr.io`)
- 🏷️ Tagging automatique (branche, version sémantique, SHA de commit, `latest`)
- 📦 Création automatique d'une **Release GitHub** avec notes de version pour chaque tag `vX.Y.Z`

**Utiliser les images publiées plutôt que de builder localement :**
```powershell
docker pull ghcr.io/<votre-organisation>/meva-ai/meva-backend:latest
docker pull ghcr.io/<votre-organisation>/meva-ai/meva-frontend:latest
```
*(nécessite une connexion internet ponctuelle ; à faire en environnement connecté avant transfert vers le serveur offline)*

**Créer une nouvelle version :**
```powershell
git tag v1.1.0
git push origin v1.1.0
```

---

## ❓ Dépannage

<details>
<summary><strong>L'IA ne répond pas / "Erreur du modèle IA"</strong></summary>

Vérifiez que le modèle a bien fini de télécharger :
```powershell
docker exec meva_ollama ollama list
```
S'il est absent, relancez : `docker exec meva_ollama ollama pull qwen2.5:7b`
</details>

<details>
<summary><strong>Page blanche au démarrage</strong></summary>

Attendez 1 à 2 minutes après `docker compose up -d`, le temps que PostgreSQL termine son initialisation. Vérifiez avec `docker compose ps`.
</details>

<details>
<summary><strong>Port 80 déjà utilisé</strong></summary>

Modifiez le port dans `docker-compose.yml`, section `nginx > ports` (ex : `"8080:80"`), puis accédez via `http://localhost:8080`.
</details>

<details>
<summary><strong>Performances lentes lors du premier message</strong></summary>

Normal : le modèle doit être chargé en mémoire au premier appel (10-20 secondes). Les requêtes suivantes sont nettement plus rapides grâce au cache et au modèle déjà chargé (`OLLAMA_KEEP_ALIVE=30m`).
</details>

<details>
<summary><strong>Erreur lors de l'export PDF/Excel</strong></summary>

Vérifiez que le projet contient au moins un indicateur ou document. Consultez `docker compose logs backend` pour le détail de l'erreur.
</details>

---

## 📁 Structure du projet

```
meva-ai/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                 # Tests & validation automatiques
│   │   └── cd.yml                 # Build & publication d'images Docker
│   ├── ISSUE_TEMPLATE/
│   └── PULL_REQUEST_TEMPLATE.md
├── docker-compose.yml              # Orchestration de tous les services
├── .env.example                    # Modèle de configuration
├── backend/                        # API Node.js + Fastify
│   ├── src/
│   │   ├── routes/                 # auth, projects, documents, chat, indicators, alerts, export, dashboard
│   │   ├── services/                # ollama, rag, cache, alerts, export, redis
│   │   └── db/                       # schéma SQL, client PostgreSQL, seed admin
│   └── tests/                      # Tests d'intégration et unitaires
├── frontend/                       # Application React
│   └── src/
│       ├── pages/                   # Dashboard, Projects, Chat, Documents, Indicators, Alerts
│       ├── components/               # Layout, composants réutilisables
│       └── lib/                        # Client API centralisé
├── nginx/                          # Reverse proxy (gère le streaming SSE)
└── docker/scripts/                 # install-windows.ps1, backup, restore
```

---

<div align="center">

*MEVA IA — conçu pour fonctionner là où la connectivité fait défaut.*

</div>
