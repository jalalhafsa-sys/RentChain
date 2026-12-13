'use strict';

// Vérification de bout en bout du chaincode déployé, via Fabric Gateway :
// véhicule -> contrat -> départ -> restitution avec état -> avis du client -> historique.
// Utilise des identifiants uniques (préfixe TEST-) : à lancer sur un réseau de test.
//
//   node scripts/smoke.js

const assert = require('assert/strict');
const fabric = require('../src/fabric');

const today = new Date().toISOString().slice(0, 10);
const suffix = Date.now().toString(36).toUpperCase();
const V = `TEST-V-${suffix}`;
const C = `TEST-C-${suffix}`;

let step = 0;
async function check(label, fn) {
  step += 1;
  const t = Date.now();
  await fn();
  console.log(`  ok  ${String(step).padStart(2)}. ${label} (${Date.now() - t} ms)`);
}

async function expectRefused(promise, fragment) {
  try {
    await promise;
  } catch (err) {
    const { message } = fabric.describeError(err);
    assert.match(message, new RegExp(fragment), `message inattendu : ${message}`);
    return;
  }
  assert.fail(`refus attendu (${fragment})`);
}

async function main() {
  console.log(`Vérification du chaincode (véhicule ${V}, contrat ${C})`);

  await check('Agence : CreateVehicle', () =>
    fabric.submit('agence', 'CreateVehicle', V, 'TT-000-TT', 'Renault', 'Mégane', 10000, 'Bon état'));

  await check('Client : CreateVehicle refusé', () =>
    expectRefused(fabric.submit('client', 'CreateVehicle', `${V}-X`, 'X', 'X', 'X', 0, ''), 'accès refusé'));

  await check('Client : ReadVehicle', async () => {
    const v = await fabric.evaluate('client', 'ReadVehicle', V);
    assert.equal(v.etat, 'DISPONIBLE');
    assert.equal(v.kilometrage, 10000);
  });

  await check('Agence : CreateContract', () =>
    fabric.submit('agence', 'CreateContract', C, V, 'CLI-1001', today, today, 80, 300));

  await check('Agence : CreateContract en chevauchement refusé', () =>
    expectRefused(fabric.submit('agence', 'CreateContract', `${C}-X`, V, 'CLI-1002', today, today, 80, 300),
      'déjà réservé'));

  await check('Agence : StartRental', async () => {
    await fabric.submit('agence', 'StartRental', C, 10005, 'Propre');
    assert.equal((await fabric.evaluate('agence', 'ReadVehicle', V)).etat, 'LOUE');
  });

  await check('Agence : ReturnVehicle avec état et dommages', async () => {
    await fabric.submit('agence', 'ReturnVehicle', C, 10240, 'Rayure pare-choc', 'Rayure de 5 cm sur le pare-choc avant');
    const c = await fabric.evaluate('agence', 'ReadContract', C);
    assert.equal(c.statut, 'TERMINE');
    assert.equal(c.kilometrageRetour, 10240);
    const v = await fabric.evaluate('agence', 'ReadVehicle', V);
    assert.equal(v.etat, 'EN_MAINTENANCE');
    assert.equal(v.kilometrage, 10240);
  });

  await check('Client : ContestReturn', async () => {
    await fabric.submit('client', 'ContestReturn', C, 'Rayure présente au départ');
    assert.equal((await fabric.evaluate('client', 'ReadContract', C)).validationClient, 'CONTESTE');
  });

  await check('Client : GetVehicleHistory', async () => {
    const h = await fabric.evaluate('client', 'GetVehicleHistory', V);
    assert.deepEqual(h.map((e) => e.value.etat), ['DISPONIBLE', 'LOUE', 'EN_MAINTENANCE']);
    assert.ok(h.every((e) => e.txId && e.date && e.isDelete === false));
  });

  await check('Client : GetContractHistory', async () => {
    const h = await fabric.evaluate('client', 'GetContractHistory', C);
    assert.deepEqual(h.map((e) => e.value.statut), ['RESERVE', 'EN_COURS', 'TERMINE', 'TERMINE']);
    assert.equal(h[3].value.validationClient, 'CONTESTE');
  });

  console.log(`Chaincode vérifié : ${step} étapes réussies.`);
}

main()
  .catch((err) => {
    console.error(`ÉCHEC : ${err instanceof assert.AssertionError ? err.message : fabric.describeError(err).message}`);
    process.exitCode = 1;
  })
  .finally(() => fabric.close());
