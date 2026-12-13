package contract

import (
	"errors"
	"testing"
	"time"

	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	v1Key = "\x00vehicle\x00V1\x00"
	c1Key = "\x00contract\x00C1\x00"
)

// ---------- GetVehicleHistory ----------

func TestGetVehicleHistory_Versions(t *testing.T) {
	ctx := newContext(AgencyMSP)
	sc := &SmartContract{}
	ctx.stub.txID = "tx1"
	createSample(t, ctx)
	ctx.stub.txID = "tx2"
	ctx.stub.txTime = time.Date(2026, 12, 10, 8, 30, 0, 0, time.UTC)
	assertNoError(t, sc.UpdateVehicleCondition(ctx, "V1", StatusMaintenance, "Vidange", 12500))

	// Accessible au Client, du plus ancien au plus récent.
	h, err := sc.GetVehicleHistory(ctx.asMSP(ClientMSP), " V1 ")
	assertNoError(t, err)
	if len(h) != 2 {
		t.Fatalf("2 versions attendues, reçu %d", len(h))
	}
	if h[0].TxID != "tx1" || h[0].Date != "2026-12-09T10:00:00Z" || h[0].IsDelete || h[0].Value == nil ||
		h[0].Value.Etat != StatusAvailable || h[0].Value.Kilometrage != 12000 {
		t.Fatalf("version 1 incorrecte : %+v / %+v", *h[0], h[0].Value)
	}
	if h[1].TxID != "tx2" || h[1].Date != "2026-12-10T08:30:00Z" || h[1].IsDelete || h[1].Value == nil ||
		h[1].Value.Etat != StatusMaintenance || h[1].Value.Kilometrage != 12500 || h[1].Value.DescriptionEtat != "Vidange" {
		t.Fatalf("version 2 incorrecte : %+v / %+v", *h[1], h[1].Value)
	}
}

func TestGetVehicleHistory_AccessibleALAgence(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	h, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertNoError(t, err)
	if len(h) != 1 {
		t.Fatalf("1 version attendue, reçu %d", len(h))
	}
}

func TestGetVehicleHistory_OrganisationInconnue(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)

	_, err := (&SmartContract{}).GetVehicleHistory(ctx.asMSP("Org3MSP"), "V1")
	assertErrorContains(t, err, "accès refusé")
}

func TestGetVehicleHistory_IdentiteIllisible(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.identity.err = errors.New("certificat invalide")

	_, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertErrorContains(t, err, "impossible d'identifier l'organisation")
}

func TestGetVehicleHistory_IdVide(t *testing.T) {
	_, err := (&SmartContract{}).GetVehicleHistory(newContext(ClientMSP), "  ")
	assertErrorContains(t, err, "« vehicleId » est obligatoire")
}

func TestGetVehicleHistory_Inexistant(t *testing.T) {
	_, err := (&SmartContract{}).GetVehicleHistory(newContext(ClientMSP), "V404")
	assertErrorContains(t, err, "aucun historique du véhicule V404")
}

func TestGetVehicleHistory_EntreeDeSuppression(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)
	ctx.stub.history[v1Key] = append(ctx.stub.history[v1Key], &queryresult.KeyModification{
		TxId:      "tx-del",
		Timestamp: timestamppb.New(time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)),
		IsDelete:  true,
	})

	h, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertNoError(t, err)
	if len(h) != 2 {
		t.Fatalf("2 entrées attendues, reçu %d", len(h))
	}
	if !h[1].IsDelete || h[1].Value != nil || h[1].TxID != "tx-del" || h[1].Date != "2026-12-11T12:00:00Z" {
		t.Fatalf("entrée de suppression incorrecte : %+v", *h[1])
	}
}

func TestGetVehicleHistory_SansHorodatage(t *testing.T) {
	ctx := newContext(AgencyMSP)
	createSample(t, ctx)
	ctx.stub.history[v1Key][0].Timestamp = nil

	h, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertNoError(t, err)
	if h[0].Date != "" {
		t.Fatalf("date vide attendue, reçu %q", h[0].Date)
	}
}

func TestGetVehicleHistory_VersionCorrompue(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.history[v1Key] = []*queryresult.KeyModification{
		{TxId: "tx-bad", Value: []byte("pas du json"), Timestamp: timestamppb.New(ctx.stub.txTime)},
	}

	_, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertErrorContains(t, err, "version illisible du véhicule V1 (transaction tx-bad)")
}

func TestGetVehicleHistory_ErreurLecture(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.getHistoryErr = errors.New("base d'historique désactivée")

	_, err := (&SmartContract{}).GetVehicleHistory(ctx, "V1")
	assertErrorContains(t, err, "impossible de lire l'historique du véhicule V1")
}

// ---------- GetContractHistory ----------

