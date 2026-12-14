# Chaincode RentChain — référence des transactions

Chaincode Go `rentchain`, déployé sur le canal `rentchain`.
Code source : [`chaincode/rentchain/contract/`](../chaincode/rentchain/contract/).

> ✅ Tests unitaires réussis (98 tests, couverture 88,3 %). ⚠️ Le déploiement sur le réseau **n'a pas encore été testé**. Voir [PASSATION.md](PASSATION.md).

## Règles générales

- **Qui appelle ?** Le chaincode lit le MSP de l'identité qui soumet la transaction :
  - `Org1MSP` = **Agence** ;
  - `Org2MSP` = **Client**.
- **Approbation** : toute écriture doit être endossée par les peers d'Org1 **et** d'Org2 (`AND('Org1MSP.peer','Org2MSP.peer')`). Une écriture doit donc être envoyée aux deux peers.
- **Écriture ou lecture ?**
  - Écriture : `submitTransaction` (SDK) ou `peer chaincode invoke` (CLI).
  - Lecture : `evaluateTransaction` (SDK) ou `peer chaincode query` (CLI).
- **Dates** :
  - `dateDebut` et `dateFin` sont au format `AAAA-MM-JJ`, **bornes incluses** ;
  - les horodatages (`dateCreation`, `dateMiseAJour`, etc.) viennent de la transaction, au format RFC 3339 UTC (ex. `2026-12-09T10:00:00Z`).
- **Arguments** : en CLI, tous les arguments sont des chaînes. Les nombres s'écrivent donc `"12000"` ou `"150.5"`.
- **Identifiants** : ils sont fournis par l'appelant (`V1`, `C1`…). Les espaces en début et en fin sont supprimés.
- **Erreurs** : en français, par ex. `le véhicule V1 n'est pas disponible (état : LOUE)`.

## Résumé

| Transaction | Type | Agence (Org1) | Client (Org2) |
|---|---|:-:|:-:|
| `CreateVehicle` | écriture | ✅ | ❌ |
| `UpdateVehicleCondition` | écriture | ✅ | ❌ |
| `ReadVehicle`, `VehicleExists`, `GetAllVehicles` | lecture | ✅ | ✅ |
| `CreateContract` | écriture | ✅ | ❌ |
| `StartRental` | écriture | ✅ | ❌ |
| `ReturnVehicle` | écriture | ✅ | ❌ |
| `CancelContract` | écriture | ✅ | ✅ |
| `ValidateReturn`, `ContestReturn` | écriture | ❌ | ✅ |
| `ReadContract`, `ContractExists`, `GetAllContracts`, `GetContractsByVehicle` | lecture | ✅ | ✅ |
| `GetVehicleHistory`, `GetContractHistory` | lecture | ✅ | ✅ |

## Cycle de vie

```
Véhicule :  DISPONIBLE ──StartRental──► LOUE ──ReturnVehicle──► DISPONIBLE
                 ▲                                  └─(dommages)─► EN_MAINTENANCE
                 └──────── UpdateVehicleCondition ◄─────────────────────┘

Contrat :   RESERVE ──StartRental──► EN_COURS ──ReturnVehicle──► TERMINE ──ValidateReturn──► avis VALIDE
               └──CancelContract──► ANNULE                              └──ContestReturn───► avis CONTESTE
```

## Modèles de données

### Vehicle

```json
{
  "id": "V1",
  "immatriculation": "12345-A-6",
  "marque": "Dacia",
  "modele": "Logan",
  "kilometrage": 12000,
  "etat": "DISPONIBLE",
  "descriptionEtat": "Bon état",
  "dateMiseAJour": "2026-12-09T10:00:00Z"
}
```

`etat` vaut `DISPONIBLE`, `LOUE` ou `EN_MAINTENANCE`.

### RentalContract

```json
{
  "id": "C1",
  "vehicleId": "V1",
  "clientId": "CLI-1001",
  "dateDebut": "2026-12-10",
  "dateFin": "2026-12-15",
  "prix": 1500.5,
  "caution": 5000,
  "statut": "RESERVE",
  "kilometrageDepart": 0,
  "etatDepart": "",
  "kilometrageRetour": 0,
  "etatRetour": "",
  "dommages": "",
  "validationClient": "",
  "motifContestation": "",
  "dateValidationClient": "",
  "dateCreation": "2026-12-09T10:00:00Z",
  "dateDepart": "",
  "dateRetour": "",
  "dateAnnulation": "",
  "dateMiseAJour": "2026-12-09T10:00:00Z"
}
```

- `statut` vaut `RESERVE`, `EN_COURS`, `TERMINE` ou `ANNULE`.
- Les champs de départ, de retour et d'annulation restent vides ou à 0 tant que l'étape n'a pas eu lieu.
- `clientId` est un simple identifiant métier : il n'est pas lié à un certificat.
- `validationClient` vaut `""` tant que le Client ne s'est pas prononcé sur la restitution, puis `VALIDE` ou `CONTESTE`.

