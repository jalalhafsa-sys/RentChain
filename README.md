# RentChain

Application de gestion décentralisée des locations de véhicules, basée sur **Hyperledger Fabric**.

RentChain enregistre sur un registre partagé les véhicules, les contrats de location, les périodes de location, les restitutions et l'état des véhicules. L'agence et le client disposent ainsi d'un historique commun, infalsifiable et consultable par les deux parties.

## Architecture

| Élément        | Description                                         |
|----------------|-----------------------------------------------------|
| **Org1**       | Agence de location (enregistre véhicules, contrats, départs et retours) |
| **Org2**       | Client (consulte, annule une réservation, suit l'historique) |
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
├── docs/
│   ├── CHAINCODE.md      # Référence des transactions du chaincode
│   └── PASSATION.md      # Passation Partie 1 → Partie 2
├── .gitattributes        # Scripts .sh forcés en fins de ligne LF
├── .gitignore
└── README.md
```

## État d'avancement

| Partie | État |
|---|---|
| Réseau Fabric (`network/`) | ✅ écrit — ⚠️ jamais exécuté |
| Chaincode : véhicules, contrats de location, historique | ✅ écrit et **testé** : 87 tests réussis, couverture 88 % |
| API Node.js | ⏳ à faire (Partie 2) |
| Interface web | ⏳ à faire (Partie 2) |
| Démo | ⏳ à faire |

Détails : [docs/PASSATION.md](docs/PASSATION.md). Transactions : [docs/CHAINCODE.md](docs/CHAINCODE.md).

## Chaincode en bref

- **Véhicules** : `CreateVehicle`, `UpdateVehicleCondition`, `ReadVehicle`, `VehicleExists`, `GetAllVehicles`
- **Contrats** : `CreateContract`, `StartRental`, `ReturnVehicle`, `CancelContract`, `ReadContract`, `ContractExists`, `GetAllContracts`, `GetContractsByVehicle`
- **Historique** : `GetVehicleHistory`, `GetContractHistory`

Les écritures sont réservées à l'Agence, sauf `CancelContract` (Agence ou Client). Toutes les lectures sont ouvertes aux deux organisations.

```bash
cd chaincode/rentchain && go test ./... -cover   # ok rentchain/contract — coverage: 88.0%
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
- `curl`, `git`, `jq`, `build-essential` : `sudo apt install -y curl git jq build-essential`
- Go ≥ 1.22 (le script lance `go mod tidy` sur le chaincode avant chaque déploiement)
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
