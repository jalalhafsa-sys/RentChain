// Composants d'interface partagés par toutes les pages.

import { h, append, clear, icon, renderIcons } from './dom.js';

// ---------- Libellés et badges ----------

export const VEHICLE_STATUS = {
  DISPONIBLE: { label: 'Disponible', tone: 'ok' },
  LOUE: { label: 'Loué', tone: 'info' },
  EN_MAINTENANCE: { label: 'En maintenance', tone: 'warn' },
};

export const CONTRACT_STATUS = {
  RESERVE: { label: 'Réservé', tone: 'info' },
  EN_COURS: { label: 'En cours', tone: 'strong' },
  TERMINE: { label: 'Terminé', tone: 'neutral' },
  ANNULE: { label: 'Annulé', tone: 'muted' },
};

export function reviewOf(contract) {
  if (contract.statut !== 'TERMINE') return null;
  if (contract.validationClient === 'VALIDE') return { label: 'Validé', tone: 'ok' };
  if (contract.validationClient === 'CONTESTE') return { label: 'Contesté', tone: 'danger' };
  return { label: 'En attente', tone: 'warn' };
}

export function badge(entry, fallback = '') {
  if (!entry) return h('span', { class: 'subtle' }, fallback);
  const tone = entry.tone === 'neutral' ? '' : ` badge-${entry.tone}`;
  return h('span', { class: `badge${tone}` }, entry.label);
}

export const vehicleBadge = (s) => badge(VEHICLE_STATUS[s] || { label: s, tone: 'neutral' });
export const contractBadge = (s) => badge(CONTRACT_STATUS[s] || { label: s, tone: 'neutral' });
export const reviewBadge = (c) => badge(reviewOf(c), '—');

// ---------- Blocs ----------

export function card({ title, desc, actions, body, flush = false }) {
  return h('section', { class: 'card' },
    title && h('div', { class: 'card-head' },
      h('div', null, h('h2', { class: 'card-title' }, title), desc && h('p', { class: 'card-desc' }, desc)),
      actions && h('div', { class: 'actions' }, actions)),
    h('div', { class: flush ? 'card-body flush' : 'card-body' }, body));
}

export function kpi({ label, value, note, accent = false }) {
  return h('div', { class: accent ? 'card kpi is-accent' : 'card kpi' },
    h('p', { class: 'kpi-label' }, label),
    h('p', { class: 'kpi-value num' }, value),
    note && h('p', { class: 'kpi-note' }, note));
}

export function empty(title, text) {
  return h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), text && h('p', null, text));
}

export function details(rows) {
  return h('dl', { class: 'details' },
    rows.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v === '' || v === null || v === undefined ? '—' : v)]));
}

export function button(label, { variant = '', size = '', iconName, onClick, type = 'button', disabled, title, ariaLabel } = {}) {
  const cls = ['btn', variant && `btn-${variant}`, size && `btn-${size}`].filter(Boolean).join(' ');
  return h('button', { class: cls, type, onClick, disabled, title, 'aria-label': ariaLabel },
    iconName && icon(iconName), label);
}

// ---------- Tableau ----------

/**
 * columns : [{ label, render(row), align: 'right', class }]
 */
export function table({ columns, rows, emptyTitle = 'Aucun élément', emptyText, caption }) {
  if (!rows.length) return empty(emptyTitle, emptyText);
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'table' },
      caption && h('caption', { class: 'visually-hidden' }, caption),
      h('thead', null, h('tr', null, columns.map((c) =>
        h('th', { scope: 'col', class: c.align === 'right' ? 'right' : null }, c.label)))),
      h('tbody', null, rows.map((row) => h('tr', null, columns.map((c) =>
        h('td', { class: [c.align === 'right' ? 'right' : '', c.class || ''].join(' ').trim() || null }, c.render(row))))))));
}

export function cellMain(main, sub) {
  return [h('div', { class: 'cell-main' }, main), sub && h('div', { class: 'cell-sub' }, sub)];
}

// ---------- Filtres ----------

export function segmented({ options, value, onChange, label }) {
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label },
    options.map((o) => h('button', {
      type: 'button',
      'aria-pressed': String(o.value === value),
      onClick: () => onChange(o.value),
    }, o.label, o.count !== undefined && h('span', { class: 'count' }, o.count))));
}

export function searchBox({ value, placeholder, onInput, label }) {
  const input = h('input', { class: 'input', type: 'search', placeholder, value, 'aria-label': label });
  input.addEventListener('input', () => onInput(input.value));
  return h('div', { class: 'search' }, icon('search'), input);
}

// ---------- Formulaires ----------

let fieldSeq = 0;

