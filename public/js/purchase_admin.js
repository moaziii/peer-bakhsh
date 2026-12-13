/* Staff console: purchasing (suppliers, purchase orders, goods receipt) and payables (supplier bills, credits, payments).
   Everything here RECORDS. Approval of large orders and every payment is a person's decision. */
import { t, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, toast, modal, fmtDate, fmtNum, pkr, debounce } from './util.js';

const A = (m, u, b) => api(m, u, b, 'admin');
const nameOf = x => getLang() === 'ur' ? (x.nameUr || x.nameEn) : x.nameEn;
const fundName = f => getLang() === 'ur' ? (f.nameUr || f.nameEn) : f.nameEn;
const dt = iso => fmtDate(iso, true);

export function purchasePages({ has, errMsg }) {
  const fail = e => toast(errMsg(e), 'bad');
  const empty = n => html`<tr><td colspan="${n}" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;
  const reasonModal = (title, min, onOk) => {
    const m = modal(html`<h3>${title}</h3><form id="rf" novalidate><div class="field"><label>${t('po.reason')}</label><textarea name="r" required></textarea></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
    $('#rf', m.el).onsubmit = async e => { e.preventDefault(); const r = e.target.r.value.trim(); if (r.length < min) return toast(t('e.reason_required'), 'bad'); try { await onOk(r); m.close(); } catch (x) { fail(x); } };
  };

  /* ---------------- suppliers ---------------- */
  async function suppliers(am) {
    const d = await A('GET', '/api/admin/suppliers');
    mount(am, html`<div class="atop"><h1>${t('adm.suppliers')}</h1><div class="ct">${d.canManage ? html`<button class="btn btn-primary btn-sm" id="sa">+ ${t('sup.add')}</button>` : ''}</div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('f.name')}</th><th>${t('sup.contact')}</th><th>${t('f.mobile')}</th><th>${t('sup.balance')}</th></tr></thead><tbody>
      ${d.items.length ? d.items.map(s => html`<tr class="click" data-id="${s.id}" ${s.active ? '' : raw('style="opacity:.55"')}><td class="mono">${s.no}</td><td><b>${s.name}</b><div class="small muted">${s.address || ''}</div></td><td>${s.contact || ''}</td><td class="ltr">${s.phone || ''}</td><td><b class="${s.balance > 0 ? 'low' : ''}">${pkr(s.balance)}</b></td></tr>`) : empty(5)}</tbody></table></div>`);
    const edit = s => {
      const f = (k, l) => html`<div class="field"><label>${l}</label><input name="${k}" value="${s && s[k] || ''}"></div>`;
      const m = modal(html`<h3>${s ? s.name : t('sup.add')}</h3><form id="sf" novalidate class="form"><div class="row">${f('name', t('f.name'))}${f('contact', t('sup.contact'))}</div><div class="row">${f('phone', t('f.mobile'))}${f('address', t('sup.address'))}</div>${f('notes', t('it.note'))}
        ${s ? html`<label class="chk"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}> ${t('active')}</label>` : ''}<p><button class="btn btn-primary">${t('save')}</button></p></form>
        ${s && d.canManage ? html`<hr><h4>${t('sup.return')}</h4><p class="small muted">${t('sup.return.d')}</p><div class="ct"><button class="btn btn-ghost btn-sm" id="sr">${t('sup.return')}</button></div>` : ''}`);
      $('#sf', m.el).onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); if (s) b.active = e.target.active.checked; try { await A('POST', '/api/admin/suppliers' + (s ? '/' + s.id : ''), b); m.close(); toast(t('saved'), 'ok'); suppliers(am); } catch (x) { fail(x); } };
      const sr = $('#sr', m.el); if (sr) sr.onclick = () => { m.close(); returnModal(s); };
    };
    $$('tr[data-id]', am).forEach(r => r.onclick = () => edit(d.items.find(x => x.id === r.dataset.id)));
    if (d.canManage) $('#sa').onclick = () => edit(null);
  }
  async function returnModal(s) {
    const its = (await A('GET', '/api/admin/items')).items.filter(i => i.active);
    const m = modal(html`<h3>${t('sup.return')} · ${s.name}</h3><form id="rt" novalidate class="form"><div class="field"><label>${t('it.name')}</label><select name="itemId">${its.map(i => html`<option value="${i.id}">${nameOf(i)} (${i.qty})</option>`)}</select></div>
      <div class="row"><div class="field"><label>${t('it.qty')}</label><input name="qty" type="number" step="any" dir="ltr" class="ltrinput"></div><div class="field"><label>${t('po.unitCost')}</label><input name="unitCost" type="number" step="any" dir="ltr" class="ltrinput"></div></div>
      <div class="field"><label>${t('po.reason')}</label><input name="reason"></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
    $('#rt', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', `/api/admin/suppliers/${s.id}/return`, Object.fromEntries(new FormData(e.target))); m.close(); toast(t('saved'), 'ok'); } catch (x) { fail(x); } };
  }

  /* ---------------- purchase orders ---------------- */
  const POST = ['draft', 'pending_approval', 'ordered', 'partial', 'received', 'cancelled'];
  async function purchases(am) {
    const st = new URLSearchParams(location.hash.split('?')[1] || '').get('status') || '';
    const d = await A('GET', '/api/admin/purchase-orders' + (st ? '?status=' + st : ''));
    mount(am, html`<div class="atop"><h1>${t('adm.purchases')}</h1><div class="ct">${d.canManage ? html`<button class="btn btn-primary btn-sm" id="pa">+ ${t('po.new')}</button>` : ''}</div></div>
      ${d.threshold > 0 ? html`<div class="banner info small">${t('po.threshold', { n: fmtNum(d.threshold) })}</div>` : ''}
      <div class="filters"><select id="ps"><option value="">${t('all')}</option>${POST.map(s => html`<option value="${s}" ${s === st ? 'selected' : ''}>${t('po.st.' + s)}</option>`)}</select></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('po.supplier')}</th><th>${t('adm.when')}</th><th>${t('po.total')}</th><th>${t('adm.status')}</th></tr></thead><tbody>
      ${d.items.length ? d.items.map(p => html`<tr class="click" data-no="${p.no}"><td class="mono">${p.no}</td><td><b>${p.supplier}</b></td><td class="small">${dt(p.createdAt)}<div class="muted">${p.createdBy.name}</div></td><td>${pkr(p.total)}</td><td><span class="badge b-${p.status === 'pending_approval' ? 'warn' : p.status === 'received' ? 'resolved' : p.status === 'cancelled' ? 'rejected' : 'info'}">${t('po.st.' + p.status)}</span></td></tr>`) : empty(5)}</tbody></table></div>`);
    $('#ps').onchange = e => { location.hash = '#/admin/purchases' + (e.target.value ? '?status=' + e.target.value : ''); };
    $$('tr[data-no]', am).forEach(r => r.onclick = () => location.hash = '#/admin/purchases/' + r.dataset.no);
    if (d.canManage) $('#pa').onclick = () => poForm(null, () => purchases(am));
  }
  async function poForm(po, done) {
    const [sups, its] = await Promise.all([A('GET', '/api/admin/suppliers'), A('GET', '/api/admin/items')]);
    const items = its.items.filter(i => i.active); const sl = sups.items.filter(s => s.active);
    if (!sl.length) return toast(t('po.nosup'), 'bad');
    const rowH = l => html`<tr class="pl"><td><select name="itemId">${items.map(i => html`<option value="${i.id}" data-cost="${i.cost || 0}" ${l && l.itemId === i.id ? 'selected' : ''}>${nameOf(i)}</option>`)}</select></td><td><input name="qty" type="number" step="any" dir="ltr" class="ltrinput" value="${l ? l.qty : ''}" style="width:5.5rem"></td><td><input name="unitCost" type="number" step="any" dir="ltr" class="ltrinput" value="${l ? l.unitCost : ''}" style="width:6.5rem"></td><td><button type="button" class="btn btn-ghost btn-sm" data-x>✕</button></td></tr>`;
    const m = modal(html`<h3>${po ? po.no : t('po.new')}</h3><form id="pf" novalidate class="form">
      <div class="row"><div class="field"><label>${t('po.supplier')}</label><select name="supplierId" ${po ? 'disabled' : ''}>${sl.map(s => html`<option value="${s.id}" ${po && po.supplierId === s.id ? 'selected' : ''}>${s.name}</option>`)}</select></div><div class="field"><label>${t('po.expected')}</label><input name="expectedDate" type="date" dir="ltr" value="${po ? po.expectedDate : ''}"></div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('it.name')}</th><th>${t('it.qty')}</th><th>${t('po.unitCost')}</th><th></th></tr></thead><tbody id="pl">${po ? po.lines.map(rowH) : rowH(null)}</tbody></table></div>
      <p><button type="button" class="btn btn-ghost btn-sm" id="pad">+ ${t('po.addline')}</button> <b id="ptot" class="num"></b></p>
      <div class="field"><label>${t('it.note')}</label><input name="note" value="${po ? po.note : ''}"></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
    const body = $('#pl', m.el), sum = () => { let s = 0; $$('tr.pl', body).forEach(r => { s += (+$('[name=qty]', r).value || 0) * (+$('[name=unitCost]', r).value || 0); }); $('#ptot', m.el).textContent = t('po.total') + ': ' + pkr(Math.round(s * 100) / 100); };
    const wire = () => { $$('tr.pl', body).forEach(r => { $('[data-x]', r).onclick = () => { if ($$('tr.pl', body).length > 1) { r.remove(); sum(); } };
      const sel = $('[name=itemId]', r), uc = $('[name=unitCost]', r); sel.onchange = () => { if (!uc.value) uc.value = sel.selectedOptions[0].dataset.cost || ''; sum(); }; if (!uc.value && !po) uc.value = sel.selectedOptions[0].dataset.cost || ''; r.oninput = sum; }); sum(); };
    wire();
    $('#pad', m.el).onclick = () => { body.insertAdjacentHTML('beforeend', rowH(null).toString()); wire(); };
    $('#pf', m.el).onsubmit = async e => { e.preventDefault(); const f = e.target;
      const lines = $$('tr.pl', body).map(r => ({ itemId: $('[name=itemId]', r).value, qty: $('[name=qty]', r).value, unitCost: $('[name=unitCost]', r).value }));
      const b = { lines, note: f.note.value, expectedDate: f.expectedDate.value }; if (!po) b.supplierId = f.supplierId.value;
      try { await A('POST', '/api/admin/purchase-orders' + (po ? `/${po.no}/edit` : ''), b); m.close(); toast(t('saved'), 'ok'); done(); } catch (x) { fail(x); } };
  }
  async function poDetail(am, no) {
    const d = await A('GET', '/api/admin/purchase-orders/' + no); const p = d.po; const act = (a, r) => A('POST', `/api/admin/purchase-orders/${no}/action`, { action: a, reason: r });
    const reload = () => poDetail(am, no); const run = a => async () => { try { await act(a); toast(t('saved'), 'ok'); reload(); } catch (x) { fail(x); } };
    const mine = p.createdBy.id === d.me;
    mount(am, html`<p><a href="#/admin/purchases">← ${t('adm.purchases')}</a></p>
      <div class="atop"><h1><span class="mono">${p.no}</span> <span class="badge b-${p.status === 'pending_approval' ? 'warn' : p.status === 'received' ? 'resolved' : p.status === 'cancelled' ? 'rejected' : 'info'}">${t('po.st.' + p.status)}</span></h1>
        <div class="ct">
          ${p.status === 'draft' && d.canManage ? html`<button class="btn btn-ghost btn-sm" id="pe">${t('edit')}</button><button class="btn btn-primary btn-sm" id="psb">${t('po.submit')}</button>` : ''}
          ${p.status === 'pending_approval' && d.canApprove ? html`${mine ? html`<span class="small muted">${t('e.same_approver')}</span>` : html`<button class="btn btn-primary btn-sm" id="pap">${t('po.approve')}</button>`}<button class="btn btn-ghost btn-sm" id="prj">${t('po.reject')}</button>` : ''}
          ${['ordered', 'partial'].includes(p.status) && d.canManage ? html`<button class="btn btn-primary btn-sm" id="prc">${t('po.receive')}</button>` : ''}
          ${p.status === 'partial' && d.canManage ? html`<button class="btn btn-ghost btn-sm" id="pcl">${t('po.close')}</button>` : ''}
          ${['draft', 'pending_approval', 'ordered'].includes(p.status) && d.canManage && !p.lines.some(l => l.received) ? html`<button class="btn btn-danger btn-sm" id="pcn">${t('po.cancel')}</button>` : ''}</div></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))"><div class="kpi"><div class="num">${pkr(p.total)}</div><small>${t('po.total')}</small></div><div class="box"><b>${p.supplier}</b><div class="small muted">${t('po.by')}: ${p.createdBy.name} · ${dt(p.createdAt)}${p.approvedBy ? html`<br>${t('po.approvedBy')}: ${p.approvedBy.name}` : ''}${p.expectedDate ? html`<br>${t('po.expected')}: ${p.expectedDate}` : ''}</div>${p.note ? html`<p class="small">${p.note}</p>` : ''}</div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('it.name')}</th><th>${t('po.ordered')}</th><th>${t('po.received')}</th><th>${t('po.damaged')}</th><th>${t('po.unitCost')}</th></tr></thead><tbody>${p.lines.map(l => html`<tr><td>${nameOf(l)}</td><td>${l.qty} ${l.unit || ''}</td><td><b>${l.received}</b></td><td class="${l.damaged ? 'neg' : ''}">${l.damaged}</td><td>${fmtNum(l.unitCost)}</td></tr>`)}</tbody></table></div>
      ${d.grns.length ? html`<h3>${t('po.grns')}</h3><div class="tbl-wrap"><table class="t"><tbody>${d.grns.map(g => html`<tr><td class="mono">${g.no}</td><td class="small">${dt(g.at)}<div class="muted">${g.by.name}</div></td><td>${g.invoiceNo || ''}</td><td>${g.lines.map(l => `${nameOf(l)} +${l.received}${l.damaged ? ' (✗' + l.damaged + ')' : ''}`).join(', ')}</td><td><b>${pkr(g.amount)}</b></td></tr>`)}</tbody></table></div>` : ''}
      <h3>${t('po.history')}</h3><ul class="list">${p.history.map(h => html`<li><span class="small muted">${dt(h.at)}</span><span style="flex:1">${h.by} · ${t('po.h.' + h.action)}${h.text ? ' — ' + h.text : ''}</span></li>`)}</ul>`);
    const on = (id, fn) => { const b = $('#' + id, am); if (b) b.onclick = fn; };
    on('pe', () => poForm(p, reload)); on('psb', run('submit')); on('pap', run('approve'));
    on('prj', () => reasonModal(t('po.reject'), 5, async r => { await act('reject', r); reload(); }));
    on('pcn', () => reasonModal(t('po.cancel'), 5, async r => { await act('cancel', r); reload(); }));
    on('pcl', () => reasonModal(t('po.close'), 5, async r => { await act('close', r); reload(); }));
    on('prc', () => receiveModal(p, reload));
  }
  function receiveModal(p, done) {
    const m = modal(html`<h3>${t('po.receive')} · ${p.no}</h3><p class="small muted">${t('po.receive.d')}</p><form id="gf" novalidate class="form">
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('it.name')}</th><th>${t('po.received')}</th><th>${t('po.damaged')}</th><th>${t('po.unitCost')}</th><th>${t('it.expiry')}</th></tr></thead><tbody>
      ${p.lines.map(l => html`<tr class="gl" data-id="${l.itemId}"><td>${nameOf(l)}<div class="small muted">${t('po.left')}: ${Math.max(0, Math.round((l.qty - l.received) * 1000) / 1000)}</div></td><td><input name="received" type="number" step="any" dir="ltr" class="ltrinput" style="width:5rem"></td><td><input name="damaged" type="number" step="any" dir="ltr" class="ltrinput" style="width:5rem"></td><td><input name="unitCost" type="number" step="any" dir="ltr" class="ltrinput" value="${l.unitCost}" style="width:6rem"></td><td><input name="expiry" type="date" dir="ltr"></td></tr>`)}</tbody></table></div>
      <div class="row"><div class="field"><label>${t('po.invoice')}</label><input name="invoiceNo" dir="ltr" class="ltrinput"></div><div class="field"><label>${t('it.note')}</label><input name="note"></div></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
    $('#gf', m.el).onsubmit = async e => { e.preventDefault(); const f = e.target;
      const lines = $$('tr.gl', m.el).map(r => ({ itemId: r.dataset.id, received: $('[name=received]', r).value, damaged: $('[name=damaged]', r).value, unitCost: $('[name=unitCost]', r).value, expiry: $('[name=expiry]', r).value })).filter(l => +l.received || +l.damaged);
      try { const r = await A('POST', `/api/admin/purchase-orders/${p.no}/receive`, { lines, invoiceNo: f.invoiceNo.value, note: f.note.value }); m.close(); toast(t('po.received.ok', { b: r.bill || '—' }), 'ok'); done(); } catch (x) { fail(x); } };
  }

  /* ---------------- payables ---------------- */
  async function payables(am) {
    const q = new URLSearchParams(location.hash.split('?')[1] || ''); const all = q.get('all') === '1';
    const d = await A('GET', '/api/admin/bills' + (all ? '' : '?open=1'));
    mount(am, html`<div class="atop"><h1>${t('adm.payables')}</h1></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))"><div class="kpi ${d.total > 0 ? 'warn' : ''}"><div class="num">${pkr(d.total)}</div><small>${t('pay.owed')}</small></div></div>
      <div class="filters"><label class="chk"><input type="checkbox" id="pall" ${all ? 'checked' : ''}> ${t('pay.showall')}</label></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('po.supplier')}</th><th>${t('pay.ref')}</th><th>${t('po.total')}</th><th>${t('pay.due')}</th><th></th></tr></thead><tbody>
      ${d.items.length ? d.items.map(b => html`<tr><td class="mono">${b.no}<div class="small muted">${b.date}</div></td><td>${b.supplier}</td><td class="small">${b.type === 'credit' ? html`<span class="badge b-info">${t('pay.credit')}</span> ` : ''}${b.poNo || ''} ${b.invoiceNo || ''}<div class="muted">${b.note || ''}</div></td><td>${pkr(b.amount)}</td><td><b class="${b.due > 0 ? 'low' : ''}">${pkr(b.due)}</b> <span class="badge b-${b.status === 'settled' ? 'resolved' : 'warn'}">${t('pay.st.' + b.status)}</span></td>
        <td>${d.canPay && b.type === 'bill' && b.due > 0 ? html`<button class="btn btn-primary btn-sm" data-pay="${b.no}">${t('pay.pay')}</button>` : ''}${d.canPay && b.type === 'bill' && b.due > 0 && d.items.some(c => c.type === 'credit' && c.supplierId === b.supplierId && c.due < 0) ? html` <button class="btn btn-ghost btn-sm" data-cr="${b.no}">${t('pay.applycredit')}</button>` : ''}</td></tr>`) : empty(6)}</tbody></table></div>`);
    $('#pall').onchange = e => { location.hash = '#/admin/payables' + (e.target.checked ? '?all=1' : ''); };
    $$('[data-pay]', am).forEach(b => b.onclick = () => {
      const bill = d.items.find(x => x.no === b.dataset.pay);
      const m = modal(html`<h3>${t('pay.pay')} · ${bill.no}</h3><p class="small muted">${bill.supplier} · ${t('pay.due')}: <b>${pkr(bill.due)}</b></p><form id="pf" novalidate class="form"><div class="row"><div class="field"><label>${t('led.fund')}</label><select name="fund">${d.funds.map(f => html`<option value="${f.key}">${fundName(f)}${f.restricted ? ' 🔒' : ''}</option>`)}</select></div><div class="field"><label>${t('led.amount')}</label><input name="amount" type="number" step="any" dir="ltr" class="ltrinput" value="${bill.due}"></div></div>
        <div class="row"><div class="field"><label>${t('pay.method')}</label><select name="method">${['cash', 'bank', 'cheque', 'wallet'].map(x => html`<option value="${x}">${t('pm.' + x)}</option>`)}</select></div><div class="field"><label>${t('pay.txref')}</label><input name="ref" dir="ltr" class="ltrinput"></div></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#pf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', `/api/admin/bills/${bill.no}/pay`, Object.fromEntries(new FormData(e.target))); m.close(); toast(t('saved'), 'ok'); payables(am); } catch (x) { fail(x); } };
    });
    $$('[data-cr]', am).forEach(b => b.onclick = () => {
      const bill = d.items.find(x => x.no === b.dataset.cr); const cs = d.items.filter(c => c.type === 'credit' && c.supplierId === bill.supplierId && c.due < 0);
      const m = modal(html`<h3>${t('pay.applycredit')} · ${bill.no}</h3><form id="cf" novalidate class="form"><div class="field"><label>${t('pay.credit')}</label><select name="creditNo">${cs.map(c => html`<option value="${c.no}">${c.no} · ${pkr(-c.due)}</option>`)}</select></div><div class="field"><label>${t('led.amount')}</label><input name="amount" type="number" step="any" dir="ltr" class="ltrinput" value="${Math.min(bill.due, -cs[0].due)}"></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#cf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', `/api/admin/bills/${bill.no}/apply-credit`, Object.fromEntries(new FormData(e.target))); m.close(); toast(t('saved'), 'ok'); payables(am); } catch (x) { fail(x); } };
    });
  }

  return { pages: { suppliers, purchases, payables }, details: { purchases: poDetail } };
}
