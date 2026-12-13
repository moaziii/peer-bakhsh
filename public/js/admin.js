/* Staff console: login + 2FA, dashboard, applications workflow, people, inbox, outbox, audit, users, settings.
   The console RECOMMENDS (screening advice, flags, checklists). Only authorised humans decide. */
import { t, pair, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, tokens, toast, modal, blobUrl, fmtDate, fmtNum, statusBadge, sendOrQueue, debounce, ApiError, NetError, readImage } from './util.js';
import { wizard } from './wizard.js';
import { storePages } from './store_admin.js';
import { purchasePages } from './purchase_admin.js';
import { accountsPages } from './accounts_admin.js';
import { helplinePages } from './helpline_admin.js';

let ME = null, PERMS = [];
const has = p => PERMS.includes('*') || PERMS.includes(p);
const NAV = [
  ['', 'adm.dash', () => true, 'M3 12l9-8 9 8M5 10v10h14V10'],
  ['applications', 'adm.apps', () => has('app.read') || has('app.read.assigned') || has('app.read.limited'), 'M5 4h14v16H5zM9 9h6M9 13h6'],
  ['new', 'adm.new', () => has('app.create'), 'M12 5v14M5 12h14'],
  ['people', 'adm.people', () => has('people.read'), 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M16 11a3 3 0 1 0 0-6'],
  ['inbox', 'adm.inbox', () => has('tickets.read'), 'M3 6h18v12H3zM3 7l9 7 9-7'],
  ['outbox', 'adm.outbox', () => has('outbox.read'), 'M4 12l16-8-6 16-3-7z'],
  ['audit', 'adm.audit', () => has('audit.read'), 'M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6z'],
  ['users', 'adm.users', () => has('users.manage'), 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6'],
  ['settings', 'adm.settings', () => has('settings.manage'), 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-4-2 1-2-1-1-2h-4l-1 2-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1 1 2h4l1-2 2-1 2 1 2-4-2-1z'],
];
const NAV2 = [
  ['pos', 'adm.pos', () => has('pos.sell'), 'M4 7h16v10H4zM8 21h8M12 17v4'],
  ['cards', 'adm.cards', () => has('cards.read'), 'M3 6h18v12H3zM3 10h18M7 15h4'],
  ['items', 'adm.items', () => has('items.read'), 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8'],
  ['sales', 'adm.sales', () => has('sales.read'), 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],
  ['shifts', 'adm.shifts', () => has('shifts.read'), 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z'],
  ['alerts', 'adm.alerts', () => has('alerts.manage') || has('reports.read'), 'M12 4l9 16H3zM12 10v4M12 17v.5'],
  ['reports', 'adm.reports', () => has('reports.read'), 'M5 20V10M12 20V4M19 20v-7'],
  ['devices', 'adm.devices', () => has('devices.manage'), 'M7 3h10v18H7zM11 18h2'],
];
NAV.splice(4, 0, ...NAV2);
const NAV3 = [
  ['suppliers', 'adm.suppliers', () => has('purch.read'), 'M3 21V8l9-5 9 5v13M9 21v-6h6v6'],
  ['purchases', 'adm.purchases', () => has('purch.read'), 'M6 6h15l-2 9H8zM6 6L5 3H2M9 20h.01M17 20h.01'],
  ['payables', 'adm.payables', () => has('purch.read') || has('acct.read'), 'M4 5h16v14H4zM4 10h16M8 15h3'],
  ['accounts', 'adm.accounts', () => has('acct.read'), 'M12 3v18M17 7H9.500a2.500 2.500 0 0 0 0 5h5a2.500 2.500 0 0 1 0 5H6'],
  ['ledger', 'adm.ledger', () => has('acct.read'), 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3'],
  ['faq', 'adm.faq', () => has('faq.manage'), 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 17v.5'],
];
NAV.splice(NAV.findIndex(n => n[0] === 'outbox'), 0, ...NAV3);
const errMsg = e => e instanceof NetError ? t('err.offline') : (e instanceof ApiError && t('e.' + e.data.error) !== 'e.' + e.data.error) ? t('e.' + e.data.error) : t('err.generic');

/* ============ entry ============ */
const SP = storePages({ has: p => has(p), errMsg });
const P3S = [purchasePages, accountsPages, helplinePages].map(f => f({ has: p => has(p), errMsg }));
const P3PAGES = Object.assign({}, ...P3S.map(x => x.pages)), P3DET = Object.assign({}, ...P3S.map(x => x.details || {}));

export async function adminRoute(parts, root, { onLang }) {
  document.body.classList.add('admin');
  if (parts[0] === 'login') return login(root);
  if (!tokens.admin) { location.hash = '#/admin/login'; return; }
  if (!ME) {
    try { const m = await api('GET', '/api/admin/me', null, 'admin'); ME = m.user; PERMS = m.perms; ME.rules = m.rules; }
    catch (e) { if (e instanceof NetError) return mount(root, html`<div class="login"><div class="panel"><div class="banner warn">${t('err.offline')}</div></div></div>`); return; }
  }
  if (!$('.shell', root)) shell(root, onLang);
  const page = parts[0] || '';
  $$('.side nav a', root).forEach(a => a.toggleAttribute('aria-current', a.dataset.k === page || (page === 'applications' && a.dataset.k === 'applications')));
  if (page === 'applications') $$('.side nav a', root).forEach(a => a.setAttribute('aria-current', a.dataset.k === 'applications' ? 'page' : 'false'));
  else $$('.side nav a', root).forEach(a => { a.dataset.k === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('.side', root).classList.remove('open');
  const am = $('#am', root); am.innerHTML = '<p class="muted">…</p>';
  try {
    if (page === '') await dashboard(am);
    else if (page === 'applications' && parts[1]) await appDetail(am, parts[1]);
    else if (page === 'applications') await appList(am);
    else if (page === 'new') { if (!has('app.create')) return forbidden(am); mount(am, html`<div class="atop"><h1>${t('adm.new')}</h1></div><div class="banner info">${t('adm.new.d')}</div><div id="wzh" style="max-width:820px"></div>`); await wizard($('#wzh', am), { staff: true }); }
    else if (page === 'cards' && parts[1]) await SP.cardDetail(am, parts[1]);
    else if (P3DET[page] && parts[1]) { if (!NAV.find(n => n[0] === page && n[2]())) return forbidden(am); await P3DET[page](am, parts[1]); }
    else if (P3PAGES[page]) { if (!NAV.find(n => n[0] === page && n[2]())) return forbidden(am); await P3PAGES[page](am); }
    else if (SP.pages[page]) { if (!NAV.find(n => n[0] === page && n[2]())) return forbidden(am); await SP.pages[page](am); }
    else if (page === 'people') await people(am);
    else if (page === 'outbox') await outbox(am);
    else if (page === 'audit') await auditPage(am);
    else if (page === 'users') await users(am);
    else if (page === 'settings') await settings(am);
    else forbidden(am);
  } catch (e) { if (e instanceof ApiError && e.status === 403) forbidden(am); else if (!(e instanceof ApiError && e.status === 401)) mount(am, html`<div class="banner bad">${errMsg(e)}</div>`); }
}
const forbidden = am => mount(am, html`<div class="banner bad">${t('e.forbidden')}</div>`);

function shell(root, onLang) {
  mount(root, html`<div class="shell"><aside class="side" id="side"><a class="brand" href="#/admin" style="padding-inline:1.2rem"><img class="logo plate" src="/img/logo-256.png" width="40" height="40" alt=""><span>${t('brand')}<small>${t('adm.console')}</small></span></a>
    <nav>${NAV.filter(n => n[2]()).map(([k, l, , d]) => html`<a href="${k === 'pos' ? '#/pos' : '#/admin' + (k ? '/' + k : '')}" data-k="${k}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>${t(l)}</a>`)}</nav>
    <div class="who"><b>${ME.name}</b><br><span class="muted" style="color:#9fb3a8">${t('role.' + ME.role)}</span>
      <div class="ct" style="margin-top:.8rem"><button class="btn btn-sm btn-ghost" id="lng" style="--bd:rgba(255,255,255,.25);--fg:#fff">${getLang() === 'ur' ? 'English' : 'اردو'}</button><button class="btn btn-sm btn-ghost" id="lo" style="--bd:rgba(255,255,255,.25);--fg:#fff">${t('adm.logout')}</button></div>
      <p style="margin:.8rem 0 0"><a href="#/" style="font-size:.82rem;padding:0;display:inline">← ${t('adm.site')}</a></p></div></aside>
    <div style="min-width:0"><div style="padding:.6rem 1rem;display:flex;gap:.5rem" class="a-menu-bar"><button class="btn btn-sm btn-ghost a-menu" id="am-btn" aria-label="menu">☰</button></div><main class="main-a" id="am"></main></div></div>`);
  $('#am-btn', root).onclick = () => $('#side', root).classList.toggle('open');
  $('#lng', root).onclick = onLang;
  $('#lo', root).onclick = async () => { try { await api('POST', '/api/admin/logout', {}, 'admin'); } catch { } tokens.admin = null; ME = null; PERMS = []; location.hash = '#/admin/login'; };
}
export const resetAdmin = () => { ME = null; PERMS = []; };

/* ============ login + 2FA ============ */
function login(root) {
  ME = null;
  mount(root, html`<div class="login"><div class="panel reveal"><img class="logo-lg" src="/img/logo-256.png" width="96" height="96" alt=""><div class="eyebrow">${t('brand')}</div><h2>${t('adm.login')}</h2>
    <form id="l1" novalidate><div class="field"><label for="lu">${t('adm.user')}</label><input id="lu" class="ltrinput" dir="ltr" autocomplete="username"></div>
      <div class="field"><label for="lp">${t('adm.pass')}</label><input id="lp" type="password" class="ltrinput" dir="ltr" autocomplete="current-password"></div>
      <button class="btn btn-primary" style="width:100%">${t('adm.continue')}</button></form>
    <form id="l2" hidden novalidate><div id="ld"></div><div class="field"><label for="lc">${t('adm.2fa')}</label><input id="lc" class="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
      <button class="btn btn-primary" style="width:100%">${t('otp.verify')}</button></form>
    <p class="small muted" style="margin-top:1rem">${t('adm.2fa.d')}</p><p><a class="link small" href="#/">← ${t('adm.site')}</a></p></div></div>`);
  let ch = '';
  $('#l1', root).onsubmit = async e => { e.preventDefault();
    try { const r = await api('POST', '/api/admin/login', { username: $('#lu').value, password: $('#lp').value }); ch = r.challenge;
      $('#l1').hidden = true; $('#l2').hidden = false; $('#lc').focus();
      $('#ld').innerHTML = (r.devCode ? html`<div class="banner warn"><b>${t('otp.demo')}</b> ${t('otp.demo.d')}<br><span class="demo-code">${r.devCode}</span></div>` : html`<div class="banner info">${t('otp.staff')}</div>`).toString();
    } catch (er) { toast(er instanceof ApiError && er.status === 429 ? t('e.locked') : er instanceof ApiError ? t('adm.badcred') : errMsg(er), 'bad'); } };
  $('#l2', root).onsubmit = async e => { e.preventDefault();
    try { const r = await api('POST', '/api/admin/verify2fa', { challenge: ch, code: $('#lc').value }); tokens.admin = r.token; const nx = sessionStorage.getItem('pb_next'); sessionStorage.removeItem('pb_next'); location.hash = nx || '#/admin'; }
    catch { toast(t('err.otp'), 'bad'); } };
}

/* ============ dashboard ============ */
async function dashboard(am) {
  const noApp = !(has('app.read') || has('app.read.assigned') || has('app.read.limited'));
  if (noApp && has('reports.read')) return SP.pages.reports(am, true);
  if (noApp) return mount(am, html`<div class="atop"><h1>${t('adm.dash')}</h1></div><div class="banner info">${t('adm.later')}</div>`);
  const d = await api('GET', '/api/admin/dashboard', null, 'admin');
  const max = Math.max(1, ...d.series.map(x => x.n));
  mount(am, html`<div class="atop"><h1>${t('adm.dash')}</h1><div class="ct"><a class="btn btn-primary btn-sm" href="#/admin/applications?mine=1">${t('adm.mine')} · ${d.mine}</a></div></div>
  <div class="kpis">
    <a class="kpi" href="#/admin/applications?status=under_review" style="text-decoration:none"><div class="num">${d.byStatus.under_review + d.byStatus.received}</div><small>${t('st.under_review')}</small></a>
    <a class="kpi warn" href="#/admin/applications?status=info_required" style="text-decoration:none"><div class="num">${d.byStatus.info_required}</div><small>${t('st.info_required')}</small></a>
    <a class="kpi" href="#/admin/applications?status=scheduled" style="text-decoration:none"><div class="num">${d.byStatus.scheduled}</div><small>${t('st.scheduled')}</small></a>
    <div class="kpi warn"><div class="num">${d.awaitingDecision}</div><small>${t('adm.await')}</small></div>
    <a class="kpi bad" href="#/admin/applications?flagged=1" style="text-decoration:none"><div class="num">${d.flagged}</div><small>${t('adm.flagged')}</small></a>
    <a class="kpi bad" href="#/admin/applications?priority=emergency" style="text-decoration:none"><div class="num">${d.emergency}</div><small>${t('pr.emergency')}</small></a>
    <div class="kpi"><div class="num">${d.byStatus.approved}</div><small>${t('st.approved')}</small></div>
    <div class="kpi"><div class="num">${d.byStatus.rejected}</div><small>${t('st.rejected')}</small></div>
  </div>
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
    <div class="box"><h3>${t('adm.last14')}</h3><div class="bars">${d.series.map(x => html`<i style="height:${Math.max(3, x.n / max * 100)}%" data-t="${x.d.slice(5)} · ${x.n}"></i>`)}</div></div>
    <div class="box"><h3>${t('adm.areas')}</h3>${d.areas.length ? html`<ul class="list">${d.areas.map(([a, n]) => html`<li><span style="flex:1">${a}</span><b class="num">${n}</b></li>`)}</ul>` : html`<p class="muted">${t('none')}</p>`}</div>
    <div class="box"><h3>${t('adm.ops')}</h3><dl class="kv"><dt>${t('adm.tickets')}</dt><dd>${d.tickets.open} ${d.tickets.overdue ? html`<span class="badge b-alert">${d.tickets.overdue} ${t('adm.overdue')}</span>` : ''}</dd><dt>${t('adm.outq')}</dt><dd>${d.outboxQueued}</dd><dt>${t('adm.vols')}</dt><dd>${d.volunteers}</dd></dl></div>
  </div>
  <div class="banner info" style="margin-top:1.4rem">${t('gov.banner')}</div>`);
}

/* ============ applications list ============ */
async function appList(am) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  mount(am, html`<div class="atop"><h1>${t('adm.apps')}</h1></div>
    <div class="filters"><input id="fq" type="search" placeholder="${t('adm.search')}" value="${qs.get('q') || ''}">
      <select id="fs"><option value="">${t('adm.allstatus')}</option>${['received', 'under_review', 'info_required', 'scheduled', 'pending_second_approval', 'approved', 'rejected'].map(s => html`<option value="${s}" ${qs.get('status') === s ? 'selected' : ''}>${t('st.' + s)}</option>`)}</select>
      <select id="fp"><option value="">${t('adm.allprio')}</option>${['emergency', 'normal', 'low'].map(s => html`<option value="${s}" ${qs.get('priority') === s ? 'selected' : ''}>${t('pr.' + s)}</option>`)}</select>
      <label class="chk"><input type="checkbox" id="ff" ${qs.get('flagged') === '1' ? 'checked' : ''}> ${t('adm.flagged')}</label>
      <label class="chk"><input type="checkbox" id="fm" ${qs.get('mine') === '1' ? 'checked' : ''}> ${t('adm.mine')}</label></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('adm.ref')}</th><th>${t('f.fullName')}</th><th>${t('f.area')}</th><th>${t('adm.status')}</th><th>${t('adm.prio')}</th><th>${t('adm.score')}</th><th>${t('adm.flags')}</th><th>${t('adm.assignee')}</th><th>${t('adm.age')}</th></tr></thead><tbody id="rows"></tbody></table></div><p class="muted small" id="cnt"></p>`);
  const load = async () => {
    const p = new URLSearchParams(); const q = $('#fq').value.trim(); if (q) p.set('q', q); if ($('#fs').value) p.set('status', $('#fs').value); if ($('#fp').value) p.set('priority', $('#fp').value); if ($('#ff').checked) p.set('flagged', '1'); if ($('#fm').checked) p.set('mine', '1');
    try {
      const d = await api('GET', '/api/admin/applications?' + p, null, 'admin');
      $('#rows').innerHTML = d.items.length ? d.items.map(a => html`<tr class="click" data-ref="${a.ref}"><td class="mono">${a.ref}</td><td><b>${a.name}</b><div class="small muted ltr">${a.cnic}</div></td><td>${a.area}</td><td>${statusBadge(a.status)}</td><td><span class="badge b-${a.priority}">${t('pr.' + a.priority)}</span></td><td><b class="num">${a.score}</b></td><td>${a.flags ? html`<span class="badge b-alert">${a.flags}</span>` : '—'}</td><td>${a.assignee || '—'}</td><td class="num">${a.ageDays}d</td></tr>`).join('') : `<tr><td colspan="9" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;
      $('#cnt').textContent = t('adm.count', { n: d.total });
      $$('#rows tr[data-ref]').forEach(r => r.onclick = () => location.hash = '#/admin/applications/' + r.dataset.ref);
    } catch (e) { toast(errMsg(e), 'bad'); }
  };
  $('#fq').oninput = debounce(load, 350); ['fs', 'fp', 'ff', 'fm'].forEach(i => $('#' + i).onchange = load); load();
}

/* ============ application detail + workflow ============ */
async function appDetail(am, ref) {
  const a = await api('GET', '/api/admin/applications/' + ref, null, 'admin');
  const sc = a.screening, final = ['approved', 'rejected'].includes(a.status);
  const verified = a.calls.some(c => c.outcome === 'verified') || a.visits.some(v => v.recommendation === 'verified');
  const steps = [['application', true], ['screening', true], ['call', a.calls.length > 0], ['visit', a.visits.length > 0], ['decision', final], ['notify', final]];
  const nowIdx = steps.findIndex((s, i) => i >= 2 && !s[1]);
  const docsOf = a.docs;
  const L = e => pair(e);
  mount(am, html`<div class="atop"><div><a class="link small" href="#/admin/applications">← ${t('adm.apps')}</a><h1 style="margin-top:.3rem">${a.applicant.fullName}</h1>
    <div class="ct"><span class="mono">${a.ref}</span>${statusBadge(a.status)}<span class="badge b-${sc.priority}">${t('pr.' + sc.priority)}</span>${a.beneficiaryId ? html`<span class="badge b-approved">${a.beneficiaryId}</span>` : ''}${a.channel === 'staff' ? html`<span class="pill">${t('adm.assisted')}</span>` : ''}${a.reapplication ? html`<span class="pill">${t('adm.reapp')}</span>` : ''}</div></div>
    <div class="ct"><a class="btn btn-primary btn-sm" href="tel:${a.applicant.mobile}" id="tel">📞 ${t('adm.call')} <span class="ltr">${a.applicant.mobile}</span></a></div></div>
  <ol class="track" style="margin-bottom:1.4rem">${steps.map(([k, done], i) => html`<li class="${done ? 'done' : i === nowIdx ? 'now' : ''}">${i + 1}. ${t('wf.' + k)}</li>`)}</ol>
  <div class="two"><div class="stack">

    <div class="box"><h3>${t('adm.screen')} <span class="pill">${t('adm.advisory')}</span></h3>
      <div class="score"><div class="dial" style="--p:${sc.score}"><b class="num">${sc.score}</b></div><div><div class="small muted">${t('adm.scorelabel')}</div><div class="badge b-${sc.priority}">${t('pr.' + sc.priority)}</div><div class="small muted" style="margin-top:.4rem">${sc.version}</div></div></div>
      <div class="banner info small">${t('adm.advisory.d')}</div>
      ${sc.factors.map(f => html`<div class="factor"><span>${L(f)}</span><b class="num">${f.points}/${f.max}</b><div class="meter"><i style="width:${f.max ? f.points / f.max * 100 : 0}%"></i></div></div>`)}
      <h3 style="margin-top:1.2rem">${t('adm.flags')}</h3>
      ${sc.flags.length ? sc.flags.map(f => html`<div class="flag"><span class="badge b-${f.severity}">${t('sev.' + f.severity)}</span><span>${L(f)}</span></div>`) : html`<p class="muted small">${t('adm.noflags')}</p>`}</div>

    <div class="box"><h3>${t('adm.details')}</h3><div class="row" style="gap:1.5rem">
      <dl class="kv"><dt>${t('f.guardian')}</dt><dd>${a.applicant.guardianName}</dd><dt>${t('f.cnic')}</dt><dd class="ltr">${a.applicant.cnicFmt}</dd><dt>${t('f.dob')}</dt><dd>${a.applicant.dob}</dd><dt>${t('f.mobile')}</dt><dd class="ltr">${a.applicant.mobile}</dd><dt>${t('f.marital')}</dt><dd>${t('ms.' + a.applicant.maritalStatus)}</dd>
        <dt>${t('f.address')}</dt><dd>${a.address.text}, ${a.address.area}${a.address.lat ? html` · <a class="link ltr" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${a.address.lat}&mlon=${a.address.lng}#map=17/${a.address.lat}/${a.address.lng}">📍 map</a>` : ''}</dd></dl>
      <dl class="kv"><dt>${t('f.size')}</dt><dd>${a.family.size}</dd><dt>${t('f.children')}</dt><dd>${a.family.children}</dd><dt>${t('f.elderly')}</dt><dd>${a.family.elderly}</dd><dt>${t('f.widows')}</dt><dd>${a.family.widows}</dd><dt>${t('f.orphans')}</dt><dd>${a.family.orphans}</dd><dt>${t('f.disabled')}</dt><dd>${a.family.disabled}</dd><dt>${t('f.chronic')}</dt><dd>${a.family.chronicIllness ? t('yes') : t('no')}</dd>
        <dt>${t('f.income')}</dt><dd>PKR ${fmtNum(a.economy.monthlyIncome)}</dd><dt>${t('f.earners')}</dt><dd>${a.economy.earners}</dd><dt>${t('f.source')}</dt><dd>${a.economy.incomeSource || '—'}</dd><dt>${t('f.housing')}</dt><dd>${t('hs.' + a.economy.housing)}</dd><dt>${t('f.debt')}</dt><dd>PKR ${fmtNum(a.economy.debt)}</dd>
        <dt>${t('f.needs')}</dt><dd>${a.needs.items.map(i => t('need.' + i)).join('، ')}${a.needs.emergency ? html` <span class="badge b-emergency">${t('f.emergency')}</span>` : ''}</dd>${a.needs.note ? html`<dt>${t('f.note')}</dt><dd>${a.needs.note}</dd>` : ''}</dl></div></div>

    <div class="box"><h3>${t('adm.docs')}</h3><div class="thumbs" id="thumbs">${docsOf.map(d => html`<button data-doc="${d.id}" data-mime="${d.mime}" title="${t('doc.' + d.type)}"><img alt="" style="background:var(--paper-2)"><span>${t('doc.' + d.type)}</span></button>`)}</div>
      <p class="small muted" style="margin-top:.6rem">${t('adm.docs.d')}</p></div>

    <div class="box"><h3>${t('adm.refs')}</h3><ul class="list">${a.references.map((r, i) => html`<li><span style="flex:1"><b>${r.name}</b> · ${r.relation || ''}<br><a class="link ltr" href="tel:${r.phone}">📞 ${r.phone}</a></span></li>`)}</ul></div>

    <div class="box"><h3>${t('wf.call')}</h3>
      ${a.calls.length ? html`<ul class="tl">${a.calls.map(c => html`<li><time>${fmtDate(c.at, true)} · ${c.by.name}</time><span class="badge b-${c.outcome === 'verified' ? 'verified' : c.outcome === 'inconsistent' ? 'alert' : 'warn'}">${t('co.' + c.outcome)}</span> ${t('with.' + c.with)} ${c.notes ? '— ' + c.notes : ''}<div class="small muted">${Object.entries(c.checklist).filter(([, v]) => v).map(([k]) => '✓ ' + t('cl.' + k)).join('  ')}</div></li>`)}</ul>` : html`<p class="muted small">${t('none')}</p>`}
      ${a.canCall && !final ? html`<form id="callf" class="form" style="margin-top:1rem" novalidate><div class="banner info small">${t('call.guide')}</div>
        <div class="row"><div class="field"><label>${t('call.with')}</label><select name="with"><option value="applicant">${t('with.applicant')}</option>${a.references.map((r, i) => html`<option value="reference${i}">${t('with.reference' + i)} — ${r.name}</option>`)}</select></div>
        <div class="field"><label>${t('call.outcome')}</label><select name="outcome">${['verified', 'unreachable', 'inconsistent', 'refused'].map(o => html`<option value="${o}">${t('co.' + o)}</option>`)}</select></div></div>
        <div class="chips" style="margin-bottom:1rem">${['identity', 'household', 'income', 'need'].map(k => html`<label class="chk"><input type="checkbox" name="${k}"> ${t('cl.' + k)}</label>`)}</div>
        <div class="field"><label>${t('call.notes')}</label><textarea name="notes"></textarea></div><div class="field" style="max-width:200px"><label>${t('call.min')}</label><input name="min" type="number" min="0" class="ltrinput"></div>
        <button class="btn btn-primary btn-sm">${t('call.save')}</button></form>` : ''}</div>

    <div class="box"><h3>${t('wf.visit')}</h3>
      ${a.visits.length ? html`<ul class="tl">${a.visits.map(v => html`<li><time>${fmtDate(v.at, true)} · ${v.by.name}${v.capturedAt && v.capturedAt !== v.at ? ' · ' + t('vis.captured') + ' ' + fmtDate(v.capturedAt, true) : ''}</time><span class="badge b-${v.recommendation}">${t('rec.' + v.recommendation)}</span> ${v.notes}
        <div class="small muted">${v.gps ? html`<span class="ltr">📍 ${v.gps.lat.toFixed(5)}, ${v.gps.lng.toFixed(5)}${v.gps.accuracy ? ' ±' + Math.round(v.gps.accuracy) + 'm' : ''}</span>` : t('vis.nogps')} · ${Object.entries(v.checklist).filter(([, x]) => x).map(([k]) => '✓ ' + t('vc.' + k)).join('  ')}</div></li>`)}</ul>` : html`<p class="muted small">${t('none')}</p>`}
      ${a.canVisit && !final ? html`<form id="visf" class="form" style="margin-top:1rem" novalidate><div class="banner info small">${t('vis.offline')}</div>
        <div class="ct" style="margin-bottom:1rem"><button type="button" class="btn btn-ghost btn-sm" id="vgps">📍 ${t('f.gps')}</button><span class="small ltr muted" id="vgo"></span></div>
        <div class="chips" style="margin-bottom:1rem">${['homeMatches', 'familyMatches', 'incomeMatches', 'needGenuine'].map(k => html`<label class="chk"><input type="checkbox" name="${k}"> ${t('vc.' + k)}</label>`)}</div>
        <div class="field"><label>${t('call.notes')}</label><textarea name="notes"></textarea></div>
        <div class="field"><label>${t('vis.photos')}</label><input type="file" id="vph" accept="image/*" capture="environment" multiple></div>
        <div class="field"><label>${t('vis.rec')}</label><select name="recommendation">${['verified', 'suspicious', 'reject'].map(o => html`<option value="${o}">${t('rec.' + o)}</option>`)}</select></div>
        <button class="btn btn-primary btn-sm">${t('vis.save')}</button></form>` : ''}</div>

    <div class="box"><h3>${t('adm.timeline')}</h3><ul class="tl">${[...a.timeline].reverse().map(x => html`<li><time>${fmtDate(x.at, true)}${x.by ? ' · ' + x.by.name : ''}</time>${x.text}</li>`)}</ul></div>
  </div>

  <aside class="stack sticky">
    <div class="box"><h3>${t('adm.decision')}</h3>
      ${final ? html`<div class="banner ${a.status === 'approved' ? 'ok' : 'bad'}"><b>${t('st.' + a.status)}</b>${a.beneficiaryId ? html`<br>${t('adm.benid')}: <b class="ltr">${a.beneficiaryId}</b><br><span class="small">${t('adm.card.pending')}</span>` : ''}</div>`
      : html`<p class="small">${verified ? html`<span class="badge b-verified">${t('adm.verified')}</span>` : html`<span class="badge b-warn">${t('adm.notverified')}</span>`}</p>
        ${a.pendingApproval ? html`<div class="banner warn small">${t('adm.pending2', { name: a.pendingApproval.name })}</div>` : ''}
        ${ME.rules.twoPersonApproval ? html`<p class="small muted">${t('adm.twoperson')}</p>` : ''}`}
      ${a.canDecide && !final ? html`<form id="decf" novalidate><div class="field"><label>${t('adm.reason')}</label><textarea name="reason" placeholder="${t('adm.reason.ph')}"></textarea></div>
        ${!verified && ME.rules.requireVerificationBeforeApproval ? html`<div class="field"><label>${t('adm.override')}</label><textarea name="override" placeholder="${t('adm.override.ph')}"></textarea><span class="hint">${t('adm.override.h')}</span></div>` : ''}
        <div class="field"><label>${t('adm.rejcat')}</label><select name="category">${Object.entries(a.rejectCategories).map(([k, v]) => html`<option value="${k}">${L(v)}</option>`)}</select></div>
        <div class="stack" style="gap:.6rem"><button type="button" class="btn btn-primary" data-act="approve">✓ ${t('adm.approve')}</button><button type="button" class="btn btn-ghost" data-act="info">? ${t('adm.askinfo')}</button><button type="button" class="btn btn-danger" data-act="reject">✕ ${t('adm.reject')}</button></div>
        <p class="small muted" style="margin-top:.8rem">${t('adm.human')}</p></form>` : (!final ? html`<p class="muted small">${t('adm.cantdecide')}</p>` : '')}
      ${final && ME.role === 'super_admin' ? html`<form id="reopen"><div class="field"><label>${t('adm.reopen')}</label><textarea name="reason"></textarea></div><button class="btn btn-ghost btn-sm">${t('adm.reopen.b')}</button></form>` : ''}
      ${a.decisions.length ? html`<h3 style="margin-top:1.2rem">${t('adm.declog')}</h3><ul class="tl">${a.decisions.map(d => html`<li><time>${fmtDate(d.at, true)} · ${d.by.name} (${t('role.' + d.by.role)})</time><b>${t('dec.' + d.action)}</b>${d.stage && d.stage !== 'single' ? ' · ' + d.stage : ''}${d.override ? html` <span class="badge b-warn">${t('adm.overridden')}</span>` : ''}<br>${d.reason}</li>`)}</ul>` : ''}</div>

    ${!final ? html`<div class="box"><h3>${t('adm.assign')}</h3>
      ${a.canAssign ? html`<div class="field"><select id="asg"><option value="">—</option>${a.verifiers.map(v => html`<option value="${v.id}" ${v.id === a.assigneeId ? 'selected' : ''}>${v.name}</option>`)}</select></div>` : html`<p class="small">${a.assigneeId ? '✓' : '—'}</p>`}
      <h3 style="margin-top:1rem">${t('adm.schedule')}</h3>
      <form id="schf"><div class="row" style="grid-template-columns:1fr 1fr"><select name="type"><option value="call">${t('wf.call')}</option><option value="visit">${t('wf.visit')}</option></select><input type="datetime-local" name="at" class="ltrinput" required></div><button class="btn btn-ghost btn-sm" style="margin-top:.6rem">${t('adm.schedule.b')}</button></form>
      ${a.schedule.length ? html`<ul class="list small">${a.schedule.map(s => html`<li>${t('wf.' + s.type)} · ${fmtDate(s.at, true)}</li>`)}</ul>` : ''}</div>` : ''}
  </aside></div>`);

  /* thumbnails: fetched with the staff token (never a public URL) */
  $$('#thumbs button', am).forEach(async b => {
    const img = $('img', b);
    if (b.dataset.mime === 'application/pdf') { img.replaceWith(Object.assign(document.createElement('div'), { textContent: 'PDF', style: 'height:90px;display:grid;place-items:center;font-weight:700' })); }
    try { const u = await blobUrl('/api/admin/doc/' + b.dataset.doc, 'admin'); if (b.dataset.mime === 'application/pdf') { b.onclick = () => window.open(u, '_blank'); return; } img.src = u; b.onclick = () => modal(html`<img src="${u}" alt="">`); } catch { }
  });
  const reload = () => appDetail(am, ref);

  const cf = $('#callf', am); if (cf) cf.onsubmit = async e => { e.preventDefault(); const f = new FormData(cf);
    try { await api('POST', `/api/admin/applications/${ref}/call`, { with: f.get('with'), outcome: f.get('outcome'), notes: f.get('notes'), durationSec: (Number(f.get('min')) || 0) * 60, checklist: Object.fromEntries(['identity', 'household', 'income', 'need'].map(k => [k, f.get(k) === 'on'])) }, 'admin'); toast(t('saved'), 'ok'); reload(); } catch (er) { toast(errMsg(er), 'bad'); } };

  const vf = $('#visf', am); if (vf) {
    let gps = null; const go = $('#vgo', am);
    $('#vgps', am).onclick = () => { if (!navigator.geolocation) return toast(t('err.gps'), 'bad'); navigator.geolocation.getCurrentPosition(p => { gps = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }; go.textContent = `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} ±${Math.round(gps.accuracy)}m`; }, () => toast(t('err.gps'), 'bad'), { enableHighAccuracy: true, timeout: 12000 }); };
    vf.onsubmit = async e => { e.preventDefault(); const f = new FormData(vf); const photos = [];
      for (const file of $('#vph', am).files) { try { photos.push((await readImage(file, 1280)).dataUrl); } catch { } }
      const body = { clientId: crypto.randomUUID(), capturedAt: new Date().toISOString(), gps, notes: f.get('notes'), recommendation: f.get('recommendation'), photos, checklist: Object.fromEntries(['homeMatches', 'familyMatches', 'incomeMatches', 'needGenuine'].map(k => [k, f.get(k) === 'on'])) };
      try { const r = await sendOrQueue({ method: 'POST', url: `/api/admin/applications/${ref}/visit`, kind: 'admin', body, onDoneToast: 'vis.synced' }); toast(r.queued ? t('queued') : t('saved'), 'ok'); if (!r.queued) reload(); else vf.reset(); } catch (er) { toast(errMsg(er), 'bad'); } };
  }

  const df = $('#decf', am); if (df) $$('[data-act]', df).forEach(b => b.onclick = async () => {
    const f = new FormData(df); const action = b.dataset.act;
    const body = { action, reason: f.get('reason'), category: f.get('category'), override: f.get('override') || '' };
    if (action === 'reject' && !confirm(t('adm.confirm.reject'))) return; if (action === 'approve' && !confirm(t('adm.confirm.approve'))) return;
    try { const r = await api('POST', `/api/admin/applications/${ref}/decision`, body, 'admin'); toast(t('dec.done.' + (r.status === 'pending_second_approval' ? 'first' : action)), 'ok'); reload(); } catch (er) { toast(errMsg(er), 'bad'); } });
  const rf = $('#reopen', am); if (rf) rf.onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/admin/applications/${ref}/decision`, { action: 'reopen', reason: new FormData(rf).get('reason') }, 'admin'); reload(); } catch (er) { toast(errMsg(er), 'bad'); } };
  const as = $('#asg', am); if (as) as.onchange = async () => { if (!as.value) return; try { await api('POST', `/api/admin/applications/${ref}/assign`, { userId: as.value }, 'admin'); toast(t('saved'), 'ok'); reload(); } catch (er) { toast(errMsg(er), 'bad'); } };
  const sf = $('#schf', am); if (sf) sf.onsubmit = async e => { e.preventDefault(); const f = new FormData(sf); if (!f.get('at')) return;
    try { await api('POST', `/api/admin/applications/${ref}/schedule`, { type: f.get('type'), at: new Date(f.get('at')).toISOString() }, 'admin'); toast(t('saved'), 'ok'); reload(); } catch (er) { toast(errMsg(er), 'bad'); } };
}

/* ============ people (approved beneficiaries; staff only) ============ */
async function people(am) {
  mount(am, html`<div class="atop"><h1>${t('adm.people')}</h1></div><div class="filters"><input id="pq" type="search" placeholder="${t('adm.search')}"></div><div class="tbl-wrap"><table class="t"><thead><tr><th>ID</th><th>${t('f.fullName')}</th><th>${t('f.mobile')}</th><th>${t('f.area')}</th><th>${t('f.size')}</th><th>${t('adm.card')}</th><th>${t('adm.renew')}</th></tr></thead><tbody id="pr"></tbody></table></div>`);
  const load = async () => { const d = await api('GET', '/api/admin/people?q=' + encodeURIComponent($('#pq').value), null, 'admin');
    $('#pr').innerHTML = d.items.length ? d.items.map(p => html`<tr class="click" data-ref="${p.ref}"><td class="mono">${p.beneficiaryId}</td><td><b>${p.name}</b></td><td class="ltr">${p.mobile}</td><td>${p.area}</td><td>${p.family}</td><td><span class="badge b-warn">${t('card.' + p.cardStatus)}</span></td><td>${fmtDate(p.nextReviewAt)}</td></tr>`).join('') : `<tr><td colspan="7" class="muted center" style="padding:2rem">${t('none')}</td></tr>`;
    $$('#pr tr[data-ref]').forEach(r => r.onclick = () => location.hash = '#/admin/applications/' + r.dataset.ref); };
  $('#pq').oninput = debounce(load); load();
}

/* ============ outbox: messages waiting to be sent by a person (no SMS/WhatsApp API) ============ */
async function outbox(am) {
  const d = await api('GET', '/api/admin/outbox', null, 'admin');
  mount(am, html`<div class="atop"><h1>${t('adm.outbox')}</h1></div><div class="banner info">${t('adm.outbox.d')}</div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('adm.when')}</th><th>${t('adm.to')}</th><th>${t('adm.msg')}</th><th>${t('adm.status')}</th><th></th></tr></thead><tbody>
  ${d.items.length ? d.items.map(m => { const txt = getLang() === 'ur' ? m.ur : m.en; const num = (m.to || '').replace(/\D/g, '').replace(/^0/, '92');
    return html`<tr><td class="small">${fmtDate(m.at, true)}<div class="mono">${m.ref || ''}</div></td><td class="ltr">${m.to}</td><td style="max-width:420px">${txt}</td><td><span class="badge b-${m.status === 'sent' ? 'resolved' : 'warn'}">${t('ob.' + m.status)}</span></td>
    <td><div class="ct">${/^\d/.test(m.to) ? html`<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/${num}?text=${encodeURIComponent(txt)}">WhatsApp</a><a class="btn btn-ghost btn-sm" href="sms:${m.to}?body=${encodeURIComponent(txt)}">SMS</a>` : ''}<button class="btn btn-ghost btn-sm" data-copy="${m.id}">${t('copy')}</button>${m.status !== 'sent' ? html`<button class="btn btn-primary btn-sm" data-sent="${m.id}">${t('ob.mark')}</button>` : ''}</div></td></tr>`; }) : html`<tr><td colspan="5" class="muted center" style="padding:2rem">${t('none')}</td></tr>`}</tbody></table></div>`);
  $$('[data-copy]', am).forEach(b => b.onclick = () => { const m = d.items.find(x => x.id === b.dataset.copy); navigator.clipboard.writeText(getLang() === 'ur' ? m.ur : m.en).then(() => toast(t('copied'), 'ok')); });
  $$('[data-sent]', am).forEach(b => b.onclick = async () => { await api('POST', `/api/admin/outbox/${b.dataset.sent}/sent`, {}, 'admin'); outbox(am); });
}

/* ============ audit ============ */
async function auditPage(am) {
  const d = await api('GET', '/api/admin/audit?limit=200', null, 'admin');
  mount(am, html`<div class="atop"><h1>${t('adm.audit')}</h1><span class="badge ${d.integrity.ok ? 'b-approved' : 'b-rejected'}">${d.integrity.ok ? t('aud.ok', { n: d.integrity.total }) : t('aud.broken', { n: d.integrity.brokenAt })}</span></div>
  <div class="banner info small">${t('aud.d')}</div>
  <div class="filters"><input id="aq" type="search" placeholder="${t('adm.search')}"></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>${t('adm.when')}</th><th>${t('aud.who')}</th><th>${t('aud.what')}</th><th>${t('aud.on')}</th><th>${t('aud.where')}</th></tr></thead><tbody id="ar"></tbody></table></div>`);
  const draw = items => { $('#ar').innerHTML = items.map(e => html`<tr><td class="num small">${e.seq}</td><td class="small">${fmtDate(e.at, true)}</td><td>${e.actor.name}<div class="small muted">${e.actor.role}</div></td><td><b>${e.action}</b></td><td class="mono">${e.entityId}</td><td class="small ltr">${e.ip}</td></tr>`).join(''); };
  draw(d.items);
  $('#aq').oninput = debounce(async () => { const r = await api('GET', '/api/admin/audit?limit=200&q=' + encodeURIComponent($('#aq').value), null, 'admin'); draw(r.items); });
}

/* ============ users, roles, sessions ============ */
async function users(am) {
  const d = await api('GET', '/api/admin/users', null, 'admin');
  mount(am, html`<div class="atop"><h1>${t('adm.users')}</h1></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('adm.user')}</th><th>${t('f.name')}</th><th>${t('adm.role')}</th><th>${t('adm.status')}</th><th></th></tr></thead><tbody>
    ${d.items.map(u => html`<tr><td class="mono">${u.username}</td><td>${u.name}</td><td><select data-role="${u.id}" ${u.id === ME.id ? 'disabled' : ''}>${d.roles.map(r => html`<option value="${r}" ${r === u.role ? 'selected' : ''}>${t('role.' + r)}</option>`)}</select></td><td><span class="badge b-${u.active ? 'approved' : 'rejected'}">${u.active ? t('active') : t('disabled')}</span></td>
    <td><div class="ct">${u.id !== ME.id ? html`<button class="btn btn-ghost btn-sm" data-tog="${u.id}" data-on="${u.active}">${u.active ? t('disable') : t('enable')}</button>` : ''}<button class="btn btn-ghost btn-sm" data-pw="${u.id}">${t('adm.resetpw')}</button></div></td></tr>`)}</tbody></table></div>
  <h2 style="margin:2rem 0 1rem;font-size:1.4rem">${t('adm.newuser')}</h2>
  <form id="nu" class="panel form" novalidate><div class="row"><div class="field"><label>${t('adm.user')}</label><input name="username" class="ltrinput" dir="ltr"></div><div class="field"><label>${t('f.name')}</label><input name="name"></div></div>
  <div class="row"><div class="field"><label>${t('adm.role')}</label><select name="role">${d.roles.map(r => html`<option value="${r}">${t('role.' + r)}</option>`)}</select></div><div class="field"><label>${t('adm.pass')}</label><input name="password" type="password" class="ltrinput" dir="ltr" autocomplete="new-password"><span class="hint">${t('adm.pass.h')}</span></div></div><button class="btn btn-primary">${t('adm.create')}</button></form>
  <h2 style="margin:2rem 0 1rem;font-size:1.4rem">${t('adm.sessions')}</h2><div class="banner info small">${t('adm.sessions.d')}</div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>${t('aud.who')}</th><th>${t('adm.device')}</th><th>IP</th><th>${t('adm.when')}</th><th></th></tr></thead><tbody>${d.sessions.map(s => html`<tr><td>${s.user}</td><td class="small">${s.device}</td><td class="ltr small">${s.ip}</td><td class="small">${fmtDate(s.createdAt, true)}</td><td><button class="btn btn-danger btn-sm" data-rev="${s.id}">${t('adm.revoke')}</button></td></tr>`)}</tbody></table></div>`);
  const redo = () => users(am); const run = async fn => { try { await fn(); redo(); } catch (e) { toast(errMsg(e), 'bad'); } };
  $$('[data-role]', am).forEach(s => s.onchange = () => run(() => api('POST', '/api/admin/users/' + s.dataset.role, { role: s.value }, 'admin')));
  $$('[data-tog]', am).forEach(b => b.onclick = () => run(() => api('POST', '/api/admin/users/' + b.dataset.tog, { active: b.dataset.on !== 'true' }, 'admin')));
  $$('[data-pw]', am).forEach(b => b.onclick = () => { const p = prompt(t('adm.pass.h')); if (p) run(() => api('POST', '/api/admin/users/' + b.dataset.pw, { password: p }, 'admin')); });
  $$('[data-rev]', am).forEach(b => b.onclick = () => run(() => api('POST', `/api/admin/sessions/${b.dataset.rev}/revoke`, {}, 'admin')));
  $('#nu', am).onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(() => api('POST', '/api/admin/users', f, 'admin')); };
}

/* ============ settings ============ */
async function settings(am) {
  const s = await api('GET', '/api/admin/settings', null, 'admin');
  const inp = (p, l, type = 'text', ltr) => html`<div class="field"><label>${l}</label><input name="${p}" type="${type}" value="${p.split('.').reduce((a, k) => a[k], s) ?? ''}" ${ltr ? raw('class="ltrinput" dir="ltr"') : ''}></div>`;
  mount(am, html`<div class="atop"><h1>${t('adm.settings')}</h1></div><form id="sf" class="form" style="max-width:900px" novalidate>
  <div class="box"><h3>${t('set.rules')}</h3><div class="row">${inp('rules.incomeCeilingPerCapita', t('set.ceiling'), 'number', 1)}${inp('rules.renewalMonths', t('set.renew'), 'number', 1)}${inp('rules.ticketSlaHours', t('set.sla'), 'number', 1)}</div>
    <label class="chk"><input type="checkbox" name="rules.twoPersonApproval" ${s.rules.twoPersonApproval ? 'checked' : ''}> ${t('set.two')}</label> <label class="chk"><input type="checkbox" name="rules.requireVerificationBeforeApproval" ${s.rules.requireVerificationBeforeApproval ? 'checked' : ''}> ${t('set.reqver')}</label></div>
  <div class="box" style="margin-top:1.2rem"><h3>${t('set.helpline')}</h3><div class="row">${inp('helpline.phone', t('ct.phone'), 'text', 1)}${inp('helpline.whatsapp', 'WhatsApp', 'text', 1)}${inp('helpline.email', t('ct.email'), 'text', 1)}</div><div class="row">${inp('helpline.hoursEn', t('set.hoursEn'))}${inp('helpline.hoursUr', t('set.hoursUr'))}</div></div>
  <div class="box" style="margin-top:1.2rem"><h3>${t('set.store')}</h3><div class="row">${inp('store.addressEn', t('set.addrEn'))}${inp('store.addressUr', t('set.addrUr'))}${inp('store.hoursEn', t('set.hoursEn'))}${inp('store.hoursUr', t('set.hoursUr'))}</div><div class="row">${inp('store.receiptFooterEn', t('set.footEn'))}${inp('store.receiptFooterUr', t('set.footUr'))}</div><div class="row">${inp('store.discountPercent', t('store.disc'), 'number', 1)}${inp('store.monthlyCapAmount', t('set.cap'), 'number', 1)}${inp('store.lat', 'Lat', 'text', 1)}${inp('store.lng', 'Lng', 'text', 1)}</div></div>
  <div class="box" style="margin-top:1.2rem"><h3>${t('set.counters')}</h3><p class="small muted">${t('set.counters.d')}</p><div class="row">${inp('counters.families', t('c.families'), 'number', 1)}${inp('counters.waterLiters', t('c.water'), 'number', 1)}${inp('counters.sanitationDrives', t('c.sanitation'), 'number', 1)}${inp('counters.wellsServed', t('c.wells'), 'number', 1)}</div></div>
  <div class="box" style="margin-top:1.2rem"><h3>${t('set.donation')}</h3><div class="row">${inp('donation.instructionsEn', t('set.instrEn'))}${inp('donation.instructionsUr', t('set.instrUr'))}</div></div>
  <p style="margin-top:1.2rem"><button class="btn btn-primary">${t('save')}</button></p></form>`);
  $('#sf', am).onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const out = {};
    for (const el of e.target.elements) { if (!el.name) continue; const v = el.type === 'checkbox' ? el.checked : el.value; el.name.split('.').reduce((a, k, i, arr) => (i === arr.length - 1 ? (a[k] = v) : (a[k] ??= {})), out); }
    try { await api('PUT', '/api/admin/settings', out, 'admin'); ME.rules = out.rules; ME.rules.incomeCeilingPerCapita = Number(out.rules.incomeCeilingPerCapita); toast(t('saved'), 'ok'); } catch (er) { toast(errMsg(er), 'bad'); } };
}
