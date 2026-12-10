# Passation — Partie 1 (Blockchain) → Partie 2 (Application)

Ce document résume ce qui est prêt côté blockchain, ce qui n'a **pas encore été vérifié**, et ce qu'il reste à construire.

## 1. Lancer le réseau

Tout se fait dans **WSL2 Ubuntu**.

**Prérequis :**
- Docker Desktop démarré, avec l'intégration WSL activée pour Ubuntu ;
- `git`, `curl`, `jq`, `build-essential` ;
- Go ≥ 1.22 ;
- Node.js ≥ 18 (pour l'API).

```bash
cd /mnt/c/RentChain          # chemin du dépôt vu depuis WSL2
./network/start.sh           # 1er lancement : télécharge fabric-samples, binaires et images (long)
./network/stop.sh            # arrête et nettoie tout (conteneurs, volumes, certificats)
./network/stop.sh --purge    # idem + supprime network/fabric-samples
```

`start.sh` enchaîne les étapes suivantes :
1. vérifie les prérequis ;
2. télécharge Fabric 2.5 si besoin ;
3. lance `go mod tidy` sur le chaincode ;
4. démarre le réseau ;
5. crée le canal `rentchain` ;
6. déploie le chaincode `rentchain`.

Si un réseau tourne déjà, il refuse de démarrer : lancer d'abord `stop.sh`.

Si les scripts ne sont pas exécutables : `chmod +x network/*.sh`, ou les lancer avec `bash network/start.sh`.

## 2. Ce qui est fait

| Élément | Détail |
|---|---|
| Réseau | test-network officiel (Fabric 2.5.10 / CA 1.5.13) : Org1 = Agence (`Org1MSP`), Org2 = Client (`Org2MSP`), 1 peer chacune, 1 orderer Raft |
| Canal | `rentchain` |
| Chaincode | `rentchain` (Go), politique d'approbation `AND('Org1MSP.peer','Org2MSP.peer')` |
| Véhicules | création, lecture, liste, mise à jour de l'état (`DISPONIBLE` / `EN_MAINTENANCE`) |
| Contrats | réservation avec contrôle des chevauchements, départ, retour (avec dommages ⇒ maintenance), annulation, lectures |
| Historique | historique complet d'un véhicule et d'un contrat (`GetHistoryForKey`) |
| Droits | écritures réservées à l'Agence, sauf `CancelContract` (Agence ou Client) ; toutes les lectures sont ouvertes aux deux |
| Tests unitaires | ✅ **exécutés et réussis** : 87 tests (123 avec les sous-tests), 0 échec, **couverture 88 %** du package `contract` (mocks faits main, sans réseau) |
| Dépendances | `go.mod` en **`go 1.23`** (sans ligne `toolchain`), versions épinglées pour rester compatibles avec le Go de Fabric 2.5 : `fabric-contract-api-go/v2 v2.2.0`, `fabric-chaincode-go/v2 v2.3.0`, `fabric-protos-go-apiv2 v0.3.7`, `grpc v1.70.0`, `protobuf v1.36.12` ; aucune dépendance n'exige plus que Go 1.23 ; `go mod verify` OK |

Référence complète des transactions (paramètres, droits, exemples) : **[CHAINCODE.md](CHAINCODE.md)**.

## 3. Ce qui est testé, et ce qui ne l'est pas encore

### Chaincode : testé ✅

Le chaincode a été compilé et testé sous Windows (Go 1.27.5, langage fixé à 1.23 par `go.mod`), sans Docker. `go vet` vérifie aussi qu'aucune API de la bibliothèque standard plus récente que Go 1.23 n'est utilisée.

```bash
cd chaincode/rentchain
go build ./...          # OK
go vet ./...            # OK
go test ./... -cover    # ok rentchain/contract — coverage: 88.0% of statements
```

Les 12 % non couverts sont des branches d'erreurs d'infrastructure difficiles à provoquer avec les mocks : échec de construction d'une clé composite, horodatage illisible, échec d'encodage JSON.

### Réseau : PAS encore testé

- [ ] **`start.sh` et `stop.sh`** n'ont jamais été exécutés. Points sensibles :
  - le téléchargement initial ;
  - les droits d'exécution des scripts.
- [ ] **Compilation dans `fabric-ccenv`.** Les dépendances ont été épinglées pour Go 1.23 (voir section 2). Il reste à confirmer, au premier déploiement, que l'image `fabric-ccenv` de Fabric 2.5 compile bien le chaincode.
  - ⚠️ Ne pas lancer `go get -u` : la commande remonterait les dépendances et la ligne `go`.
  - `go mod tidy` (lancé par `start.sh`) conserve les versions épinglées.
- [ ] **Scénario de bout en bout via la CLI** : voir la section « Scénario complet » de CHAINCODE.md.

## 4. Ce qui reste à faire (Partie 2)

### API Node.js (`application/`)

- Utiliser **Fabric Gateway** (`@hyperledger/fabric-gateway` + `@grpc/grpc-js`), pas l'ancien `fabric-network`.
- Identités : certificats et clés générés par le test-network, par exemple pour l'Agence :
  - `network/fabric-samples/test-network/organizations/peerOrganizations/org1.example.com/users/User1@org1.example.com/msp/` ;
  - Org2 de la même façon pour le Client.

  Ces fichiers sont régénérés à chaque `start.sh` et ignorés par git.
- Peers :
  - Org1 : `localhost:7051`, nom d'hôte TLS `peer0.org1.example.com` ;
  - Org2 : `localhost:9051`, nom d'hôte TLS `peer0.org2.example.com`.
- Écritures avec `submitTransaction`, lectures avec `evaluateTransaction`. Les arguments sont passés en chaînes, et les résultats sont du JSON (UTF-8) à parser.
- Endpoints REST, en reprenant les transactions de CHAINCODE.md :
  - véhicules ;
  - contrats (création, départ, retour, annulation) ;
  - historique.
- Remonter les messages d'erreur du chaincode, en français, au front.

### Interface web

- Espace **Agence** :
  - parc de véhicules ;
  - création de contrats ;
  - départ et retour ;
  - historique.
- Espace **Client** :
  - consultation des contrats ;
  - annulation d'une réservation ;
  - historique.

### Démo

- Préparer un jeu de données : quelques véhicules et contrats à différents statuts.
- Dérouler le scénario : réservation → refus d'un chevauchement → départ → retour avec dommages → véhicule en maintenance → historique consulté par le Client.
- Montrer qu'une écriture du Client autre que l'annulation est refusée (`accès refusé`).
