// Package contract contient la logique métier du chaincode RentChain.
package contract

import (
	"fmt"
	"strings"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Identifiants MSP des organisations du canal.
const (
	AgencyMSP = "Org1MSP" // Agence (Org1)
	ClientMSP = "Org2MSP" // Client (Org2)
)

// SmartContract regroupe les transactions du chaincode RentChain.
type SmartContract struct {
	contractapi.Contract
}

// requireAgency vérifie que l'appelant appartient à l'Agence (Org1MSP).
func requireAgency(ctx contractapi.TransactionContextInterface) error {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("impossible d'identifier l'organisation de l'appelant : %v", err)
	}
	if mspID != AgencyMSP {
		return fmt.Errorf("accès refusé : seule l'Agence (%s) peut effectuer cette opération (appelant : %s)", AgencyMSP, mspID)
	}
	return nil
}

// requireClient vérifie que l'appelant appartient au Client (Org2MSP).
func requireClient(ctx contractapi.TransactionContextInterface) error {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("impossible d'identifier l'organisation de l'appelant : %v", err)
	}
	if mspID != ClientMSP {
		return fmt.Errorf("accès refusé : seul le Client (%s) peut effectuer cette opération (appelant : %s)", ClientMSP, mspID)
	}
	return nil
}

// requireMember vérifie que l'appelant appartient à l'Agence ou au Client.
func requireMember(ctx contractapi.TransactionContextInterface) error {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("impossible d'identifier l'organisation de l'appelant : %v", err)
	}
	if mspID != AgencyMSP && mspID != ClientMSP {
		return fmt.Errorf("accès refusé : opération réservée à l'Agence (%s) et au Client (%s) (appelant : %s)",
			AgencyMSP, ClientMSP, mspID)
	}
	return nil
}

// txTimestamp renvoie l'horodatage de la transaction au format RFC 3339 (UTC).
// On utilise l'horodatage de la transaction et non l'heure locale : tous les
// peers doivent calculer la même valeur, sinon les endorsements divergent.
func txTimestamp(ctx contractapi.TransactionContextInterface) (string, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", fmt.Errorf("impossible de lire l'horodatage de la transaction : %v", err)
	}
	return ts.AsTime().UTC().Format(time.RFC3339), nil
}

// requireNonEmpty renvoie la valeur sans espaces superflus, ou une erreur si elle est vide.
func requireNonEmpty(field, value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", fmt.Errorf("le champ « %s » est obligatoire", field)
	}
	return value, nil
}
