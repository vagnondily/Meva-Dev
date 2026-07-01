#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
#   MEVA Intelligence Platform — Installation WSL Ubuntu
#   Prérequis : WSL2 Ubuntu 22.04+ avec Docker Engine installé
#               (docker compose v2, PAS Docker Desktop)
#   Port d'accès : 9000
#   Ollama : installé localement sur WSL (fichier local ou apt)
# ═══════════════════════════════════════════════════════════════

set -e
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

info()    { echo -e "${CYAN}[INFO]${NC} $1"; }
success() { echo -e "${GREEN}[OK]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
error()   { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

echo -e "${CYAN}"
echo "═══════════════════════════════════════════════════════"
echo "   MEVA Intelligence Platform — Installation WSL"
echo "═══════════════════════════════════════════════════════"
echo -e "${NC}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

# ─── 1. Vérifier Docker Engine ────────────────────────────────
info "Vérification de Docker Engine..."
if ! command -v docker &>/dev/null; then
  error "Docker n'est pas installé. Installez Docker Engine sur WSL2 :\n  curl -fsSL https://get.docker.com | sh\n  sudo usermod -aG docker \$USER\n  newgrp docker"
fi

if ! docker info &>/dev/null; then
  error "Docker daemon ne répond pas. Démarrez-le : sudo service docker start"
fi
success "Docker Engine opérationnel ($(docker --version | cut -d' ' -f3 | tr -d ','))"

# ─── 2. Vérifier docker compose v2 ──────────────────────────
info "Vérification de docker compose v2..."
if ! docker compose version &>/dev/null; then
  error "docker compose v2 non trouvé. Installez-le :\n  sudo apt-get install docker-compose-plugin"
fi
success "docker compose $(docker compose version --short)"

# ─── 3. Vérifier/démarrer Ollama natif ───────────────────────
info "Vérification d'Ollama natif..."
if ! command -v ollama &>/dev/null; then
  warn "Ollama n'est pas dans le PATH."
  echo ""
  echo "  Options d'installation :"
  echo "  A) Via script officiel (nécessite internet) :"
  echo "     curl -fsSL https://ollama.ai/install.sh | sh"
  echo ""
  echo "  B) Via fichier local transféré :"
  echo "     sudo cp /mnt/c/Users/<VotreUser>/ollama-linux-amd64 /usr/local/bin/ollama"
  echo "     sudo chmod +x /usr/local/bin/ollama"
  echo ""
  read -p "Ollama sera-t-il installé plus tard ? [o/N] " choice
  if [[ "$choice" != "o" && "$choice" != "O" ]]; then
    error "Installez Ollama avant de continuer."
  fi
  warn "Continuons sans Ollama pour l'instant — configurez-le avant de démarrer l'application."
else
  OLLAMA_VERSION=$(ollama --version 2>/dev/null || echo "version inconnue")
  success "Ollama trouvé ($OLLAMA_VERSION)"

  # Démarrer le service Ollama si pas actif
  if ! curl -s http://localhost:11434/api/tags &>/dev/null; then
    info "Démarrage du service Ollama..."
    nohup ollama serve &>/tmp/ollama.log &
    sleep 3
    if curl -s http://localhost:11434/api/tags &>/dev/null; then
      success "Ollama démarré"
    else
      warn "Ollama ne répond pas encore — il démarrera au prochain redémarrage WSL."
    fi
  else
    success "Ollama est déjà en cours d'exécution"
  fi

  # Télécharger le modèle par défaut
  DEFAULT_MODEL="${OLLAMA_DEFAULT_MODEL:-qwen2.5:7b}"
  EMBED_MODEL="${OLLAMA_EMBED_MODEL:-nomic-embed-text}"

  if ! ollama list 2>/dev/null | grep -q "${DEFAULT_MODEL%%:*}"; then
    info "Téléchargement du modèle principal : $DEFAULT_MODEL (~4-6 Go)..."
    info "Cela peut prendre 10-20 minutes selon la vitesse de connexion."
    ollama pull "$DEFAULT_MODEL"
    success "Modèle $DEFAULT_MODEL téléchargé"
  else
    success "Modèle $DEFAULT_MODEL déjà présent"
  fi

  if ! ollama list 2>/dev/null | grep -q "nomic-embed"; then
    info "Téléchargement du modèle d'embeddings : $EMBED_MODEL..."
    ollama pull "$EMBED_MODEL"
    success "Modèle $EMBED_MODEL téléchargé"
  else
    success "Modèle d'embeddings déjà présent"
  fi
fi

# ─── 4. Déterminer l'IP hôte WSL (pour que Docker trouve Ollama) ─
info "Détection de l'IP hôte WSL2..."
WSL_HOST_IP=$(ip route show default 2>/dev/null | awk '{print $3}' | head -1)
if [[ -z "$WSL_HOST_IP" ]]; then
  WSL_HOST_IP=$(cat /etc/resolv.conf 2>/dev/null | grep nameserver | awk '{print $2}' | head -1)
fi
if [[ -n "$WSL_HOST_IP" ]]; then
  success "IP hôte WSL2 : $WSL_HOST_IP"
  info "Ollama sera accessible depuis les conteneurs via host-gateway"
else
  warn "IP hôte WSL2 non détectée. host-gateway sera utilisé par défaut."
fi

# ─── 5. Fichier .env ──────────────────────────────────────────
info "Configuration du fichier .env..."
if [[ ! -f ".env" ]]; then
  cp .env.example .env
  success "Fichier .env créé depuis .env.example"
  echo ""
  warn "⚠️  IMPORTANT : Modifiez les mots de passe dans .env avant de continuer !"
  echo "     nano .env"
  echo ""
  read -p "Appuyez sur Entrée quand c'est fait (ou Ctrl+C pour annuler)..."
else
  success "Fichier .env existant conservé"
fi

# ─── 6. Construction des images Docker ───────────────────────
info "Construction des images Docker (5-15 minutes)..."
docker compose build --no-cache 2>&1 | grep -E "(Step|Successfully|Error|error)" || true
success "Images construites"

# ─── 7. Démarrage des services ────────────────────────────────
info "Démarrage des services..."
docker compose up -d

info "Attente de l'initialisation de PostgreSQL (30s)..."
sleep 30

# ─── 8. Vérification finale ───────────────────────────────────
info "Vérification de l'état des services..."
docker compose ps

# Test API
sleep 5
if curl -sf http://localhost:9000/health &>/dev/null; then
  success "API backend accessible"
else
  warn "L'API ne répond pas encore — attendez 1-2 minutes supplémentaires."
fi

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}   ✅ Installation MEVA Intelligence Platform terminée !${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo ""
echo -e "  🌐 Application : ${CYAN}http://localhost:9000${NC}"
echo ""
echo -e "  📧 Identifiants par défaut :"
echo -e "     Email    : ${YELLOW}admin@meva.local${NC}"
echo -e "     Password : ${YELLOW}Admin2026!${NC}"
echo ""
echo -e "  ${RED}⚠️  Changez ce mot de passe immédiatement !${NC}"
echo ""
echo "  Commandes utiles :"
echo "  docker compose ps              → état des services"
echo "  docker compose logs -f backend → logs backend"
echo "  docker compose logs -f data-engine → logs data engine"
echo "  docker compose restart         → redémarrer"
echo "  docker compose down            → arrêter"
echo ""
echo "  Pour démarrer Ollama au démarrage WSL :"
echo "  echo 'nohup ollama serve &>/tmp/ollama.log &' >> ~/.bashrc"
echo ""
