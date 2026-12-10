// Point d'entrée du chaincode RentChain.
package main

import (
	"log"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"rentchain/contract"
)

func main() {
	chaincode, err := contractapi.NewChaincode(&contract.SmartContract{})
	if err != nil {
		log.Panicf("erreur lors de la création du chaincode RentChain : %v", err)
	}

	if err := chaincode.Start(); err != nil {
		log.Panicf("erreur lors du démarrage du chaincode RentChain : %v", err)
	}
}
