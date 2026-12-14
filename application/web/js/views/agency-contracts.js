// Agence : contrats de location.

import { api } from '../api.js';
import { h, card, table, cellMain, contractBadge, reviewBadge, segmented, searchBox, button, clear } from '../components.js';
import { fmtPeriod, fmtMad, daysBetween } from '../dom.js';
import { loadClients, clientName, vehicleLabel, canStart, byRecent } from '../data.js';
import * as actions from '../actions.js';

const state = { filter: 'TOUS', query: '' };

export async function render(ctx) {
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);
  const vehicleOf = (c) => vehicles.find((v) => v.id === c.vehicleId);

  ctx.setPage({
    title: 'Contrats',
    subtitle: 'Réservations, locations en cours et contrats clôturés',
    actions: [
      button('Nouveau contrat', { variant: 'primary', iconName: 'plus', onClick: async () => {
        if (await actions.createContract({ vehicles, contracts, clients })) ctx.rerender();
      } }),
    ],
  });

  const count = (s) => contracts.filter((c) => c.statut === s).length;
  const tableBox = h('div');
  const after = (promise) => promise.then((ok) => { if (ok) ctx.rerender(); });

  function rowActions(c) {
    const v = vehicleOf(c);
    const list = [];
    if (c.statut === 'RESERVE') {
      const startable = canStart(c) && v && v.etat === 'DISPONIBLE';
      list.push(button('Départ', {
        size: 'sm', variant: startable ? 'primary' : '',
        disabled: !startable,
        title: startable ? null : (canStart(c) ? 'Véhicule non disponible' : `Départ possible à partir du ${c.dateDebut}`),
        onClick: () => after(actions.startRental(c, v, clients)),
      }));
      list.push(button('Annuler', { size: 'sm', variant: 'danger', onClick: () => after(actions.cancelContract(c)) }));
    }
    if (c.statut === 'EN_COURS') {
      list.push(button('Restitution', { size: 'sm', variant: 'primary', onClick: () => after(actions.returnVehicle(c, v, clients)) }));
    }
    list.push(button('Détails', { size: 'sm', variant: 'ghost', onClick: () => actions.contractDetails(c, { clients, vehicles }) }));
    return h('div', { class: 'actions' }, list);
  }

  function draw() {
    const q = state.query.trim().toLowerCase();
    const rows = contracts
      .filter((c) => state.filter === 'TOUS' || c.statut === state.filter)
      .filter((c) => !q || [c.id, c.clientId, clientName(clients, c.clientId), c.vehicleId, vehicleLabel(vehicles, c.vehicleId)]
        .some((x) => x.toLowerCase().includes(q)))
      .sort(byRecent);

    clear(tableBox).append(table({
      caption: 'Liste des contrats',
      rows,
      emptyTitle: 'Aucun contrat ne correspond',
      emptyText: 'Modifiez le filtre ou la recherche.',
      columns: [
        { label: 'Contrat', render: (c) => h('span', { class: 'cell-main nowrap' }, c.id) },
        { label: 'Client', render: (c) => cellMain(clientName(clients, c.clientId), c.clientId) },
        { label: 'Véhicule', render: (c) => cellMain(vehicleLabel(vehicles, c.vehicleId), c.vehicleId) },
        { label: 'Période', render: (c) => cellMain(fmtPeriod(c.dateDebut, c.dateFin), `${daysBetween(c.dateDebut, c.dateFin)} jour(s)`) },
        { label: 'Prix', align: 'right', render: (c) => cellMain(h('span', { class: 'num nowrap' }, fmtMad(c.prix)), `Caution ${fmtMad(c.caution)}`) },
        { label: 'Statut', render: (c) => contractBadge(c.statut) },
        { label: 'Avis client', render: (c) => reviewBadge(c) },
        { label: h('span', { class: 'visually-hidden' }, 'Actions'), align: 'right', render: rowActions },
      ],
    }));
  }

  const filters = h('div');
  function drawFilters() {
    clear(filters).append(segmented({
      label: 'Filtrer par statut',
      value: state.filter,
      onChange: (value) => { state.filter = value; drawFilters(); draw(); },
      options: [
        { value: 'TOUS', label: 'Tous', count: contracts.length },
        { value: 'RESERVE', label: 'Réservés', count: count('RESERVE') },
        { value: 'EN_COURS', label: 'En cours', count: count('EN_COURS') },
        { value: 'TERMINE', label: 'Terminés', count: count('TERMINE') },
        { value: 'ANNULE', label: 'Annulés', count: count('ANNULE') },
      ],
    }));
  }

  drawFilters();
  draw();

  ctx.root.append(card({
    title: 'Contrats de location',
    flush: true,
    actions: h('div', { class: 'toolbar' },
      filters,
      searchBox({ value: state.query, placeholder: 'Contrat, client ou véhicule', label: 'Rechercher un contrat', onInput: (v) => { state.query = v; draw(); } })),
    body: tableBox,
  }));
}
