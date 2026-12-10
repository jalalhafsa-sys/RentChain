package contract

import (
	"errors"
	"strings"
	"testing"
	"time"
)

const clientMSP = "Org2MSP"

func assertErrorContains(t *testing.T, err error, want string) {
	t.Helper()
	if err == nil {
		t.Fatalf("erreur attendue contenant %q, aucune erreur reçue", want)
	}
	if !strings.Contains(err.Error(), want) {
		t.Fatalf("erreur attendue contenant %q, reçu : %q", want, err.Error())
	}
}

func assertNoError(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("erreur inattendue : %v", err)
	}
}

// createSample enregistre le véhicule V1 en tant qu'Agence.
func createSample(t *testing.T, ctx *mockContext) {
	t.Helper()
	sc := &SmartContract{}
	assertNoError(t, sc.CreateVehicle(ctx.asMSP(AgencyMSP), "V1", "AB-123-CD", "Renault", "Clio", 12000, "Bon état"))
}

// ---------- CreateVehicle ----------

func TestCreateVehicle_Succes(t *testing.T) {
	ctx := newContext(AgencyMSP)
	sc := &SmartContract{}

	assertNoError(t, sc.CreateVehicle(ctx, " V1 ", "AB-123-CD", "Renault", "Clio", 12000, "Bon état"))

	v, err := sc.ReadVehicle(ctx, "V1")
	assertNoError(t, err)
	want := Vehicle{
		ID: "V1", Immatriculation: "AB-123-CD", Marque: "Renault", Modele: "Clio",
		Kilometrage: 12000, Etat: StatusAvailable, DescriptionEtat: "Bon état",
		DateMiseAJour: "2026-12-09T10:00:00Z",
	}
	if *v != want {
		t.Fatalf("véhicule enregistré incorrect :\n reçu   %+v\n attendu %+v", *v, want)
	}
}

func TestCreateVehicle_RefusePourLeClient(t *testing.T) {
	ctx := newContext(clientMSP)
	sc := &SmartContract{}

	err := sc.CreateVehicle(ctx, "V1", "AB-123-CD", "Renault", "Clio", 0, "")
	assertErrorContains(t, err, "accès refusé")
	if len(ctx.stub.state) != 0 {
		t.Fatal("aucun véhicule ne doit être enregistré")
	}
}

func TestCreateVehicle_IdentiteIllisible(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.identity.err = errors.New("certificat invalide")

	err := (&SmartContract{}).CreateVehicle(ctx, "V1", "AB-123-CD", "Renault", "Clio", 0, "")
	assertErrorContains(t, err, "impossible d'identifier l'organisation")
}

func TestCreateVehicle_IdDejaExistant(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	err := (&SmartContract{}).CreateVehicle(ctx, "V1", "ZZ-999-ZZ", "Peugeot", "208", 0, "")
	assertErrorContains(t, err, "le véhicule V1 existe déjà")

	v, _ := (&SmartContract{}).ReadVehicle(ctx, "V1")
	if v.Marque != "Renault" {
		t.Fatal("le véhicule existant ne doit pas être écrasé")
	}
}

func TestCreateVehicle_ChampsInvalides(t *testing.T) {
	cases := []struct {
		name, id, immat, marque, modele string
		km                              int
		want                            string
	}{
		{"id vide", "  ", "AB-123-CD", "Renault", "Clio", 0, "« id » est obligatoire"},
		{"immatriculation vide", "V1", "", "Renault", "Clio", 0, "« immatriculation » est obligatoire"},
		{"marque vide", "V1", "AB-123-CD", "", "Clio", 0, "« marque » est obligatoire"},
		{"modèle vide", "V1", "AB-123-CD", "Renault", "", 0, "« modèle » est obligatoire"},
		{"kilométrage négatif", "V1", "AB-123-CD", "Renault", "Clio", -5, "ne peut pas être négatif"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			ctx := newContext(AgencyMSP)
			err := (&SmartContract{}).CreateVehicle(ctx, c.id, c.immat, c.marque, c.modele, c.km, "")
			assertErrorContains(t, err, c.want)
		})
	}
}

func TestCreateVehicle_ErreurEcriture(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.putStateErr = errors.New("disque plein")

	err := (&SmartContract{}).CreateVehicle(ctx, "V1", "AB-123-CD", "Renault", "Clio", 0, "")
	assertErrorContains(t, err, "impossible d'enregistrer le véhicule V1")
}

// ---------- ReadVehicle / VehicleExists ----------

func TestReadVehicle_Inexistant(t *testing.T) {
	_, err := (&SmartContract{}).ReadVehicle(newContext(clientMSP), "V404")
	assertErrorContains(t, err, "le véhicule V404 n'existe pas")
}

func TestReadVehicle_AccessibleAuClient(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	v, err := (&SmartContract{}).ReadVehicle(ctx.asMSP(clientMSP), "V1")
	assertNoError(t, err)
	if v.ID != "V1" {
		t.Fatalf("id attendu V1, reçu %s", v.ID)
	}
}

