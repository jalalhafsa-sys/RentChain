'use strict';

// API REST RentChain : une route par transaction du chaincode.
// Le rôle de l'appelant (agence | client) et donc l'identité Fabric utilisée
// (Org1 ou Org2) viennent uniquement de la session ouverte par /auth/login.
// Sans session : 401. Client sur une route réservée à l'agence : 403.

const express = require('express');
const fabric = require('./fabric');
const clients = require('./clients');
const auth = require('./auth');

const router = express.Router();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- Outils ----------

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

const role = (req) => req.session.user.role;
const isClient = (req) => role(req) === 'client';
const ownContract = (req, c) => !isClient(req) || (c && c.clientId === req.session.user.clientId);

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

/** Un client n'agit que sur ses propres contrats. */
async function checkOwnContract(req) {
  if (!isClient(req)) return;
  const c = await fabric.evaluate('client', 'ReadContract', req.params.id);
  if (!ownContract(req, c)) throw new HttpError(403, 'Accès refusé : ce contrat ne vous appartient pas.');
}

const read = (fn, args = () => []) => wrap(async (req, res) => {
  res.json(await fabric.evaluate(role(req), fn, ...args(req)));
});

const write = (fn, args, status = 200) => wrap(async (req, res) => {
  const values = args(req);
  await fabric.submit(role(req), fn, ...values);
  res.status(status).json({ ok: true, transaction: fn });
});

const agencyOnly = auth.requireRole('agence');

// ---------- Authentification ----------

// Limite simple des échecs de connexion par adresse IP.
const failures = new Map(); // ip -> { n, until }
const MAX_FAILURES = 10;
const LOCK_MS = 15 * 60 * 1000;

router.post('/auth/login', wrap(async (req, res) => {
  const ip = req.ip;
  const f = failures.get(ip);
  if (f && f.n >= MAX_FAILURES && f.until > Date.now()) {
    throw new HttpError(429, 'Trop de tentatives de connexion. Réessayez dans quelques minutes.');
  }
  const user = await auth.verify(req.body && req.body.username, req.body && req.body.password);
  if (!user) {
    const cur = f && f.until > Date.now() ? f : { n: 0 };
    failures.set(ip, { n: cur.n + 1, until: Date.now() + LOCK_MS });
    throw new HttpError(401, 'Identifiant ou mot de passe incorrect.');
  }
  failures.delete(ip);
  // Nouvel identifiant de session à la connexion (pas de fixation de session).
  await new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
  req.session.user = auth.publicUser(user);
  res.json(req.session.user);
}));

router.post('/auth/logout', (req, res, next) => {
  if (!req.session) return res.status(204).end();
  return req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('rentchain.sid', { httpOnly: true, sameSite: 'strict' });
    return res.status(204).end();
  });
});

// Toutes les routes suivantes exigent une session.
router.use(auth.requireAuth);

router.get('/auth/me', (req, res) => res.json(req.session.user));

// ---------- Santé ----------

router.get('/health', wrap(async (req, res) => {
  const started = Date.now();
  await fabric.evaluate(role(req), 'GetAllVehicles');
  res.json({ ok: true, fabric: 'connecté', latenceMs: Date.now() - started });
}));

// ---------- Clients (annuaire hors blockchain) ----------

router.get('/clients', (req, res) => {
  res.json(isClient(req) ? [clients.find(req.session.user.clientId)].filter(Boolean) : clients.all());
});
router.get('/clients/:id', (req, res) => {
  if (isClient(req) && req.params.id !== req.session.user.clientId) {
    return res.status(403).json({ error: 'Accès refusé.' });
  }
  const c = clients.find(req.params.id);
  if (!c) return res.status(404).json({ error: `Client ${req.params.id} inconnu.` });
  return res.json(c);
});

// ---------- Véhicules ----------

router.get('/vehicles', read('GetAllVehicles'));
router.get('/vehicles/:id', read('ReadVehicle', (req) => [req.params.id]));
router.get('/vehicles/:id/exists', read('VehicleExists', (req) => [req.params.id]));
router.get('/vehicles/:id/history', read('GetVehicleHistory', (req) => [req.params.id]));
router.get('/vehicles/:id/contracts', wrap(async (req, res) => {
  const list = await fabric.evaluate(role(req), 'GetContractsByVehicle', req.params.id);
  res.json(list.filter((c) => ownContract(req, c)));
}));

router.post('/vehicles', agencyOnly, write('CreateVehicle', (req) => [
  text(req.body, 'id', { required: true }),
  text(req.body, 'immatriculation', { required: true }),
  text(req.body, 'marque', { required: true }),
  text(req.body, 'modele', { required: true }),
  integer(req.body, 'kilometrage'),
  text(req.body, 'descriptionEtat'),
], 201));

router.put('/vehicles/:id/condition', agencyOnly, write('UpdateVehicleCondition', (req) => [
  req.params.id,
  text(req.body, 'etat', { required: true }),
  text(req.body, 'descriptionEtat'),
  integer(req.body, 'kilometrage'),
]));

// ---------- Contrats ----------

router.get('/contracts', wrap(async (req, res) => {
  const list = await fabric.evaluate(role(req), 'GetAllContracts');
  res.json(list.filter((c) => ownContract(req, c)));
}));

router.get('/contracts/:id', wrap(async (req, res) => {
  const c = await fabric.evaluate(role(req), 'ReadContract', req.params.id);
  if (!ownContract(req, c)) throw new HttpError(403, 'Accès refusé : ce contrat ne vous appartient pas.');
  res.json(c);
}));

router.get('/contracts/:id/exists', read('ContractExists', (req) => [req.params.id]));

router.get('/contracts/:id/history', wrap(async (req, res) => {
  await checkOwnContract(req);
  res.json(await fabric.evaluate(role(req), 'GetContractHistory', req.params.id));
}));

router.post('/contracts', agencyOnly, write('CreateContract', (req) => [
  text(req.body, 'id', { required: true }),
  text(req.body, 'vehicleId', { required: true }),
  text(req.body, 'clientId', { required: true }),
  text(req.body, 'dateDebut', { required: true }),
  text(req.body, 'dateFin', { required: true }),
  decimal(req.body, 'prix'),
  decimal(req.body, 'caution'),
], 201));

router.post('/contracts/:id/start', agencyOnly, write('StartRental', (req) => [
  req.params.id,
  integer(req.body, 'kilometrageDepart'),
  text(req.body, 'etatDepart', { required: true }),
]));

router.post('/contracts/:id/return', agencyOnly, write('ReturnVehicle', (req) => [
  req.params.id,
  integer(req.body, 'kilometrageRetour'),
  text(req.body, 'etatRetour', { required: true }),
  text(req.body, 'dommages'),
]));

// Routes ouvertes au client, sur ses propres contrats uniquement.
const own = (req, res, next) => checkOwnContract(req).then(() => next(), next);

router.post('/contracts/:id/cancel', own, write('CancelContract', (req) => [req.params.id]));
router.post('/contracts/:id/validate', own, write('ValidateReturn', (req) => [req.params.id]));
router.post('/contracts/:id/contest', own, write('ContestReturn', (req) => [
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