func TestGetHistory_CycleDeLocation(t *testing.T) {
	ctx, sc := setupContracts(t) // V1 créé par la transaction tx0
	ctx.stub.txID = "tx1"
	reserve(t, ctx, "C1", "2026-12-09", "2026-12-15")
	ctx.stub.txID = "tx2"
	ctx.stub.txTime = time.Date(2026, 12, 9, 14, 0, 0, 0, time.UTC)
	start(t, ctx, "C1")
	ctx.stub.txID = "tx3"
	ctx.stub.txTime = time.Date(2026, 12, 15, 18, 0, 0, 0, time.UTC)
	assertNoError(t, sc.ReturnVehicle(ctx, "C1", 12400, "Rayure", "Pare-choc rayé"))

	client := ctx.asMSP(ClientMSP)

	ch, err := sc.GetContractHistory(client, "C1")
	assertNoError(t, err)
	wantContract := []struct{ tx, date, statut string }{
		{"tx1", "2026-12-09T10:00:00Z", ContractReserved},
		{"tx2", "2026-12-09T14:00:00Z", ContractOngoing},
		{"tx3", "2026-12-15T18:00:00Z", ContractFinished},
	}
	if len(ch) != len(wantContract) {
		t.Fatalf("%d versions du contrat attendues, reçu %d", len(wantContract), len(ch))
	}
	for i, w := range wantContract {
		e := ch[i]
		if e.TxID != w.tx || e.Date != w.date || e.IsDelete || e.Value == nil || e.Value.Statut != w.statut {
			t.Fatalf("version %d du contrat incorrecte : %+v / %+v", i+1, *e, e.Value)
		}
	}
	if ch[2].Value.Dommages != "Pare-choc rayé" || ch[2].Value.KilometrageRetour != 12400 {
		t.Fatalf("la dernière version doit contenir le retour : %+v", *ch[2].Value)
	}

	vh, err := sc.GetVehicleHistory(client, "V1")
	assertNoError(t, err)
	// La réservation (tx1) ne modifie pas le véhicule.
	wantVehicle := []struct{ tx, etat string }{
		{"tx0", StatusAvailable},
		{"tx2", StatusRented},
		{"tx3", StatusMaintenance},
	}
	if len(vh) != len(wantVehicle) {
		t.Fatalf("%d versions du véhicule attendues, reçu %d", len(wantVehicle), len(vh))
	}
	for i, w := range wantVehicle {
		if vh[i].TxID != w.tx || vh[i].Value == nil || vh[i].Value.Etat != w.etat {
			t.Fatalf("version %d du véhicule incorrecte : %+v / %+v", i+1, *vh[i], vh[i].Value)
		}
	}
}

func TestGetContractHistory_OrganisationInconnue(t *testing.T) {
	ctx, _ := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")

	_, err := (&SmartContract{}).GetContractHistory(ctx.asMSP("Org3MSP"), "C1")
	assertErrorContains(t, err, "accès refusé")
}

func TestGetContractHistory_IdVide(t *testing.T) {
	_, err := (&SmartContract{}).GetContractHistory(newContext(ClientMSP), "")
	assertErrorContains(t, err, "« contractId » est obligatoire")
}

func TestGetContractHistory_Inexistant(t *testing.T) {
	_, err := (&SmartContract{}).GetContractHistory(newContext(ClientMSP), "C404")
	assertErrorContains(t, err, "aucun historique du contrat C404")
}

func TestGetContractHistory_EntreeDeSuppression(t *testing.T) {
	ctx, _ := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	ctx.stub.history[c1Key] = append(ctx.stub.history[c1Key], &queryresult.KeyModification{
		TxId: "tx-del", IsDelete: true, Timestamp: timestamppb.New(time.Date(2026, 12, 11, 8, 0, 0, 0, time.UTC)),
	})

	h, err := (&SmartContract{}).GetContractHistory(ctx, "C1")
	assertNoError(t, err)
	if len(h) != 2 || !h[1].IsDelete || h[1].Value != nil || h[1].Date != "2026-12-11T08:00:00Z" {
		t.Fatalf("entrée de suppression incorrecte : %+v", h)
	}
}

func TestGetContractHistory_VersionCorrompue(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.history[c1Key] = []*queryresult.KeyModification{{TxId: "tx-bad", Value: []byte("{")}}

	_, err := (&SmartContract{}).GetContractHistory(ctx, "C1")
	assertErrorContains(t, err, "version illisible du contrat C1 (transaction tx-bad)")
}

func TestGetContractHistory_ErreurLecture(t *testing.T) {
	ctx := newContext(AgencyMSP)
	ctx.stub.getHistoryErr = errors.New("ledger indisponible")

	_, err := (&SmartContract{}).GetContractHistory(ctx, "C1")
	assertErrorContains(t, err, "impossible de lire l'historique du contrat C1")
}

func TestGetContractHistory_ErreurParcours(t *testing.T) {
	ctx, _ := setupContracts(t)
	reserve(t, ctx, "C1", "2026-12-10", "2026-12-15")
	ctx.stub.historyNextErr = errors.New("itérateur interrompu")

	_, err := (&SmartContract{}).GetContractHistory(ctx, "C1")
	assertErrorContains(t, err, "erreur pendant le parcours de l'historique du contrat C1")
}
