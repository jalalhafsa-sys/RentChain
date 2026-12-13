// Client : mes contrats et évaluation des restitutions.

import { api } from '../api.js';
import { h, card, table, cellMain, contractBadge, reviewBadge, kpi, button, empty } from '../components.js';
import { fmtPeriod, fmtEur, fmtKm, fmtDateTime, daysBetween } from '../dom.js';
import { loadClients, clientName, vehicleLabel, awaitingReview } from '../data.js';
import * as actions from '../actions.js';

export async function render(ctx) {
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);
  const me = ctx.session.clientId;
  const mine = contracts.filter((c) => c.clientId === me).sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));
  const vehicleOf = (c) => vehicles.find((v) => v.id === c.vehicleId);
  const after = (promise) => promise.then((ok) => { if (ok) ctx.rerender(); });

  ctx.setPage({ title: 'Mes contrats', subtitle: `${clientName(clients, me)} · ${me}` });

  const toReview = mine.filter(awaitingReview);
  const kpis = h('div', { class: 'grid grid-kpi' },
    kpi({ label: 'Location en cours', value: mine.filter((c) => c.statut === 'EN_COURS').length, accent: true }),
    kpi({ label: 'Réservations à venir', value: mine.filter((c) => c.statut === 'RESERVE').length }),
    kpi({ label: 'Restitutions à évaluer', value: toReview.length }),
    kpi({ label: 'Contrats au total', value: mine.length }),
  );

  const reviewCard = card({
    title: 'Restitutions à évaluer',
    desc: 'Validez l\'état constaté par l\'agence ou contestez-le. Votre avis est définitif.',
    flush: true,
    body: toReview.length
      ? toReview.map((c) => {
        const v = vehicleOf(c);
        return h('div', { class: 'review' },
          h('div', null,
            h('p', { class: 'review-title' }, `${c.id} · ${v ? `${v.marque} ${v.modele}` : c.vehicleId}`),
            h('p', { class: 'muted' }, `Restitué le ${fmtDateTime(c.dateRetour)}`),
            h('div', { class: 'review-grid' },
              h('div', null, h('p', { class: 'k' }, 'État au départ'), h('p', null, c.etatDepart)),
              h('div', null, h('p', { class: 'k' }, 'État constaté au retour'), h('p', null, c.etatRetour)),
              h('div', null, h('p', { class: 'k' }, 'Dommages'), h('p', null, c.dommages || 'Aucun')),
              h('div', null, h('p', { class: 'k' }, 'Kilométrage au départ'), h('p', { class: 'num' }, fmtKm(c.kilometrageDepart))),
              h('div', null, h('p', { class: 'k' }, 'Kilométrage au retour'), h('p', { class: 'num' }, fmtKm(c.kilometrageRetour))),
              h('div', null, h('p', { class: 'k' }, 'Distance parcourue'), h('p', { class: 'num' }, fmtKm(c.kilometrageRetour - c.kilometrageDepart))))),
          h('div', { class: 'review-actions' },
            button('Valider l\'état', { variant: 'primary', onClick: () => after(actions.validateReturn(c)) }),
            button('Contester', { variant: 'danger', onClick: () => after(actions.contestReturn(c)) })));
      })
      : empty('Aucune restitution à évaluer', 'Après chaque retour de véhicule, l\'état constaté apparaîtra ici.'),
  });

  const listCard = card({
    title: 'Tous mes contrats',
    flush: true,
    body: table({
      caption: 'Mes contrats',
      rows: mine,
      emptyTitle: 'Aucun contrat',
      emptyText: 'Vos réservations apparaîtront ici.',
      columns: [
        { label: 'Contrat', render: (c) => h('span', { class: 'cell-main nowrap' }, c.id) },
        { label: 'Véhicule', render: (c) => cellMain(vehicleLabel(vehicles, c.vehicleId), vehicleOf(c) ? vehicleOf(c).immatriculation : '') },
        { label: 'Période', render: (c) => cellMain(fmtPeriod(c.dateDebut, c.dateFin), `${daysBetween(c.dateDebut, c.dateFin)} jour(s)`) },
        { label: 'Prix', align: 'right', render: (c) => cellMain(h('span', { class: 'num nowrap' }, fmtEur(c.prix)), `Caution ${fmtEur(c.caution)}`) },
        { label: 'Statut', render: (c) => contractBadge(c.statut) },
        { label: 'Avis', render: (c) => reviewBadge(c) },
        {
          label: h('span', { class: 'visually-hidden' }, 'Actions'),
          align: 'right',
          render: (c) => h('div', { class: 'actions' },
            c.statut === 'RESERVE' && button('Annuler', { size: 'sm', variant: 'danger', onClick: () => after(actions.cancelContract(c)) }),
            c.statut !== 'RESERVE' && c.statut !== 'ANNULE' && h('a', { class: 'btn btn-sm btn-ghost', href: `#/client/historique?vehicule=${encodeURIComponent(c.vehicleId)}` }, 'Historique du véhicule'),
            button('Détails', { size: 'sm', variant: 'ghost', onClick: () => actions.contractDetails(c, { clients, vehicles }) })),
        },
      ],
    }),
  });

  ctx.root.append(kpis, reviewCard, listCard);
}
