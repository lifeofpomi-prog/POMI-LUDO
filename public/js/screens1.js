import * as E from './engine.js';
import { openFriends, openShop, frameCls, face } from './extras.js';
import { app } from './app.js';
import { net } from './net.js';
import { sound } from './audio.js';
import { fill, h, icon, coin, avatar, fmt, fmtFee, toast, modal, closeAllModals, confirmBox, store, copyText, sleep } from './util.js';
import { ico, artDice, artTeam, artTrophy, artPhone, artCrown, crescent, COLORS } from './art.js';
import { LocalGame, OnlineGame } from './game.js';
import { openEvents, openChat, openSocial, openProfile, openSettings, openLeaderboard, openPlayer } from './screens2.js';
import { openWallet, fmtRs } from './wallet.js';
import { showGameNote } from './noteBoard.js';

const safe = async (fn, btn) => { try { btn && (btn.disabled = true); return await fn(); } catch (e) { sound.error(); toast(e.message || 'Error', 'err'); } finally { btn && (btn.disabled = false); } };
export const logoEl = (small) => h('div', { class: 'logo' + (small ? ' small' : '') }, h('div', { class: 'crescent-w', html: crescent }), h('div', { class: 'logo-t' }, ...'POMI'.split('').map((c, i) => h('span', { class: 'l' + i }, c))), h('div', { class: 'logo-s' }, 'LUDO'));
const gotoAuth = () => app.go.auth();

// ======================= LEVEL 5 BONUS =======================
function bonusLabel(m) {
  if (m.bonus?.claimed) return 'Bonus mil gaya ✓';
  if (m.bonus?.pending) return 'Bonus pending hai';
  if (m.level >= 5) return 'Rs. 100 Bonus claim karo';
  return 'Level 5 par Rs. 100 Bonus';
}
function openBonus() {
  const m = net.me;
  if (m.bonus?.claimed) return toast('Tumhe Level 5 bonus pehle mil chuka hai');
  if (m.bonus?.pending) return toast('Bonus ki request ja chuki hai, admin ke OK ka intezar karo');
  if (m.level < 5) return toast('Bonus Level 5 par milega. Tum abhi Level ' + m.level + ' par ho');
  let shot = '';
  const phone = h('input', { class: 'fld', placeholder: 'Apna Easypaisa / Upaisa number', inputmode: 'tel' });
  const file = h('input', { type: 'file', accept: 'image/*', class: 'fld' });
  const prev = h('img', { style: 'max-width:100%;border-radius:10px;display:none' });
  file.onchange = () => {
    const f = file.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); const s = Math.min(1, 720 / img.width);
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      shot = c.toDataURL('image/jpeg', 0.72); prev.src = shot; prev.style.display = 'block';
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  };
  const btn = h('button', { class: 'btn gold big' }, 'BONUS KI REQUEST BHEJO');
  btn.onclick = () => safe(async () => {
    if (!phone.value.trim()) throw new Error('Apna number likho');
    if (!shot) throw new Error('Apne Level ka screenshot lagao');
    const r = await net.api('/api/bonus/claim', { method: 'POST', body: { phone: phone.value.trim(), shot } });
    if (r.me) net.setMe(r.me);
    closeAllModals(); toast('Bonus ki request chali gayi. Admin OK karega to Rs. 100 mil jayenge');
  }, btn);
  modal(h('div', { class: 'opts' },
    h('div', { class: 'odesc' }, 'Tum Level ' + m.level + ' par ho. Apna number likho aur apne Level ka screenshot lagao. Admin check kar ke Rs. 100 de dega. Ye bonus sirf aik dafa milta hai.'),
    h('div', { class: 'olab' }, 'Apna number'), phone,
    h('div', { class: 'olab' }, 'Level ka screenshot'), file, prev, btn),
    { sheet: true, title: 'Level 5 Bonus Rs. 100' });
}

