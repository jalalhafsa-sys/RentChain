package contract

import (
	"testing"
	"time"
)

// finishRental crée C1 sur V1, le démarre puis le clôture (sans dommages), en tant qu'Agence.
func finishRental(t *testing.T, ctx *mockContext) {
	t.Helper()
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")
	assertNoError(t, (&SmartContract{}).ReturnVehicle(ctx.asMSP(AgencyMSP), "C1", 12400, "Propre", ""))
}

// ---------- ValidateReturn ----------

func TestValidateReturn_Succes(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)
	ctx.stub.txTime = time.Date(2026, 12, 16, 9, 0, 0, 0, time.UTC)

	assertNoError(t, sc.ValidateReturn(ctx.asMSP(ClientMSP), " C1 "))

	c := mustReadContract(t, ctx, "C1")
	if c.ValidationClient != ReturnValidated || c.MotifContestation != "" ||
		c.DateValidationClient != "2026-12-16T09:00:00Z" || c.DateMiseAJour != "2026-12-16T09:00:00Z" {
		t.Fatalf("validation incorrecte : %+v", *c)
	}
	if c.Statut != ContractFinished || c.KilometrageRetour != 12400 || c.EtatRetour != "Propre" {
		t.Fatalf("le reste du contrat ne doit pas changer : %+v", *c)
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable {
		t.Fatalf("le véhicule ne doit pas changer, reçu %s", v.Etat)
	}
}

func TestValidateReturn_RefusePourLAgence(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)

	err := sc.ValidateReturn(ctx.asMSP(AgencyMSP), "C1")
	assertErrorContains(t, err, "accès refusé : seul le Client")
	if c := mustReadContract(t, ctx, "C1"); c.ValidationClient != "" {
		t.Fatal("aucun avis ne doit être enregistré")
	}
}

func TestValidateReturn_ContratNonTermine(t *testing.T) {
	t.Run("réservé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")

		err := sc.ValidateReturn(ctx.asMSP(ClientMSP), "C1")
		assertErrorContains(t, err, "ne peut pas être évaluée : statut RESERVE")
	})
	t.Run("en cours", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		start(t, ctx, "C1")

		err := sc.ValidateReturn(ctx.asMSP(ClientMSP), "C1")
		assertErrorContains(t, err, "ne peut pas être évaluée : statut EN_COURS")
	})
	t.Run("annulé", func(t *testing.T) {
		ctx, sc := setupContracts(t)
		reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
		assertNoError(t, sc.CancelContract(ctx, "C1"))

		err := sc.ValidateReturn(ctx.asMSP(ClientMSP), "C1")
		assertErrorContains(t, err, "ne peut pas être évaluée : statut ANNULE")
	})
}

func TestValidateReturn_AvisDejaDonne(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)
	client := ctx.asMSP(ClientMSP)
	assertNoError(t, sc.ValidateReturn(client, "C1"))

	err := sc.ValidateReturn(client, "C1")
	assertErrorContains(t, err, "s'est déjà prononcé sur la restitution du contrat C1 (VALIDE)")
	err = sc.ContestReturn(client, "C1", "Rayure non constatée")
	assertErrorContains(t, err, "s'est déjà prononcé sur la restitution du contrat C1 (VALIDE)")
	if c := mustReadContract(t, ctx, "C1"); c.ValidationClient != ReturnValidated {
		t.Fatal("l'avis initial doit être conservé")
	}
}

func TestValidateReturn_ContratInexistant(t *testing.T) {
	_, sc := setupContracts(t)
	err := sc.ValidateReturn(newContext(ClientMSP), "C404")
	assertErrorContains(t, err, "le contrat C404 n'existe pas")
}

// ---------- ContestReturn ----------

func TestContestReturn_Succes(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)
	ctx.stub.txTime = time.Date(2026, 12, 16, 11, 30, 0, 0, time.UTC)

	assertNoError(t, sc.ContestReturn(ctx.asMSP(ClientMSP), "C1", "  Kilométrage relevé erroné  "))

	c := mustReadContract(t, ctx, "C1")
	if c.ValidationClient != ReturnContested || c.MotifContestation != "Kilométrage relevé erroné" ||
		c.DateValidationClient != "2026-12-16T11:30:00Z" {
		t.Fatalf("contestation incorrecte : %+v", *c)
	}
	if v := mustReadVehicle(t, ctx, "V1"); v.Etat != StatusAvailable || v.Kilometrage != 12400 {
		t.Fatalf("la contestation ne modifie pas le véhicule : %+v", *v)
	}
}

func TestContestReturn_MotifObligatoire(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)

	err := sc.ContestReturn(ctx.asMSP(ClientMSP), "C1", "   ")
	assertErrorContains(t, err, "« motif » est obligatoire")
}

func TestContestReturn_RefusePourLAgence(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)

	err := sc.ContestReturn(ctx.asMSP(AgencyMSP), "C1", "Motif")
	assertErrorContains(t, err, "accès refusé : seul le Client")
}

func TestContestReturn_AvisDejaDonne(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)
	client := ctx.asMSP(ClientMSP)
	assertNoError(t, sc.ContestReturn(client, "C1", "Rayure préexistante"))

	err := sc.ValidateReturn(client, "C1")
	assertErrorContains(t, err, "s'est déjà prononcé sur la restitution du contrat C1 (CONTESTE)")
}

func TestContestReturn_ContratEnCours(t *testing.T) {
	ctx, sc := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	start(t, ctx, "C1")

	err := sc.ContestReturn(ctx.asMSP(ClientMSP), "C1", "Motif")
	assertErrorContains(t, err, "ne peut pas être évaluée : statut EN_COURS")
}

func TestReviewReturn_TraceDansLHistorique(t *testing.T) {
	ctx, sc := setupContracts(t)
	finishRental(t, ctx)
	ctx.stub.txID = "tx-avis"
	assertNoError(t, sc.ContestReturn(ctx.asMSP(ClientMSP), "C1", "Rayure préexistante"))

	h, err := sc.GetContractHistory(ctx.asMSP(AgencyMSP), "C1")
	assertNoError(t, err)
	last := h[len(h)-1]
	if last.TxID != "tx-avis" || last.Value.ValidationClient != ReturnContested ||
		last.Value.MotifContestation != "Rayure préexistante" {
		t.Fatalf("la contestation doit apparaître dans l'historique : %+v / %+v", *last, last.Value)
	}
}
