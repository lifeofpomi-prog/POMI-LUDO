// Pomi Ludo server — zero dependencies. Run:  node server/server.js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { attachWs } from './ws.js';
import { Store, hashPw, checkPw, normPhone, normEmail, clean, validName, levelOf, xpForLevel, dayKey, weekKey, AVATARS, passwordProblem } from './store.js';
import { SKINS, VIP_LEVEL, skinOk } from './skins.js';
import { OtpBox, OTP, maskDest } from './otp.js';
import { deliverOtp, emailReady, smsReady } from './mailer.js';
import { Games, CFG, REACTIONS } from './rooms.js';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, '..');
const PUB = path.join(ROOT, 'public');
const env = process.env;
const PORT = +env.PORT || 5000;
const MAX_ONLINE = +env.MAX_ONLINE || 500;
const GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_ID || '894173105892-2ibk6ouiag9h1jq2em3h9ojpa7nv1v2n.apps.googleusercontent.com';
const FB_APP_ID = env.FACEBOOK_APP_ID || '', FB_APP_SECRET = env.FACEBOOK_APP_SECRET || '';
const ADMIN_KEY = env.ADMIN_KEY || 'pomipomigame1';
const NO_LIMIT = env.DISABLE_RATE_LIMIT === '1';
const CORS = env.CORS_ORIGIN || '';
const SUPA_URL = (env.SUPABASE_URL || 'https://eozouzfjucdjqgsdiopb.supabase.co').replace(/\/$/, ''), SUPA_ANON = env.SUPABASE_ANON_KEY || 'sb_publishable_9bwB2NPiPfERwoHNnleVLw_TqanWzJd';
const ECHO_OTP = env.OTP_ECHO === '1';
const otps = new OtpBox();

const store = new Store(env.DATA_DIR || path.join(ROOT, 'data'));
const conns = new Map();
let walletReqs = [];
const notes = [];
const hub = {
  send(uid, msg) { conns.get(uid)?.send(msg); },
  isOnline: uid => conns.has(uid),
  userChanged(u) { conns.get(u.id)?.send({ type: 'me', me: publicSelf(u) }); },
};
const games = new Games(store, hub);

const MISSIONS = [
  { id: 'play', key: 'play', need: 3, reward: 0, label: 'Play 3 games' },
  { id: 'win', key: 'win', need: 2, reward: 0, label: 'Win 2 games' },
  { id: 'cap', key: 'cap', need: 5, reward: 0, label: 'Capture 5 tokens' },
];
function freshMissions(u) { const d = dayKey(); if (u.missions.day !== d) u.missions = { day: d, p: { play: 0, win: 0, cap: 0 }, claimed: {} }; }
function publicUser(u) { const level = levelOf(u.xp); return { uid: u.uid, name: u.name, avatar: u.avatar, level, vip: level >= VIP_LEVEL, frame: u.skins?.frame || 'none', picture: u.picture || '', stats: u.stats }; }
const bonusPending = u => walletReqs.some(x => x.userId === u.id && x.type === 'bonus' && x.status === 'pending');
function publicSelf(u) {
  freshMissions(u); const lv = levelOf(u.xp), today = dayKey(), yest = dayKey(Date.now() - 864e5);
  const streak = u.daily.last === today || u.daily.last === yest ? u.daily.streak : 0;
  return {
    ...publicUser(u), coins: u.coins, balance: u.coins, xp: u.xp, xpBase: xpForLevel(lv), xpNext: lv >= 100 ? xpForLevel(lv) + 1 : xpForLevel(lv + 1), phone: u.phone, email: u.email, picture: u.picture || '', vip: lv >= VIP_LEVEL, skins: u.skins || { board: 'classic', dice: 'classic', frame: 'none' },
    ads: { left: 0, max: 0, reward: 0 },
    wagerLeft: Math.max(0, Number(u.wagerLeft || 0)),
    bonus: { claimed: !!u.bonusClaimed, pending: bonusPending(u), amount: 100, level: 5 },
    refillIn: Math.max(0, u.refillAt - Date.now()), canRefill: false,
    missions: MISSIONS.map(m => ({ id: m.id, label: m.label, need: m.need, have: Math.min(m.need, u.missions.p[m.key] || 0), reward: 0, claimed: !!u.missions.claimed[m.id] })),
    unread: Object.values(u.unread || {}).reduce((a, b) => a + b, 0),
    reqIn: u.reqIn.length,
  };
}
// Deposit par kitni game khelni paregi: 100 par poori, 100 se zyada aur 500 se kam par 50%, 500 ya zyada par 60%
const wagerFor = amount => amount <= 100 ? amount : amount < 500 ? Math.ceil(amount * 0.5) : Math.ceil(amount * 0.6);
const shotOk = s => typeof s === 'string' && s.startsWith('data:' + 'image/') && s.length > 100 && s.length < 800000;
const shotHash = s => crypto.createHash('sha256').update(s).digest('hex');
const shotUsed = hash => walletReqs.some(x => x.shotHash === hash) || store.history.some(x => x.shotHash === hash);

