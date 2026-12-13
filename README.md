# RentChain

Application de gestion décentralisée des locations de véhicules, basée sur **Hyperledger Fabric**. Elle est présentée sous le nom d'agence **RentChain Auto**.

RentChain enregistre sur un registre partagé :
- les véhicules ;
- les contrats et les périodes de location ;
- les départs et les restitutions ;
- l'état des véhicules.

L'agence et le client disposent ainsi d'un historique commun et infalsifiable. Le client valide ou conteste lui-même l'état constaté à la restitution.

## Démarrage rapide (démo)

Dans **WSL2 Ubuntu**, avec Docker Desktop démarré :

```bash
cd /mnt/c/RentChain
./start-demo.sh            # réseau + chaincode + données de démo + API + interface
./start-demo.sh --reset    # repart d'un réseau et d'un registre vides
```

Puis ouvrir **http://localhost:3000**. Choisir **Agence**, ou **Client** puis un compte client. La démo est sans mot de passe.

- `Ctrl+C` arrête l'API et l'interface ; le réseau continue de tourner.
- `./network/stop.sh` arrête et nettoie le réseau.

> ✅ Testé sur le réseau réel le 12/12/2026 : déploiement du chaincode, vérification de bout en bout (`npm run smoke`), 29 transactions de démo, et API appelée depuis Windows. Le chaincode passe aussi 98 tests unitaires. Voir [docs/PASSATION.md](docs/PASSATION.md).

## Architecture

| Élément        | Description |
|----------------|-------------|
| **Org1**       | Agence de location : véhicules, contrats, départs et restitutions |
| **Org2**       | Client : consulte ses contrats, annule une réservation, valide ou conteste une restitution |
| **Canal**      | `rentchain`, partagé par Org1 et Org2 |
| **Chaincode**  | `rentchain` en Go ; toute écriture est endossée par Org1 **et** Org2 |
| **API**        | Node.js, Express et Fabric Gateway (`application/`) |
| **Interface**  | HTML, CSS et JavaScript sans framework, servie par l'API |

```
 Navigateur ──► API Node.js (Express) ──► Fabric Gateway ──► Peers Org1 / Org2 ──► Chaincode Go
   :3000          X-Role: agence|client       identité Org1 ou Org2       canal "rentchain"
```

## Structure des dossiers

```
RentChain/
├── start-demo.sh             # Lance toute la démo en une commande
├── network/                  # start.sh / stop.sh (test-network Fabric 2.5)
├── chaincode/rentchain/      # Chaincode Go et tests unitaires
├── application/
│   ├── server.js             # Serveur Express : /api + interface web
│   ├── src/                  # Connexion Fabric Gateway, routes REST, annuaire clients
│   ├── scripts/seed.js       # Données de démo
│   ├── scripts/smoke.js      # Vérification de bout en bout du chaincode déployé
│   └── web/                  # Interface (HTML, CSS, modules JS)
├── docs/
│   ├── CHAINCODE.md          # Référence des transactions
│   └── PASSATION.md          # État du projet, tests, suite
├── .gitattributes            # Scripts .sh forcés en fins de ligne LF
└── README.md
```

## État d'avancement

| Partie | État |
|---|---|
| Chaincode : véhicules, contrats, restitutions, avis du client, historique | ✅ 98 tests unitaires (couverture 88,3 %) et déployé sur le réseau |
| Réseau Fabric (`network/`) | ✅ démarré, canal `rentchain`, chaincode déployé (Fabric 2.5.10) |
| API Node.js (`application/src`) | ✅ testée sur le réseau (lectures, écritures, refus métier) |
| Interface web (`application/web`) | ✅ servie par l'API |
| Données de démo et `start-demo.sh` | ✅ exécutés : 29 transactions enregistrées |

## Interface

**Espace Agence**

| Page | Rôle |
|---|---|
| Tableau de bord | Indicateurs, état du parc, contrats par statut, actions requises, activité récente |
| Véhicules | Parc filtrable, création, modification de l'état (disponible ou en maintenance), réservation |
| Contrats | Création avec contrôle des chevauchements, départ, annulation, détail et historique |
| Restitutions | Retour d'un véhicule (kilométrage, état, dommages), suivi des avis clients et des contestations |
| Historique | Toutes les versions d'un véhicule inscrites dans la blockchain, avec les changements |

**Espace Client**

| Page | Rôle |
|---|---|
| Mes contrats | Contrats du client, annulation d'une réservation, **validation ou contestation** de l'état à la restitution |
| Historique du véhicule | Historique des véhicules loués par le client |

Les noms des clients ne sont pas inscrits dans la blockchain, car ce sont des données personnelles. Le registre ne contient que l'identifiant (`CLI-1001`…), et l'annuaire est dans `application/src/clients.js`.

## API REST

Toutes les routes sont sous `/api`. L'en-tête **`X-Role: agence`** ou **`X-Role: client`** choisit l'identité Fabric utilisée (Org1 ou Org2).

| Méthode | Route | Transaction |
|---|---|---|
| GET | `/vehicles`, `/vehicles/:id`, `/vehicles/:id/exists` | `GetAllVehicles`, `ReadVehicle`, `VehicleExists` |
| GET | `/vehicles/:id/history`, `/vehicles/:id/contracts` | `GetVehicleHistory`, `GetContractsByVehicle` |
| POST | `/vehicles` | `CreateVehicle` |
| PUT | `/vehicles/:id/condition` | `UpdateVehicleCondition` |
| GET | `/contracts`, `/contracts/:id`, `/contracts/:id/exists`, `/contracts/:id/history` | `GetAllContracts`, `ReadContract`, `ContractExists`, `GetContractHistory` |
| POST | `/contracts` | `CreateContract` |
| POST | `/contracts/:id/start`, `/return`, `/cancel` | `StartRental`, `ReturnVehicle`, `CancelContract` |
| POST | `/contracts/:id/validate`, `/contest` | `ValidateReturn`, `ContestReturn` |
| GET | `/clients`, `/health` | annuaire hors blockchain, état de la connexion |

Les erreurs métier du chaincode sont renvoyées en `400` avec leur message en français. Exemple : `{"error":"le véhicule V-001 n'est pas disponible (état : LOUE)"}`.

Détail des transactions : [docs/CHAINCODE.md](docs/CHAINCODE.md).

## Prérequis (WSL2 Ubuntu)

- Docker Desktop démarré, avec l'intégration WSL activée pour Ubuntu
- `sudo apt install -y curl git jq build-essential golang-go` (Go ≥ 1.22)
- Node.js ≥ 18 (par exemple via nvm)
- Accès Internet au premier lancement. Les binaires et images Fabric 2.5.10 / CA 1.5.13 sont alors téléchargés dans `network/fabric-samples/`, ignoré par git.

## Commandes utiles

```bash
./network/start.sh                       # réseau + canal + chaincode seuls
./network/stop.sh                        # arrêt et nettoyage complet
cd application && npm run seed          # données de démo (sans effet si déjà présentes)
cd application && npm run smoke          # vérification de bout en bout sur le réseau
cd chaincode/rentchain && go test ./... -cover
```

Si les scripts ne sont pas exécutables : `chmod +x start-demo.sh network/*.sh`.

## Organisation du travail

- **Partie 1, Blockchain** (Hafsa JALAL) : réseau Fabric, canal `rentchain`, chaincode Go.
- **Partie 2, Application** : API Node.js et interface web, dans `application/`.
