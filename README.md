# RentChain

Application de gestion décentralisée des locations de véhicules, basée sur **Hyperledger Fabric**. Elle est présentée sous le nom de l'agence **Rent Agency**, à Casablanca.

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

Puis ouvrir **http://localhost:3000** et se connecter avec l'un des deux comptes de démo :

| Compte | Mot de passe | Rôle | Identité Fabric |
|---|---|---|---|
| `rentagency.agence` | `agence@2027` | Agence Rent Agency (Casablanca) | `User1` d'Org1 (`Org1MSP`) |
| `hafsa.jalal` | `hafsa@2027` | Cliente Hafsa Jalal (`CLI-1001`) | `User1` d'Org2 (`Org2MSP`) |

Ces mots de passe sont des mots de passe **de démonstration**. Ils ne sont stockés que sous forme de hash bcrypt (voir [Connexion](#connexion)).

- `Ctrl+C` arrête l'API et l'interface ; le réseau continue de tourner.
- `./network/stop.sh` arrête et nettoie le réseau.

> ✅ Testé sur le réseau réel le 12/12/2026 : déploiement du chaincode, données de démo et API appelée depuis Windows. Le 14/12/2026, la vérification de bout en bout (`npm run smoke`, 15 étapes) a été rejouée à travers la connexion. Le chaincode passe aussi 98 tests unitaires. Voir [docs/PASSATION.md](docs/PASSATION.md).

## Architecture

| Élément        | Description |
|----------------|-------------|
| **Org1**       | Agence de location : véhicules, contrats, départs et restitutions |
| **Org2**       | Client : consulte ses contrats, annule une réservation, valide ou conteste une restitution |
| **Canal**      | `rentchain`, partagé par Org1 et Org2 |
| **Chaincode**  | `rentchain` en Go ; toute écriture est endossée par Org1 **et** Org2 |
| **API**        | Node.js, Express et Fabric Gateway (`application/`), protégée par une session |
| **Interface**  | HTML, CSS et JavaScript sans framework, servie par l'API |

```
 Navigateur ──► API Node.js (Express) ──► Fabric Gateway ──► Peers Org1 / Org2 ──► Chaincode Go
   :3000       cookie de session (httpOnly)   identité Org1 ou Org2       canal "rentchain"
```

## Structure des dossiers

```
RentChain/
├── start-demo.sh             # Lance toute la démo en une commande
├── network/                  # start.sh / stop.sh (test-network Fabric 2.5)
├── chaincode/rentchain/      # Chaincode Go et tests unitaires
├── application/
│   ├── server.js             # Serveur Express : /api + interface web
│   ├── config/users.json     # Comptes (mots de passe hachés bcrypt)
│   ├── src/                  # Application Express, sessions, Fabric Gateway, routes REST, annuaire clients
│   ├── scripts/seed.js       # Données de démo
│   ├── scripts/smoke.js      # Vérification de bout en bout, à travers l'API et la connexion
│   ├── scripts/hash-password.js  # Calcul du hash bcrypt d'un mot de passe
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
| Connexion (bcrypt, session côté serveur) | ✅ 401 sans session, 403 pour la cliente sur les routes de l'agence, vérifiées par `npm run smoke` |
| Interface web (`application/web`) | ✅ servie par l'API, avec page de connexion et déconnexion |
| Données de démo et `start-demo.sh` | ✅ agence Rent Agency, cliente Hafsa Jalal, 27 transactions (à recharger avec `--reset`) |

## Connexion

- La page de connexion demande un identifiant et un mot de passe. Il n'existe que deux comptes, définis dans [application/config/users.json](application/config/users.json). Ce fichier ne contient que des **hashes bcrypt**, jamais de mot de passe en clair.
- Pour changer un mot de passe, lancer `node scripts/hash-password.js "<nouveau mot de passe>"` dans `application/`, puis copier le hash dans `users.json`.
- À la connexion, le serveur ouvre une **session** (express-session, cookie `rentchain.sid` en `httpOnly` et `SameSite=Strict`). La session expire après 8 h d'inactivité. Le bouton **Déconnexion** la ferme.
- Le rôle (agence ou client) et l'identité Fabric (Org1 ou Org2) viennent **uniquement de la session**. L'en-tête `X-Role` n'est plus lu.
- Sans session, toute route de l'API répond `401`, sauf `POST /api/auth/login`. La cliente reçoit `403` sur les routes réservées à l'agence, et sur les contrats qui ne sont pas les siens.
- Après 10 échecs de connexion depuis une même adresse, les tentatives sont bloquées pendant 15 minutes.
- Variables facultatives :
  - `SESSION_SECRET` fixe le secret de signature du cookie. Sans elle, un secret aléatoire est tiré au démarrage, et il faut se reconnecter après chaque redémarrage de l'API.
  - `COOKIE_SECURE=true` est à utiliser derrière HTTPS.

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
| Mes contrats | Contrats de la cliente, annulation d'une réservation, **validation ou contestation** de l'état à la restitution |
| Historique du véhicule | Historique des véhicules loués par le client |

Les noms des clients ne sont pas inscrits dans la blockchain, car ce sont des données personnelles. Le registre ne contient que l'identifiant (`CLI-1001` pour Hafsa Jalal), et l'annuaire est dans `application/src/clients.js`.

**Données de démo** : l'agence Rent Agency à Casablanca et une cliente unique, Hafsa Jalal. Le parc compte 8 véhicules courants au Maroc (Dacia Logan, Sandero et Duster, Renault Clio, Peugeot 208, Hyundai Accent, Kia Picanto, Fiat Tipo), avec des plaques marocaines (`12345-A-6`). Les trajets passent par Casablanca, Rabat, Marrakech, Tanger, Fès, Agadir et Essaouira, et les montants sont en dirhams (MAD).

## API REST

Toutes les routes sont sous `/api` et exigent une session, sauf la connexion. L'identité Fabric utilisée (Org1 ou Org2) est celle du compte connecté.

| Méthode | Route | Transaction | Accès |
|---|---|---|---|
| POST | `/auth/login` (`{username, password}`), `/auth/logout` | ouverture et fermeture de la session | sans session |
| GET | `/auth/me` | compte connecté | les deux |
| GET | `/vehicles`, `/vehicles/:id`, `/vehicles/:id/exists` | `GetAllVehicles`, `ReadVehicle`, `VehicleExists` | les deux |
| GET | `/vehicles/:id/history`, `/vehicles/:id/contracts` | `GetVehicleHistory`, `GetContractsByVehicle` | les deux (la cliente ne voit que ses contrats) |
| POST | `/vehicles` | `CreateVehicle` | agence |
| PUT | `/vehicles/:id/condition` | `UpdateVehicleCondition` | agence |
| GET | `/contracts`, `/contracts/:id`, `/contracts/:id/exists`, `/contracts/:id/history` | `GetAllContracts`, `ReadContract`, `ContractExists`, `GetContractHistory` | les deux (la cliente ne voit que ses contrats) |
| POST | `/contracts` | `CreateContract` | agence |
| POST | `/contracts/:id/start`, `/return` | `StartRental`, `ReturnVehicle` | agence |
| POST | `/contracts/:id/cancel` | `CancelContract` | agence, ou cliente sur ses contrats |
| POST | `/contracts/:id/validate`, `/contest` | `ValidateReturn`, `ContestReturn` | cliente, sur ses contrats |
| GET | `/clients`, `/health` | annuaire hors blockchain, état de la connexion | les deux |

Codes d'accès : `401` sans session, `403` si le rôle ne permet pas l'opération. Les erreurs métier du chaincode sont renvoyées en `400` avec leur message en français. Exemple : `{"error":"le véhicule V-001 n'est pas disponible (état : LOUE)"}`.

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
cd application && npm run smoke          # vérification de bout en bout (API + connexion) sur le réseau
cd chaincode/rentchain && go test ./... -cover
```

Si les scripts ne sont pas exécutables : `chmod +x start-demo.sh network/*.sh`.

## Organisation du travail

- **Partie 1, Blockchain** (Hafsa JALAL) : réseau Fabric, canal `rentchain`, chaincode Go.
- **Partie 2, Application** : API Node.js et interface web, dans `application/`.
