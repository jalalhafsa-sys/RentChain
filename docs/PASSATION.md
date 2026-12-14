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
| Avis du client | `ValidateReturn` / `ContestReturn` (Client uniquement, contrat TERMINE, avis définitif), ajoutés sans modifier les transactions existantes |
| Tests unitaires | ✅ **exécutés et réussis** : 98 tests, 0 échec, **couverture 88,3 %** du package `contract` (mocks faits main, sans réseau) |
| Application | API Express + Fabric Gateway, connexion par mot de passe (bcrypt, session côté serveur), interface web, données de démo et `start-demo.sh` dans `application/` (voir README) |
| Dépendances | `go.mod` en **`go 1.23`** (sans ligne `toolchain`), versions épinglées pour rester compatibles avec le Go de Fabric 2.5 : `fabric-contract-api-go/v2 v2.2.0`, `fabric-chaincode-go/v2 v2.3.0`, `fabric-protos-go-apiv2 v0.3.7`, `grpc v1.70.0`, `protobuf v1.36.12` ; aucune dépendance n'exige plus que Go 1.23 ; `go mod verify` OK |

Référence complète des transactions (paramètres, droits, exemples) : **[CHAINCODE.md](CHAINCODE.md)**.

## 3. Ce qui est testé, et ce qui ne l'est pas encore

### Chaincode : testé ✅

Le chaincode a été compilé et testé sous Windows (Go 1.27.5, langage fixé à 1.23 par `go.mod`), sans Docker. `go vet` vérifie aussi qu'aucune API de la bibliothèque standard plus récente que Go 1.23 n'est utilisée.

```bash
cd chaincode/rentchain
go build ./...          # OK
go vet ./...            # OK
go test ./... -cover    # ok rentchain/contract — coverage: 88.3% of statements
```

Les 11,7 % non couverts sont des branches d'erreurs d'infrastructure difficiles à provoquer avec les mocks : échec de construction d'une clé composite, horodatage illisible, échec d'encodage JSON.

### Réseau : testé le 12/12/2026 ✅

- `start-demo.sh --reset` démarre le réseau, déploie le chaincode, pré-remplit les données (29 transactions) et lance l'application sur http://localhost:3000.
- `npm run smoke` : véhicule, contrat, chevauchement refusé, départ, restitution avec dommages, contestation par le Client et historique. Tout est validé sur le réseau réel.
- 14/12/2026 : `npm run smoke` passe maintenant **par l'API et la connexion** (15 étapes). Il vérifie le `401` sans session, l'en-tête `X-Role` ignoré, le mauvais mot de passe, le `403` de la cliente sur les routes de l'agence, le parcours complet et la déconnexion.
- L'image `fabric-ccenv:2.5.10` embarque **Go 1.23.1** : épingler `go 1.23` était indispensable.
- Corrections apportées pendant ces essais :
  - Fabric renvoie l'historique **du plus récent au plus ancien**. Le chaincode le trie maintenant par horodatage, et le mock reproduit cet ordre ;
  - le contrôle de version de `start.sh` refusait `v2.5.10` à cause du « v » ;
  - `stop.sh` continue maintenant même si le conteneur `busybox` de nettoyage ne peut pas être téléchargé. Sous WSL, l'assistant d'identifiants de Docker Desktop échoue par intermittence.

### Anciennes réserves (vérifiées le 12/12/2026)

- [x] **`start.sh` et `stop.sh`** n'avaient jamais été exécutés. Points sensibles :
  - le téléchargement initial ;
  - les droits d'exécution des scripts.
- [x] **Compilation dans `fabric-ccenv`.** Les dépendances ont été épinglées pour Go 1.23 (voir section 2). Il reste à confirmer, au premier déploiement, que l'image `fabric-ccenv` de Fabric 2.5 compile bien le chaincode.
  - ⚠️ Ne pas lancer `go get -u` : la commande remonterait les dépendances et la ligne `go`.
  - `go mod tidy` (lancé par `start.sh`) conserve les versions épinglées.
- [x] **Scénario de bout en bout** : `cd application && npm run smoke`, ou la CLI (section « Scénario complet » de CHAINCODE.md).
- [x] **Application** : `./start-demo.sh`, puis parcours complet dans le navigateur (Agence et Client).

## 4. Application et démo

### Ce qui est écrit

- **API** (`application/src`) : Express et Fabric Gateway, une route par transaction (liste dans le README).
  - Identités : `User1` d'Org1 pour l'Agence et `User1` d'Org2 pour le Client, lues dans les certificats du test-network. Ils sont régénérés à chaque `start.sh`.
  - Peers : `localhost:7051` (Org1) et `localhost:9051` (Org2). L'endossement par Org1 **et** Org2 est géré par le peer Gateway.
  - **Connexion** : deux comptes, `rentagency.agence` (Agence, Org1) et `hafsa.jalal` (Client, Org2). Ils sont définis dans `application/config/users.json`, avec des mots de passe hachés bcrypt (mots de passe de démo dans le README).
  - Le rôle et l'identité Fabric viennent **uniquement de la session** (express-session, cookie `httpOnly`). L'en-tête `X-Role` n'est plus lu.
  - Sans session, l'API répond `401`. La cliente reçoit `403` sur les routes réservées à l'agence et sur les contrats qui ne sont pas les siens.
- **Interface** (`application/web`) : HTML, CSS et modules JS natifs, sans compilation. La police Inter et les icônes Lucide sont servies en local, donc la démo fonctionne hors ligne.
- **Données de démo** (`npm run seed`, 27 transactions) :
  - agence Rent Agency à Casablanca et une cliente unique, Hafsa Jalal (`CLI-1001`) ;
  - 8 véhicules courants au Maroc, avec des plaques marocaines (`12345-A-6`), et 8 contrats dans tous les statuts, montants en MAD ;
  - une restitution en attente d'avis (CT-2026-0002) ;
  - une restitution contestée et une restitution validée ;
  - un véhicule en maintenance.

### Scénario de démo conseillé

1. Se connecter en **`rentagency.agence`**. Tableau de bord : état du parc et actions requises.
2. **Contrats**, Nouveau contrat : réserver V-005 sur une période qui chevauche CT-2026-0005. Le refus du chaincode s'affiche.
3. **Restitutions** : clôturer CT-2026-0001 avec des dommages. Le véhicule passe En maintenance.
4. **Déconnexion**, puis connexion en **`hafsa.jalal`** : valider ou contester la restitution de CT-2026-0002.
5. **Historique du véhicule** : chaque version, avec son identifiant de transaction.

### Ce qui reste à faire

- Recharger le registre avec `./start-demo.sh --reset`, pour remplacer les anciennes données de démo par les nouvelles (Rent Agency, Hafsa Jalal).
- Hors démo : traitement des contestations par l'Agence.
