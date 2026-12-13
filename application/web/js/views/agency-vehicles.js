// Agence : parc de véhicules.

import { api } from '../api.js';
import { h, card, table, cellMain, vehicleBadge, segmented, searchBox, button, clear } from '../components.js';
import { fmtKm, fmtDateTime } from '../dom.js';
import { loadClients } from '../data.js';
import * as actions from '../actions.js';

const state = { filter: 'TOUS', query: '' };

export async function render(ctx) {
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);

  ctx.setPage({
    title: 'Véhicules',
    subtitle: 'Parc de l\'agence et état de chaque véhicule',
    actions: [
      button('Nouveau véhicule', { variant: 'primary', iconName: 'plus', onClick: async () => {
        if (await actions.createVehicle(vehicles)) ctx.rerender();
      } }),
    ],
  });

  const count = (s) => vehicles.filter((v) => v.etat === s).length;
  const tableBox = h('div');

  function draw() {
    const q = state.query.trim().toLowerCase();
    const rows = vehicles
      .filter((v) => state.filter === 'TOUS' || v.etat === state.filter)
      .filter((v) => !q || [v.id, v.immatriculation, v.marque, v.modele].some((x) => x.toLowerCase().includes(q)))
      .sort((a, b) => a.id.localeCompare(b.id));

    clear(tableBox).append(table({
      caption: 'Liste des véhicules',
      rows,
      emptyTitle: 'Aucun véhicule ne correspond',
      emptyText: 'Modifiez le filtre ou la recherche.',
      columns: [
        { label: 'Véhicule', render: (v) => cellMain(`${v.marque} ${v.modele}`, v.id) },
        { label: 'Immatriculation', render: (v) => h('span', { class: 'mono' }, v.immatriculation) },
        { label: 'Kilométrage', align: 'right', render: (v) => h('span', { class: 'num nowrap' }, fmtKm(v.kilometrage)) },
        { label: 'État', render: (v) => vehicleBadge(v.etat) },
        { label: 'Description de l\'état', class: 'wrap', render: (v) => v.descriptionEtat || h('span', { class: 'subtle' }, '—') },
        { label: 'Mise à jour', render: (v) => h('span', { class: 'nowrap subtle num' }, fmtDateTime(v.dateMiseAJour)) },
        {
          label: h('span', { class: 'visually-hidden' }, 'Actions'),
          align: 'right',
          render: (v) => h('div', { class: 'actions' },
            v.etat === 'DISPONIBLE' && button('Réserver', { size: 'sm', onClick: async () => {
              if (await actions.createContract({ vehicles, contracts, clients, vehicleId: v.id })) ctx.rerender();
            } }),
            button('Modifier l\'état', {
              size: 'sm',
              disabled: v.etat === 'LOUE',
              title: v.etat === 'LOUE' ? 'Véhicule en location : son état sera mis à jour à la restitution' : null,
              onClick: async () => { if (await actions.updateCondition(v)) ctx.rerender(); },
            }),
            h('a', { class: 'btn btn-sm btn-ghost', href: `#/agence/historique?vehicule=${encodeURIComponent(v.id)}` }, 'Historique')),
        },
      ],
    }));
  }

  const filters = h('div');
  function drawFilters() {
    clear(filters).append(segmented({
      label: 'Filtrer par état',
      value: state.filter,
      onChange: (value) => { state.filter = value; drawFilters(); draw(); },
      options: [
        { value: 'TOUS', label: 'Tous', count: vehicles.length },
        { value: 'DISPONIBLE', label: 'Disponibles', count: count('DISPONIBLE') },
        { value: 'LOUE', label: 'Loués', count: count('LOUE') },
        { value: 'EN_MAINTENANCE', label: 'En maintenance', count: count('EN_MAINTENANCE') },
      ],
    }));
  }

  drawFilters();
  draw();

  ctx.root.append(card({
    title: 'Parc de véhicules',
    flush: true,
    actions: h('div', { class: 'toolbar' },
      filters,
      searchBox({ value: state.query, placeholder: 'Rechercher un véhicule', label: 'Rechercher un véhicule', onInput: (v) => { state.query = v; draw(); } })),
    body: tableBox,
  }));
}
