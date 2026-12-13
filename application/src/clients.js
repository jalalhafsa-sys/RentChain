'use strict';

// Annuaire des clients, hors blockchain : le registre ne stocke que l'identifiant
// (clientId) ; les données personnelles restent côté application.
const CLIENTS = [
  { id: 'CLI-1001', nom: 'Sophie Martin', email: 'sophie.martin@exemple.fr', telephone: '06 12 34 56 78' },
  { id: 'CLI-1002', nom: 'Karim Benali', email: 'karim.benali@exemple.fr', telephone: '06 23 45 67 89' },
  { id: 'CLI-1003', nom: 'Julie Moreau', email: 'julie.moreau@exemple.fr', telephone: '06 34 56 78 90' },
  { id: 'CLI-1004', nom: 'Thomas Lefèvre', email: 'thomas.lefevre@exemple.fr', telephone: '06 45 67 89 01' },
];

module.exports = {
  all: () => CLIENTS,
  find: (id) => CLIENTS.find((c) => c.id === id) || null,
};
