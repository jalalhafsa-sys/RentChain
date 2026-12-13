'use strict';

// Données de démo RentChain Auto. Toutes les opérations passent par le chaincode
// (mêmes règles que l'application). Sans effet si des véhicules existent déjà.
//
//   node scripts/seed.js

const fabric = require('../src/fabric');

const AG = 'agence';
const CL = 'client';

// Dates en UTC, comme le chaincode (date de la transaction).
function day(offset) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

const VEHICLES = [
  ['V-001', 'GA-214-KL', 'Peugeot', '208', 18450, 'Très bon état'],
  ['V-002', 'GB-587-MR', 'Renault', 'Clio', 32120, 'Bon état, légère usure des sièges'],
  ['V-003', 'FZ-903-TS', 'Tesla', 'Model 3', 41870, 'Très bon état'],
  ['V-004', 'GC-118-VW', 'Volkswagen', 'Golf', 25600, 'Bon état'],
  ['V-005', 'GD-342-TY', 'Toyota', 'Yaris Hybrid', 12980, 'Très bon état'],
  ['V-006', 'FY-776-CA', 'Citroën', 'C5 Aircross', 54210, 'Bon état'],
  ['V-007', 'GE-451-DD', 'Dacia', 'Duster', 8730, 'Neuf'],
  ['V-008', 'GF-629-BM', 'BMW', 'Série 1', 29340, 'Très bon état'],
];

// [transaction, rôle, arguments, libellé]
const STEPS = [
  // Location en cours
  ['CreateContract', AG, ['CT-2026-0001', 'V-001', 'CLI-1001', day(0), day(4), 196, 600], 'réservation V-001'],
  ['StartRental', AG, ['CT-2026-0001', 18452, 'Propre, plein fait'], 'départ V-001'],
  // Restitution sans dommage, en attente de l'avis du client
  ['CreateContract', AG, ['CT-2026-0002', 'V-002', 'CLI-1002', day(0), day(2), 98, 400], 'réservation V-002'],
  ['StartRental', AG, ['CT-2026-0002', 32120, 'Propre, plein fait'], 'départ V-002'],
  ['ReturnVehicle', AG, ['CT-2026-0002', 32486, 'Propre, plein fait', ''], 'restitution V-002'],
  // Restitution avec dommages, contestée par le client
  ['CreateContract', AG, ['CT-2026-0003', 'V-003', 'CLI-1003', day(0), day(3), 356, 1500], 'réservation V-003'],
  ['StartRental', AG, ['CT-2026-0003', 41870, 'Propre, batterie 90 %'], 'départ V-003'],
  ['ReturnVehicle', AG, ['CT-2026-0003', 42118, 'Rayure portière arrière gauche',
    'Rayure de 12 cm sur la portière arrière gauche'], 'restitution V-003 avec dommages'],
  ['ContestReturn', CL, ['CT-2026-0003', 'La rayure était déjà présente au départ, visible sur les photos de prise en charge.'],
    'contestation CT-2026-0003'],
  // Restitution validée par le client
  ['CreateContract', AG, ['CT-2026-0004', 'V-004', 'CLI-1001', day(0), day(1), 74, 500], 'réservation V-004'],
  ['StartRental', AG, ['CT-2026-0004', 25600, 'Propre'], 'départ V-004'],
  ['ReturnVehicle', AG, ['CT-2026-0004', 25791, 'Propre', ''], 'restitution V-004'],
  ['ValidateReturn', CL, ['CT-2026-0004'], 'validation CT-2026-0004'],
  // Réservations à venir
  ['CreateContract', AG, ['CT-2026-0005', 'V-005', 'CLI-1004', day(3), day(7), 215, 500], 'réservation V-005'],
  ['CreateContract', AG, ['CT-2026-0006', 'V-004', 'CLI-1002', day(5), day(9), 185, 500], 'réservation V-004'],
  ['CreateContract', AG, ['CT-2026-0009', 'V-002', 'CLI-1003', day(10), day(14), 245, 400], 'réservation V-002'],
  // Réservation annulée
  ['CreateContract', AG, ['CT-2026-0007', 'V-007', 'CLI-1003', day(2), day(6), 160, 500], 'réservation V-007'],
  ['CancelContract', CL, ['CT-2026-0007'], 'annulation CT-2026-0007'],
  // Seconde location en cours
  ['CreateContract', AG, ['CT-2026-0008', 'V-008', 'CLI-1004', day(0), day(5), 390, 1200], 'réservation V-008'],
  ['StartRental', AG, ['CT-2026-0008', 29340, 'Propre, plein fait'], 'départ V-008'],
  // Véhicule en maintenance
  ['UpdateVehicleCondition', AG, ['V-006', 'EN_MAINTENANCE', 'Révision des 55 000 km', 54210], 'maintenance V-006'],
];

async function main() {
  const existing = await fabric.evaluate(AG, 'GetAllVehicles');
  if (existing.length > 0) {
    console.log(`Données déjà présentes (${existing.length} véhicules) : rien à faire.`);
    return;
  }

  const total = VEHICLES.length + STEPS.length;
  let n = 0;
  const log = (label) => console.log(`[${String(++n).padStart(2)}/${total}] ${label}`);

  for (const v of VEHICLES) {
    await fabric.submit(AG, 'CreateVehicle', ...v);
    log(`véhicule ${v[0]} (${v[2]} ${v[3]})`);
  }
  for (const [fn, who, args, label] of STEPS) {
    await fabric.submit(who, fn, ...args);
    log(label);
  }
  console.log('Données de démo enregistrées dans le registre.');
}

main()
  .catch((err) => {
    const { message } = fabric.describeError(err);
    console.error(`Échec du pré-remplissage : ${message}`);
    process.exitCode = 1;
  })
  .finally(() => fabric.close());
