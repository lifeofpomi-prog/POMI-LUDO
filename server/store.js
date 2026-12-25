// JSON-file persistence (atomic, debounced) + helpers.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const AVATARS = 12;
export const dayKey = (t = Date.now()) => new Date(t + 5 * 3600e3).toISOString().slice(0, 10); // PKT day
export function weekKey(t = Date.now()) { const d = new Date(t + 5 * 3600e3); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return d.getUTCFullYear() + '-W' + Math.floor(((d - j) / 864e5 + j.getUTCDay()) / 7); }
export const levelOf = xp => Math.min(100, 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 40)));
export const xpForLevel = l => 40 * (l - 1) * (l - 1);

export class Store {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'pomi.json'); fs.mkdirSync(dir, { recursive: true });
    this.users = new Map(); this.sessions = new Map();
    this.dms = {}; this.lobby = []; this.wallet = []; this.history = []; this.bets = []; this.reports = [];
    this.stats = { games: 0, house: 0, since: Date.now() };
    this.byUid = new Map(); this.byPhone = new Map(); this.byEmail = new Map(); this.byGoogle = new Map(); this.byFb = new Map();
    this.dirty = false;
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const u of j.users || []) this._index(u);
      for (const s of j.sessions || []) if (s.exp > Date.now() && this.users.has(s.uid)) this.sessions.set(s.t, s);
      this.dms = j.dms || {}; this.lobby = j.lobby || []; this.wallet = j.wallet || [];
      this.history = j.history || []; this.bets = j.bets || []; this.reports = j.reports || [];
      this.stats = { ...this.stats, ...(j.stats || {}) };
    } catch {}
    this.remote = process.env.SUPABASE_SERVICE_KEY ? { url: (process.env.SUPABASE_URL || 'https://eozouzfjucdjqgsdiopb.supabase.co') + '/rest/v1/pomi_state', key: process.env.SUPABASE_SERVICE_KEY } : null;
    if (this.remote) { const k = this.remote.key; this.remote.headers = k.startsWith('sb_') ? { apikey: k } : { apikey: k, Authorization: 'Bearer ' + k }; }
    this.timer = setInterval(() => this.flush(), 3000); this.timer.unref();
  }
  /** Optional cloud persistence (Supabase table pomi_state) — Render's free disk is wiped on every deploy. Call once before listen(). */
  async loadRemote() {
    if (!this.remote) return;
    try {
      const r = await fetch(this.remote.url + '?id=eq.1&select=data', { headers: this.remote.headers }); const rows = await r.json(); const j = rows?.[0]?.data; if (!j) return;
      for (const u of j.users || []) this._index(u);
      for (const s of j.sessions || []) if (s.exp > Date.now() && this.users.has(s.uid)) this.sessions.set(s.t, s);
      this.dms = j.dms || {}; this.lobby = j.lobby || []; this.wallet = j.wallet || [];
      this.history = j.history || []; this.bets = j.bets || []; this.reports = j.reports || [];
      this.stats = { ...this.stats, ...(j.stats || {}) }; console.log('  Loaded', this.users.size, 'users from Supabase');
    } catch (e) { console.error('Supabase load failed:', e.message); }
  }
  _index(u) {
    u.wagerLeft = Number(u.wagerLeft || 0);
    u.bonusClaimed = !!u.bonusClaimed;
    this.users.set(u.id, u); this.byUid.set(u.uid, u);
    if (u.phone) this.byPhone.set(u.phone, u); if (u.email) this.byEmail.set(u.email, u);
    if (u.google) this.byGoogle.set(u.google, u); if (u.fb) this.byFb.set(u.fb, u);
  }
  touch() { this.dirty = true; }
  flush() {
    if (!this.dirty) return; this.dirty = false;
    const j = JSON.stringify({
      users: [...this.users.values()], sessions: [...this.sessions.values()],
      dms: this.dms, lobby: this.lobby.slice(-60), wallet: this.wallet,
      history: this.history.slice(-2000), bets: this.bets.slice(-2000),
      reports: (this.reports || []).slice(-500), stats: this.stats,
    });
    const tmp = this.file + '.tmp';
    if (this.remote) fetch(this.remote.url, { method: 'POST', headers: { ...this.remote.headers, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: 1, data: JSON.parse(j), updated_at: new Date().toISOString() }) }).then(r => { if (!r.ok) { this.dirty = true; console.error('Supabase save failed', r.status); } }).catch(e => { this.dirty = true; console.error('Supabase save failed:', e.message); });
    try { fs.writeFileSync(tmp, j); fs.renameSync(tmp, this.file); } catch (e) { console.error('save failed', e.message); this.dirty = true; }
  }
  newUid() {
    for (let d = 4; d <= 9; d++) for (let i = 0; i < 40; i++) {
      const n = crypto.randomInt(10 ** (d - 1), 10 ** d), uid = 'POMI-' + n;
      if (!this.byUid.has(uid)) return uid;
    }
    return 'POMI-' + crypto.randomBytes(5).toString('hex');
  }
  createUser(p) {
    const u = {
      id: crypto.randomBytes(12).toString('hex'), uid: this.newUid(), name: 'Player', avatar: crypto.randomInt(AVATARS),
      phone: null, email: null, google: null, fb: null, pass: null, guest: false, coins: 0, xp: 0,
      wagerLeft: 0, bonusClaimed: false,
      created: Date.now(), last: Date.now(), stats: { games: 0, wins: 0, captures: 0, home: 0 }, week: { k: weekKey(), wins: 0 },
      friends: [], reqIn: [], reqOut: [], recent: [], skins: { board: 'classic', dice: 'classic', frame: 'none' }, ads: { day: '', n: 0 }, daily: { last: '', streak: 0 }, refillAt: 0,
      missions: { day: dayKey(), p: { play: 0, win: 0, cap: 0 }, claimed: {} }, blocked: false, fails: 0, lockUntil: 0, ...p,
    };
    this._index(u); this.touch(); this.flush(); return u;
  }
  newSession(uid) { const t = crypto.randomBytes(24).toString('hex'); this.sessions.set(t, { t, uid, exp: Date.now() + 365 * 864e5 }); this.touch(); this.flush(); return t; }
  userByToken(t) { const s = this.sessions.get(t); if (!s) return null; if (s.exp < Date.now()) { this.sessions.delete(t); return null; } return this.users.get(s.uid) || null; }
  dropUserSessions(userId) { for (const [t, s] of this.sessions) if (s.uid === userId) this.sessions.delete(t); this.touch(); }
  dropSession(t) { this.sessions.delete(t); this.touch(); }
  dmKey(a, b) { return a < b ? a + ':' + b : b + ':' + a; }
  addDm(a, b, msg) { const k = this.dmKey(a, b); const cut = Date.now() - 24 * 3600e3; this.dms[k] = (this.dms[k] || []).filter(x => x.t > cut); this.dms[k].push(msg); if (this.dms[k].length > 80) this.dms[k].shift(); this.touch(); }
}

