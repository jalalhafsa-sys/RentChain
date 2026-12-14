// Client de l'API RentChain. L'authentification repose sur le cookie de session
// (httpOnly) posé par /api/auth/login : le rôle et l'identité Fabric sont
// déterminés côté serveur, jamais par le navigateur.

let onUnauthorized = () => {};

/** Appelé quand le serveur répond 401 (session absente ou expirée). */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(method, path, body, { silent401 = false } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Serveur RentChain injoignable. Vérifiez que l\'API est démarrée.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* corps vide */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Erreur ${res.status}`);
    err.status = res.status;
    if (res.status === 401 && !silent401) onUnauthorized(err);
    throw err;
  }
  return data;
}

const enc = encodeURIComponent;

export const api = {
  login: (username, password) => request('POST', '/auth/login', { username, password }, { silent401: true }),
  logout: () => request('POST', '/auth/logout', undefined, { silent401: true }),
  me: () => request('GET', '/auth/me', undefined, { silent401: true }),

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
