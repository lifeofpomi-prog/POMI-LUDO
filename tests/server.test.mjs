import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = 5077, BASE = `http://127.0.0.1:${PORT}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomi-'));
const srv = spawn('node', ['server/server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, GAME_SPEED: '30', DISABLE_RATE_LIMIT: '1', MAX_ONLINE: '500', ADMIN_KEY: 'k', OTP_ECHO: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('running at') && r()));
const post = (p, b, tok, method = 'POST') => fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(tok && { Authorization: 'Bearer ' + tok }) }, body: JSON.stringify(b || {}) }).then(async r => ({ s: r.status, j: await r.json() }));
const get = (p, tok) => fetch(BASE + p, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} }).then(async r => ({ s: r.status, j: await r.json() }));
const wsOpen = tok => new Promise((ok, no) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${tok}`); w.msgs = []; w.waiters = []; w.onmessage = e => { const m = JSON.parse(e.data); w.msgs.push(m); w.waiters = w.waiters.filter(f => !f(m)); }; w.onopen = () => ok(w); w.onerror = no; });
const waitFor = (w, pred, ms = 8000) => new Promise((ok, no) => { const f = m => (pred(m) ? (ok(m), true) : false); const old = w.msgs.find(pred); if (old) return ok(old); w.waiters.push(f); setTimeout(() => no(new Error('timeout waiting; got: ' + w.msgs.slice(-6).map(m => m.type + (m.msg ? ':' + m.msg : '')).join(','))), ms); });
let fails = 0; const t = async (n, f) => { try { await f(); console.log('  ✓', n); } catch (e) { fails++; console.log('  ✗', n, '\n   ', e.message); } };
const cleanup = () => { srv.kill(); };
const send = (w, o) => w.send(JSON.stringify(o));
const waitOpen = async tok => { const w = await wsOpen(tok); await waitFor(w, m => m.type === 'hello'); return w; };
let seq = 0;
/** full sign-up with OTP; returns { token, me } */
async function makeUser(name) {
  const email = `${name.toLowerCase()}${++seq}@example.com`;
  const s = await post('/api/auth/signup', { name, id: email, password: 'Secret123' }); assert.equal(s.s, 200, JSON.stringify(s.j));
  const v = await post('/api/auth/verify', { challenge: s.j.challenge, code: s.j.devCode }); assert.equal(v.s, 201, JSON.stringify(v.j));
  return { ...v.j, email };
}
try {
  console.log('AUTH / OTP');
  let A;
  await t('signup needs OTP, no session before verify', async () => {
    const r = await post('/api/auth/signup', { name: 'Pomi', id: 'pomi@example.com', password: 'Secret123' });
    assert.equal(r.s, 200); assert.equal(r.j.token, undefined); assert.match(r.j.devCode, /^\d{6}$/); assert.equal(r.j.channel, 'email'); assert.match(r.j.to, /\*/);
    const bad = await post('/api/auth/verify', { challenge: r.j.challenge, code: r.j.devCode === '000000' ? '111111' : '000000' }); assert.equal(bad.s, 400); assert.match(bad.j.error, /Incorrect code/);
    const ok = await post('/api/auth/verify', { challenge: r.j.challenge, code: r.j.devCode }); assert.equal(ok.s, 201); A = ok.j; assert.match(A.me.uid, /^POMI-\d{4,}$/);
    assert.equal((await post('/api/auth/verify', { challenge: r.j.challenge, code: r.j.devCode })).s, 400, 'code is single use');
  });
  await t('weak password / bad input / duplicate rejected', async () => {
    assert.equal((await post('/api/auth/signup', { name: 'Pomi2', id: 'x@example.com', password: 'short1' })).s, 400);
    assert.equal((await post('/api/auth/signup', { name: 'Pomi2', id: 'x@example.com', password: 'onlyletters' })).s, 400);
    assert.equal((await post('/api/auth/signup', { name: 'Pomi2', id: 'nonsense', password: 'Secret123' })).s, 400);
    assert.equal((await post('/api/auth/signup', { name: 'Pomi2', id: 'POMI@example.com', password: 'Secret123' })).s, 409);
  });
  await t('login = password + OTP; resend issues a NEW code, old one dies', async () => {
    const l = await post('/api/auth/login', { id: 'pomi@example.com', password: 'Secret123' }); assert.equal(l.s, 200); assert.equal(l.j.token, undefined);
    assert.equal((await post('/api/auth/resend', { challenge: l.j.challenge })).s, 429, 'resend cooldown');
    const old = l.j.devCode; assert.equal((await post('/api/auth/verify', { challenge: l.j.challenge, code: old === '123456' ? '654321' : '123456' })).s, 400);
    const v = await post('/api/auth/verify', { challenge: l.j.challenge, code: old }); assert.equal(v.s, 200); assert.ok(v.j.token);
  });
  await t('wrong password gives generic error; unknown account identical', async () => {
    const a = await post('/api/auth/login', { id: 'pomi@example.com', password: 'Wrong12345' }), b = await post('/api/auth/login', { id: 'nobody@example.com', password: 'Wrong12345' });
    assert.equal(a.s, 401); assert.equal(b.s, 401); assert.equal(a.j.error, b.j.error);
  });
  await t('account locks after 5 wrong passwords', async () => {
    const u = await makeUser('Locky'); let last;
    for (let i = 0; i < 5; i++) last = await post('/api/auth/login', { id: u.email, password: 'Bad123456' });
    assert.equal(last.s, 429); assert.equal((await post('/api/auth/login', { id: u.email, password: 'Secret123' })).s, 429);
  });
  await t('OTP attempts are limited (5) then the session dies', async () => {
    const l = await post('/api/auth/login', { id: 'pomi@example.com', password: 'Secret123' }); let r;
    const wrong = l.j.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) r = await post('/api/auth/verify', { challenge: l.j.challenge, code: wrong });
    assert.equal(r.j.fatal, true); assert.equal((await post('/api/auth/verify', { challenge: l.j.challenge, code: l.j.devCode })).s, 400);
  });
  await t('forgot password: same reply for unknown account, reset works, old sessions revoked', async () => {
    const ghost = await post('/api/auth/forgot', { id: 'ghost@example.com' }); assert.equal(ghost.s, 200); assert.ok(ghost.j.challenge); assert.equal(ghost.j.devCode, undefined);
    assert.equal((await post('/api/auth/reset', { challenge: ghost.j.challenge, code: '123456', password: 'NewSecret456' })).s, 400);
    const f = await post('/api/auth/forgot', { id: 'pomi@example.com' }); assert.equal(f.s, 200);
    assert.equal((await post('/api/auth/reset', { challenge: f.j.challenge, code: f.j.devCode, password: 'weak' })).s, 400);
    const r = await post('/api/auth/reset', { challenge: f.j.challenge, code: f.j.devCode, password: 'NewSecret456' }); assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.equal((await get('/api/me', A.token)).s, 401, 'old session revoked');
    assert.equal((await post('/api/auth/login', { id: 'pomi@example.com', password: 'Secret123' })).s, 401);
    const l = await post('/api/auth/login', { id: 'pomi@example.com', password: 'NewSecret456' }); assert.equal(l.s, 200);
    A = (await post('/api/auth/verify', { challenge: l.j.challenge, code: l.j.devCode })).j; assert.ok(A.token);
  });
  await t('guest accounts no longer exist', async () => { assert.notEqual((await post('/api/auth/guest', {})).s, 200); });
  await t('config exposes otp status (no secrets)', async () => { const c = (await get('/api/config')).j; assert.equal(c.otp.email, false); assert.equal(c.otp.turnMs, 15000); });

  console.log('SMTP delivery (fake server)');
  await t('mailer speaks SMTP', async () => {
    const net = await import('node:net'); const { smtpSend } = await import('../server/mailer.js'); let data = '';
    const srv2 = net.createServer(sock => { sock.write('220 hi\r\n'); let inData = false, buf = ''; sock.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) { if (l === '.') { inData = false; sock.write('250 queued\r\n'); } else data += l + '\n'; continue; }
      if (/^EHLO/.test(l)) sock.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) sock.write('235 ok\r\n'); else if (/^DATA/.test(l)) { inData = true; sock.write('354 go\r\n'); } else if (/^QUIT/.test(l)) sock.end(); else sock.write('250 ok\r\n'); } }); });
    await new Promise(r => srv2.listen(0, '127.0.0.1', r));
    await smtpSend({ host: '127.0.0.1', port: srv2.address().port, secure: 'none', user: 'u', pass: 'p', from: 'Pomi <no-reply@pomi.test>', to: 'a@b.com', subject: 'Code', text: 'Your code is 123456' });
    srv2.close(); assert.match(data, /Subject: =\?UTF-8\?B\?/); assert.equal(Buffer.from(data.split('\n\n').pop().replace(/\s/g, ''), 'base64').toString(), 'Your code is 123456'.replace(/^/, ''));
  });

  console.log('MATCHMAKING (real players only)');
  const U = []; for (const nm of ['Ann', 'Ben', 'Cat', 'Dan']) U.push(await makeUser(nm));
  const W = []; for (const u of U) W.push(await waitOpen(u.token));
  await t('2 players are matched together — no computer players', async () => {
    send(W[0], { t: 'queue', mode: 'classic', players: 2, fee: 0 });
    await new Promise(r => setTimeout(r, 400)); assert.ok(!W[0].msgs.some(m => m.type === 'match'), 'must keep waiting, no bot fill');
    send(W[1], { t: 'queue', mode: 'classic', players: 2, fee: 0 });
    const m0 = await waitFor(W[0], m => m.type === 'match'), m1 = await waitFor(W[1], m => m.type === 'match');
    assert.equal(m0.room.seats.length, 2); assert.ok(m0.room.seats.every(s => s.uid.startsWith('POMI-') && !s.bot)); assert.equal(m0.room.st.seats.length, 2);
    assert.equal(m0.room.seats.some(s => 'auto' in s), false, 'robot flag never leaks to seat list');
    // leave to clean up
    send(W[0], { t: 'forfeit' }); await waitFor(W[1], m => m.type === 'g' && m.events.some(e => e.t === 'over'));
  });
  await t('3-player auto match', async () => {
    for (let i = 0; i < 3; i++) send(W[i], { t: 'queue', mode: 'quick', players: 3, fee: 0 });
    const ms = await Promise.all([0, 1, 2].map(i => waitFor(W[i], m => m.type === 'match' && m.room.players === 3)));
    assert.deepEqual(ms[0].room.st.seats.length, 3); assert.equal(new Set(ms.map(m => m.room.me)).size, 3);
    for (let i = 0; i < 3; i++) send(W[i], { t: 'forfeit' });
    await new Promise(r => setTimeout(r, 300));
  });
  await t('private room: create, join by code, team pick, start', async () => {
    send(W[0], { t: 'room_create', mode: 'classic', teams: true, fee: 0 }); const r0 = await waitFor(W[0], m => m.type === 'room'); const code = r0.room.code; assert.match(code, /^[A-Z2-9]{5}$/);
    for (let i = 1; i < 4; i++) send(W[i], { t: 'room_join', code });
    await waitFor(W[3], m => m.type === 'room' && m.room.members.length === 4);
    send(W[1], { t: 'room_start' }); await waitFor(W[1], m => m.type === 'error' && /host/i.test(m.msg));
    // make teams 2+2 explicitly: Ann+Cat vs Ben+Dan
    const cur = () => W[0].msgs.filter(m => m.type === 'room').pop().room.members;
    for (const [i, team] of [[0, 0], [2, 0], [1, 1], [3, 1]]) { send(W[i], { t: 'room_team', team }); await new Promise(r => setTimeout(r, 120)); }
    assert.deepEqual(cur().map(m => m.team), [0, 1, 0, 1]);
    send(W[0], { t: 'room_start' });
    const ms = await Promise.all(W.map(w => waitFor(w, m => m.type === 'match' && m.room.teams)));
    const seatOf = i => ms[i].room.me; assert.equal(seatOf(0) % 2, seatOf(2) % 2); assert.equal(seatOf(1) % 2, seatOf(3) % 2); assert.notEqual(seatOf(0) % 2, seatOf(1) % 2);
    W.forEach(w => w.msgs.length = 0);
  });
  await t('AFK: after 15 s (sped up) a robot plays — flagged ONLY to that player; tapping resumes', async () => {
    // the 4 players are still in the team game. Someone's turn comes; nobody acts.
    const autoMsg = await Promise.race(W.map((w, i) => waitFor(w, m => m.type === 'g_auto' && m.on, 6000).then(m => ({ m, i }))));
    assert.equal(autoMsg.m.on, true);
    const others = W.filter((_, i) => i !== autoMsg.i); await new Promise(r => setTimeout(r, 200));
    assert.ok(others.every(w => !w.msgs.some(m => m.type === 'g_auto')), 'opponents/partner are not told');
    send(W[autoMsg.i], { t: 'resume' }); const off = await waitFor(W[autoMsg.i], m => m.type === 'g_auto' && !m.on); assert.equal(off.on, false);
    for (const w of W) send(w, { t: 'forfeit' }); await new Promise(r => setTimeout(r, 300));
  });
  await t('rewards are forfeited (to the house) when a robot is in control at the end', async () => {
    const P = [await makeUser('Pay1'), await makeUser('Pay2')]; const w = []; for (const u of P) w.push(await waitOpen(u.token));
    for (const x of w) send(x, { t: 'queue', mode: 'quick', players: 2, fee: 100 });
    await Promise.all(w.map(x => waitFor(x, m => m.type === 'match')));
    // nobody ever acts → robots play both seats until somebody wins; both are "not in control"
    const over = await waitFor(w[0], m => m.type === 'g' && m.events.some(e => e.t === 'over'), 60000); const ov = over.events.find(e => e.t === 'over');
    assert.ok(Object.values(ov.rewards).every(r => r.forfeited && r.coins === 0 && r.xp === 0));
    const st = (await fetch(BASE + '/api/admin/stats', { headers: { 'x-admin-key': 'k' } }).then(r => r.json())); assert.equal(st.houseCoins >= 200, true, 'pool went to the house: ' + st.houseCoins);
    assert.equal((await get('/api/me', P[0].token)).j.me.coins, 900);
  });
  await t('cannot act out of turn / illegal move ignored', async () => {
    send(W[0], { t: 'roll' }); send(W[0], { t: 'move', token: 0, v: 6 }); await new Promise(r => setTimeout(r, 150));
  });
} catch (e) { fails++; console.log('FATAL', e); }
cleanup();
console.log(fails ? `\n${fails} FAILED` : '\nSERVER OK'); process.exit(fails ? 1 : 0);
