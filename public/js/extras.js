// Friends panel, rewarded ads, shop + skins, level-up / VIP popups. (Added on top of the finished game; gameplay untouched.)
import { net } from './net.js';
import { sound } from './audio.js';
import { h, icon, coin, avatar, fmt, toast, modal, fill, copyText } from './util.js';

const safe = async fn => { try { return await fn(); } catch (e) { sound.error?.(); toast(e.message || 'Something went wrong', 'err'); return null; } };
export const frameCls = f => (f && f !== 'none' ? ' fr-' + f : '');

/** Skins are pure CSS themes selected through attributes on <body>. */
export function applySkins(m) { if (!m) return; const s = m.skins || {}; const d = document.body.dataset; d.board = s.board || 'classic'; d.dice = s.dice || 'classic'; d.vip = m.vip ? '1' : ''; }

/** Profile picture (Google photo or avatar) with ID frame + level badge. */
export function face(u, size = 44) {
  const inner = u.picture ? h('img', { class: 'av gphoto', src: u.picture, alt: '', referrerpolicy: 'no-referrer', style: `width:${size}px;height:${size}px;border-radius:50%;object-fit:cover` }) : avatar(u.avatar, size);
  return h('span', { class: 'face' + frameCls(u.frame), style: `--fs:${size}px` }, inner, u.vip && h('i', { class: 'vipdot', title: 'VIP' }, '👑'));
}

// ====================== REWARDED ADS ======================
/*
 * AdMob placeholder.  A web page / TWA cannot load the AdMob SDK directly, so the ad is shown through a bridge:
 *   window.PomiRewardedAd = { show(adUnitId) -> Promise<boolean> }   // true when the full ad was watched
 * Put your native / H5 ad SDK behind that function and set ADMOB_REWARDED_UNIT_ID on the server (a Google TEST unit is used by default).
 * Without a bridge a 5-second sample ad is shown so the whole reward flow can be tested.
 */
function showSampleAd(unit, secs) {
  return new Promise(resolve => {
    let left = secs, done = false; const bar = h('i'), txt = h('b', {}, `Reward in ${left}s`);
    const close = h('button', { class: 'btn gold', disabled: true }, 'Claim reward');
    const body = h('div', { class: 'adbox' }, h('div', { class: 'adtag' }, 'AD · placeholder'), h('div', { class: 'adart' }, '🎬'), h('div', { class: 'adun' }, 'Ad unit: ' + unit), h('div', { class: 'xpb' }, bar), txt, close);
    const m = modal(body, { title: 'Rewarded Ad', closable: false, cls: 'small' });
    const iv = setInterval(() => { left--; bar.style.width = (100 * (secs - left) / secs) + '%'; if (left <= 0) { clearInterval(iv); done = true; txt.textContent = 'Thanks for watching!'; close.disabled = false; } else txt.textContent = `Reward in ${left}s`; }, 1000);
    bar.style.width = '0%'; close.onclick = () => { m.close(true); resolve(true); };
    // closing early is not offered; leaving the page simply forfeits the reward
  });
}
export async function watchAd() {
  const me = net.me; if (!me) return;
  if (me.ads.left <= 0) return toast('You have watched all 10 ads for today. Come back tomorrow!', 'err');
  const cfg = net.cfg.ads || {};
  const t = await safe(() => net.api('/api/ad/start', { method: 'POST', body: {} })); if (!t) return;
  let ok = false;
  try { ok = window.PomiRewardedAd ? await window.PomiRewardedAd.show(cfg.unit) : await showSampleAd(cfg.unit, Math.ceil((t.minWatchMs || 4500) / 1000) + 1); }
  catch { ok = null; }
  if (ok === null) return toast('Ad not available, try later', 'err');
  if (!ok) return toast('Ad closed early — no reward.', 'err');
  const r = await safe(() => net.api('/api/ad/claim', { method: 'POST', body: { ticket: t.ticket } })); if (!r) return;
  net.setMe(r.me); sound.coin(); toast(`+${fmt(r.reward)} XP! ${r.me.ads.left} ads left today`, 'ok', 3000);
}
export const adLabel = m => `Watch Ad & Earn · ${m.ads.left}/${m.ads.max} left`;

