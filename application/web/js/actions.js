// Fenêtres d'action (formulaires) partagées entre les pages.
// Chaque action renvoie true si une transaction a été enregistrée.

import { api } from './api.js';
import {
  h, field, row, openDialog, confirmDialog, toast, details, table, cellMain,
  contractBadge, reviewBadge, vehicleBadge,
} from './components.js';
import { today, addDays, daysBetween, fmtDate, fmtDateTime, fmtPeriod, fmtKm, fmtMad, shortTx } from './dom.js';
import { clientName, nextContractId, nextVehicleId } from './data.js';

const done = (message) => toast(message, { title: 'Transaction enregistrée' });

// ---------- Véhicules ----------

export function createVehicle(vehicles) {
  return openDialog({
    title: 'Nouveau véhicule',
    description: 'Le véhicule est enregistré à l\'état Disponible.',
    submitLabel: 'Enregistrer le véhicule',
    body: [
      row(
        field({ label: 'Identifiant', name: 'id', value: nextVehicleId(vehicles), required: true }),
        field({ label: 'Immatriculation', name: 'immatriculation', required: true, placeholder: '12345-A-6', hint: 'Format marocain : numéro, lettre, code de région' }),
      ),
      row(
        field({ label: 'Marque', name: 'marque', required: true }),
        field({ label: 'Modèle', name: 'modele', required: true }),
      ),
      field({ label: 'Kilométrage', name: 'kilometrage', type: 'number', min: 0, step: 1, value: '0', required: true }),
      field({ label: 'Description de l\'état', name: 'descriptionEtat', type: 'textarea', rows: 2, placeholder: 'Ex. Très bon état' }),
    ],
    onSubmit: async (v) => {
      await api.createVehicle({ ...v, kilometrage: Number(v.kilometrage) });
      done(`Véhicule ${v.id} enregistré.`);
    },
  });
}

export function updateCondition(vehicle) {
  return openDialog({
    title: 'Modifier l\'état du véhicule',
    description: `${vehicle.marque} ${vehicle.modele} · ${vehicle.immatriculation}`,
    body: [
      field({
        label: 'État', name: 'etat', value: vehicle.etat === 'EN_MAINTENANCE' ? 'EN_MAINTENANCE' : 'DISPONIBLE', required: true,
        options: [{ value: 'DISPONIBLE', label: 'Disponible' }, { value: 'EN_MAINTENANCE', label: 'En maintenance' }],
        hint: 'L\'état Loué est attribué uniquement au départ d\'une location.',
      }),
      field({ label: 'Kilométrage', name: 'kilometrage', type: 'number', min: vehicle.kilometrage, step: 1, value: String(vehicle.kilometrage), required: true, hint: `Minimum : ${fmtKm(vehicle.kilometrage)}` }),
      field({ label: 'Description de l\'état', name: 'descriptionEtat', type: 'textarea', rows: 3, value: vehicle.descriptionEtat }),
    ],
    onSubmit: async (v) => {
      await api.updateCondition(vehicle.id, { ...v, kilometrage: Number(v.kilometrage) });
      done(`État du véhicule ${vehicle.id} mis à jour.`);
    },
  });
}

// ---------- Contrats ----------

export function createContract({ vehicles, contracts, clients, vehicleId }) {
  const available = vehicles.filter((v) => v.etat === 'DISPONIBLE');
  const start = today();
  const summary = h('p', { class: 'hint' });

  const body = [
    row(
      field({ label: 'Numéro de contrat', name: 'id', value: nextContractId(contracts), required: true }),
      field({
        label: 'Client', name: 'clientId', required: true,
        options: [{ value: '', label: 'Sélectionner un client' }, ...clients.map((c) => ({ value: c.id, label: `${c.nom} (${c.id})` }))],
      }),
    ),
    field({
      label: 'Véhicule', name: 'vehicleId', required: true, value: vehicleId || '',
      options: [{ value: '', label: available.length ? 'Sélectionner un véhicule disponible' : 'Aucun véhicule disponible' },
        ...available.map((v) => ({ value: v.id, label: `${v.marque} ${v.modele} · ${v.immatriculation} (${v.id})` }))],
      hint: 'Seuls les véhicules à l\'état Disponible peuvent être réservés.',
    }),
    row(
      field({ label: 'Date de début', name: 'dateDebut', type: 'date', min: start, value: start, required: true }),
      field({ label: 'Date de fin', name: 'dateFin', type: 'date', min: start, value: addDays(start, 2), required: true }),
    ),
    row(
      field({ label: 'Prix total (MAD)', name: 'prix', type: 'number', min: 0.01, step: 0.01, required: true }),
      field({ label: 'Caution (MAD)', name: 'caution', type: 'number', min: 0, step: 0.01, value: '5000', required: true }),
    ),
    summary,
  ];

  const dlg = openDialog({
    title: 'Nouveau contrat de location',
    description: 'La réservation est refusée si le véhicule est déjà réservé sur une période qui chevauche.',
    submitLabel: 'Créer le contrat',
    body,
    onSubmit: async (v) => {
      await api.createContract({ ...v, prix: Number(v.prix), caution: Number(v.caution) });
      done(`Contrat ${v.id} créé.`);
    },
  });

  // Résumé de la durée, mis à jour à la saisie.
  const form = document.querySelector('dialog form');
  const update = () => {
    const d1 = form.elements.dateDebut.value;
    const d2 = form.elements.dateFin.value;
    form.elements.dateFin.min = d1 || start;
    summary.textContent = d1 && d2 && d2 >= d1
      ? `Durée : ${daysBetween(d1, d2)} jour(s), dates de début et de fin incluses.`
      : 'La date de fin doit être postérieure ou égale à la date de début.';
  };
  form.addEventListener('input', update);
  update();
  return dlg;
}

