export const fmtRs = n => Number(n || 0).toLocaleString('en-US');
import { h, toast } from './util.js';
import { net } from './net.js';

const MY_NAME = 'MUHAMMAD ABBAS';
const ACCOUNTS = [
  { bank: 'Easypaisa', name: MY_NAME, no: 'PK12TMFB0000000078216847', label: 'IBAN number' },
  { bank: 'Upaisa', name: MY_NAME, no: 'PK85UMBL0000033212961866', label: 'IBAN number' },
];

const noteBox = (title, lines) => {
  const close = () => el.remove();
  const el = h('div', { style: 'position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:10000; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;' },
    h('div', { style: 'background:linear-gradient(180deg,#fff8e1,#ffffff); color:#111; width:100%; max-width:420px; max-height:88%; overflow:auto; border-radius:16px; padding:18px; box-sizing:border-box; text-align:right; direction:rtl; border:3px solid #f5b301; box-shadow:0 10px 30px rgba(0,0,0,0.5);' },
      h('div', { style: 'display:flex; justify-content:space-between; align-items:center; background:#f5b301; margin:-18px -18px 12px; padding:12px 16px; border-radius:13px 13px 0 0;' },
        h('b', { style: 'font-size:19px;' }, '📌 ' + title),
        h('button', { style: 'background:rgba(255,255,255,0.85); border:0; width:34px; height:34px; border-radius:50%; font-size:18px;', onclick: close }, '✕')),
      lines.map(t => h('p', { style: 'font-size:15px; line-height:1.7; margin:10px 0;' }, t)),
      h('button', { class: 'btn gold', style: 'width:100%; margin-top:10px; padding:14px; font-size:16px;', onclick: close }, 'OK, samajh gaya')));
  document.body.append(el);
};

const depositNote = () => {
  if (localStorage.getItem('depNoteDone')) return;
  noteBox('پیسے لگانے کا طریقہ', [
    '۱۔ پہلے اپنی ایزی پیسہ یا جاز کیش ایپ کھولو۔',
    '۲۔ اس میں "Send Money" یا "Bank Transfer" والا بٹن دباؤ۔ سیدھا موبائل نمبر پر پیسے مت بھیجنا۔',
    '۳۔ بینک کی فہرست میں سے وہ بینک چنو جس پر پیسے بھیجنے ہیں۔ ایزی پیسہ کے لیے Telenor Microfinance Bank، یوپیسہ کے لیے U Microfinance Bank۔',
    '۴۔ یہاں دیے گئے IBAN نمبر کو Copy بٹن سے کاپی کرو اور وہاں پیسٹ کر دو۔ ہاتھ سے لکھنے سے غلطی ہو سکتی ہے۔',
    '۵۔ نام MUHAMMAD ABBAS آنا چاہیے۔ نام ملا کر پھر پیسے بھیجو۔',
    '۶۔ پیسے بھیجنے کے بعد جو اسکرین آئے، اس کا اسکرین شاٹ لو۔ اسکرین شاٹ میں رقم، تاریخ اور Transaction ID صاف نظر آنا چاہیے۔',
    '۷۔ پھر واپس گیم میں آؤ، رقم لکھو، Transaction ID لکھو، اپنا نام اور نمبر لکھو، اسکرین شاٹ لگاؤ اور Submit دباؤ۔',
    'نوٹ: کم سے کم ڈپازٹ 100 روپے ہے۔ غلط نمبر پر بھیجے گئے پیسے واپس نہیں ملیں گے، اس لیے نام لازمی ملانا۔',
  ]);
};

const withdrawNote = () => {
  if (localStorage.getItem('wdNoteDone')) return;
  noteBox('پیسے نکالنے کا طریقہ', [
    '۱۔ کم سے کم 200 کوائنز نکال سکتے ہو۔',
    '۲۔ پہلے وہ اکاؤنٹ چنو جس پر پیسے چاہئیں: ایزی پیسہ، جاز کیش یا یوپیسہ۔',
    '۳۔ اپنا صحیح والا نمبر لکھو، جس پر تمہارا اکاؤنٹ بنا ہوا ہے۔',
    '۴۔ اپنا پورا نام بھی لکھو، جو اکاؤنٹ پر لکھا ہے۔ نام غلط ہوا تو پیسے رک سکتے ہیں۔',
    '۵۔ ڈپازٹ کے بعد پہلے گیم کھیلنی پڑتی ہے۔ جتنی گیم باقی ہوگی، وہ والیٹ میں نظر آئے گی۔ وہ پوری ہونے پر ہی پیسے نکل سکیں گے۔',
    '۶۔ رقم لکھ کر Submit دباؤ۔ رقم تمہارے بیلنس سے کٹ جائے گی اور درخواست ایڈمن کے پاس چلی جائے گی۔',
    '۷۔ ایڈمن چیک کر کے پیسے بھیج دے گا۔ تھوڑا وقت لگ سکتا ہے، بار بار درخواست مت بھیجنا۔',
    'نوٹ: غلط نمبر لکھا تو پیسے کسی اور کو چلے جائیں گے اور واپس نہیں ملیں گے۔ Submit سے پہلے نمبر دوبارہ پڑھ لینا۔',
  ]);
};