// ====================== LEVEL UP / VIP ======================
export function levelUpPopup(r) {
  const list = (r.unlocks || []);
  const vip = () => { if (!r.vipUnlocked) return; sound.win?.(); modal(h('div', { class: 'vippop' }, h('div', { class: 'crown' }, '👑'), h('h2', {}, 'VIP Unlocked!'), h('p', {}, 'You reached Level 5 and are now a VIP.'),
    h('ul', {}, h('li', {}, '💰 Daily bonus XP ×2'), h('li', {}, '🛡️ Special VIP frame on your profile'), h('li', {}, '💬 VIP badge in chat'), h('li', {}, '🚪 Access to VIP rooms')), h('button', { class: 'btn gold', onclick: () => closeTop() }, 'Awesome!')), { cls: 'small', title: 'VIP' }); };
  let mod; const closeTop = () => mod2?.close(true); let mod2;
  if (!r.levelUp) { mod2 = null; return vip(); }
  mod = modal(h('div', { class: 'lvpop' }, h('div', { class: 'burst2' }, '⭐'), h('h2', {}, 'Level Up!'), h('div', { class: 'lvnum' }, 'Level ' + r.levelUp), r.bonus ? h('p', {}, h('b', {}, fmt(r.bonus) + ' bonus XP')) : null,
    list.length ? h('div', { class: 'unl' }, h('small', {}, 'New unlocks'), list.map(s => h('div', { class: 'unitem' }, '🎁 ' + s.name))) : null, h('button', { class: 'btn gold', onclick: () => mod.close() }, 'Continue')), { cls: 'small', title: '', onClose: () => setTimeout(vip, 250) });
  sound.win?.();
}

// ====================== SHOP / SKINS ======================
export function openShop(start = 'coins') {
  const body = h('div', { class: 'shop' }); let tab = start; const mod = modal(body, { title: 'Shop', cls: 'full' });
  const render = () => {
    const m = net.me, lv = m.level, cat = net.cfg.skins || {};
    const tabs = h('div', { class: 'tabs' }, [['coins', 'Earn XP'], ['skins', 'Skins']].map(([k, l]) => h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; render(); } }, l)));
    let content;
    if (tab === 'coins') content = h('div', { class: 'shopc' }, h('div', { class: 'adcard' }, h('div', { class: 'adic' }, '🎬'), h('div', { class: 'adtx' }, h('b', {}, `Watch Ad & Earn ${fmt(m.ads.reward)} XP`), h('small', {}, `${m.ads.left} of ${m.ads.max} ads left today`)), h('button', { class: 'btn gold sm', disabled: m.ads.left <= 0, onclick: async () => { await watchAd(); render(); } }, m.ads.left > 0 ? 'Watch' : 'Done')), h('div', { class: 'hint c' }, 'XP is only for levels. Balance only comes from Wallet.'));
    else {
      const sec = (kind, title) => h('div', { class: 'skinsec' }, h('div', { class: 'olab' }, title), h('div', { class: 'skingrid' }, (cat[kind] || []).map(s => {
        const open = lv >= s.lv, on = (m.skins || {})[kind] === s.id;
        return h('div', { class: 'skin' + (on ? ' on' : '') + (open ? '' : ' locked'), onclick: open && !on ? () => safe(async () => { const r = await net.api('/api/skin/equip', { method: 'POST', body: { kind, id: s.id } }); net.setMe(r.me); sound.click(); render(); }) : null },
          h('div', { class: `swatch sw-${kind}-${s.id}` }, !open && h('span', { class: 'lk' }, '🔒')), h('b', {}, s.name), s.tag && h('em', { class: 'stag' }, s.tag),
          open ? h('small', { class: on ? 'eq' : '' }, on ? '✓ Equipped' : 'Tap to equip') : h('small', { class: 'unl' }, `🔒 Unlock at Level ${s.lv}`));
      })));
      content = h('div', {}, h('div', { class: 'hint c' }, `Your level: ${lv} / 100 — skins unlock automatically as you level up.`), sec('board', 'Board skins'), sec('dice', 'Dice skins'), sec('frame', 'ID frames'));
    }
    fill(body, tabs, content);
  };
  render(); const off = net.on('me', () => { if (document.body.contains(body)) render(); else off(); });
}