export function startRental(contract, vehicle, clients) {
  return openDialog({
    title: 'Départ du véhicule',
    description: `Contrat ${contract.id} · ${clientName(clients, contract.clientId)}`,
    submitLabel: 'Enregistrer le départ',
    body: [
      details([
        ['Véhicule', vehicle ? `${vehicle.marque} ${vehicle.modele} · ${vehicle.immatriculation}` : contract.vehicleId],
        ['Période', fmtPeriod(contract.dateDebut, contract.dateFin)],
        ['Kilométrage enregistré', vehicle ? fmtKm(vehicle.kilometrage) : ''],
      ]),
      field({ label: 'Kilométrage au départ', name: 'kilometrageDepart', type: 'number', step: 1, min: vehicle ? vehicle.kilometrage : 0, value: vehicle ? String(vehicle.kilometrage) : '', required: true }),
      field({ label: 'État au départ', name: 'etatDepart', type: 'textarea', rows: 3, required: true, value: vehicle ? vehicle.descriptionEtat : '', placeholder: 'Propreté, carburant, éventuels défauts' }),
    ],
    onSubmit: async (v) => {
      await api.startRental(contract.id, { ...v, kilometrageDepart: Number(v.kilometrageDepart) });
      done(`Location ${contract.id} démarrée. Le véhicule est maintenant loué.`);
    },
  });
}

export function returnVehicle(contract, vehicle, clients) {
  const damagesField = field({ label: 'Description des dommages', name: 'dommages', type: 'textarea', rows: 3, placeholder: 'Nature, emplacement, importance' });
  damagesField.hidden = true;
  const note = h('div', { class: 'alert alert-warn', hidden: true }, 'Le véhicule passera à l\'état En maintenance.');
  const toggle = h('input', { type: 'checkbox', name: 'avecDommages' });
  toggle.addEventListener('change', () => {
    damagesField.hidden = !toggle.checked;
    note.hidden = !toggle.checked;
    damagesField.querySelector('textarea').required = toggle.checked;
  });

  return openDialog({
    title: 'Restitution du véhicule',
    description: `Contrat ${contract.id} · ${clientName(clients, contract.clientId)}`,
    submitLabel: 'Enregistrer la restitution',
    body: [
      details([
        ['Véhicule', vehicle ? `${vehicle.marque} ${vehicle.modele} · ${vehicle.immatriculation}` : contract.vehicleId],
        ['Kilométrage au départ', fmtKm(contract.kilometrageDepart)],
        ['État au départ', contract.etatDepart],
        ['Fin prévue', fmtDate(contract.dateFin)],
      ]),
      field({ label: 'Kilométrage au retour', name: 'kilometrageRetour', type: 'number', step: 1, min: contract.kilometrageDepart, value: String(contract.kilometrageDepart), required: true, hint: `Minimum : ${fmtKm(contract.kilometrageDepart)}` }),
      field({ label: 'État constaté au retour', name: 'etatRetour', type: 'textarea', rows: 3, required: true, placeholder: 'Propreté, carburant, état général' }),
      h('label', { class: 'check' }, toggle, h('span', null, 'Des dommages ont été constatés')),
      damagesField,
      note,
    ],
    onSubmit: async (v) => {
      await api.returnVehicle(contract.id, {
        kilometrageRetour: Number(v.kilometrageRetour),
        etatRetour: v.etatRetour,
        dommages: v.avecDommages ? v.dommages : '',
      });
      done(v.avecDommages
        ? `Restitution ${contract.id} enregistrée. Véhicule mis en maintenance.`
        : `Restitution ${contract.id} enregistrée. Véhicule de nouveau disponible.`);
    },
  });
}

export function cancelContract(contract) {
  return confirmDialog({
    title: 'Annuler la réservation',
    message: `Le contrat ${contract.id} (${fmtPeriod(contract.dateDebut, contract.dateFin)}) passera au statut Annulé. Cette opération est définitive.`,
    confirmLabel: 'Annuler la réservation',
    variant: 'danger-solid',
    action: async () => {
      await api.cancelContract(contract.id);
      done(`Contrat ${contract.id} annulé.`);
    },
  });
}

