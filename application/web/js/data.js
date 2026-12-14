// Chargement des données et règles d'affichage communes aux pages.

import { api } from './api.js';
import { today } from './dom.js';

let clientsCache = null;

/** À appeler à la connexion et à la déconnexion (les données dépendent du compte). */
export function resetCache() {
  clientsCache = null;
}

export async function loadClients() {
  if (!clientsCache) clientsCache = await api.clients();
  return clientsCache;
}

export function clientName(clients, id) {
  const c = clients.find((x) => x.id === id);
  return c ? c.nom : id;
}

export function vehicleLabel(vehicles, id) {
  const v = vehicles.find((x) => x.id === id);
  return v ? `${v.marque} ${v.modele}` : id;
}

export function byRecent(a, b) {
  return (b.dateMiseAJour || '').localeCompare(a.dateMiseAJour || '');
}

/** Prochain identifiant CT-AAAA-NNNN. */
export function nextContractId(contracts) {
  const year = today().slice(0, 4);
  const prefix = `CT-${year}-`;
  const max = contracts
    .map((c) => (c.id.startsWith(prefix) ? Number(c.id.slice(prefix.length)) : 0))
    .filter(Number.isFinite)
    .reduce((a, b) => Math.max(a, b), 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/** Prochain identifiant V-NNN. */
export function nextVehicleId(vehicles) {
  const max = vehicles
    .map((v) => (/^V-\d+$/.test(v.id) ? Number(v.id.slice(2)) : 0))
    .reduce((a, b) => Math.max(a, b), 0);
  return `V-${String(max + 1).padStart(3, '0')}`;
}

/** Un contrat réservé peut démarrer si la date du jour est dans sa période. */
export function canStart(contract) {
  const d = today();
  return contract.statut === 'RESERVE' && d >= contract.dateDebut && d <= contract.dateFin;
}

export function isOverdue(contract) {
  return contract.statut === 'EN_COURS' && contract.dateFin < today();
}

export function awaitingReview(contract) {
  return contract.statut === 'TERMINE' && !contract.validationClient;
}
