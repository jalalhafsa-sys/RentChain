package contract

import (
	"errors"
	"math"
	"testing"
	"time"
)

// Date de transaction par défaut des mocks : 2026-12-09T10:00:00Z.

// setupContracts crée un contexte Agence contenant le véhicule V1 (12 000 km, DISPONIBLE).
func setupContracts(t *testing.T) (*mockContext, *SmartContract) {
	t.Helper()
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)
	return ctx, &SmartContract{}
}

// reserve crée le contrat id sur V1 pour la période donnée, en tant qu'Agence.
func reserve(t *testing.T, ctx *mockContext, id, debut, fin string) {
	t.Helper()
	assertNoError(t, (&SmartContract{}).CreateContract(ctx.asMSP(AgencyMSP), id, "V1", "CLIENT-1", debut, fin, 150, 500))
}

// start démarre le contrat id avec 12 100 km, en tant qu'Agence.
func start(t *testing.T, ctx *mockContext, id string) {
	t.Helper()
	assertNoError(t, (&SmartContract{}).StartRental(ctx.asMSP(AgencyMSP), id, 12100, "Propre"))
}

func mustReadContract(t *testing.T, ctx *mockContext, id string) *RentalContract {
	t.Helper()
	c, err := (&SmartContract{}).ReadContract(ctx, id)
	assertNoError(t, err)
	return c
}

func mustReadVehicle(t *testing.T, ctx *mockContext, id string) *Vehicle {
	t.Helper()
	v, err := (&SmartContract{}).ReadVehicle(ctx, id)
	assertNoError(t, err)
	return v
}

func contractIDs(contracts []*RentalContract) []string {
	ids := make([]string, 0, len(contracts))
	for _, c := range contracts {
		ids = append(ids, c.ID)
	}
	return ids
}

func assertIDs(t *testing.T, got []*RentalContract, want ...string) {
	t.Helper()
	ids := contractIDs(got)
	if len(ids) != len(want) {
		t.Fatalf("contrats attendus %v, reçu %v", want, ids)
	}
	for i := range want {
		if ids[i] != want[i] {
			t.Fatalf("contrats attendus %v, reçu %v", want, ids)
		}
	}
}

// ---------- CreateContract ----------

