import * as E from '../public/js/engine.js';
import assert from 'node:assert/strict';

// ring geometry
assert.equal(E.RING_CELLS.length, 52);
const seen = new Set(E.RING_CELLS.map(c => c.join(',')));
assert.equal(seen.size, 52, 'ring cells unique');
for (let i = 0; i < 52; i++) { // neighbours must be adjacent (orth or diagonal corner)
  const a = E.RING_CELLS[i], b = E.RING_CELLS[(i + 1) % 52];
  const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  assert.ok(d === 1 || d === 2, `gap at ${i}: ${a} -> ${b}`);
}
assert.deepEqual(E.RING_CELLS[13], [1, 8]); assert.deepEqual(E.RING_CELLS[26], [8, 13]); assert.deepEqual(E.RING_CELLS[39], [13, 6]);
assert.deepEqual(E.RING_CELLS[8], [2, 6]); assert.deepEqual(E.RING_CELLS[21], [6, 12]);
assert.deepEqual(E.HOME_CELLS[1][0], [1, 7]); assert.deepEqual(E.HOME_CELLS[3][4], [9, 7]);

// ---- helpers ----
const play = (st, ...vals) => { // roll each value in turn
  const out = []; for (const v of vals) out.push(...E.rollDice(st, v)); return out;
};

// ---- seat layouts ----
assert.deepEqual(E.newGame({ players: 2 }).seats, [0, 2]);
assert.deepEqual(E.newGame({ players: 3 }).seats, [0, 1, 2]);
assert.deepEqual(E.newGame({ players: 4 }).seats, [0, 1, 2, 3]);
assert.deepEqual(E.newGame({ teams: true }).seats, [0, 1, 2, 3]);

// ---- plain roll with no legal move passes the turn ----
let st = E.newGame({ mode: 'classic', players: 2 });
assert.equal(E.rollDice(st, 3).some(e => e.t === 'pass'), true, 'no 6 and nothing on the board → pass');
assert.equal(st.turn, 2);

// ---- a six is kept, the player rolls AGAIN before moving ----
st = E.newGame({ mode: 'classic', players: 2 });
let ev = E.rollDice(st, 6);
assert.equal(st.phase, 'roll', 'six → roll again first'); assert.equal(st.turn, 0); assert.deepEqual(st.pool, [6]); assert.equal(ev[0].again, true);
ev = E.rollDice(st, 3);
assert.equal(st.phase, 'move'); assert.deepEqual(st.pool, [6, 3]);
assert.deepEqual(st.opts[6], [0, 1, 2, 3], 'six brings any token out'); assert.equal(st.opts[3], undefined, 'three cannot move a token that is still at base');
// player chooses: use the 6 first, then the 3 on the same token
ev = E.moveToken(st, 0, 6); assert.equal(st.tokens[0][0], 1); assert.deepEqual(st.pool, [3]); assert.equal(st.phase, 'move');
assert.deepEqual(st.opts[3], [0]);
ev = E.moveToken(st, 0, 3); assert.equal(st.tokens[0][0], 4); assert.equal(st.turn, 2, 'pool spent, no bonus → next player');

// ---- the player may spend dice in either order (small number first is impossible here, so use two on-board tokens) ----
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0] = [10, 20, 0, 0];
play(st, 6, 2); assert.deepEqual(st.pool, [6, 2]);
E.moveToken(st, 1, 2); assert.equal(st.tokens[0][1], 22); assert.deepEqual(st.pool, [6]);
E.moveToken(st, 0, 6); assert.equal(st.tokens[0][0], 16); assert.equal(st.turn, 2);

// ---- pooled values nobody can use are dropped, turn moves on ----
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0] = [1005, 1006, 1006, 1006];
ev = play(st, 6, 4); assert.ok(ev.some(e => e.reason === 'nomove')); assert.equal(st.turn, 2); assert.deepEqual(st.pool, []);

// ---- three sixes in a row forfeit everything ----
st = E.newGame({ mode: 'classic', players: 2 });
play(st, 6, 6); ev = E.rollDice(st, 6);
assert.ok(ev.some(e => e.reason === 'three6')); assert.equal(st.turn, 2); assert.deepEqual(st.pool, []);

