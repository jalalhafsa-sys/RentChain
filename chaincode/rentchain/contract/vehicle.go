package contract

import (
	"encoding/json"
	"fmt"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// États possibles d'un véhicule.
const (
	StatusAvailable   = "DISPONIBLE"
	StatusRented      = "LOUE"
	StatusMaintenance = "EN_MAINTENANCE"
)

// vehicleObjectType préfixe les clés des véhicules dans le world state
// (clé composite), pour les séparer des futurs contrats et restitutions.
const vehicleObjectType = "vehicle"

// Vehicle représente un véhicule de l'agence.
type Vehicle struct {
	ID              string `json:"id"`
	Immatriculation string `json:"immatriculation"`
	Marque          string `json:"marque"`
	Modele          string `json:"modele"`
	Kilometrage     int    `json:"kilometrage"`
	Etat            string `json:"etat"`
	DescriptionEtat string `json:"descriptionEtat"`
	DateMiseAJour   string `json:"dateMiseAJour"`
}

// isManualStatus indique si l'état peut être fixé directement par
// UpdateVehicleCondition. L'état LOUE est réservé aux contrats (StartRental).
func isManualStatus(status string) bool {
	switch status {
	case StatusAvailable, StatusMaintenance:
		return true
	}
	return false
}

func vehicleKey(ctx contractapi.TransactionContextInterface, id string) (string, error) {
	key, err := ctx.GetStub().CreateCompositeKey(vehicleObjectType, []string{id})
	if err != nil {
		return "", fmt.Errorf("impossible de construire la clé du véhicule %s : %v", id, err)
	}
	return key, nil
}

func putVehicle(ctx contractapi.TransactionContextInterface, key string, v *Vehicle) error {
	data, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("impossible d'encoder le véhicule %s : %v", v.ID, err)
	}
	if err := ctx.GetStub().PutState(key, data); err != nil {
		return fmt.Errorf("impossible d'enregistrer le véhicule %s : %v", v.ID, err)
	}
	return nil
}

// CreateVehicle enregistre un nouveau véhicule, à l'état DISPONIBLE.
// Réservé à l'Agence ; refuse un identifiant déjà utilisé.
func (s *SmartContract) CreateVehicle(ctx contractapi.TransactionContextInterface,
	id, immatriculation, marque, modele string, kilometrage int, descriptionEtat string) error {

	if err := requireAgency(ctx); err != nil {
		return err
	}

	var err error
	if id, err = requireNonEmpty("id", id); err != nil {
		return err
	}
	if immatriculation, err = requireNonEmpty("immatriculation", immatriculation); err != nil {
		return err
	}
	if marque, err = requireNonEmpty("marque", marque); err != nil {
		return err
	}
	if modele, err = requireNonEmpty("modèle", modele); err != nil {
		return err
	}
	if kilometrage < 0 {
		return fmt.Errorf("le kilométrage ne peut pas être négatif (%d)", kilometrage)
	}

	exists, err := s.VehicleExists(ctx, id)
	if err != nil {
		return err
	}
	if exists {
		return fmt.Errorf("le véhicule %s existe déjà", id)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}
	key, err := vehicleKey(ctx, id)
	if err != nil {
		return err
	}

	return putVehicle(ctx, key, &Vehicle{
		ID:              id,
		Immatriculation: immatriculation,
		Marque:          marque,
		Modele:          modele,
		Kilometrage:     kilometrage,
		Etat:            StatusAvailable,
		DescriptionEtat: descriptionEtat,
		DateMiseAJour:   now,
	})
}

// ReadVehicle renvoie le véhicule correspondant à l'identifiant donné.
func (s *SmartContract) ReadVehicle(ctx contractapi.TransactionContextInterface, id string) (*Vehicle, error) {
	id, err := requireNonEmpty("id", id)
	if err != nil {
		return nil, err
	}
	key, err := vehicleKey(ctx, id)
	if err != nil {
		return nil, err
	}

	data, err := ctx.GetStub().GetState(key)
	if err != nil {
		return nil, fmt.Errorf("impossible de lire le véhicule %s : %v", id, err)
	}
	if data == nil {
		return nil, fmt.Errorf("le véhicule %s n'existe pas", id)
	}

	var v Vehicle
	if err := json.Unmarshal(data, &v); err != nil {
		return nil, fmt.Errorf("données du véhicule %s illisibles : %v", id, err)
	}
	return &v, nil
}

// VehicleExists indique si un véhicule existe avec cet identifiant.
func (s *SmartContract) VehicleExists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {
	id, err := requireNonEmpty("id", id)
	if err != nil {
		return false, err
	}
	key, err := vehicleKey(ctx, id)
	if err != nil {
		return false, err
	}

	data, err := ctx.GetStub().GetState(key)
	if err != nil {
		return false, fmt.Errorf("impossible de lire le véhicule %s : %v", id, err)
	}
	return data != nil, nil
}

// GetAllVehicles renvoie tous les véhicules enregistrés (liste vide s'il n'y en a aucun).
func (s *SmartContract) GetAllVehicles(ctx contractapi.TransactionContextInterface) ([]*Vehicle, error) {
	it, err := ctx.GetStub().GetStateByPartialCompositeKey(vehicleObjectType, []string{})
	if err != nil {
		return nil, fmt.Errorf("impossible de lister les véhicules : %v", err)
	}
	defer it.Close()

	vehicles := []*Vehicle{}
	for it.HasNext() {
		kv, err := it.Next()
		if err != nil {
			return nil, fmt.Errorf("erreur pendant le parcours des véhicules : %v", err)
		}
		var v Vehicle
		if err := json.Unmarshal(kv.Value, &v); err != nil {
			return nil, fmt.Errorf("données de véhicule illisibles (clé %q) : %v", kv.Key, err)
		}
		vehicles = append(vehicles, &v)
	}
	return vehicles, nil
}

// UpdateVehicleCondition met à jour l'état (DISPONIBLE ou EN_MAINTENANCE), la
// description de l'état physique et le kilométrage d'un véhicule. Réservé à
// l'Agence ; le kilométrage ne peut pas diminuer. L'état LOUE est géré
// uniquement par les contrats : il ne peut être ni fixé ici, ni modifié tant
// qu'une location est en cours (utiliser ReturnVehicle).
func (s *SmartContract) UpdateVehicleCondition(ctx contractapi.TransactionContextInterface,
	id, etat, descriptionEtat string, kilometrage int) error {

	if err := requireAgency(ctx); err != nil {
		return err
	}
	if etat == StatusRented {
		return fmt.Errorf("l'état %s ne peut pas être fixé manuellement : il est attribué par StartRental", StatusRented)
	}
	if !isManualStatus(etat) {
		return fmt.Errorf("état « %s » invalide : valeurs acceptées %s, %s",
			etat, StatusAvailable, StatusMaintenance)
	}

	v, err := s.ReadVehicle(ctx, id)
	if err != nil {
		return err
	}
	if v.Etat == StatusRented {
		return fmt.Errorf("le véhicule %s est en cours de location : son état sera mis à jour par ReturnVehicle", v.ID)
	}
	if kilometrage < v.Kilometrage {
		return fmt.Errorf("le kilométrage ne peut pas diminuer : %d km enregistrés, %d km fournis",
			v.Kilometrage, kilometrage)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}
	key, err := vehicleKey(ctx, v.ID)
	if err != nil {
		return err
	}

	v.Etat = etat
	v.DescriptionEtat = descriptionEtat
	v.Kilometrage = kilometrage
	v.DateMiseAJour = now
	return putVehicle(ctx, key, v)
}
