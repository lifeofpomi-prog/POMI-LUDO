import { VIP_LEVEL, unlockedBetween } from './skins.js';
// Matchmaking, rooms, server-authoritative games, bots, rewards.
import crypto from 'node:crypto';
import * as E from '../public/js/engine.js';
import { levelOf, dayKey, weekKey, clean } from './store.js';

export const CFG = {
  TURN_MS: 15000, ROBOT_MS: [2200, 4200], MAX_GAME_MS: 20 * 60e3,
  COMMISSION: 0.1, HOP_MS: 190, FEES: [0, 100, 200, 300, 500, 1000, 5000, 20000], VIP_FEES: [20000, 50000, 100000],
};
export const REACTIONS = ['😂', '😎', '👍', '😡', '😭', '🔥', '😍', '👏', '🤯', '🙏', '😴', '🍀'];
const SPEED = +process.env.GAME_SPEED || 1; // tests only
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const die = () => crypto.randomInt(1, 7);

const teamSeats = [[0, 2], [1, 3]];

export class Games {
  constructor(store, hub) {
    this.store = store; this.hub = hub;
    this.rooms = new Map(); this.codes = new Map(); this.userRoom = new Map(); this.queues = new Map(); this.userQueue = new Map();
  }
  stats() { let playing = 0, humans = 0; for (const r of this.rooms.values()) if (r.status === 'playing') { playing++; humans += Object.values(r.seats).filter(s => !s.bot && !s.left).length; } return { rooms: this.rooms.size, playing, humansInGames: humans, queued: this.userQueue.size }; }
  roomOf(uid) { return this.userRoom.get(uid) || null; }
  inGame(uid) { const r = this.userRoom.get(uid); return !!r && r.status === 'playing'; }
  pub(u) { const level = levelOf(u.xp); return { uid: u.uid, name: u.name, avatar: u.avatar, level, vip: level >= VIP_LEVEL, frame: u.skins?.frame || 'none' }; }

  // ---------- validation ----------
  norm(o = {}) {
    const mode = ['quick', 'classic', 'master'].includes(o.mode) ? o.mode : 'quick';
    const teams = !!o.teams; const players = teams ? 4 : ([2, 3, 4].includes(o.players) ? o.players : 4);
    const all = [...CFG.FEES, ...CFG.VIP_FEES]; const fee = all.includes(o.fee) ? o.fee : 0;
    return { mode, teams, players, fee };
  }
  checkFee(u, fee) {
    if (fee > 0 && u.coins < fee) return 'You do not have enough coins for this table. Collect free coins or choose a smaller table.';
    if (fee >= CFG.VIP_FEES[0] && levelOf(u.xp) < 5) return 'VIP rooms unlock at Level 5.';
    return null;
  }

  // ---------- auto match (real players only — no computer players online) ----------
  queue(uid, o) {
    const u = this.store.users.get(uid); if (!u) return 'Please log in again.';
    if (this.userRoom.has(uid)) { const r = this.userRoom.get(uid); if (r.status === 'playing') return 'You are already in a game.'; this.leave(uid); }
    this.cancelQueue(uid, true);
    const cfg = this.norm(o); const err = this.checkFee(u, cfg.fee); if (err) return err;
    const key = [cfg.mode, cfg.teams ? 'T' : cfg.players, cfg.fee].join('|');
    let q = this.queues.get(key); if (!q) { q = { key, cfg, list: [] }; this.queues.set(key, q); }
    q.list.push(uid); this.userQueue.set(uid, key);
    this._tryStart(q); if (this.userQueue.has(uid)) this._queueUpdate(q); return null;
  }
  _queueUpdate(q) { for (const uid of q.list) this.hub.send(uid, { type: 'queue', found: q.list.length, need: q.cfg.players, ...q.cfg }); }
  _tryStart(q) {
    while (q.list.length >= q.cfg.players) {
      const take = q.list.slice(0, q.cfg.players), ok = [];
      for (const uid of take) {
        const u = this.store.users.get(uid), e = u ? this.checkFee(u, q.cfg.fee) : 'Please log in again.';
        if (e) { q.list = q.list.filter(x => x !== uid); this.userQueue.delete(uid); this.hub.send(uid, { type: 'queue_cancelled' }); this.hub.send(uid, { type: 'error', msg: e }); } else ok.push(uid);
      }
      if (ok.length < q.cfg.players) continue;
      q.list = q.list.filter(x => !ok.includes(x)); for (const uid of ok) this.userQueue.delete(uid);
      this.startRoom({ ...q.cfg, humans: ok, private: false });
    }
    if (!q.list.length) this.queues.delete(q.key);
  }
  cancelQueue(uid, silent = false) {
    const key = this.userQueue.get(uid); if (!key) return;
    const q = this.queues.get(key); this.userQueue.delete(uid);
    if (q) { q.list = q.list.filter(x => x !== uid); if (!q.list.length) this.queues.delete(key); else this._queueUpdate(q); }
    if (!silent) this.hub.send(uid, { type: 'queue_cancelled' });
  }

