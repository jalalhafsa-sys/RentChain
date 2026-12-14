'use strict';

// Calcule le hash bcrypt d'un mot de passe, à copier dans config/users.json.
//
//   node scripts/hash-password.js "<mot de passe>"

const bcrypt = require('bcryptjs');

const password = process.argv[2];
if (!password) {
  console.error('Usage : node scripts/hash-password.js "<mot de passe>"');
  process.exit(1);
}
console.log(bcrypt.hashSync(password, 12));
