// Agence : tableau de bord.

import { api } from '../api.js';
import { h, card, kpi, table, cellMain, contractBadge, empty, button, VEHICLE_STATUS, CONTRACT_STATUS } from '../components.js';
import { fmtDate, fmtPeriod, fmtDateTime, fmtInt, today } from '../dom.js';
import { loadClients, clientName, vehicleLabel, byRecent, canStart, isOverdue, awaitingReview } from '../data.js';
import * as actions from '../actions.js';

const FLEET_COLORS = { DISPONIBLE: '#2160c4', LOUE: '#0d2240', EN_MAINTENANCE: '#9dbbe8' };

export async function render(ctx) {
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);

  ctx.setPage({
    title: 'Tableau de bord',
    subtitle: `Activité de l'agence au ${fmtDate(today())}`,
    actions: [
      button('Nouveau contrat', { variant: 'primary', iconName: 'plus', onClick: async () => {
        if (await actions.createContract({ vehicles, contracts, clients })) ctx.rerender();
      } }),
    ],
  });

  const count = (list, key, value) => list.filter((x) => x[key] === value).length;
  const available = count(vehicles, 'etat', 'DISPONIBLE');
  const ongoing = contracts.filter((c) => c.statut === 'EN_COURS');
  const upcoming = contracts.filter((c) => c.statut === 'RESERVE');
  const contested = contracts.filter((c) => c.validationClient === 'CONTESTE');
  const pendingReview = contracts.filter(awaitingReview);
  const revenue = contracts.filter((c) => c.statut !== 'ANNULE').reduce((s, c) => s + c.prix, 0);

  const kpis = h('div', { class: 'grid grid-kpi' },
    kpi({ label: 'Véhicules disponibles', value: `${available} / ${vehicles.length}`, note: `${count(vehicles, 'etat', 'EN_MAINTENANCE')} en maintenance`, accent: true }),
    kpi({ label: 'Locations en cours', value: fmtInt(ongoing.length), note: `${ongoing.filter(isOverdue).length} en retard de restitution` }),
    kpi({ label: 'Réservations à venir', value: fmtInt(upcoming.length), note: `${upcoming.filter(canStart).length} départ(s) possible(s) aujourd'hui` }),
    kpi({ label: 'Restitutions contestées', value: fmtInt(contested.length), note: `${pendingReview.length} en attente d'avis client` }),
  );

  // État du parc (barre empilée + légende chiffrée).
  const fleet = Object.keys(VEHICLE_STATUS).map((s) => ({ status: s, n: count(vehicles, 'etat', s) }));
  const fleetCard = card({
    title: 'État du parc',
    desc: `${vehicles.length} véhicules enregistrés`,
    body: vehicles.length ? [
      h('div', { class: 'stack', role: 'img', 'aria-label': fleet.map((f) => `${VEHICLE_STATUS[f.status].label} : ${f.n}`).join(', ') },
        fleet.filter((f) => f.n).map((f) => h('span', { style: `width:${(f.n / vehicles.length) * 100}%;background:${FLEET_COLORS[f.status]}` }))),
      h('div', { class: 'legend' }, fleet.map((f) => h('div', { class: 'legend-row' },
        h('span', { class: 'legend-swatch', style: `background:${FLEET_COLORS[f.status]}` }),
        h('span', null, VEHICLE_STATUS[f.status].label),
        h('span', { class: 'legend-value' }, f.n),
        h('span', { class: 'legend-pct' }, `${Math.round((f.n / vehicles.length) * 100)} %`)))),
    ] : empty('Aucun véhicule'),
  });

  const maxStatus = Math.max(1, ...Object.keys(CONTRACT_STATUS).map((s) => count(contracts, 'statut', s)));
  const contractsCard = card({
    title: 'Contrats par statut',
    desc: `${contracts.length} contrats · ${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(revenue)} de chiffre d'affaires engagé`,
    body: h('div', { class: 'bars' }, Object.entries(CONTRACT_STATUS).map(([s, meta]) => {
      const n = count(contracts, 'statut', s);
      return h('div', { class: 'bar-row' },
        h('span', null, meta.label),
        h('div', { class: 'bar-track', role: 'img', 'aria-label': `${meta.label} : ${n}` },
          h('div', { class: 'bar-fill', style: `width:${(n / maxStatus) * 100}%` })),
        h('span', { class: 'bar-value' }, n));
    })),
  });

  // Actions requises.
  const tasks = [
    ...upcoming.filter(canStart).map((c) => ({
      title: `Départ à enregistrer · ${c.id}`,
      meta: `${clientName(clients, c.clientId)} · ${vehicleLabel(vehicles, c.vehicleId)} · ${fmtPeriod(c.dateDebut, c.dateFin)}`,
      href: '#/agence/contrats',
      label: 'Voir les contrats',
    })),
    ...ongoing.filter(isOverdue).map((c) => ({
      title: `Restitution en retard · ${c.id}`,
      meta: `${clientName(clients, c.clientId)} · fin prévue le ${fmtDate(c.dateFin)}`,
      href: '#/agence/restitutions',
      label: 'Restitutions',
    })),
    ...contested.map((c) => ({
      title: `Restitution contestée · ${c.id}`,
      meta: `${clientName(clients, c.clientId)} · ${c.motifContestation}`,
      href: '#/agence/restitutions',
      label: 'Examiner',
    })),
  ];

  const tasksCard = card({
    title: 'Actions requises',
    desc: 'Départs du jour, retards et contestations',
    flush: true,
    body: tasks.length
      ? h('ul', { class: 'task-list' }, tasks.map((t) => h('li', { class: 'task' },
        h('div', null, h('p', { class: 'task-title' }, t.title), h('p', { class: 'task-meta' }, t.meta)),
        h('a', { class: 'btn btn-sm', href: t.href }, t.label))))
      : empty('Aucune action en attente', 'Les départs, retards et contestations apparaîtront ici.'),
  });

  const recent = contracts.slice().sort(byRecent).slice(0, 6);
  const recentCard = card({
    title: 'Activité récente',
    desc: 'Derniers contrats modifiés',
    actions: h('a', { class: 'btn btn-sm', href: '#/agence/contrats' }, 'Tous les contrats'),
    flush: true,
    body: table({
      caption: 'Derniers contrats modifiés',
      rows: recent,
      emptyTitle: 'Aucun contrat',
      columns: [
        { label: 'Contrat', render: (c) => cellMain(c.id, clientName(clients, c.clientId)) },
        { label: 'Véhicule', render: (c) => vehicleLabel(vehicles, c.vehicleId) },
        { label: 'Période', render: (c) => h('span', { class: 'nowrap' }, fmtPeriod(c.dateDebut, c.dateFin)) },
        { label: 'Statut', render: (c) => contractBadge(c.statut) },
        { label: 'Mise à jour', render: (c) => h('span', { class: 'nowrap subtle num' }, fmtDateTime(c.dateMiseAJour)) },
      ],
    }),
  });

  ctx.root.append(
    kpis,
    h('div', { class: 'grid grid-2' }, fleetCard, contractsCard),
    h('div', { class: 'grid grid-main-side' }, recentCard, tasksCard),
  );
}