// ====================== FRIENDS ======================
export function openFriends(start = 'friends') {
  const body = h('div', { class: 'social' }); let tab = start; const mod = modal(body, { title: 'Friends', cls: 'full' });
  let data = { friends: [], incoming: [], outgoing: [], recent: [] }, results = null, q = '';
  const post = (act, u) => safe(async () => { await net.api('/api/friends/' + act, { method: 'POST', body: { uid: u.uid } }); sound.click(); await load(); if (results) search(); });
  const load = async () => { const r = await safe(() => net.api('/api/friends')); if (r) { data = r; render(); } };
  const row = (u, sub, ...btns) => h('div', { class: 'frow' }, h('div', { class: 'avw' }, face(u, 42), u.online !== undefined && h('i', { class: 'od' + (u.online ? ' on' : '') })), h('div', { class: 'fn' }, h('b', {}, u.name), h('small', {}, (sub ?? u.uid) + (u.online !== undefined && !/Online|Offline/.test(sub || '') ? (u.online ? ' · Online' : ' · Offline') : ''))), ...btns);
  const relBtn = u => u.friend ? h('span', { class: 'pill ok' }, 'Friends') : u.sent ? h('span', { class: 'pill' }, 'Pending') : u.received ? h('button', { class: 'btn gold sm', onclick: () => post('accept', u) }, 'Accept') : h('button', { class: 'btn gold sm', onclick: () => post('request', u) }, 'Add Friend');
  const invite = f => { mod.close(true); net.send({ t: 'room_create', mode: 'quick', players: 2, fee: 0 }); const off = net.on('room', () => { off(); net.send({ t: 'invite', uid: f.uid }); toast(`Invite sent to ${f.name}`, 'ok'); }); };
  const empty = t => h('div', { class: 'empty' }, t);
  let resBox;
  const search = () => safe(async () => {
    if (q.trim().length < 2) { results = null; resBox.replaceChildren(empty('Type at least 2 characters.')); return; }
    const r = await net.api('/api/users/search?q=' + encodeURIComponent(q)); results = r.users;
    resBox.replaceChildren(...(r.users.length ? r.users.map(u => row(u, `${u.uid} · Level ${u.level}`, relBtn(u))) : [empty('No players found.')]));
  });
  const render = () => {
    let content;
    if (tab === 'search') {
      const inp = h('input', { class: 'fld', placeholder: 'Search by name or Player ID (POMI-1234)', value: q, enterkeyhint: 'search' }); resBox = h('div', { class: 'flist' });
      inp.addEventListener('input', () => { q = inp.value; clearTimeout(inp._t); inp._t = setTimeout(search, 350); }); inp.addEventListener('keydown', e => e.key === 'Enter' && search());
      content = h('div', {}, h('div', { class: 'myid', onclick: () => { copyText(net.me.uid); toast('ID copied'); } }, 'Your ID: ', h('b', {}, net.me.uid), ' ', icon('copy')), h('div', { class: 'ciw' }, inp, h('button', { class: 'sendb', onclick: search }, icon('search'))), resBox);
      if (results) resBox.replaceChildren(...(results.length ? results.map(u => row(u, `${u.uid} · Level ${u.level}`, relBtn(u))) : [empty('No players found.')]));
    } else if (tab === 'req') {
      content = h('div', {}, h('div', { class: 'olab' }, 'Incoming requests'), data.incoming.length ? h('div', { class: 'flist' }, data.incoming.map(u => row(u, `${u.uid} · Level ${u.level}`, h('button', { class: 'btn gold sm', onclick: () => post('accept', u) }, 'Accept'), h('button', { class: 'btn ghost sm', onclick: () => post('decline', u) }, 'Reject')))) : empty('No incoming requests.'),
        h('div', { class: 'olab' }, 'Sent requests'), data.outgoing.length ? h('div', { class: 'flist' }, data.outgoing.map(u => row(u, `${u.uid} · Pending`, h('button', { class: 'btn ghost sm', onclick: () => post('decline', u) }, 'Cancel')))) : empty('No sent requests.'));
    } else {
      content = h('div', {}, h('div', { class: 'olab' }, 'Friends'), data.friends.length ? h('div', { class: 'flist' }, data.friends.map(f => row(f, f.online ? (f.inGame ? 'Online · In a game' : 'Online') : 'Offline',
        h('button', { class: 'btn blue sm', onclick: () => { mod.close(true); import('./screens2.js').then(s => s.openChat('dm', f.uid)); } }, icon('chat')), h('button', { class: 'btn gold sm', disabled: !f.online || f.inGame, onclick: () => invite(f) }, f.online ? 'Invite' : 'Offline')))) : empty('No friends yet. Use the Search tab to find players.'),
        h('div', { class: 'olab' }, 'Recent players'), data.recent.length ? h('div', { class: 'flist' }, data.recent.map(u => row(u, `${u.uid} · Level ${u.level} · ${u.online ? 'Online' : 'Offline'}`, relBtn(u)))) : empty('Players you play with will appear here.'));
    }
    const inc = data.incoming.length;
    fill(body, h('div', { class: 'tabs' }, [['search', 'Search'], ['req', 'Requests', inc], ['friends', 'Friends', data.friends.filter(f => f.online).length]].map(([k, l, n]) => h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; render(); } }, l, n ? h('em', { class: 'bdg' }, n) : null))), content);
  };
  render(); load(); const o1 = net.on('friends', () => { if (document.body.contains(body)) load(); else o1(); }); const o2 = net.on('presence', () => { if (document.body.contains(body)) load(); });
}