// ---- capture, safe cells ----
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0][0] = 31; st.tokens[2][0] = 8;
play(st, 3); ev = E.moveToken(st, 0, 3);
assert.equal(ev[0].captures.length, 1); assert.equal(st.tokens[2][0], 0); assert.equal(st.turn, 0, 'capture earns a bonus roll'); assert.equal(st.phase, 'roll');
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0][0] = 31; st.tokens[2][0] = 9; // star cell
play(st, 3); ev = E.moveToken(st, 0, 3); assert.equal(ev[0].captures.length, 0);
// bonus roll comes only after the whole pool is used
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0] = [31, 0, 0, 0]; st.tokens[2][0] = 8;
play(st, 6, 3); E.moveToken(st, 0, 3); assert.equal(st.phase, 'move', 'six still unspent'); assert.equal(st.turn, 0);
E.moveToken(st, 1, 6); assert.equal(st.phase, 'roll'); assert.equal(st.turn, 0, 'bonus roll after pool is spent');

// ---- master mode lock ----
st = E.newGame({ mode: 'master', players: 2 }); st.tokens[0][0] = 51; play(st, 1); E.moveToken(st, 0, 1); assert.equal(st.tokens[0][0], 52);
st = E.newGame({ mode: 'master', players: 2 }); st.unlocked[0] = true; st.tokens[0][0] = 51; play(st, 1); E.moveToken(st, 0, 1); assert.equal(st.tokens[0][0], 1001);
// finishing needs the exact number
st = E.newGame({ mode: 'classic', players: 2 }); st.tokens[0] = [1005, 0, 0, 0]; E.rollDice(st, 2);
assert.equal(st.phase, 'roll'); assert.equal(st.turn, 2, 'overshoot → pass');
// quick win
st = E.newGame({ mode: 'quick', players: 2 }); st.tokens[0][0] = 1005; play(st, 1); E.moveToken(st, 0, 1);
assert.equal(st.over, true); assert.deepEqual(st.winners, [0]);
// team win
st = E.newGame({ mode: 'classic', teams: true }); st.tokens[0] = [1006, 1006, 0, 0]; st.tokens[2] = [1006, 1005, 0, 0];
st.turn = 2; play(st, 1); E.moveToken(st, 1, 1); assert.deepEqual(st.winners, [0, 2]);
st = E.newGame({ mode: 'classic', teams: true }); st.tokens[0][0] = 31; st.tokens[2][0] = 8; play(st, 3); ev = E.moveToken(st, 0, 3);
assert.equal(ev[0].captures.length, 0, 'partners do not capture each other');
// illegal moves are rejected
st = E.newGame({ mode: 'classic', players: 2 }); play(st, 6, 2);
assert.throws(() => E.moveToken(st, 0, 5)); assert.throws(() => E.moveToken(st, 0, 2), /illegal/);

// ---- fuzz: every format finishes and never breaks an invariant ----
function sim(mode, players, teams, pick, cap = 40000) {
  const s = E.newGame({ mode, players, teams }); let n = 0;
  while (!s.over && n++ < cap) {
    if (s.phase === 'roll') E.rollDice(s, E.randDie());
    else { const { i, v } = pick(s); E.moveToken(s, i, v); }
    assert.ok(s.pool.length <= 8, 'pool bounded');
    for (const seat of s.seats) for (const p of s.tokens[seat]) assert.ok(p === 0 || (p >= 1 && p <= 1006 && p !== 1000), 'token range ' + p);
    if (s.phase === 'move') assert.ok(Object.keys(s.opts).length > 0, 'move phase always has options');
  }
  return { over: s.over, n };
}
const randomPick = s => { const vs = Object.keys(s.opts); const v = +vs[Math.floor(Math.random() * vs.length)]; return { v, i: s.opts[v][Math.floor(Math.random() * s.opts[v].length)] }; };
const configs = [['quick', 2, false], ['quick', 3, false], ['quick', 4, false], ['classic', 2, false], ['classic', 3, false], ['classic', 4, false], ['master', 3, false], ['master', 4, false], ['classic', 4, true], ['master', 4, true]];
for (const [m, p, t] of configs) {
  for (const [label, pick] of [['random', randomPick], ['bot', s => E.botChoose(s)]]) {
    let stuck = 0, total = 0; const G = 150;
    for (let g = 0; g < G; g++) { const r = sim(m, p, t, pick); if (!r.over) stuck++; total += r.n; }
    assert.equal(stuck, 0, `${m} ${p}p team=${t} ${label}: games left unfinished`);
    console.log(`${m.padEnd(7)} p=${p} team=${t ? 1 : 0} ${label.padEnd(6)} avg decisions ${(total / G) | 0}  unfinished ${stuck}`);
  }
}
console.log('ENGINE OK');
