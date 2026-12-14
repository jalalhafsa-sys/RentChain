// RentChain · Rent Agency : routage, coque applicative et session.
// La session est tenue par le serveur (cookie httpOnly) ; le navigateur ne fait
// que lire le compte connecté via /api/auth/me.

import { api, setUnauthorizedHandler } from './api.js';
import { h, clear, icon, renderIcons } from './dom.js';
import { errorBlock } from './components.js';
import { resetCache } from './data.js';
import * as login from './views/login.js';
import * as dashboard from './views/agency-dashboard.js';
import * as vehiclesView from './views/agency-vehicles.js';
import * as contractsView from './views/agency-contracts.js';
import * as returnsView from './views/agency-returns.js';
import * as historyView from './views/history.js';
import * as clientContracts from './views/client-contracts.js';

const NAV = {
  agence: [
    { path: '/agence', label: 'Tableau de bord', icon: 'layout-dashboard', view: dashboard },
    { path: '/agence/vehicules', label: 'Véhicules', icon: 'car', view: vehiclesView },
    { path: '/agence/contrats', label: 'Contrats', icon: 'file-text', view: contractsView },
    { path: '/agence/restitutions', label: 'Restitutions', icon: 'clipboard-check', view: returnsView },
    { path: '/agence/historique', label: 'Historique', icon: 'history', view: historyView, opts: { scope: 'agence' } },
  ],
  client: [
    { path: '/client', label: 'Mes contrats', icon: 'file-text', view: clientContracts },
    { path: '/client/historique', label: 'Historique du véhicule', icon: 'history', view: historyView, opts: { scope: 'client' } },
  ],
};

// ---------- Session ----------

let currentUser = null; // { username, role, nom, ville, clientId, mspId }
let loginMessage = null;

async function logout() {
  try { await api.logout(); } catch { /* session déjà fermée côté serveur */ }
  endSession(null);
}

function endSession(message) {
  currentUser = null;
  loginMessage = message;
  shell = null;
  resetCache();
  navigate('/connexion');
}

setUnauthorizedHandler(() => {
  if (currentUser) endSession('Votre session a expiré. Reconnectez-vous.');
});

// ---------- Coque ----------

const app = document.getElementById('app');
let shell = null; // { role, nav, header, content }
let renderToken = 0;
let healthTimer = null;

function navigate(hash) {
  if (location.hash === `#${hash}`) route();
  else location.hash = hash;
}

function buildShell(session) {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' },
    NAV[session.role].map((item) => h('a', { href: `#${item.path}`, 'data-path': item.path }, icon(item.icon), item.label)));

  const netStatus = h('p', { class: 'net-status', 'data-state': 'unknown' }, h('span', { class: 'net-dot' }), h('span', null, 'Réseau Fabric : vérification…'));
  const profile = [
    h('p', { class: 'profile-label' }, 'Connecté en tant que'),
    h('p', { class: 'profile-name' }, session.nom),
    h('p', { class: 'profile-id' }, session.username),
    h('p', { class: 'profile-id' }, session.role === 'client' ? `${session.clientId} · ${session.mspId}` : session.mspId),
  ];

  const header = h('header', { class: 'page-header' });
  const content = h('main', { class: 'content', id: 'contenu', tabindex: '-1' });

  clear(app).append(h('div', { class: 'shell' },
    h('aside', { class: 'sidebar' },
      h('div', { class: 'brand' },
        h('p', { class: 'brand-name' }, 'Rent Agency'),
        h('p', { class: 'brand-space' }, session.role === 'agence' ? 'Espace agence' : 'Espace client')),
      nav,
      h('div', { class: 'sidebar-foot' },
        h('div', null, profile),
        h('button', { type: 'button', class: 'logout', onClick: logout }, icon('log-out'), 'Déconnexion'),
        netStatus)),
    h('div', { class: 'main' }, header, content)));

  renderIcons();
  startHealth(netStatus);
  return { username: session.username, nav, header, content };
}

function startHealth(el) {
  clearInterval(healthTimer);
  const check = async () => {
    try {
      const r = await api.health();
      el.dataset.state = 'ok';
      el.lastChild.textContent = `Réseau Fabric connecté (${r.latenceMs} ms)`;
    } catch {
      el.dataset.state = 'down';
      el.lastChild.textContent = 'Réseau Fabric injoignable';
    }
  };
  check();
  healthTimer = setInterval(check, 30000);
}

function setPage(header, { title, subtitle, actions = [] }) {
  document.title = `${title} · Rent Agency`;
  clear(header).append(h('div', null, h('h1', { class: 'page-title' }, title), subtitle && h('p', { class: 'page-subtitle' }, subtitle)));
  if (actions.length) header.append(h('div', { class: 'page-actions' }, actions));
  renderIcons();
}

// ---------- Routage ----------

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { path: path.replace(/\/+$/, '') || '/', params: new URLSearchParams(query) };
}

async function route() {
  const token = ++renderToken;
  const { path, params } = parseHash();
  const session = currentUser;
  const home = session && (session.role === 'agence' ? '/agence' : '/client');

  if (!session) {
    shell = null;
    clearInterval(healthTimer);
    document.title = 'Connexion · Rent Agency';
    if (path !== '/connexion') { navigate('/connexion'); return; }
    const message = loginMessage;
    loginMessage = null;
    login.render(app, {
      message,
      onLogin: (user) => {
        currentUser = user;
        resetCache();
        navigate(user.role === 'agence' ? '/agence' : '/client');
      },
    });
    return;
  }

  const item = NAV[session.role].find((n) => n.path === path);
  if (!item) { navigate(home); return; }

  if (!shell || shell.username !== session.username) {
    shell = buildShell(session);
  }

  for (const a of shell.nav.querySelectorAll('a')) {
    if (a.dataset.path === path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  const content = shell.content;
  clear(content).append(h('p', { class: 'loading' }, 'Lecture du registre…'));
  const root = h('div', { style: 'display:contents' });

  const ctx = {
    root,
    session,
    params,
    path,
    navigate,
    rerender: () => route(),
    setPage: (p) => { if (token === renderToken) setPage(shell.header, p); },
  };

  try {
    await item.view.render(ctx, item.opts || {});
    if (token !== renderToken) return;
    clear(content).append(root);
  } catch (err) {
    if (token !== renderToken) return;
    setPage(shell.header, { title: item.label });
    clear(content).append(errorBlock(err, () => route()));
  }
  renderIcons();
}

// Démarrage : reprise de la session serveur si le cookie est encore valide.
async function start() {
  try {
    currentUser = await api.me();
  } catch (err) {
    currentUser = null;
    if (err.status !== 401) loginMessage = err.message;
  }
  window.addEventListener('hashchange', route);
  route();
}

start();