// ======================= AUTH =======================
// Every way in is protected by a one-time code:
//   sign up  -> details -> code sent to email / mobile -> verify
//   log in   -> email/mobile + password -> code sent -> verify
//   forgot   -> email/mobile -> code -> new password
// Google sign-in (when configured) is verified by Google itself.
/** Returns the Supabase access token if we were just redirected back from Google. */
export function takeOAuthToken() { const m = location.hash.match(/access_token=([^&]+)/); if (!m) return null; history.replaceState(null, '', location.pathname); return decodeURIComponent(m[1]); }
export function authScreen(msg) {
  const card = h('div', { class: 'authcard' }); let timer = 0;
  const done = r => { net.setToken(r.token); net.setMe(r.me); net.connect(); app.go.home(); };
  const field = (ph, type = 'text', ac = '', extra = {}) => h('input', { class: 'fld', placeholder: ph, type, autocomplete: ac, autocapitalize: 'off', spellcheck: 'false', ...extra });
  const pwField = (ph, ac) => { const i = field(ph, 'password', ac); const eye = h('button', { type: 'button', class: 'eye', 'aria-label': 'Show or hide password', onclick: () => { i.type = i.type === 'password' ? 'text' : 'password'; } }, icon('eye')); return { input: i, el: h('div', { class: 'pwrap' }, i, eye) }; };
  const errBox = () => h('div', { class: 'ferr', role: 'alert' });
  const okBox = () => h('div', { class: 'fok' });
  const call = async (btn, err, fn) => { err.textContent = ''; btn.disabled = true; try { return await fn(); } catch (e) { sound.error(); err.textContent = e.message || 'Something went wrong.'; return null; } finally { btn.disabled = false; } };
  const post = (path, body) => net.api(path, { method: 'POST', body });
  const show = (...kids) => { clearInterval(timer); card.replaceChildren(...kids); };
  const link = (t, fn) => h('button', { type: 'button', class: 'linkbtn', onclick: fn }, t);
  const socials = () => { const box = h('div', { class: 'socials' }); const cfg = net.cfg || {}; const sb = cfg.supabase; if (sb) box.append(h('button', { class: 'btn google', onclick: () => { location.href = `${sb.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(location.origin)}`; } }, h('b', {}, 'G'), ' Continue with Google'), h('button', { class: 'btn green', onclick: () => viewEmailCode() }, 'Sign in with an email code')); if (cfg.google) loadGoogle(cfg.google, box, done); if (cfg.facebook) box.append(h('button', { class: 'btn fb', onclick: e => loginFacebook(cfg.facebook, done, e.currentTarget) }, h('b', {}, 'f'), ' Continue with Facebook')); return (sb || cfg.google || cfg.facebook) ? [h('div', { class: 'or' }, h('span', {}, 'or')), box] : []; };
  const tabs = cur => h('div', { class: 'tabs' }, h('button', { class: 'tab' + (cur === 'login' ? ' on' : ''), onclick: viewLogin }, 'Log in'), h('button', { class: 'tab' + (cur === 'signup' ? ' on' : ''), onclick: () => viewSignup() }, 'Sign up'));

  // ---- one-time-code step (shared by sign-up and log-in) ----
  function viewOtp(ch, purpose, back, extraBody) {
    const err = errBox(), ok = okBox(); let left = ch.resendIn || 30, expires = Date.now() + (ch.expiresIn || 300) * 1000;
    const code = field('••••••', 'text', 'one-time-code', { inputmode: 'numeric', maxlength: 6, pattern: '[0-9]*', class: 'fld code' });
    const resend = h('button', { type: 'button', class: 'linkbtn', disabled: true }, ''), verify = h('button', { class: 'btn gold big' }, extraBody ? 'RESET PASSWORD' : 'VERIFY & CONTINUE');
    const tick = () => { resend.disabled = left > 0; resend.textContent = left > 0 ? `Resend code in ${left}s` : 'Resend code'; if (left > 0) left--; };
    const submit = () => call(verify, err, async () => {
      if (!/^\d{6}$/.test(code.value.trim())) throw new Error('Enter the 6-digit code.');
      if (Date.now() > expires + 2000) throw new Error('This code has expired. Please request a new one.');
      return extraBody ? await extraBody.send(code.value.trim()) : done(await post('/api/auth/verify', { challenge: ch.challenge, code: code.value.trim() }));
    }).then(r => { if (r && extraBody) extraBody.after(r); });
    const fail = e => { if (e?.fatal) back(); };
    verify.onclick = () => submit().catch(fail);
    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 6); if (code.value.length === 6 && !extraBody) verify.click(); });
    resend.onclick = () => call(resend, err, async () => { const r = await post('/api/auth/resend', { challenge: ch.challenge }); left = r.resendIn || 30; expires = Date.now() + (r.expiresIn || 300) * 1000; ok.textContent = 'A new code has been sent. Previous codes no longer work.'; code.value = ''; code.focus(); });
    show(h('h2', {}, purpose === 'reset' ? 'Reset password' : 'Verify it\'s you'), h('p', { class: 'sub' }, `We sent a 6-digit code to `, h('b', {}, ch.to), `. It expires in ${Math.round((ch.expiresIn || 300) / 60)} minutes.`),
      ch.test && h('div', { class: 'testnote' }, 'Test mode: no email/SMS provider is configured, so the code was printed in the server console.'),
      code, ...(extraBody ? extraBody.fields : []), err, ok, verify, h('div', { class: 'row-between' }, resend, link('← Back', back)));
    tick(); timer = setInterval(tick, 1000); setTimeout(() => code.focus(), 100);
  }

  // ---- passwordless email code via Supabase (no password needed) ----
  function viewEmailCode() {
    const sb = net.cfg.supabase, err = errBox(), ok = okBox(); let email = '';
    const sbPost = (path, body) => fetch(sb.url + path, { method: 'POST', headers: { apikey: sb.anon, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.msg || j.error_description || j.message || 'Request failed'); return j; });
    const id = field('Email address', 'email', 'email', { inputmode: 'email' }), btn = h('button', { class: 'btn gold big' }, 'SEND CODE');
    const code = field('Code from your email', 'text', 'one-time-code', { inputmode: 'numeric', maxlength: 10, class: 'fld code hide' });
    btn.onclick = () => call(btn, err, async () => {
      if (code.classList.contains('hide')) { email = id.value.trim().toLowerCase(); await sbPost('/auth/v1/otp', { email, create_user: true }); code.classList.remove('hide'); id.disabled = true; btn.textContent = 'VERIFY & CONTINUE'; ok.textContent = 'We emailed you a code. It expires soon and works once.'; code.focus(); return; }
      const t = await sbPost('/auth/v1/verify', { type: 'email', email, token: code.value.trim() });
      done(await post('/api/auth/supabase', { accessToken: t.access_token }));
    });
    show(h('h2', {}, 'Sign in with email'), h('p', { class: 'sub' }, 'No password needed — we send a one-time code to your email.'), id, code, err, ok, btn, link('← Back', () => viewLogin()));
  }

  // ---- log in ----
  function viewLogin(prefillMsg) {
    const err = errBox(), ok = okBox(); if (typeof prefillMsg === 'string') ok.textContent = prefillMsg; else if (msg) err.textContent = msg;
    const id = field('Email or mobile number', 'text', 'username', { inputmode: 'email' }), pw = pwField('Password', 'current-password'), btn = h('button', { class: 'btn gold big' }, 'CONTINUE');
    const go = () => call(btn, err, async () => { const ch = await post('/api/auth/login', { id: id.value, password: pw.input.value }); viewOtp(ch, 'login', () => viewLogin()); });
    btn.onclick = go; pw.input.addEventListener('keydown', e => e.key === 'Enter' && go());
    show(tabs('login'), h('div', { class: 'fbox' }, id, pw.el, h('div', { class: 'row-end' }, link('Forgot password?', viewForgot)), err, ok, btn), ...socials(),
      h('div', { class: 'hint c' }, 'For your security, we send a one-time code every time you log in.'));
  }
  // ---- sign up ----
  function viewSignup(kind = 'email') {
    const err = errBox(); const name = field('Display name (3–16 characters)', 'text', 'nickname', { maxlength: 16 });
    const id = kind === 'email' ? field('Email address', 'email', 'email', { inputmode: 'email' }) : field('Mobile number, e.g. +923001234567', 'tel', 'tel');
    const pw = pwField('Password (8+ characters, letters & numbers)', 'new-password'), pw2 = pwField('Confirm password', 'new-password'), btn = h('button', { class: 'btn gold big' }, 'CREATE ACCOUNT');
    const k = (key, label) => h('button', { type: 'button', class: 'chip' + (kind === key ? ' on' : ''), onclick: () => viewSignup(key) }, label);
    btn.onclick = () => call(btn, err, async () => {
      if (pw.input.value !== pw2.input.value) throw new Error('Passwords do not match.');
      const ch = await post('/api/auth/signup', { name: name.value, id: id.value, password: pw.input.value }); viewOtp(ch, 'signup', () => viewSignup(kind));
    });
    const smsOk = net.cfg?.otp?.sms || net.cfg?.otp?.test !== false;
    show(tabs('signup'), h('div', { class: 'fbox' }, name, h('div', { class: 'seg3' }, k('email', 'Use email'), k('phone', 'Use mobile')), id, pw.el, pw2.el, err, btn),
      ...socials(), h('div', { class: 'hint c' }, 'We will send a one-time code to verify your ' + (kind === 'email' ? 'email address.' : 'mobile number.') + ' You get a unique Player ID like POMI-1234 to add friends.'));
  }
  // ---- forgot password ----
  function viewForgot() {
    const err = errBox(); const id = field('Registered email or mobile number', 'text', 'username'), btn = h('button', { class: 'btn gold big' }, 'SEND CODE');
    btn.onclick = () => call(btn, err, async () => {
      const ch = await post('/api/auth/forgot', { id: id.value }); const pw = pwField('New password (8+ characters)', 'new-password'), pw2 = pwField('Confirm new password', 'new-password'), e2 = errBox();
      viewOtp(ch, 'reset', viewForgot, { fields: [pw.el, pw2.el, e2],
        send: async code => { if (pw.input.value !== pw2.input.value) throw new Error('Passwords do not match.'); return await post('/api/auth/reset', { challenge: ch.challenge, code, password: pw.input.value }); },
        after: r => viewLogin(r.message || 'Password changed. Please log in.') });
    });
    id.addEventListener('keydown', e => e.key === 'Enter' && btn.click());
    show(h('h2', {}, 'Forgot password?'), h('p', { class: 'sub' }, 'Enter the email or mobile number of your account. We will send you a one-time code to set a new password.'), id, err, btn, link('← Back to log in', () => viewLogin()));
  }

  const el = h('div', { class: 'screen auth' }, logoEl(), card);
  app.set(el, 'auth', [() => clearInterval(timer)], 'menu'); viewLogin();
}
function loadScript(src) { return new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = h('script', { src, async: true }); s.onload = ok; s.onerror = no; document.head.append(s); }); }
async function loadGoogle(id, box, done) {
  try { await loadScript('https://accounts.google.com/gsi/client'); } catch { return; }
  if (!window.google?.accounts?.id) return;
  const slot = h('div', { class: 'gslot' }); box.append(slot);
  window.google.accounts.id.initialize({ client_id: id, callback: r => safe(async () => done(await net.api('/api/auth/google', { method: 'POST', body: { credential: r.credential } }))) });
  window.google.accounts.id.renderButton(slot, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(300, box.clientWidth || 300) });
}
async function loginFacebook(appId, done, btn) {
  await safe(async () => {
    await loadScript('https://connect.facebook.net/en_US/sdk.js'); window.FB.init({ appId, version: 'v19.0', cookie: false, xfbml: false });
    const r = await new Promise(res => window.FB.login(res, { scope: 'public_profile,email' }));
    if (!r.authResponse) throw new Error('Facebook sign-in was cancelled.'); done(await net.api('/api/auth/facebook', { method: 'POST', body: { accessToken: r.authResponse.accessToken } }));
  }, btn);
}

