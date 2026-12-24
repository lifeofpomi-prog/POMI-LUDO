export const fmtRs = n => Number(n || 0).toLocaleString('en-US');
import { h, toast } from './util.js';
import { net } from './net.js';

const MY_NAME = 'MUHAMMAD ABBAS';
const ACCOUNTS = [
  { bank: 'Easypaisa', name: MY_NAME, no: 'PK12TMFB0000000078216847', label: 'IBAN number' },
  { bank: 'Upaisa', name: MY_NAME, no: 'PK85UMBL0000033212961866', label: 'IBAN number' },
  { bank: 'Nayapay', name: MY_NAME, no: 'pomi.1@nayapay', label: 'Raast ID' },
];

const noteBox = (title, lines) => {
  const close = () => el.remove();
  const el = h('div', { style: 'position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:10000; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;' },
    h('div', { style: 'background:#fff; color:#111; width:100%; max-width:420px; max-height:88%; overflow:auto; border-radius:16px; padding:18px; box-sizing:border-box; text-align:left;' },
      h('div', { style: 'display:flex; justify-content:space-between; align-items:center;' },
        h('b', { style: 'font-size:18px;' }, title),
        h('button', { style: 'background:#eee; border:0; width:34px; height:34px; border-radius:50%; font-size:18px;', onclick: close }, '✕')),
      lines.map(t => h('p', { style: 'font-size:15px; line-height:1.55; margin:10px 0;' }, t)),
      h('button', { class: 'btn gold', style: 'width:100%; margin-top:10px; padding:14px; font-size:16px;', onclick: close }, 'OK, samajh gaya')));
  document.body.append(el);
};

const depositNote = () => noteBox('Paisay kaisay bhejne hain', [
  '1. Pehle apna Easypaisa ya JazzCash app kholo.',
  '2. Us me "Send Money" ya "Bank Transfer" wala button dabao. Direct mobile number par paisay mat bhejna.',
  '3. Bank ki list me se wo bank chuno jis par paisay bhejne hain. Easypaisa ke liye Telenor Microfinance Bank, Upaisa ke liye U Microfinance Bank.',
  '4. Yahan diye gaye IBAN number ko Copy button se copy karo aur wahan paste kar do. Haath se likhne se ghalti ho sakti hai.',
  '5. Naam MUHAMMAD ABBAS aana chahiye. Naam mila kar phir paisay bhejo.',
  '6. Nayapay par bhejna hai to Raast wala option chuno aur ye ID likho: pomi.1@nayapay',
  '7. Paisay bhejne ke baad jo screen aaye, us ka screenshot lo. Screenshot me rakam, tareekh aur Transaction ID saaf nazar aana chahiye.',
  '8. Phir wapas game me aao, rakam likho, Transaction ID likho, apna naam aur number likho, screenshot lagao aur Submit dabao.',
  'Note: Ghalat number par bheje gaye paisay wapas nahi milenge, is liye naam lazmi milana.',
]);

const withdrawNote = () => noteBox('Paisay kaisay nikalne hain', [
  '1. Kam se kam 200 coins nikaal sakte ho.',
  '2. Pehle wo account chuno jis par paisay chahiye: Easypaisa, JazzCash, Upaisa ya Nayapay.',
  '3. Apna sahi wala number likho, jis par tumhara account bana hua hai.',
  '4. Apna poora naam bhi likho, jo account par likha hai. Naam ghalat hua to paisay ruk sakte hain.',
  '5. Rakam likh kar Submit dabao. Rakam tumhare balance se kat jayegi aur request admin ke paas chali jayegi.',
  '6. Admin check kar ke paisay bhej dega. Thora waqt lag sakta hai, bar bar request mat bhejna.',
  'Note: Ghalat number likha to paisay kisi aur ko chale jayenge aur wapas nahi milenge. Submit se pehle number dobara parh lena.',
]);

