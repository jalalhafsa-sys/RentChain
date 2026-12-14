#!/usr/bin/env bash
# =========================================================
# RentChain (agence Rent Agency) - lancement complet de la démo
# ---------------------------------------------------------
#   1. réseau Fabric + chaincode (network/start.sh) si besoin
#   2. dépendances Node.js de l'application
#   3. données de démo (si le registre est vide)
#   4. API + interface web sur http://localhost:${PORT:-3000}
#
# Usage (WSL2 Ubuntu) :
#   ./start-demo.sh            réutilise le réseau s'il tourne déjà
#   ./start-demo.sh --reset    repart d'un réseau et d'un registre vides
#
# Ctrl+C arrête l'API ; le réseau continue de tourner (./network/stop.sh pour l'arrêter).
# =========================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${ROOT_DIR}/application"
NETWORK_DIR="${ROOT_DIR}/network"
export PORT="${PORT:-3000}"

info()  { printf '\033[1;34m[RentChain]\033[0m %s\n' "$*"; }
ok()    { printf '\033[1;32m[RentChain]\033[0m %s\n' "$*"; }
fatal() { printf '\033[1;31m[RentChain] ERREUR :\033[0m %s\n' "$*" >&2; exit 1; }

RESET=false
case "${1:-}" in
  "") ;;
  --reset) RESET=true ;;
  -h|--help) sed -n '2,15p' "${BASH_SOURCE[0]}"; exit 0 ;;
  *) fatal "option inconnue : $1 (options : --reset, --help)" ;;
esac

retry() {
  local n
  for n in 1 2 3; do
    "$@" && return 0
    info "Tentative ${n}/3 échouée : $*"
    sleep 5
  done
  return 1
}

# ---------- Prérequis ----------
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

command -v docker >/dev/null 2>&1 || fatal "docker introuvable (activez l'intégration WSL dans Docker Desktop)."
timeout 20 docker info >/dev/null 2>&1 || fatal "le démon Docker ne répond pas : démarrez Docker Desktop."
command -v node >/dev/null 2>&1 || fatal "Node.js introuvable (voir README, section Prérequis)."
node_major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$node_major" -ge 18 ] || fatal "Node.js 18 ou plus récent requis (version actuelle : $(node --version))."

# ---------- 1. Réseau et chaincode ----------
peers_running() {
  docker ps --format '{{.Names}}' | grep -qx 'peer0.org1.example.com' \
    && docker ps --format '{{.Names}}' | grep -qx 'peer0.org2.example.com' \
    && docker ps --format '{{.Names}}' | grep -qx 'orderer.example.com'
}

if [ "$RESET" = true ]; then
  info "Réinitialisation demandée : arrêt et nettoyage du réseau."
  "${NETWORK_DIR}/stop.sh"
fi

if peers_running; then
  info "Réseau Fabric déjà démarré : réutilisation."
else
  if docker ps -a --format '{{.Names}}' | grep -qE '^(peer0\.org[12]|orderer)\.example\.com$'; then
    info "Réseau incomplet ou arrêté : nettoyage avant redémarrage."
    "${NETWORK_DIR}/stop.sh"
  fi
  info "Démarrage du réseau et déploiement du chaincode (plusieurs minutes)..."
  "${NETWORK_DIR}/start.sh"
fi

# ---------- 2. Dépendances de l'application ----------
cd "$APP_DIR"
if [ ! -d node_modules ] || [ package.json -nt node_modules ]; then
  info "Installation des dépendances Node.js..."
  retry npm install --no-audit --no-fund || fatal "npm install a échoué."
  touch node_modules
fi

# ---------- 3. Données de démo ----------
info "Vérification des données de démo..."
node scripts/seed.js || fatal "pré-remplissage impossible. Si le chaincode n'est pas déployé : ./start-demo.sh --reset"

# ---------- 4. API et interface ----------
ok "Démo prête : ouvrez http://localhost:${PORT} et connectez-vous (comptes de démo : README). Ctrl+C arrête l'API."
exec node server.js