// ---------- Avis du client ----------

export function validateReturn(contract) {
  return confirmDialog({
    title: 'Valider l\'état à la restitution',
    message: `Vous confirmez l'état constaté par l'agence pour le contrat ${contract.id} : « ${contract.etatRetour} »${contract.dommages ? `, dommages : « ${contract.dommages} »` : ', sans dommage'}. Votre avis est définitif et enregistré dans la blockchain.`,
    confirmLabel: 'Valider l\'état',
    action: async () => {
      await api.validateReturn(contract.id);
      done(`Restitution ${contract.id} validée.`);
    },
  });
}

export function contestReturn(contract) {
  return openDialog({
    title: 'Contester l\'état à la restitution',
    description: `Contrat ${contract.id}. Votre contestation est définitive et visible par l'agence.`,
    submitLabel: 'Envoyer la contestation',
    variant: 'danger-solid',
    body: [
      details([
        ['État constaté', contract.etatRetour],
        ['Dommages', contract.dommages || 'Aucun'],
      ]),
      field({ label: 'Motif de la contestation', name: 'motif', type: 'textarea', rows: 4, required: true, placeholder: 'Décrivez précisément ce que vous contestez' }),
    ],
    onSubmit: async (v) => {
      await api.contestReturn(contract.id, v.motif);
      done(`Contestation du contrat ${contract.id} enregistrée.`);
    },
  });
}

// ---------- Détail d'un contrat ----------

export async function contractDetails(contract, { clients, vehicles }) {
  const vehicle = vehicles.find((v) => v.id === contract.vehicleId);
  const historyBox = h('div', null, h('p', { class: 'muted' }, 'Chargement de l\'historique…'));

  const body = [
    details([
      ['Statut', contractBadge(contract.statut)],
      ['Client', `${clientName(clients, contract.clientId)} (${contract.clientId})`],
      ['Véhicule', vehicle ? `${vehicle.marque} ${vehicle.modele} · ${vehicle.immatriculation}` : contract.vehicleId],
      ['Période', `${fmtPeriod(contract.dateDebut, contract.dateFin)} (${daysBetween(contract.dateDebut, contract.dateFin)} jour(s))`],
      ['Prix', fmtMad(contract.prix)],
      ['Caution', fmtMad(contract.caution)],
      contract.dateDepart && ['Départ', `${fmtDateTime(contract.dateDepart)} · ${fmtKm(contract.kilometrageDepart)} · ${contract.etatDepart}`],
      contract.dateRetour && ['Retour', `${fmtDateTime(contract.dateRetour)} · ${fmtKm(contract.kilometrageRetour)} · ${contract.etatRetour}`],
      contract.dateRetour && ['Distance parcourue', fmtKm(contract.kilometrageRetour - contract.kilometrageDepart)],
      contract.dateRetour && ['Dommages', contract.dommages || 'Aucun'],
      contract.statut === 'TERMINE' && ['Avis du client', reviewBadge(contract)],
      contract.motifContestation && ['Motif de contestation', contract.motifContestation],
      contract.dateAnnulation && ['Annulation', fmtDateTime(contract.dateAnnulation)],
    ]),
    h('h3', { class: 'section-label' }, 'Historique dans la blockchain'),
    historyBox,
  ];

  const dlg = openDialog({ title: `Contrat ${contract.id}`, body, wide: true });

  api.contractHistory(contract.id).then((entries) => {
    historyBox.replaceChildren(table({
      caption: `Historique du contrat ${contract.id}`,
      rows: entries.slice().reverse(),
      columns: [
        { label: 'Date', render: (e) => h('span', { class: 'nowrap num' }, fmtDateTime(e.date)) },
        { label: 'Statut', render: (e) => (e.value ? contractBadge(e.value.statut) : 'Suppression') },
        { label: 'Événement', render: (e) => describeContractVersion(e.value) },
        { label: 'Transaction', render: (e) => h('span', { class: 'mono', title: e.txId }, shortTx(e.txId)) },
      ],
    }));
  }).catch((err) => historyBox.replaceChildren(h('div', { class: 'alert', role: 'alert' }, err.message)));

  return dlg;
}

function describeContractVersion(c) {
  if (!c) return '';
  if (c.validationClient === 'VALIDE') return 'Restitution validée par le client';
  if (c.validationClient === 'CONTESTE') return cellMain('Restitution contestée par le client', c.motifContestation);
  switch (c.statut) {
    case 'RESERVE': return 'Réservation créée';
    case 'EN_COURS': return cellMain('Départ du véhicule', `${fmtKm(c.kilometrageDepart)} · ${c.etatDepart}`);
    case 'TERMINE': return cellMain('Restitution', `${fmtKm(c.kilometrageRetour)} · ${c.etatRetour}${c.dommages ? ` · Dommages : ${c.dommages}` : ''}`);
    case 'ANNULE': return 'Réservation annulée';
    default: return c.statut;
  }
}

export { vehicleBadge };
