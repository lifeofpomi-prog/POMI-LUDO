// OTP delivery — zero dependencies.
//   Email : any SMTP server (Gmail app-password, Brevo, Mailgun, Zoho, your own...). Free options exist.
//   SMS   : Twilio REST API, or any HTTP gateway via SMS_WEBHOOK_URL.
// If a channel is not configured the code is printed in the SERVER console (test mode only).
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const env = process.env;
export const mailCfg = () => ({
  host: env.SMTP_HOST || '', port: +env.SMTP_PORT || 587, user: env.SMTP_USER || '', pass: env.SMTP_PASS || '',
  from: env.SMTP_FROM || env.SMTP_USER || '', secure: env.SMTP_SECURE || ((+env.SMTP_PORT || 587) === 465 ? 'tls' : (+env.SMTP_PORT || 587) === 25 ? 'none' : 'starttls'),
});
export const emailReady = () => { const c = mailCfg(); return !!(c.host && c.from); };
export const smsReady = () => !!((env.TWILIO_SID && env.TWILIO_TOKEN && (env.TWILIO_FROM || env.TWILIO_MESSAGING_SID)) || env.SMS_WEBHOOK_URL);

class Reader {
  constructor(sock) {
    this.sock = sock; this.buf = ''; this.acc = []; this.queue = []; this.waiter = null; this.err = null; this.detached = false;
    this.onData = d => { this.buf += d.toString('utf8'); this.pump(); };
    sock.on('data', this.onData);
    sock.on('error', e => this.fail(e)); sock.on('close', () => this.fail(new Error('SMTP connection closed')));
  }
  pump() {
    let i;
    while ((i = this.buf.indexOf('\r\n')) >= 0) {
      const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 2); this.acc.push(line);
      if (/^\d{3}( |$)/.test(line)) { const r = { code: +line.slice(0, 3), text: this.acc.join('\n') }; this.acc = []; if (this.waiter) { const w = this.waiter; this.waiter = null; w.res(r); } else this.queue.push(r); }
    }
  }
  fail(e) { if (this.detached) return; this.err = this.err || e; if (this.waiter) { const w = this.waiter; this.waiter = null; w.rej(this.err); } }
  read() { return new Promise((res, rej) => { if (this.queue.length) return res(this.queue.shift()); if (this.err) return rej(this.err); this.waiter = { res, rej }; }); }
  detach() { this.detached = true; this.sock.off('data', this.onData); }
}

const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n').trimEnd();
const addr = s => (String(s).match(/<([^>]+)>/) || [, s])[1].trim();

/** Send one plain-text mail over SMTP. secure: 'tls' (465) | 'starttls' (587) | 'none' (tests / local relay). */
export function smtpSend({ host, port, secure = 'starttls', user, pass, from, to, subject, text, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    let sock, rd, done = false;
    const finish = (e, v) => { if (done) return; done = true; clearTimeout(tm); try { sock?.destroy(); } catch {} e ? reject(e) : resolve(v); };
    const tm = setTimeout(() => finish(new Error('SMTP timeout')), timeoutMs);
    const cmd = async (line, ...ok) => { sock.write(line + '\r\n'); const r = await rd.read(); if (!ok.includes(r.code)) throw new Error(`SMTP ${r.code} after "${line.split(' ')[0]}": ${r.text.slice(0, 120)}`); return r; };
    const expect = async (...ok) => { const r = await rd.read(); if (!ok.includes(r.code)) throw new Error(`SMTP ${r.code}: ${r.text.slice(0, 120)}`); return r; };
    (async () => {
      sock = secure === 'tls' ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
      sock.on('error', e => finish(e)); rd = new Reader(sock);
      await expect(220);
      let ehlo = await cmd('EHLO pomi-ludo.local', 250);
      if (secure === 'starttls') {
        await cmd('STARTTLS', 220); rd.detach();
        sock = tls.connect({ socket: sock, servername: host }); sock.on('error', e => finish(e)); rd = new Reader(sock);
        await new Promise((ok, no) => { sock.once('secureConnect', ok); sock.once('error', no); });
        ehlo = await cmd('EHLO pomi-ludo.local', 250);
      }
      if (user) {
        if (/AUTH[^\n]*PLAIN/i.test(ehlo.text)) await cmd('AUTH PLAIN ' + b64(`\0${user}\0${pass}`), 235);
        else { await cmd('AUTH LOGIN', 334); await cmd(b64(user), 334); await cmd(b64(pass), 235); }
      }
      await cmd(`MAIL FROM:<${addr(from)}>`, 250); await cmd(`RCPT TO:<${addr(to)}>`, 250, 251); await cmd('DATA', 354);
      const msg = [`From: ${from}`, `To: ${to}`, `Subject: =?UTF-8?B?${b64(subject)}?=`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomBytes(12).toString('hex')}@pomi-ludo>`,
        'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(text))].join('\r\n');
      sock.write(msg + '\r\n.\r\n'); await expect(250);
      try { sock.write('QUIT\r\n'); } catch {}
      finish(null, true);
    })().catch(finish);
  });
}

async function sendSms(to, text) {
  if (env.TWILIO_SID && env.TWILIO_TOKEN) {
    const body = new URLSearchParams({ To: to, Body: text }); if (env.TWILIO_MESSAGING_SID) body.set('MessagingServiceSid', env.TWILIO_MESSAGING_SID); else body.set('From', env.TWILIO_FROM);
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_SID}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('SMS gateway error ' + r.status);
    return;
  }
  const r = await fetch(env.SMS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(env.SMS_WEBHOOK_AUTH && { Authorization: env.SMS_WEBHOOK_AUTH }) }, body: JSON.stringify({ to, text }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('SMS gateway error ' + r.status);
}

const SUBJECT = { signup: 'Verify your Pomi Ludo account', login: 'Your Pomi Ludo login code', reset: 'Reset your Pomi Ludo password', link: 'Confirm your Pomi Ludo contact details' };
const WHY = { signup: 'verify your new account', login: 'log in', reset: 'reset your password', link: 'confirm this contact' };
export const otpText = (purpose, code, mins) => `Your Pomi Ludo code to ${WHY[purpose] || 'continue'} is ${code}.\nIt expires in ${mins} minutes and works only once.\nNever share this code with anyone — Pomi Ludo staff will never ask for it.\nIf you did not request it, you can ignore this message.`;

/** Deliver an OTP. Returns { test: true } when the channel is not configured (code printed to server console). */
export async function deliverOtp(channel, to, code, purpose, mins = 5) {
  const text = otpText(purpose, code, mins);
  if (channel === 'email') {
    if (!emailReady()) { console.log(`\n  [OTP test mode] email to ${to}: ${code}  (${purpose})\n`); return { test: true }; }
    const c = mailCfg(); await smtpSend({ ...c, to, subject: SUBJECT[purpose] || 'Pomi Ludo verification code', text }); return { test: false };
  }
  if (!smsReady()) { console.log(`\n  [OTP test mode] SMS to ${to}: ${code}  (${purpose})\n`); return { test: true }; }
  await sendSms(to, `Pomi Ludo: ${code} is your code to ${WHY[purpose] || 'continue'}. Valid ${mins} min. Never share it.`); return { test: false };
}
