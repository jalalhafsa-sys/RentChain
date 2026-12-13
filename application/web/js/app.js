// RentChain Auto : routage, coque applicative et session de démo.

import { api, setRole } from './api.js';
import { h, clear, icon, renderIcons } from './dom.js';
import { errorBlock } from './components.js';
import { loadClients, clientName } from './data.js';
import * as home from './views/home.js';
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

// ---------- Session (profil choisi à l'accueil) ----------

const SESSION_KEY = 'rentchain.session';

function readSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || null; } catch { return null; }
}

function writeSession(session) {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* stockage indisponible : session en mémoire uniquement */ }
  memorySession = session;
}

let memorySession = readSession();

// ---------- Coque ----------

const app = document.getElementById('app');
let shell = null; // { role, nav, header, content }
let renderToken = 0;
let healthTimer = null;

function navigate(hash) {
  if (location.hash === `#${hash}`) route();
  else location.hash = hash;
}

async function buildShell(session) {
  const clients = session.role === 'client' ? await loadClients().catch(() => []) : [];
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' },
    NAV[session.role].map((item) => h('a', { href: `#${item.path}`, 'data-path': item.path }, icon(item.icon), item.label)));

  const netStatus = h('p', { class: 'net-status', 'data-state': 'unknown' }, h('span', { class: 'net-dot' }), h('span', null, 'Réseau Fabric : vérification…'));
  const profile = session.role === 'agence'
    ? [h('p', { class: 'profile-label' }, 'Connecté en tant que'), h('p', { class: 'profile-name' }, 'Agence RentChain Auto'), h('p', { class: 'profile-id' }, 'Org1MSP')]
    : [h('p', { class: 'profile-label' }, 'Connecté en tant que'), h('p', { class: 'profile-name' }, clientName(clients, session.clientId)), h('p', { class: 'profile-id' }, `${session.clientId} · Org2MSP`)];

  const header = h('header', { class: 'page-header' });
  const content = h('main', { class: 'content', id: 'contenu', tabindex: '-1' });

  clear(app).append(h('div', { class: 'shell' },
    h('aside', { class: 'sidebar' },
      h('div', { class: 'brand' },
        h('p', { class: 'brand-name' }, 'RentChain Auto'),
        h('p', { class: 'brand-space' }, session.role === 'agence' ? 'Espace agence' : 'Espace client')),
      nav,
      h('div', { class: 'sidebar-foot' },
        h('div', null, profile),
        h('button', { type: 'button', class: 'switch-profile', onClick: () => { writeSession(null); navigate('/'); } }, icon('log-out'), 'Changer de profil'),
        netStatus)),
    h('div', { class: 'main' }, header, content)));

  renderIcons();
  startHealth(netStatus);
  return { role: session.role, clientId: session.clientId, nav, header, content };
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
  document.title = `${title} · RentChain Auto`;
  clear(header).append(
    h('div', null, h('h1', { class: 'page-title' }, title), subtitle && h('p', { class: 'page-subtitle' }, subtitle)),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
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
  const session = memorySession;

  if (path === '/' || !session) {
    shell = null;
    clearInterval(healthTimer);
    document.title = 'RentChain Auto';
    if (path !== '/') { location.hash = '/'; return; }
    await home.render(app, {
      onChoose: (s) => {
        writeSession(s);
        setRole(s.role);
        navigate(s.role === 'agence' ? '/agence' : '/client');
      },
    });
    return;
  }

  setRole(session.role);
  const item = NAV[session.role].find((n) => n.path === path);
  if (!item) { navigate(session.role === 'agence' ? '/agence' : '/client'); return; }

  if (!shell || shell.role !== session.role || shell.clientId !== session.clientId) {
    shell = await buildShell(session);
    if (token !== renderToken) return;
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

window.addEventListener('hashchange', route);
if (memorySession) setRole(memorySession.role);
route();
