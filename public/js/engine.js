// Pomi Ludo — game engine (browser + Node, zero dependencies).
// Board: 15x15 grid, 52-cell ring, 4 colours (0 red TL, 1 green TR, 2 yellow BR, 3 blue BL).
// Token value p:  0 = base | 1..N = on ring (1 = own start cell) | 1001..1005 = home column | 1006 = home.
export const RING = 52;
export const START_IDX = [0, 13, 26, 39];
export const SAFE_IDX = new Set([0, 13, 26, 39, 8, 21, 34, 47]);
export const COL = 1000;
export const FINISH = 1006;
export const MODES = {
  quick:   { name: 'Quick',   desc: 'First token home wins' },
  classic: { name: 'Classic', desc: 'Bring all 4 tokens home' },
  master:  { name: 'Master',  desc: 'Capture a token to unlock your home path' },
};

const SEGS = [[6,1,0,1,5],[5,6,-1,0,6],[0,7,0,1,2],[1,8,1,0,5],[6,9,0,1,6],[7,14,1,0,2],
              [8,13,0,-1,5],[9,8,1,0,6],[14,7,0,-1,2],[13,6,-1,0,5],[8,5,0,-1,6],[7,0,-1,0,2]];
export const RING_CELLS = [];
for (const [r, c, dr, dc, n] of SEGS) for (let i = 0; i < n; i++) RING_CELLS.push([r + dr * i, c + dc * i]);

const rotCell = ([r, c], k) => { for (let i = 0; i < k; i++) [r, c] = [c, 14 - r]; return [r, c]; };
const rotPt = ([x, y], k) => { for (let i = 0; i < k; i++) [x, y] = [15 - y, x]; return [x, y]; };
export const HOME_CELLS = [0, 1, 2, 3].map(k => [1, 2, 3, 4, 5].map(i => rotCell([7, i], k)));
const BASE_SPOTS = [0, 1, 2, 3].map(k => [[2, 2], [4, 2], [2, 4], [4, 4]].map(pt => rotPt(pt, k)));

export const ringIdx = (color, p) => (13 * color + p - 1) % RING;
export const teamOf = seat => seat % 2;

/** Board position (x,y in cell units) of a token — used by the renderer. */
export function tokenPoint(color, p, i = 0) {
  if (p === 0) return BASE_SPOTS[color][i];
  if (p === FINISH) {
    const off = [-0.42, -0.14, 0.14, 0.42][i];
    return rotPt([6.95, 7.5 + off], color);
  }
  if (p > COL) { const [r, c] = HOME_CELLS[color][p - COL - 1]; return [c + 0.5, r + 0.5]; }
  const [r, c] = RING_CELLS[ringIdx(color, p)];
  return [c + 0.5, r + 0.5];
}

export const progressOf = p => (p === 0 ? 0 : p >= COL ? 51 + (p - COL) : Math.min(p, 51));
export const homeCount = (st, seat) => st.tokens[seat].filter(p => p === FINISH).length;

/** Board seats used for a given player count (0 red TL, 1 green TR, 2 yellow BR, 3 blue BL). */
export const seatsFor = n => (n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]);

export function newGame({ mode = 'classic', players = 4, teams = false } = {}) {
  if (teams) players = 4;
  const seats = seatsFor(players);
  const st = {
    mode, teams, seats, tokens: {}, unlocked: {}, captures: {}, turn: seats[0], phase: 'roll',
    dice: null, pool: [], opts: {}, legal: [], sixes: 0, bonus: false, moves: 0, over: false, winners: [], ranks: [],
  };
  for (const s of seats) { st.tokens[s] = [0, 0, 0, 0]; st.unlocked[s] = mode !== 'master'; st.captures[s] = 0; }
  return st;
}

const atGate = p => p >= 51 && p < COL && (p - 51) % RING === 0;
function stepOnce(st, seat, p) {
  if (p >= COL) return p < FINISH ? p + 1 : null;
  if (atGate(p) && st.unlocked[seat]) return COL + 1;
  return p + 1;
}
/** Where does a token end up after `roll`? null = illegal. */
export function advance(st, seat, p, roll) {
  if (p === 0) return roll === 6 ? { to: 1, path: [1] } : null;
  const path = []; let cur = p;
  for (let i = 0; i < roll; i++) { cur = stepOnce(st, seat, cur); if (cur === null) return null; path.push(cur); }
  return { to: cur, path };
}
export function legalMoves(st, seat, dice) {
  const out = [];
  st.tokens[seat].forEach((p, i) => { if (advance(st, seat, p, dice)) out.push(i); });
  return out;
}

