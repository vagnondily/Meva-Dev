#!/usr/bin/env bash
# install.sh — Installation de MEVA AI sur WSL Ubuntu
#
# Prérequis : Docker Desktop (avec intégration WSL activée) ou Docker
# Engine installé directement dans WSL, et Ollama déjà lancé sur l'hôte
# avec les modèles meva-qwen / meva-embed pull��s.
#
# Usage :
#   chmod +x install.sh
#   ./install.sh

set -euo pipefail

echo "== MEVA AI — installation =="

# 1. Vérifications préalables
command -v docker >/dev/null 2>&1 || { echo "Docker n'est pas installé ou pas dans le PATH. Abandon."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose v2 requis (docker compose, pas docker-compose)."; exit 1; }

echo "-- Vérification d'Ollama sur l'hôte..."
if curl -sf http://172.17.0.1:11434/api/tags >/dev/null; then
  echo "   Ollama détecté et accessible depuis WSL."
else
  echo "   ATTENTION : impossible de joindre Ollama sur http://172.17.0.1:11434"
  echo "   Vérifie qu'Ollama tourne (ollama serve) et que l'adresse est correcte"
  echo "   (elle peut varier selon ta config réseau WSL — voir 'ip route' côté WSL)."
fi

# 2. Fichier .env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "-- .env créé à partir de .env.example — pense à changer les mots de passe."
fi

# 3. Build + démarrage
echo "-- Construction et démarrage des services..."
docker compose up --build -d

echo "-- Attente de la disponibilité de Postgres..."
until docker compose exec -T postgres pg_isready -U meva >/dev/null 2>&1; do
  sleep 2
done

echo ""
echo "== Installation terminée =="
echo "Frontend  : http://localhost:5173  (ou http://localhost via nginx)"
echo "Backend   : http://localhost:4000"
echo "Ingestion : http://localhost:8000"
echo ""
echo "Prochaine étape : créer le premier compte superuser avec :"
echo "  curl -X POST http://localhost:4000/api/auth/bootstrap-superuser \\"
echo "    -H 'Content-Type: application/json' \\"
echo "    -d '{\"name\":\"Vagno\",\"email\":\"vagno@wfp.org\",\"password\":\"change_me\"}'"
