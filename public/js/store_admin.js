/* Staff console: store side (cards, items & stock, sales, shifts, alerts, devices, daily report).
   Everything here RECORDS and REPORTS. Patterns and alerts are advisory; people decide. */
import { t, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, toast, modal, blobUrl, fmtDate, fmtNum, pkr, debounce, readImage, printHtml } from './util.js';
import { cardFace, printCard } from './card.js';
import { receiptHtml } from './receipt.js';

const A = (m, u, b) => api(m, u, b, 'admin');
const nameOf = x => getLang() === 'ur' ? (x.nameUr || x.nameEn) : x.nameEn;
const dt = iso => fmtDate(iso, true);
const kvText = o => Object.entries(o || {}).map(([k, v]) => `${k}: ${v}`).join(' · ');

export function storePages({ has, errMsg }) {
  const fail = e => toast(errMsg(e), 'bad');
  const empty = n => html`<tr><td colspan="${n}" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;
  const askNote = (title, label, min, onOk, extra = '') => {
    const m = modal(html`<h3>${title}</h3><form id="nf" novalidate>${raw(extra)}<div class="field"><label>${label}</label><textarea name="note" required></textarea></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
    $('#nf', m.el).onsubmit = async e => { e.preventDefault(); const note = e.target.note.value.trim(); if (note.length < min) return toast(t('e.reason_required'), 'bad'); try { await onOk(note, e.target); m.close(); } catch (er) { fail(er); } };
  };

  /* ---------------- cards ---------------- */
  async function cards(am) {
    mount(am, html`<div class="atop"><h1>${t('adm.cards')}</h1></div><div class="filters"><input id="cq" type="search" placeholder="${t('adm.search')}"><select id="cs"><option value="">${t('all')}</option>${['pending_handover', 'active', 'suspended', 'lost'].map(s => html`<option value="${s}">${t('card.st.' + s)}</option>`)}</select></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('card.no')}</th><th>ID</th><th>${t('f.fullName')}</th><th>${t('adm.card')}</th><th>${t('card.valid')}</th></tr></thead><tbody id="cr"></tbody></table></div>`);
    const load = async () => { const d = await A('GET', `/api/admin/cards?q=${encodeURIComponent($('#cq').value)}&status=${$('#cs').value}`);
      $('#cr').innerHTML = d.items.length ? d.items.map(c => html`<tr class="click" data-no="${c.no}"><td class="mono">PBC-${c.no}</td><td class="mono">${c.beneficiaryId}</td><td><b>${c.name}</b></td><td><span class="badge b-${c.status === 'active' ? 'approved' : c.status === 'pending_handover' ? 'scheduled' : 'rejected'}">${t('card.st.' + c.status)}</span></td><td>${fmtDate(c.validUntil)}</td></tr>`).join('') : empty(5).toString();
      $$('#cr tr[data-no]').forEach(r => r.onclick = () => location.hash = '#/admin/cards/' + r.dataset.no); };
    $('#cq').oninput = debounce(load); $('#cs').onchange = load; load();
  }
  async function cardDetail(am, no) {
    const c = await A('GET', '/api/admin/cards/' + no);
    let photo = ''; if (c.hasPhoto) { try { photo = await blobUrl(`/api/admin/cards/${no}/photo`, 'admin'); } catch { } }
    const face = { ...c, status: c.status }; const opts = { photo, org: c.org };
    mount(am, html`<div class="atop"><h1>PBC-${c.no}</h1><div class="ct"><a class="btn btn-ghost btn-sm" href="#/admin/cards">← ${t('back')}</a>${c.payload ? html`<button class="btn btn-primary btn-sm" id="pc">${t('card.print')}</button>` : ''}</div></div>
    <div class="two"><div class="stack"><div class="box">${cardFace(face, opts)}<p class="small muted" style="margin-top:.8rem">${c.area} · <span class="badge">${t('card.st.' + c.status)}</span></p></div>
      <div class="box"><h3>${t('card.hist')}</h3><ol class="tl">${[...c.history].reverse().map(h => html`<li><time>${dt(h.at)}</time><b>${t('card.act.' + h.action)}</b>${h.by ? ' · ' + h.by.name : ''}${h.reason ? html`<br><span class="muted">${h.reason}</span>` : ''}</li>`)}</ol></div></div>
    <div class="stack">
      ${c.canHandover ? html`<div class="box"><h3>${t('card.handover')}</h3><p class="small muted">${t('card.handover.d')}</p><form id="hf" novalidate><div class="field"><label>${t('card.last4')}</label><input name="l4" class="ltrinput" dir="ltr" inputmode="numeric" maxlength="4" autocomplete="off"></div><div class="field"><label>${t('card.photo')}</label><input type="file" name="ph" accept="image/*" capture="user"></div><button class="btn btn-primary">${t('card.activate')}</button></form></div>` : ''}
      <div class="box"><h3>${t('card.concern')}</h3><p class="small muted">${t('card.concern.d')}</p><button class="btn btn-ghost btn-sm" id="fl">${t('card.raise')}</button></div>
      ${c.canManage ? html`<div class="box"><h3>${t('card.decide')}</h3><p class="small muted">${t('card.decide.d')}</p><div class="ct">
        ${c.status === 'active' ? html`<button class="btn btn-ghost btn-sm" data-act="suspend">${t('card.act.suspend')}</button>` : ''}
        ${c.status === 'suspended' ? html`<button class="btn btn-primary btn-sm" data-act="reactivate">${t('card.act.reactivate')}</button>` : ''}
        ${['active', 'suspended', 'pending_handover'].includes(c.status) ? html`<button class="btn btn-ghost btn-sm" data-act="lost">${t('card.act.lost')}</button><button class="btn btn-ghost btn-sm" data-act="reissue">${t('card.act.reissue')}</button>` : ''}</div></div>` : ''}
    </div></div>`);
    const pc = $('#pc', am); if (pc) pc.onclick = () => printCard(face, opts);
    const hf = $('#hf', am); if (hf) hf.onsubmit = async e => { e.preventDefault(); const f = e.target; const body = { cnicLast4: f.l4.value };
      try { if (f.ph.files[0]) body.photo = (await readImage(f.ph.files[0], 640)).dataUrl; await A('POST', `/api/admin/cards/${no}/handover`, body); toast(t('saved'), 'ok'); cardDetail(am, no); }
      catch (er) { toast(er.data && er.data.error === 'id_mismatch' ? t('e.id_mismatch') : errMsg(er), 'bad'); } };
    $('#fl', am).onclick = () => askNote(t('card.concern'), t('card.concern.l'), 5, async note => { await A('POST', `/api/admin/cards/${no}/flag`, { note }); toast(t('saved'), 'ok'); });
    $$('[data-act]', am).forEach(b => b.onclick = () => askNote(t('card.act.' + b.dataset.act), t('card.reason'), 10, async note => { const r = await A('POST', `/api/admin/cards/${no}/status`, { action: b.dataset.act, reason: note }); toast(t('saved'), 'ok'); r.newCard ? location.hash = '#/admin/cards/' + r.newCard : cardDetail(am, no); }));
  }

  /* ---------------- items & stock ---------------- */
  async function items(am) {
    const d0 = await A('GET', '/api/admin/items');
    mount(am, html`<div class="atop"><h1>${t('adm.items')}</h1><div class="ct">${d0.canManage ? html`<button class="btn btn-primary btn-sm" id="ia">+ ${t('it.add')}</button><button class="btn btn-ghost btn-sm" id="ii">${t('it.import')}</button>` : ''}</div></div>
      <div class="filters"><input id="iq" type="search" placeholder="${t('pos.search')}"></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('it.name')}</th><th>SKU</th><th>${t('it.price')}</th><th>${t('it.member')}</th><th>${t('it.stock')}</th><th>${t('it.min')}</th><th>${t('it.limit')}</th></tr></thead><tbody id="ir"></tbody></table></div>`);
    let list = d0.items;
    const paint = () => { $('#ir').innerHTML = list.length ? list.map(i => html`<tr class="click" data-id="${i.id}" ${i.active ? '' : raw('style="opacity:.55"')}><td><b>${nameOf(i)}</b><br><span class="muted small">${i.category}</span></td><td class="mono">${i.sku}</td><td>${fmtNum(i.price)}</td><td>${fmtNum(i.memberPriceEffective)}</td>
      <td><b class="${i.qty <= 0 ? 'neg' : i.minStock && i.qty <= i.minStock ? 'low' : ''}">${fmtNum(i.qty)}</b> ${i.unit}</td><td>${i.minStock || '—'}</td><td>${i.monthlyLimitQty || '—'}</td></tr>`).join('') : empty(7).toString();
      $$('#ir tr[data-id]').forEach(r => r.onclick = () => itemModal(list.find(x => x.id === r.dataset.id), d0, reload)); };
    const reload = async () => { list = (await A('GET', '/api/admin/items?q=' + encodeURIComponent($('#iq').value))).items; paint(); };
    paint(); $('#iq').oninput = debounce(reload);
    if (d0.canManage) { $('#ia').onclick = () => itemModal(null, d0, reload); $('#ii').onclick = () => importModal(reload); }
  }
  function itemModal(it, d0, done) {
    const f = (k, l, type = 'text', ltr) => html`<div class="field"><label>${l}</label><input name="${k}" type="${type}" step="any" value="${it && it[k] != null ? it[k] : ''}" ${ltr ? raw('dir="ltr" class="ltrinput"') : ''}></div>`;
    const m = modal(html`<h3>${it ? nameOf(it) : t('it.add')}</h3>
      <form id="if" novalidate class="form">${d0.canManage ? html`<div class="row">${f('nameEn', t('it.nameEn'))}${f('nameUr', t('it.nameUr'))}</div><div class="row">${f('sku', 'SKU', 'text', 1)}${f('barcode', t('it.barcode'), 'text', 1)}${f('category', t('it.cat'))}${f('unit', t('it.unit'))}</div>
        <div class="row">${f('price', t('it.price'), 'number', 1)}${f('memberPrice', t('it.member') + ' (' + t('optional') + ')', 'number', 1)}${f('cost', t('it.cost'), 'number', 1)}</div><div class="row">${f('minStock', t('it.min'), 'number', 1)}${f('monthlyLimit', t('it.limit'), 'number', 1)}${it ? '' : f('qty', t('it.open'), 'number', 1)}</div>
        ${it ? html`<label class="chk"><input type="checkbox" name="active" ${it.active ? 'checked' : ''}> ${t('active')}</label>` : ''}<p class="small muted">${t('it.disc.d', { p: d0.discountPercent })}</p><p><button class="btn btn-primary">${t('save')}</button></p>` : ''}</form>
      ${it && d0.canStock ? html`<hr><h4>${t('it.stockops')}</h4><form id="sf2" novalidate><div class="row"><div class="field"><label>${t('it.op')}</label><select name="type"><option value="in">${t('it.op.in')}</option><option value="adjust_up">${t('it.op.up')}</option><option value="adjust_down">${t('it.op.down')}</option><option value="waste">${t('it.op.waste')}</option></select></div>
        <div class="field"><label>${t('it.qty')}</label><input name="qty" type="number" step="any" dir="ltr" class="ltrinput"></div><div class="field"><label>${t('it.expiry')}</label><input name="expiry" type="date" dir="ltr"></div></div>
        <div class="field"><label>${t('it.note')}</label><input name="note"></div><p><button class="btn btn-primary btn-sm">${t('save')}</button></p></form>` : ''}
      ${it ? html`<h4>${t('it.moves')}</h4><div class="tbl-wrap" style="max-height:200px"><table class="t"><tbody id="mv"><tr><td class="muted">…</td></tr></tbody></table></div>` : ''}`);
    const form = $('#if', m.el);
    if (form && d0.canManage) form.onsubmit = async e => { e.preventDefault(); const b = {}; for (const el of form.elements) if (el.name) b[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      try { await A('POST', it ? '/api/admin/items/' + it.id : '/api/admin/items', b); toast(t('saved'), 'ok'); m.close(); done(); } catch (er) { toast(er.data && er.data.error === 'duplicate_sku' ? t('e.duplicate_sku') : errMsg(er), 'bad'); } };
    const sf = $('#sf2', m.el);
    if (sf) sf.onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(sf)); try { await A('POST', `/api/admin/items/${it.id}/stock`, b); toast(t('saved'), 'ok'); m.close(); done(); } catch (er) { fail(er); } };
    if (it) A('GET', `/api/admin/items/${it.id}/movements`).then(d => { $('#mv', m.el).innerHTML = d.items.length ? d.items.map(x => html`<tr><td>${dt(x.at)}</td><td>${t('mv.' + x.reason)}</td><td class="${x.qty < 0 ? 'neg' : ''}"><b>${x.qty > 0 ? '+' : ''}${x.qty}</b></td><td class="muted small">${x.note || ''}</td></tr>`).join('') : empty(4).toString(); }).catch(() => { });
  }
  function importModal(done) {
    const m = modal(html`<h3>${t('it.import')}</h3><p class="small muted">${t('it.import.d')}</p><code class="mono" style="display:block;margin-bottom:.6rem">sku,nameEn,nameUr,category,unit,cost,price,memberPrice,minStock,monthlyLimit,qty</code>
      <div class="field"><input type="file" id="cf" accept=".csv,text/csv,text/plain"></div><div class="field"><textarea id="ct" rows="7" dir="ltr" class="ltrinput"></textarea></div><p><button class="btn btn-primary" id="go">${t('it.import')}</button></p><div id="res"></div>`);
    $('#cf', m.el).onchange = async e => { const f = e.target.files[0]; if (f) $('#ct', m.el).value = await f.text(); };
    $('#go', m.el).onclick = async () => { try { const r = await A('POST', '/api/admin/items/import', { csv: $('#ct', m.el).value });
      $('#res', m.el).innerHTML = html`<div class="banner ${r.errors.length ? 'warn' : 'ok'}">${t('it.import.res', { c: r.created, u: r.updated, e: r.errors.length })}${r.errors.length ? html`<br>${r.errors.map(x => html`<span class="ltr">#${x.row}: ${x.error}</span> `)}` : ''}</div>`.toString(); done(); } catch (er) { fail(er); } };
  }

  /* ---------------- sales ---------------- */
  async function sales(am) {
    mount(am, html`<div class="atop"><h1>${t('adm.sales')}</h1></div><div class="filters"><input id="sd" type="date" dir="ltr"><input id="sq" type="search" placeholder="${t('sl.search')}"><label class="chk"><input type="checkbox" id="sfl"> ${t('sl.flagged')}</label></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('sl.bill')}</th><th>${t('sl.time')}</th><th>${t('sl.cust')}</th><th>${t('sl.cashier')}</th><th>${t('sl.total')}</th><th>${t('sl.save')}</th><th></th></tr></thead><tbody id="sr"></tbody></table></div>`);
    const load = async () => { const d = await A('GET', `/api/admin/sales?date=${$('#sd').value}&q=${encodeURIComponent($('#sq').value)}&flagged=${$('#sfl').checked ? 1 : 0}`);
      $('#sr').innerHTML = d.items.length ? d.items.map(s => html`<tr class="click" data-b="${s.billNo}"><td class="mono">${s.billNo}</td><td>${dt(s.at)}</td><td>${s.customerType === 'member' ? html`<span class="mono">${s.beneficiaryId}</span>` : t('sl.public')}</td><td>${s.cashier}</td><td><b>${fmtNum(s.total)}</b></td><td>${fmtNum(s.discount)}</td><td>${s.flags.map(f => html`<span class="badge b-alert">${t('al.' + f)}</span> `)}</td></tr>`).join('') : empty(7).toString();
      $$('#sr tr[data-b]').forEach(r => r.onclick = async () => { const x = await A('GET', '/api/admin/sales/' + encodeURIComponent(r.dataset.b)); const m = modal(html`${receiptHtml(x.sale, x.settings, { screen: true })}${x.returns.length ? html`<h4>${t('sl.returns')}</h4>${x.returns.map(rt => html`<p class="small">${dt(rt.at)} · ${pkr(rt.refund)} · ${rt.reason}</p>`)}` : ''}<p><button class="btn btn-ghost btn-sm" id="rp">${t('rc.print')}</button></p>`); $('#rp', m.el).onclick = () => printHtml(receiptHtml(x.sale, x.settings), '@page{size:80mm auto;margin:0}'); }); };
    ['sd', 'sfl'].forEach(i => $('#' + i).onchange = load); $('#sq').oninput = debounce(load); load();
  }

  /* ---------------- shifts ---------------- */
  async function shifts(am) {
    const d = await A('GET', '/api/admin/shifts');
    mount(am, html`<div class="atop"><h1>${t('adm.shifts')}</h1></div><div class="tbl-wrap"><table class="t"><thead><tr><th>${t('sl.cashier')}</th><th>${t('sh.device')}</th><th>${t('sh.opened')}</th><th>${t('sh.closed')}</th><th>${t('sh.float')}</th><th>${t('sh.expected')}</th><th>${t('sh.counted')}</th><th>${t('sh.diff')}</th></tr></thead><tbody>
      ${d.items.length ? d.items.map(s => html`<tr><td>${s.cashier.name}</td><td class="mono">${s.series}</td><td>${dt(s.openedAt)}</td><td>${s.closedAt ? dt(s.closedAt) : html`<span class="badge b-scheduled">${t('sh.open')}</span>`}</td><td>${fmtNum(s.openingFloat)}</td><td>${fmtNum(s.expected ?? (s.live && s.live.expected))}</td><td>${s.countedCash != null ? fmtNum(s.countedCash) : '—'}</td><td>${s.difference != null ? html`<b class="${s.difference ? 'neg' : ''}">${s.difference > 0 ? '+' : ''}${fmtNum(s.difference)}</b>` : '—'}</td></tr>`) : empty(8)}</tbody></table></div>`);
  }

  /* ---------------- alerts ---------------- */
  async function alerts(am) {
    mount(am, html`<div class="atop"><h1>${t('adm.alerts')}</h1></div><div class="banner info">${t('al.intro')}</div><div class="filters"><select id="as"><option value="open">${t('al.open')}</option><option value="resolved">${t('al.resolved')}</option><option value="">${t('all')}</option></select></div><div class="tbl-wrap"><table class="t"><thead><tr><th>${t('sl.time')}</th><th>${t('al.type')}</th><th>${t('al.ref')}</th><th>${t('al.detail')}</th><th></th></tr></thead><tbody id="ar"></tbody></table></div>`);
    const load = async () => { const d = await A('GET', '/api/admin/alerts?status=' + $('#as').value);
      $('#ar').innerHTML = d.items.length ? d.items.map(a => html`<tr><td>${dt(a.at)}</td><td><span class="badge ${a.severity === 'warn' ? 'b-alert' : 'b-scheduled'}">${t('al.' + a.type)}</span></td><td class="mono">${a.refType === 'card' ? 'PBC-' : ''}${a.refId}</td><td class="small">${kvText(a.detail)}${a.status === 'resolved' ? html`<br><span class="muted">✓ ${a.resolvedBy}: ${a.note}</span>` : ''}</td>
        <td>${a.status === 'open' && d.canResolve ? html`<button class="btn btn-ghost btn-sm" data-id="${a.id}">${t('al.resolve')}</button>` : ''}</td></tr>`).join('') : empty(5).toString();
      $$('#ar [data-id]').forEach(b => b.onclick = () => askNote(t('al.resolve'), t('al.note'), 3, async note => { await A('POST', `/api/admin/alerts/${b.dataset.id}/resolve`, { note }); toast(t('saved'), 'ok'); load(); })); };
    $('#as').onchange = load; load();
  }

  /* ---------------- devices ---------------- */
  async function devices(am) {
    const d = await A('GET', '/api/admin/devices');
    mount(am, html`<div class="atop"><h1>${t('adm.devices')}</h1><button class="btn btn-primary btn-sm" id="da">+ ${t('dv.add')}</button></div><div class="banner info">${t('dv.intro')}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('dv.name')}</th><th>${t('dv.series')}</th><th></th><th>${t('dv.last')}</th><th></th></tr></thead><tbody>${d.items.length ? d.items.map(v => html`<tr><td><b>${v.name}</b></td><td class="mono">${v.series}</td>
        <td>${!v.active ? html`<span class="badge b-rejected">${t('disabled')}</span>` : v.paired ? html`<span class="badge b-approved">${t('dv.paired')}</span>` : html`<span class="badge b-scheduled">${t('dv.unpaired')}</span>`}${v.wipe ? html` <span class="badge b-alert">${t('dv.wipe.pending')}</span>` : ''}</td><td>${v.lastSync ? dt(v.lastSync) : '—'}</td>
        <td class="ct"><button class="btn btn-ghost btn-sm" data-a="${v.active ? 'off' : 'on'}" data-id="${v.id}">${v.active ? t('dv.revoke') : t('enable')}</button><button class="btn btn-ghost btn-sm" data-a="wipe" data-id="${v.id}">${t('dv.wipe')}</button><button class="btn btn-ghost btn-sm" data-a="repair" data-id="${v.id}">${t('dv.repair')}</button></td></tr>`) : empty(5)}</tbody></table></div>`);
    const showCode = code => modal(html`<h3>${t('dv.code')}</h3><p>${t('dv.code.d')}</p><p class="demo-code ltr" style="font-size:2rem;letter-spacing:.2em;text-align:center">${code}</p>`);
    $('#da', am).onclick = () => { const m = modal(html`<h3>${t('dv.add')}</h3><form id="df" novalidate class="form"><div class="field"><label>${t('dv.name')}</label><input name="name"></div><div class="field"><label>${t('dv.series')}</label><input name="series" maxlength="2" dir="ltr" class="ltrinput" style="text-transform:uppercase"><small class="muted">${t('dv.series.d')}</small></div><button class="btn btn-primary">${t('save')}</button></form>`);
      $('#df', m.el).onsubmit = async e => { e.preventDefault(); try { const r = await A('POST', '/api/admin/devices', { name: e.target.name.value, series: e.target.series.value }); m.close(); showCode(r.pairCode); devices(am); } catch (er) { toast(er.data && er.data.error === 'duplicate_series' ? t('e.duplicate_series') : errMsg(er), 'bad'); } }; };
    $$('[data-a]', am).forEach(b => b.onclick = async () => { const a = b.dataset.a, body = a === 'off' ? { active: false } : a === 'on' ? { active: true } : a === 'wipe' ? { wipe: true } : { repair: true };
      if (a === 'wipe' && !confirm(t('dv.wipe.q'))) return; try { const r = await A('POST', '/api/admin/devices/' + b.dataset.id, body); if (r.pairCode) showCode(r.pairCode); devices(am); } catch (er) { fail(er); } });
  }

  /* ---------------- daily report (also the store dashboard) ---------------- */
  async function reports(am, dash) {
    const q = (location.hash.split('date=')[1] || '').slice(0, 10);
    const r = await A('GET', '/api/admin/reports/daily' + (q ? '?date=' + q : ''));
    const row = (k, v) => html`<tr><td>${k}</td><td style="text-align:end"><b>${v}</b></td></tr>`;
    mount(am, html`<div class="atop"><h1>${dash ? t('adm.dash') : t('adm.reports')}</h1><div class="ct"><input type="date" id="rd" value="${r.day}" dir="ltr" style="min-height:42px;border:1.5px solid var(--line);border-radius:var(--r);padding:0 .6rem"></div></div>
    <div class="kpis"><div class="kpi"><div class="num">${fmtNum(r.sales.n)}</div><small>${t('rp.bills')}</small></div><div class="kpi"><div class="num">${fmtNum(r.sales.total)}</div><small>${t('rp.total')}</small></div>
      <div class="kpi"><div class="num">${fmtNum(r.sales.discount)}</div><small>${t('rp.discount')}</small></div><div class="kpi warn"><div class="num">${r.openAlerts}</div><small>${t('al.open')}</small></div>
      <div class="kpi ${r.low.length ? 'bad' : ''}"><div class="num">${r.low.length}</div><small>${t('rp.low')}</small></div><div class="kpi"><div class="num">${r.openShifts}</div><small>${t('sh.open')}</small></div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="box"><h3>${t('rp.day')}</h3><table class="t"><tbody>${row(t('rp.list'), pkr(r.sales.list))}${row(t('rp.discount'), pkr(r.sales.discount))}${row(t('rp.total'), pkr(r.sales.total))}${row(t('rp.refunds') + ' (' + r.returns.n + ')', pkr(r.returns.refund))}
        ${Object.entries(r.byType).map(([k, v]) => row(t('rp.t.' + k) + ' (' + v.n + ')', pkr(v.total)))}${Object.entries(r.byMethod).map(([k, v]) => row(t('pay.' + k) + ' (' + v.n + ')', pkr(v.total)))}</tbody></table></div>
      <div class="box"><h3>${t('rp.month')} · ${r.month.key}</h3><table class="t"><tbody>${row(t('rp.bills'), fmtNum(r.month.sales))}${row(t('rp.total'), pkr(r.month.total))}${row(t('rp.discount'), pkr(r.month.discount))}</tbody></table></div>
      <div class="box"><h3>${t('rp.top')}</h3>${r.top.length ? html`<ul class="list">${r.top.map(x => html`<li><span style="flex:1">${nameOf(x)}</span><span class="muted">×${x.qty}</span><b class="num">${fmtNum(x.amount)}</b></li>`)}</ul>` : html`<p class="muted">${t('none')}</p>`}</div>
      <div class="box"><h3>${t('rp.low')}</h3>${r.low.length ? html`<ul class="list">${r.low.map(x => html`<li><span style="flex:1">${nameOf(x)}</span><b class="${x.qty <= 0 ? 'neg' : 'low'}">${x.qty} ${x.unit}</b></li>`)}</ul>` : html`<p class="muted">${t('none')}</p>`}</div>
      <div class="box"><h3>${t('rp.expiring')}</h3>${r.expiring.length ? html`<ul class="list">${r.expiring.map(x => html`<li><span style="flex:1">${nameOf(x)} <span class="muted">×${x.remaining}</span></span><b class="${x.expired ? 'neg' : 'low'}">${x.expiry}</b></li>`)}</ul>` : html`<p class="muted">${t('none')}</p>`}</div>
      <div class="box"><h3>${t('rp.patterns')}</h3><p class="small muted">${t('rp.patterns.d')}</p>${r.notes.items.length ? html`<ul class="list">${r.notes.items.map(n => html`<li><a class="mono" href="#/admin/cards/${n.card}">PBC-${n.card}</a><span style="flex:1;margin-inline-start:.6rem">${t('rp.n.' + n.kind)}</span><b>${n.n ?? n.spend}</b></li>`)}</ul>` : html`<p class="muted">${t('none')}</p>`}</div>
    </div>`);
    $('#rd', am).onchange = e => { location.hash = (dash ? '#/admin' : '#/admin/reports') + '?date=' + e.target.value; };
  }

  return { pages: { cards, items, sales, shifts, alerts, devices, reports }, cardDetail };
}
