'use strict';

// Serveur RentChain Auto : API REST sous /api et interface web statique.

const path = require('path');
const express = require('express');
const config = require('./src/config');
const fabric = require('./src/fabric');
const routes = require('./src/routes');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.use('/api', routes);

// Dépendances front servies localement (pas de CDN : la démo marche hors ligne).
const modules = path.join(__dirname, 'node_modules');
app.use('/vendor/lucide', express.static(path.join(modules, 'lucide', 'dist', 'umd')));
app.use('/vendor/inter', express.static(path.join(modules, '@fontsource', 'inter')));
app.use(express.static(path.join(__dirname, 'web'), { extensions: ['html'] }));

const server = app.listen(config.port, () => {
  console.log(`RentChain Auto : http://localhost:${config.port}`);
  console.log(`Réseau Fabric : canal « ${config.channel} », chaincode « ${config.chaincode} »`);
});

function shutdown() {
  fabric.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