// ======================= HOME =======================
let lastOpts = store.get('pomi_last', { mode: 'quick', players: 4, fee: 0, teams: false });
export function homeScreen() {
  showGameNote();
  const me = () => net.me; let mode = store.get('pomi_mode', 'quick');
  const coinsT = h('span', {}), lvT = h('span', {}), xpT = h('small', { class: 'xpt' }), rankT = h('span', {}, '—'), onlineT = h('span', {}, '…');
  const xpbar = h('i'), avWrap = h('button', { class: 'meav', onclick: () => openProfile() }), dotG = h('i', { class: 'dot' }), dotC = h('i', { class: 'dot' }), dotS = h('i', { class: 'dot' });
  const tile = (cls, art, label, fn) => h('button', { class: 'tile ' + cls, onclick: () => { sound.click(); fn(); } }, h('div', { class: 'tart', html: art }), h('div', { class: 'tlab' }, label));
  const pills = ['quick', 'classic', 'master'].map(m => h('button', { class: 'mpill' + (m === mode ? ' on' : ''), onclick: () => { mode = m; store.set('pomi_mode', m); pills.forEach((p, i) => p.classList.toggle('on', ['quick', 'classic', 'master'][i] === m)); desc.textContent = E.MODES[m].desc; sound.click(); } }, h('b', {}, E.MODES[m].name[0]), E.MODES[m].name));
  const desc = h('div', { class: 'mdesc' }, E.MODES[mode].desc);
  const bonusBtn = h('button', { class: 'xbtn ad', onclick: () => { sound.click(); openBonus(); } }, h('span', {}, '🎁'), h('span', { class: 'adl' }));
  const nav = (ic, label, fn, dot) => h('button', { class: 'nav', onclick: () => { sound.click(); fn(); } }, h('span', { class: 'nic' }, icon(ic), dot), h('span', {}, label));
  const play = (o = {}) => playSheet({ mode, ...o });
  const el = h('div', { class: 'screen home' },
    h('div', { class: 'topbar' }, avWrap,
      h('div', { class: 'cpill', onclick: () => openWallet() }, h('b', {}, 'Rs. '), coinsT, h('span', { class: 'plus', html: ico('plus') })),
      h('div', { class: 'onl' }, h('i'), onlineT), h('div', { class: 'tsp' }), h('button', { class: 'rbtn', onclick: () => openSettings() }, icon('gear'))),
    h('div', { class: 'strip' }, h('button', { class: 'scard', onclick: () => openProfile() }, h('div', { class: 'sic gold' }, icon('star')), h('div', { class: 'stx' }, h('small', {}, 'Level'), lvT, h('div', { class: 'xpb' }, xpbar), xpT)), h('button', { class: 'scard', onclick: () => openLeaderboard() }, h('div', { class: 'sic' }, icon('trophy')), h('div', { class: 'stx' }, h('small', {}, 'Weekly Rank'), rankT))),
    logoEl(), h('div', { class: 'tiles' },
      h('div', { class: 'trow' }, tile('t-yellow wide', artDice(), 'Play Online', () => play()), tile('t-green', artTeam(), 'Team 2v2', () => play({ teams: true }))),
      h('div', { class: 'trow3' }, tile('t-blue', artPhone(), 'Private Room', () => privateSheet(mode)), tile('t-purple', artTrophy(), 'vs Computer', () => localSheet(mode)), tile('t-red', artCrown(), 'VIP Room', () => vipSheet(mode)))),
    h('div', { class: 'xrow' }, h('button', { class: 'xbtn', onclick: () => { sound.click(); openFriends(); } }, icon('people'), h('span', {}, 'Friends')), h('button', { class: 'xbtn', onclick: () => { sound.click(); openShop('skins'); } }, icon('gift'), h('span', {}, 'Shop')), bonusBtn),
    h('div', { class: 'bnav' }, nav('gift', 'Events', () => openEvents(), dotG.cloneNode()), h('button', { class: 'nav', onclick: () => { sound.click(); openWallet(); } }, h('span', { class: 'nic' }, '👛'), h('span', {}, 'Wallet')), nav('chat', 'Chat', () => openChat(), dotC), nav('people', 'Social', () => openSocial(), dotS)));
  const upd = () => {
    const m = me(); if (!m) return; coinsT.textContent = fmtRs(m.balance || 0); lvT.textContent = m.level; xpbar.style.width = Math.min(100, ((m.xp - m.xpBase) / (m.xpNext - m.xpBase)) * 100) + '%';
    avWrap.replaceChildren(face({ ...m, frame: m.skins?.frame }, 46), h('span', { class: 'lvb' }, m.level)); xpT.textContent = m.level >= 100 ? 'MAX' : `${fmt(m.xp - m.xpBase)} / ${fmt(m.xpNext - m.xpBase)} XP`;
    bonusBtn.querySelector('.adl').textContent = bonusLabel(m); bonusBtn.disabled = !!m.bonus?.claimed;
    const canDaily = m.missions?.some(x => x.have >= x.need && !x.claimed); el.querySelectorAll('.dot').forEach((d, i) => { });
    el.querySelectorAll('.topbar .dot, .chest .dot, .bnav .nav:first-child .dot').forEach(d => d.style.display = canDaily ? 'block' : 'none');
    el.querySelectorAll('.bnav .nav:nth-child(3) .dot').forEach(d => d.style.display = 'none'); el.querySelectorAll('.bnav .nav:nth-child(4) .dot').forEach(d => d.style.display = m.reqIn || m.unread ? 'block' : 'none');
    onlineT.textContent = `${net.online || '—'}/${net.cfg.max}`;
  };
  upd(); net.api('/api/leaderboard?type=week').then(r => (rankT.textContent = r.mine.rank ? 'No.' + r.mine.rank : 'No.—')).catch(() => {});
  app.set(el, 'home', [net.on('me', upd), net.on('online', upd)], 'menu');
  if (!store.get('pomi_hello')) { store.set('pomi_hello', 1); }
}