  // ---------- private rooms ----------
  _code() { for (;;) { const c = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join(''); if (!this.codes.has(c)) return c; } }
  createPrivate(uid, o) {
    const u = this.store.users.get(uid); if (!u) return 'Please log in again.';
    if (this.userRoom.has(uid)) this.leave(uid); this.cancelQueue(uid, true);
    const cfg = this.norm(o); const err = this.checkFee(u, cfg.fee); if (err) return err;
    const room = { id: crypto.randomBytes(6).toString('hex'), code: this._code(), private: true, host: uid, ...cfg, status: 'lobby', members: [uid], team: { [uid]: 0 }, seats: {}, created: Date.now() };
    this.rooms.set(room.id, room); this.codes.set(room.code, room); this.userRoom.set(uid, room); this._lobbyUpdate(room); return null;
  }
  joinPrivate(uid, code) {
    const u = this.store.users.get(uid); if (!u) return 'Please log in again.';
    const room = this.codes.get(String(code || '').toUpperCase().trim());
    if (!room || room.status !== 'lobby') return 'Room not found, or the game has already started.';
    if (room.members.includes(uid)) return null;
    if (room.members.length >= room.players) return 'This room is full.';
    const err = this.checkFee(u, room.fee); if (err) return err;
    if (this.userRoom.has(uid)) { const r = this.userRoom.get(uid); if (r.status === 'playing') return 'You are already in a game.'; this.leave(uid); } this.cancelQueue(uid, true);
    room.members.push(uid); if (room.teams) room.team[uid] = this._teamCount(room, 0) <= this._teamCount(room, 1) ? 0 : 1;
    this.userRoom.set(uid, room); this._lobbyUpdate(room); return null;
  }
  _teamCount(room, t) { return room.members.filter(id => room.team[id] === t).length; }
  setTeam(uid, t) {
    const room = this.userRoom.get(uid); if (!room || room.status !== 'lobby' || !room.teams || (t !== 0 && t !== 1) || room.team[uid] === t) return;
    if (this._teamCount(room, t) >= 2) return this.hub.send(uid, { type: 'error', msg: 'That team is already full.' });
    room.team[uid] = t; this._lobbyUpdate(room);
  }
  _lobbyUpdate(room) {
    const members = room.members.map(id => ({ ...this.pub(this.store.users.get(id)), team: room.team[id] ?? 0 }));
    for (const id of room.members) this.hub.send(id, { type: 'room', room: { code: room.code, host: this.store.users.get(room.host)?.uid, mode: room.mode, teams: room.teams, players: room.players, fee: room.fee, members } });
  }
  startPrivate(uid) {
    const room = this.userRoom.get(uid); if (!room || room.status !== 'lobby') return 'Room not found.';
    if (room.host !== uid) return 'Only the host can start the game.';
    if (room.members.length < room.players) return `Waiting for players (${room.members.length}/${room.players}). Share the room code with your friends.`;
    if (room.teams && (this._teamCount(room, 0) !== 2 || this._teamCount(room, 1) !== 2)) return 'Each team needs exactly 2 players.';
    for (const id of room.members) { const u = this.store.users.get(id); const e = this.checkFee(u, room.fee); if (e) return `${u.name}: ${e}`; }
    this.codes.delete(room.code); this.rooms.delete(room.id);
    this.startRoom({ mode: room.mode, teams: room.teams, players: room.players, fee: room.fee, humans: [...room.members], team: room.team, private: true });
    return null;
  }

