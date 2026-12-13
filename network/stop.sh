#!/usr/bin/env bash
# =========================================================
# RentChain - Arrêt et nettoyage du réseau Hyperledger Fabric
# ---------------------------------------------------------
# Usage (depuis WSL2 Ubuntu) :
#   ./network/stop.sh          arrête le réseau et supprime conteneurs,
#                              volumes, crypto-material, blocs du canal,
#                              package et images du chaincode, vendor/
#   ./network/stop.sh --purge  idem + supprime fabric-samples (binaires
#                              et samples seront retéléchargés par start.sh)
# =========================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
FABRIC_SAMPLES_DIR="${SCRIPT_DIR}/fabric-samples"
TEST_NETWORK_DIR="${FABRIC_SAMPLES_DIR}/test-network"
CC_SRC_PATH="${ROOT_DIR}/chaincode/rentchain"

info()  { printf '\033[1;34m[RentChain]\033[0m %s\n' "$*"; }
ok()    { printf '\033[1;32m[RentChain]\033[0m %s\n' "$*"; }
fatal() { printf '\033[1;31m[RentChain] ERREUR :\033[0m %s\n' "$*" >&2; exit 1; }

PURGE=false
case "${1:-}" in
  "") ;;
  --purge) PURGE=true ;;
  -h|--help) sed -n '2,11p' "${BASH_SOURCE[0]}"; exit 0 ;;
  *) fatal "option inconnue : $1 (options : --purge, --help)" ;;
esac

command -v docker >/dev/null 2>&1 || fatal "docker est introuvable."

# ---------- 1. Arrêt du réseau via le test-network ----------
if [ -x "${TEST_NETWORK_DIR}/network.sh" ]; then
  info "Arrêt du réseau et suppression des conteneurs, volumes et artefacts..."
  # network.sh down nettoie les fichiers via un conteneur busybox : on le
  # télécharge d'abord (le téléchargement peut échouer par intermittence sous WSL).
  if ! docker image inspect busybox:latest >/dev/null 2>&1; then
    for n in 1 2 3; do docker pull -q busybox:latest >/dev/null 2>&1 && break; sleep 3; done
  fi
  if ! (cd "$TEST_NETWORK_DIR" && ./network.sh down); then
    info "network.sh down a échoué : nettoyage direct des fichiers générés."
    (cd "$TEST_NETWORK_DIR" && rm -rf organizations/peerOrganizations organizations/ordererOrganizations \
      channel-artifacts system-genesis-block/*.block log.txt ./*.tar.gz) || true
    vols="$(docker volume ls -q 2>/dev/null | grep -E '(^|_)(orderer\.example\.com|peer0\.org[12]\.example\.com)$' || true)"
    # shellcheck disable=SC2086
    [ -n "$vols" ] && docker volume rm -f $vols >/dev/null 2>&1 || true
  fi
else
  info "test-network absent : arrêt direct des conteneurs Fabric éventuels."
fi

# ---------- 2. Filet de sécurité : conteneurs et images restants ----------
leftovers="$(docker ps -aq --filter 'name=example.com' --filter 'name=dev-peer' 2>/dev/null || true)"
if [ -n "$leftovers" ]; then
  info "Suppression des conteneurs Fabric restants..."
  # shellcheck disable=SC2086
  docker rm -f $leftovers >/dev/null
fi

cc_images="$(docker images -q --filter 'reference=dev-peer*rentchain*' 2>/dev/null || true)"
if [ -n "$cc_images" ]; then
  info "Suppression des images du chaincode rentchain..."
  # shellcheck disable=SC2086
  docker rmi -f $cc_images >/dev/null
fi

# ---------- 3. Fichiers générés localement ----------
rm -f "${TEST_NETWORK_DIR}/rentchain.tar.gz"
rm -rf "${CC_SRC_PATH}/vendor"

if [ "$PURGE" = true ]; then
  info "Suppression de fabric-samples (binaires, configs et samples)..."
  rm -rf "$FABRIC_SAMPLES_DIR"
  rm -f "${SCRIPT_DIR}/install-fabric.sh"
fi

ok "Réseau RentChain arrêté et nettoyé."
