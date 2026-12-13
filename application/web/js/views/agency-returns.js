// Agence : restitutions et état des véhicules au retour.

import { api } from '../api.js';
import { h, card, table, cellMain, reviewBadge, badge, kpi, button, segmented, clear } from '../components.js';
import { fmtDate, fmtDateTime, fmtKm, today } from '../dom.js';
import { loadClients, clientName, vehicleLabel, isOverdue, awaitingReview } from '../data.js';
import * as actions from '../actions.js';

const state = { review: 'TOUS' };

export async function render(ctx) {
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);

  ctx.setPage({ title: 'Restitutions', subtitle: 'Retours de véhicules, état constaté et avis des clients' });

  const ongoing = contracts.filter((c) => c.statut === 'EN_COURS').sort((a, b) => a.dateFin.localeCompare(b.dateFin));
  const finished = contracts.filter((c) => c.statut === 'TERMINE').sort((a, b) => b.dateRetour.localeCompare(a.dateRetour));
  const contested = finished.filter((c) => c.validationClient === 'CONTESTE');
  const pending = finished.filter(awaitingReview);
  const damaged = finished.filter((c) => c.dommages);

  const kpis = h('div', { class: 'grid grid-kpi' },
    kpi({ label: 'Véhicules à restituer', value: ongoing.length, note: `${ongoing.filter(isOverdue).length} en retard`, accent: true }),
    kpi({ label: 'Restitutions enregistrées', value: finished.length, note: `${damaged.length} avec dommages` }),
    kpi({ label: 'En attente d\'avis client', value: pending.length }),
    kpi({ label: 'Contestées', value: contested.length, note: contested.length ? 'À examiner avec le client' : 'Aucune contestation' }),
  );

  const ongoingCard = card({
    title: 'Locations en cours',
    desc: 'Enregistrez le kilométrage, l\'état constaté et les éventuels dommages',
    flush: true,
    body: table({
      caption: 'Locations en cours',
      rows: ongoing,
      emptyTitle: 'Aucune location en cours',
      columns: [
        { label: 'Contrat', render: (c) => cellMain(c.id, clientName(clients, c.clientId)) },
        { label: 'Véhicule', render: (c) => cellMain(vehicleLabel(vehicles, c.vehicleId), c.vehicleId) },
        { label: 'Départ', render: (c) => cellMain(h('span', { class: 'num nowrap' }, fmtKm(c.kilometrageDepart)), fmtDateTime(c.dateDepart)) },
        { label: 'État au départ', class: 'wrap', render: (c) => c.etatDepart },
        {
          label: 'Fin prévue',
          render: (c) => h('div', null,
            h('div', { class: 'nowrap' }, fmtDate(c.dateFin)),
            isOverdue(c) ? badge({ label: 'En retard', tone: 'danger' }) : c.dateFin === today() ? badge({ label: 'Aujourd\'hui', tone: 'warn' }) : null),
        },
        {
          label: h('span', { class: 'visually-hidden' }, 'Actions'),
          align: 'right',
          render: (c) => button('Enregistrer la restitution', {
            size: 'sm', variant: 'primary',
            onClick: async () => {
              if (await actions.returnVehicle(c, vehicles.find((v) => v.id === c.vehicleId), clients)) ctx.rerender();
            },
          }),
        },
      ],
    }),
  });

  const listBox = h('div');
  const filters = h('div');
  const reviewFilter = {
    TOUS: () => true,
    ATTENTE: awaitingReview,
    VALIDE: (c) => c.validationClient === 'VALIDE',
    CONTESTE: (c) => c.validationClient === 'CONTESTE',
  };

  function draw() {
    clear(filters).append(segmented({
      label: 'Filtrer par avis du client',
      value: state.review,
      onChange: (v) => { state.review = v; draw(); },
      options: [
        { value: 'TOUS', label: 'Toutes', count: finished.length },
        { value: 'ATTENTE', label: 'En attente', count: pending.length },
        { value: 'VALIDE', label: 'Validées', count: finished.length - pending.length - contested.length },
        { value: 'CONTESTE', label: 'Contestées', count: contested.length },
      ],
    }));
    clear(listBox).append(table({
      caption: 'Restitutions enregistrées',
      rows: finished.filter(reviewFilter[state.review]),
      emptyTitle: 'Aucune restitution',
      columns: [
        { label: 'Contrat', render: (c) => cellMain(c.id, clientName(clients, c.clientId)) },
        { label: 'Véhicule', render: (c) => cellMain(vehicleLabel(vehicles, c.vehicleId), c.vehicleId) },
        { label: 'Retour', render: (c) => cellMain(h('span', { class: 'nowrap num' }, fmtDateTime(c.dateRetour)), `${fmtKm(c.kilometrageRetour - c.kilometrageDepart)} parcourus`) },
        { label: 'État constaté', class: 'wrap', render: (c) => cellMain(c.etatRetour, c.dommages ? `Dommages : ${c.dommages}` : 'Aucun dommage') },
        { label: 'Avis client', render: (c) => cellMain(reviewBadge(c), c.motifContestation || (c.dateValidationClient ? fmtDateTime(c.dateValidationClient) : '')) },
        {
          label: h('span', { class: 'visually-hidden' }, 'Actions'),
          align: 'right',
          render: (c) => button('Détails', { size: 'sm', variant: 'ghost', onClick: () => actions.contractDetails(c, { clients, vehicles }) }),
        },
      ],
    }));
  }
  draw();

  const finishedCard = card({
    title: 'Restitutions enregistrées',
    desc: 'Le client valide ou conteste l\'état constaté depuis son espace',
    flush: true,
    actions: filters,
    body: listBox,
  });

  ctx.root.append(kpis, ongoingCard, finishedCard);
}