export function openWallet(me, onClose) {
  me = me || net.me || { coins: 0 };
  const close = () => { el.remove(); onClose && onClose(); };
  const el = h('div', { class: 'screen', style: 'position:fixed; top:0; left:50%; transform:translateX(-50%); width:100%; max-width:480px; height:100%; background:var(--bg,#0f1226); z-index:9999; overflow:auto; padding:14px; box-sizing:border-box;' },
    h('div', { class: 'topbar' }, h('button', { class: 'iconbtn', onclick: close }, '←'), h('b', {}, 'Wallet'), h('span', {}, '')),
    h('div', { class: 'card c' },
      h('p', { style: 'opacity:0.7; margin:0;' }, 'Your Balance'),
      h('h1', { style: 'margin:6px 0; font-size:32px;' }, '🪙 ' + fmtRs(me.coins || me.balance || 0)),
      h('p', { style: 'font-size:12px; opacity:0.7; margin:0;' }, '1 Coin = 1 PKR')),
    h('div', { style: 'display:flex; gap:10px; margin:10px 0;' },
      h('button', { class: 'btn gold', style: 'flex:1;', onclick: () => showDeposit() }, 'Deposit'),
      h('button', { class: 'btn', style: 'flex:1;', onclick: () => showWithdraw() }, 'Withdraw')),
    h('div', { id: 'walletBox' }));
  document.getElementById('app').append(el);
  showDeposit();

  const lab = t => h('p', { style: 'text-align:left; font-size:13px; margin:10px 0 4px;' }, t);

  function showDeposit() {
    depositNote();
    const box = document.getElementById('walletBox'); if (!box) return;
    let shot = '';
    const preview = h('img', { style: 'display:none; width:100%; border-radius:10px; margin-top:8px;' });
    const file = h('input', { class: 'fld', type: 'file', accept: 'image/*' });
    file.onchange = () => {
      const f = file.files[0]; if (!f) return;
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        shot = c.toDataURL('image/jpeg', 0.7);
        preview.src = shot; preview.style.display = 'block'; toast('Screenshot lag gaya ✓', 'ok');
      };
      img.src = URL.createObjectURL(f);
    };
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Deposit Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'In teen account me se kisi aik par IBAN se paisay bhejo:'),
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
          if (!amount || amount < 50) return toast('Kam se kam 50 ka deposit hota hai', 'err');
          if (!txid) return toast('Transaction ID likho', 'err');
          if (!sender || !senderPhone) return toast('Apna naam aur number likho', 'err');
          if (!shot) return toast('Screenshot lagana lazmi hai', 'err');
          e.currentTarget.disabled = true;
          try {
            await net.api('/api/wallet/deposit-request', { method: 'POST', body: { amount, txid, sender, senderPhone, bank, shot } });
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
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Withdraw Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'Kam se kam withdraw: 200 Coins'),
        lab('Amount (Coins)'),
        h('input', { class: 'fld', id: 'wdAmount', type: 'number', placeholder: 'e.g. 500', inputmode: 'numeric' }),
        lab('Kis account par paisay chahiye?'),
        h('select', { class: 'fld', id: 'wdMethod' },
          h('option', { value: 'Easypaisa' }, 'Easypaisa'),
          h('option', { value: 'JazzCash' }, 'JazzCash'),
          h('option', { value: 'Upaisa' }, 'Upaisa'),
          h('option', { value: 'Nayapay' }, 'Nayapay'),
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
          if (!amount || amount < 200) return toast('Kam se kam 200 nikaal sakte ho', 'err');
          if (amount > (me.coins || me.balance || 0)) return toast('Balance kam hai', 'err');
          if (!account || !name) return toast('Number aur naam dono likho', 'err');
          e.currentTarget.disabled = true;
          try {
            await net.api('/api/wallet/withdraw-request', { method: 'POST', body: { amount, method, account: account + ' (' + name + ')' } });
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
          h('div', {}, h('b', {}, (it.type === 'deposit' ? '⬆️ Deposit ' : '⬇️ Withdraw ') + fmtRs(it.amount)), h('p', { style: 'font-size:11px; opacity:0.6; margin:2px 0;' }, new Date(it.createdAt || Date.now()).toLocaleString())),
          h('b', { style: `color:${it.status === 'approved' ? '#2ecc71' : it.status === 'rejected' ? '#e74c3c' : '#f1c40f'}; font-size:12px;` }, (it.status || 'pending').toUpperCase())));
      }
    } catch (e) { hb.innerHTML = '<div class="card c" style="margin-top:10px;">No history yet</div>'; }
  }
}