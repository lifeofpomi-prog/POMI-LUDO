import * as E from './engine.js';
import { Board } from './board.js';
import { h, sleep, avatar, fmt, icon, coin, modal, confirmBox, toast } from './util.js';
import { COLORS, COLOR_NAMES, ico } from './art.js';
import { sound } from './audio.js';
import { net } from './net.js';
import { levelUpPopup } from './extras.js';

const PIP = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const PHRASES = ['Well played! 👏', 'Hurry up! ⏰', 'Oops 😅', 'Good luck 🍀', 'Nice move 😎', 'Wait for me 🙏'];
const QUICK = ['😂', '😎', '😡', '👍', '🔥'];
const SLOT_NAMES = ['tl', 'tr', 'br', 'bl'];

function makeDie() {
  const d = h('div', { class: 'die' }, Array.from({ length: 9 }, () => h('i')));
  d.set = v => { d.dataset.v = v || ''; [...d.children].forEach((p, i) => (p.style.opacity = !v ? (i === 4 ? 0.25 : 0) : PIP[v].includes(i) ? 1 : 0)); };
  d.set(0); return d;
}

export class GameView {
  constructor(o) {
    this.o = o; this.seatsInfo = Object.fromEntries(o.seats.map(s => [s.seat, s])); this.activeSeats = o.st.seats;
    this.me = o.me; this.shift = this.me != null && this.me >= 0 ? (3 - this.me + 4) % 4 : 0;
    this.st = o.st; this.q = []; this.running = false; this.waiters = []; this.turnSeat = o.st.turn; this.phase = o.st.phase; this.legal = o.st.legal || [];
    this.sent = false; this.dead = false; this.deadline = 0; this.dlTotal = 15000; this.lastTick = -1; this.dice = {}; this.cards = {}; this.opts = o.st.opts || {}; this.pick = null; this.autoEl = null;
    this.build(); this.sync(o.st, true);
    if (o.deadline) this.setDeadline(o.deadline);
    this.timer = setInterval(() => this.tickTimer(), 100);
    this.afterIdle();
    if (o.startAt && o.startAt > Date.now()) this.countdown(o.startAt);
  }
  isHuman(seat) { return this.o.local ? this.o.humans.includes(seat) : seat === this.me; }
  slot(seat) { return (seat + this.shift) % 4; }
  build() {
    const o = this.o; this.board = new Board(this.shift, this.activeSeats); this.board.onTok = (s, i) => this.tokClick(s, i);
    const mkCard = seat => {
      const inf = this.seatsInfo[seat], sl = this.slot(seat), die = makeDie(); this.dice[seat] = die;
      die.addEventListener('pointerdown', () => this.dieClick(seat));
      const home = h('div', { class: 'pc-home' }, Array.from({ length: o.mode === 'quick' && !o.teams ? 1 : 4 }, () => h('i')));
      const ring = h('div', { class: 'ring' }), pool = h('div', { class: 'pool' });
      const card = h('div', { class: `pc s-${SLOT_NAMES[sl]} c${seat}` + (inf.bot ? ' bot' : '') },
        h('div', { class: 'pc-av' + (inf.frame && inf.frame !== 'none' ? ' fr-' + inf.frame : '') }, ring, avatar(inf.avatar, 44), h('span', { class: 'lvb' }, inf.level || 1)),
        h('div', { class: 'pc-info' }, h('div', { class: 'pc-name' }, inf.name, inf.bot && o.local && h('em', {}, 'CPU')), home, h('div', { class: 'pc-st' })),
        h('div', { class: 'diebox' }, die, h('div', { class: 'tap' }, 'ROLL')), pool, h('div', { class: 'bubble' }));
      card.ring = ring; card.pool = pool; card.home = home; card.st = card.querySelector('.pc-st'); this.cards[seat] = card; return card;
    };
    const bySlot = {}; for (const s of this.activeSeats) bySlot[this.slot(s)] = mkCard(s);
    const row = (a, b) => h('div', { class: 'g-row' }, bySlot[a] || h('div', { class: 'pc empty' }), bySlot[b] || h('div', { class: 'pc empty' }));
    const prize = o.fee > 0 ? h('div', { class: 'pill gold' }, coin(), ' ', fmt(o.prize)) : h('div', { class: 'pill' }, o.local ? 'Offline' : 'Free table');
    this.msg = h('div', { class: 'g-msg' });
    this.el = h('div', { class: 'game' },
      h('div', { class: 'g-head' }, h('button', { class: 'rbtn', onclick: () => this.menu() }, icon('menu')),
        h('div', { class: 'g-mid' }, h('div', { class: 'pill mode' }, (o.teams ? 'Team · ' : '') + E.MODES[o.mode].name), prize),
        h('button', { class: 'rbtn', onclick: () => { sound.toggleMusic(!sound.music); sound.toggleSfx(sound.music); this.sndBtn.innerHTML = ico(sound.music ? 'sound' : 'mute'); } }, this.sndBtn = h('span', { class: 'icw', html: ico(sound.music ? 'sound' : 'mute') }))),
      h('div', { class: 'g-main' }, row(0, 1), h('div', { class: 'g-bwrap' }, this.board.el, this.msg), row(3, 2)),
      o.local ? h('div', { class: 'g-foot local' }, h('span', {}, E.MODES[o.mode].desc)) : h('div', { class: 'g-foot' },
        h('button', { class: 'chatbtn', onclick: () => this.chatPanel() }, icon('chat')), QUICK.map(e => h('button', { class: 'emo', onclick: () => o.onReact?.(e) }, e)),
        h('div', { class: 'foot-hint' }, E.MODES[o.mode].desc)));
  }
  mount(parent) { parent.append(this.el); }
  // ---------- state sync ----------
  sync(st, snap = false) {
    this.st = st; this.turnSeat = st.turn; this.phase = st.phase; this.legal = st.legal || []; this.opts = st.opts || {};
    for (const s of this.activeSeats) st.tokens[s].forEach((p, i) => { snap ? this.board.snap(s, i, p) : this.board.setP(s, i, p, false); });
    this.board.layout(); this.updateHome(); this.syncPool(st);
  }
  /** Pending dice (rolled sixes + the final roll) sit beside the active player's card until they are used. */
  syncPool(st) { for (const s of this.activeSeats) this.setPool(s, s === st.turn && !st.over ? st.pool || [] : []); }
  setPool(seat, arr) {
    const box = this.cards[seat]?.pool; if (!box) return;
    const key = arr.join(','); if (box.dataset.k === key) { this.markPick(); return; } box.dataset.k = key;
    box.replaceChildren(...arr.map(v => { const d = makeDie(); d.classList.add('mini'); d.set(v); d.dataset.v = v; d.addEventListener('pointerdown', e => { e.preventDefault(); this.pickDie(seat, v); }); return d; }));
    box.classList.toggle('has', arr.length > 0); this.markPick();
  }
  markPick() {
    const seat = this.turnSeat, box = this.cards[seat]?.pool; if (!box) return;
    const live = this.phase === 'move' && this.isHuman(seat);
    [...box.children].forEach(d => { const v = +d.dataset.v; d.classList.toggle('picked', live && v === this.pick); d.classList.toggle('dim', live && !(this.opts[v] || []).length); d.classList.toggle('pickable', live && (this.opts[v] || []).length > 0); });
  }
  pickDie(seat, v) {
    if (this.dead || this.sent || seat !== this.turnSeat || this.phase !== 'move' || !this.isHuman(seat) || !(this.opts[v] || []).length) return;
    this.pick = v; this.board.select(seat, this.opts[v]); this.markPick(); sound.click();
  }
  updateHome() {
    for (const s of this.activeSeats) { const n = E.homeCount(this.st, s), c = this.cards[s]; [...c.home.children].forEach((p, i) => p.classList.toggle('on', i < n)); }
  }
  // ---------- event queue ----------
  push(events, st, deadline) {
    this.sent = false; this.q.push({ events, st });
    if (deadline) this.setDeadline(deadline);
    this.run();
  }
  async run() {
    if (this.running) return; this.running = true;
    try {
      while (this.q.length && !this.dead) {
        const { events, st } = this.q.shift(); this.board.clearSel(); this.showTap(null);
        for (const ev of events) { if (this.dead) return; await this.play(ev); }
        if (!this.dead) { this.sync(st); }
      }
    } finally { this.running = false; }
    if (!this.dead) { this.afterIdle(); const w = this.waiters; this.waiters = []; w.forEach(f => f()); }
  }
  whenIdle() { return !this.running && !this.q.length ? Promise.resolve() : new Promise(r => this.waiters.push(r)); }
  async play(ev) {
    switch (ev.t) {
      case 'roll': {
        this.setActive(ev.seat); const d = this.dice[ev.seat]; await this.rollAnim(d, ev.v);
        if (ev.v === 6) sound.six(); this.phase = ev.again ? 'roll' : ev.legal.length ? 'move' : 'none'; this.turnSeat = ev.seat; this.legal = ev.legal;
        this.setPool(ev.seat, ev.pool); if (ev.again) this.say('Six! Roll again', ev.seat);
        if (!ev.legal.length && !ev.again) await sleep(260); break;
      }
      case 'pass': this.say(ev.reason === 'three6' ? 'Three 6s — turn lost!' : 'No valid move', ev.seat); await sleep(ev.reason === 'three6' ? 900 : 650); break;
      case 'move': await this.moveAnim(ev); break;
      case 'turn': this.turnSeat = ev.seat; this.phase = 'roll'; this.legal = []; this.setActive(ev.seat); if (ev.bonus) this.say('Bonus roll!', ev.seat); if (!this.o.local && ev.seat === this.me) sound.turn(); await sleep(120); break;
      case 'over': this.setActive(-1); this.setAuto(false, true); await sleep(700); this.over(ev); break;
    }
  }
  async rollAnim(d, v) {
    if (!d.classList.contains('rolling')) { d.classList.add('rolling'); sound.roll(); this.spin(d); await sleep(620); } else await sleep(260);
    d.classList.remove('rolling'); clearInterval(d._iv); d.set(v); d.classList.add('land'); setTimeout(() => d.classList.remove('land'), 300);
  }
  spin(d) { clearInterval(d._iv); d._iv = setInterval(() => d.set(1 + Math.floor(Math.random() * 6)), 70); }
  async moveAnim(ev) {
    const { seat, token, path, captures, finished, unlock } = ev, B = this.board; if (ev.pool) this.setPool(seat, ev.pool);
    for (let k = 0; k < path.length; k++) { B.setP(seat, token, path[k]); sound.hop(k); await sleep(k === 0 && ev.from === 0 ? 260 : 175); }
    if (ev.to < 1000 && ev.to >= 1) B.pulse(seat, token);
    if (captures.length) {
      sound.capture();
      for (const c of captures) { B.burst(seat, ev.to, token, '#fff'); B.setP(c.seat, c.token, 0, false); }
      B.layout(); this.say('Captured!', seat); await sleep(520);
    }
    if (unlock) { this.say('Home path unlocked! 🔓', seat); sound.six(); await sleep(500); }
    if (finished) { sound.home(); B.burst(seat, E.FINISH, token, COLORS[seat]); this.st.tokens[seat][token] = E.FINISH; this.updateHomeTmp(seat); await sleep(450); }
  }
  updateHomeTmp(seat) { const n = this.board ? [...this.board.toks.values()].filter(t => t.seat === seat && t.p === E.FINISH).length : 0; [...this.cards[seat].home.children].forEach((p, i) => p.classList.toggle('on', i < n)); }
  // ---------- interaction ----------
  afterIdle() {
    if (this.dead || this.st.over) { this.setActive(-1); return; }
    this.setActive(this.turnSeat);
    const human = this.isHuman(this.turnSeat), seat = this.turnSeat;
    if (this.phase === 'roll' && human) { this.showTap(seat); }
    else if (this.phase === 'move' && human) {
      const opts = this.opts || {}, vals = Object.keys(opts).map(Number).filter(v => (opts[v] || []).length);
      const distinct = new Set(); for (const v of vals) for (const i of opts[v]) distinct.add(this.st.tokens[seat][i] + ':' + v);
      if (distinct.size === 1) {
        if (!this.autoMoving) { this.autoMoving = true; const v = vals[0], i = opts[v][0]; setTimeout(() => { this.autoMoving = false; if (!this.dead && this.phase === 'move' && !this.q.length && !this.running && !this.sent) this.act('move', i, v); }, 380); }
      } else {
        if (!vals.includes(this.pick)) this.pick = vals[0];
        this.board.select(seat, opts[this.pick] || []); this.markPick();
        this.say(vals.length > 1 ? 'Pick a die, then a token' : 'Tap a token', seat, true);
      }
    }
  }
  showTap(seat) { for (const s of this.activeSeats) this.cards[s].classList.toggle('canroll', s === seat); }
  dieClick(seat) {
    if (this.sent || this.dead || this.running || this.q.length || seat !== this.turnSeat || this.phase !== 'roll' || !this.isHuman(seat) || this.st.over) return;
    if (this.o.startAt && Date.now() < this.o.startAt) return;
    sound.click(); const d = this.dice[seat]; d.classList.add('rolling'); sound.roll(); this.spin(d); this.showTap(null); this.act('roll');
    clearTimeout(this._rb); this._rb = setTimeout(() => { if (this.sent && !this.running && !this.q.length) { d.classList.remove('rolling'); clearInterval(d._iv); this.sent = false; this.afterIdle(); } }, 4000);
  }
  tokClick(seat, i) {
    if (this.dead || this.sent || seat !== this.turnSeat || this.phase !== 'move' || !this.isHuman(seat)) return;
    let v = this.pick; const opts = this.opts || {};
    if (!(opts[v] || []).includes(i)) { const alt = Object.keys(opts).map(Number).filter(x => (opts[x] || []).includes(i)); if (!alt.length) return; v = alt[0]; }
    sound.click(); this.act('move', i, v);
  }
  act(kind, token, v) { this.sent = true; this.board.clearSel(); this.o.onAction(kind, token, v); }
  // ---------- visuals ----------
  setActive(seat) { for (const s of this.activeSeats) this.cards[s].classList.toggle('active', s === seat); }
  say(text, seat, quiet) { if (quiet && this._lastSay === text) return; this._lastSay = text; const t = this.cards[seat]?.st; if (!t) return; t.textContent = text; t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); clearTimeout(t._t); t._t = setTimeout(() => (t.textContent = ''), 1600); }
  setDeadline(dl) { this.deadline = dl; this.dlTotal = Math.max(1500, dl - Date.now()); }
  tickTimer() {
    if (this.dead) return; const left = this.deadline - Date.now();
    for (const s of this.activeSeats) { const c = this.cards[s]; const on = s === this.turnSeat && this.deadline && !this.seatsInfo[s].bot && !this.st.over && left > 0 && left < 60000 && !(this.o.startAt && Date.now() < this.o.startAt) && !this.running; c.ring.style.setProperty('--p', on ? Math.min(1, left / Math.min(this.dlTotal, 16000)) * 360 + 'deg' : '0deg'); c.classList.toggle('urgent', on && left < 4500); }
    if (!this.o.local && this.turnSeat === this.me && left > 0 && left < 4000 && !this.running) { const sec = Math.ceil(left / 1000); if (sec !== this.lastTick) { this.lastTick = sec; sound.tick(); } }
  }
  countdown(at) {
    const ov = h('div', { class: 'cd' }); this.el.append(ov); let last = 0;
    const iv = setInterval(() => { const n = Math.ceil((at - Date.now()) / 1000); if (this.dead) { clearInterval(iv); ov.remove(); return; } if (n <= 0) { clearInterval(iv); ov.textContent = 'GO!'; ov.classList.add('go'); setTimeout(() => ov.remove(), 600); return; } if (n !== last) { last = n; ov.textContent = n; ov.classList.remove('pulse'); void ov.offsetWidth; ov.classList.add('pulse'); sound.click(); } }, 80);
  }
  bubble(seat, node) { const b = this.cards[seat]?.querySelector('.bubble'); if (!b) return; b.replaceChildren(node); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('show'), 3200); }
  chat(seat, text) { this.bubble(seat, h('span', { class: 'txt' }, text)); if (seat !== this.me) sound.pop(); }
  react(seat, emoji) { this.bubble(seat, h('span', { class: 'big' }, emoji)); if (seat !== this.me) sound.pop(); }
  presence(m) { const c = this.cards[m.seat]; if (!c) return; c.classList.toggle('offline', m.connected === false); if (m.left) c.classList.add('offline'); }
  chatPanel() {
    const input = h('input', { type: 'text', maxlength: 50, placeholder: 'Type a message…', enterkeyhint: 'send' });
    const send = t => { t = (t ?? input.value).trim(); if (!t) return; this.o.onChat?.(t); input.value = ''; m.close(true); sound.pop(); };
    input.addEventListener('keydown', e => e.key === 'Enter' && send());
    const m = modal(h('div', { class: 'chatp' }, h('div', { class: 'phr' }, PHRASES.map(p => h('button', { class: 'chip', onclick: () => send(p) }, p))), h('div', { class: 'ciw' }, input, h('button', { class: 'sendb', onclick: () => send() }, icon('send')))), { sheet: true, title: 'Quick chat' });
    setTimeout(() => input.focus(), 250);
  }
  async menu() {
    const m = modal(h('div', { class: 'menu-list' },
      h('button', { class: 'btn gold', onclick: () => m.close(true) }, 'Resume'),
      h('button', { class: 'btn blue', onclick: () => { sound.toggleMusic(!sound.music); toast(sound.music ? 'Music on' : 'Music off'); } }, 'Music on/off'),
      h('button', { class: 'btn blue', onclick: () => { sound.toggleSfx(!sound.sfx); toast(sound.sfx ? 'Sound effects on' : 'Sound effects off'); } }, 'Sound effects on/off'),
      h('button', { class: 'btn red', onclick: async () => { const ok = await confirmBox(this.o.local ? 'Leave this game and return home?' : (this.o.fee > 0 ? 'If you leave now you forfeit the game and your entry balance. Leave anyway?' : 'Leave this game? Your opponents will be told you left.'), 'Leave', 'Stay', true); if (ok) { m.close(true); this.o.onLeave(); } } }, 'Leave game')), { title: 'Menu', cls: 'small' });
  }
  // ---------- AFK robot (only ever shown to the player it plays for) ----------
  setAuto(on, quiet) {
    if (this.dead || this.o.local || this.me == null || this.me < 0) return;
    if (on === !!this.autoEl) return;
    const c = this.cards[this.me]; if (!c) return; const slotEl = c.querySelector('.pc-av');
    if (on) {
      this.autoEl = h('div', { class: 'autoov', onpointerdown: e => { e.preventDefault(); this.takeBack(); } },
        h('div', { class: 'autobox' }, h('div', { class: 'robot' }, '🤖'), h('b', {}, 'A robot is playing for you'), h('span', {}, 'You did not move within 15 seconds. Tap anywhere on the screen to take control back.'),
          h('small', {}, this.o.fee > 0 ? 'Balance winnings and XP are forfeited if the robot is still in control when the game ends.' : 'XP is forfeited if the robot is still in control when the game ends.')));
      this.el.append(this.autoEl); this._orig = slotEl.querySelector('.av'); this._orig?.replaceWith(h('div', { class: 'av robotav' }, '🤖')); c.classList.add('robot-on');
      sound.error?.(); toast('Robot mode: tap the screen to take control back.', 'err', 5000);
    } else {
      this.autoEl?.remove(); this.autoEl = null; slotEl.querySelector('.robotav')?.replaceWith(this._orig || ''); c.classList.remove('robot-on');
      if (!quiet) toast('You are back in control.', 'ok', 1800);
    }
  }
  takeBack() { if (!this.autoEl) return; this.o.onResume?.(); this.setAuto(false); }

  // ---------- game over ----------
  over(ev) {
    const my = this.me != null && this.me >= 0 ? this.me : ev.winners[0], won = ev.winners.includes(my) && (!this.o.local || this.o.humans.includes(ev.winners[0]) || this.o.humans.length > 1);
    const rw = ev.rewards || {}, mine = rw[this.me] || {};
    const wf = won && !(rw[this.me]?.forfeited); (wf ? sound.win() : sound.lose()); if (wf) this.confetti();
    const rows = ev.ranks.map((s, i) => { const inf = this.seatsInfo[s], r = rw[s] || {}; const w = ev.winners.includes(s);
      return h('div', { class: 'res-row' + (w ? ' win' : '') + (s === this.me ? ' me' : '') }, h('div', { class: 'rk' }, w ? '🏆' : i + 1), avatar(inf.avatar, 40), h('div', { class: 'rn' }, h('b', {}, inf.name), h('small', {}, `${E.homeCount(this.st, s)}/4 home · ${this.st.captures?.[s] ?? 0} captures`)),
        h('div', { class: 'rr' }, r.coins ? h('div', { class: 'gold' }, '+' + fmt(r.coins), ' ', coin()) : null, r.xp ? h('div', { class: 'xp' }, '+' + r.xp + ' XP') : null)); });
    const lost = !!mine.forfeited, wonFinal = won && !lost;
    if (mine.levelUp || mine.vipUnlocked) setTimeout(() => levelUpPopup(mine), 1400);
    const title = this.o.local ? (this.o.humans.length > 1 ? `${COLOR_NAMES[ev.winners[0]]} wins!` : won ? 'You win!' : 'You lost') : wonFinal ? (ev.reason === 'forfeit' ? 'Opponents left — you win!' : 'You win!') : won ? 'Victory — rewards forfeited' : 'You lost';
    const body = h('div', { class: 'result' }, h('div', { class: 'res-title ' + (wonFinal ? 'w' : 'l') }, wonFinal ? '🏆 ' : '', title), ev.reason === 'time' ? h('div', { class: 'res-sub' }, 'Time limit reached — decided on score') : null,
      lost ? h('div', { class: 'res-warn' }, mine.lostCoins ? `You forfeited ${fmt(mine.lostCoins)} balance and all XP because a robot was playing for you when the game ended.` : 'You forfeited all rewards because a robot was playing for you when the game ended.') : null,
      mine.levelUp ? h('div', { class: 'lvup' }, `⭐ Level ${mine.levelUp}! +${fmt(mine.bonus)} bonus XP`) : null, h('div', { class: 'res-list' }, rows),
      h('div', { class: 'row2' }, h('button', { class: 'btn ghost', onclick: () => { md.close(true); this.o.onExit('home'); } }, 'Home'), h('button', { class: 'btn gold', onclick: () => { md.close(true); this.o.onExit('again'); } }, 'Play again')));
    const md = modal(body, { closable: false, cls: 'result-box' });
  }
  confetti() { const box = h('div', { class: 'confetti' }); for (let i = 0; i < 46; i++) box.append(h('i', { style: `left:${Math.random() * 100}%;background:${['#ffd34d', '#ff6b6b', '#4dd2ff', '#7dff8a', '#ff9bf0'][i % 5]};animation-delay:${Math.random() * 0.8}s;animation-duration:${1.8 + Math.random() * 1.6}s;transform:rotate(${Math.random() * 360}deg)` })); document.body.append(box); setTimeout(() => box.remove(), 4200); }
  destroy() { this.dead = true; this.autoEl?.remove(); clearInterval(this.timer); for (const d of Object.values(this.dice)) clearInterval(d._iv); this.el.remove(); this.waiters.forEach(f => f()); }
}