func TestCreateContract_Succes(t *testing.T) {
	ctx, sc := setupContracts(t)

	assertNoError(t, sc.CreateContract(ctx, " C1 ", " V1 ", " CLIENT-1 ", " 2026-12-09 ", "2026-12-15", 150.5, 500))

	want := RentalContract{
		ID: "C1", VehicleID: "V1", ClientID: "CLIENT-1",
		DateDebut: "2026-12-09", DateFin: "2026-12-15",
		Prix: 150.5, Caution: 500, Statut: ContractReserved,
		DateCreation: "2026-12-09T10:00:00Z", DateMiseAJour: "2026-12-09T10:00:00Z",
	}
	if c := mustReadContract(t, ctx, "C1"); *c != want {
		t.Fatalf("contrat enregistré incorrect :\n reçu   %+v\n attendu %+v", *c, want)
	}
	if _, ok := ctx.stub.state["\x00vehicle~contract\x00V1\x00C1\x00"]; !ok {
		t.Fatal("l'index véhicule → contrat doit être créé")
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable {
		t.Fatalf("une réservation ne change pas l'état du véhicule, reçu %s", v.Etat)
	}
}

func TestCreateContract_RefusePourLeClient(t *testing.T) {
	ctx, sc := setupContracts(t)

	err := sc.CreateContract(ctx.asMSP(ClientMSP), "C1", "V1", "CLIENT-1", "2026-12-10", "2026-12-15", 150, 500)
	assertErrorContains(t, err, "accès refusé")
	if exists, _ := sc.ContractExists(ctx, "C1"); exists {
		t.Fatal("aucun contrat ne doit être enregistré")
	}
}

func TestCreateContract_ChampsInvalides(t *testing.T) {
	cases := []struct {
		name, id, vehicle, client, debut, fin string
		prix, caution                         float64
		want                                  string
	}{
		{"id vide", " ", "V1", "CL", "2026-12-10", "2026-12-15", 150, 500, "« id » est obligatoire"},
		{"vehicleId vide", "C1", "", "CL", "2026-12-10", "2026-12-15", 150, 500, "« vehicleId » est obligatoire"},
		{"clientId vide", "C1", "V1", "", "2026-12-10", "2026-12-15", 150, 500, "« clientId » est obligatoire"},
		{"dateDebut mal formée", "C1", "V1", "CL", "10/12/2026", "2026-12-15", 150, 500, "« dateDebut » doit être une date"},
		{"dateFin inexistante", "C1", "V1", "CL", "2026-12-10", "2027-02-30", 150, 500, "« dateFin » doit être une date"},
		{"fin avant début", "C1", "V1", "CL", "2026-12-15", "2026-12-10", 150, 500, "antérieure à la date de début"},
		{"prix nul", "C1", "V1", "CL", "2026-12-10", "2026-12-15", 0, 500, "prix doit être strictement positif"},
		{"prix négatif", "C1", "V1", "CL", "2026-12-10", "2026-12-15", -10, 500, "prix doit être strictement positif"},
		{"prix NaN", "C1", "V1", "CL", "2026-12-10", "2026-12-15", math.NaN(), 500, "prix doit être strictement positif"},
		{"caution négative", "C1", "V1", "CL", "2026-12-10", "2026-12-15", 150, -1, "caution ne peut pas être négative"},
		{"début dans le passé", "C1", "V1", "CL", "2026-12-08", "2026-12-15", 150, 500, "est déjà passée"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			ctx, sc := setupContracts(t)
			err := sc.CreateContract(ctx, c.id, c.vehicle, c.client, c.debut, c.fin, c.prix, c.caution)
			assertErrorContains(t, err, c.want)
		})
	}
}

func TestCreateContract_CautionNulleAcceptee(t *testing.T) {
	ctx, sc := setupContracts(t)
	assertNoError(t, sc.CreateContract(ctx, "C1", "V1", "CL", "2026-12-10", "2026-12-10", 80, 0))
}

func TestCreateContract_IdDejaExistant(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-12")

	err := sc.CreateContract(ctx, "C1", "V1", "AUTRE", "2027-01-10", "2027-01-12", 99, 0)
	assertErrorContains(t, err, "le contrat C1 existe déjà")
	if c := mustReadContract(t, ctx, "C1"); c.ClientID != "CLIENT-1" {
		t.Fatal("le contrat existant ne doit pas être écrasé")
	}
}

func TestCreateContract_VehiculeInexistant(t *testing.T) {
	ctx, sc := setupContracts(t)
	err := sc.CreateContract(ctx, "C1", "V404", "CL", "2026-12-10", "2026-12-15", 150, 500)
	assertErrorContains(t, err, "le véhicule V404 n'existe pas")
}

func TestCreateContract_VehiculeEnMaintenance(t *testing.T) {
	ctx, sc := setupContracts(t)
	assertNoError(t, sc.UpdateVehicleCondition(ctx, "V1", StatusMaintenance, "Vidange", 12000))

	err := sc.CreateContract(ctx, "C1", "V1", "CL", "2026-12-10", "2026-12-15", 150, 500)
	assertErrorContains(t, err, "le véhicule V1 n'est pas disponible (état : EN_MAINTENANCE)")
}

func TestCreateContract_VehiculeLoue(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-12")
	start(t, ctx, "C1")

	err := sc.CreateContract(ctx, "C2", "V1", "CL", "2027-01-10", "2027-01-15", 150, 500)
	assertErrorContains(t, err, "le véhicule V1 n'est pas disponible (état : LOUE)")
}