// ======================= PLAY SHEETS =======================
const FORMATS = [['p2', '2 Players'], ['p3', '3 Players'], ['p4', '4 Players'], ['team', 'Team 2v2']];
const fmtKey = o => (o.teams ? 'team' : 'p' + (o.players || 4));
const fromKey = k => (k === 'team' ? { teams: true, players: 4 } : { teams: false, players: +k.slice(1) });
function optionsSheet({ title, fees, defaults, cta, free = false, onGo, note, formats = FORMATS, code = false }) {
  const st = { mode: defaults.mode || 'quick', fmt: formats.some(f => f[0] === fmtKey(defaults)) ? fmtKey(defaults) : formats[formats.length - 2][0], fee: fees.includes(defaults.fee) ? defaults.fee : fees[0] };
  const body = h('div', { class: 'opts' }); let m;
  const render = () => {
    const me = net.me, f = fromKey(st.fmt), prize = Math.floor(st.fee * f.players * 0.9);
    body.replaceChildren(...[
      h('div', { class: 'olab' }, 'Game mode'), h('div', { class: 'seg3' }, ['quick', 'classic', 'master'].map(k => h('button', { class: 'chip' + (st.mode === k ? ' on' : ''), onclick: () => { st.mode = k; sound.click(); render(); } }, E.MODES[k].name))), h('div', { class: 'odesc' }, E.MODES[st.mode].desc),
      h('div', {}, h('div', { class: 'olab' }, 'Format'), h('div', { class: 'seg2' }, formats.map(([k, l]) => h('button', { class: 'chip' + (st.fmt === k ? ' on' : ''), onclick: () => { st.fmt = k; sound.click(); render(); } }, l)))),
      f.teams && h('div', { class: 'odesc' }, 'Two teams of two. Partners sit opposite each other and win together when all 4 of their tokens are home.'),
      !free && h('div', {}, h('div', { class: 'olab' }, 'Entry fee'), h('div', { class: 'feegrid' }, fees.map(x => h('button', { class: 'fee' + (st.fee === x ? ' on' : '') + ((me.balance || 0) < x ? ' low' : ''), onclick: () => { if ((me.balance || 0) < x) { toast('Not enough balance for this table', 'err'); sound.error(); return; } st.fee = x; sound.click(); render(); } }, x ? coin() : null, h('b', {}, fmtFee(x)))))),
      !free && st.fee > 0 && h('div', { class: 'prize' }, f.teams ? 'Winning team: ' : 'Winner gets ', coin(), h('b', {}, fmt(prize)), f.teams ? ' (' + fmt(Math.floor(prize / 2)) + ' each)' : ''),
      note && h('div', { class: 'odesc' }, note),
      code && h('div', { class: 'row2' }, h('button', { class: 'btn blue', onclick: () => { sound.click(); m.close(true); net.send({ t: 'room_create', mode: st.mode, fee: st.fee, ...f }); } }, 'Create Code'), h('button', { class: 'btn blue', onclick: () => { sound.click(); m.close(true); joinSheet(); } }, 'Join Code')),
      h('button', { class: 'btn gold big', onclick: () => { sound.click(); m.close(true); onGo({ mode: st.mode, fee: st.fee, ...f }); } }, cta)].filter(Boolean));
  };
  m = modal(body, { sheet: true, title }); render(); return m;
}
const CFG_FEES = () => net.cfg.fees || [0, 100, 200, 300, 500, 1000, 5000, 20000]
function playSheet({ mode, teams = false }) {
  optionsSheet({ title: teams ? 'Team Match (2 vs 2)' : 'Play Online', fees: CFG_FEES(), defaults: { ...lastOpts, mode, teams: teams || lastOpts.teams }, cta: 'FIND PLAYERS', code: true, note: 'You are matched with real players only.', onGo: o => startQueue(o) });
}
function vipSheet(mode) {
  const lv = net.me.level;
  if (lv < 5) return modal(h('div', { class: 'vipgate' }, h('div', { class: 'tart', html: artCrown() }), h('h3', {}, 'VIP Room'), h('p', {}, `VIP rooms unlock at Level 5. You are Level ${lv} — play more games to earn XP!`), h('button', { class: 'btn gold', onclick: () => closeAllModals() }, 'OK')), { title: 'VIP Room', cls: 'small' });
  optionsSheet({ title: 'VIP Room', fees: net.cfg.vipFees || [20000, 50000, 100000], defaults: { mode, players: 4, fee: 20000 }, cta: 'ENTER VIP TABLE', onGo: o => startQueue(o) });
}
function privateSheet(mode) {
  const b = (cls, t, s, fn) => h('button', { class: 'bigopt ' + cls, onclick: fn }, h('b', {}, t), h('small', {}, s));
  const m = modal(h('div', { class: 'bigopts' },
    b('o1', 'Create Room', 'Get a code and play with friends — 2, 3, 4 players or teams', () => { m.close(true); optionsSheet({ title: 'Create Room', fees: [0, 100, 200, 300, 500, 1000, 5000], defaults: { mode, players: 4, fee: 0 }, cta: 'CREATE ROOM', note: 'Friends join with your room code. Entry Rs. is optional.', onGo: o => { if (!net.send({ t: 'room_create', ...o })) toast('No connection to the server', 'err'); } }); }),
    b('o2', 'Join with Code', 'Enter the room code your friend shared', () => { m.close(true); joinSheet(); })), { sheet: true, title: 'Private Room' });
}
function joinSheet() {
  const inp = h('input', { class: 'fld code', maxlength: 5, placeholder: 'ABCDE', autocapitalize: 'characters' });
  const go = () => { const c = inp.value.trim().toUpperCase(); if (c.length < 5) return toast('Enter the 5-character room code', 'err'); net.send({ t: 'room_join', code: c }); m.close(true); };
  inp.addEventListener('keydown', e => e.key === 'Enter' && go());
  const m = modal(h('div', { class: 'opts' }, h('div', { class: 'olab' }, 'Room code'), inp, h('button', { class: 'btn gold big', onclick: go }, 'JOIN ROOM')), { sheet: true, title: 'Join Room' }); setTimeout(() => inp.focus(), 250);
}
/** Seats the human players take in an offline game; every other seat is played by the computer. */
export function humanSeats(players, humans, teams) {
  if (teams) return [[0], [0, 2], [0, 2, 1], [0, 1, 2, 3]][humans - 1];
  if (players === 2) return [0, 2].slice(0, humans);
  return E.seatsFor(players).slice(0, humans);
}
function localSheet(mode) {
  const st = { mode, players: 2, teams: false, humans: 1, ...store.get('pomi_local', {}) }; const body = h('div', { class: 'opts' }); let m;
  const render = () => {
    if (st.players !== 4) st.teams = false; st.humans = Math.max(1, Math.min(st.players, st.humans));
    const cpu = st.players - st.humans; store.set('pomi_local', st);
    const stepBtn = (t, d) => h('button', { class: 'stepb', disabled: (d < 0 && st.humans <= 1) || (d > 0 && st.humans >= st.players), onclick: () => { st.humans += d; sound.click(); render(); } }, t);
    body.replaceChildren(
      h('div', { class: 'olab' }, 'Game mode'), h('div', { class: 'seg3' }, ['quick', 'classic', 'master'].map(k => h('button', { class: 'chip' + (st.mode === k ? ' on' : ''), onclick: () => { st.mode = k; sound.click(); render(); } }, E.MODES[k].name))), h('div', { class: 'odesc' }, E.MODES[st.mode].desc),
      h('div', { class: 'olab' }, 'Total players'), h('div', { class: 'seg3' }, [2, 3, 4].map(n => h('button', { class: 'chip' + (st.players === n ? ' on' : ''), onclick: () => { st.players = n; sound.click(); render(); } }, n + ' Players'))),
      st.players === 4 && h('div', {}, h('div', { class: 'olab' }, 'Teams'), h('div', { class: 'seg2' }, [[false, 'Everyone for themselves'], [true, 'Team 2v2']].map(([v, l]) => h('button', { class: 'chip' + (st.teams === v ? ' on' : ''), onclick: () => { st.teams = v; sound.click(); render(); } }, l)))),
      h('div', { class: 'olab' }, 'Who is playing?'),
      h('div', { class: 'stepper' }, h('div', { class: 'sp' }, h('small', {}, 'Human players'), h('div', { class: 'sv' }, stepBtn('−', -1), h('b', {}, st.humans), stepBtn('+', 1))), h('div', { class: 'sp' }, h('small', {}, 'Computer players'), h('div', { class: 'sv' }, h('b', {}, cpu)))),
      h('div', { class: 'odesc' }, st.humans > 1 ? `${st.humans} people share this device and take turns.` : 'You play against the computer.'),
      h('button', { class: 'btn gold big', onclick: () => { sound.click(); m.close(true); startLocal({ mode: st.mode, players: st.players, teams: st.teams, humans: humanSeats(st.players, st.humans, st.teams) }); } }, 'START GAME'));
  };
  m = modal(body, { sheet: true, title: 'Offline Game' }); render();
}