export function field({ label, name, type = 'text', value = '', required, hint, min, max, step, placeholder, options, rows, autocomplete = 'off', disabled }) {
  const id = `f-${name}-${++fieldSeq}`;
  const hintId = hint ? `${id}-hint` : null;
  let control;
  if (options) {
    control = h('select', { class: 'select', id, name, required, disabled, 'aria-describedby': hintId },
      options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value), disabled: o.disabled }, o.label)));
  } else if (type === 'textarea') {
    control = h('textarea', { class: 'textarea', id, name, required, rows: rows || 3, placeholder, disabled, 'aria-describedby': hintId });
    control.value = value;
  } else {
    control = h('input', { class: 'input', id, name, type, value, required, min, max, step, placeholder, autocomplete, disabled, 'aria-describedby': hintId });
  }
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    control,
    hint && h('p', { class: 'hint', id: hintId }, hint));
}

export function row(...fields) {
  return h('div', { class: 'form-row' }, fields);
}

// ---------- Dialogues ----------

/**
 * Ouvre une fenêtre modale. Si onSubmit est fourni, le contenu est un formulaire :
 * onSubmit(values) peut lever une erreur, affichée dans la fenêtre.
 * Renvoie une promesse résolue à la fermeture (true si validé).
 */
export function openDialog({ title, description, body, submitLabel = 'Enregistrer', cancelLabel = 'Annuler', onSubmit, variant = 'primary', wide = false, pendingLabel = 'Enregistrement dans la blockchain…' }) {
  return new Promise((resolve) => {
    const errorBox = h('div', { class: 'alert', role: 'alert', hidden: true });
    const submitBtn = onSubmit && button(submitLabel, { variant, type: 'submit' });
    const cancelBtn = button(onSubmit ? cancelLabel : 'Fermer', { onClick: () => close(false) });
    const closeBtn = button('', { variant: 'ghost', size: '', iconName: 'x', ariaLabel: 'Fermer', onClick: () => close(false) });
    closeBtn.classList.add('btn-icon');

    const titleId = `dlg-${++fieldSeq}`;
    const inner = h(onSubmit ? 'form' : 'div', { class: 'dialog-inner' },
      h('div', { class: 'dialog-head' },
        h('div', null, h('h2', { class: 'dialog-title', id: titleId }, title), description && h('p', { class: 'dialog-desc' }, description)),
        closeBtn),
      h('div', { class: 'dialog-body' }, h('div', { class: 'form' }, errorBox, body)),
      h('div', { class: 'dialog-foot' }, cancelBtn, submitBtn));

    const dialog = h('dialog', { class: wide ? 'dialog wide' : 'dialog', 'aria-labelledby': titleId }, inner);
    let busy = false;

    function close(result) {
      if (busy) return;
      dialog.close();
      dialog.remove();
      resolve(result);
    }

    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(false); });

    if (onSubmit) {
      inner.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!inner.reportValidity()) return;
        const values = Object.fromEntries(new FormData(inner).entries());
        busy = true;
        errorBox.hidden = true;
        submitBtn.disabled = true; cancelBtn.disabled = true; closeBtn.disabled = true;
        const label = submitBtn.lastChild.textContent;
        submitBtn.lastChild.textContent = pendingLabel;
        try {
          await onSubmit(values, inner);
          busy = false;
          close(true);
        } catch (err) {
          busy = false;
          errorBox.textContent = err.message;
          errorBox.hidden = false;
          submitBtn.disabled = false; cancelBtn.disabled = false; closeBtn.disabled = false;
          submitBtn.lastChild.textContent = label;
        }
      });
    }

    document.body.append(dialog);
    renderIcons();
    dialog.showModal();
    const first = dialog.querySelector('.dialog-body input:not([type=hidden]):not([disabled]), .dialog-body select, .dialog-body textarea');
    if (first) first.focus();
  });
}

export function confirmDialog({ title, message, confirmLabel, variant = 'primary', action }) {
  return openDialog({ title, body: h('p', null, message), submitLabel: confirmLabel, variant, onSubmit: action });
}

// ---------- Notifications ----------

export function toast(message, { title, error = false } = {}) {
  const box = document.getElementById('toasts');
  const el = h('div', { class: error ? 'toast toast-error' : 'toast' },
    title && h('p', { class: 'toast-title' }, title), h('p', null, message));
  box.append(el);
  setTimeout(() => el.remove(), error ? 8000 : 4500);
}

export function errorBlock(err, onRetry) {
  return h('div', { class: 'card' }, h('div', { class: 'card-body' },
    h('div', { class: 'alert', role: 'alert' }, err.message),
    onRetry && h('div', { style: 'margin-top:12px' }, button('Réessayer', { iconName: 'refresh-cw', onClick: onRetry }))));
}

export { h, append, clear, icon };