function nextSeat(st) {
  const i = st.seats.indexOf(st.turn);
  return st.seats[(i + 1) % st.seats.length];
}
/** Which tokens can use which pooled value: { '6': [0,1], '3': [2] } */
export function optionsFor(st, seat, pool) {
  const opts = {};
  for (const v of new Set(pool)) { const l = legalMoves(st, seat, v); if (l.length) opts[v] = l; }
  return opts;
}
const unionOf = opts => [...new Set(Object.values(opts).flat())].sort((a, b) => a - b);
/** End of a dice chain: bonus roll for the same player, or hand the turn on. */
function endChain(st, ev) {
  st.pool = []; st.opts = {}; st.legal = []; st.dice = null; st.sixes = 0; st.phase = 'roll';
  if (st.bonus) { st.bonus = false; ev.push({ t: 'turn', seat: st.turn, bonus: true }); }
  else { st.turn = nextSeat(st); ev.push({ t: 'turn', seat: st.turn, bonus: false }); }
}

/**
 * Roll rules: a 6 gives another roll and is kept in the pool; any other number ends the rolling.
 * The player then spends every pooled value in any order on any token. Three 6s in a row forfeit the pool.
 */
export function rollDice(st, v) {
  if (st.over || st.phase !== 'roll') throw new Error('not roll phase');
  const seat = st.turn, ev = [];
  st.dice = v; st.pool.push(v); st.sixes = v === 6 ? st.sixes + 1 : 0;
  if (st.sixes >= 3) {
    ev.push({ t: 'roll', seat, v, pool: [...st.pool], again: false, legal: [] }, { t: 'pass', seat, reason: 'three6' });
    st.bonus = false; endChain(st, ev); return ev;
  }
  if (v === 6) { ev.push({ t: 'roll', seat, v, pool: [...st.pool], again: true, legal: [] }); return ev; }
  st.opts = optionsFor(st, seat, st.pool); st.legal = unionOf(st.opts);
  ev.push({ t: 'roll', seat, v, pool: [...st.pool], again: false, legal: st.legal });
  if (!st.legal.length) { ev.push({ t: 'pass', seat, reason: 'nomove' }); endChain(st, ev); }
  else st.phase = 'move';
  return ev;
}

function checkWin(st) {
  if (st.mode === 'quick' && !st.teams) { const w = st.seats.find(s => homeCount(st, s) >= 1); return w === undefined ? null : [w]; }
  if (st.teams) {
    for (const t of [0, 1]) {
      const mem = st.seats.filter(s => teamOf(s) === t);
      if (mem.reduce((a, s) => a + homeCount(st, s), 0) >= 4) return mem;
    }
    return null;
  }
  const w = st.seats.find(s => homeCount(st, s) === 4);
  return w === undefined ? null : [w];
}
export const scoreOf = (st, seat) => homeCount(st, seat) * 1000 + st.tokens[seat].reduce((a, p) => a + progressOf(p), 0);

export function rankSeats(st) {
  const key = s => st.teams ? st.seats.filter(x => teamOf(x) === teamOf(s)).reduce((a, x) => a + scoreOf(st, x), 0) : scoreOf(st, s);
  const win = st.winners;
  return [...st.seats].sort((a, b) => (win.includes(b) - win.includes(a)) || key(b) - key(a));
}
/** End the game (time cap / forfeit). winners=null → best score wins. */
export function finishGame(st, winners = null, reason = 'time') {
  if (st.over) return [];
  if (!winners) {
    let best = -1, bs = [];
    for (const s of st.seats) {
      const sc = st.teams ? st.seats.filter(x => teamOf(x) === teamOf(s)).reduce((a, x) => a + scoreOf(st, x), 0) : scoreOf(st, s);
      if (sc > best) { best = sc; bs = [s]; } else if (sc === best) bs.push(s);
    }
    winners = st.teams ? st.seats.filter(s => teamOf(s) === teamOf(bs[0])) : [bs[0]];
  }
  st.over = true; st.winners = winners; st.phase = 'over'; st.ranks = rankSeats(st);
  return [{ t: 'over', winners, ranks: st.ranks, reason }];
}