const shotPicker = (onShot) => {
  const preview = h('img', { style: 'display:none; width:100%; border-radius:10px; margin-top:8px;' });
  const file = h('input', { class: 'fld', type: 'file', accept: 'image/*' });
  file.onchange = () => {
    const f = file.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 700 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const shot = c.toDataURL('image/jpeg', 0.55);
      preview.src = shot; preview.style.display = 'block'; toast('Screenshot lag gaya ✓', 'ok');
      onShot(shot);
    };
    img.src = URL.createObjectURL(f);
  };
  return [file, preview];
};

export function openWallet(me, onClose) {
  me = me || net.me || { coins: 0 };
  const close = () => { el.remove(); onClose && onClose(); };
  const balEl = h('h1', { style: 'margin:6px 0; font-size:32px;' }, '🪙 ' + fmtRs(me.coins || me.balance || 0));
  const wagerEl = h('p', { style: 'font-size:13px; margin:6px 0 0; color:#f5b301; font-weight:bold;' }, '');
  const bonusBox = h('div', {});
  const el = h('div', { class: 'screen', style: 'position:fixed; top:0; left:50%; transform:translateX(-50%); width:100%; max-width:480px; height:100%; background:var(--bg,#0f1226); z-index:9999; overflow:auto; padding:14px; box-sizing:border-box;' },
    h('div', { class: 'topbar' }, h('button', { class: 'iconbtn', onclick: close }, '←'), h('b', {}, 'Wallet'), h('span', {}, '')),
    h('div', { class: 'card c' },
      h('p', { style: 'opacity:0.7; margin:0;' }, 'Your Balance'),
      balEl,
      h('p', { style: 'font-size:12px; opacity:0.7; margin:0;' }, '1 Coin = 1 PKR'),
      wagerEl),
    bonusBox,
    h('div', { style: 'display:flex; gap:10px; margin:10px 0;' },
      h('button', { class: 'btn gold', style: 'flex:1;', onclick: () => showDeposit() }, 'Deposit'),
      h('button', { class: 'btn', style: 'flex:1;', onclick: () => showWithdraw() }, 'Withdraw')),
    h('div', { id: 'walletBox' }));
  document.getElementById('app').append(el);

  const lab = t => h('p', { style: 'text-align:left; font-size:13px; margin:10px 0 4px;' }, t);

  function drawTop() {
    balEl.textContent = '🪙 ' + fmtRs(me.coins || me.balance || 0);
    const left = Number(me.wagerLeft || 0);
    wagerEl.textContent = left > 0 ? '🎲 Withdraw se pehle Rs. ' + fmtRs(left) + ' ki game aur khelni hai' : '';
    drawBonus();
  }

  function drawBonus() {
    bonusBox.innerHTML = '';
    const b = me.bonus || {};
    if (b.claimed) {
      bonusBox.append(h('div', { class: 'card c', style: 'margin:10px 0; border:2px solid #2ecc71;' },
        h('b', {}, '🎁 Level 5 Bonus mil chuka hai ✓'),
        h('p', { style: 'font-size:13px; opacity:0.85; margin:6px 0 0;' }, '100 rupay bonus tumhare wallet me dala ja chuka hai.')));
      return;
    }
    if (b.pending) {
      bonusBox.append(h('div', { class: 'card c', style: 'margin:10px 0; border:2px solid #f5b301;' },
        h('b', {}, '🎁 Level 5 Bonus ki request chali gayi hai ⏳'),
        h('p', { style: 'font-size:13px; opacity:0.85; margin:6px 0 0;' }, 'Admin check kar ke 100 rupay tumhare wallet me dal dega.')));
      return;
    }
    if ((me.level || 1) < 5) {
      bonusBox.append(h('div', { class: 'card c', style: 'margin:10px 0; border:2px solid #f5b301;' },
        h('b', { style: 'font-size:17px;' }, '🎁 Level 5 karo, 100 rupay Bonus pao!'),
        h('p', { style: 'font-size:13px; opacity:0.85; margin:6px 0 0;' },
          'Tum abhi Level ' + (me.level || 1) + ' par ho. Paisay wali game jeetne se XP barhti hai. Level 5 hote hi 100 rupay bonus milega.')));
      return;
    }
    let shot = '';
    const [file, preview] = shotPicker(s => { shot = s; });
    bonusBox.append(h('div', { class: 'card c', style: 'margin:10px 0; border:2px solid #2ecc71;' },
      h('b', { style: 'font-size:17px;' }, '🎉 Level 5 ho gaya! 100 rupay Bonus lo'),
      h('p', { style: 'font-size:13px; opacity:0.85; margin:6px 0 0;' }, 'Apna number likho aur Level 5 ka screenshot lagao. Admin OK karega to 100 rupay wallet me aa jayenge.'),
      lab('Tumhara number'),
      h('input', { class: 'fld', id: 'bonusPhone', placeholder: 'e.g. 03001234567', inputmode: 'tel' }),
      lab('Level ka screenshot lagao (lazmi hai)'),
      file, preview,
      h('button', { class: 'btn gold', style: 'width:100%; margin-top:14px;', onclick: async e => {
        const phone = document.getElementById('bonusPhone').value.trim();
        if (!phone) return toast('Apna number likho', 'err');
        if (!shot) return toast('Screenshot lagana lazmi hai', 'err');
        e.currentTarget.disabled = true;
        try {
          const r = await net.api('/api/bonus/claim', { method: 'POST', body: { phone, shot } });
          if (r.me) { me = r.me; net.setMe(r.me); }
          toast('Bonus ki request chali gayi ✓', 'ok');
          drawTop();
        } catch (err) { toast(err.message || 'Request nahi gayi, dobara try karo', 'err'); }
        e.currentTarget.disabled = false;
      } }, '100 Rupay Bonus Maango')));
  }

  net.api('/api/me').then(r => { if (r.me) { me = r.me; net.setMe(r.me); drawTop(); } }).catch(() => {});
  drawTop();

  function showDeposit() {
    depositNote();
    const box = document.getElementById('walletBox'); if (!box) return;
    let shot = '';
    const [file, preview] = shotPicker(s => { shot = s; });
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Deposit Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'In do account me se kisi aik par IBAN se paisay bhejo. Kam se kam deposit 100 hai:'),
        ACCOUNTS.map(a => h('div', { class: 'card', style: 'background:rgba(255,255,255,0.06); margin:10px 0; text-align:left;' },
          h('b', { style: 'font-size:16px;' }, a.bank),
          h('div', { style: 'font-size:13px; opacity:0.85;' }, a.name),
          h('div', { style: 'font-size:12px; opacity:0.7; margin-top:6px;' }, a.label),
          h('div', { style: 'display:flex; align-items:center; gap:6px;' },
            h('p', { style: 'margin:0; font-weight:bold; font-size:13px; word-break:break-all; flex:1;' }, a.no),
            h('button', { class: 'btn', style: 'padding:6px 10px; font-size:12px; min-width:auto;', onclick: () => { navigator.clipboard.writeText(a.no); toast(a.bank + ' copy ho gaya ✓', 'ok'); } }, '📋 Copy')))),
        lab('Kis account par paisay bheje hain?'),
        h('select', { class: 'fld', id: 'depBank' }, ACCOUNTS.map(a => h('option', { value: a.bank }, a.bank))),
        lab('Amount (PKR)'),
        h('input', { class: 'fld', id: 'depAmount', type: 'number', placeholder: 'e.g. 500', inputmode: 'numeric' }),
        lab('Transaction ID / Reference'),
        h('input', { class: 'fld', id: 'depTx', placeholder: 'e.g. 123456789' }),
        lab('Tumhara naam (jis account se bheje)'),
        h('input', { class: 'fld', id: 'depSender', placeholder: 'e.g. Muhammad Ali' }),
        lab('Tumhara number (jis se bheje)'),
        h('input', { class: 'fld', id: 'depPhone', placeholder: 'e.g. 03001234567', inputmode: 'tel' }),
        lab('Screenshot lagao (lazmi hai)'),
        file, preview,
        h('button', { class: 'btn gold', style: 'width:100%; margin-top:14px;', onclick: async e => {
          const amount = Number(document.getElementById('depAmount').value);
          const txid = document.getElementById('depTx').value.trim();
          const sender = document.getElementById('depSender').value.trim();
          const senderPhone = document.getElementById('depPhone').value.trim();
          const bank = document.getElementById('depBank').value;
          if (!amount || amount < 100) return toast('Kam se kam 100 ka deposit hota hai', 'err');
          if (!txid) return toast('Transaction ID likho', 'err');
          if (!sender || !senderPhone) return toast('Apna naam aur number likho', 'err');
          if (!shot) return toast('Screenshot lagana lazmi hai', 'err');
          e.currentTarget.disabled = true;
          try {
            await net.api('/api/wallet/deposit-request', { method: 'POST', body: { amount, txid, sender, senderPhone, bank, shot } });
            localStorage.setItem('depNoteDone', '1');
            toast('Deposit request chali gayi ✓ Admin check kar ke balance de dega', 'ok');
            showHistory();
          } catch (err) { toast(err.message || 'Request nahi gayi, dobara try karo', 'err'); }
          e.currentTarget.disabled = false;
        } }, 'Submit Deposit Request')),
      h('div', { id: 'historyBox' }));
    showHistory();
  }

  function showWithdraw() {
    withdrawNote();
    const box = document.getElementById('walletBox'); if (!box) return;
    const left = Number(me.wagerLeft || 0);
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Withdraw Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'Kam se kam withdraw: 200 Coins'),
        left > 0 ? h('p', { style: 'font-size:14px; color:#f5b301; font-weight:bold;' },
          '🎲 Pehle Rs. ' + fmtRs(left) + ' ki game aur khelni hai, phir withdraw khulega.') : null,
        lab('Amount (Coins)'),
        h('input', { class: 'fld', id: 'wdAmount', type: 'number', placeholder: 'e.g. 500', inputmode: 'numeric' }),
        lab('Kis account par paisay chahiye?'),
        h('select', { class: 'fld', id: 'wdMethod' },
          h('option', { value: 'Easypaisa' }, 'Easypaisa'),
          h('option', { value: 'JazzCash' }, 'JazzCash'),
          h('option', { value: 'Upaisa' }, 'Upaisa'),
          h('option', { value: 'Bank' }, 'Bank IBAN')),
        lab('Tumhara account number / IBAN'),
        h('input', { class: 'fld', id: 'wdAccount', placeholder: 'e.g. 03001234567' }),
        lab('Account par likha hua naam'),
        h('input', { class: 'fld', id: 'wdName', placeholder: 'e.g. Muhammad Ali' }),
        h('button', { class: 'btn gold', style: 'width:100%; margin-top:14px;', onclick: async e => {
          const amount = Number(document.getElementById('wdAmount').value);
          const method = document.getElementById('wdMethod').value;
          const account = document.getElementById('wdAccount').value.trim();
          const name = document.getElementById('wdName').value.trim();
          if (Number(me.wagerLeft || 0) > 0) return toast('Pehle Rs. ' + fmtRs(me.wagerLeft) + ' ki game aur khelo, phir withdraw hoga', 'err');
          if (!amount || amount < 200) return toast('Kam se kam 200 nikaal sakte ho', 'err');
          if (amount > (me.coins || me.balance || 0)) return toast('Balance kam hai', 'err');
          if (!account || !name) return toast('Number aur naam dono likho', 'err');
          e.currentTarget.disabled = true;
          try {
            await net.api('/api/wallet/withdraw-request', { method: 'POST', body: { amount, method, account: account + ' (' + name + ')' } });
            localStorage.setItem('wdNoteDone', '1');
            toast('Withdraw request chali gayi ✓', 'ok');
            showHistory();
          } catch (err) { toast(err.message || 'Request nahi gayi, dobara try karo', 'err'); }
          e.currentTarget.disabled = false;
        } }, 'Submit Withdraw Request')),
      h('div', { id: 'historyBox' }));
    showHistory();
  }

  async function showHistory() {
    const hb = document.getElementById('historyBox'); if (!hb) return;
    hb.innerHTML = 'Loading history...';
    try {
      const r = await net.api('/api/wallet/history');
      if (!r.list || !r.list.length) { hb.innerHTML = '<div class="card c" style="margin-top:10px;">No history yet</div>'; return; }
      hb.innerHTML = '';
      hb.append(h('h3', { style: 'margin-top:14px;' }, 'History'));
      for (const it of r.list) {
        hb.append(h('div', { class: 'card', style: 'display:flex; justify-content:space-between; align-items:center; text-align:left; margin:6px 0;' },
          h('div', {}, h('b', {}, (it.type === 'deposit' ? '⬆️ Deposit ' : it.type === 'bonus' ? '🎁 Level 5 Bonus ' : '⬇️ Withdraw ') + fmtRs(it.amount)), h('p', { style: 'font-size:11px; opacity:0.6; margin:2px 0;' }, new Date(it.createdAt || Date.now()).toLocaleString())),
          h('b', { style: `color:${it.status === 'approved' ? '#2ecc71' : it.status === 'rejected' ? '#e74c3c' : '#f1c40f'}; font-size:12px;` }, (it.status || 'pending').toUpperCase())));
      }
    } catch (e) { hb.innerHTML = '<div class="card c" style="margin-top:10px;">No history yet</div>'; }
  }

  showDeposit();
}