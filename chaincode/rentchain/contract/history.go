package contract

import (
	"encoding/json"
	"fmt"
	"sort"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
)

// VehicleHistoryEntry est une version d'un véhicule dans le registre.
// Value est absente (nil) pour une entrée de suppression (IsDelete).
type VehicleHistoryEntry struct {
	TxID     string   `json:"txId"`
	Date     string   `json:"date"` // horodatage de la transaction, RFC 3339 (UTC)
	IsDelete bool     `json:"isDelete"`
	Value    *Vehicle `json:"value,omitempty" metadata:",optional"`
}

// ContractHistoryEntry est une version d'un contrat de location dans le registre.
// Value est absente (nil) pour une entrée de suppression (IsDelete).
type ContractHistoryEntry struct {
	TxID     string          `json:"txId"`
	Date     string          `json:"date"` // horodatage de la transaction, RFC 3339 (UTC)
	IsDelete bool            `json:"isDelete"`
	Value    *RentalContract `json:"value,omitempty" metadata:",optional"`
}

// historyDate formate l'horodatage d'une entrée d'historique (vide s'il est absent).
func historyDate(km *queryresult.KeyModification) string {
	if km.GetTimestamp() == nil {
		return ""
	}
	return km.GetTimestamp().AsTime().UTC().Format(time.RFC3339)
}

// historyTime renvoie l'horodatage d'une modification (zéro s'il est absent).
func historyTime(km *queryresult.KeyModification) time.Time {
	if km.GetTimestamp() == nil {
		return time.Time{}
	}
	return km.GetTimestamp().AsTime()
}

// forEachHistory parcourt l'historique d'une clé, du plus ancien au plus
// récent, et appelle fn pour chaque modification. Fabric 2.x renvoie
// l'historique du plus récent au plus ancien : les modifications sont donc
// triées par horodatage de transaction (tri stable, identique sur tous les
// peers). label (ex. « du véhicule V1 ») sert aux messages d'erreur. Renvoie
// une erreur si la clé n'a aucun historique (objet jamais enregistré).
func forEachHistory(ctx contractapi.TransactionContextInterface, key, label string,
	fn func(km *queryresult.KeyModification) error) error {

	it, err := ctx.GetStub().GetHistoryForKey(key)
	if err != nil {
		return fmt.Errorf("impossible de lire l'historique %s : %v", label, err)
	}
	defer it.Close()

	var mods []*queryresult.KeyModification
	for it.HasNext() {
		km, err := it.Next()
		if err != nil {
			return fmt.Errorf("erreur pendant le parcours de l'historique %s : %v", label, err)
		}
		mods = append(mods, km)
	}
	if len(mods) == 0 {
		return fmt.Errorf("aucun historique %s : identifiant inconnu", label)
	}

	// Retour à l'ordre chronologique de Fabric (utile si deux transactions ont
	// le même horodatage), puis tri par horodatage pour ne pas en dépendre.
	for i, j := 0, len(mods)-1; i < j; i, j = i+1, j-1 {
		mods[i], mods[j] = mods[j], mods[i]
	}
	sort.SliceStable(mods, func(i, j int) bool {
		return historyTime(mods[i]).Before(historyTime(mods[j]))
	})
	for _, km := range mods {
		if err := fn(km); err != nil {
			return err
		}
	}
	return nil
}

// GetVehicleHistory renvoie toutes les versions d'un véhicule, de la plus
// ancienne à la plus récente. Accessible à l'Agence et au Client.
func (s *SmartContract) GetVehicleHistory(ctx contractapi.TransactionContextInterface, vehicleID string) ([]*VehicleHistoryEntry, error) {
	if err := requireMember(ctx); err != nil {
		return nil, err
	}
	vehicleID, err := requireNonEmpty("vehicleId", vehicleID)
	if err != nil {
		return nil, err
	}
	key, err := vehicleKey(ctx, vehicleID)
	if err != nil {
		return nil, err
	}

	entries := []*VehicleHistoryEntry{}
	err = forEachHistory(ctx, key, "du véhicule "+vehicleID, func(km *queryresult.KeyModification) error {
		entry := &VehicleHistoryEntry{TxID: km.GetTxId(), Date: historyDate(km), IsDelete: km.GetIsDelete()}
		if !km.GetIsDelete() {
			var v Vehicle
			if err := json.Unmarshal(km.GetValue(), &v); err != nil {
				return fmt.Errorf("version illisible du véhicule %s (transaction %s) : %v", vehicleID, km.GetTxId(), err)
			}
			entry.Value = &v
		}
		entries = append(entries, entry)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return entries, nil
}

// GetContractHistory renvoie toutes les versions d'un contrat de location, de
// la plus ancienne à la plus récente. Accessible à l'Agence et au Client.
func (s *SmartContract) GetContractHistory(ctx contractapi.TransactionContextInterface, contractID string) ([]*ContractHistoryEntry, error) {
	if err := requireMember(ctx); err != nil {
		return nil, err
	}
	contractID, err := requireNonEmpty("contractId", contractID)
	if err != nil {
		return nil, err
	}
	key, err := contractKey(ctx, contractID)
	if err != nil {
		return nil, err
	}

	entries := []*ContractHistoryEntry{}
	err = forEachHistory(ctx, key, "du contrat "+contractID, func(km *queryresult.KeyModification) error {
		entry := &ContractHistoryEntry{TxID: km.GetTxId(), Date: historyDate(km), IsDelete: km.GetIsDelete()}
		if !km.GetIsDelete() {
			var c RentalContract
			if err := json.Unmarshal(km.GetValue(), &c); err != nil {
				return fmt.Errorf("version illisible du contrat %s (transaction %s) : %v", contractID, km.GetTxId(), err)
			}
			entry.Value = &c
		}
		entries = append(entries, entry)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return entries, nil
}