// ======================= MATCHMAKING / ROOMS =======================
let qModal = null;
export function startQueue(o) {
  if (!net.ready) return toast('Not connected to the server. Please try again in a moment.', 'err');
  const teams = !!o.teams, n = teams ? 4 : o.players;
  lastOpts = { mode: o.mode, players: n, fee: o.fee, teams }; store.set('pomi_last', lastOpts); sound.play('menu');
  const slots = Array.from({ length: n }, (_, i) => h('div', { class: 'qslot' + (i === 0 ? ' on' : '') }, i === 0 ? avatar(net.me.avatar, 54) : h('span', {}, '?')));
  const txt = h('div', { class: 'qtxt' }, `Finding players… 1/${n}`), clock = h('div', { class: 'qinfo' }, '0:00'); const t0 = Date.now();
  const iv = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); clock.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  qModal?.close(true);
  qModal = modal(h('div', { class: 'qbox' }, h('div', { class: 'qring' }, h('div', { class: 'spin' }), h('div', { class: 'qdice', html: ico('dice') })), txt, h('div', { class: 'qslots' }, slots), h('div', { class: 'qinfo' }, (teams ? 'Team 2v2 · ' : '') + E.MODES[o.mode].name + ' · ' + n + ' players · ' + (o.fee ? 'Entry ' + fmt(o.fee) : 'Free')), clock, h('div', { class: 'hint c' }, 'Matching you with real players. This can take a moment.'), h('button', { class: 'btn ghost', onclick: () => { net.send({ t: 'queue_cancel' }); } }, 'Cancel')), { closable: false, cls: 'small', onClose: () => clearInterval(iv) });
  qModal.slots = slots; qModal.txt = txt; qModal.iv = iv; net.send({ t: 'queue', mode: o.mode, players: o.players, teams, fee: o.fee });
}
export function queueUpdate(m) { if (!qModal) return; qModal.slots.forEach((s, i) => { const on = i < m.found; s.classList.toggle('on', on); if (on && i > 0 && !s.querySelector('.av,.pl')) s.replaceChildren(h('span', { class: 'pl' }, '👤')); }); qModal.txt.textContent = m.found >= m.need ? 'Starting…' : `Finding players… ${m.found}/${m.need}`; sound.pop(); }
export function queueEnd() { if (qModal) { clearInterval(qModal.iv); qModal.close(true); } qModal = null; }

