import { h } from './util.js';
import { sound } from './audio.js';
export const app = {
  root: null, cleanups: [], name: '', go: {},
  set(node, name, cleanups = [], music = 'menu') {
    this.cleanups.forEach(f => { try { f(); } catch {} }); this.cleanups = cleanups; this.name = name;
    this.root.replaceChildren(node); sound.play(music);
  },
};
