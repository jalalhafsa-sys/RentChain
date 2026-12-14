'use strict';

// Vérification de bout en bout, à travers l'API HTTP et la connexion :
//   - sans session : 401 ; mauvais mot de passe : 401 ; client sur une route agence : 403 ;
//   - l'en-tête X-Role est ignoré ;
//   - véhicule -> contrat -> départ -> restitution avec état -> avis de la cliente -> historique ;
//   - déconnexion : la session n'est plus acceptée.
// L'API est démarrée dans ce processus sur un port libre ; le réseau Fabric doit tourner.
// Utilise des identifiants uniques (préfixe TEST-) : à lancer sur un réseau de test.
//
//   SMOKE_AGENCE_PASSWORD=... SMOKE_CLIENT_PASSWORD=... node scripts/smoke.js
//   (sans variables : mots de passe de démo du README)

const assert = require('assert/strict');
const fabric = require('../src/fabric');
const { createApp } = require('../src/app');

const ACCOUNTS = {
  agence: { username: 'rentagency.agence', password: process.env.SMOKE_AGENCE_PASSWORD || 'agence@2027' },
  client: { username: 'hafsa.jalal', password: process.env.SMOKE_CLIENT_PASSWORD || 'hafsa@2027' },
};
const CLIENT_ID = 'CLI-1001';

const today = new Date().toISOString().slice(0, 10);
const suffix = Date.now().toString(36).toUpperCase();
const V = `TEST-V-${suffix}`;
const C = `TEST-C-${suffix}`;

let baseUrl;

/** Petite session HTTP : garde le cookie renvoyé par le serveur. */
function httpSession() {
  let cookie = null;
  async function call(method, path, body, headers = {}) {
    const res = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch { /* corps vide */ }
    return { status: res.status, data, setCookie };
  }
  return {
    call,
    get: (p, h) => call('GET', p, undefined, h),
    post: (p, b, h) => call('POST', p, b === undefined ? {} : b, h),
    put: (p, b) => call('PUT', p, b),
    async login({ username, password }) {
      const r = await call('POST', '/auth/login', { username, password });
      assert.equal(r.status, 200, `connexion de ${username} : ${r.status} ${r.data && r.data.error}`);
      return r;
    },
  };
}

/** Écriture qui doit réussir. */
async function ok(promise, expected = 200) {
  const r = await promise;
  assert.equal(r.status, expected, `HTTP ${r.status} : ${r.data && r.data.error}`);
  return r.data;
}

let step = 0;
async function check(label, fn) {
  step += 1;
  const t = Date.now();
  await fn();
  console.log(`  ok  ${String(step).padStart(2)}. ${label} (${Date.now() - t} ms)`);
}

