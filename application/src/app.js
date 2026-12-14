'use strict';

// Application Express : API REST sous /api (protégée par session) et interface web statique.

const path = require('path');
const express = require('express');
const auth = require('./auth');
const routes = require('./routes');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', auth.sessionMiddleware(), routes);

  // Dépendances front servies localement (pas de CDN : la démo marche hors ligne).
  const root = path.resolve(__dirname, '..');
  const modules = path.join(root, 'node_modules');
  app.use('/vendor/lucide', express.static(path.join(modules, 'lucide', 'dist', 'umd')));
  app.use('/vendor/inter', express.static(path.join(modules, '@fontsource', 'inter')));
  app.use(express.static(path.join(root, 'web'), { extensions: ['html'] }));
  return app;
}

module.exports = { createApp };