  // ---------- local lifecycle ----------
  leave(uid) {
    this.cancelQueue(uid, true);
    const room = this.userRoom.get(uid); if (!room) return;
    if (room.status === 'lobby') {
      room.members = room.members.filter(x => x !== uid); delete room.team?.[uid]; this.userRoom.delete(uid); this.hub.send(uid, { type: 'room_left' });
      if (!room.members.length) { this.rooms.delete(room.id); this.codes.delete(room.code); return; }
      if (room.host === uid) room.host = room.members[0];
      this._lobbyUpdate(room);
    } else if (room.status === 'playing') this.forfeit(uid);
    else this.userRoom.delete(uid);
  }

  startRoom({ mode, teams, players, fee, humans, team, private: priv }) {
    const room = { id: crypto.randomBytes(6).toString('hex'), mode, teams, players, fee, private: priv, status: 'playing', seats: {}, started: Date.now(), timer: null, deadline: 0 };
    const seatOf = new Map();
    if (teams) { const used = [0, 0]; for (const uid of humans) { const t = team?.[uid] ?? 0; seatOf.set(uid, teamSeats[t][used[t]++]); } }
    else { const pool = shuffle([...E.seatsFor(players)]); humans.forEach((uid, i) => seatOf.set(uid, pool[i])); }
    for (const uid of humans) {
      const u = this.store.users.get(uid); const seat = seatOf.get(uid);
      if (fee > 0) u.coins -= fee;
      room.seats[seat] = { seat, userId: uid, ...this.pub(u), connected: !!this.hub.isOnline(uid), auto: false, left: false };
      this.userRoom.set(uid, room); this.hub.userChanged(u);
    }
    room.st = E.newGame({ mode, players, teams }); room.st.turn = room.st.seats[crypto.randomInt(room.st.seats.length)];
    this.rooms.set(room.id, room); this.store.touch();
    room.startAt = Date.now() + 3200 / SPEED;
    for (const uid of humans) this.hub.send(uid, { type: 'match', room: this.snapshot(room, uid) });
    room.deadline = room.startAt; this._schedule(room, 3800);
  }

  snapshot(room, uid) {
    const mine = Object.values(room.seats).find(s => s.userId === uid);
    const st = room.st; const pool = room.fee * room.players; const prize = Math.floor(pool * (1 - CFG.COMMISSION));
    return {
      rid: room.id, code: room.code, mode: room.mode, teams: room.teams, players: room.players, fee: room.fee, prize, me: mine?.seat ?? -1,
      // the robot flag is only ever sent to the player it belongs to
      autoMe: !!mine?.auto,
      seats: Object.values(room.seats).map(s => ({ seat: s.seat, uid: s.uid, name: s.name, avatar: s.avatar, level: s.level, vip: s.vip, frame: s.frame, bot: false, connected: s.connected })),
      st: this.pubState(st), deadline: room.deadline, now: Date.now(), startAt: room.startAt, status: room.status,
    };
  }
  pubState(st) { return { seats: st.seats, tokens: st.tokens, unlocked: st.unlocked, captures: st.captures, turn: st.turn, phase: st.phase, dice: st.dice, pool: st.pool, opts: st.opts, legal: st.legal, over: st.over, winners: st.winners, ranks: st.ranks, mode: st.mode, teams: st.teams }; }
  _broadcast(room, msg) { for (const s of Object.values(room.seats)) if (s.userId && !s.left) this.hub.send(s.userId, msg); }
  _autoNotice(info, on) { if (info.userId) this.hub.send(info.userId, { type: 'g_auto', on }); }