async function main() {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    console.log(`Vérification de bout en bout (véhicule ${V}, contrat ${C}) sur ${baseUrl}`);
    const anon = httpSession();
    const agence = httpSession();
    const client = httpSession();

    // ---------- Connexion ----------

    await check('Sans session : 401 sur /vehicles, /health et /auth/me', async () => {
      for (const p of ['/vehicles', '/health', '/auth/me', '/contracts']) {
        assert.equal((await anon.get(p)).status, 401, p);
      }
      assert.equal((await anon.post('/vehicles', {})).status, 401);
    });

    await check('En-tête X-Role ignoré sans session : 401', async () => {
      assert.equal((await anon.get('/vehicles', { 'X-Role': 'agence' })).status, 401);
      assert.equal((await anon.post('/vehicles', { id: 'X' }, { 'X-Role': 'agence' })).status, 401);
    });

    await check('Mauvais mot de passe et compte inconnu : 401', async () => {
      assert.equal((await anon.post('/auth/login', { username: ACCOUNTS.agence.username, password: 'faux' })).status, 401);
      assert.equal((await anon.post('/auth/login', { username: 'inconnu', password: 'faux' })).status, 401);
    });

    await check('Connexion agence et cliente (cookie httpOnly)', async () => {
      const a = await agence.login(ACCOUNTS.agence);
      assert.equal(a.data.role, 'agence');
      assert.equal(a.data.mspId, 'Org1MSP');
      assert.match(a.setCookie, /HttpOnly/i);
      const c = await client.login(ACCOUNTS.client);
      assert.equal(c.data.role, 'client');
      assert.equal(c.data.mspId, 'Org2MSP');
      assert.equal(c.data.clientId, CLIENT_ID);
      assert.equal((await client.get('/auth/me')).data.username, ACCOUNTS.client.username);
    });

    // ---------- Droits ----------

    await check('Cliente : routes réservées à l\'agence refusées (403), même avec X-Role: agence', async () => {
      assert.equal((await client.post('/vehicles', { id: `${V}-X` }, { 'X-Role': 'agence' })).status, 403);
      assert.equal((await client.put(`/vehicles/${V}/condition`, {})).status, 403);
      assert.equal((await client.post('/contracts', {})).status, 403);
      assert.equal((await client.post(`/contracts/${C}/start`, {})).status, 403);
      assert.equal((await client.post(`/contracts/${C}/return`, {})).status, 403);
    });

    // ---------- Parcours métier ----------

    await check('Agence : création du véhicule', () =>
      ok(agence.post('/vehicles', {
        id: V, immatriculation: '99999-A-6', marque: 'Dacia', modele: 'Logan', kilometrage: 10000, descriptionEtat: 'Bon état',
      }), 201));

    await check('Cliente : lecture du véhicule', async () => {
      const v = await ok(client.get(`/vehicles/${V}`));
      assert.equal(v.etat, 'DISPONIBLE');
      assert.equal(v.kilometrage, 10000);
    });

    await check('Agence : création du contrat', () =>
      ok(agence.post('/contracts', {
        id: C, vehicleId: V, clientId: CLIENT_ID, dateDebut: today, dateFin: today, prix: 300, caution: 3000,
      }), 201));

    await check('Agence : contrat en chevauchement refusé par le chaincode', async () => {
      const r = await agence.post('/contracts', {
        id: `${C}-X`, vehicleId: V, clientId: CLIENT_ID, dateDebut: today, dateFin: today, prix: 300, caution: 3000,
      });
      assert.equal(r.status, 400);
      assert.match(r.data.error, /déjà réservé/);
    });

    await check('Agence : départ du véhicule', async () => {
      await ok(agence.post(`/contracts/${C}/start`, { kilometrageDepart: 10005, etatDepart: 'Propre, départ Casablanca' }));
      assert.equal((await ok(agence.get(`/vehicles/${V}`))).etat, 'LOUE');
    });

    await check('Agence : restitution avec état et dommages', async () => {
      await ok(agence.post(`/contracts/${C}/return`, {
        kilometrageRetour: 10240, etatRetour: 'Rayure pare-choc, retour de Rabat', dommages: 'Rayure de 5 cm sur le pare-choc avant',
      }));
      const c = await ok(agence.get(`/contracts/${C}`));
      assert.equal(c.statut, 'TERMINE');
      assert.equal(c.kilometrageRetour, 10240);
      const v = await ok(agence.get(`/vehicles/${V}`));
      assert.equal(v.etat, 'EN_MAINTENANCE');
      assert.equal(v.kilometrage, 10240);
    });

    await check('Cliente : contestation de la restitution', async () => {
      await ok(client.post(`/contracts/${C}/contest`, { motif: 'Rayure présente au départ' }));
      assert.equal((await ok(client.get(`/contracts/${C}`))).validationClient, 'CONTESTE');
    });

    await check('Cliente : historique du véhicule', async () => {
      const h = await ok(client.get(`/vehicles/${V}/history`));
      assert.deepEqual(h.map((e) => e.value.etat), ['DISPONIBLE', 'LOUE', 'EN_MAINTENANCE']);
      assert.ok(h.every((e) => e.txId && e.date && e.isDelete === false));
    });

    await check('Cliente : historique du contrat', async () => {
      const h = await ok(client.get(`/contracts/${C}/history`));
      assert.deepEqual(h.map((e) => e.value.statut), ['RESERVE', 'EN_COURS', 'TERMINE', 'TERMINE']);
      assert.equal(h[3].value.validationClient, 'CONTESTE');
    });

    // ---------- Déconnexion ----------

    await check('Déconnexion : la session n\'est plus acceptée (401)', async () => {
      assert.equal((await client.post('/auth/logout')).status, 204);
      assert.equal((await client.get('/vehicles')).status, 401);
      assert.equal((await agence.get('/vehicles')).status, 200);
    });

    console.log(`Vérification réussie : ${step} étapes.`);
  } finally {
    server.close();
  }
}

main()
  .catch((err) => {
    console.error(`ÉCHEC : ${err instanceof assert.AssertionError ? err.message : fabric.describeError(err).message}`);
    process.exitCode = 1;
  })
  .finally(() => fabric.close());
