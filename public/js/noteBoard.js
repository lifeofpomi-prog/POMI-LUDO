// Game Note - Hardcoded, game khulte hi sirf aik baar dikhega
import { h } from './util.js';

const GAME_NOTE = `ضروری نوٹس:

یہ گیم صرف تفریح کے لیے ہے۔

پاکستان کے قانون کے مطابق، یہ گیم صرف 18 سال سے اوپر والوں کے لیے ہے۔

ہر کھلاڑی اپنے فیصلے کا خود ذمہ دار ہوگا۔ اپنی مرضی سے، اپنی ذمہ داری پر کھیلیں۔

کوئی بھی کھلاڑی قانون کے خلاف کوئی کام کرے گا تو اس کا ذمہ دار وہ خود ہوگا، گیم اونر ذمہ دار نہیں ہوگا۔

ذمہ داری سے کھیلیں، اپنی حد میں کھیلیں۔`;

let shown = false;

export function showGameNote() {
  if (shown) return;
  shown = true;
  const el = h('div', { class: 'modal-bg', style: 'z-index:10001;' },
    h('div', { class: 'modal c', style: 'position:relative;' },
      h('button', { style: 'position:absolute; top:8px; right:12px; background:none; border:none; font-size:24px; cursor:pointer; z-index:10;', onclick: () => el.remove() }, '✕'),
      h('h2', {}, '📢 ضروری نوٹس'),
      h('p', { style: 'white-space:pre-wrap; text-align:right; direction:rtl; font-size:16px; line-height:1.8;' }, GAME_NOTE),
      h('button', { class: 'btn gold', style: 'display:block; margin:16px auto 0; padding:10px 40px;', onclick: () => el.remove() }, 'OK, سمجھ گیا')
    )
  );
  document.body.append(el);
}