const J = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(CORS && { 'Access-Control-Allow-Origin': CORS, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' }) }); res.end(b); };
const readBody = (req, max = 20000) => new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > max) { no(new Error('big')); req.destroy(); } else ch.push(c); }); req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString()) : {}); } catch { ok({}); } }); req.on('error', no); });
const ipOf = req => (env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
const buckets = new Map();
function limited(key, max, windowMs) {
  if (NO_LIMIT) return false; const now = Date.now(); let b = buckets.get(key);
  if (!b || b.t < now) { b = { t: now + windowMs, n: 0 }; buckets.set(key, b); } return ++b.n > max;
}
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (b.t < n) buckets.delete(k); }, 60000).unref();
const authUser = req => { const h = req.headers.authorization || ''; const u = h.startsWith('Bearer ') ? store.userByToken(h.slice(7)) : null; return u && !u.blocked ? u : null; };
const loginReply = (res, u, code = 200) => { u.last = Date.now(); store.touch(); J(res, code, { token: store.newSession(u.id), me: publicSelf(u) }); };
const online = () => conns.size;
const isFriend = (a, b) => a.friends.includes(b.id);
const friendRow = f => ({ ...publicUser(f), online: conns.has(f.id), inGame: games.inGame(f.id) });
function cleanName(s, fb) { s = String(s || '').replace(/[^\p{L}\p{N}_. -]/gu, '').trim().slice(0, 16); return validName(s) ? s : fb; }