let roomModal = null;
export function roomUpdate(r) {
  const mine = r.host === net.me.uid, meM = r.members.find(x => x.uid === net.me.uid);
  const memberEl = mb => h('div', { class: 'rm' }, avatar(mb.avatar, 46), h('b', {}, mb.uid === net.me.uid ? 'You' : mb.name), mb.uid === r.host && h('small', {}, 'Host'));
  const emptyEl = () => h('div', { class: 'rm empty' }, h('div', { class: 'ph' }, '+'), h('small', {}, 'Waiting…'));
  let roster;
  if (r.teams) {
    const col = t => { const ms = r.members.filter(x => x.team === t); return h('div', { class: 'tcol' }, h('div', { class: 'tname' }, 'Team ' + (t ? 'B' : 'A')), h('div', { class: 'rms' }, [0, 1].map(i => ms[i] ? memberEl(ms[i]) : emptyEl())), meM && meM.team !== t && ms.length < 2 && h('button', { class: 'btn blue sm', onclick: () => net.send({ t: 'room_team', team: t }) }, 'Join this team')); };
    roster = h('div', { class: 'tcols' }, col(0), h('div', { class: 'vs' }, 'VS'), col(1));
  } else roster = h('div', { class: 'rms' }, Array.from({ length: r.players }, (_, i) => r.members[i] ? memberEl(r.members[i]) : emptyEl()));
  const full = r.members.length >= r.players, balanced = !r.teams || (r.members.filter(x => x.team === 0).length === 2 && r.members.filter(x => x.team === 1).length === 2);
  const body = h('div', { class: 'roombox' }, h('div', { class: 'olab' }, 'Room code'), h('div', { class: 'rcode', onclick: () => { copyText(r.code); toast('Code copied'); } }, r.code.split('').map(c => h('span', {}, c))),
    h('div', { class: 'row2' }, h('button', { class: 'btn blue sm', onclick: () => { copyText(r.code); toast('Code copied'); } }, icon('copy'), ' Copy'), h('button', { class: 'btn blue sm', onclick: () => { const t = `Join me on Pomi Ludo! Room code: ${r.code}  ${location.origin}`; if (navigator.share) navigator.share({ text: t }).catch(() => {}); else { copyText(t); toast('Invite message copied'); } } }, icon('send'), ' Share'), h('button', { class: 'btn blue sm', onclick: () => inviteFriends() }, icon('people'), ' Invite')),
    h('div', { class: 'qinfo' }, (r.teams ? 'Team 2v2 · ' : '') + E.MODES[r.mode].name + ' · ' + r.players + ' players · ' + (r.fee ? 'Entry ' + fmt(r.fee) : 'Free')), roster,
    mine ? h('button', { class: 'btn gold big', disabled: !(full && balanced), onclick: () => net.send({ t: 'room_start' }) }, full ? (balanced ? 'START GAME' : 'Teams must be 2 + 2') : `Waiting for players ${r.members.length}/${r.players}`) : h('div', { class: 'hint c' }, full ? 'Waiting for the host to start…' : `Waiting for players ${r.members.length}/${r.players}…`),
    h('button', { class: 'btn ghost', onclick: () => net.send({ t: 'room_leave' }) }, 'Leave room'));
  if (roomModal) { roomModal.body.replaceChildren(body); } else roomModal = modal(body, { title: 'Private Room', closable: false });
}
export function roomEnd() { roomModal?.close(true); roomModal = null; }
async function inviteFriends() {
  const r = await net.api('/api/friends'); const online = r.friends.filter(f => f.online);
  modal(online.length ? h('div', { class: 'flist' }, online.map(f => h('div', { class: 'frow' }, avatar(f.avatar, 40), h('div', { class: 'fn' }, h('b', {}, f.name), h('small', {}, f.inGame ? 'In a game' : 'Online')), h('button', { class: 'btn gold sm', onclick: e => { net.send({ t: 'invite', uid: f.uid }); e.currentTarget.textContent = 'Sent ✓'; e.currentTarget.disabled = true; } }, 'Invite')))) : h('div', { class: 'empty' }, 'None of your friends are online right now.'), { sheet: true, title: 'Invite friends' });
}

// ======================= GAME LAUNCH =======================
let current = null;
export function startOnline(room) {
  queueEnd(); roomEnd(); closeAllModals(); current?.destroy?.();
  const wrap = h('div', { class: 'screen gamescreen' });
  app.set(wrap, 'game', [() => { current?.destroy?.(); current = null; }], 'game');
  current = new OnlineGame(room, wrap, (kind, r) => {
    current = null; if (kind === 'again') { app.go.home(); startQueue({ mode: r.mode, players: r.players, fee: r.fee, teams: r.teams }); } else app.go.home();
  });
}
export function startLocal(o) {
  closeAllModals(); const wrap = h('div', { class: 'screen gamescreen' });
  app.set(wrap, 'game', [() => { current?.destroy?.(); current = null; }], 'game');
  current = new LocalGame({ ...o, parent: wrap, onExit: (k, cfg) => { current = null; if (k === 'again') startLocal(cfg); else app.go.home(); } });
}
export const inGameScreen = () => app.name === 'game';