  // ---------- turn engine ----------
  _pad(events) {
    let pad = 0;
    for (const e of events) {
      if (e.t === 'roll') pad += 750;
      else if (e.t === 'move') pad += e.path.length * CFG.HOP_MS + (e.captures.length ? 600 : 0) + (e.finished ? 500 : 0) + 150;
      else if (e.t === 'pass') pad += 700;
    }
    return pad;
  }
  /**
   * Every human gets TURN_MS (15 s) for each action. If the time runs out a robot plays for that seat from then on
   * (privately flagged — opponents just see a normal player) until the owner taps the screen to take control back.
   */
  _schedule(room, pad = 0) {
    clearTimeout(room.timer); if (room.status !== 'playing') return;
    if (Date.now() - room.started > CFG.MAX_GAME_MS) return this._end(room, E.finishGame(room.st, null, 'time'));
    const seat = room.st.turn, info = room.seats[seat];
    if (!Object.values(room.seats).some(s => s.userId && !s.left)) return this._destroy(room);
    const robot = info.auto || info.left;
    const delay = (pad + (robot ? rnd(...CFG.ROBOT_MS) : CFG.TURN_MS)) / SPEED;
    room.deadline = Date.now() + delay;
    room.timer = setTimeout(() => {
      if (room.status !== 'playing') return;
      const inf = room.seats[room.st.turn];
      if (!inf.auto && !inf.left) { inf.auto = true; this._autoNotice(inf, true); }
      this._run(room, () => E.autoStep(room.st, Math.random, die));
    }, delay);
    this._broadcast(room, { type: 'g_deadline', deadline: room.deadline, now: Date.now() });
  }
  _run(room, fn) {
    let ev; try { ev = fn(); } catch (e) { return; }
    const pad = this._pad(ev), over = ev.find(e => e.t === 'over');
    if (over) return this._end(room, ev, pad);
    this._broadcast(room, { type: 'g', events: ev, st: this.pubState(room.st), deadline: 0, now: Date.now() });
    this._schedule(room, pad);
  }
  act(uid, kind, token, v) {
    const room = this.userRoom.get(uid); if (!room || room.status !== 'playing') return;
    const seat = Object.values(room.seats).find(s => s.userId === uid); if (!seat || seat.left || room.st.turn !== seat.seat || Date.now() < room.startAt) return;
    if (kind === 'roll' && room.st.phase !== 'roll') return;
    if (kind === 'move' && (room.st.phase !== 'move' || !(room.st.opts[v] || []).includes(token))) return;
    if (seat.auto) { seat.auto = false; this._autoNotice(seat, false); }
    this._run(room, () => (kind === 'roll' ? E.rollDice(room.st, die()) : E.moveToken(room.st, token, v)));
  }
  /** Player taps the screen while the robot is playing: control returns immediately. */
  resume(uid) {
    const room = this.userRoom.get(uid); if (!room || room.status !== 'playing') return;
    const seat = Object.values(room.seats).find(s => s.userId === uid); if (!seat || seat.left || !seat.auto) return;
    seat.auto = false; this._autoNotice(seat, false);
    if (room.st.turn === seat.seat) { room.deadline = Date.now() + 600; this._schedule(room, 600); }
  }

