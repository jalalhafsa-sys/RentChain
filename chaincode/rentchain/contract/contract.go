package contract

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Statuts possibles d'un contrat de location.
const (
	ContractReserved  = "RESERVE"
	ContractOngoing   = "EN_COURS"
	ContractFinished  = "TERMINE"
	ContractCancelled = "ANNULE"
)

// Avis du Client sur l'état constaté à la restitution (champ ValidationClient).
// Vide tant que le Client ne s'est pas prononcé.
const (
	ReturnValidated = "VALIDE"
	ReturnContested = "CONTESTE"
)

const (
	// contractObjectType préfixe les clés des contrats dans le world state.
	contractObjectType = "contract"
	// vehicleContractIndex est un index secondaire (véhicule, contrat) qui
	// permet de retrouver les contrats d'un véhicule sans parcourir tous les
	// contrats. La valeur stockée est un octet nul : seule la clé compte.
	vehicleContractIndex = "vehicle~contract"
	// dateLayout est le format des dates de début et de fin (AAAA-MM-JJ).
	dateLayout = "2006-01-02"
)

// RentalContract représente un contrat de location d'un véhicule.
// Les dates de début et de fin sont incluses dans la période de location.
type RentalContract struct {
	ID        string  `json:"id"`
	VehicleID string  `json:"vehicleId"`
	ClientID  string  `json:"clientId"`
	DateDebut string  `json:"dateDebut"` // AAAA-MM-JJ, incluse
	DateFin   string  `json:"dateFin"`   // AAAA-MM-JJ, incluse
	Prix      float64 `json:"prix"`
	Caution   float64 `json:"caution"`
	Statut    string  `json:"statut"`

	KilometrageDepart int    `json:"kilometrageDepart"`
	EtatDepart        string `json:"etatDepart"`
	KilometrageRetour int    `json:"kilometrageRetour"`
	EtatRetour        string `json:"etatRetour"`
	Dommages          string `json:"dommages"`

	// Avis du Client sur la restitution : "" (pas encore donné), VALIDE ou CONTESTE.
	ValidationClient     string `json:"validationClient"`
	MotifContestation    string `json:"motifContestation"`
	DateValidationClient string `json:"dateValidationClient"`

	// Horodatages de transaction (RFC 3339, UTC) ; vides tant que l'étape n'a pas eu lieu.
	DateCreation   string `json:"dateCreation"`
	DateDepart     string `json:"dateDepart"`
	DateRetour     string `json:"dateRetour"`
	DateAnnulation string `json:"dateAnnulation"`
	DateMiseAJour  string `json:"dateMiseAJour"`
}

// ---------- Outils internes ----------

func contractKey(ctx contractapi.TransactionContextInterface, id string) (string, error) {
	key, err := ctx.GetStub().CreateCompositeKey(contractObjectType, []string{id})
	if err != nil {
		return "", fmt.Errorf("impossible de construire la clé du contrat %s : %v", id, err)
	}
	return key, nil
}

func putContract(ctx contractapi.TransactionContextInterface, c *RentalContract) error {
	key, err := contractKey(ctx, c.ID)
	if err != nil {
		return err
	}
	data, err := json.Marshal(c)
	if err != nil {
		return fmt.Errorf("impossible d'encoder le contrat %s : %v", c.ID, err)
	}
	if err := ctx.GetStub().PutState(key, data); err != nil {
		return fmt.Errorf("impossible d'enregistrer le contrat %s : %v", c.ID, err)
	}
	return nil
}

// txDate renvoie la date (AAAA-MM-JJ, UTC) de la transaction.
func txDate(ctx contractapi.TransactionContextInterface) (string, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", fmt.Errorf("impossible de lire l'horodatage de la transaction : %v", err)
	}
	return ts.AsTime().UTC().Format(dateLayout), nil
}

// parseDate valide une date AAAA-MM-JJ et la renvoie sous forme normalisée.
func parseDate(field, value string) (string, error) {
	value = strings.TrimSpace(value)
	d, err := time.Parse(dateLayout, value)
	if err != nil {
		return "", fmt.Errorf("le champ « %s » doit être une date au format AAAA-MM-JJ (reçu « %s »)", field, value)
	}
	return d.Format(dateLayout), nil
}