async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  if (m === 'OPTIONS') { res.writeHead(204, CORS ? { 'Access-Control-Allow-Origin': CORS, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' } : {}); return res.end(); }
  if (p === '/api/health') return J(res, 200, { ok: true, online: online(), max: MAX_ONLINE });
  if (p === '/api/config') return J(res, 200, { online: online(), max: MAX_ONLINE, google: GOOGLE_CLIENT_ID, facebook: FB_APP_ID && FB_APP_SECRET ? FB_APP_ID : '', fees: CFG.FEES, vipFees: CFG.VIP_FEES, skins: SKINS, vipLevel: VIP_LEVEL, ads: { unit: '', reward: 0, perDay: 0, minWatchMs: 0 }, bonus: { level: 5, amount: 100 }, supabase: { url: SUPA_URL, anon: SUPA_ANON }, otp: { email: emailReady(), sms: smsReady(), echo: ECHO_OTP, turnMs: CFG.TURN_MS }, reactions: REACTIONS, avatars: AVATARS });
  const ip = ipOf(req);

  const authLimit = (n = 40) => limited('au' + ip, n, 600e3);
  const TOO_MANY = { error: 'Too many requests. Please wait a few minutes and try again.' };
  const parseId = raw => {
    const v = String(raw || '').trim(); if (!v) return null;
    if (v.includes('@')) { const e = normEmail(v); return e ? { kind: 'email', value: e } : null; }
    if (/^pomi-?\d+$/i.test(v)) return { kind: 'uid', value: v.toUpperCase().replace(/^POMI-?/, 'POMI-') };
    const p = normPhone(v); return p ? { kind: 'phone', value: p } : null;
  };
  const findByIdent = id => id.kind === 'email' ? store.byEmail.get(id.value) : id.kind === 'phone' ? store.byPhone.get(id.value) : store.byUid.get(id.value);
  const channelFor = (u, id) => id.kind === 'phone' && u.phone ? 'phone' : id.kind === 'email' && u.email ? 'email' : u.email ? 'email' : 'phone';
  const challengeReply = (res, rec, extra = {}, code) => J(res, 200, { challenge: rec.id, channel: rec.channel, to: maskDest(rec.channel, rec.to), resendIn: OTP.RESEND_MS / 1000, expiresIn: OTP.TTL_MS / 1000, ...(ECHO_OTP && code ? { devCode: code } : {}), ...extra });
  async function startChallenge(res, o, { silent = false } = {}) {
    if (otps.destBlocked(o.to)) { J(res, 429, { error: 'Too many codes were requested for this address. Please try again later.' }); return null; }
    const rec = otps.create(o); const code = otps.issue(rec);
    if (o.decoy) return { rec, code };
    if (silent) { deliverOtp(o.channel, o.to, code, o.purpose).catch(e => console.error('OTP delivery failed:', e.message)); return { rec, code }; }
    try { const r = await deliverOtp(o.channel, o.to, code, o.purpose); rec.test = r.test; }
    catch (e) { console.error('OTP delivery failed:', e.message); otps.drop(rec.id); J(res, 502, { error: 'We could not send the verification code right now. Please try again shortly.' }); return null; }
    return { rec, code };
  }

  if (m === 'POST' && p === '/api/auth/signup') {
    if (limited('su' + ip, 10, 3600e3) || authLimit()) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const name = cleanName(d.name, null), id = parseId(d.id || d.email || d.phone), pw = String(d.password || '');
    if (!name) return J(res, 400, { error: 'Name must be 3–16 letters or numbers (no symbols).' });
    if (!id || id.kind === 'uid') return J(res, 400, { error: 'Enter a valid email address or mobile number (with country code, e.g. +923001234567).' });
    const bad = passwordProblem(pw); if (bad) return J(res, 400, { error: bad });
    if (findByIdent(id)) return J(res, 409, { error: `This ${id.kind === 'email' ? 'email address' : 'mobile number'} is already registered. Please log in.` });
    const channel = id.kind === 'email' ? 'email' : 'phone';
    const ch = await startChallenge(res, { purpose: 'signup', channel, to: id.value, data: { name, kind: id.kind, value: id.value, pass: await hashPw(pw) } }); if (!ch) return;
    return challengeReply(res, ch.rec, { test: !!ch.rec.test }, ch.code);
  }
  if (m === 'POST' && p === '/api/auth/login') {
    if (limited('li' + ip, 25, 600e3) || authLimit()) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const id = parseId(d.id), pw = String(d.password || '');
    const u = id && findByIdent(id); const BAD = { error: 'Incorrect email / mobile number or password.' };
    if (!u || !u.pass) { await hashPw(pw || 'x'); return J(res, 401, BAD); }
    if (u.lockUntil > Date.now()) return J(res, 429, { error: `Too many failed attempts. Try again in ${Math.ceil((u.lockUntil - Date.now()) / 60000)} minute(s) or reset your password.` });
    if (!(await checkPw(pw, u.pass))) {
      if (++u.fails >= 5) { u.fails = 0; u.lockUntil = Date.now() + 15 * 60e3; store.touch(); return J(res, 429, { error: 'Too many failed attempts. This account is locked for 15 minutes. You can reset your password instead.' }); }
      store.touch(); return J(res, 401, BAD);
    }
    if (u.blocked) return J(res, 403, { error: 'This account has been suspended.' });
    u.fails = 0; const channel = channelFor(u, id), to = channel === 'email' ? u.email : u.phone;
    const ch = await startChallenge(res, { purpose: 'login', channel, to, userId: u.id }); if (!ch) return;
    return challengeReply(res, ch.rec, { test: !!ch.rec.test }, ch.code);
  }
  if (m === 'POST' && p === '/api/auth/verify') {
    if (limited('vf' + ip, 40, 600e3)) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const r = otps.check(d.challenge, ['signup', 'login'], d.code);
    if (r.error) return J(res, 400, { error: r.error, fatal: !!r.fatal, expired: !!r.expired });
    const rec = r.rec;
    if (rec.purpose === 'signup') {
      const x = rec.data; if (x.kind === 'email' ? store.byEmail.has(x.value) : store.byPhone.has(x.value)) return J(res, 409, { error: 'This account was already created. Please log in.' });
      const u = store.createUser({ name: x.name, pass: x.pass, [x.kind]: x.value }); return loginReply(res, u, 201);
    }
    const u = store.users.get(rec.userId); if (!u || u.blocked) return J(res, 403, { error: 'This account has been suspended.' });
    return loginReply(res, u);
  }
  if (m === 'POST' && p === '/api/auth/resend') {
    if (limited('rs' + ip, 20, 600e3)) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const rec = otps.get(d.challenge); if (!rec) return J(res, 400, { error: 'This verification session has expired. Please start again.', fatal: true });
    const wait = otps.resendIn(rec); if (wait > 0) return J(res, 429, { error: `Please wait ${wait}s before requesting another code.`, resendIn: wait });
    if (rec.sends >= OTP.MAX_SENDS) { otps.drop(rec.id); return J(res, 429, { error: 'Too many codes requested. Please start again later.', fatal: true }); }
    if (!rec.decoy && otps.destBlocked(rec.to)) return J(res, 429, { error: 'Too many codes were requested for this address. Please try again later.' });
    const code = otps.issue(rec);
    if (!rec.decoy) { try { await deliverOtp(rec.channel, rec.to, code, rec.purpose); } catch (e) { console.error('OTP delivery failed:', e.message); return J(res, 502, { error: 'We could not send the code. Please try again shortly.' }); } }
    return J(res, 200, { ok: true, resendIn: OTP.RESEND_MS / 1000, expiresIn: OTP.TTL_MS / 1000, ...(ECHO_OTP ? { devCode: code } : {}) });
  }
  if (m === 'POST' && p === '/api/auth/forgot') {
    if (limited('fg' + ip, 10, 3600e3) || authLimit()) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const id = parseId(d.id); if (!id) return J(res, 400, { error: 'Enter your registered email address or mobile number.' });
    const u = findByIdent(id); const real = u && !u.blocked && (u.email || u.phone);
    const channel = real ? channelFor(u, id) : id.kind === 'email' ? 'email' : 'phone';
    const to = real ? (channel === 'email' ? u.email : u.phone) : (id.kind === 'uid' ? 'player@example.invalid' : id.value);
    const ch = await startChallenge(res, { purpose: 'reset', channel: id.kind === 'uid' && !real ? 'email' : channel, to, userId: real ? u.id : null, decoy: !real }, { silent: true }); if (!ch) return;
    return challengeReply(res, ch.rec, { notice: 'If an account exists for this address, a verification code has been sent.' }, real ? ch.code : undefined);
  }
  if (m === 'POST' && p === '/api/auth/reset') {
    if (limited('rp' + ip, 20, 600e3)) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const pw = String(d.password || ''); const bad = passwordProblem(pw); if (bad) return J(res, 400, { error: bad });
    const r = otps.check(d.challenge, ['reset'], d.code); if (r.error) return J(res, 400, { error: r.error, fatal: !!r.fatal, expired: !!r.expired });
    const u = store.users.get(r.rec.userId); if (!u || u.blocked) return J(res, 400, { error: 'This verification session is no longer valid.', fatal: true });
    u.pass = await hashPw(pw); u.fails = 0; u.lockUntil = 0; store.dropUserSessions(u.id); conns.get(u.id)?.close(4002); store.touch();
    return J(res, 200, { ok: true, message: 'Your password has been changed. Please log in with your new password.' });
  }
  if (m === 'POST' && p === '/api/auth/supabase') {
    if (authLimit(60)) return J(res, 429, TOO_MANY);
    const d = await readBody(req); let info;
    try { const r = await fetch(SUPA_URL + '/auth/v1/user', { headers: { apikey: SUPA_ANON, Authorization: 'Bearer ' + String(d.accessToken || '') }, signal: AbortSignal.timeout(10000) }); info = await r.json(); if (!r.ok) throw 0; } catch { return J(res, 401, { error: 'Sign-in could not be verified. Please try again.' }); }
    const email = info.email_confirmed_at || info.confirmed_at ? normEmail(info.email) : null; if (!email) return J(res, 401, { error: 'Your email address is not verified.' });
    let u = store.byEmail.get(email);
    if (!u) { u = store.createUser({ email, sb: info.id }); u.name = cleanName(info.user_metadata?.full_name || info.user_metadata?.name || email.split('@')[0], 'Player' + u.uid.slice(5, 9)); }
    if (u.blocked) return J(res, 403, { error: 'This account has been suspended.' });
    return loginReply(res, u);
  }
  if (m === 'POST' && p === '/api/auth/google') {
    if (!GOOGLE_CLIENT_ID) return J(res, 501, { error: 'Google sign-in is not available yet.' });
    if (authLimit(60)) return J(res, 429, TOO_MANY);
    const d = await readBody(req);
    let info; try { const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(d.credential || ''))); info = await r.json(); if (!r.ok) throw 0; } catch { return J(res, 401, { error: 'Google sign-in could not be verified.' }); }
    if (info.aud !== GOOGLE_CLIENT_ID || !info.sub || !['accounts.google.com', 'https://accounts.google.com'].includes(info.iss) || +info.exp * 1000 < Date.now()) return J(res, 401, { error: 'Google sign-in could not be verified.' });
    const email = info.email_verified === 'true' || info.email_verified === true ? normEmail(info.email) : null;
    let u = store.byGoogle.get(info.sub) || (email && store.byEmail.get(email));
    if (!u) { u = store.createUser({ google: info.sub, email }); u.name = cleanName(info.name, 'Player' + u.uid.slice(5, 9)); }
    else if (!u.google) { u.google = info.sub; store.byGoogle.set(info.sub, u); store.touch(); }
    if (info.picture && /^https:\/\//.test(info.picture)) { u.picture = String(info.picture).slice(0, 300); store.touch(); }
    if (u.blocked) return J(res, 403, { error: 'This account has been suspended.' });
    return loginReply(res, u);
  }
  if (m === 'POST' && p === '/api/auth/facebook') {
    if (!FB_APP_ID || !FB_APP_SECRET) return J(res, 501, { error: 'Facebook sign-in is not available yet.' });
    if (authLimit(60)) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const tok = String(d.accessToken || '');
    let me; try {
      const dbg = await (await fetch(`https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(tok)}&access_token=${FB_APP_ID}|${FB_APP_SECRET}`)).json();
      if (!dbg.data?.is_valid || dbg.data.app_id !== FB_APP_ID) throw 0;
      me = await (await fetch(`https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(tok)}`)).json(); if (!me.id) throw 0;
    } catch { return J(res, 401, { error: 'Facebook sign-in could not be verified.' }); }
    const email = me.email ? normEmail(me.email) : null;
    let u = store.byFb.get(me.id) || (email && store.byEmail.get(email));
    if (!u) { u = store.createUser({ fb: me.id, email }); u.name = cleanName(me.name, 'Player' + u.uid.slice(5, 9)); }
    else if (!u.fb) { u.fb = me.id; store.byFb.set(me.id, u); store.touch(); }
    if (u.blocked) return J(res, 403, { error: 'This account has been suspended.' });
    return loginReply(res, u);
  }

  // ---- admin ----
  if (p === '/api/admin/stats') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const us = [...store.users.values()];
    return J(res, 200, { users: us.length, houseCoins: store.stats.house || 0, online: online(), max: MAX_ONLINE, ...games.stats(), totalGames: store.stats.games, coinsInCirculation: us.reduce((a, x) => a + x.coins, 0), uptimeMin: Math.round(process.uptime() / 60), memMB: Math.round(process.memoryUsage().rss / 1048576) });
  }
  if (m === 'GET' && p === '/api/admin/bets') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    return J(res, 200, { list: (store.bets || []).slice(-200).reverse() });
  }
  if (m === 'GET' && p === '/api/admin/wallet') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const pending = walletReqs.filter(x => x.status === 'pending');
    return J(res, 200, {
      list: pending.filter(x => x.type !== 'bonus').slice().reverse(),
      bonus: pending.filter(x => x.type === 'bonus').slice().reverse(),
      history: store.history.slice(-200).reverse(),
    });
  }
  if (m === 'GET' && p === '/api/admin/reports') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    return J(res, 200, { list: (store.reports || []).slice().reverse() });
  }
  if (m === 'POST' && p === '/api/admin/report-reply') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const d = await readBody(req);
    const r = (store.reports || []).find(x => x.id === d.id);
    if (!r) return J(res, 404, { error: 'Report not found' });
    r.reply = clean(d.reply, 1000);
    r.status = d.resolve ? 'resolved' : 'pending';
    r.repliedAt = Date.now();
    store.touch(); store.flush();
    const u = store.users.get(r.userId); if (u) hub.userChanged(u);
    return J(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/admin/report-done') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const d = await readBody(req);
    const r = (store.reports || []).find(x => x.id === d.id);
    if (r) { r.status = 'resolved'; r.repliedAt = Date.now(); }
    store.touch(); store.flush();
    return J(res, 200, { ok: true });
  }
  if (m === 'GET' && p === '/api/admin/users') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const tot = {};
    for (const h of store.history) { if (h.status !== 'approved') continue; const t = tot[h.userId] ||= { dep: 0, wd: 0 }; if (h.type === 'deposit') t.dep += h.amount; else if (h.type === 'withdraw') t.wd += h.amount; }
    const list = [...store.users.values()].map(u => ({
      uid: u.uid, name: u.name, coins: u.coins, level: levelOf(u.xp), online: conns.has(u.id), last: u.last, created: u.created,
      via: u.google ? 'Google' : u.fb ? 'Facebook' : u.phone ? 'Mobile' : u.email ? 'Email' : 'Guest',
      email: u.email || '', phone: u.phone || '', blocked: !!u.blocked,
      wagerLeft: Math.max(0, Number(u.wagerLeft || 0)), bonusClaimed: !!u.bonusClaimed,
      dep: tot[u.id]?.dep || 0, wd: tot[u.id]?.wd || 0, games: u.stats?.games || 0, wins: u.stats?.wins || 0,
    })).sort((a, b) => (b.online - a.online) || (b.last - a.last));
    return J(res, 200, { list, total: list.length, google: list.filter(x => x.via === 'Google').length, online: online() });
  }
  if (m === 'POST' && p === '/api/admin/wallet-action') {
    if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return J(res, 403, { error: 'no' });
    const d = await readBody(req);
    const rq = walletReqs.find(x => x.id === d.id); if (!rq) return J(res, 404, { error: 'Not found' });
    const u = store.users.get(rq.userId); if (!u) return J(res, 404, { error: 'User not found' });
    if (d.action === 'approve') {
      if (rq.type === 'deposit') {
        u.coins += rq.amount;
        u.wagerLeft = Math.max(0, Number(u.wagerLeft || 0)) + wagerFor(rq.amount);
      } else if (rq.type === 'bonus') {
        if (u.bonusClaimed) return J(res, 400, { error: 'Is user ko bonus pehle mil chuka hai' });
        u.coins += 100;
        u.bonusClaimed = true;
      }
      rq.status = 'approved';
    } else {
      if (rq.type === 'withdraw') { u.coins += rq.amount; }
      rq.status = 'rejected';
    }
    // Screenshot history me bhi rahega, taake baad me proof rahe
    store.history.push({ ...rq, decidedAt: Date.now() });
    if (store.history.length > 2000) store.history.splice(0, store.history.length - 2000);
    walletReqs.splice(walletReqs.indexOf(rq), 1);
    store.touch(); store.flush(); hub.userChanged(u);
    return J(res, 200, { ok: true });
  }

  // ---- everything below needs login ----
  const me = authUser(req); if (!me) return J(res, 401, { error: 'Please log in.' });
  // ---- Wallet - Deposit / Withdraw ----
  if (m === 'POST' && p === '/api/wallet/deposit-request') {
    const d = await readBody(req, 900000);
    const amount = Math.floor(Number(d.amount || 0));
    if (!amount || amount < 100) return J(res, 400, { error: 'Kam se kam 100 ka deposit hota hai' });
    const bank = clean(d.bank || d.method, 30);
    if (!['Easypaisa', 'Upaisa'].includes(bank)) return J(res, 400, { error: 'Sirf Easypaisa ya Upaisa par deposit hota hai' });
    if (!d.txid) return J(res, 400, { error: 'Transaction ID likho' });
    if (!clean(d.sender, 40) || !clean(d.senderPhone, 20)) return J(res, 400, { error: 'Apna naam aur number likho' });
    if (!shotOk(d.shot)) return J(res, 400, { error: 'Screenshot sahi nahi laga, dobara lagao' });
    const txid = String(d.txid).trim().toUpperCase();
    if (walletReqs.some(x => String(x.txid || '').toUpperCase() === txid) || store.history.some(x => String(x.txid || '').toUpperCase() === txid)) return J(res, 400, { error: 'Ye Transaction ID pehle istemal ho chuki hai' });
    const hash = shotHash(d.shot);
    if (shotUsed(hash)) return J(res, 400, { error: 'Ye screenshot pehle bheja ja chuka hai, naya screenshot lagao' });
    walletReqs.push({ id: crypto.randomBytes(8).toString('hex'), userId: me.id, userName: me.name, userUid: me.uid, type: 'deposit', amount, txid, sender: clean(d.sender, 40), senderPhone: clean(d.senderPhone, 20), bank, shot: d.shot, shotHash: hash, status: 'pending', createdAt: Date.now() });
    store.touch(); store.flush();
    return J(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/wallet/withdraw-request') {
    const d = await readBody(req);
    const amount = Math.floor(Number(d.amount || 0));
    const left = Math.max(0, Number(me.wagerLeft || 0));
    if (left > 0) return J(res, 400, { error: 'Pehle Rs. ' + left + ' ki game aur khelo, phir withdraw hoga' });
    if (!amount || amount < 200) return J(res, 400, { error: 'Kam se kam 200 nikaal sakte ho' });
    if (amount > me.coins) return J(res, 400, { error: 'Balance kam hai' });
    if (!d.account) return J(res, 400, { error: 'Apna number likho' });
    me.coins -= amount;
    walletReqs.push({ id: crypto.randomBytes(8).toString('hex'), userId: me.id, userName: me.name, userUid: me.uid, type: 'withdraw', amount, method: clean(d.method, 30), account: clean(d.account, 80), status: 'pending', createdAt: Date.now() });
    store.touch(); store.flush(); hub.userChanged(me);
    return J(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/bonus/claim') {
    const d = await readBody(req, 900000);
    if (levelOf(me.xp) < 5) return J(res, 400, { error: 'Bonus Level 5 par milega. Tum abhi Level ' + levelOf(me.xp) + ' par ho' });
    if (me.bonusClaimed) return J(res, 400, { error: 'Tumhe Level 5 bonus pehle mil chuka hai' });
    if (bonusPending(me)) return J(res, 400, { error: 'Bonus ki request pehle ja chuki hai, admin ke OK ka intezar karo' });
    const phone = clean(d.phone, 20);
    if (!phone) return J(res, 400, { error: 'Apna number likho' });
    if (!shotOk(d.shot)) return J(res, 400, { error: 'Level ka screenshot sahi nahi laga, dobara lagao' });
    const hash = shotHash(d.shot);
    if (shotUsed(hash)) return J(res, 400, { error: 'Ye screenshot pehle bheja ja chuka hai, naya screenshot lagao' });
    walletReqs.push({ id: crypto.randomBytes(8).toString('hex'), userId: me.id, userName: me.name, userUid: me.uid, type: 'bonus', amount: 100, level: levelOf(me.xp), phone, senderPhone: phone, shot: d.shot, shotHash: hash, status: 'pending', createdAt: Date.now() });
    store.touch(); store.flush(); hub.userChanged(me);
    return J(res, 200, { ok: true, me: publicSelf(me) });
  }
  if (m === 'GET' && p === '/api/wallet/history') {
    return J(res, 200, { list: [...store.history, ...walletReqs].filter(x => x.userId === me.id).slice(-20).reverse().map(x => ({ type: x.type, amount: x.amount, status: x.status, createdAt: x.createdAt })) });
  }
  if (m === 'POST' && p === '/api/report') {
    if (limited('rep' + me.id, 5, 3600e3)) return J(res, 429, { error: 'Too many reports. Please try again later.' });
    const d = await readBody(req);
    const text = clean(d.text, 1000);
    if (!text || text.length < 5) return J(res, 400, { error: 'Please write your problem clearly' });
    store.reports ||= [];
    store.reports.push({ id: crypto.randomBytes(8).toString('hex'), userId: me.id, uid: me.uid, name: me.name, cat: clean(d.cat, 30) || 'Other', text, reply: '', status: 'pending', createdAt: Date.now() });
    if (store.reports.length > 500) store.reports.splice(0, store.reports.length - 500);
    store.touch(); store.flush();
    return J(res, 200, { ok: true });
  }
  if (m === 'GET' && p === '/api/my-reports') {
    const list = (store.reports || []).filter(x => x.userId === me.id || x.uid === me.uid).slice().reverse()
      .map(x => ({ id: x.id, cat: x.cat, text: x.text, reply: x.reply || '', status: x.status === 'resolved' ? 'resolved' : 'pending', createdAt: x.createdAt }));
    return J(res, 200, { list });
  }
  if (m === 'GET' && p === '/api/me') return J(res, 200, { me: publicSelf(me) });
  if (m === 'POST' && p === '/api/logout') { store.dropSession((req.headers.authorization || '').slice(7)); return J(res, 200, { ok: true }); }
  if (m === 'PATCH' && p === '/api/profile') {
    const d = await readBody(req);
    if (d.name !== undefined) { const n = cleanName(d.name, null); if (!n) return J(res, 400, { error: 'Name must be 3–16 letters or numbers.' }); me.name = n; }
    if (d.avatar !== undefined) me.avatar = Math.max(0, Math.min(AVATARS - 1, d.avatar | 0));
    store.touch(); return J(res, 200, { me: publicSelf(me) });
  }
  
  if (m === 'GET' && p === '/api/notes') {
    return J(res, 200, { list: notes.slice(-50).reverse() });
  }
  if (m === 'POST' && p === '/api/notes') {
    const d = await readBody(req);
    const text = String(d.text || '').trim().slice(0, 500);
    if (!text) return J(res, 400, { error: 'Please write a note' });
    notes.push({ name: me.name, text, createdAt: new Date().toISOString() });
    if (notes.length > 200) notes.shift();
    return J(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/account/link') {
    if (authLimit()) return J(res, 429, TOO_MANY);
    const d = await readBody(req); const id = parseId(d.id); if (!id || id.kind === 'uid') return J(res, 400, { error: 'Enter a valid email address or mobile number.' });
    if (findByIdent(id)) return J(res, 409, { error: 'That contact is already linked to an account.' });
    const channel = id.kind === 'email' ? 'email' : 'phone';
    const ch = await startChallenge(res, { purpose: 'link', channel, to: id.value, userId: me.id, data: { kind: id.kind, value: id.value } }); if (!ch) return;
    return challengeReply(res, ch.rec, { test: !!ch.rec.test }, ch.code);
  }
  if (m === 'POST' && p === '/api/account/link/verify') {
    const d = await readBody(req); const r = otps.check(d.challenge, ['link'], d.code); if (r.error) return J(res, 400, { error: r.error, fatal: !!r.fatal, expired: !!r.expired });
    if (r.rec.userId !== me.id) return J(res, 403, { error: 'Not allowed.' });
    const x = r.rec.data; if ((x.kind === 'email' ? store.byEmail : store.byPhone).has(x.value)) return J(res, 409, { error: 'That contact is already linked to an account.' });
    me[x.kind] = x.value; (x.kind === 'email' ? store.byEmail : store.byPhone).set(x.value, me); store.touch(); return J(res, 200, { me: publicSelf(me) });
  }
  if (m === 'POST' && (p === '/api/ad/start' || p === '/api/ad/claim')) {
    return J(res, 400, { error: 'Ads band kar diye gaye hain. XP sirf paisay wali game jeetne par milti hai.' });
  }
  if (m === 'POST' && p === '/api/skin/equip') {
    const d = await readBody(req); const lv = levelOf(me.xp);
    if (!skinOk(String(d.kind), String(d.id), lv)) return J(res, 400, { error: 'This skin is still locked.' });
    me.skins = { board: 'classic', dice: 'classic', frame: 'none', ...me.skins, [d.kind]: d.id }; store.touch(); return J(res, 200, { me: publicSelf(me) });
  }
  if (m === 'POST' && p === '/api/daily') {
    return J(res, 400, { error: 'Daily reward is disabled. Balance only comes from Wallet.' });
  }
  if (m === 'POST' && p === '/api/refill') {
    return J(res, 400, { error: 'Free refill is disabled. Balance only comes from Wallet.' });
  }
  if (m === 'POST' && p === '/api/missions/claim') {
    return J(res, 400, { error: 'Missions se XP nahi milti. XP sirf paisay wali game jeetne par milti hai.' });
  }
  if (m === 'GET' && p === '/api/leaderboard') {
    const t = url.searchParams.get('type'); const wk = weekKey();
    const val = t === 'level' ? x => x.xp : t === 'all' ? x => x.stats.wins : x => (x.week.k === wk ? x.week.wins : 0);
    const all = [...store.users.values()].filter(x => !x.blocked).map(x => ({ x, v: val(x) })).filter(r => r.v > 0).sort((a, b) => b.v - a.v);
    const rows = all.slice(0, 30).map((r, i) => ({ rank: i + 1, ...publicUser(r.x), value: t === 'level' ? levelOf(r.v) : r.v }));
    const idx = all.findIndex(r => r.x === me);
    return J(res, 200, { rows, mine: { rank: idx < 0 ? null : idx + 1, value: t === 'level' ? levelOf(me.xp) : val(me) } });
  }
  if (m === 'GET' && p === '/api/friends') {
    const get = ids => ids.map(id => store.users.get(id)).filter(Boolean);
    const fr = get(me.friends).map(f => ({ ...friendRow(f), unread: (me.unread || {})[f.id] || 0 })).sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
    const tag = u => ({ ...publicUser(u), online: conns.has(u.id), friend: isFriend(me, u), sent: me.reqOut.includes(u.id), received: me.reqIn.includes(u.id) });
    return J(res, 200, { friends: fr, incoming: get(me.reqIn).map(tag), outgoing: get(me.reqOut).map(tag), recent: get(me.recent || []).filter(u => u !== me).map(tag) });
  }
  if (m === 'GET' && p === '/api/users/search') {
    const q = String(url.searchParams.get('q') || '').trim(); if (q.length < 2) return J(res, 200, { users: [] });
    const exact = store.byUid.get(q.toUpperCase().replace(/^POMI(\d)/, 'POMI-$1')) || store.byUid.get('POMI-' + q);
    const out = new Map(); if (exact) out.set(exact.id, exact);
    if (out.size < 10) for (const u of store.users.values()) { if (u.name.toLowerCase().startsWith(q.toLowerCase())) out.set(u.id, u); if (out.size >= 10) break; }
    return J(res, 200, { users: [...out.values()].filter(u => u !== me).map(u => ({ ...publicUser(u), online: conns.has(u.id), friend: isFriend(me, u), sent: me.reqOut.includes(u.id), received: me.reqIn.includes(u.id) })) });
  }
  if (m === 'GET' && p.startsWith('/api/profile/')) {
    const u = store.byUid.get(decodeURIComponent(p.slice(13))); if (!u) return J(res, 404, { error: 'Player not found.' });
    return J(res, 200, { user: { ...publicUser(u), online: conns.has(u.id), friend: isFriend(me, u), sent: me.reqOut.includes(u.id), received: me.reqIn.includes(u.id), self: u === me } });
  }
  if (m === 'POST' && p.startsWith('/api/friends/')) {
    const d = await readBody(req); const act = p.slice(13); const t = store.byUid.get(String(d.uid || '')); if (!t || t === me) return J(res, 400, { error: 'Player not found.' });
    const ping = () => { conns.get(t.id)?.send({ type: 'friends' }); conns.get(me.id)?.send({ type: 'friends' }); };
    const rm = (a, id) => { const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); };
    if (act === 'request') {
      if (isFriend(me, t)) return J(res, 400, { error: 'You are already friends.' });
      if (me.reqIn.includes(t.id)) { rm(me.reqIn, t.id); rm(t.reqOut, me.id); me.friends.push(t.id); t.friends.push(me.id); }
      else if (!me.reqOut.includes(t.id)) { if (me.reqOut.length >= 50 || t.reqIn.length >= 50) return J(res, 400, { error: 'Friend request limit reached.' }); me.reqOut.push(t.id); t.reqIn.push(me.id); conns.get(t.id)?.send({ type: 'notif', text: `${me.name} sent you a friend request`, kind: 'friend' }); }
    } else if (act === 'accept') { if (!me.reqIn.includes(t.id)) return J(res, 400, { error: 'Friend request not found.' }); rm(me.reqIn, t.id); rm(t.reqOut, me.id); me.friends.push(t.id); t.friends.push(me.id); conns.get(t.id)?.send({ type: 'notif', text: `${me.name} accepted your friend request`, kind: 'friend' }); }
    else if (act === 'decline') { rm(me.reqIn, t.id); rm(t.reqOut, me.id); rm(me.reqOut, t.id); rm(t.reqIn, me.id); }
    else if (act === 'remove') { rm(me.friends, t.id); rm(t.friends, me.id); }
    else return J(res, 404, { error: 'unknown' });
    store.touch(); ping(); return J(res, 200, { ok: true });
  }
  if (m === 'GET' && p.startsWith('/api/dm/')) {
    const t = store.byUid.get(decodeURIComponent(p.slice(8))); if (!t || !isFriend(me, t)) return J(res, 403, { error: 'You can only chat with friends.' });
    if (me.unread?.[t.id]) { delete me.unread[t.id]; store.touch(); hub.userChanged(me); }
    return J(res, 200, { msgs: (store.dms[store.dmKey(me.id, t.id)] || []).filter(x => x.t > Date.now() - 24 * 3600e3).map(x => ({ from: x.f === me.id ? me.uid : t.uid, text: x.x, ts: x.t })) });
  }
  if (m === 'GET' && p === '/api/lobby') return J(res, 200, { msgs: store.lobby.slice(-40) });
  return J(res, 404, { error: 'Not found' });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const cache = new Map();
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  let st; try { st = fs.statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  let c = cache.get(file);
  if (!c || c.mtime !== st.mtimeMs) {
    const raw = fs.readFileSync(file), ext = path.extname(file), text = /^\.(html|js|css|json|webmanifest|svg)$/.test(ext);
    c = { mtime: st.mtimeMs, raw, gz: text ? zlib.gzipSync(raw, { level: 9 }) : null, type: TYPES[ext] || 'application/octet-stream', etag: '"' + crypto.createHash('md5').update(raw).digest('hex').slice(0, 16) + '"' }; cache.set(file, c);
  }
  const h = { 'Content-Type': c.type, ETag: c.etag, 'Cache-Control': ext(file) === '.png' ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === c.etag) { res.writeHead(304, h); return res.end(); }
  const gz = c.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) h['Content-Encoding'] = 'gzip'; h['Content-Length'] = (gz ? c.gz : c.raw).length;
  res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : gz ? c.gz : c.raw);
}
const ext = f => path.extname(f);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  } catch (e) { console.error(e); if (!res.headersSent) J(res, 500, { error: 'Server error' }); else res.end(); }
});
server.keepAliveTimeout = 65000;