// ======================= controllers =======================
/** Offline game vs computer / pass-and-play, running on the engine in the browser. */
export class LocalGame {
  constructor({ mode, players, teams, humans, names, onExit, parent }) {
    this.st = E.newGame({ mode, players, teams }); this.humans = humans; this.dead = false;
    this.st.turn = this.st.seats[Math.floor(Math.random() * this.st.seats.length)];
    let ci = 0;
    const seats = this.st.seats.map((s, i) => humans.includes(s)
      ? { seat: s, name: names?.[s] || (humans.length > 1 ? 'Player ' + (humans.indexOf(s) + 1) : (net.me?.name || 'You')), avatar: humans.length > 1 ? (humans.indexOf(s) * 3) % 12 : (net.me?.avatar ?? 0), level: humans.length > 1 ? 1 : net.me?.level, bot: false }
      : { seat: s, name: 'Computer ' + (++ci), avatar: (s * 5 + 3) % 12, level: 3 + ((s * 7) % 20), bot: true });
    this.view = new GameView({ seats, me: humans.length === 1 ? humans[0] : null, mode, teams, fee: 0, prize: 0, st: this.st, local: true, humans, onExit: k => { this.destroy(); onExit(k, { mode, players, teams, humans, names }); }, onLeave: () => { this.destroy(); onExit('home'); }, onAction: (k, t, v) => this.human(k, t, v) });
    this.view.mount(parent);
    this.loop();
  }
  human(kind, token, v) { try { const ev = kind === 'roll' ? E.rollDice(this.st, E.randDie()) : E.moveToken(this.st, token, v); this.view.push(ev, JSON.parse(JSON.stringify(this.st))); this.loop(); } catch { this.view.sent = false; } }
  async loop() {
    if (this.busy) return; this.busy = true;
    try {
      for (;;) {
        await this.view.whenIdle(); if (this.dead || this.st.over) return;
        if (this.humans.includes(this.st.turn)) return;
        await sleep(450 + Math.random() * 500); if (this.dead) return;
        const ev = E.autoStep(this.st); this.view.push(ev, JSON.parse(JSON.stringify(this.st)));
      }
    } finally { this.busy = false; }
  }
  destroy() { this.dead = true; this.view.destroy(); }
}

