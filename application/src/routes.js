'use strict';

// API REST RentChain : une route par transaction du chaincode.
// Le rôle de l'appelant est donné par l'en-tête X-Role (agence | client) et
// détermine l'identité Fabric utilisée (Org1 ou Org2). Démo sans authentification :
// en production, ce rôle viendrait d'une session authentifiée.

const express = require('express');
const fabric = require('./fabric');
const clients = require('./clients');

const router = express.Router();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- Outils ----------

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

function role(req) {
  const r = String(req.get('X-Role') || '').toLowerCase();
  if (r !== 'agence' && r !== 'client') {
    throw new HttpError(400, 'En-tête X-Role manquant ou invalide (valeurs : agence, client).');
  }
  return r;
}

function text(body, field, { required = false } = {}) {
  const v = body[field] === undefined || body[field] === null ? '' : String(body[field]);
  if (required && v.trim() === '') throw new HttpError(400, `Le champ « ${field} » est obligatoire.`);
  return v;
}

function integer(body, field) {
  const n = Number(body[field]);
  if (body[field] === '' || body[field] === undefined || !Number.isInteger(n)) {
    throw new HttpError(400, `Le champ « ${field} » doit être un nombre entier.`);
  }
  return n;
}

function decimal(body, field) {
  const n = Number(body[field]);
  if (body[field] === '' || body[field] === undefined || !Number.isFinite(n)) {
    throw new HttpError(400, `Le champ « ${field} » doit être un nombre.`);
  }
  return n;
}

const read = (fn, args = () => []) => wrap(async (req, res) => {
  res.json(await fabric.evaluate(role(req), fn, ...args(req)));
});

const write = (fn, args, status = 200) => wrap(async (req, res) => {
  const r = role(req);
  const values = args(req);
  await fabric.submit(r, fn, ...values);
  res.status(status).json({ ok: true, transaction: fn });
});

// ---------- Santé ----------

router.get('/health', wrap(async (req, res) => {
  const started = Date.now();
  await fabric.evaluate('agence', 'GetAllVehicles');
  res.json({ ok: true, fabric: 'connecté', latenceMs: Date.now() - started });
}));

// ---------- Clients (annuaire hors blockchain) ----------

router.get('/clients', (req, res) => res.json(clients.all()));
router.get('/clients/:id', (req, res) => {
  const c = clients.find(req.params.id);
  if (!c) return res.status(404).json({ error: `Client ${req.params.id} inconnu.` });
  return res.json(c);
});

// ---------- Véhicules ----------

router.get('/vehicles', read('GetAllVehicles'));
router.get('/vehicles/:id', read('ReadVehicle', (req) => [req.params.id]));
router.get('/vehicles/:id/exists', read('VehicleExists', (req) => [req.params.id]));
router.get('/vehicles/:id/history', read('GetVehicleHistory', (req) => [req.params.id]));
router.get('/vehicles/:id/contracts', read('GetContractsByVehicle', (req) => [req.params.id]));

router.post('/vehicles', write('CreateVehicle', (req) => [
  text(req.body, 'id', { required: true }),
  text(req.body, 'immatriculation', { required: true }),
  text(req.body, 'marque', { required: true }),
  text(req.body, 'modele', { required: true }),
  integer(req.body, 'kilometrage'),
  text(req.body, 'descriptionEtat'),
], 201));

router.put('/vehicles/:id/condition', write('UpdateVehicleCondition', (req) => [
  req.params.id,
  text(req.body, 'etat', { required: true }),
  text(req.body, 'descriptionEtat'),
  integer(req.body, 'kilometrage'),
]));

// ---------- Contrats ----------

router.get('/contracts', read('GetAllContracts'));
router.get('/contracts/:id', read('ReadContract', (req) => [req.params.id]));
router.get('/contracts/:id/exists', read('ContractExists', (req) => [req.params.id]));
router.get('/contracts/:id/history', read('GetContractHistory', (req) => [req.params.id]));

router.post('/contracts', write('CreateContract', (req) => [
  text(req.body, 'id', { required: true }),
  text(req.body, 'vehicleId', { required: true }),
  text(req.body, 'clientId', { required: true }),
  text(req.body, 'dateDebut', { required: true }),
  text(req.body, 'dateFin', { required: true }),
  decimal(req.body, 'prix'),
  decimal(req.body, 'caution'),
], 201));

router.post('/contracts/:id/start', write('StartRental', (req) => [
  req.params.id,
  integer(req.body, 'kilometrageDepart'),
  text(req.body, 'etatDepart', { required: true }),
]));

router.post('/contracts/:id/return', write('ReturnVehicle', (req) => [
  req.params.id,
  integer(req.body, 'kilometrageRetour'),
  text(req.body, 'etatRetour', { required: true }),
  text(req.body, 'dommages'),
]));

router.post('/contracts/:id/cancel', write('CancelContract', (req) => [req.params.id]));
router.post('/contracts/:id/validate', write('ValidateReturn', (req) => [req.params.id]));
router.post('/contracts/:id/contest', write('ContestReturn', (req) => [
  req.params.id,
  text(req.body, 'motif', { required: true }),
]));

// ---------- Erreurs ----------

router.use((req, res) => res.status(404).json({ error: `Route inconnue : ${req.method} ${req.originalUrl}` }));

// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Corps JSON invalide.' });
  const { status, message } = fabric.describeError(err);
  if (status >= 500) console.error(`[api] ${req.method} ${req.originalUrl} :`, err);
  return res.status(status).json({ error: message });
});

module.exports = router;
