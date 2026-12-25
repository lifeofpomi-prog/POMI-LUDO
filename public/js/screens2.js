import { app } from './app.js';
import { net } from './net.js';
import { sound } from './audio.js';
import { fill, h, icon, coin, avatar, fmt, toast, modal, confirmBox, copyText, timeAgo } from './util.js';
import { AV, ico } from './art.js';

const safe = async (fn, btn) => { try { btn && (btn.disabled = true); return await fn(); } catch (e) { sound.error(); toast(e.message || 'Error', 'err'); } finally { btn && (btn.disabled = false); } };
const tabs = (items, cur, on) => h('div', { class: 'tabs' }, items.map(([k, l, badge]) => h('button', { class: 'tab' + (k === cur ? ' on' : ''), onclick: () => { sound.click(); on(k); } }, l, badge ? h('em', {}, badge) : null)));
const meRefresh = async () => { const r = await net.api('/api/me'); net.setMe(r.me); return r.me; };

// ---------------- free coins - KHATAM, AB WALLET KHULEGA ----------------
export function openFreeCoins() {
  import('./wallet.js').then(m => m.openWallet());
}

// ---------------- events ----------------
export function openEvents() {
  const body = h('div', { class: 'events' }); const mod = modal(body, { title: 'Events', cls: 'full' });
  const render = () => {
    const m = net.me, d = m.daily, b = m.bonus || {};
    fill(body, h('div', { class: 'sec' }, 'Wallet'),
    h('button', { class: 'btn gold big', onclick: () => { mod.close(true); import('./wallet.js').then(m => m.openWallet()); } }, 'Open Wallet - Deposit / Withdraw'),
    h('div', { class: 'hint c' }, 'Free Coins are disabled. Balance only comes from Wallet.'),
      !b.claimed && h('div', { class: 'card c', style: 'margin:10px 0; border:2px solid #f5b301;' },
        h('b', { style: 'font-size:17px;' }, b.pending ? '🎁 Level 5 Bonus ki request chali gayi hai ⏳' : m.level >= 5 ? '🎉 Level 5 ho gaya! 100 rupay Bonus lo' : '🎁 Level 5 karo, 100 rupay Bonus pao!'),
        h('p', { style: 'font-size:13px; opacity:0.85; margin:6px 0;' }, 'Paisay wali game jeetne se XP barhti hai. Level 5 hote hi Wallet se 100 rupay bonus maang sakte ho.'),
        h('button', { class: 'btn gold', onclick: () => { mod.close(true); import('./wallet.js').then(m => m.openWallet()); } }, 'Wallet Kholo')),
      h('div', { class: 'sec' }, 'Daily Missions'), m.missions.map(x => h('div', { class: 'mis' }, h('div', { class: 'mi-t' }, h('b', {}, x.label), h('div', { class: 'xpb' }, h('i', { style: `width:${(x.have / x.need) * 100}%` })), h('small', {}, `${x.have}/${x.need}`)),
        h('button', { class: 'btn ghost sm', disabled: true }, x.have >= x.need ? 'Done ✓' : 'Chal raha hai'))),
        h('div', { class: 'hint c' }, 'Missions se XP nahi milti. XP sirf paisay wali game jeetne par milti hai.'));
  }; render(); const off = net.on('me', () => { if (document.body.contains(body)) render(); else off(); });
}