### Entrée d'historique

```json
{ "txId": "a1b2…", "date": "2026-12-09T10:00:00Z", "isDelete": false, "value": { … } }
```

`value` contient le véhicule ou le contrat tel qu'il était après cette transaction. Elle est absente si `isDelete` vaut `true`.

## Préparer la CLI (exemples)

Les exemples utilisent le CLI `peer`, depuis `network/fabric-samples/test-network`, une fois le réseau démarré :

```bash
cd network/fabric-samples/test-network
export PATH=${PWD}/../bin:$PATH FABRIC_CFG_PATH=${PWD}/../config/ CORE_PEER_TLS_ENABLED=true
ORG1=${PWD}/organizations/peerOrganizations/org1.example.com
ORG2=${PWD}/organizations/peerOrganizations/org2.example.com
ORDERER_CA=${PWD}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem

# Agir en tant qu'Agence (Org1)
agence() {
  export CORE_PEER_LOCALMSPID=Org1MSP CORE_PEER_ADDRESS=localhost:7051
  export CORE_PEER_TLS_ROOTCERT_FILE=$ORG1/peers/peer0.org1.example.com/tls/ca.crt
  export CORE_PEER_MSPCONFIGPATH=$ORG1/users/Admin@org1.example.com/msp
}
# Agir en tant que Client (Org2)
client() {
  export CORE_PEER_LOCALMSPID=Org2MSP CORE_PEER_ADDRESS=localhost:9051
  export CORE_PEER_TLS_ROOTCERT_FILE=$ORG2/peers/peer0.org2.example.com/tls/ca.crt
  export CORE_PEER_MSPCONFIGPATH=$ORG2/users/Admin@org2.example.com/msp
}
# Écriture : envoyée aux deux peers (politique Org1 ET Org2)
invoke() {
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
    --tls --cafile "$ORDERER_CA" -C rentchain -n rentchain --waitForEvent \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$ORG1/peers/peer0.org1.example.com/tls/ca.crt" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$ORG2/peers/peer0.org2.example.com/tls/ca.crt" \
    -c "$1"
}
# Lecture
query() { peer chaincode query -C rentchain -n rentchain -c "$1"; }

agence
```

## Véhicules

### CreateVehicle — Agence

Enregistre un véhicule à l'état `DISPONIBLE`.

| Paramètre | Type | Règle |
|---|---|---|
| `id` | string | obligatoire, unique |
| `immatriculation` | string | obligatoire |
| `marque` | string | obligatoire |
| `modele` | string | obligatoire |
| `kilometrage` | int | ≥ 0 |
| `descriptionEtat` | string | facultatif |

```bash
invoke '{"function":"CreateVehicle","Args":["V1","12345-A-6","Dacia","Logan","12000","Bon état"]}'
```

### UpdateVehicleCondition — Agence

Modifie l'état, la description et le kilométrage d'un véhicule.

| Paramètre | Type | Règle |
|---|---|---|
| `id` | string | véhicule existant, **pas en cours de location** |
| `etat` | string | `DISPONIBLE` ou `EN_MAINTENANCE` uniquement (`LOUE` est réservé à `StartRental`) |
| `descriptionEtat` | string | facultatif |
| `kilometrage` | int | ≥ kilométrage enregistré |

```bash
invoke '{"function":"UpdateVehicleCondition","Args":["V1","EN_MAINTENANCE","Vidange","12500"]}'
```

### ReadVehicle / VehicleExists — Agence, Client

- `ReadVehicle(id)` renvoie un `Vehicle`, ou une erreur si le véhicule n'existe pas.
- `VehicleExists(id)` renvoie `true` ou `false`.

```bash
query '{"function":"ReadVehicle","Args":["V1"]}'
query '{"function":"VehicleExists","Args":["V1"]}'
```

### GetAllVehicles — Agence, Client

Renvoie tous les véhicules (`[]` s'il n'y en a aucun).

```bash
query '{"function":"GetAllVehicles","Args":[]}'
```

## Contrats de location

### CreateContract — Agence

Crée une réservation au statut `RESERVE`. L'état du véhicule ne change pas.

| Paramètre | Type | Règle |
|---|---|---|
| `id` | string | obligatoire, unique |
| `vehicleId` | string | véhicule existant **et `DISPONIBLE`** |
| `clientId` | string | obligatoire |
| `dateDebut` | string | `AAAA-MM-JJ`, pas avant la date de la transaction |
| `dateFin` | string | `AAAA-MM-JJ`, ≥ `dateDebut` |
| `prix` | float | > 0, en dirhams (MAD) |
| `caution` | float | ≥ 0, en dirhams (MAD) |

La transaction est refusée si la période chevauche un contrat `RESERVE` ou `EN_COURS` du même véhicule. Les bornes sont incluses : une location qui finit le 15 bloque une réservation qui commence le 15.