// periodsOverlap indique si deux périodes [debut, fin] (bornes incluses) se chevauchent.
// Les dates AAAA-MM-JJ se comparent correctement comme des chaînes.
func periodsOverlap(debut1, fin1, debut2, fin2 string) bool {
	return debut1 <= fin2 && debut2 <= fin1
}

// isActive indique si le contrat bloque encore le véhicule sur sa période.
func (c *RentalContract) isActive() bool {
	return c.Statut == ContractReserved || c.Statut == ContractOngoing
}

// contractsByVehicle renvoie les contrats d'un véhicule via l'index secondaire.
func (s *SmartContract) contractsByVehicle(ctx contractapi.TransactionContextInterface, vehicleID string) ([]*RentalContract, error) {
	stub := ctx.GetStub()
	it, err := stub.GetStateByPartialCompositeKey(vehicleContractIndex, []string{vehicleID})
	if err != nil {
		return nil, fmt.Errorf("impossible de lister les contrats du véhicule %s : %v", vehicleID, err)
	}
	defer it.Close()

	contracts := []*RentalContract{}
	for it.HasNext() {
		kv, err := it.Next()
		if err != nil {
			return nil, fmt.Errorf("erreur pendant le parcours des contrats du véhicule %s : %v", vehicleID, err)
		}
		_, attrs, err := stub.SplitCompositeKey(kv.Key)
		if err != nil {
			return nil, fmt.Errorf("clé d'index invalide %q : %v", kv.Key, err)
		}
		if len(attrs) != 2 {
			return nil, fmt.Errorf("clé d'index invalide %q : 2 attributs attendus, %d trouvés", kv.Key, len(attrs))
		}
		c, err := s.ReadContract(ctx, attrs[1])
		if err != nil {
			return nil, err
		}
		contracts = append(contracts, c)
	}
	return contracts, nil
}

// ---------- Transactions ----------

// CreateContract enregistre une réservation (statut RESERVE). Réservé à l'Agence.
// Refuse si le véhicule n'est pas DISPONIBLE, si la période commence avant la
// date de la transaction, ou si elle chevauche un contrat RESERVE ou EN_COURS
// du même véhicule.
func (s *SmartContract) CreateContract(ctx contractapi.TransactionContextInterface,
	id, vehicleID, clientID, dateDebut, dateFin string, prix, caution float64) error {

	if err := requireAgency(ctx); err != nil {
		return err
	}

	var err error
	if id, err = requireNonEmpty("id", id); err != nil {
		return err
	}
	if vehicleID, err = requireNonEmpty("vehicleId", vehicleID); err != nil {
		return err
	}
	if clientID, err = requireNonEmpty("clientId", clientID); err != nil {
		return err
	}
	if dateDebut, err = parseDate("dateDebut", dateDebut); err != nil {
		return err
	}
	if dateFin, err = parseDate("dateFin", dateFin); err != nil {
		return err
	}
	if dateFin < dateDebut {
		return fmt.Errorf("la date de fin (%s) est antérieure à la date de début (%s)", dateFin, dateDebut)
	}
	if math.IsNaN(prix) || math.IsInf(prix, 0) || prix <= 0 {
		return fmt.Errorf("le prix doit être strictement positif (%v)", prix)
	}
	if math.IsNaN(caution) || math.IsInf(caution, 0) || caution < 0 {
		return fmt.Errorf("la caution ne peut pas être négative (%v)", caution)
	}

	today, err := txDate(ctx)
	if err != nil {
		return err
	}
	if dateDebut < today {
		return fmt.Errorf("la date de début (%s) est déjà passée (date de la transaction : %s)", dateDebut, today)
	}

	exists, err := s.ContractExists(ctx, id)
	if err != nil {
		return err
	}
	if exists {
		return fmt.Errorf("le contrat %s existe déjà", id)
	}

	v, err := s.ReadVehicle(ctx, vehicleID)
	if err != nil {
		return err
	}
	if v.Etat != StatusAvailable {
		return fmt.Errorf("le véhicule %s n'est pas disponible (état : %s)", v.ID, v.Etat)
	}

	existing, err := s.contractsByVehicle(ctx, v.ID)
	if err != nil {
		return err
	}
	for _, c := range existing {
		if c.isActive() && periodsOverlap(dateDebut, dateFin, c.DateDebut, c.DateFin) {
			return fmt.Errorf("le véhicule %s est déjà réservé du %s au %s (contrat %s, statut %s)",
				v.ID, c.DateDebut, c.DateFin, c.ID, c.Statut)
		}
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}

	c := &RentalContract{
		ID:            id,
		VehicleID:     v.ID,
		ClientID:      clientID,
		DateDebut:     dateDebut,
		DateFin:       dateFin,
		Prix:          prix,
		Caution:       caution,
		Statut:        ContractReserved,
		DateCreation:  now,
		DateMiseAJour: now,
	}
	if err := putContract(ctx, c); err != nil {
		return err
	}

	indexKey, err := ctx.GetStub().CreateCompositeKey(vehicleContractIndex, []string{v.ID, id})
	if err != nil {
		return fmt.Errorf("impossible de construire la clé d'index du contrat %s : %v", id, err)
	}
	if err := ctx.GetStub().PutState(indexKey, []byte{0x00}); err != nil {
		return fmt.Errorf("impossible d'indexer le contrat %s : %v", id, err)
	}
	return nil
}