export function moveToken(st, i, v = st.pool[0]) {
  if (st.over || st.phase !== 'move' || !(st.opts[v] || []).includes(i)) throw new Error('illegal move');
  const seat = st.turn, ev = [], from = st.tokens[seat][i];
  st.pool.splice(st.pool.indexOf(v), 1);
  const adv = advance(st, seat, from, v);
  st.tokens[seat][i] = adv.to; st.moves++;
  const captures = []; let unlock = false;
  if (adv.to >= 1 && adv.to < COL && !SAFE_IDX.has(ringIdx(seat, adv.to))) {
    const idx = ringIdx(seat, adv.to);
    for (const s of st.seats) {
      if (s === seat || (st.teams && teamOf(s) === teamOf(seat))) continue;
      st.tokens[s].forEach((q, j) => {
        if (q >= 1 && q < COL && ringIdx(s, q) === idx) { captures.push({ seat: s, token: j, from: q }); st.tokens[s][j] = 0; }
      });
    }
  }
  if (captures.length) {
    st.captures[seat] += captures.length;
    if (!st.unlocked[seat]) { st.unlocked[seat] = true; unlock = true; }
  }
  const finished = adv.to === FINISH;
  if (captures.length || finished) st.bonus = true;
  ev.push({ t: 'move', seat, token: i, v, from, to: adv.to, path: adv.path, captures, unlock, finished, pool: [...st.pool] });
  const w = checkWin(st);
  if (w) {
    st.over = true; st.winners = w; st.phase = 'over'; st.legal = []; st.opts = {}; st.pool = []; st.dice = null; st.ranks = rankSeats(st);
    ev.push({ t: 'over', winners: w, ranks: st.ranks, reason: 'win' });
    return ev;
  }
  if (st.pool.length) {
    st.opts = optionsFor(st, seat, st.pool); st.legal = unionOf(st.opts);
    if (!st.legal.length) { ev.push({ t: 'pass', seat, reason: 'nomove' }); endChain(st, ev); }
  } else endChain(st, ev);
  return ev;
}

/** Threat: can an opponent reach ring cell `idx` with a single die (1-6)? */
function threatened(st, seat, idx) {
  if (SAFE_IDX.has(idx)) return false;
  for (const s of st.seats) {
    if (s === seat || (st.teams && teamOf(s) === teamOf(seat))) continue;
    for (const q of st.tokens[s]) {
      if (q >= 1 && q < COL) { const d = (idx - ringIdx(s, q) + RING) % RING; if (d >= 1 && d <= 6) return true; }
    }
  }
  return false;
}
/** Bot brain: picks the best (token, pooled value) pair among all legal ones. */
export function botChoose(st, rng = Math.random) {
  const seat = st.turn; let best = null, bs = -1e9;
  for (const [vs, toks] of Object.entries(st.opts)) {
    const v = +vs;
    for (const i of toks) {
      const p = st.tokens[seat][i], adv = advance(st, seat, p, v), to = adv.to; let s = rng() * 6;
      if (to === FINISH) s += 100;
      else if (to > COL) s += 28;
      if (p === 0) s += 46;
      if (to < COL && to >= 1) {
        const idx = ringIdx(seat, to);
        for (const o of st.seats) {
          if (o === seat || (st.teams && teamOf(o) === teamOf(seat))) continue;
          st.tokens[o].forEach(q => { if (q >= 1 && q < COL && ringIdx(o, q) === idx && !SAFE_IDX.has(idx)) s += 85 + progressOf(q) * 0.6 + (st.unlocked[seat] ? 0 : 40); });
        }
        if (SAFE_IDX.has(idx)) s += 18;
        else if (threatened(st, seat, idx)) s -= 34;
      }
      if (p >= 1 && p < COL && threatened(st, seat, ringIdx(seat, p))) s += 26;
      s += progressOf(to) * 0.22 + (progressOf(to) - progressOf(p)) * 0.1;
      if (st.mode === 'master' && !st.unlocked[seat] && atGate(p)) s -= 5;
      if (s > bs) { bs = s; best = { i, v }; }
    }
  }
  return best;
}
export const randDie = (rng = Math.random) => 1 + Math.floor(rng() * 6);
/** One automatic decision (roll or move) for whoever's turn it is. */
export function autoStep(st, rng = Math.random, dieFn = () => randDie(rng)) {
  if (st.phase === 'roll') return rollDice(st, dieFn());
  const c = botChoose(st, rng); return moveToken(st, c.i, c.v);
}