// ---------------- leaderboard ----------------
export function openLeaderboard() {
  const body = h('div', { class: 'lb' }); let cur = 'week'; const mod = modal(body, { title: 'Tournament · Leaderboard', cls: 'full' });
  const load = async () => {
    fill(body, tabs([['week', 'This week'], ['all', 'All-time wins'], ['level', 'Level']], cur, k => { cur = k; load(); }), h('div', { class: 'empty' }, 'Loading…'));
    const r = await safe(() => net.api('/api/leaderboard?type=' + cur)); if (!r) return;
    const medal = i => ['🥇', '🥈', '🥉'][i] || i + 1;
    fill(body, tabs([['week', 'This week'], ['all', 'All-time wins'], ['level', 'Level']], cur, k => { cur = k; load(); }),
      h('div', { class: 'mine' }, 'Your rank: ', h('b', {}, r.mine.rank ? '#' + r.mine.rank : '—'), ' · ', cur === 'level' ? 'Level ' : 'Wins ', h('b', {}, r.mine.value)),
      r.rows.length ? h('div', { class: 'lrows' }, r.rows.map((u, i) => h('div', { class: 'lrow' + (u.uid === net.me.uid ? ' me' : ''), onclick: () => openPlayer(u.uid) }, h('div', { class: 'rk' }, medal(i)), avatar(u.avatar, 38), h('div', { class: 'ln' }, h('b', {}, u.name), h('small', {}, 'Level ' + u.level)), h('div', { class: 'lv' }, u.value)))) : h('div', { class: 'empty' }, 'No players on the board yet — win a game to take the top spot! 🏆'));
  }; load();
}

// ---------------- profile / settings ----------------
export function openProfile() {
  const body = h('div', { class: 'prof' }); const mod = modal(body, { title: 'Profile', cls: 'full' });
  let av = net.me.avatar; const name = h('input', { class: 'fld', value: net.me.name, maxlength: 16 });
  const render = () => {
    const m = net.me, s = m.stats, rate = s.games ? Math.round((s.wins / s.games) * 100) : 0;
    const grid = h('div', { class: 'avgrid' }, AV.map((_, i) => h('button', { class: 'avb' + (i === av ? ' on' : ''), onclick: () => { av = i; sound.click(); grid.querySelectorAll('.avb').forEach((b, j) => b.classList.toggle('on', j === i)); big.replaceChildren(avatar(av, 84)); } }, avatar(i, 46))));
    const big = h('div', { class: 'bigav' }, avatar(av, 84));
    fill(body, big, h('div', { class: 'pid', onclick: () => { copyText(m.uid); toast('ID copied'); } }, 'ID: ', h('b', {}, m.uid), ' ', icon('copy')), grid, h('div', { class: 'olab' }, 'Name'), name,
      h('button', { class: 'btn gold', onclick: e => safe(async () => { const r = await net.api('/api/profile', { method: 'PATCH', body: { name: name.value, avatar: av } }); net.setMe(r.me); toast('Profile saved', 'ok'); }, e.currentTarget) }, 'Save'),
      h('div', { class: 'lvcard' }, h('b', {}, 'Level ' + m.level), h('div', { class: 'xpb' }, h('i', { style: `width:${((m.xp - m.xpBase) / (m.xpNext - m.xpBase)) * 100}%` })), h('small', {}, `${m.xp - m.xpBase} / ${m.xpNext - m.xpBase} XP`),
        !(m.bonus || {}).claimed && h('p', { style: 'font-size:13px; color:#f5b301; font-weight:bold; margin:8px 0 0;' }, m.level >= 5 ? '🎉 Level 5 ho gaya! Wallet se 100 rupay Bonus lo' : '🎁 Level 5 par 100 rupay Bonus milega!')),
      h('div', { class: 'stats' }, [['Games', s.games], ['Wins', s.wins], ['Win rate', rate + '%'], ['Captures', s.captures], ['Home', s.home]].map(([k, v]) => h('div', {}, h('b', {}, v), h('small', {}, k)))),
      linkBox(render));
  }; render();
}
function linkBox(done) {
  const m = net.me; const have = [m.email && ['Email', m.email], m.phone && ['Mobile', m.phone]].filter(Boolean);
  const id = h('input', { class: 'fld', placeholder: !m.email ? 'Add email address' : 'Add mobile number (+country code)', type: 'text' }), code = h('input', { class: 'fld code hide', placeholder: '••••••', inputmode: 'numeric', maxlength: 6 }), err = h('div', { class: 'ferr' });
  let ch = null; const btn = h('button', { class: 'btn green' }, 'Send verification code');
  btn.onclick = () => safe(async () => {
    err.textContent = '';
    try {
      if (!ch) { ch = await net.api('/api/account/link', { method: 'POST', body: { id: id.value } }); code.classList.remove('hide'); id.disabled = true; btn.textContent = 'Verify & link'; toast(`Code sent to ${ch.to}`, 'ok'); }
      else { const r = await net.api('/api/account/link/verify', { method: 'POST', body: { challenge: ch.challenge, code: code.value.trim() } }); net.setMe(r.me); toast('Contact linked ✓', 'ok'); done(); }
    } catch (e) { err.textContent = e.message; if (!ch) return; if (/start again|expired/i.test(e.message)) { ch = null; id.disabled = false; code.classList.add('hide'); btn.textContent = 'Send verification code'; } }
  }, btn);
  return h('div', { class: 'upg' }, h('b', {}, '🔐 Sign-in details'), have.map(([k, v]) => h('small', {}, `${k}: ${v}`)), (!m.email || !m.phone) && h('small', {}, 'Link another contact so you can always recover your account.'), (!m.email || !m.phone) && id, code, err, (!m.email || !m.phone) && btn);
}