func TestReadVehicle_ErreurLecture(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.getStateErr = errors.New("ledger indisponible")

	_, err := (&SmartContract{}).ReadVehicle(ctx, "V1")
	assertErrorContains(t, err, "impossible de lire le véhicule V1")
}

func TestVehicleExists(t *testing.T) {
	ctx := newContext(AgencyMSP)
	sc := &SmartContract{}

	exists, err := sc.VehicleExists(ctx, "V1")
	assertNoError(t, err)
	if exists {
		t.Fatal("V1 ne doit pas encore exister")
	}

	createSample(t, ctx)
	exists, err = sc.VehicleExists(ctx, "V1")
	assertNoError(t, err)
	if !exists {
		t.Fatal("V1 doit exister")
	}
}

// ---------- GetAllVehicles ----------

func TestGetAllVehicles_Vide(t *testing.T) {
	vehicles, err := (&SmartContract{}).GetAllVehicles(newContext(clientMSP))
	assertNoError(t, err)
	if vehicles == nil || len(vehicles) != 0 {
		t.Fatalf("liste vide (non nil) attendue, reçu %v", vehicles)
	}
}

func TestGetAllVehicles_Plusieurs(t *testing.T) {
	ctx := newContext(AgencyMSP)
	sc := &SmartContract{}
	assertNoError(t, sc.CreateVehicle(ctx, "V2", "BB-222-BB", "Peugeot", "208", 0, ""))
	assertNoError(t, sc.CreateVehicle(ctx, "V1", "AA-111-AA", "Renault", "Clio", 0, ""))
	// Une donnée d'un autre type ne doit pas apparaître dans la liste.
	ctx.stub.state["\x00contract\x00C1\x00"] = []byte(`{"id":"C1"}`)

	vehicles, err := sc.GetAllVehicles(ctx.asMSP(clientMSP))
	assertNoError(t, err)
	if len(vehicles) != 2 || vehicles[0].ID != "V1" || vehicles[1].ID != "V2" {
		t.Fatalf("V1 et V2 attendus, reçu %+v", vehicles)
	}
}

func TestGetAllVehicles_DonneesCorrompues(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.state["\x00vehicle\x00V1\x00"] = []byte("pas du json")

	_, err := (&SmartContract{}).GetAllVehicles(ctx)
	assertErrorContains(t, err, "données de véhicule illisibles")
}

// ---------- UpdateVehicleCondition ----------

func TestUpdateVehicleCondition_Succes(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)
	ctx.stub.txTime = time.Date(2026, 12, 10, 8, 30, 0, 0, time.UTC)
	sc := &SmartContract{}

	assertNoError(t, sc.UpdateVehicleCondition(ctx, "V1", StatusMaintenance, "Rayure portière avant", 12500))

	v, err := sc.ReadVehicle(ctx, "V1")
	assertNoError(t, err)
	if v.Etat != StatusMaintenance || v.DescriptionEtat != "Rayure portière avant" ||
		v.Kilometrage != 12500 || v.DateMiseAJour != "2026-12-10T08:30:00Z" {
		t.Fatalf("mise à jour incorrecte : %+v", *v)
	}
	if v.Immatriculation != "AB-123-CD" || v.Marque != "Renault" {
		t.Fatalf("les autres champs ne doivent pas changer : %+v", *v)
	}
}

func TestUpdateVehicleCondition_RefusePourLeClient(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)
	sc := &SmartContract{}

	err := sc.UpdateVehicleCondition(ctx.asMSP(clientMSP), "V1", StatusMaintenance, "", 13000)
	assertErrorContains(t, err, "accès refusé")

	v, _ := sc.ReadVehicle(ctx, "V1")
	if v.Etat != StatusAvailable {
		t.Fatal("le véhicule ne doit pas être modifié")
	}
}

func TestUpdateVehicleCondition_EtatInvalide(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	err := (&SmartContract{}).UpdateVehicleCondition(ctx, "V1", "CASSE", "", 12000)
	assertErrorContains(t, err, "état « CASSE » invalide")
}

func TestUpdateVehicleCondition_RefuseEtatLoue(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	err := (&SmartContract{}).UpdateVehicleCondition(ctx, "V1", StatusRented, "", 12000)
	assertErrorContains(t, err, "l'état LOUE ne peut pas être fixé manuellement")

	v, _ := (&SmartContract{}).ReadVehicle(ctx, "V1")
	if v.Etat != StatusAvailable {
		t.Fatal("le véhicule doit rester DISPONIBLE")
	}
}

func TestUpdateVehicleCondition_KilometrageEnBaisse(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	err := (&SmartContract{}).UpdateVehicleCondition(ctx, "V1", StatusAvailable, "", 11000)
	assertErrorContains(t, err, "le kilométrage ne peut pas diminuer")
}

func TestUpdateVehicleCondition_Inexistant(t *testing.T) {
	err := (&SmartContract{}).UpdateVehicleCondition(newContext(AgencyMSP), "V404", StatusAvailable, "", 0)
	assertErrorContains(t, err, "le véhicule V404 n'existe pas")
}
