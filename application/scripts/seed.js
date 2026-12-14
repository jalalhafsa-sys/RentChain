'use strict';

// Données de démo RentChain : agence Rent Agency (Casablanca), cliente Hafsa Jalal. Toutes les opérations passent par le chaincode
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

// Parc de l'agence Rent Agency (Casablanca) : plaques marocaines, montants en MAD.
const VEHICLES = [
  ['V-001', '12345-A-6', 'Dacia', 'Logan', 18450, 'Très bon état'],
  ['V-002', '48210-B-1', 'Renault', 'Clio', 32120, 'Bon état, légère usure des sièges'],
  ['V-003', '30517-D-40', 'Peugeot', '208', 41870, 'Très bon état'],
  ['V-004', '77342-H-6', 'Dacia', 'Sandero', 25600, 'Bon état'],
  ['V-005', '25891-A-1', 'Hyundai', 'Accent', 12980, 'Très bon état'],
  ['V-006', '61408-W-6', 'Dacia', 'Duster', 54210, 'Bon état'],
  ['V-007', '90236-B-6', 'Kia', 'Picanto', 8730, 'Neuf'],
  ['V-008', '15674-D-1', 'Fiat', 'Tipo', 29340, 'Très bon état'],
];

// Cliente unique de la démo (annuaire : src/clients.js).
const HAFSA = 'CLI-1001';

// [transaction, rôle, arguments, libellé]
const STEPS = [
  // Location en cours : Casablanca -> Marrakech
  ['CreateContract', AG, ['CT-2026-0001', 'V-001', HAFSA, day(0), day(4), 1500, 5000], 'réservation V-001'],
  ['StartRental', AG, ['CT-2026-0001', 18452, 'Propre, plein fait, départ agence Casablanca pour Marrakech'], 'départ V-001'],
  // Restitution sans dommage, en attente de l'avis de la cliente
  ['CreateContract', AG, ['CT-2026-0002', 'V-002', HAFSA, day(0), day(2), 900, 4000], 'réservation V-002'],
  ['StartRental', AG, ['CT-2026-0002', 32120, 'Propre, plein fait, départ Casablanca pour Rabat'], 'départ V-002'],
  ['ReturnVehicle', AG, ['CT-2026-0002', 32486, 'Propre, plein fait, retour de Rabat', ''], 'restitution V-002'],
  // Restitution avec dommages, contestée par la cliente
  ['CreateContract', AG, ['CT-2026-0003', 'V-003', HAFSA, day(0), day(3), 1400, 5000], 'réservation V-003'],
  ['StartRental', AG, ['CT-2026-0003', 41870, 'Propre, plein fait, départ Casablanca pour Tanger'], 'départ V-003'],
  ['ReturnVehicle', AG, ['CT-2026-0003', 42548, 'Rayure portière arrière gauche, retour de Tanger',
    'Rayure de 12 cm sur la portière arrière gauche'], 'restitution V-003 avec dommages'],
  ['ContestReturn', CL, ['CT-2026-0003', 'La rayure était déjà présente au départ de Casablanca, visible sur les photos de prise en charge.'],
    'contestation CT-2026-0003'],
  // Restitution validée par la cliente
  ['CreateContract', AG, ['CT-2026-0004', 'V-004', HAFSA, day(0), day(1), 560, 4000], 'réservation V-004'],
  ['StartRental', AG, ['CT-2026-0004', 25600, 'Propre, départ Casablanca'], 'départ V-004'],
  ['ReturnVehicle', AG, ['CT-2026-0004', 25791, 'Propre, retour de Mohammedia', ''], 'restitution V-004'],
  ['ValidateReturn', CL, ['CT-2026-0004'], 'validation CT-2026-0004'],
  // Réservations à venir : Fès, Agadir, Essaouira
  ['CreateContract', AG, ['CT-2026-0005', 'V-005', HAFSA, day(3), day(7), 1750, 5000], 'réservation V-005 (Fès)'],
  ['CreateContract', AG, ['CT-2026-0006', 'V-004', HAFSA, day(8), day(12), 1400, 4000], 'réservation V-004 (Agadir)'],
  ['CreateContract', AG, ['CT-2026-0008', 'V-008', HAFSA, day(14), day(18), 2000, 5000], 'réservation V-008 (Essaouira)'],
  // Réservation annulée par la cliente
  ['CreateContract', AG, ['CT-2026-0007', 'V-007', HAFSA, day(2), day(6), 1250, 3000], 'réservation V-007'],
  ['CancelContract', CL, ['CT-2026-0007'], 'annulation CT-2026-0007'],
  // Véhicule en maintenance
  ['UpdateVehicleCondition', AG, ['V-006', 'EN_MAINTENANCE', 'Révision des 55 000 km au garage de Casablanca', 54210], 'maintenance V-006'],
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
