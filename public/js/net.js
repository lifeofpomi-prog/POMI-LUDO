import { store, toast } from './util.js';
const listeners = {};
export const net = {
  token: store.get('pomi_token', ''), me: null, cfg: { online: 0, max: 500 }, ws: null, online: 0, ready: false, closedByUs: false, tries: 0,
  on(t, fn) { (listeners[t] ||= new Set()).add(fn); return () => listeners[t].delete(fn); },
  emit(t, d) { listeners[t]?.forEach(f => { try { f(d); } catch (e) { console.error(e); } }); listeners['*']?.forEach(f => f(t, d)); },
  setToken(t) { this.token = t; store.set('pomi_token', t || ''); },
  async api(path, { method = 'GET', body } = {}) {
    let res; try { res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(this.token && { Authorization: 'Bearer ' + this.token }) }, body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch { throw new Error('Cannot reach the server. Please check your internet connection.'); }
    const j = await res.json().catch(() => ({}));
    if (res.status === 401 && this.token && !path.startsWith('/api/auth/')) { this.emit('logout'); throw new Error(j.error || 'Please log in again.'); }
    if (!res.ok) throw new Error(j.error || 'Something went wrong (' + res.status + ')');
    return j;
  },
  setMe(m) { this.me = m; try { localStorage.setItem('pomi_profile', JSON.stringify({ name: m.name, email: m.email || '', picture: m.picture || '' })); } catch {} this.emit('me', m); },
  connect() {
    if (!this.token) return; this.closedByUs = false; clearTimeout(this._rt); if (this.ws && this.ws.readyState <= 1) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(this.token)}`); this.ws = ws;
    ws.onopen = () => { this.tries = 0; this.ready = true; this.emit('open'); clearInterval(this._pi); this._pi = setInterval(() => this.send({ t: 'ping' }), 20000); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'hello') { this.setMe(m.me); this.online = m.online; this.emit('online', m.online); }
      else if (m.type === 'me') this.setMe(m.me);
      else if (m.type === 'pong') { this.online = m.online; this.emit('online', m.online); }
      else if (m.type === 'kicked') { this.closedByUs = true; this.emit('kicked'); }
      else if (m.type === 'full') { this.closedByUs = true; this.emit('full', m); }
      this.emit(m.type, m); };
    ws.onclose = () => { this.ready = false; clearInterval(this._pi); this.emit('close'); if (this.closedByUs || !this.token) return; if (this.tries >= 2) this.api('/api/me').catch(() => {}); /* a 401 here means the session was revoked (e.g. password reset) */ const d = Math.min(8000, 700 * 2 ** Math.min(this.tries++, 4)); this._rt = setTimeout(() => this.connect(), d); };
    ws.onerror = () => {};
  },
  send(o) { if (this.ws?.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; } return false; },
  disconnect() { this.closedByUs = true; clearInterval(this._pi); clearTimeout(this._rt); try { this.ws?.close(); } catch {} this.ws = null; this.ready = false; },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && net.token && !net.closedByUs && (!net.ws || net.ws.readyState > 1)) net.connect(); });
window.addEventListener('online', () => { if (net.token && !net.closedByUs) net.connect(); });