// ---------------- report ----------------
function openReport() {
  const cat = h('select', { class: 'fld' },
    h('option', { value: 'Deposit' }, 'Deposit Issue'),
    h('option', { value: 'Withdraw' }, 'Withdraw Issue'),
    h('option', { value: 'Bonus' }, 'Level 5 Bonus Issue'),
    h('option', { value: 'Game' }, 'Game Issue'),
    h('option', { value: 'Player' }, 'Report a Player'),
    h('option', { value: 'Other' }, 'Other'));
  const text = h('textarea', { class: 'fld', rows: 4, maxlength: 1000, placeholder: 'Write your problem here...' });
  const listBox = h('div', {}, h('div', { class: 'empty' }, 'Loading your reports…'));
  const loadMine = async () => {
    try {
      const r = await net.api('/api/my-reports');
      if (!r.list || !r.list.length) { listBox.replaceChildren(h('div', { class: 'empty' }, 'Abhi tak koi report nahi bheji.')); return; }
      listBox.replaceChildren(h('div', { class: 'olab' }, 'Meri Reports'), ...r.list.map(x => {
        const done = x.status === 'resolved';
        return h('div', { class: 'card', style: 'margin:8px 0; text-align:left; padding:12px;' },
          h('div', { style: 'display:flex; justify-content:space-between; gap:8px;' },
            h('b', {}, x.cat || 'Other'),
            h('b', { style: 'color:' + (done ? '#2ecc71' : '#f1c40f') + '; font-size:13px;' }, done ? '✅ Resolved' : '⏳ Pending')),
          h('p', { style: 'font-size:14px; margin:8px 0; white-space:pre-wrap;' }, x.text),
          h('small', { style: 'opacity:0.6;' }, new Date(x.createdAt || Date.now()).toLocaleString()),
          x.reply ? h('div', { style: 'margin-top:10px; padding:10px; border-radius:10px; background:rgba(245,179,1,0.15); border:1px solid #f5b301;' },
            h('b', { style: 'color:#f5b301;' }, '👑 Admin ka jawab:'),
            h('p', { style: 'font-size:14px; margin:6px 0 0; white-space:pre-wrap;' }, x.reply)) : null);
      }));
    } catch (e) { listBox.replaceChildren(h('div', { class: 'empty' }, 'Reports load nahi hui, dobara try karo.')); }
  };
  const mod = modal(h('div', { class: 'settings' },
    h('div', { class: 'hint' }, 'Apna masla likh kar bhejo. Report yahin nazar aayegi, admin ka jawab bhi yahin milega.'),
    cat, text,
    h('button', { class: 'btn gold', onclick: e => safe(async () => {
      if (text.value.trim().length < 5) return toast('Please write your problem clearly', 'err');
      await net.api('/api/report', { method: 'POST', body: { cat: cat.value, text: text.value.trim() } });
      text.value = '';
      toast('Report bhej di gayi ✓ Neeche Pending nazar aa rahi hai', 'ok');
      loadMine();
    }, e.currentTarget) }, 'Send Report'),
    listBox), { title: '📣 Report a Problem', cls: 'full' });
  loadMine();
}
export function openSettings() {
  const row = (label, on, fn) => { const b = h('button', { class: 'switch' + (on ? ' on' : ''), onclick: () => { const v = !b.classList.contains('on'); b.classList.toggle('on', v); fn(v); sound.click(); } }, h('i')); return h('div', { class: 'setrow' }, h('span', {}, label), b); };
  const vol = h('input', { type: 'range', min: 0, max: 100, value: Math.round(sound.vol * 100), oninput: e => sound.setVol(e.target.value / 100) });
  modal(h('div', { class: 'settings' }, row('Music', sound.music, v => sound.toggleMusic(v)), row('Sound effects', sound.sfx, v => { sound.toggleSfx(v); }), row('Vibration', sound.vib, v => { sound.vib = v; sound.save(); }), h('div', { class: 'setrow' }, h('span', {}, 'Volume'), vol),
    h('button', { class: 'btn blue', onclick: () => { sound.pop(); sound.six(); } }, 'Test sound'),
    h('button', { class: 'btn gold', onclick: () => openReport() }, '📣 Report a Problem'),
    h('button', { class: 'btn red', onclick: async () => { if (await confirmBox('Log out of your account?', 'Logout', 'Cancel', true)) { try { await net.api('/api/logout', { method: 'POST' }); } catch {} net.emit('logout'); } } }, 'Logout'), h('div', { class: 'hint c' }, 'Pomi Ludo · Rs. Balance - Deposit / Withdraw from Wallet')), { title: 'Settings', cls: 'small' });
}