export const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => new Promise((res, rej) =>
  crypto.scrypt(pw, salt, 32, { N: 16384 }, (e, k) => (e ? rej(e) : res({ salt, hash: k.toString('hex') }))));
export const checkPw = async (pw, p) => { if (!p) return false; const h = await hashPw(pw, p.salt); return crypto.timingSafeEqual(Buffer.from(h.hash, 'hex'), Buffer.from(p.hash, 'hex')); };

export function normPhone(s) {
  let d = String(s || '').replace(/[^\d+]/g, ''); if (!d) return null;
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('03') && d.length === 11) d = '92' + d.slice(1); else if (d.startsWith('3') && d.length === 10) d = '92' + d;
  return /^\d{9,15}$/.test(d) ? '+' + d : null;
}
export const normEmail = s => { const e = String(s || '').trim().toLowerCase(); return /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/.test(e) && e.length <= 120 ? e : null; };
const BAD = /(fuck|bitch|asshole|bastard|madarch|behenc|bhenc|chutiy|harami|gandu|randi|lund|bhosd|sex)/i;
export const clean = (t, n = 60) => String(t ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n).replace(BAD, m => '*'.repeat(m.length));
export const validName = s => /^[\p{L}\p{N}_. -]{3,16}$/u.test(s) && !BAD.test(s);

/** Strong-enough password: 8-64 chars with at least one letter and one number. */
export const passwordProblem = pw => {
  pw = String(pw || '');
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 64) return 'Password must be 64 characters or fewer.';
  if (!/[A-Za-z\p{L}]/u.test(pw) || !/\d/.test(pw)) return 'Password must include at least one letter and one number.';
  if (/^(.)\1+$/.test(pw) || /^(password|12345678|qwerty123|ludo1234)/i.test(pw)) return 'That password is too easy to guess.';
  return null;
};