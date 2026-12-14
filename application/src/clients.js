'use strict';

// Annuaire des clients, hors blockchain : le registre ne stocke que l'identifiant
// (clientId) ; les données personnelles restent côté application.
const CLIENTS = [
  { id: 'CLI-1001', nom: 'Hafsa Jalal', email: 'hafsa.jalal@exemple.ma', telephone: '+212 6 12 34 56 78', ville: 'Casablanca' },
];

module.exports = {
  all: () => CLIENTS,
  find: (id) => CLIENTS.find((c) => c.id === id) || null,
};
