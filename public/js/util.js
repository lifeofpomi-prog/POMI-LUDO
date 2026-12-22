import { ico, AV, avatarStyle, coinSVG } from './art.js';
export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  const add = k => { if (k == null || k === false) return; if (Array.isArray(k)) k.forEach(add); else e.append(k.nodeType ? k : document.createTextNode(String(k))); };
  kids.forEach(add); return e;
}
export const svgEl = (tag, attrs = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); kids.forEach(k => k && e.append(k)); return e; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function fmt(n) { n = Math.floor(n || 0); if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B'; if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return n.toLocaleString('en-US'); }
export const fmtFee = n => (n === 0 ? 'Free' : fmt(n));
export const icon = (n, cls = '') => h('span', { class: 'icw ' + cls, html: ico(n) });
export const coin = () => h('span', { class: 'coinw', html: coinSVG });
export function avatar(i, size = 44, extra = '') { return h('div', { class: 'av ' + extra, style: `width:${size}px;height:${size}px;font-size:${size * 0.55}px;${avatarStyle(i)}` }, AV[i % 12]); }
export function levelBadge(l) { return h('span', { class: 'lvb' }, l); }

// ---- toasts ----
let toastBox;
export function toast(text, kind = '', ms = 2600, action) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts' }); document.body.append(toastBox); }
  const t = h('div', { class: 'toast ' + kind }, h('span', {}, text), action && h('button', { class: 'tbtn', onclick: () => { action.fn(); t.remove(); } }, action.label));
  toastBox.append(t); setTimeout(() => t.classList.add('out'), ms - 250); setTimeout(() => t.remove(), ms); return t;
}

// ---- modals / sheets ----
const stack = [];
export function modal(content, { sheet = false, title, onClose, closable = true, cls = '' } = {}) {
  const box = h('div', { class: 'mbox ' + (sheet ? 'sheet ' : '') + cls },
    (title || closable) && h('div', { class: 'mhead' }, h('div', { class: 'mtitle' }, title || ''), closable && h('button', { class: 'xbtn', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
    h('div', { class: 'mbody' }, content));
  const back = h('div', { class: 'mback', onclick: e => { if (e.target === back && closable) close(); } }, box);
  document.body.append(back); requestAnimationFrame(() => back.classList.add('in'));
  const api = { el: box, body: box.querySelector('.mbody'), close };
  function close(silent) { const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); back.classList.remove('in'); setTimeout(() => back.remove(), 200); if (!silent) onClose?.(); }
  stack.push(api); return api;
}
export const closeAllModals = () => [...stack].forEach(m => m.close(true));
export const topModal = () => stack[stack.length - 1];
export function confirmBox(text, okLabel = 'Yes', cancelLabel = 'No', danger = false) {
  return new Promise(res => { let done = false; const fin = v => { if (!done) { done = true; res(v); m.close(true); } };
    const m = modal(h('div', { class: 'confirm' }, h('p', {}, text), h('div', { class: 'row2' }, h('button', { class: 'btn ghost', onclick: () => fin(false) }, cancelLabel), h('button', { class: 'btn ' + (danger ? 'red' : 'gold'), onclick: () => fin(true) }, okLabel))), { closable: false, cls: 'small' }); });
}
export const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
export function copyText(t) { try { navigator.clipboard.writeText(t); return true; } catch { const a = h('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.append(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); return true; } }
export const timeAgo = ts => { const s = (Date.now() - ts) / 1000; return s < 60 ? 'now' : s < 3600 ? (s / 60 | 0) + 'm' : s < 86400 ? (s / 3600 | 0) + 'h' : (s / 86400 | 0) + 'd'; };

export function fill(el, ...kids) { const out = []; const add = k => { if (k == null || k === false) return; if (Array.isArray(k)) k.forEach(add); else out.push(k.nodeType ? k : document.createTextNode(String(k))); }; kids.forEach(add); el.replaceChildren(...out); return el; }