// ---------------- other player's profile ----------------
export async function openPlayer(uid) {
  const r = await safe(() => net.api('/api/profile/' + encodeURIComponent(uid))); if (!r) return; const u = r.user, s = u.stats;
  const mod = modal(h('div', { class: 'pview' }, avatar(u.avatar, 80), h('h3', {}, u.name), h('div', { class: 'pid' }, u.uid, u.online ? h('span', { class: 'on' }, ' ● online') : ''), h('div', { class: 'lvb inline' }, 'Level ' + u.level),
    h('div', { class: 'stats' }, [['Games', s.games], ['Wins', s.wins], ['Captures', s.captures]].map(([k, v]) => h('div', {}, h('b', {}, v), h('small', {}, k)))),
    !u.self && (u.friend ? h('div', { class: 'row2' }, h('button', { class: 'btn blue', onclick: () => { mod.close(true); openChat('dm', u.uid); } }, 'Chat'), h('button', { class: 'btn ghost', onclick: async () => { if (await confirmBox('Remove this player from your friends?', 'Remove', 'Cancel', true)) { await safe(() => net.api('/api/friends/remove', { method: 'POST', body: { uid: u.uid } })); mod.close(true); } } }, 'Remove'))
      : r.user.received ? h('button', { class: 'btn gold', onclick: () => safe(async () => { await net.api('/api/friends/accept', { method: 'POST', body: { uid: u.uid } }); toast('You are now friends', 'ok'); mod.close(true); }) }, 'Accept friend request')
      : h('button', { class: 'btn gold', disabled: u.sent, onclick: e => safe(async () => { await net.api('/api/friends/request', { method: 'POST', body: { uid: u.uid } }); toast('Friend request sent', 'ok'); e.target.textContent = 'Request sent ✓'; e.target.disabled = true; }) }, u.sent ? 'Request sent ✓' : 'Add friend'))), { title: 'Player', cls: 'small' });
}

