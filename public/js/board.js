import { RING_CELLS, HOME_CELLS, START_IDX, SAFE_IDX, tokenPoint, FINISH } from './engine.js';
import { COLORS, COLORS_DARK, COLORS_LIGHT } from './art.js';
import { svgEl } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const star = (cx, cy, r, fill, stroke) => { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push((cx + Math.cos(a) * rr).toFixed(3) + ',' + (cy + Math.sin(a) * rr).toFixed(3)); } return svgEl('polygon', { points: pts.join(' '), fill, stroke: stroke || 'none', 'stroke-width': 0.05, 'stroke-linejoin': 'round' }); };
const OFFS = { 2: [[-.17, -.1], [.17, .1]], 3: [[-.19, -.14], [.19, -.14], [0, .2]], 4: [[-.19, -.17], [.19, -.17], [-.19, .17], [.19, .17]] };

export class Board {
  constructor(shift = 0, seats = [0, 1, 2, 3]) {
    this.shift = shift; this.deg = shift * 90; this.seats = seats; this.toks = new Map(); this.onTok = null;
    const svg = this.el = svgEl('svg', { viewBox: '-.4 -.4 15.8 15.8', class: 'board', role: 'img', 'aria-label': 'Ludo board' });
    const defs = svgEl('defs'); svg.append(defs);
    for (let k = 0; k < 4; k++) {
      defs.innerHTML += `<linearGradient id="bq${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${COLORS_LIGHT[k]}"/><stop offset=".55" stop-color="${COLORS[k]}"/><stop offset="1" stop-color="${COLORS_DARK[k]}"/></linearGradient>
      <radialGradient id="gp${k}" cx=".35" cy=".28" r=".9"><stop offset="0" stop-color="${COLORS_LIGHT[k]}"/><stop offset=".5" stop-color="${COLORS[k]}"/><stop offset="1" stop-color="${COLORS_DARK[k]}"/></radialGradient>
      <linearGradient id="hc${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLORS_LIGHT[k]}"/><stop offset="1" stop-color="${COLORS[k]}"/></linearGradient>
      <symbol id="pw${k}" viewBox="0 0 40 58" overflow="visible"><path d="M6 50Q6 36 15 28H25Q34 36 34 50Q34 53 20 53Q6 53 6 50Z" fill="url(#gp${k})" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><circle cx="20" cy="15" r="11" fill="url(#gp${k})" stroke="#fff" stroke-width="2.6"/><ellipse cx="16.5" cy="11.5" rx="4" ry="2.8" fill="#fff" opacity=".55" transform="rotate(-30 16.5 11.5)"/></symbol>`;
    }
    defs.innerHTML += `<linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2c8a5f"/><stop offset="1" stop-color="#0d4630"/></linearGradient><filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy=".08" stdDeviation=".07" flood-color="#000" flood-opacity=".45"/></filter>`;
    svg.append(svgEl('rect', { x: -.4, y: -.4, width: 15.8, height: 15.8, rx: 1.1, fill: 'url(#frame)' }), svgEl('rect', { x: -.4, y: -.4, width: 15.8, height: 15.8, rx: 1.1, fill: 'none', stroke: '#ffd34d', 'stroke-width': .1, opacity: .85 }), svgEl('rect', { x: -.08, y: -.08, width: 15.16, height: 15.16, rx: .55, fill: '#fff7e0' }));
    const rot = this.rot = svgEl('g', { transform: `rotate(${this.deg} 7.5 7.5)` }); svg.append(rot);
    this.drawBoard(rot);
    this.tokG = svgEl('g'); this.fxG = svgEl('g'); rot.append(this.tokG, this.fxG);
    for (const s of seats) for (let i = 0; i < 4; i++) this.addToken(s, i);
    this.layout();
  }
  drawBoard(g) {
    const corners = [[0, 0], [9, 0], [9, 9], [0, 9]];
    corners.forEach(([x, y], k) => {
      g.append(svgEl('rect', { x, y, width: 6, height: 6, fill: `url(#bq${k})`, rx: .25 }));
      g.append(svgEl('rect', { x: x + 1, y: y + 1, width: 4, height: 4, rx: .6, fill: '#fff', opacity: .94, filter: 'url(#sh)' }));
      for (let i = 0; i < 4; i++) { const [px, py] = tokenPoint(k, 0, i); g.append(svgEl('circle', { cx: px, cy: py, r: .56, fill: COLORS[k], opacity: .22 }), svgEl('circle', { cx: px, cy: py, r: .56, fill: 'none', stroke: COLORS[k], 'stroke-width': .09, opacity: .8 })); }
    });
    const cellRect = (r, c, fill, extra = {}) => svgEl('rect', { x: c + .05, y: r + .05, width: .9, height: .9, rx: .14, fill, stroke: '#d8cfb4', 'stroke-width': .04, ...extra });
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
      const base = (r < 6 || r > 8) && (c < 6 || c > 8), center = r >= 6 && r <= 8 && c >= 6 && c <= 8;
      if (!base && !center) g.append(cellRect(r, c, '#fff'));
    }
    for (let k = 0; k < 4; k++) HOME_CELLS[k].forEach(([r, c]) => g.append(cellRect(r, c, `url(#hc${k})`, { stroke: COLORS_DARK[k], 'stroke-width': .05 })));
    START_IDX.forEach((idx, k) => { const [r, c] = RING_CELLS[idx]; g.append(cellRect(r, c, `url(#hc${k})`, { stroke: COLORS_DARK[k], 'stroke-width': .05 }), star(c + .5, r + .5, .32, '#fff', COLORS_DARK[k])); });
    for (const idx of SAFE_IDX) if (!START_IDX.includes(idx)) { const [r, c] = RING_CELLS[idx]; g.append(star(c + .5, r + .5, .34, '#f5b301', '#c98500')); }
    const tri = [[[6, 6], [6, 9]], [[9, 6], [6, 6]], [[9, 9], [9, 6]], [[6, 9], [9, 9]]];
    tri.forEach(([a, b], k) => g.append(svgEl('polygon', { points: `${a} ${b} 7.5,7.5`.replace(/(\d),(\d)/g, '$1,$2'), fill: `url(#bq${k})`, stroke: '#fff', 'stroke-width': .07, 'stroke-linejoin': 'round' })));
    g.append(svgEl('circle', { cx: 7.5, cy: 7.5, r: .32, fill: '#fff', stroke: '#e0d6b6', 'stroke-width': .05 }));
  }
  addToken(seat, i) {
    const tk = svgEl('g', { class: 'tk', 'data-s': seat, 'data-i': i });
    const inn = svgEl('g'), bn = svgEl('g', { class: 'bn' });
    const ring = svgEl('circle', { class: 'tring', r: .62, fill: 'none', stroke: '#fff', 'stroke-width': .09, 'stroke-dasharray': '.22 .16' });
    const sh = svgEl('ellipse', { cx: 0, cy: .3, rx: .34, ry: .11, fill: '#000', opacity: .28 });
    const use = svgEl('use', { href: `#pw${seat}`, x: -.38, y: -.76, width: .76, height: 1.1 });
    bn.append(ring, sh, use); inn.append(bn); tk.append(inn);
    tk.addEventListener('pointerdown', e => { if (tk.classList.contains('sel')) { e.preventDefault(); this.onTok?.(seat, i); } });
    this.tokG.append(tk); const t = { g: tk, inn, p: 0, seat, i }; this.toks.set(seat + ':' + i, t); return t;
  }
  tok(seat, i) { return this.toks.get(seat + ':' + i); }
  setP(seat, i, p, relayout = true) { const t = this.tok(seat, i); t.p = p; if (relayout) this.layout(); }
  /** place a token with no animation */
  snap(seat, i, p) { const t = this.tok(seat, i); t.g.style.transition = 'none'; t.p = p; this.layout(); void t.g.getBoundingClientRect(); t.g.style.transition = ''; }
  layout() {
    const groups = new Map();
    for (const t of this.toks.values()) { const [x, y] = tokenPoint(t.seat, t.p, t.i); const k = t.p === 0 || t.p === FINISH ? 'u' + t.seat + t.i + t.p : x.toFixed(2) + ',' + y.toFixed(2); (groups.get(k) || groups.set(k, []).get(k)).push([t, x, y]); }
    for (const arr of groups.values()) {
      const n = Math.min(4, arr.length), sc = n === 1 ? 1 : n === 2 ? .82 : .72;
      arr.forEach(([t, x, y], j) => { const o = n > 1 ? OFFS[n][j] : [0, 0]; t.g.style.transform = `translate(${(x + o[0]).toFixed(3)}px,${(y + o[1]).toFixed(3)}px)`; t.inn.setAttribute('transform', `rotate(${-this.deg}) scale(${sc})`); t.g.style.zIndex = j; });
    }
    // draw order: lower rows first so stacked pieces overlap nicely
    const order = [...this.toks.values()].sort((a, b) => tokenPoint(a.seat, a.p, a.i)[1] - tokenPoint(b.seat, b.p, b.i)[1]); for (const t of order) this.tokG.append(t.g);
  }
  select(seat, idxs) { for (const t of this.toks.values()) t.g.classList.toggle('sel', t.seat === seat && idxs.includes(t.i)); }
  clearSel() { for (const t of this.toks.values()) t.g.classList.remove('sel'); }
  burst(seat, p, i, color) { const [x, y] = tokenPoint(seat, p, i); const g = svgEl('g', { style: `transform:translate(${x}px,${y}px)` }); const c = svgEl('circle', { r: .55, class: 'burst', fill: 'none', stroke: color || '#fff', 'stroke-width': .12 }); g.append(c); this.fxG.append(g); setTimeout(() => g.remove(), 700); }
  pulse(seat, i) { const t = this.tok(seat, i); t.g.classList.remove('pop'); void t.g.getBoundingClientRect(); t.g.classList.add('pop'); setTimeout(() => t.g.classList.remove('pop'), 600); }
}
