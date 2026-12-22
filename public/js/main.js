import { app } from './app.js';
import { net } from './net.js';
import { sound } from './audio.js';
import { h, toast, store, closeAllModals, modal } from './util.js';
import { authScreen, takeOAuthToken, homeScreen, startOnline, queueUpdate, queueEnd, roomUpdate, roomEnd, logoEl } from './screens1.js';
import { openChat } from './screens2.js';
import { showGameNote } from './noteBoard.js';
import { applySkins } from './extras.js';

app.root = document.getElementById('app');
app.go.home = homeScreen; app.go.auth = () => authScreen();

const banner = h('div', { class: 'conn' }, 'Reconnecting…'); document.body.append(banner);
const infoScreen = (title, text, btn) => { closeAllModals(); const el = h('div', { class: 'screen auth' }, logoEl(), h('div', { class: 'authcard c' }, h('h2', {}, title), h('p', {}, text), btn && h('button', { class: 'btn gold big', onclick: btn.fn }, btn.label))); app.set(el, 'info', [], 'menu'); };

net.on('open', () => banner.classList.remove('show'));
net.on('close', () => { if (net.token && !net.closedByUs && app.name !== 'auth') banner.classList.add('show'); });
net.on('match', m => { if (app.name !== 'game') startOnline(m.room); });
net.on('queue', queueUpdate); net.on('queue_cancelled', queueEnd);
net.on('room', m => { if (app.name !== 'game') roomUpdate(m.room); });
net.on('room_left', () => { roomEnd(); });
net.on('error', m => { queueEnd(); sound.error(); toast(m.msg, 'err', 3600); });
net.on('notif', m => { sound.pop(); toast(m.text, 'ok', 3200); });
net.on('invite', m => { sound.turn(); toast(`${m.from.name} invited you to a room (${m.code})`, 'ok', 9000, { label: 'Join', fn: () => net.send({ t: 'room_join', code: m.code }) }); });
net.on('dm', m => { if (m.from !== net.me?.uid && !document.querySelector('.chatscreen')) { sound.pop(); toast('💬 New message', '', 1800, { label: 'Open', fn: () => openChat('dm', m.from) }); } });
net.on('kicked', () => { net.disconnect(); infoScreen('Logged in elsewhere', 'Your account was opened on another device.', { label: 'Play here', fn: () => { net.closedByUs = false; net.connect(); app.go.home(); } }); });
net.on('full', m => { infoScreen('Server full', `${m.max} players are online right now. Please try again in a few minutes.`, { label: 'Retry', fn: () => { net.closedByUs = false; net.tries = 0; net.connect(); app.go.home(); } }); });
net.on('logout', () => { net.disconnect(); net.setToken(''); net.me = null; closeAllModals(); app.go.auth(); });

async function boot() {
  try { net.cfg = await (await fetch('/api/config')).json(); } catch { /* offline → still allow local play later */ }
  const oauth = takeOAuthToken();
  if (oauth) { try { const r = await net.api('/api/auth/supabase', { method: 'POST', body: { accessToken: oauth } }); net.setToken(r.token); net.setMe(r.me); net.connect(); homeScreen(); document.getElementById('boot')?.remove(); return; } catch (e) { authScreen(e.message); document.getElementById('boot')?.remove(); return; } }
  if (net.token) {
    try { const r = await net.api('/api/me'); net.setMe(r.me); net.connect(); homeScreen(); }
    catch (e) { if (!net.token) authScreen(); else { infoScreen('Connection problem', e.message, { label: 'Retry', fn: boot }); } }
  } else authScreen();
  document.getElementById('boot')?.remove();
}
net.on('me', applySkins);
showGameNote();
boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});
window.addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
