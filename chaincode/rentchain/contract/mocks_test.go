package contract

import (
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/v2/pkg/cid"
	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Mocks écrits à la main : chaque mock embarque l'interface Fabric complète
// (laissée à nil) et ne réimplémente que les méthodes utilisées par le chaincode.
// Une méthode non réimplémentée provoque un panic, ce qui signale tout de suite
// un appel imprévu.

// ---------- Stub (world state en mémoire) ----------

type mockStub struct {
	shim.ChaincodeStubInterface

	state       map[string][]byte
	txTime      time.Time
	getStateErr error
	putStateErr error

	// Historique : chaque PutState réussi ajoute une entrée à la clé, avec
	// txID et txTime courants (à changer entre deux transactions simulées).
	history        map[string][]*queryresult.KeyModification
	txID           string
	getHistoryErr  error
	historyNextErr error
}

func newMockStub() *mockStub {
	return &mockStub{
		state:   map[string][]byte{},
		txTime:  time.Date(2026, 12, 9, 10, 0, 0, 0, time.UTC),
		history: map[string][]*queryresult.KeyModification{},
		txID:    "tx0",
	}
}

func (m *mockStub) GetState(key string) ([]byte, error) {
	if m.getStateErr != nil {
		return nil, m.getStateErr
	}
	return m.state[key], nil
}

func (m *mockStub) PutState(key string, value []byte) error {
	if m.putStateErr != nil {
		return m.putStateErr
	}
	m.state[key] = append([]byte(nil), value...)
	m.history[key] = append(m.history[key], &queryresult.KeyModification{
		TxId:      m.txID,
		Value:     append([]byte(nil), value...),
		Timestamp: timestamppb.New(m.txTime),
		IsDelete:  false,
	})
	return nil
}

// GetHistoryForKey renvoie l'historique de la clé du plus récent au plus
// ancien, comme Fabric 2.x (constaté sur le réseau réel).
func (m *mockStub) GetHistoryForKey(key string) (shim.HistoryQueryIteratorInterface, error) {
	if m.getHistoryErr != nil {
		return nil, m.getHistoryErr
	}
	items := make([]*queryresult.KeyModification, 0, len(m.history[key]))
	for i := len(m.history[key]) - 1; i >= 0; i-- {
		items = append(items, m.history[key][i])
	}
	return &mockHistoryIterator{items: items, nextErr: m.historyNextErr}, nil
}

// CreateCompositeKey reproduit le format de Fabric : \x00 type \x00 attr1 \x00 ...
func (m *mockStub) CreateCompositeKey(objectType string, attributes []string) (string, error) {
	if objectType == "" {
		return "", errors.New("type d'objet vide")
	}
	key := "\x00" + objectType + "\x00"
	for _, a := range attributes {
		key += a + "\x00"
	}
	return key, nil
}

// SplitCompositeKey découpe une clé produite par CreateCompositeKey.
func (m *mockStub) SplitCompositeKey(compositeKey string) (string, []string, error) {
	if len(compositeKey) < 2 || !strings.HasPrefix(compositeKey, "\x00") || !strings.HasSuffix(compositeKey, "\x00") {
		return "", nil, errors.New("clé composite invalide")
	}
	parts := strings.Split(compositeKey[1:len(compositeKey)-1], "\x00")
	if len(parts) == 0 || parts[0] == "" {
		return "", nil, errors.New("clé composite invalide")
	}
	return parts[0], parts[1:], nil
}

func (m *mockStub) GetStateByPartialCompositeKey(objectType string, attributes []string) (shim.StateQueryIteratorInterface, error) {
	prefix, err := m.CreateCompositeKey(objectType, attributes)
	if err != nil {
		return nil, err
	}
	keys := make([]string, 0, len(m.state))
	for k := range m.state {
		if strings.HasPrefix(k, prefix) {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)

	it := &mockIterator{}
	for _, k := range keys {
		it.items = append(it.items, &queryresult.KV{Key: k, Value: m.state[k]})
	}
	return it, nil
}

func (m *mockStub) GetTxTimestamp() (*timestamppb.Timestamp, error) {
	return timestamppb.New(m.txTime), nil
}

// ---------- Itérateur ----------

type mockIterator struct {
	items []*queryresult.KV
	pos   int
}

func (it *mockIterator) HasNext() bool { return it.pos < len(it.items) }

func (it *mockIterator) Next() (*queryresult.KV, error) {
	if !it.HasNext() {
		return nil, errors.New("plus d'élément")
	}
	kv := it.items[it.pos]
	it.pos++
	return kv, nil
}

func (it *mockIterator) Close() error { return nil }

// ---------- Itérateur d'historique ----------

type mockHistoryIterator struct {
	items   []*queryresult.KeyModification
	pos     int
	nextErr error // si défini, renvoyé par Next
}

func (it *mockHistoryIterator) HasNext() bool { return it.pos < len(it.items) }

func (it *mockHistoryIterator) Next() (*queryresult.KeyModification, error) {
	if it.nextErr != nil {
		return nil, it.nextErr
	}
	if !it.HasNext() {
		return nil, errors.New("plus d'élément")
	}
	km := it.items[it.pos]
	it.pos++
	return km, nil
}

func (it *mockHistoryIterator) Close() error { return nil }

// ---------- Identité du client ----------

type mockClientIdentity struct {
	cid.ClientIdentity

	mspID string
	err   error
}

func (c *mockClientIdentity) GetMSPID() (string, error) { return c.mspID, c.err }

// ---------- Contexte de transaction ----------

type mockContext struct {
	stub     *mockStub
	identity *mockClientIdentity
}

func (c *mockContext) GetStub() shim.ChaincodeStubInterface  { return c.stub }
func (c *mockContext) GetClientIdentity() cid.ClientIdentity { return c.identity }

// newContext crée un contexte dont l'appelant appartient au MSP donné.
func newContext(mspID string) *mockContext {
	return &mockContext{stub: newMockStub(), identity: &mockClientIdentity{mspID: mspID}}
}

// asMSP renvoie un contexte partageant le même world state, avec un autre appelant.
func (c *mockContext) asMSP(mspID string) *mockContext {
	return &mockContext{stub: c.stub, identity: &mockClientIdentity{mspID: mspID}}
}