attachWs(server, '/ws', (req, url) => { const u = store.userByToken(url.searchParams.get('token') || ''); return u && !u.blocked ? { user: u } : null; }, (conn, { user }) => {
  const had = conns.get(user.id);
  if (!had && conns.size >= MAX_ONLINE) { conn.send({ type: 'full', max: MAX_ONLINE }); conn.close(4003); return; }
  if (had && had !== conn) { had.send({ type: 'kicked' }); conns.delete(user.id); had.close(4001); games.disconnected(user.id); }
  conns.set(user.id, conn); user.last = Date.now();
  const tellFriends = on => { for (const fid of user.friends) conns.get(fid)?.send({ type: 'presence', uid: user.uid, online: on }); };
  tellFriends(true);
  conn.send({ type: 'hello', me: publicSelf(user), online: conns.size, max: MAX_ONLINE, now: Date.now() });
  games.reconnected(user.id);
  let tokens = 25, last = Date.now(), dropped = 0, lastChat = 0, lastLobby = 0;
  conn.onmessage = raw => {
    const now = Date.now(); tokens = Math.min(25, tokens + (now - last) / 120); last = now;
    if (tokens < 1) { if (++dropped > 300) conn.close(1008); return; } tokens--;
    let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m.t !== 'string') return;
    const err = e => e && conn.send({ type: 'error', msg: e });
    switch (m.t) {
      case 'ping': conn.send({ type: 'pong', online: conns.size }); break;
      case 'queue': err(games.queue(user.id, m)); break;
      case 'queue_cancel': games.cancelQueue(user.id); break;
      case 'room_create': err(games.createPrivate(user.id, m)); break;
      case 'room_join': err(games.joinPrivate(user.id, m.code)); break;
      case 'room_start': err(games.startPrivate(user.id)); break;
      case 'room_leave': games.leave(user.id); break;
      case 'roll': games.act(user.id, 'roll'); break;
      case 'move': if (Number.isInteger(m.token) && Number.isInteger(m.v)) games.act(user.id, 'move', m.token, m.v); break;
      case 'resume': games.resume(user.id); break;
      case 'room_team': games.setTeam(user.id, m.team); break;
      case 'forfeit': games.forfeit(user.id); break;
      case 'chat': if (now - lastChat > 700) { lastChat = now; games.chat(user.id, m.text); } break;
      case 'react': if (now - lastChat > 400) { lastChat = now; games.react(user.id, m.emoji); } break;
      case 'lobby': {
        if (now - lastLobby < 1500) break; const text = clean(m.text, 120); if (!text) break; lastLobby = now;
        const msg = { ...publicUser(user), text, ts: now }; store.lobby.push(msg); if (store.lobby.length > 80) store.lobby.shift(); store.touch();
        for (const c of conns.values()) c.send({ type: 'lobby', m: msg }); break;
      }
      case 'dm': {
        const t = store.byUid.get(String(m.to || '')); const text = clean(m.text, 200); if (!t || !text || !isFriend(user, t)) break;
        store.addDm(user.id, t.id, { f: user.id, x: text, t: now });
        const out = { type: 'dm', from: user.uid, to: t.uid, text, ts: now };
        conn.send(out); const tc = conns.get(t.id);
        if (tc) tc.send(out); else { (t.unread ||= {})[user.id] = ((t.unread[user.id]) || 0) + 1; }
        break;
      }
      case 'invite': {
        const t = store.byUid.get(String(m.uid || '')); const room = games.roomOf(user.id);
        if (!t || !isFriend(user, t) || !room || room.status !== 'lobby') break;
        conns.get(t.id)?.send({ type: 'invite', from: publicUser(user), code: room.code, mode: room.mode, players: room.players, fee: room.fee, teams: room.teams }); break;
      }
    }
  };
  conn.onclose = () => {
    if (conns.get(user.id) !== conn) return; conns.delete(user.id); user.last = Date.now();
    games.disconnected(user.id); tellFriends(false);
  };
});

function shutdown() { store.flush(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
await store.loadRemote();
walletReqs = store.wallet;
store.reports ||= [];
server.listen(PORT, () => console.log(`\n  🎲 Pomi Ludo server running at: http://localhost:${PORT}\n     Max online players: ${MAX_ONLINE} | Data: ${store.file}\n`));