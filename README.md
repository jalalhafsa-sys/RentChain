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