func TestCreateContract_Chevauchement(t *testing.T) {
	// Contrat existant C1 : du 10 au 15 décembre inclus.
	cases := []struct {
		name, debut, fin string
		refuse           bool
	}{
		{"même période", "2026-12-10", "2026-12-15", true},
		{"commence pendant", "2026-12-12", "2026-12-20", true},
		{"finit pendant", "2026-12-09", "2026-12-11", true},
		{"englobe", "2026-12-09", "2026-12-20", true},
		{"contenue", "2026-12-11", "2026-12-12", true},
		{"commence le dernier jour", "2026-12-15", "2026-12-18", true},
		{"finit le premier jour", "2026-12-09", "2026-12-10", true},
		{"juste après", "2026-12-16", "2026-12-20", false},
		{"juste avant", "2026-12-09", "2026-12-09", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			ctx, sc := setupContracts(t)
			reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

			err := sc.CreateContract(ctx, "C2", "V1", "CL", c.debut, c.fin, 150, 500)
			if c.refuse {
				assertErrorContains(t, err, "le véhicule V1 est déjà réservé du 2026-12-10 au 2026-12-15 (contrat C1, statut RESERVE)")
				if exists, _ := sc.ContractExists(ctx, "C2"); exists {
					t.Fatal("C2 ne doit pas être enregistré")
				}
			} else {
				assertNoError(t, err)
			}
		})
	}
}

func TestCreateContract_ContratAnnuleNeBloquePas(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	assertNoError(t, sc.CancelContract(ctx, "C1"))

	assertNoError(t, sc.CreateContract(ctx, "C2", "V1", "CL", "2026-12-10", "2026-12-15", 150, 500))
}

func TestCreateContract_ContratTermineNeBloquePas(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")
	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12300, "Propre", ""))

	assertNoError(t, sc.CreateContract(ctx, "C2", "V1", "CL", "2026-12-10", "2026-12-15", 150, 500))
}

func TestCreateContract_AutreVehiculeMemePeriode(t *testing.T) {
	ctx, sc := setupContracts(t)
	assertNoError(t, sc.CreateVehicle(ctx, "V2", "23456-B-1", "Peugeot", "208", 5000, ""))
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

	assertNoError(t, sc.CreateContract(ctx, "C2", "V2", "CL", "2026-12-10", "2026-12-15", 150, 500))
}

func TestCreateContract_ErreurEcriture(t *testing.T) {
	ctx, sc := setupContracts(t)
	ctx.stub.putStateErr = errors.New("disque plein")

	err := sc.CreateContract(ctx, "C1", "V1", "CL", "2026-12-10", "2026-12-15", 150, 500)
	assertErrorContains(t, err, "impossible d'enregistrer le contrat C1")
}

// ---------- StartRental ----------

func TestStartRental_Succes(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	ctx.stub.txTime = time.Date(2026, 12, 9, 14, 0, 0, 0, time.UTC)

	assertNoError(t, sc.StartRental(ctx, " C1 ", 12100, " Propre, plein fait "))

	c := mustReadContract(t, ctx, "C1")
	if c.Statut != ContractOngoing || c.KilometrageDepart != 12100 || c.EtatDepart != "Propre, plein fait" ||
		c.DateDepart != "2026-12-09T14:00:00Z" || c.DateMiseAJour != "2026-12-09T14:00:00Z" {
		t.Fatalf("contrat incorrect après départ : %+v", *c)
	}
	if c.DateCreation != "2026-12-09T10:00:00Z" {
		t.Fatalf("la date de création ne doit pas changer : %s", c.DateCreation)
	}
	v := mustReadVehicle(t, ctx, "V1")
	if v.Etat != StatusRented || v.Kilometrage != 12100 || v.DescriptionEtat != "Propre, plein fait" ||
		v.DateMiseAJour != "2026-12-09T14:00:00Z" {
		t.Fatalf("véhicule incorrect après départ : %+v", *v)
	}
}

