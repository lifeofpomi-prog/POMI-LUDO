export const fmtRs = n => Number(n || 0).toLocaleString('en-US');
import { h, toast } from './util.js';
import { net } from './net.js';

const MY_NAME = "MUHAMMAD ABBAS";
const MY_IBAN = "PK12TMFB0000000078216847";

export function openWallet(me, onClose) {
  me = me || net.me || { coins: 0 };
  if (!me) me = { coins: 0 };

  const close = () => { el.remove(); onClose && onClose(); };

  const el = h('div', { class: 'screen', style: 'position:fixed; top:0; left:50%; transform:translateX(-50%); width:100%; max-width:480px; height:100%; background:var(--bg,#0f1226); z-index:9999; overflow:auto; padding:14px; box-sizing:border-box;' },
    h('div', { class: 'topbar' },
      h('button', { class: 'iconbtn', onclick: close }, '←'),
      h('b', {}, 'Wallet'),
      h('span', {}, '')
    ),
    h('div', { class: 'card c' },
      h('p', { style: 'opacity:0.7; margin:0;' }, 'Your Balance'),
      h('h1', { style: 'margin:6px 0; font-size:32px;' }, '🪙 ' + (me.coins || me.balance || 0)),
      h('p', { style: 'font-size:12px; opacity:0.7; margin:0;' }, '1 Coin = 1 PKR')
    ),
    h('div', { style: 'display:flex; gap:10px; margin:10px 0;' },
      h('button', { class: 'btn gold', style: 'flex:1;', onclick: () => showDeposit() }, 'Deposit'),
      h('button', { class: 'btn', style: 'flex:1;', onclick: () => showWithdraw() }, 'Withdraw')
    ),
    h('div', { id: 'walletBox' })
  );

  document.getElementById('app').append(el);
  showDeposit();

  function showDeposit() {
    const box = document.getElementById('walletBox');
    if (!box) return;
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Deposit Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'Send money to below account, then enter details:'),
        h('div', { class: 'card', style: 'background:rgba(255,255,255,0.06); margin:10px 0;' },
          h('b', { style: 'font-size:16px;' }, MY_NAME),
          h('div', { style: 'display:flex; align-items:center; justify-content:center; gap:6px; margin-top:8px;' },
            h('p', { style: 'margin:0; font-weight:bold; letter-spacing:0.5px; font-size:14px;' }, MY_IBAN),
            h('button', { class: 'btn', style: 'padding:4px 8px; font-size:12px; min-width:auto; line-height:1;', onclick: () => { navigator.clipboard.writeText(MY_IBAN); toast('IBAN Copied ✓', 'ok'); } }, '📋 Copy')
          )
        ),
        h('p', { style: 'text-align:left; font-size:13px; margin:4px 0;' }, 'Amount (PKR)'),
        h('input', { class: 'fld', id: 'depAmount', type: 'number', placeholder: 'e.g. 500', inputmode: 'numeric' }),
        h('p', { style: 'text-align:left; font-size:13px; margin:8px 0 4px;' }, 'Transaction ID / Reference'),
        h('input', { class: 'fld', id: 'depTx', placeholder: 'e.g. 123456789' }),
        h('p', { style: 'text-align:left; font-size:13px; margin:8px 0 4px;' }, 'Your Account Name / Number (Sender)'),
        h('input', { class: 'fld', id: 'depSender', placeholder: 'e.g. Muhammad Ali - 03001234567' }),
        h('button', { class: 'btn gold', style: 'width:100%; margin-top:12px;', onclick: async () => {
          const amount = Number(document.getElementById('depAmount').value);
          const txid = document.getElementById('depTx').value.trim();
          const sender = document.getElementById('depSender').value.trim();
          if (!amount || amount < 50) return toast('Minimum deposit is 50', 'err');
          if (!txid) return toast('Please enter Transaction ID', 'err');
          if (!sender) return toast('Please enter Sender details', 'err');
          try {
            const r = await net.api('/api/wallet/deposit-request', { method: 'POST', body: { amount, txid, sender } });
            if (r && r.error) return toast(r.error, 'err');
          } catch (e) {}
          toast('Deposit Request Sent ✓ Admin will approve', 'ok');
          showHistory();
        } }, 'Submit Deposit Request')
      ),
      h('div', { id: 'historyBox' })
    );
    showHistory();
  }

  function showWithdraw() {
    const box = document.getElementById('walletBox');
    if (!box) return;
    box.innerHTML = '';
    box.append(
      h('div', { class: 'card c' },
        h('h3', {}, 'Withdraw Coins'),
        h('p', { style: 'font-size:13px; opacity:0.8;' }, 'Minimum withdraw: 200 Coins'),
        h('p', { style: 'text-align:left; font-size:13px; margin:4px 0;' }, 'Amount (Coins)'),
        h('input', { class: 'fld', id: 'wdAmount', type: 'number', placeholder: 'e.g. 500', inputmode: 'numeric' }),
        h('p', { style: 'text-align:left; font-size:13px; margin:8px 0 4px;' }, 'Payment Method'),
        h('select', { class: 'fld', id: 'wdMethod' },
          h('option', { value: 'EasyPaisa' }, 'EasyPaisa'),
          h('option', { value: 'JazzCash' }, 'JazzCash'),
          h('option', { value: 'Bank' }, 'Bank Transfer')
        ),
        h('p', { style: 'text-align:left; font-size:13px; margin:8px 0 4px;' }, 'Your Account Number / IBAN'),
        h('input', { class: 'fld', id: 'wdAccount', placeholder: 'e.g. 03001234567' }),
        h('button', { class: 'btn gold', style: 'width:100%; margin-top:12px;', onclick: async () => {
          const amount = Number(document.getElementById('wdAmount').value);
          const method = document.getElementById('wdMethod').value;
          const account = document.getElementById('wdAccount').value.trim();
          if (!amount || amount < 200) return toast('Minimum withdraw is 200', 'err');
          if (amount > (me.coins || me.balance || 0)) return toast('Not enough coins', 'err');
          if (!account) return toast('Please enter account number', 'err');
          try {
            const r = await net.api('/api/wallet/withdraw-request', { method: 'POST', body: { amount, method, account } });
            if (r && r.error) return toast(r.error, 'err');
          } catch (e) {}
          toast('Withdraw Request Sent ✓', 'ok');
          showHistory();
        } }, 'Submit Withdraw Request')
      ),
      h('div', { id: 'historyBox' })
    );
    showHistory();
  }

  async function showHistory() {
    const hb = document.getElementById('historyBox');
    if (!hb) return;
    hb.innerHTML = 'Loading history...';
    try {
      const r = await net.api('/api/wallet/history');
      if (!r.list || !r.list.length) { hb.innerHTML = '<div class="card c" style="margin-top:10px;">No history yet</div>'; return; }
      hb.innerHTML = '';
      hb.append(h('h3', { style: 'margin-top:14px;' }, 'History'));
      for (const it of r.list) {
        hb.append(h('div', { class: 'card', style: 'display:flex; justify-content:space-between; align-items:center; text-align:left; margin:6px 0;' },
          h('div', {}, h('b', {}, (it.type === 'deposit' ? '⬆️ Deposit ' : '⬇️ Withdraw ') + it.amount), h('p', { style: 'font-size:11px; opacity:0.6; margin:2px 0;' }, new Date(it.createdAt || Date.now()).toLocaleString())),
          h('b', { style: `color:${it.status === 'approved' ? '#2ecc71' : it.status === 'rejected' ? '#e74c3c' : '#f1c40f'}; font-size:12px;` }, (it.status || 'pending').toUpperCase())
        ));
      }
    } catch (e) { hb.innerHTML = '<div class="card c" style="margin-top:10px;">No history yet</div>'; }
  }
}