// StartRental marque le départ du véhicule : contrat EN_COURS, véhicule LOUE.
// Réservé à l'Agence. Le contrat doit être RESERVE, la date de la transaction
// comprise dans la période du contrat, et le véhicule DISPONIBLE. Le kilométrage
// de départ ne peut pas être inférieur à celui du véhicule.
func (s *SmartContract) StartRental(ctx contractapi.TransactionContextInterface,
	contractID string, kilometrageDepart int, etatDepart string) error {

	if err := requireAgency(ctx); err != nil {
		return err
	}
	etatDepart, err := requireNonEmpty("etatDepart", etatDepart)
	if err != nil {
		return err
	}

	c, err := s.ReadContract(ctx, contractID)
	if err != nil {
		return err
	}
	if c.Statut != ContractReserved {
		return fmt.Errorf("le contrat %s ne peut pas démarrer : statut %s (attendu %s)", c.ID, c.Statut, ContractReserved)
	}

	today, err := txDate(ctx)
	if err != nil {
		return err
	}
	if today < c.DateDebut || today > c.DateFin {
		return fmt.Errorf("le contrat %s ne peut démarrer que du %s au %s (date de la transaction : %s)",
			c.ID, c.DateDebut, c.DateFin, today)
	}

	v, err := s.ReadVehicle(ctx, c.VehicleID)
	if err != nil {
		return err
	}
	if v.Etat != StatusAvailable {
		return fmt.Errorf("le véhicule %s n'est pas disponible (état : %s)", v.ID, v.Etat)
	}
	if kilometrageDepart < v.Kilometrage {
		return fmt.Errorf("le kilométrage ne peut pas diminuer : %d km enregistrés, %d km fournis",
			v.Kilometrage, kilometrageDepart)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}

	c.Statut = ContractOngoing
	c.KilometrageDepart = kilometrageDepart
	c.EtatDepart = etatDepart
	c.DateDepart = now
	c.DateMiseAJour = now
	if err := putContract(ctx, c); err != nil {
		return err
	}

	vKey, err := vehicleKey(ctx, v.ID)
	if err != nil {
		return err
	}
	v.Etat = StatusRented
	v.Kilometrage = kilometrageDepart
	v.DescriptionEtat = etatDepart
	v.DateMiseAJour = now
	return putVehicle(ctx, vKey, v)
}

