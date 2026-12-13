// Historique d'un véhicule (Agence : tout le parc ; Client : véhicules de ses contrats).

import { api } from '../api.js';
import { h, card, table, cellMain, vehicleBadge, contractBadge, details, empty, field, clear, VEHICLE_STATUS } from '../components.js';
import { fmtDateTime, fmtKm, fmtPeriod, shortTx } from '../dom.js';
import { loadClients, clientName } from '../data.js';

/** Liste des changements entre deux versions d'un véhicule. */
function changes(prev, cur) {
  if (!cur) return [h('li', null, 'Véhicule supprimé du registre')];
  if (!prev) return [h('li', null, 'Enregistrement du véhicule')];
  const out = [];
  if (prev.etat !== cur.etat) {
    const label = (s) => (VEHICLE_STATUS[s] ? VEHICLE_STATUS[s].label : s);
    out.push(h('li', null, `État passé de ${label(prev.etat)} à ${label(cur.etat)}`));
  }
  if (prev.kilometrage !== cur.kilometrage) {
    out.push(h('li', null, `Kilométrage : +${fmtKm(cur.kilometrage - prev.kilometrage)}`));
  }
  if (prev.descriptionEtat !== cur.descriptionEtat) {
    out.push(h('li', null, 'Description de l\'état mise à jour'));
  }
  return out.length ? out : [h('li', null, 'Aucun changement visible')];
}

export async function render(ctx, { scope }) {
  const isClient = scope === 'client';
  const [vehicles, contracts, clients] = await Promise.all([api.vehicles(), api.contracts(), loadClients()]);

  // Le client ne voit que les véhicules de ses propres contrats.
  const mine = isClient ? contracts.filter((c) => c.clientId === ctx.session.clientId) : contracts;
  const allowed = isClient
    ? vehicles.filter((v) => mine.some((c) => c.vehicleId === v.id))
    : vehicles.slice();
  allowed.sort((a, b) => a.id.localeCompare(b.id));

  ctx.setPage({
    title: isClient ? 'Historique du véhicule loué' : 'Historique d\'un véhicule',
    subtitle: 'Chaque version est une transaction inscrite dans la blockchain et ne peut pas être modifiée',
  });

  if (!allowed.length) {
    ctx.root.append(card({ body: empty('Aucun véhicule', isClient ? 'Vous n\'avez encore loué aucun véhicule.' : 'Aucun véhicule enregistré.') }));
    return;
  }

  const requested = ctx.params.get('vehicule');
  const selected = allowed.find((v) => v.id === requested) || allowed[0];

  const picker = field({
    label: 'Véhicule', name: 'vehicule', value: selected.id,
    options: allowed.map((v) => ({ value: v.id, label: `${v.marque} ${v.modele} · ${v.immatriculation} (${v.id})` })),
  });
  picker.querySelector('select').addEventListener('change', (e) => {
    ctx.navigate(`${ctx.path}?vehicule=${encodeURIComponent(e.target.value)}`);
  });

  const summary = card({
    body: h('div', { class: 'history-select' }, picker,
      h('div', null, details([
        ['État actuel', vehicleBadge(selected.etat)],
        ['Kilométrage', fmtKm(selected.kilometrage)],
      ]))),
  });

  const historyBox = h('div', null, h('p', { class: 'loading' }, 'Lecture de l\'historique dans la blockchain…'));
  const contractsBox = h('div');

  ctx.root.append(
    summary,
    card({ title: 'Versions successives', desc: 'De la plus récente à la plus ancienne', flush: true, body: historyBox }),
    card({ title: 'Contrats de ce véhicule', desc: isClient ? 'Vos contrats uniquement' : 'Tous statuts confondus', flush: true, body: contractsBox }),
  );

  const [history, vehicleContracts] = await Promise.all([api.vehicleHistory(selected.id), api.vehicleContracts(selected.id)]);

  const rows = history.map((e, i) => ({ ...e, prev: i > 0 ? history[i - 1].value : null })).reverse();
  clear(historyBox).append(table({
    caption: `Historique du véhicule ${selected.id}`,
    rows,
    columns: [
      { label: 'Date', render: (e) => h('span', { class: 'nowrap num' }, fmtDateTime(e.date)) },
      { label: 'État', render: (e) => (e.value ? vehicleBadge(e.value.etat) : 'Supprimé') },
      { label: 'Kilométrage', align: 'right', render: (e) => (e.value ? h('span', { class: 'num nowrap' }, fmtKm(e.value.kilometrage)) : '') },
      { label: 'Changements', render: (e) => h('ul', { class: 'changes' }, changes(e.prev, e.value)) },
      { label: 'Description de l\'état', class: 'wrap', render: (e) => (e.value && e.value.descriptionEtat) || h('span', { class: 'subtle' }, '—') },
      { label: 'Transaction', render: (e) => h('span', { class: 'mono', title: e.txId }, shortTx(e.txId)) },
    ],
  }));

  const visible = isClient ? vehicleContracts.filter((c) => c.clientId === ctx.session.clientId) : vehicleContracts;
  clear(contractsBox).append(table({
    caption: `Contrats du véhicule ${selected.id}`,
    rows: visible.sort((a, b) => b.dateDebut.localeCompare(a.dateDebut)),
    emptyTitle: 'Aucun contrat pour ce véhicule',
    columns: [
      { label: 'Contrat', render: (c) => cellMain(c.id, isClient ? null : clientName(clients, c.clientId)) },
      { label: 'Période', render: (c) => h('span', { class: 'nowrap' }, fmtPeriod(c.dateDebut, c.dateFin)) },
      { label: 'Statut', render: (c) => contractBadge(c.statut) },
      { label: 'Départ', render: (c) => (c.dateDepart ? cellMain(fmtKm(c.kilometrageDepart), c.etatDepart) : h('span', { class: 'subtle' }, '—')) },
      { label: 'Retour', render: (c) => (c.dateRetour ? cellMain(fmtKm(c.kilometrageRetour), c.dommages ? `Dommages : ${c.dommages}` : c.etatRetour) : h('span', { class: 'subtle' }, '—')) },
    ],
  }));
}