func TestStartRental_DernierJourAccepte(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-10")
	ctx.stub.txTime = time.Date(2026, 12, 10, 23, 59, 0, 0, time.UTC)

	assertNoError(t, sc.StartRental(ctx, "C1", 12000, "Propre"))
}

func TestStartRental_RefusePourLeClient(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")

	err := sc.StartRental(ctx.asMSP(ClientMSP), "C1", 12100, "Propre")
	assertErrorContains(t, err, "accès refusé")
	if c := mustReadContract(t, ctx, "C1"); c.Statut != ContractReserved {
		t.Fatal("le contrat ne doit pas être modifié")
	}
}

func TestStartRental_EtatDepartVide(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")

	err := sc.StartRental(ctx, "C1", 12100, "  ")
	assertErrorContains(t, err, "« etatDepart » est obligatoire")
}

func TestStartRental_ContratInexistant(t *testing.T) {
	ctx, sc := setupContracts(t)
	err := sc.StartRental(ctx, "C404", 12100, "Propre")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

func TestStartRental_StatutNonReserve(t *testing.T) {
	t.Run("annulé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		assertNoError(t, sc.CancelContract(ctx, "C1"))

		err := sc.StartRental(ctx, "C1", 12100, "Propre")
		assertErrorContains(t, err, "ne peut pas démarrer : statut ANNULE")
	})
	t.Run("déjà en cours", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")

		err := sc.StartRental(ctx, "C1", 12200, "Propre")
		assertErrorContains(t, err, "ne peut pas démarrer : statut EN_COURS")
	})
	t.Run("terminé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")
		assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12300, "Propre", ""))

		err := sc.StartRental(ctx, "C1", 12300, "Propre")
		assertErrorContains(t, err, "ne peut pas démarrer : statut TERMINE")
	})
}

func TestStartRental_AvantDateDebut(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

	err := sc.StartRental(ctx, "C1", 12100, "Propre") // transaction du 9 décembre
	assertErrorContains(t, err, "ne peut démarrer que du 2026-12-10 au 2026-12-15 (date de la transaction : 2026-12-09)")
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable {
		t.Fatal("le véhicule ne doit pas être modifié")
	}
}

func TestStartRental_ApresDateFin(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-10")
	ctx.stub.txTime = time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)

	err := sc.StartRental(ctx, "C1", 12100, "Propre")
	assertErrorContains(t, err, "ne peut démarrer que du 2026-12-09 au 2026-12-10 (date de la transaction : 2026-12-11)")
}

func TestStartRental_VehiculeEnMaintenance(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	assertNoError(t, sc.UpdateVehicleCondition(ctx, "V1", StatusMaintenance, "Pneu crevé", 12000))

	err := sc.StartRental(ctx, "C1", 12100, "Propre")
	assertErrorContains(t, err, "le véhicule V1 n'est pas disponible (état : EN_MAINTENANCE)")
	if c := mustReadContract(t, ctx, "C1"); c.Statut != ContractReserved {
		t.Fatal("le contrat doit rester RESERVE")
	}
}

func TestStartRental_KilometrageEnBaisse(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")

	err := sc.StartRental(ctx, "C1", 11999, "Propre")
	assertErrorContains(t, err, "le kilométrage ne peut pas diminuer : 12000 km enregistrés, 11999 km fournis")
}

// ---------- ReturnVehicle ----------

func TestReturnVehicle_SansDommages(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")
	ctx.stub.txTime = time.Date(2026, 12, 15, 18, 0, 0, 0, time.UTC)

	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12650, " Propre ", "   "))

	c := mustReadContract(t, ctx, "C1")
	if c.Statut != ContractFinished || c.KilometrageRetour != 12650 || c.EtatRetour != "Propre" ||
		c.Dommages != "" || c.DateRetour != "2026-12-15T18:00:00Z" || c.DateMiseAJour != "2026-12-15T18:00:00Z" {
		t.Fatalf("contrat incorrect après retour : %+v", *c)
	}
	if c.KilometrageDepart != 12100 || c.EtatDepart != "Propre" {
		t.Fatalf("les données de départ ne doivent pas changer : %+v", *c)
	}
	v := mustReadVehicle(t, ctx, "V1")
	if v.Etat != StatusAvailable || v.Kilometrage != 12650 || v.DescriptionEtat != "Propre" ||
		v.DateMiseAJour != "2026-12-15T18:00:00Z" {
		t.Fatalf("véhicule incorrect après retour : %+v", *v)
	}
}