  // ---------- end of game / rewards ----------
  _end(room, ev, pad = 0) {
    if (room.status !== 'playing') return; room.status = 'over'; clearTimeout(room.timer);
    const over = ev.find(e => e.t === 'over'); const st = room.st;
    const pool = room.fee * room.players, prize = Math.floor(pool * (1 - CFG.COMMISSION));
    const winners = over.winners, rewards = {}; let paidOut = 0;
    for (const info of Object.values(room.seats)) {
      if (!info.userId) continue; const u = this.store.users.get(info.userId); if (!u) continue;
      // A player who is not in control when the game ends (robot playing / left / disconnected) forfeits every reward.
      const notInControl = info.left || info.auto || !info.connected;
      const won = winners.includes(info.seat); const caps = st.captures[info.seat] || 0;
      const share = won && room.fee > 0 ? Math.floor(prize / winners.length) : 0;
      let coins = notInControl ? 0 : share, xp = notInControl ? 0 : won ? 100 : 30; // win = 100 XP, loss = 30 XP
      const lvOld = levelOf(u.xp); u.coins += coins; paidOut += coins; u.xp += xp; const lvNew = levelOf(u.xp);
      let bonus = 0; if (lvNew > lvOld) { let bonus = 0;; u.coins += bonus; }
      const credit = !notInControl; const wk = weekKey(); if (u.week.k !== wk) u.week = { k: wk, wins: 0 };
      u.stats.games++; if (won && credit) { u.stats.wins++; u.week.wins++; } u.stats.captures += caps; u.stats.home += E.homeCount(st, info.seat);
      const dk = dayKey(); if (u.missions.day !== dk) u.missions = { day: dk, p: { play: 0, win: 0, cap: 0 }, claimed: {} };
      u.missions.p.play++; if (won && credit) u.missions.p.win++; u.missions.p.cap += caps;
      const unlocks = unlockedBetween(lvOld, lvNew);
      for (const o of Object.values(room.seats)) if (o.userId && o.userId !== info.userId) { u.recent = [o.userId, ...(u.recent || []).filter(x => x !== o.userId)].slice(0, 20); }
      rewards[info.seat] = { coins, xp, levelUp: lvNew > lvOld ? lvNew : 0, bonus, vipUnlocked: lvOld < VIP_LEVEL && lvNew >= VIP_LEVEL, unlocks, forfeited: notInControl, lostCoins: notInControl ? share : 0 };
      this.userRoom.delete(info.userId); this.hub.userChanged(u);
    }
    // Everything that was not paid out (commission, forfeited winnings, rounding) belongs to the game owner.
    if (room.fee > 0) this.store.stats.house = (this.store.stats.house || 0) + (pool - paidOut);
    over.rewards = rewards; over.prize = prize; over.fee = room.fee;
        this.store.bets = this.store.bets || [];
    this.store.bets.push({
      t: Date.now(), mode: room.mode, players: room.players, teams: !!room.teams, fee: room.fee, prize,
      list: Object.values(room.seats).filter(s => s.userId).map(s => ({
        uid: s.uid, name: s.name, won: winners.includes(s.seat), got: rewards[s.seat]?.coins || 0,
      })),
    });
    if (this.store.bets.length > 2000) this.store.bets.splice(0, this.store.bets.length - 2000);
    this.store.stats.games++; this.store.touch();
    this._broadcast(room, { type: 'g', events: ev, st: this.pubState(st), deadline: 0, now: Date.now() });
    setTimeout(() => { this.rooms.delete(room.id); }, 60000).unref();
  }
  _destroy(room) { clearTimeout(room.timer); room.status = 'over'; this.rooms.delete(room.id); for (const s of Object.values(room.seats)) if (s.userId && this.userRoom.get(s.userId) === room) this.userRoom.delete(s.userId); }
  forfeit(uid) {
    const room = this.userRoom.get(uid); if (!room || room.status !== 'playing') return;
    const seat = Object.values(room.seats).find(s => s.userId === uid); if (!seat) return;
    seat.left = true; seat.auto = true; this.userRoom.delete(uid);
    this.hub.send(uid, { type: 'room_left' });
    const active = Object.values(room.seats).filter(s => s.userId && !s.left);
    if (!active.length) return this._destroy(room);
    // Everybody else has left: the remaining side wins.
    const sides = room.teams ? new Set(active.map(s => E.teamOf(s.seat))) : null;
    if (room.teams ? sides.size === 1 : active.length === 1) {
      const winners = room.teams ? room.st.seats.filter(x => E.teamOf(x) === [...sides][0]) : [active[0].seat];
      return this._end(room, E.finishGame(room.st, winners, 'forfeit'));
    }
    this._broadcast(room, { type: 'g_presence', seat: seat.seat, connected: false, left: true });
  }

  // ---------- chat / presence ----------
  chat(uid, text) { const room = this.userRoom.get(uid); if (!room || room.status === 'lobby') return; const s = Object.values(room.seats).find(x => x.userId === uid); const t = clean(text, 50); if (s && t) this._broadcast(room, { type: 'g_chat', seat: s.seat, text: t }); }
  react(uid, emoji) { const room = this.userRoom.get(uid); if (!room || room.status === 'lobby' || !REACTIONS.includes(emoji)) return; const s = Object.values(room.seats).find(x => x.userId === uid); if (s) this._broadcast(room, { type: 'g_react', seat: s.seat, emoji }); }
  disconnected(uid) {
    this.cancelQueue(uid, true); const room = this.userRoom.get(uid); if (!room) return;
    if (room.status === 'lobby') return this.leave(uid);
    const s = Object.values(room.seats).find(x => x.userId === uid); if (!s) return; s.connected = false;
    this._broadcast(room, { type: 'g_presence', seat: s.seat, connected: false });
    if (!Object.values(room.seats).some(x => x.userId && !x.left && x.connected)) { clearTimeout(room.disc); room.disc = setTimeout(() => { if (room.status === 'playing' && !Object.values(room.seats).some(x => x.userId && !x.left && x.connected)) this._destroy(room); }, 90e3); room.disc.unref?.(); }
  }
  reconnected(uid) {
    const room = this.userRoom.get(uid); if (!room) return; if (room.status === 'lobby') return this._lobbyUpdate(room);
    const s = Object.values(room.seats).find(x => x.userId === uid); if (!s) return; s.connected = true;
    this.hub.send(uid, { type: 'match', room: this.snapshot(room, uid), resume: true });
    this._broadcast(room, { type: 'g_presence', seat: s.seat, connected: true });
  }
}
