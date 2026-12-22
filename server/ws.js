// Minimal RFC6455 WebSocket server (zero dependencies).
import crypto from 'node:crypto';
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD = 16 * 1024;

export class Conn {
  constructor(socket) { this.socket = socket; this.alive = true; this.buf = Buffer.alloc(0); this.frag = null; this.closed = false; this.onmessage = null; this.onclose = null; this.ctx = {}; }
  send(obj) {
    if (this.closed) return false;
    const data = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
    return this._frame(0x1, data);
  }
  _frame(op, data) {
    const n = data.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    if (this.socket.writableLength > 1_000_000) { this.terminate(); return false; }
    try { this.socket.write(Buffer.concat([h, data])); return true; } catch { this.terminate(); return false; }
  }
  ping() { if (!this.closed) this._frame(0x9, Buffer.alloc(0)); }
  close(code = 1000) {
    if (this.closed) return;
    const b = Buffer.alloc(2); b.writeUInt16BE(code); this._frame(0x8, b);
    this.closed = true; try { this.socket.end(); } catch {}
    setTimeout(() => { try { this.socket.destroy(); } catch {} }, 1000).unref();
    this._fireClose();
  }
  terminate() { if (this.closed && this.socket.destroyed) return; this.closed = true; try { this.socket.destroy(); } catch {} this._fireClose(); }
  _fireClose() { if (this._fired) return; this._fired = true; this.onclose?.(); }
  _data(chunk) {
    this.alive = true;
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      const fin = !!(b[0] & 0x80), op = b[0] & 0x0f, masked = !!(b[1] & 0x80); let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; const big = b.readBigUInt64BE(2); if (big > BigInt(MAX_PAYLOAD)) return this.close(1009); len = Number(big); off = 10; }
      if (len > MAX_PAYLOAD) return this.close(1009);
      if (!masked) return this.close(1002);
      if (b.length < off + 4 + len) return;
      const key = b.subarray(off, off + 4), payload = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= key[i & 3];
      this.buf = b.subarray(off + 4 + len);
      if (op === 0x8) return this.close(1000);
      if (op === 0x9) { this._frame(0xA, payload); continue; }
      if (op === 0xA) continue;
      if (op === 0x1 || op === 0x2) { this.frag = { parts: [payload], size: len }; } else if (op === 0x0 && this.frag) { this.frag.parts.push(payload); this.frag.size += len; } else return this.close(1002);
      if (this.frag.size > 65536) return this.close(1009);
      if (fin) { const msg = Buffer.concat(this.frag.parts).toString('utf8'); this.frag = null; try { this.onmessage?.(msg); } catch (e) { console.error('ws handler error', e); } }
    }
  }
}

/** attach(server, path, verify(req) -> ctx|null|{reject:code}, onConnection(conn, ctx)) */
export function attachWs(server, path, verify, onConnection) {
  const conns = new Set();
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    const key = req.headers['sec-websocket-key'];
    if (url.pathname !== path || String(req.headers.upgrade).toLowerCase() !== 'websocket' || !key) { socket.destroy(); return; }
    const ctx = verify(req, url);
    if (!ctx) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true); socket.setTimeout(0);
    const c = new Conn(socket); c.ctx = ctx; conns.add(c);
    socket.on('data', d => c._data(d));
    socket.on('error', () => c.terminate());
    socket.on('close', () => { conns.delete(c); c.closed = true; c._fireClose(); });
    onConnection(c, ctx);
  });
  const hb = setInterval(() => { for (const c of conns) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); } }, 25000); hb.unref();
  return conns;
}