```bash
invoke '{"function":"CreateContract","Args":["C1","V1","CLI-1001","2026-12-10","2026-12-15","1500.5","5000"]}'
```

### StartRental — Agence

Remise du véhicule au client. Le contrat passe `EN_COURS` et le véhicule `LOUE`. Le kilométrage et l'état du véhicule sont mis à jour.

| Paramètre | Type | Règle |
|---|---|---|
| `contractId` | string | contrat `RESERVE` |
| `kilometrageDepart` | int | ≥ kilométrage du véhicule |
| `etatDepart` | string | obligatoire |

Conditions supplémentaires :
- la date de la transaction doit être comprise entre `dateDebut` et `dateFin` ;
- le véhicule doit être `DISPONIBLE`.

```bash
invoke '{"function":"StartRental","Args":["C1","12100","Propre, plein fait"]}'
```

### ReturnVehicle — Agence

Restitution. Le contrat passe `TERMINE`. Le véhicule redevient `DISPONIBLE`, ou passe `EN_MAINTENANCE` si `dommages` n'est pas vide.

| Paramètre | Type | Règle |
|---|---|---|
| `contractId` | string | contrat `EN_COURS` |
| `kilometrageRetour` | int | ≥ kilométrage de départ |
| `etatRetour` | string | obligatoire |
| `dommages` | string | facultatif ; non vide ⇒ véhicule `EN_MAINTENANCE` |

```bash
invoke '{"function":"ReturnVehicle","Args":["C1","12650","Propre",""]}'
invoke '{"function":"ReturnVehicle","Args":["C2","8400","Rayure","Pare-choc arrière rayé"]}'
```

### CancelContract — Agence, Client

Annule un contrat. Possible **uniquement** si son statut est `RESERVE`. Le contrat passe `ANNULE`, le véhicule n'est pas modifié, et la période redevient réservable.

| Paramètre | Type |
|---|---|
| `contractId` | string |

```bash
client
invoke '{"function":"CancelContract","Args":["C1"]}'
agence
```

### ValidateReturn — Client

Le Client valide l'état du véhicule constaté par l'Agence à la restitution.

| Paramètre | Type | Règle |
|---|---|---|
| `contractId` | string | contrat `TERMINE`, avis du Client pas encore donné |

L'avis est **définitif** : une fois donné, ni `ValidateReturn` ni `ContestReturn` ne sont plus acceptés. Le véhicule n'est pas modifié.

```bash
client
invoke '{"function":"ValidateReturn","Args":["C1"]}'
```

### ContestReturn — Client

Le Client conteste l'état constaté à la restitution.

| Paramètre | Type | Règle |
|---|---|---|
| `contractId` | string | contrat `TERMINE`, avis du Client pas encore donné |
| `motif` | string | obligatoire |

L'avis est définitif. Le véhicule n'est pas modifié : la contestation est tracée dans le contrat et dans son historique, pour que l'Agence la traite.

```bash
client
invoke '{"function":"ContestReturn","Args":["C2","La rayure était présente au départ"]}'
```

### ReadContract / ContractExists — Agence, Client

```bash
query '{"function":"ReadContract","Args":["C1"]}'
query '{"function":"ContractExists","Args":["C1"]}'
```

### GetAllContracts — Agence, Client

Renvoie tous les contrats, tous statuts confondus.

```bash
query '{"function":"GetAllContracts","Args":[]}'
```

### GetContractsByVehicle — Agence, Client

Renvoie les contrats d'un véhicule, tous statuts confondus. Erreur si le véhicule n'existe pas.

```bash
query '{"function":"GetContractsByVehicle","Args":["V1"]}'
```

## Historique

Les deux transactions renvoient la liste des versions, de la plus ancienne à la plus récente. Elles renvoient une erreur si l'identifiant n'a aucun historique.

Seuls l'Agence et le Client peuvent les appeler (le MSP est contrôlé). La base d'historique doit être active sur les peers, ce qui est le cas par défaut dans le test-network.

### GetVehicleHistory — Agence, Client

```bash
query '{"function":"GetVehicleHistory","Args":["V1"]}'
```

### GetContractHistory — Agence, Client

```bash
query '{"function":"GetContractHistory","Args":["C1"]}'
```

## Scénario complet

```bash
agence
invoke '{"function":"CreateVehicle","Args":["V1","12345-A-6","Dacia","Logan","12000","Bon état"]}'
invoke '{"function":"CreateContract","Args":["C1","V1","CLI-1001","<aujourd hui>","<dans 5 jours>","1500","5000"]}'
invoke '{"function":"StartRental","Args":["C1","12010","Propre"]}'
invoke '{"function":"ReturnVehicle","Args":["C1","12480","Propre",""]}'
client
query  '{"function":"GetContractHistory","Args":["C1"]}'
```

Remplacer `<aujourd hui>` et `<dans 5 jours>` par des dates `AAAA-MM-JJ`. `StartRental` n'est accepté qu'entre `dateDebut` et `dateFin`.
