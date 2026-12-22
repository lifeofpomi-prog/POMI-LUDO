// One-time-password challenges: random 6-digit codes, stored only as keyed hashes,
// short expiry, limited attempts, resend cool-down, a fresh code on every send, single use.
import crypto from 'node:crypto';

export const OTP = { TTL_MS: 5 * 60e3, RESEND_MS: 30e3, MAX_TRIES: 5, MAX_SENDS: 5, PER_DEST_HOUR: 6 };
const SECRET = crypto.randomBytes(32);
const mac = (id, code) => crypto.createHmac('sha256', SECRET).update(id + ':' + code).digest();

export const maskDest = (channel, to) => {
  if (channel === 'email') { const [u, d] = String(to).split('@'); return (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '*'.repeat(Math.min(5, u.length - 2))) + '@' + d; }
  const s = String(to); return s.slice(0, 3) + '*'.repeat(Math.max(3, s.length - 6)) + s.slice(-3);
};

export class OtpBox {
  constructor() {
    this.map = new Map(); this.dest = new Map();
    this.sweep = setInterval(() => { const n = Date.now(); for (const [k, r] of this.map) if (r.exp + 600e3 < n) this.map.delete(k); for (const [k, a] of this.dest) { const f = a.filter(t => t > n - 3600e3); f.length ? this.dest.set(k, f) : this.dest.delete(k); } }, 60e3);
    this.sweep.unref();
  }
  /** Too many codes sent to this address/number within the hour? */
  destBlocked(to) { const n = Date.now(); return (this.dest.get(to) || []).filter(t => t > n - 3600e3).length >= OTP.PER_DEST_HOUR; }
  create({ purpose, channel, to, userId = null, data = null, decoy = false }) {
    const id = crypto.randomBytes(20).toString('hex');
    const rec = { id, purpose, channel, to, userId, data, decoy, tries: 0, sends: 0, sentAt: 0, exp: 0, hash: null, used: false };
    this.map.set(id, rec); return rec;
  }
  /** Generate a NEW code for the challenge (the previous one stops working). */
  issue(rec) {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), n = Date.now();
    rec.hash = mac(rec.id, code); rec.exp = n + OTP.TTL_MS; rec.sentAt = n; rec.sends++; rec.tries = 0;
    if (!rec.decoy) (this.dest.get(rec.to) || this.dest.set(rec.to, []).get(rec.to)).push(n);
    return code;
  }
  get(id) { const r = this.map.get(String(id || '')); return r && !r.used ? r : null; }
  resendIn(rec) { return Math.max(0, Math.ceil((rec.sentAt + OTP.RESEND_MS - Date.now()) / 1000)); }
  drop(id) { this.map.delete(id); }
  /** Check a code. On success the challenge is consumed. */
  check(id, purposes, code) {
    const rec = this.get(id);
    if (!rec || !purposes.includes(rec.purpose)) return { error: 'This verification session is no longer valid. Please start again.', fatal: true };
    if (Date.now() > rec.exp) { this.map.delete(rec.id); return { error: 'This code has expired. Please request a new one.', expired: true }; }
    if (rec.tries >= OTP.MAX_TRIES) { this.map.delete(rec.id); return { error: 'Too many incorrect attempts. Please start again.', fatal: true }; }
    rec.tries++;
    const given = mac(rec.id, String(code || '').replace(/\D/g, '').padStart(6, '#').slice(0, 6));
    const ok = !rec.decoy && rec.hash && crypto.timingSafeEqual(given, rec.hash);
    if (!ok) { const left = OTP.MAX_TRIES - rec.tries; if (left <= 0) { this.map.delete(rec.id); return { error: 'Too many incorrect attempts. Please start again.', fatal: true }; } return { error: `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` }; }
    rec.used = true; this.map.delete(rec.id); return { rec };
  }
}