func TestReturnVehicle_AvecDommages(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12400, "Rayure", "Pare-choc arrière rayé"))

	c := mustReadContract(t, ctx, "C1")
	if c.Statut != ContractFinished || c.Dommages != "Pare-choc arrière rayé" {
		t.Fatalf("contrat incorrect après retour : %+v", *c)
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusMaintenance || v.Kilometrage != 12400 {
		t.Fatalf("véhicule endommagé attendu EN_MAINTENANCE à 12400 km, reçu %+v", *v)
	}
}

func TestReturnVehicle_KilometrageInchangeAccepte(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12100, "Propre", ""))
}

func TestReturnVehicle_RefusePourLeClient(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	err := sc.ReturnVehicle(ctx.asMSP(ClientMSP), "C1", 12400, "Propre", "")
	assertErrorContains(t, err, "accès refusé")
	if c := mustReadContract(t, ctx, "C1"); c.Statut != ContractOngoing {
		t.Fatal("le contrat doit rester EN_COURS")
	}
}

func TestReturnVehicle_EtatRetourVide(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	err := sc.ReturnVehicle(ctx, "C1", 12400, "", "")
	assertErrorContains(t, err, "« etatRetour » est obligatoire")
}

func TestReturnVehicle_ContratInexistant(t *testing.T) {
	ctx, sc := setupContracts(t)
	err := sc.ReturnVehicle(ctx, "C404", 12400, "Propre", "")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

func TestReturnVehicle_ContratNonEnCours(t *testing.T) {
	t.Run("réservé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")

		err := sc.ReturnVehicle(ctx, "C1", 12400, "Propre", "")
		assertErrorContains(t, err, "ne peut pas être clôturé : statut RESERVE")
	})
	t.Run("déjà terminé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")
		assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12400, "Propre", ""))

		err := sc.ReturnVehicle(ctx, "C1", 12500, "Propre", "")
		assertErrorContains(t, err, "ne peut pas être clôturé : statut TERMINE")
	})
	t.Run("annulé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		assertNoError(t, sc.CancelContract(ctx, "C1"))

		err := sc.ReturnVehicle(ctx, "C1", 12400, "Propre", "")
		assertErrorContains(t, err, "ne peut pas être clôturé : statut ANNULE")
	})
}

