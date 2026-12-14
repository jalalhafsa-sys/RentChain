// Construction du DOM sans innerHTML (pas d'injection possible) et formatage.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value' && 'value' in el) el.value = value;
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Icône Lucide (remplacée par un SVG par renderIcons). */
export function icon(name) {
  return h('i', { 'data-lucide': name, 'aria-hidden': 'true' });
}

export function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } });
  }
}

// ---------- Dates (UTC, comme le chaincode) ----------

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(isoDate, n) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function fmtDate(iso) {
  return iso ? dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : '';
}

export function fmtDateTime(iso) {
  return iso ? dateTimeFmt.format(new Date(iso)) : '';
}

export function fmtPeriod(start, end) {
  return start === end ? fmtDate(start) : `${fmtDate(start)} au ${fmtDate(end)}`;
}

// ---------- Nombres ----------

const intFmt = new Intl.NumberFormat('fr-FR');
const madFmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'MAD' });
const madFmtRound = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 });

export const fmtKm = (n) => `${intFmt.format(n)} km`;
export const fmtInt = (n) => intFmt.format(n);
/** Montant en dirhams marocains (MAD). */
export const fmtMad = (n) => madFmt.format(n);
export const fmtMadRound = (n) => madFmtRound.format(n);

export function shortTx(txId) {
  return txId ? `${txId.slice(0, 10)}…` : '';
}
