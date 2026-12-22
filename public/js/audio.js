// Procedural sound: music + sfx via WebAudio (zero audio files → 0 KB).
import { store } from './util.js';
const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = (name) => { if (!name || name === '-') return 0; const m = /^([A-G])(#|b)?(\d)$/.exec(name); const n = N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; return 440 * Math.pow(2, (n - 69) / 12); };

const SONGS = {
  menu: { bpm: 92, chords: [['C3', 'E3', 'G3'], ['A2', 'C3', 'E3'], ['F2', 'A2', 'C3'], ['G2', 'B2', 'D3']], bass: ['C2', 'A1', 'F1', 'G1'],
    mel: ['E5 G5 E5 C5 D5 E5 G5 -', 'E5 C5 A4 C5 E5 - D5 -', 'A4 C5 F5 E5 C5 A4 C5 -', 'D5 G5 B5 G5 D5 - B4 -', 'E5 G5 C6 G5 E5 D5 C5 -', 'C5 E5 A5 G5 E5 C5 A4 -', 'A4 C5 E5 F5 A5 F5 E5 -', 'D5 B4 G4 B4 D5 - G5 -'], hat: 0.0, kick: false, wave: 'triangle' },
  game: { bpm: 112, chords: [['A2', 'C3', 'E3'], ['F2', 'A2', 'C3'], ['C3', 'E3', 'G3'], ['G2', 'B2', 'D3']], bass: ['A1', 'F1', 'C2', 'G1'],
    mel: ['A5 - E5 A5 C6 - A5 E5', 'A5 - F5 A5 C6 - A5 F5', 'G5 - E5 G5 C6 - G5 E5', 'G5 B5 D6 B5 G5 - D5 -', 'E5 A5 C6 E6 C6 A5 E5 -', 'F5 A5 C6 F6 C6 A5 F5 -', 'E5 G5 C6 E6 D6 C6 G5 -', 'D5 G5 B5 D6 B5 G5 D5 -'], hat: 1, kick: true, wave: 'square' },
};
class Sound {
  constructor() { const s = store.get('pomi_snd', {}); this.music = s.music !== false; this.sfx = s.sfx !== false; this.vol = s.vol ?? 0.7; this.vib = s.vib !== false; this.ctx = null; this.song = null; this.timer = null; this.want = null; document.addEventListener('visibilitychange', () => (document.hidden ? this._pause() : this._resume())); }
  save() { store.set('pomi_snd', { music: this.music, sfx: this.sfx, vol: this.vol, vib: this.vib }); }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
      this.mg = this.ctx.createGain(); this.mg.gain.value = 0.22; this.mg.connect(this.master);
      this.sg = this.ctx.createGain(); this.sg.gain.value = 0.9; this.sg.connect(this.master);
      const len = this.ctx.sampleRate * 0.5, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = b;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.want && !this.timer) this.play(this.want);
  }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; this.save(); }
  toggleMusic(on) { this.music = on; this.save(); if (on) this.want && this.play(this.want); else this._stopLoop(); }
  toggleSfx(on) { this.sfx = on; this.save(); }
  _pause() { if (this.ctx?.state === 'running') this.ctx.suspend(); }
  _resume() { if (this.ctx && this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); }
  // ----- music -----
  play(name) {
    this.want = name; if (!this.ctx || !this.music) return; if (this.song === name && this.timer) return;
    this._stopLoop(); this.song = name; const S = SONGS[name]; this.step = 0; this.next = this.ctx.currentTime + 0.1; const spb = 60 / S.bpm / 2; // eighth note
    this.timer = setInterval(() => { while (this.next < this.ctx.currentTime + 0.25) { this._step(S, this.step, this.next, spb); this.step++; this.next += spb; } }, 60);
  }
  _stopLoop() { clearInterval(this.timer); this.timer = null; this.song = null; }
  stop() { this.want = null; this._stopLoop(); }
  _step(S, i, t, spb) {
    const bar = Math.floor(i / 8) % 8, st = i % 8, ch = Math.floor(bar / 2) % 4;
    const note = S.mel[bar].split(' ')[st]; if (note && note !== '-') this._tone(hz(note), t, spb * 1.8, S.wave, 0.5, this.mg, 0.004, 'lp');
    if (st === 0) { for (const n of S.chords[ch]) this._tone(hz(n), t, spb * 7.5, 'sawtooth', 0.09, this.mg, 0.25, 'lp2'); }
    if (st % 4 === 0) this._tone(hz(S.bass[ch]), t, spb * 3.6, 'sine', 0.9, this.mg, 0.01);
    if (S.kick && st % 2 === 0) this._kick(t);
    if (S.hat && st % 2 === 1) this._noise(t, 0.04, 7000, 0.09, this.mg);
  }
  _tone(f, t, dur, type = 'sine', vol = 0.5, dest = this.sg, atk = 0.005, filt) {
    if (!f) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g; if (filt) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = filt === 'lp2' ? 900 : 3200; o.connect(lp); lp.connect(g); } else o.connect(g);
    out.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  _kick(t) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16); o.connect(g); g.connect(this.mg); o.start(t); o.stop(t + 0.2); }
  _noise(t, dur, freq, vol, dest = this.sg, q = 1) { const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.02); }
  // ----- sfx -----
  _ok() { if (!this.sfx) return false; if (!this.ctx) return false; this._resume(); return true; }
  click() { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(680, t, 0.07, 'sine', 0.35); this._tone(1020, t + 0.03, 0.08, 'sine', 0.25); }
  pop() { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(500, t, 0.09, 'sine', 0.3); this._tone(760, t + 0.04, 0.1, 'triangle', 0.25); }
  roll() { if (!this._ok()) return; const t = this.ctx.currentTime; let at = 0; for (let i = 0; i < 11; i++) { this._noise(t + at, 0.05, 1200 + Math.random() * 2600, 0.5, this.sg, 3); this._tone(180 + Math.random() * 120, t + at, 0.05, 'square', 0.08); at += 0.035 + i * 0.012; } this._tone(150, t + at, 0.12, 'sine', 0.5); this._noise(t + at, 0.08, 800, 0.6); }
  hop(i = 0) { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(520 + i * 22, t, 0.09, 'triangle', 0.42); }
  capture() { if (!this._ok()) return; const t = this.ctx.currentTime, c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.35); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38); o.connect(g); g.connect(this.sg); o.start(t); o.stop(t + 0.4); this._noise(t, 0.2, 1500, 0.5); this.vibrate(60); }
  six() { if (!this._ok()) return; const t = this.ctx.currentTime; ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => this._tone(hz(n), t + i * 0.07, 0.25, 'triangle', 0.4)); }
  home() { if (!this._ok()) return; const t = this.ctx.currentTime; ['G5', 'C6', 'E6', 'G6'].forEach((n, i) => { this._tone(hz(n), t + i * 0.08, 0.5, 'sine', 0.4); this._tone(hz(n) * 2, t + i * 0.08, 0.3, 'sine', 0.12); }); this.vibrate([40, 40, 40]); }
  unlock_() { this.home(); }
  turn() { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(880, t, 0.25, 'sine', 0.35); this._tone(1320, t + 0.09, 0.3, 'sine', 0.22); this.vibrate(35); }
  tick() { if (!this._ok()) return; this._tone(1100, this.ctx.currentTime, 0.04, 'square', 0.12); }
  coin() { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(1318, t, 0.12, 'square', 0.18); this._tone(1760, t + 0.08, 0.35, 'square', 0.18); this._tone(2637, t + 0.08, 0.3, 'sine', 0.12); }
  win() { if (!this._ok()) return; const t = this.ctx.currentTime; [['C5', 0], ['E5', 0.12], ['G5', 0.24], ['C6', 0.36], ['G5', 0.56], ['C6', 0.68], ['E6', 0.8]].forEach(([n, d]) => { this._tone(hz(n), t + d, 0.45, 'triangle', 0.45); this._tone(hz(n) / 2, t + d, 0.45, 'sine', 0.25); }); this.vibrate([80, 40, 80, 40, 160]); }
  lose() { if (!this._ok()) return; const t = this.ctx.currentTime; ['E4', 'D4', 'C4', 'A3'].forEach((n, i) => this._tone(hz(n), t + i * 0.16, 0.4, 'triangle', 0.4)); }
  error() { if (!this._ok()) return; const t = this.ctx.currentTime; this._tone(160, t, 0.18, 'sawtooth', 0.25); this._tone(120, t + 0.1, 0.2, 'sawtooth', 0.25); }
  vibrate(p) { if (this.vib && navigator.vibrate) try { navigator.vibrate(p); } catch {} }
}
export const sound = new Sound();
const unlockOnce = () => { sound.unlock(); };
for (const ev of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(ev, unlockOnce, { passive: true });
