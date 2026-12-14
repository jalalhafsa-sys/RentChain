'use strict';

// Serveur RentChain (agence Rent Agency) : API REST sous /api et interface web statique.

const config = require('./src/config');
const fabric = require('./src/fabric');
const { createApp } = require('./src/app');

const server = createApp().listen(config.port, () => {
  console.log(`RentChain · Rent Agency : http://localhost:${config.port}`);
  console.log(`Réseau Fabric : canal « ${config.channel} », chaincode « ${config.chaincode} »`);
});

function shutdown() {
  fabric.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