/** Online game: the server is authoritative (dice, rules, timers). */
export class OnlineGame {
  constructor(room, parent, onExit) {
    this.room = room; this.dead = false; this.skew = room.now - Date.now();
    const toLocal = t => t - this.skew;
    this.view = new GameView({ seats: room.seats, me: room.me, mode: room.mode, teams: room.teams, fee: room.fee, prize: room.prize, st: room.st, deadline: room.deadline ? toLocal(room.deadline) : 0, startAt: toLocal(room.startAt),
      onAction: (k, t, v) => net.send(k === 'roll' ? { t: 'roll' } : { t: 'move', token: t, v }), onChat: t => net.send({ t: 'chat', text: t }), onReact: e => net.send({ t: 'react', emoji: e }), onResume: () => net.send({ t: 'resume' }),
      onLeave: () => { net.send({ t: 'forfeit' }); this.destroy(); onExit('home'); }, onExit: k => { this.destroy(); onExit(k, room); } });
    this.view.mount(parent);
    if (room.autoMe) this.view.setAuto(true);
    this.offs = [
      net.on('g', m => { if (this.dead) return; if (m.deadline) this.view.setDeadline(m.deadline - this.skew); this.view.push(m.events, m.st); }),
      net.on('g_deadline', m => this.view.setDeadline(m.deadline - (m.now - Date.now()))),
      net.on('g_chat', m => this.view.chat(m.seat, m.text)), net.on('g_react', m => this.view.react(m.seat, m.emoji)), net.on('g_presence', m => this.view.presence(m)),
      net.on('g_auto', m => this.view.setAuto(!!m.on)),
      net.on('match', m => { if (m.resume && m.room.rid === room.rid) { this.skew = m.room.now - Date.now(); this.view.q.length = 0; this.view.sync(m.room.st, true); this.view.sent = false; if (m.room.deadline) this.view.setDeadline(m.room.deadline - this.skew); this.view.setAuto(!!m.room.autoMe, true); this.view.afterIdle(); } }),
    ];
  }
  destroy() { if (this.dead) return; this.dead = true; this.offs.forEach(f => f()); this.view.destroy(); }
}
