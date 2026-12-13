/* Staff console: accounts. Fund balances, ledger (income / expense / transfers / corrections), shift posting, settings.
   A single-entry ledger with separate funds. Restricted funds (zakat, fitrana) cannot be moved or used for purchases.
   Entries are never edited or deleted: a mistake is corrected by a visible reversal. */
import { t, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, toast, modal, blobUrl, fmtDate, fmtNum, pkr, debounce } from './util.js';

const A = (m, u, b) => api(m, u, b, 'admin');
const fundName = f => f ? (getLang() === 'ur' ? (f.nameUr || f.nameEn) : f.nameEn) : '';

export function accountsPages({ has, errMsg }) {
  const fail = e => toast(errMsg(e), 'bad');
  const empty = n => html`<tr><td colspan="${n}" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;
  const today = () => new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
  const catOpts = (l, sel) => l.map(c => html`<option value="${c}" ${c === sel ? 'selected' : ''}>${t('cat.' + c)}</option>`);
  const fundOpts = (funds, sel) => funds.map(f => html`<option value="${f.key}" ${f.key === sel ? 'selected' : ''}>${fundName(f)}${f.restricted ? ' 🔒' : ''}</option>`);

  /* ---------------- summary ---------------- */
  async function accounts(am) {
    const q = new URLSearchParams(location.hash.split('?')[1] || ''); const m0 = today().slice(0, 7);
    const from = q.get('from') || m0 + '-01', to = q.get('to') || today();
    const [s, st] = await Promise.all([A('GET', `/api/admin/accounts/summary?from=${from}&to=${to}`), A('GET', '/api/admin/accounts/settings').catch(() => null)]);
    const total = s.funds.reduce((a, f) => a + (s.balances[f.key] || 0), 0);
    const catRows = k => Object.entries(s.period.cat[k]).sort((a, b) => b[1] - a[1]).map(([c, v]) => html`<tr><td>${t('cat.' + c)}</td><td class="num">${fmtNum(v)}</td></tr>`);
    mount(am, html`<div class="atop"><h1>${t('adm.accounts')}</h1>${s.lockedUntil ? html`<span class="badge b-info">🔒 ${t('acc.locked', { d: s.lockedUntil })}</span>` : ''}</div>
      <div class="banner info small">${t('acc.rules')}</div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">${s.funds.map(f => html`<div class="kpi"><div class="num">${fmtNum(s.balances[f.key] || 0)}</div><small>${fundName(f)}${f.restricted ? ' 🔒' : ''}</small></div>`)}
        <div class="kpi"><div class="num">${fmtNum(total)}</div><small>${t('acc.total')}</small></div></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));margin-top:1rem"><a class="kpi ${s.payables > 0 ? 'warn' : ''}" href="#/admin/payables"><div class="num">${fmtNum(s.payables)}</div><small>${t('pay.owed')}</small></a>
        <div class="kpi"><div class="num">${fmtNum(s.stockValue)}</div><small>${t('acc.stockvalue')}</small></div>
        <a class="kpi ${s.pendingPo ? 'warn' : ''}" href="#/admin/purchases?status=pending_approval"><div class="num">${s.pendingPo}</div><small>${t('acc.pendingpo')}</small></a><a class="kpi" href="#/admin/purchases"><div class="num">${s.openPo}</div><small>${t('acc.openpo')}</small></a></div>
      <div class="filters" style="margin-top:1.2rem"><label>${t('led.from')} <input type="date" id="af" value="${from}" dir="ltr"></label><label>${t('led.to')} <input type="date" id="at" value="${to}" dir="ltr"></label></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
        <div class="box"><h3>${t('led.income')}: ${pkr(s.period.income)}</h3><table class="t"><tbody>${catRows('income')}</tbody></table></div>
        <div class="box"><h3>${t('led.expense')}: ${pkr(s.period.expense)}</h3><table class="t"><tbody>${catRows('expense')}</tbody></table></div></div>
      ${s.unposted.length && s.canWrite ? html`<div class="box" style="margin-top:1rem"><h3>${t('acc.unposted')}</h3><p class="small muted">${t('acc.unposted.d')}</p><table class="t"><tbody>${s.unposted.map(x => html`<tr><td class="mono">${x.series}</td><td>${x.cashier}</td><td class="small">${fmtDate(x.closedAt, true)}</td><td><b>${pkr(x.net)}</b></td><td>${x.net > 0 ? html`<button class="btn btn-primary btn-sm" data-ps="${x.clientId}" data-net="${x.net}">${t('acc.post')}</button>` : ''}</td></tr>`)}</tbody></table></div>` : ''}
      ${st && s.canApprove ? html`<div class="box" style="margin-top:1rem"><h3>${t('acc.settings')}</h3><form id="sf" novalidate class="form"><div class="row"><div class="field"><label>${t('acc.lock')}</label><input type="date" name="lockedUntil" value="${st.lockedUntil || ''}" dir="ltr"><small class="muted">${t('acc.lock.d')}</small></div>
        <div class="field"><label>${t('acc.threshold')}</label><input type="number" name="purchaseApprovalAbove" value="${st.purchaseApprovalAbove || 0}" dir="ltr" class="ltrinput"><small class="muted">${t('acc.threshold.d')}</small></div></div>
        <label class="chk"><input type="checkbox" name="allowRestrictedForPurchases" ${st.allowRestrictedForPurchases ? 'checked' : ''}> ${t('acc.restrictedpurch')}</label>
        <h4>${t('acc.funds')}</h4><div id="fl">${st.funds.map((f, i) => html`<div class="row fr" data-key="${f.key}"><div class="field"><input name="nameEn" value="${f.nameEn}" placeholder="English"></div><div class="field"><input name="nameUr" value="${f.nameUr}" placeholder="اردو"></div><label class="chk"><input type="checkbox" name="restricted" ${f.restricted ? 'checked' : ''}> ${t('acc.restricted')}</label></div>`)}</div>
        <p><button class="btn btn-primary">${t('save')}</button></p></form></div>` : ''}`);
    const go = () => { location.hash = `#/admin/accounts?from=${$('#af').value}&to=${$('#at').value}`; }; $('#af').onchange = go; $('#at').onchange = go;
    $$('[data-ps]', am).forEach(b => b.onclick = () => {
      const m = modal(html`<h3>${t('acc.post')} · ${pkr(b.dataset.net)}</h3><form id="pf" novalidate class="form"><div class="field"><label>${t('led.fund')}</label><select name="fund">${fundOpts(s.funds.filter(f => !f.restricted), 'general')}</select></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#pf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', '/api/admin/ledger/post-shift', { shiftClientId: b.dataset.ps, fund: e.target.fund.value }); m.close(); toast(t('saved'), 'ok'); accounts(am); } catch (x) { fail(x); } };
    });
    const sf = $('#sf', am); if (sf) sf.onsubmit = async e => { e.preventDefault(); const f = e.target;
      const funds = $$('.fr', am).map(r => ({ key: r.dataset.key, nameEn: $('[name=nameEn]', r).value, nameUr: $('[name=nameUr]', r).value, restricted: $('[name=restricted]', r).checked }));
      try { await A('POST', '/api/admin/accounts/settings', { lockedUntil: f.lockedUntil.value, purchaseApprovalAbove: f.purchaseApprovalAbove.value, allowRestrictedForPurchases: f.allowRestrictedForPurchases.checked, funds }); toast(t('saved'), 'ok'); accounts(am); } catch (x) { fail(x); } };
  }

  /* ---------------- ledger ---------------- */
  async function ledger(am) {
    const qs = () => new URLSearchParams({ fund: $('#lf').value, kind: $('#lk').value, from: $('#lfr').value, to: $('#lto').value, q: $('#lq').value }).toString();
    const d0 = await A('GET', '/api/admin/ledger?limit=1');
    mount(am, html`<div class="atop"><h1>${t('adm.ledger')}</h1><div class="ct">${d0.canWrite ? html`<button class="btn btn-primary btn-sm" id="li">+ ${t('led.income')}</button><button class="btn btn-ghost btn-sm" id="le">+ ${t('led.expense')}</button>` : ''}${d0.canApprove ? html`<button class="btn btn-ghost btn-sm" id="lt">${t('led.transfer')}</button>` : ''}<button class="btn btn-ghost btn-sm" id="lc">CSV</button></div></div>
      ${d0.lockedUntil ? html`<div class="banner info small">🔒 ${t('acc.locked', { d: d0.lockedUntil })}</div>` : ''}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">${d0.funds.map(f => html`<div class="kpi"><div class="num">${fmtNum(d0.balances[f.key] || 0)}</div><small>${fundName(f)}${f.restricted ? ' 🔒' : ''}</small></div>`)}</div>
      <div class="filters" style="margin-top:1rem"><select id="lf"><option value="">${t('led.allfunds')}</option>${fundOpts(d0.funds)}</select><select id="lk"><option value="">${t('all')}</option>${['income', 'expense', 'transfer_in', 'transfer_out'].map(k => html`<option value="${k}">${t('led.k.' + k)}</option>`)}</select><input type="date" id="lfr" dir="ltr"><input type="date" id="lto" dir="ltr"><input id="lq" type="search" placeholder="${t('adm.search')}"></div>
      <p id="lsum" class="small muted"></p>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('led.date')}</th><th>${t('led.fund')}</th><th>${t('led.category')}</th><th>${t('led.amount')}</th><th>${t('it.note')}</th><th></th></tr></thead><tbody id="lr"></tbody></table></div>`);
    let cur = d0;
    const load = async () => {
      cur = await A('GET', '/api/admin/ledger?' + qs()); const fm = Object.fromEntries(cur.funds.map(f => [f.key, f]));
      $('#lsum').textContent = `${cur.count} · ${t('led.income')} ${fmtNum(cur.totals.income)} · ${t('led.expense')} ${fmtNum(cur.totals.expense)}`;
      $('#lr').innerHTML = cur.items.length ? cur.items.map(e => { const plus = e.kind === 'income' || e.kind === 'transfer_in'; const dead = e.reversedBy || e.voidOf;
        return html`<tr ${dead ? raw('style="opacity:.6"') : ''}><td class="mono">${e.no}<div class="small muted">${e.voucher || ''}</div></td><td class="small">${e.date}</td><td>${fundName(fm[e.fund])}</td><td class="small">${t('led.k.' + e.kind)}${e.category && !e.kind.startsWith('transfer') ? html`<div>${t('cat.' + e.category)}</div>` : ''}</td>
          <td><b class="${plus ? '' : 'neg'}" dir="ltr">${plus ? '+' : '−'}${fmtNum(e.amount)}</b></td><td class="small" style="max-width:280px">${e.note}<div class="muted">${e.by ? e.by.name : ''}</div>${e.reversedBy ? html`<span class="badge b-rejected">${t('led.voided', { n: e.reversedBy })}</span>` : ''}${e.voidOf ? html`<span class="badge b-info">${t('led.reversal')}</span>` : ''}</td>
          <td>${cur.canApprove && !dead ? html`<button class="btn btn-ghost btn-sm" data-v="${e.no}">${t('led.void')}</button>` : ''}</td></tr>`; }).join('') : empty(7).toString();
      $$('[data-v]', am).forEach(b => b.onclick = () => { const m = modal(html`<h3>${t('led.void')} · ${b.dataset.v}</h3><p class="small muted">${t('led.void.d')}</p><form id="vf" novalidate><div class="field"><label>${t('po.reason')}</label><textarea name="r"></textarea></div><p><button class="btn btn-danger">${t('led.void')}</button></p></form>`);
        $('#vf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', `/api/admin/ledger/${b.dataset.v}/void`, { reason: e.target.r.value }); m.close(); toast(t('saved'), 'ok'); ledger(am); } catch (x) { fail(x); } }; });
    };
    ['lf', 'lk', 'lfr', 'lto'].forEach(i => $('#' + i).onchange = load); $('#lq').oninput = debounce(load); load();
    $('#lc').onclick = async () => { try { const u = await blobUrl('/api/admin/ledger.csv?' + qs(), 'admin'); const a = Object.assign(document.createElement('a'), { href: u, download: 'ledger.csv' }); document.body.append(a); a.click(); a.remove(); } catch (x) { fail(x); } };
    const entry = kind => {
      const m = modal(html`<h3>${t('led.' + kind)}</h3><form id="ef" novalidate class="form"><div class="row"><div class="field"><label>${t('led.fund')}</label><select name="fund">${fundOpts(cur.funds, 'general')}</select></div><div class="field"><label>${t('led.category')}</label><select name="category">${catOpts(cur.cats[kind].filter(c => c !== 'supplier_payment'))}</select></div></div>
        <div class="row"><div class="field"><label>${t('led.amount')}</label><input name="amount" type="number" step="any" dir="ltr" class="ltrinput"></div><div class="field"><label>${t('led.date')}</label><input name="date" type="date" value="${today()}" dir="ltr"></div><div class="field"><label>${t('led.voucher')}</label><input name="voucher" dir="ltr" class="ltrinput"></div></div>
        <div class="field"><label>${t('it.note')}</label><input name="note"></div>${kind === 'expense' ? html`<p class="small muted">${t('led.supplierhint')}</p>` : ''}<p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#ef', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', '/api/admin/ledger', { kind, ...Object.fromEntries(new FormData(e.target)) }); m.close(); toast(t('saved'), 'ok'); ledger(am); } catch (x) { fail(x); } };
    };
    if (d0.canWrite) { $('#li').onclick = () => entry('income'); $('#le').onclick = () => entry('expense'); }
    if (d0.canApprove) $('#lt').onclick = () => {
      const m = modal(html`<h3>${t('led.transfer')}</h3><p class="small muted">${t('led.transfer.d')}</p><form id="tf" novalidate class="form"><div class="row"><div class="field"><label>${t('led.from')}</label><select name="from">${fundOpts(cur.funds.filter(f => !f.restricted), 'general')}</select></div><div class="field"><label>${t('led.to')}</label><select name="to">${fundOpts(cur.funds, 'sadaqah')}</select></div><div class="field"><label>${t('led.amount')}</label><input name="amount" type="number" step="any" dir="ltr" class="ltrinput"></div></div>
        <div class="field"><label>${t('po.reason')}</label><textarea name="reason"></textarea></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#tf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', '/api/admin/ledger/transfer', Object.fromEntries(new FormData(e.target))); m.close(); toast(t('saved'), 'ok'); ledger(am); } catch (x) { fail(x); } };
    };
  }

  return { pages: { accounts, ledger } };
}
