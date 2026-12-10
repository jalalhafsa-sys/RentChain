# RentChain

Application de gestion décentralisée des locations de véhicules, basée sur **Hyperledger Fabric**.

RentChain enregistre sur un registre partagé les véhicules, les contrats de location, les périodes de location, les restitutions et l'état des véhicules. L'agence et le client disposent ainsi d'un historique commun, infalsifiable et consultable par les deux parties.

## Architecture prévue

| Élément        | Description                                         |
|----------------|-----------------------------------------------------|
| **Org1**       | Agence de location (enregistre véhicules et contrats) |
| **Org2**       | Client (consulte, valide, restitue)                 |
| **Canal**      | `rentchain`, partagé par Org1 et Org2               |
| **Chaincode**  | `rentchain`, écrit en Go                            |
| **API**        | Node.js (Fabric Gateway SDK)                        |
| **Interface**  | Application web connectée à l'API                   |

```
 Interface web ──► API Node.js ──► Peers Org1 / Org2 ──► Chaincode Go
                                        │
                                   Canal "rentchain"
                                        │
                                     Orderer
```

## Structure des dossiers

```
RentChain/
├── network/              # Réseau Fabric : configuration et scripts
├── chaincode/
│   └── rentchain/        # Chaincode Go (logique métier)
├── application/          # API Node.js et interface web
├── docs/                 # Documentation
├── .gitignore
└── README.md
```

## Organisation du travail

- **Partie 1 – Blockchain** (Hafsa JALAL) : réseau Fabric, canal `rentchain`, chaincode Go.
- **Partie 2 – Application** (binôme) : API Node.js et interface web, dans `application/`.

## Environnement

- Windows avec **WSL2** (Ubuntu)
- **Docker Desktop** (intégration WSL2 activée)
- Go, Node.js et binaires Hyperledger Fabric installés dans WSL2

## Lancer le réseau

> ⚠️ **Non testé** : les scripts `network/start.sh` et `network/stop.sh` ont seulement été vérifiés syntaxiquement (`bash -n`). Ils n'ont pas encore été exécutés sur un vrai réseau.

Le réseau repose sur le **test-network officiel** de `fabric-samples` (Fabric 2.5) :

| Élément     | Valeur                                                   |
|-------------|----------------------------------------------------------|
| Org1        | Agence — `Org1MSP`, `peer0.org1.example.com`             |
| Org2        | Client — `Org2MSP`, `peer0.org2.example.com`             |
| Orderer     | `orderer.example.com` (Raft, 1 nœud)                     |
| Canal       | `rentchain`                                              |
| Chaincode   | `rentchain` (Go), source `chaincode/rentchain/`          |
| Approbation | `AND('Org1MSP.peer','Org2MSP.peer')` — Org1 **et** Org2  |

### Prérequis (dans WSL2 Ubuntu)

- Docker Desktop démarré, intégration WSL2 activée (`docker` et `docker compose` disponibles)
- `curl`, `git`, `jq` : `sudo apt install -y curl git jq`
- Go ≥ 1.22 (le script lance `go mod tidy` si `chaincode/rentchain/go.sum` est absent)
- Accès Internet au premier lancement

`fabric-samples`, les binaires (`peer`, `configtxgen`…) et les images Docker Fabric **2.5.10** / CA **1.5.13** sont téléchargés automatiquement dans `network/fabric-samples/` (ignoré par git) s'ils sont absents. Autres versions : `FABRIC_VERSION=2.5.x CA_VERSION=1.5.x ./network/start.sh`.

### Commandes

```bash
cd /mnt/c/RentChain          # ou l'emplacement du dépôt dans WSL2

./network/start.sh           # télécharge si besoin, démarre le réseau,
                             # crée le canal et déploie le chaincode
./network/stop.sh            # arrête le réseau et supprime conteneurs,
                             # volumes, crypto-material et artefacts
./network/stop.sh --purge    # idem + supprime network/fabric-samples
```

Si les scripts ne sont pas exécutables : `chmod +x network/*.sh` (ou `bash network/start.sh`).
