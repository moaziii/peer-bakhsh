/* Staff console: helpline tickets (SLA, assignment, replies, resolve → feedback survey), volunteers, FAQ.
   The "suggestion" box is rule-based advice for the agent. Nothing is sent, routed or closed automatically. */
import { t, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, toast, modal, fmtDate, debounce } from './util.js';

const A = (m, u, b) => api(m, u, b, 'admin');
const dt = iso => fmtDate(iso, true);
const TYPES = ['request', 'store', 'water', 'complaint', 'inquiry', 'donation'];
const STAT = ['open', 'in_progress', 'waiting', 'resolved', 'closed'];

export function helplinePages({ has, errMsg }) {
  const fail = e => toast(errMsg(e), 'bad');
  const empty = n => html`<tr><td colspan="${n}" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;

  async function inbox(am) {
    const q = new URLSearchParams(location.hash.split('?')[1] || ''); const flt = q.get('f') || 'active';
    const d = await A('GET', '/api/admin/tickets' + (flt === 'mine' ? '?mine=1&status=active' : '?status=' + flt));
    const s = d.stats;
    mount(am, html`<div class="atop"><h1>${t('adm.inbox')}</h1><div class="ct">${d.canWrite ? html`<button class="btn btn-primary btn-sm" id="tn">+ ${t('tk.log')}</button>` : ''}</div></div>
      <div class="banner info small">${t('adm.sla', { h: d.slaHours })}</div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="kpi"><div class="num">${s.open}</div><small>${t('tk.s.open')}</small></div><div class="kpi ${s.overdue ? 'bad' : ''}"><div class="num">${s.overdue}</div><small>${t('tk.s.overdue')}</small></div>
        <div class="kpi"><div class="num">${s.avgResolveHours == null ? '—' : s.avgResolveHours + 'h'}</div><small>${t('tk.s.avg')}</small></div><div class="kpi"><div class="num">${s.withinSla == null ? '—' : s.withinSla + '%'}</div><small>${t('tk.s.sla')}</small></div>
        <div class="kpi"><div class="num">${s.rating == null ? '—' : s.rating + ' ★'}</div><small>${t('tk.s.rating')} (${s.rated})</small></div></div>
      <div class="filters" style="margin-top:1rem"><select id="tf">${[['active', t('tk.f.active')], ['mine', t('tk.f.mine')], ['all', t('all')], ...STAT.map(x => [x, t('tks.' + x)])].map(([k, l]) => html`<option value="${k}" ${k === flt ? 'selected' : ''}>${l}</option>`)}</select></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('ct.type')}</th><th>${t('f.name')}</th><th>${t('ct.msg')}</th><th>${t('tk.assignee')}</th><th>${t('adm.status')}</th></tr></thead><tbody>
      ${d.items.length ? d.items.map(x => html`<tr class="click" data-id="${x.id}"><td class="mono">${x.no}<div class="small muted">${fmtDate(x.at, true)}</div></td><td>${t('tk.' + x.type)}${x.priority === 'high' ? html` <span class="badge b-alert">!</span>` : ''}</td><td>${x.name}<div class="small ltr muted">${x.phone}</div></td><td style="max-width:300px" class="small">${x.message.slice(0, 110)}${x.message.length > 110 ? '…' : ''}</td><td class="small">${x.assigneeName || '—'}</td>
        <td><span class="badge b-${x.status === 'resolved' || x.status === 'closed' ? 'resolved' : x.overdue ? 'alert' : 'open'}">${t('tks.' + x.status)}</span>${x.overdue ? html`<div class="small neg">${t('tk.overdue')}</div>` : ''}</td></tr>`) : empty(6)}</tbody></table></div>
      <h2 style="margin:2rem 0 1rem;font-size:1.4rem">${t('adm.vols')}</h2><div class="tbl-wrap"><table class="t"><thead><tr><th>${t('f.name')}</th><th>${t('f.mobile')}</th><th>${t('f.area')}</th><th>${t('vol.skills')}</th></tr></thead><tbody>${d.volunteers.length ? d.volunteers.map(v => html`<tr><td>${v.name}</td><td class="ltr">${v.phone}</td><td>${v.area}</td><td>${v.skills}</td></tr>`) : empty(4)}</tbody></table></div>`);
    $('#tf').onchange = e => { location.hash = '#/admin/inbox?f=' + e.target.value; };
    $$('tr[data-id]', am).forEach(r => r.onclick = () => detail(d.items.find(x => x.id === r.dataset.id), d, () => inbox(am)));
    if (d.canWrite) $('#tn').onclick = () => {
      const m = modal(html`<h3>${t('tk.log')}</h3><form id="nf" novalidate class="form"><div class="row"><div class="field"><label>${t('f.name')}</label><input name="name"></div><div class="field"><label>${t('f.mobile')}</label><input name="phone" dir="ltr" class="ltrinput"></div><div class="field"><label>${t('ct.type')}</label><select name="type">${TYPES.map(k => html`<option value="${k}">${t('tk.' + k)}</option>`)}</select></div></div><div class="field"><label>${t('ct.msg')}</label><textarea name="message"></textarea></div><p><button class="btn btn-primary">${t('save')}</button></p></form>`);
      $('#nf', m.el).onsubmit = async e => { e.preventDefault(); try { await A('POST', '/api/admin/tickets', Object.fromEntries(new FormData(e.target))); m.close(); toast(t('saved'), 'ok'); inbox(am); } catch (x) { fail(x); } };
    };
  }

  function detail(x, d, done) {
    const ur = getLang() === 'ur'; const canW = d.canWrite;
    const sel = (name, opts, cur, lab) => html`<div class="field"><label>${lab}</label><select name="${name}" ${canW ? '' : 'disabled'}>${opts}</select></div>`;
    const hint = x.hint;
    const m = modal(html`<h3><span class="mono">${x.no}</span> · ${x.name} <span class="badge b-${x.status === 'resolved' || x.status === 'closed' ? 'resolved' : 'open'}">${t('tks.' + x.status)}</span></h3>
      <p class="small muted ltr">${x.phone} · ${dt(x.at)} · ${t('tk.due')}: ${dt(x.dueAt)}${x.overdue ? html` <b class="neg">${t('tk.overdue')}</b>` : ''}</p>
      <p style="white-space:pre-wrap">${x.message}</p>
      ${hint && canW && !['resolved', 'closed'].includes(x.status) ? html`<div class="banner info small"><b>${t('tk.hint')}</b> ${t('tk.hint.d')}<br>${t('ct.type')}: ${t('tk.' + hint.type)} · ${t('tk.priority')}: ${t('tk.p.' + hint.priority)}${hint.faq && hint.faq.length ? html`<br>${t('tk.hint.faq')}: ${hint.faq.map(id => { const f = d.faq.find(z => z.id === id); return f ? html`<button type="button" class="btn btn-ghost btn-sm" data-faq="${id}">${ur ? f.qUr : f.qEn}</button> ` : ''; })}` : ''}</div>` : ''}
      <form id="tdf" novalidate class="form"><div class="row">
        ${sel('status', STAT.map(k => html`<option value="${k}" ${k === x.status ? 'selected' : ''}>${t('tks.' + k)}</option>`), x.status, t('adm.status'))}
        ${sel('assignee', html`<option value="">—</option>${d.staff.map(u => html`<option value="${u.id}" ${u.id === x.assignee ? 'selected' : ''}>${u.name}</option>`)}`, x.assignee, t('tk.assignee'))}
        ${sel('type', TYPES.map(k => html`<option value="${k}" ${k === x.type ? 'selected' : ''}>${t('tk.' + k)}</option>`), x.type, t('ct.type'))}
        ${sel('priority', ['normal', 'high'].map(k => html`<option value="${k}" ${k === x.priority ? 'selected' : ''}>${t('tk.p.' + k)}</option>`), x.priority, t('tk.priority'))}</div>
        ${canW ? html`<div class="field"><label>${t('tk.reply')}</label><textarea name="reply" id="rp" placeholder="${t('tk.reply.d')}"></textarea></div><div class="field"><label>${t('tk.note')}</label><input name="note"></div><p><button class="btn btn-primary">${t('save')}</button></p>` : ''}</form>
      ${x.publicReplies.length ? html`<h4>${t('tk.replies')}</h4><ul class="list">${x.publicReplies.map(r => html`<li><span class="small muted">${dt(r.at)} · ${r.by}</span><span style="flex:1">${r.text}</span></li>`)}</ul>` : ''}
      ${x.notes.length ? html`<h4>${t('tk.notes')}</h4><ul class="list">${x.notes.map(r => html`<li><span class="small muted">${dt(r.at)} · ${r.by}</span><span style="flex:1">${r.text}</span></li>`)}</ul>` : ''}
      ${x.survey ? html`<p class="small">${t('tk.survey')}: ${x.survey.rating ? '★'.repeat(x.survey.rating) + (x.survey.comment ? ' — ' + x.survey.comment : '') : t('tk.survey.wait')}</p>` : ''}
      <details><summary class="small">${t('tk.history')}</summary><ul class="list">${x.history.map(h => html`<li><span class="small muted">${dt(h.at)}</span><span style="flex:1" class="small">${h.by} · ${h.action}${h.text ? ' — ' + h.text : ''}</span></li>`)}</ul></details>`);
    $$('[data-faq]', m.el).forEach(b => b.onclick = () => { const f = d.faq.find(z => z.id === b.dataset.faq); if (f) $('#rp', m.el).value = ur ? f.aUr : f.aEn; });
    const f = $('#tdf', m.el); if (canW) f.onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); const body = {};
      for (const k of ['status', 'assignee', 'type', 'priority']) if ((v[k] || '') !== (x[k] || '')) body[k] = v[k];
      if (v.reply && v.reply.trim()) body.reply = v.reply; if (v.note && v.note.trim()) body.note = v.note;
      if (!Object.keys(body).length) return m.close();
      try { await A('POST', '/api/admin/tickets/' + x.id, body); m.close(); toast(t('saved'), 'ok'); done(); } catch (er) { fail(er); } };
  }

  /* ---------------- FAQ ---------------- */
  async function faq(am) {
    const d = await A('GET', '/api/admin/faq'); const ur = getLang() === 'ur';
    mount(am, html`<div class="atop"><h1>${t('adm.faq')}</h1><div class="ct"><button class="btn btn-primary btn-sm" id="fa">+ ${t('faq.add')}</button></div></div><div class="banner info small">${t('faq.d')}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('faq.q')}</th><th>${t('faq.kw')}</th><th></th></tr></thead><tbody>${d.items.length ? d.items.map(f => html`<tr class="click" data-id="${f.id}" ${f.published ? '' : raw('style="opacity:.55"')}><td>${f.order}</td><td><b>${ur ? f.qUr : f.qEn}</b><div class="small muted">${(ur ? f.aUr : f.aEn).slice(0, 100)}…</div></td><td class="small">${(f.keywords || []).join(', ')}</td><td>${f.published ? '' : html`<span class="badge b-info">${t('faq.hidden')}</span>`}</td></tr>`) : empty(4)}</tbody></table></div>`);
    const edit = f => {
      const fld = (k, l, area) => html`<div class="field"><label>${l}</label>${area ? html`<textarea name="${k}">${f ? f[k] : ''}</textarea>` : html`<input name="${k}" value="${f ? f[k] : ''}">`}</div>`;
      const m = modal(html`<h3>${f ? t('faq.edit') : t('faq.add')}</h3><form id="ff" novalidate class="form">${fld('qEn', t('faq.q') + ' (EN)')}${fld('aEn', t('faq.a') + ' (EN)', 1)}${fld('qUr', t('faq.q') + ' (اردو)')}${fld('aUr', t('faq.a') + ' (اردو)', 1)}
        <div class="field"><label>${t('faq.kw')}</label><input name="keywords" value="${f ? (f.keywords || []).join(', ') : ''}"></div><div class="row"><div class="field"><label>#</label><input name="order" type="number" dir="ltr" value="${f ? f.order : d.items.length + 1}"></div><label class="chk"><input type="checkbox" name="published" ${!f || f.published ? 'checked' : ''}> ${t('faq.published')}</label></div>
        <p><button class="btn btn-primary">${t('save')}</button> ${f ? html`<button type="button" class="btn btn-danger" id="fd">${t('remove')}</button>` : ''}</p></form>`);
      $('#ff', m.el).onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); v.published = e.target.published.checked; try { await A('POST', '/api/admin/faq' + (f ? '/' + f.id : ''), v); m.close(); toast(t('saved'), 'ok'); faq(am); } catch (x) { fail(x); } };
      const fd = $('#fd', m.el); if (fd) fd.onclick = async () => { if (!confirm(t('faq.confirm'))) return; try { await A('POST', '/api/admin/faq/' + f.id, { remove: true }); m.close(); faq(am); } catch (x) { fail(x); } };
    };
    $('#fa').onclick = () => edit(null); $$('tr[data-id]', am).forEach(r => r.onclick = () => edit(d.items.find(x => x.id === r.dataset.id)));
  }

  return { pages: { inbox, faq } };
}
