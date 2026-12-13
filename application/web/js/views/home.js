// Accueil : choix du profil (Agence ou Client), sans mot de passe (démo).

import { h, icon, field, button, clear } from '../components.js';
import { renderIcons } from '../dom.js';
import { loadClients } from '../data.js';

export async function render(root, { onChoose }) {
  let clients = [];
  let loadError = null;
  try { clients = await loadClients(); } catch (err) { loadError = err; }

  let chosen = null;
  const clientBox = h('div');
  const agencyBtn = choice('agence', 'building-2', 'Agence', 'Gérer le parc, les contrats, les départs et les restitutions.');
  const clientBtn = choice('client', 'user', 'Client', 'Consulter vos contrats, l\'historique du véhicule loué et donner votre avis sur la restitution.');

  function choice(value, iconName, title, desc) {
    return h('button', {
      type: 'button', class: 'choice', 'aria-pressed': 'false',
      onClick: () => select(value),
    },
    h('span', { class: 'choice-icon' }, icon(iconName)),
    h('span', null, h('span', { class: 'choice-title', style: 'display:block' }, title), h('span', { class: 'choice-desc', style: 'display:block' }, desc)));
  }

  function select(value) {
    chosen = value;
    agencyBtn.setAttribute('aria-pressed', String(value === 'agence'));
    clientBtn.setAttribute('aria-pressed', String(value === 'client'));
    if (value === 'agence') {
      onChoose({ role: 'agence' });
      return;
    }
    clear(clientBox);
    if (loadError) {
      clientBox.append(h('div', { class: 'alert', role: 'alert', style: 'margin-top:16px' }, loadError.message));
      return;
    }
    const picker = field({
      label: 'Votre compte client', name: 'clientId', value: clients[0] && clients[0].id,
      options: clients.map((c) => ({ value: c.id, label: `${c.nom} (${c.id})` })),
    });
    clientBox.append(h('div', { class: 'home-client' }, picker,
      button('Accéder à mon espace', { variant: 'primary', onClick: () => onChoose({ role: 'client', clientId: picker.querySelector('select').value }) })));
    picker.querySelector('select').focus();
  }

  clear(root).append(h('div', { class: 'home' },
    h('aside', { class: 'home-aside' },
      h('div', null, h('p', { class: 'brand-name' }, 'RentChain Auto'), h('p', { class: 'brand-space' }, 'Location de véhicules')),
      h('div', { class: 'home-pitch' },
        h('h1', null, 'Un historique de location partagé entre l\'agence et ses clients.'),
        h('p', null, 'Véhicules, contrats, départs et restitutions sont inscrits sur un registre Hyperledger Fabric. Chaque opération est approuvée par l\'agence et par le client, et ne peut plus être modifiée.')),
      h('ul', { class: 'home-facts' },
        h('li', null, 'Réservations sans chevauchement de période'),
        h('li', null, 'État du véhicule enregistré au départ et au retour'),
        h('li', null, 'Validation ou contestation de la restitution par le client')),
      h('p', { class: 'home-foot' }, 'Canal rentchain · Org1 Agence · Org2 Client')),
    h('main', { class: 'home-main', id: 'contenu' },
      h('div', { class: 'home-main-inner' },
        h('h2', null, 'Choisissez votre espace'),
        h('p', { class: 'lead' }, 'Sélectionnez le profil avec lequel vous souhaitez vous connecter.'),
        h('div', { class: 'choices' }, agencyBtn, clientBtn),
        clientBox,
        h('p', { class: 'home-note' }, 'Version de démonstration : accès sans mot de passe.')))));
  renderIcons();
  if (chosen) select(chosen);
}