func TestReturnVehicle_KilometrageEnBaisse(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1") // 12 100 km au départ

	err := sc.ReturnVehicle(ctx, "C1", 12099, "Propre", "")
	assertErrorContains(t, err, "le kilométrage ne peut pas diminuer : 12100 km au départ, 12099 km fournis")
	if c := mustReadContract(t, ctx, "C1"); c.Statut != ContractOngoing {
		t.Fatal("le contrat doit rester EN_COURS")
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusRented || v.Kilometrage != 12100 {
		t.Fatalf("le véhicule ne doit pas être modifié : %+v", *v)
	}
}

// ---------- CancelContract ----------

func TestCancelContract_ParAgenceOuClient(t *testing.T) {
	for _, msp := range []string{AgencyMSP, ClientMSP} {
		t.Run(msp, func(t *testing.T) {
			ctx, sc := setupContracts(t)
			reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
			ctx.stub.txTime = time.Date(2026, 12, 9, 16, 0, 0, 0, time.UTC)

			assertNoError(t, sc.CancelContract(ctx.asMSP(msp), "C1"))

			c := mustReadContract(t, ctx, "C1")
			if c.Statut != ContractCancelled || c.DateAnnulation != "2026-12-09T16:00:00Z" ||
				c.DateMiseAJour != "2026-12-09T16:00:00Z" {
				t.Fatalf("contrat incorrect après annulation : %+v", *c)
			}
			if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable {
				t.Fatalf("le véhicule doit rester DISPONIBLE, reçu %s", v.Etat)
			}
		})
	}
}

func TestCancelContract_OrganisationInconnue(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

	err := sc.CancelContract(ctx.asMSP("Org3MSP"), "C1")
	assertErrorContains(t, err, "accès refusé")
	if c := mustReadContract(t, ctx, "C1"); c.Statut != ContractReserved {
		t.Fatal("le contrat doit rester RESERVE")
	}
}

func TestCancelContract_StatutNonReserve(t *testing.T) {
	t.Run("en cours", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")

		err := sc.CancelContract(ctx, "C1")
		assertErrorContains(t, err, "ne peut pas être annulé : statut EN_COURS")
		if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusRented {
			t.Fatal("le véhicule doit rester LOUE")
		}
	})
	t.Run("terminé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")
		assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12400, "Propre", ""))

		err := sc.CancelContract(ctx, "C1")
		assertErrorContains(t, err, "ne peut pas être annulé : statut TERMINE")
	})
	t.Run("déjà annulé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
		assertNoError(t, sc.CancelContract(ctx, "C1"))

		err := sc.CancelContract(ctx, "C1")
		assertErrorContains(t, err, "ne peut pas être annulé : statut ANNULE")
	})
}