// ReturnVehicle enregistre la restitution : contrat TERMINE ; véhicule
// DISPONIBLE, ou EN_MAINTENANCE si des dommages sont signalés. Réservé à
// l'Agence. Le contrat doit être EN_COURS ; le kilométrage de retour ne peut
// pas être inférieur au kilométrage de départ.
func (s *SmartContract) ReturnVehicle(ctx contractapi.TransactionContextInterface,
	contractID string, kilometrageRetour int, etatRetour, dommages string) error {

	if err := requireAgency(ctx); err != nil {
		return err
	}
	etatRetour, err := requireNonEmpty("etatRetour", etatRetour)
	if err != nil {
		return err
	}
	dommages = strings.TrimSpace(dommages)

	c, err := s.ReadContract(ctx, contractID)
	if err != nil {
		return err
	}
	if c.Statut != ContractOngoing {
		return fmt.Errorf("le contrat %s ne peut pas être clôturé : statut %s (attendu %s)", c.ID, c.Statut, ContractOngoing)
	}
	if kilometrageRetour < c.KilometrageDepart {
		return fmt.Errorf("le kilométrage ne peut pas diminuer : %d km au départ, %d km fournis",
			c.KilometrageDepart, kilometrageRetour)
	}

	v, err := s.ReadVehicle(ctx, c.VehicleID)
	if err != nil {
		return err
	}
	if v.Etat != StatusRented {
		return fmt.Errorf("incohérence : le véhicule %s du contrat %s n'est pas loué (état : %s)", v.ID, c.ID, v.Etat)
	}
	if kilometrageRetour < v.Kilometrage {
		return fmt.Errorf("le kilométrage ne peut pas diminuer : %d km enregistrés, %d km fournis",
			v.Kilometrage, kilometrageRetour)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}

	c.Statut = ContractFinished
	c.KilometrageRetour = kilometrageRetour
	c.EtatRetour = etatRetour
	c.Dommages = dommages
	c.DateRetour = now
	c.DateMiseAJour = now
	if err := putContract(ctx, c); err != nil {
		return err
	}

	vKey, err := vehicleKey(ctx, v.ID)
	if err != nil {
		return err
	}
	v.Etat = StatusAvailable
	if dommages != "" {
		v.Etat = StatusMaintenance
	}
	v.Kilometrage = kilometrageRetour
	v.DescriptionEtat = etatRetour
	v.DateMiseAJour = now
	return putVehicle(ctx, vKey, v)
}

// CancelContract annule une réservation. Possible pour l'Agence et le Client,
// uniquement si le contrat est RESERVE. Le véhicule n'est pas modifié (il est
// encore DISPONIBLE ou EN_MAINTENANCE, jamais LOUE pour ce contrat).
func (s *SmartContract) CancelContract(ctx contractapi.TransactionContextInterface, contractID string) error {
	if err := requireMember(ctx); err != nil {
		return err
	}

	c, err := s.ReadContract(ctx, contractID)
	if err != nil {
		return err
	}
	if c.Statut != ContractReserved {
		return fmt.Errorf("le contrat %s ne peut pas être annulé : statut %s (seul %s est annulable)",
			c.ID, c.Statut, ContractReserved)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}
	c.Statut = ContractCancelled
	c.DateAnnulation = now
	c.DateMiseAJour = now
	return putContract(ctx, c)
}

// reviewReturn enregistre l'avis du Client sur une restitution. Le contrat doit
// être TERMINE et le Client ne doit pas s'être déjà prononcé : l'avis est définitif.
func (s *SmartContract) reviewReturn(ctx contractapi.TransactionContextInterface,
	contractID, avis, motif string) error {

	if err := requireClient(ctx); err != nil {
		return err
	}

	c, err := s.ReadContract(ctx, contractID)
	if err != nil {
		return err
	}
	if c.Statut != ContractFinished {
		return fmt.Errorf("la restitution du contrat %s ne peut pas être évaluée : statut %s (attendu %s)",
			c.ID, c.Statut, ContractFinished)
	}
	if c.ValidationClient != "" {
		return fmt.Errorf("le Client s'est déjà prononcé sur la restitution du contrat %s (%s)", c.ID, c.ValidationClient)
	}

	now, err := txTimestamp(ctx)
	if err != nil {
		return err
	}
	c.ValidationClient = avis
	c.MotifContestation = motif
	c.DateValidationClient = now
	c.DateMiseAJour = now
	return putContract(ctx, c)
}

