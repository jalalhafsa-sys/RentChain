// Client de l'API RentChain. Le rôle (agence | client) est transmis dans
// l'en-tête X-Role et détermine l'identité Fabric utilisée côté serveur.

let currentRole = null;

export function setRole(role) {
  currentRole = role;
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Role': currentRole || '' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Serveur RentChain injoignable. Vérifiez que l\'API est démarrée.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* corps vide */ }
  if (!res.ok) throw new Error((data && data.error) || `Erreur ${res.status}`);
  return data;
}

const enc = encodeURIComponent;

export const api = {
  health: () => request('GET', '/health'),
  clients: () => request('GET', '/clients'),

  vehicles: () => request('GET', '/vehicles'),
  vehicle: (id) => request('GET', `/vehicles/${enc(id)}`),
  vehicleHistory: (id) => request('GET', `/vehicles/${enc(id)}/history`),
  vehicleContracts: (id) => request('GET', `/vehicles/${enc(id)}/contracts`),
  createVehicle: (data) => request('POST', '/vehicles', data),
  updateCondition: (id, data) => request('PUT', `/vehicles/${enc(id)}/condition`, data),

  contracts: () => request('GET', '/contracts'),
  contract: (id) => request('GET', `/contracts/${enc(id)}`),
  contractHistory: (id) => request('GET', `/contracts/${enc(id)}/history`),
  createContract: (data) => request('POST', '/contracts', data),
  startRental: (id, data) => request('POST', `/contracts/${enc(id)}/start`, data),
  returnVehicle: (id, data) => request('POST', `/contracts/${enc(id)}/return`, data),
  cancelContract: (id) => request('POST', `/contracts/${enc(id)}/cancel`),
  validateReturn: (id) => request('POST', `/contracts/${enc(id)}/validate`),
  contestReturn: (id, motif) => request('POST', `/contracts/${enc(id)}/contest`, { motif }),
};