func TestCancelContract_Inexistant(t *testing.T) {
	ctx, sc := setupContracts(t)
	err := sc.CancelContract(ctx, "C404")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

// ---------- ReadContract / ContractExists ----------

func TestReadContract_AccessibleAuClient(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

	c, err := sc.ReadContract(ctx.asMSP(ClientMSP), "C1")
	assertNoError(t, err)
	if c.ID != "C1" || c.VehicleID != "V1" {
		t.Fatalf("contrat C1 attendu, reçu %+v", *c)
	}
}

func TestReadContract_Inexistant(t *testing.T) {
	_, err := (&SmartContract{}).ReadContract(newContext(ClientMSP), "C404")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

func TestReadContract_IdVide(t *testing.T) {
	_, err := (&SmartContract{}).ReadContract(newContext(ClientMSP), " ")
	assertErrorContains(t, err, "« id » est obligatoire")
}

func TestReadContract_ErreurLecture(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.getStateErr = errors.New("ledger indisponible")

	_, err := (&SmartContract{}).ReadContract(ctx, "C1")
	assertErrorContains(t, err, "impossible de lire le contrat C1")
}

func TestReadContract_DonneesCorrompues(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.state["\x00contract\x00C1\x00"] = []byte("pas du json")

	_, err := (&SmartContract{}).ReadContract(ctx, "C1")
	assertErrorContains(t, err, "données du contrat C1 illisibles")
}

func TestContractExists(t *testing.T) {
	ctx, sc := setupContracts(t)

	exists, err := sc.ContractExists(ctx, "C1")
	assertNoError(t, err)
	if exists {
		t.Fatal("C1 ne doit pas encore exister")
	}

	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	exists, err = sc.ContractExists(ctx, "C1")
	assertNoError(t, err)
	if !exists {
		t.Fatal("C1 doit exister")
	}
}

// ---------- GetAllContracts ----------

func TestGetAllContracts_Vide(t *testing.T) {
	ctx, sc := setupContracts(t) // un véhicule mais aucun contrat
	contracts, err := sc.GetAllContracts(ctx.asMSP(ClientMSP))
	assertNoError(t, err)
	if contracts == nil || len(contracts) != 0 {
		t.Fatalf("liste vide (non nil) attendue, reçu %v", contracts)
	}
}

func TestGetAllContracts_Plusieurs(t *testing.T) {
	ctx, sc := setupContracts(t)
	assertNoError(t, sc.CreateVehicle(ctx, "V2", "23456-B-1", "Peugeot", "208", 5000, ""))
	reserve(t, ctx, "C2", "2026-12-20", "2026-12-22")
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	assertNoError(t, sc.CreateContract(ctx, "C3", "V2", "CL", "2026-12-10", "2026-12-15", 90, 300))
	assertNoError(t, sc.CancelContract(ctx, "C2"))

	// Les véhicules et les entrées d'index ne doivent pas apparaître.
	contracts, err := sc.GetAllContracts(ctx.asMSP(ClientMSP))
	assertNoError(t, err)
	assertIDs(t, contracts, "C1", "C2", "C3")
}

func TestGetAllContracts_DonneesCorrompues(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.state["\x00contract\x00C1\x00"] = []byte("pas du json")

	_, err := (&SmartContract{}).GetAllContracts(ctx)
	assertErrorContains(t, err, "données de contrat illisibles")
}

// ---------- GetContractsByVehicle ----------

func TestGetContractsByVehicle_Vide(t *testing.T) {
	ctx, sc := setupContracts(t)
	contracts, err := sc.GetContractsByVehicle(ctx.asMSP(ClientMSP), "V1")
	assertNoError(t, err)
	if contracts == nil || len(contracts) != 0 {
		t.Fatalf("liste vide (non nil) attendue, reçu %v", contracts)
	}
}

func TestGetContractsByVehicle_FiltreParVehicule(t *testing.T) {
	ctx, sc := setupContracts(t)
	// V10 vérifie qu'un identifiant préfixe (V1) ne capture pas les contrats d'un autre véhicule.
	assertNoError(t, sc.CreateVehicle(ctx, "V10", "34567-D-6", "Citroën", "C3", 3000, ""))
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	reserve(t, ctx, "C2", "2026-12-20", "2026-12-22")
	assertNoError(t, sc.CancelContract(ctx, "C2"))
	assertNoError(t, sc.CreateContract(ctx, "C9", "V10", "CL", "2026-12-10", "2026-12-15", 90, 300))

	contracts, err := sc.GetContractsByVehicle(ctx.asMSP(ClientMSP), " V1 ")
	assertNoError(t, err)
	assertIDs(t, contracts, "C1", "C2") // tous statuts confondus

	contracts, err = sc.GetContractsByVehicle(ctx, "V10")
	assertNoError(t, err)
	assertIDs(t, contracts, "C9")
}

func TestGetContractsByVehicle_VehiculeInexistant(t *testing.T) {
	_, err := (&SmartContract{}).GetContractsByVehicle(newContext(ClientMSP), "V404")
	assertErrorContains(t, err, "le véhicule V404 n'existe pas")
}

func TestGetContractsByVehicle_IndexOrphelin(t *testing.T) {
	ctx, sc := setupContracts(t)
	ctx.stub.state["\x00vehicle~contract\x00V1\x00C404\x00"] = []byte{0x00}

	_, err := sc.GetContractsByVehicle(ctx, "V1")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

// ---------- UpdateVehicleCondition et locations ----------

func TestUpdateVehicleCondition_RefuseVehiculeLoue(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	for _, etat := range []string{StatusAvailable, StatusMaintenance} {
		err := sc.UpdateVehicleCondition(ctx, "V1", etat, "", 12500)
		assertErrorContains(t, err, "le véhicule V1 est en cours de location")
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusRented || v.Kilometrage != 12100 {
		t.Fatalf("le véhicule ne doit pas être modifié : %+v", *v)
	}
}

func TestUpdateVehicleCondition_RetourDeMaintenance(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")
	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12400, "Rayure", "Portière rayée"))

	assertNoError(t, sc.UpdateVehicleCondition(ctx, "V1", StatusAvailable, "Réparé", 12400))
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable {
		t.Fatalf("véhicule DISPONIBLE attendu après réparation, reçu %s", v.Etat)
	}
}