// ValidateReturn permet au Client de valider l'état du véhicule constaté à la
// restitution. Réservé au Client ; contrat TERMINE, avis encore non donné.
func (s *SmartContract) ValidateReturn(ctx contractapi.TransactionContextInterface, contractID string) error {
	return s.reviewReturn(ctx, contractID, ReturnValidated, "")
}

// ContestReturn permet au Client de contester l'état du véhicule constaté à la
// restitution, en indiquant un motif. Réservé au Client ; contrat TERMINE, avis
// encore non donné. L'état du véhicule n'est pas modifié : la contestation est
// tracée dans le contrat pour être traitée par l'Agence.
func (s *SmartContract) ContestReturn(ctx contractapi.TransactionContextInterface, contractID, motif string) error {
	if err := requireClient(ctx); err != nil {
		return err
	}
	motif, err := requireNonEmpty("motif", motif)
	if err != nil {
		return err
	}
	return s.reviewReturn(ctx, contractID, ReturnContested, motif)
}

// ReadContract renvoie le contrat correspondant à l'identifiant donné.
func (s *SmartContract) ReadContract(ctx contractapi.TransactionContextInterface, id string) (*RentalContract, error) {
	id, err := requireNonEmpty("id", id)
	if err != nil {
		return nil, err
	}
	key, err := contractKey(ctx, id)
	if err != nil {
		return nil, err
	}

	data, err := ctx.GetStub().GetState(key)
	if err != nil {
		return nil, fmt.Errorf("impossible de lire le contrat %s : %v", id, err)
	}
	if data == nil {
		return nil, fmt.Errorf("le contrat %s n'existe pas", id)
	}

	var c RentalContract
	if err := json.Unmarshal(data, &c); err != nil {
		return nil, fmt.Errorf("données du contrat %s illisibles : %v", id, err)
	}
	return &c, nil
}

// ContractExists indique si un contrat existe avec cet identifiant.
func (s *SmartContract) ContractExists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {
	id, err := requireNonEmpty("id", id)
	if err != nil {
		return false, err
	}
	key, err := contractKey(ctx, id)
	if err != nil {
		return false, err
	}

	data, err := ctx.GetStub().GetState(key)
	if err != nil {
		return false, fmt.Errorf("impossible de lire le contrat %s : %v", id, err)
	}
	return data != nil, nil
}

// GetAllContracts renvoie tous les contrats (liste vide s'il n'y en a aucun).
func (s *SmartContract) GetAllContracts(ctx contractapi.TransactionContextInterface) ([]*RentalContract, error) {
	it, err := ctx.GetStub().GetStateByPartialCompositeKey(contractObjectType, []string{})
	if err != nil {
		return nil, fmt.Errorf("impossible de lister les contrats : %v", err)
	}
	defer it.Close()

	contracts := []*RentalContract{}
	for it.HasNext() {
		kv, err := it.Next()
		if err != nil {
			return nil, fmt.Errorf("erreur pendant le parcours des contrats : %v", err)
		}
		var c RentalContract
		if err := json.Unmarshal(kv.Value, &c); err != nil {
			return nil, fmt.Errorf("données de contrat illisibles (clé %q) : %v", kv.Key, err)
		}
		contracts = append(contracts, &c)
	}
	return contracts, nil
}

// GetContractsByVehicle renvoie les contrats d'un véhicule, tous statuts
// confondus (liste vide s'il n'y en a aucun). Erreur si le véhicule n'existe pas.
func (s *SmartContract) GetContractsByVehicle(ctx contractapi.TransactionContextInterface, vehicleID string) ([]*RentalContract, error) {
	v, err := s.ReadVehicle(ctx, vehicleID)
	if err != nil {
		return nil, err
	}
	return s.contractsByVehicle(ctx, v.ID)
}