// ---------------- social ----------------
export function openSocial() {
  const body = h('div', { class: 'social' }); let tab = 'friends'; const mod = modal(body, { title: 'Social', cls: 'full' });
  let data = { friends: [], incoming: [], outgoing: [] };
  const load = async () => { const r = await safe(() => net.api('/api/friends')); if (r) { data = r; render(); } };
  const row = (u, ...btns) => h('div', { class: 'frow', onclick: ev => { if (!ev.target.closest('button')) openPlayer(u.uid); } }, h('div', { class: 'avw' }, avatar(u.avatar, 42), u.online !== undefined && h('i', { class: 'od' + (u.online ? ' on' : '') })), h('div', { class: 'fn' }, h('b', {}, u.name), h('small', {}, u.uid + ' · Lv ' + u.level + (u.inGame ? ' · In game' : u.online ? ' · Online' : ' · Offline'))), ...btns);
  const render = () => {
    const inc = data.incoming.length;
    let content;
    if (tab === 'friends') content = data.friends.length ? h('div', { class: 'flist' }, data.friends.map(f => row(f, h('button', { class: 'btn blue sm', onclick: () => { mod.close(true); openChat('dm', f.uid); } }, icon('chat'), f.unread ? h('em', { class: 'bdg' }, f.unread) : null)))) : h('div', { class: 'empty' }, 'No friends yet. Use the "Add" tab to find players by Player ID 👥');
    else if (tab === 'req') content = data.incoming.length ? h('div', { class: 'flist' }, data.incoming.map(u => row(u, h('button', { class: 'btn gold sm', onclick: () => safe(async () => { await net.api('/api/friends/accept', { method: 'POST', body: { uid: u.uid } }); sound.coin(); load(); }) }, 'Accept'), h('button', { class: 'btn ghost sm', onclick: () => safe(async () => { await net.api('/api/friends/decline', { method: 'POST', body: { uid: u.uid } }); load(); }) }, '✕')))) : h('div', { class: 'empty' }, 'No pending requests.');
    else if (tab === 'recent') content = data.recent?.length ? h('div', { class: 'flist' }, data.recent.map(u => row(u, h('button', { class: 'btn gold sm', disabled: u.friend || u.sent, onclick: e => safe(async () => { await net.api('/api/friends/request', { method: 'POST', body: { uid: u.uid } }); e.target.textContent = 'Sent ✓'; e.target.disabled = true; sound.pop(); }) }, u.friend ? 'Friend' : u.sent ? 'Sent ✓' : 'Add Friend')))) : h('div', { class: 'empty' }, 'Players you play with will appear here.');
    else {
      const q = h('input', { class: 'fld', placeholder: 'Pomi ID (POMI-1234) or name', enterkeyhint: 'search' }), res = h('div', { class: 'flist' });
      const search = () => safe(async () => { const r = await net.api('/api/users/search?q=' + encodeURIComponent(q.value)); res.replaceChildren(...(r.users.length ? r.users.map(u => row(u, h('button', { class: 'btn gold sm', disabled: u.friend || u.sent, onclick: e => safe(async () => { await net.api('/api/friends/request', { method: 'POST', body: { uid: u.uid } }); e.target.textContent = 'Sent ✓'; e.target.disabled = true; sound.pop(); }) }, u.friend ? 'Friend' : u.sent ? 'Sent ✓' : 'Add'))) : [h('div', { class: 'empty' }, 'No players found')])); });
      q.addEventListener('keydown', e => e.key === 'Enter' && search());
      content = h('div', {}, h('div', { class: 'myid', onclick: () => { copyText(net.me.uid); toast('ID copied'); } }, 'Your ID: ', h('b', {}, net.me.uid), ' ', icon('copy')), h('div', { class: 'ciw' }, q, h('button', { class: 'sendb', onclick: search }, icon('search'))), res);
    }
    fill(body, tabs([['friends', 'Friends', data.friends.filter(f => f.online).length || ''], ['req', 'Requests', inc || ''], ['recent', 'Recent'], ['add', 'Add']], tab, k => { tab = k; render(); }), content);
  };
  render(); load(); const o1 = net.on('friends', () => { if (document.body.contains(body)) load(); else o1(); }); const o2 = net.on('presence', () => { if (document.body.contains(body)) load(); });
}

