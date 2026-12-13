#!/usr/bin/env bash
# =========================================================
# RentChain - Démarrage du réseau Hyperledger Fabric
# ---------------------------------------------------------
# Basé sur le test-network officiel de fabric-samples (Fabric 2.5) :
#   - Org1 = Agence (Org1MSP) : 1 peer  (peer0.org1.example.com)
#   - Org2 = Client (Org2MSP) : 1 peer  (peer0.org2.example.com)
#   - 1 orderer                         (orderer.example.com)
#   - canal "rentchain"
#   - chaincode "rentchain" (Go), politique d'approbation Org1 ET Org2
#
# Usage (depuis WSL2 Ubuntu) :
#   ./network/start.sh
#
# Variables optionnelles :
#   FABRIC_VERSION (défaut 2.5.10), CA_VERSION (défaut 1.5.13),
#   CC_VERSION (défaut 1.0), CC_SEQUENCE (défaut 1)
# =========================================================
set -euo pipefail

# ---------- Paramètres ----------
FABRIC_VERSION="${FABRIC_VERSION:-2.5.10}"
CA_VERSION="${CA_VERSION:-1.5.13}"

CHANNEL_NAME="rentchain"
CC_NAME="rentchain"
CC_LANG="go"
CC_VERSION="${CC_VERSION:-1.0}"
CC_SEQUENCE="${CC_SEQUENCE:-1}"
# Pas d'espaces : network.sh transmet cette valeur sans guillemets.
CC_ENDORSEMENT_POLICY="AND('Org1MSP.peer','Org2MSP.peer')"

# ---------- Chemins ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
FABRIC_SAMPLES_DIR="${SCRIPT_DIR}/fabric-samples"
TEST_NETWORK_DIR="${FABRIC_SAMPLES_DIR}/test-network"
CC_SRC_PATH="${ROOT_DIR}/chaincode/rentchain"
INSTALL_SCRIPT_URL="https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh"

# ---------- Affichage ----------
info()  { printf '\033[1;34m[RentChain]\033[0m %s\n' "$*"; }
ok()    { printf '\033[1;32m[RentChain]\033[0m %s\n' "$*"; }
fatal() { printf '\033[1;31m[RentChain] ERREUR :\033[0m %s\n' "$*" >&2; exit 1; }

# ---------- 1. Prérequis ----------
check_prerequisites() {
  info "Vérification des prérequis..."
  local missing=()
  local cmd
  for cmd in docker curl git go jq; do
    command -v "$cmd" >/dev/null 2>&1 || missing+=("$cmd")
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    fatal "outils manquants : ${missing[*]} (voir la section « Lancer le réseau » du README)"
  fi
  docker compose version >/dev/null 2>&1 \
    || fatal "« docker compose » (v2) est introuvable. Activez l'intégration WSL2 dans Docker Desktop."
  docker info >/dev/null 2>&1 \
    || fatal "le démon Docker ne répond pas. Démarrez Docker Desktop."
  [ -d "$CC_SRC_PATH" ] || fatal "chaincode introuvable : $CC_SRC_PATH"
}

# ---------- 2. fabric-samples, binaires et images ----------
install_fabric() {
  if [ -d "$TEST_NETWORK_DIR" ] && [ -x "${FABRIC_SAMPLES_DIR}/bin/peer" ]; then
    info "fabric-samples et binaires déjà présents : téléchargement ignoré."
    return
  fi

  info "Téléchargement de fabric-samples, des binaires et des images Docker (Fabric ${FABRIC_VERSION}, CA ${CA_VERSION})..."
  cd "$SCRIPT_DIR"
  curl -sSLf -o install-fabric.sh "$INSTALL_SCRIPT_URL" \
    || fatal "impossible de télécharger install-fabric.sh"
  chmod +x install-fabric.sh
  ./install-fabric.sh --fabric-version "$FABRIC_VERSION" --ca-version "$CA_VERSION" docker samples binary
  rm -f install-fabric.sh

  # Selon la version du script, bin/ et config/ peuvent atterrir à côté de fabric-samples.
  local d
  for d in bin config; do
    if [ ! -d "${FABRIC_SAMPLES_DIR}/${d}" ] && [ -d "${SCRIPT_DIR}/${d}" ]; then
      mv "${SCRIPT_DIR}/${d}" "${FABRIC_SAMPLES_DIR}/${d}"
    fi
  done

  [ -d "$TEST_NETWORK_DIR" ] || fatal "test-network introuvable après installation : $TEST_NETWORK_DIR"
  [ -x "${FABRIC_SAMPLES_DIR}/bin/peer" ] || fatal "binaire peer introuvable après installation"
}

check_fabric_version() {
  local v
  v="$("${FABRIC_SAMPLES_DIR}/bin/peer" version 2>/dev/null | awk '/^ Version:/ {print $2; exit}')"
  v="${v#v}"   # « peer version » affiche v2.5.10
  case "$v" in
    2.5.*) info "Binaires Fabric : v${v}" ;;
    *) fatal "les binaires présents sont en version « ${v:-inconnue} », Fabric 2.5 attendu. Lancez ./network/stop.sh --purge puis relancez." ;;
  esac
}

# ---------- 3. Dépendances Go du chaincode ----------
prepare_chaincode() {
  # Toujours exécuté : sans effet si go.mod/go.sum sont à jour, et répare un
  # go.mod incomplet (ex. téléchargement interrompu) avant le packaging.
  info "Résolution des dépendances du chaincode (go mod tidy)..."
  (cd "$CC_SRC_PATH" && go mod tidy) || fatal "go mod tidy a échoué dans $CC_SRC_PATH"
}

# ---------- 4. Réseau, canal, chaincode ----------
check_not_running() {
  if docker ps -a --format '{{.Names}}' | grep -qE '^(peer0\.org[12]\.example\.com|orderer\.example\.com)$'; then
    fatal "un réseau Fabric semble déjà exister (conteneurs présents). Lancez d'abord ./network/stop.sh"
  fi
}

start_network() {
  cd "$TEST_NETWORK_DIR"

  info "Démarrage du réseau (Org1 = Agence, Org2 = Client, 1 orderer) et création du canal « ${CHANNEL_NAME} »..."
  ./network.sh up createChannel -c "$CHANNEL_NAME"

  info "Déploiement du chaincode « ${CC_NAME} » (${CC_LANG}) avec la politique ${CC_ENDORSEMENT_POLICY}..."
  ./network.sh deployCC \
    -c "$CHANNEL_NAME" \
    -ccn "$CC_NAME" \
    -ccp "$CC_SRC_PATH" \
    -ccl "$CC_LANG" \
    -ccv "$CC_VERSION" \
    -ccs "$CC_SEQUENCE" \
    -ccep "$CC_ENDORSEMENT_POLICY"
}

main() {
  check_prerequisites
  install_fabric
  check_fabric_version
  prepare_chaincode
  check_not_running
  start_network
  ok "Réseau RentChain démarré : canal « ${CHANNEL_NAME} », chaincode « ${CC_NAME} » v${CC_VERSION} (séquence ${CC_SEQUENCE})."
  ok "Pour tout arrêter et nettoyer : ./network/stop.sh"
}

main "$@"
