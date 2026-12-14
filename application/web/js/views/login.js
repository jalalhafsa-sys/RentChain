// Page de connexion : identifiant et mot de passe, vérifiés côté serveur.

import { api } from '../api.js';
import { h, icon, clear } from '../components.js';
import { renderIcons } from '../dom.js';

export function render(root, { onLogin, message }) {
  const alert = h('div', { class: 'alert', role: 'alert', hidden: true });

  const username = h('input', {
    class: 'input', id: 'login-username', name: 'username', type: 'text', required: true,
    autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: 'prenom.nom',
  });
  const password = h('input', {
    class: 'input', id: 'login-password', name: 'password', type: 'password', required: true,
    autocomplete: 'current-password',
  });
  const reveal = h('button', {
    type: 'button', class: 'input-action', 'aria-label': 'Afficher le mot de passe', 'aria-pressed': 'false',
    onClick: () => {
      const show = password.type === 'password';
      password.type = show ? 'text' : 'password';
      reveal.setAttribute('aria-pressed', String(show));
      reveal.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
      clear(reveal).append(icon(show ? 'eye-off' : 'eye'));
      renderIcons();
    },
  }, icon('eye'));

  const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, icon('log-in'), 'Se connecter');

  const form = h('form', { class: 'login-form', novalidate: true },
    h('div', { class: 'field' },
      h('label', { for: 'login-username' }, 'Identifiant'),
      h('div', { class: 'input-icon' }, icon('user'), username)),
    h('div', { class: 'field' },
      h('label', { for: 'login-password' }, 'Mot de passe'),
      h('div', { class: 'input-icon' }, icon('lock'), password, reveal)),
    alert,
    submit);

  function showError(text) {
    alert.textContent = text;
    alert.hidden = false;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alert.hidden = true;
    if (!username.value.trim() || !password.value) {
      showError('Saisissez votre identifiant et votre mot de passe.');
      (username.value.trim() ? password : username).focus();
      return;
    }
    submit.disabled = true;
    try {
      const user = await api.login(username.value.trim(), password.value);
      onLogin(user);
    } catch (err) {
      password.value = '';
      showError(err.message);
      password.focus();
    } finally {
      submit.disabled = false;
    }
  });

  if (message) showError(message);

  clear(root).append(h('div', { class: 'home' },
    h('aside', { class: 'home-aside' },
      h('div', null, h('p', { class: 'brand-name' }, 'Rent Agency'), h('p', { class: 'brand-space' }, 'Location de véhicules · Casablanca')),
      h('div', { class: 'home-pitch' },
        h('h1', null, 'Un historique de location partagé entre l\'agence et ses clients.'),
        h('p', null, 'Véhicules, contrats, départs et restitutions sont inscrits sur un registre Hyperledger Fabric. Chaque opération est approuvée par l\'agence et par le client, et ne peut plus être modifiée.')),
      h('ul', { class: 'home-facts' },
        h('li', null, 'Réservations sans chevauchement de période'),
        h('li', null, 'État du véhicule enregistré au départ et au retour'),
        h('li', null, 'Validation ou contestation de la restitution par le client')),
      h('p', { class: 'home-foot' }, 'RentChain · Canal rentchain · Org1 Agence · Org2 Client')),
    h('main', { class: 'home-main', id: 'contenu' },
      h('div', { class: 'home-main-inner login' },
        h('span', { class: 'login-icon' }, icon('shield-check')),
        h('h2', null, 'Connexion'),
        h('p', { class: 'lead' }, 'Accédez à votre espace agence ou client.'),
        form,
        h('p', { class: 'home-note' }, 'Votre rôle et votre identité sur le réseau Fabric sont déterminés par votre compte.')))));
  renderIcons();
  username.focus();
}