// ---------------- chat (lobby + DMs) ----------------
export async function openChat(start = 'lobby', uid) {
  const body = h('div', { class: 'chatscreen' }); const offs = []; const clear = () => { offs.splice(0).forEach(f => f()); };
  const mod = modal(body, { title: 'Chat', cls: 'full', onClose: clear }); let tab = start === 'dm' ? 'friends' : 'lobby';
  const msgEl = (m, mine) => h('div', { class: 'msg' + (mine ? ' mine' : '') }, !mine && avatar(m.avatar ?? 0, 30), h('div', { class: 'mb' }, !mine && m.name && h('small', {}, m.vip ? h('span', { class: 'vipb' }, '👑 VIP') : null, m.name + (m.level ? ' · Lv ' + m.level : '')), h('div', { class: 'mt' }, m.text)));
  const composer = send => { const i = h('input', { class: 'fld', maxlength: 120, placeholder: 'Type a message…', enterkeyhint: 'send' }); const go = () => { const t = i.value.trim(); if (t) { send(t); i.value = ''; } }; i.addEventListener('keydown', e => e.key === 'Enter' && go()); return h('div', { class: 'ciw' }, i, h('button', { class: 'sendb', onclick: go }, icon('send'))); };
  const scroll = l => requestAnimationFrame(() => (l.scrollTop = l.scrollHeight));
  async function lobby() {
    clear(); const list = h('div', { class: 'msgs' }); const r = await safe(() => net.api('/api/lobby')); (r?.msgs || []).forEach(m => list.append(msgEl(m, m.uid === net.me.uid)));
    if (!list.children.length) list.append(h('div', { class: 'empty' }, 'The lobby chat is empty — send the first message! 👋'));
    offs.push(net.on('lobby', ({ m }) => { list.querySelector('.empty')?.remove(); list.append(msgEl(m, m.uid === net.me.uid)); scroll(list); sound.pop(); }));
    fill(body, tabsBar(), list, composer(t => net.send({ t: 'lobby', text: t }))); scroll(list);
  }
  async function friends() {
    clear(); const r = await safe(() => net.api('/api/friends')); const fr = r?.friends || [];
    fill(body, tabsBar(), fr.length ? h('div', { class: 'flist' }, fr.map(f => h('div', { class: 'frow', onclick: () => dm(f) }, h('div', { class: 'avw' }, avatar(f.avatar, 42), h('i', { class: 'od' + (f.online ? ' on' : '') })), h('div', { class: 'fn' }, h('b', {}, f.name), h('small', {}, f.online ? 'Online' : 'Offline')), f.unread ? h('em', { class: 'bdg' }, f.unread) : null))) : h('div', { class: 'empty' }, 'Add friends to chat with them here 💬'));
  }
  async function dm(f) {
    clear(); const list = h('div', { class: 'msgs' }); const r = await safe(() => net.api('/api/dm/' + f.uid)); (r?.msgs || []).forEach(m => list.append(msgEl({ text: m.text, avatar: f.avatar }, m.from === net.me.uid)));
    offs.push(net.on('dm', m => { if (m.from === f.uid || m.to === f.uid) { list.append(msgEl({ text: m.text, avatar: f.avatar }, m.from === net.me.uid)); scroll(list); if (m.from === f.uid) { sound.pop(); net.api('/api/dm/' + f.uid).catch(() => {}); } } }));
    fill(body, h('div', { class: 'dmhead' }, h('button', { class: 'rbtn sm', onclick: () => friends() }, icon('back')), avatar(f.avatar, 34), h('b', {}, f.name)), list, composer(t => net.send({ t: 'dm', to: f.uid, text: t }))); scroll(list);
  }
  const tabsBar = () => tabs([['lobby', 'Lobby'], ['friends', 'Friends']], tab, k => { tab = k; k === 'lobby' ? lobby() : friends(); });
  if (start === 'dm' && uid) { const r = await safe(() => net.api('/api/friends')); const f = r?.friends.find(x => x.uid === uid); if (f) return dm(f); }
  tab === 'lobby' ? lobby() : friends();
}