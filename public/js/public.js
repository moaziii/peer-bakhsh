/* Public website pages (all bilingual). Beneficiaries are never listed; only aggregate figures appear. */
import { art, heroScene } from './art.js';
import { fx } from './fx.js';
import { t, pick, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, tokens, toast, fmtNum, fmtDate, ApiError, NetError, statusBadge, sendOrQueue, readImage } from './util.js';
import { cardPanel, printCard } from './card.js';

export const ico = (n, s = 22) => raw(`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${{
  drop: '<path d="M12 3c-3.5 4.6-6 7.4-6 10.5a6 6 0 0 0 12 0C18 10.400 15.500 7.600 12 3z"/>',
  well: '<path d="M4 10h16M6 10v10M18 10v10M3 20h18M8 10l4-6 4 6M12 14v4"/>',
  broom: '<path d="M14 3l7 7M13 8l-9 9 3 3 9-9M4 17l-1 4 4-1"/>',
  store: '<path d="M3 9l1.500-5h15L21 9M3 9v11h18V9M3 9c0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0M9 20v-6h6v6"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  phone: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  heart: '<path d="M12 21s-8-5-8-11a4.500 4.500 0 0 1 8-2.500A4.500 4.500 0 0 1 20 10c0 6-8 11-8 11z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  users: '<circle cx="9" cy="8" r="3.500"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 5a3.500 3.500 0 0 1 0 7M22 20c0-3-1.500-5-4-5.500"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
}[n]}</svg>`);

let cfgP;
export const getConfig = () => cfgP || (cfgP = api('GET', '/api/public/config').catch(() => { cfgP = null; return { org: {}, helpline: {}, store: {}, counters: {}, donation: {}, otpMode: 'dev', offline: true }; }));
export const resetConfig = () => { cfgP = null; };

const hero = (title, sub) => html`<div class="pagehead"><div class="wrap reveal"><div class="eyebrow">${t('brand')}</div><h1>${title}</h1>${sub ? html`<p class="lead muted" style="margin-top:1rem;max-width:40em">${sub}</p>` : ''}</div></div>`;
const tbd = v => v || t('tbd');

/* ============ HOME ============ */
export async function home(root) {
  const c = await getConfig();
  const n = c.counters || {};
  mount(root, html`
  <section class="hero"><div class="wrap">
    <div class="hero-grid">
      <div class="reveal">
        <div class="eyebrow">${t('home.eyebrow')}</div>
        <h1>${raw(t('home.h1'))}</h1>
        <p class="lead">${t('home.lead')}</p>
        <div class="cta">
          <a class="btn btn-primary" href="#/apply">${t('nav.apply')} →</a>
          <a class="btn btn-gold" href="#/donate">${t('nav.donate')}</a>
          <a class="btn btn-ghost" href="#/status">${t('nav.status')}</a>
        </div>
      </div>
      ${raw(heroScene(t('home.chip')))}
    </div>
  </div>
  <div class="counters" role="list">
    <div role="listitem"><span class="num">${fmtNum(n.families)}</span><span class="l">${t('c.families')}</span></div>
    <div role="listitem"><span class="num">${fmtNum(n.waterLiters)}</span><span class="l">${t('c.water')}</span></div>
    <div role="listitem"><span class="num">${fmtNum(n.sanitationDrives)}</span><span class="l">${t('c.sanitation')}</span></div>
    <div role="listitem"><span class="num">${fmtNum(n.wellsServed)}</span><span class="l">${t('c.wells')}</span></div>
  </div></section>

  <section class="s"><div class="wrap">
    <div class="head"><div><div class="eyebrow">${t('proj.eyebrow')}</div><h2>${t('proj.title')}</h2></div><p class="muted">${t('proj.lead')}</p></div>
    <div class="pgrid">
      ${[['ro', 'ro'], ['wells', 'wells'], ['safai', 'safai'], ['store', 'store']].map(([a, k]) => html`
        <a class="pcard tilt" href="#/${k === 'store' ? 'store' : 'programs'}">${raw(art(a))}<div class="body"><h3>${t('p.' + k)}</h3><p class="muted small" style="margin:0">${t('p.' + k + '.d')}</p></div></a>`)}
    </div>
  </div></section>

  <section class="s cardsec"><div class="wrap cardgrid">
    <div><div class="eyebrow">${t('home.card.e')}</div><h2>${t('home.card.h')}</h2><p class="muted" style="max-width:30em">${t('home.card.p')}</p><div class="cta" style="display:flex;gap:.8rem;flex-wrap:wrap"><a class="btn btn-primary" href="#/apply">${t('nav.apply')}</a><a class="btn btn-ghost" href="#/store">${t('store.more')}</a></div></div>
    <div class="mc3 tilt" tabindex="0" role="img" aria-label="${t('card.title')}"><div class="mc3-in">
      <div class="face front"><div class="row"><span class="tt lg"><img src="/img/logo-256.png" width="40" height="40" alt="">${t('brand')}</span><span class="chipx"></span></div><div class="row"><span class="no">PBC · 0000 0000</span><span class="tt" style="opacity:.85">${t('card.title')}</span></div></div>
      <div class="face back"><div class="row"><p>${t('home.card.back')}</p><svg class="qr" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#fff"/><path fill="#06283d" d="M1 1h7v7H1zM13 1h7v7h-7zM1 13h7v7H1zM3 3h3v3H3zM15 3h3v3h-3zM3 15h3v3H3zM10 1h2v2h-2zM10 5h2v3h-2zM9 10h3v2H9zM13 10h2v2h-2zM17 10h3v2h-3zM10 14h2v3h-2zM14 14h3v2h-3zM18 16h2v4h-2zM13 18h3v2h-3z"/></svg></div></div>
    </div></div>
  </div></section>

  <section class="s dark"><div class="wrap">
    <div class="head"><div><div class="eyebrow">${t('how.eyebrow')}</div><h2>${t('how.title')}</h2></div><p class="muted">${t('how.lead')}</p></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
      ${[1, 2, 3, 4].map(i => html`<div><span class="pn num">0${i}</span><h3>${t('how.' + i)}</h3><p class="muted">${t('how.' + i + 'd')}</p></div>`)}
    </div>
    <div class="cta"><a class="btn btn-light" href="#/apply">${t('nav.apply')} →</a></div>
  </div></section>

  <section class="s"><div class="wrap">
    <div class="eyebrow">${t('dig.eyebrow')}</div>
    <p class="quote">${t('dig.quote')}</p>
    <div class="grid" style="margin-top:2.5rem">
      ${[['shield', 'dig.1'], ['eye', 'dig.2'], ['users', 'dig.3']].map(([i, k]) => html`<div class="card"><div class="ico">${ico(i)}</div><h3>${t(k)}</h3><p class="muted small">${t(k + 'd')}</p></div>`)}
    </div>
  </div></section>`);
  fx(root);
}

/* ============ ABOUT ============ */
export async function about(root) {
  mount(root, html`${hero(t('about.title'), t('about.lead'))}
  <section class="s"><div class="wrap prose">
    <h2>${t('about.mission')}</h2><p>${t('about.mission.p')}</p>
    <h3>${t('about.gov')}</h3><p>${t('about.gov.p')}</p>
    <ul class="list">${[1, 2, 3, 4].map(i => html`<li>${t('about.g' + i)}</li>`)}</ul>
    <h3>${t('about.team')}</h3><p class="muted">${t('about.team.p')}</p>
  </div></section>`);
}

/* ============ PROGRAMS ============ */
export async function programs(root) {
  mount(root, html`${hero(t('proj.title'), t('proj.lead'))}
  <section class="s"><div class="wrap grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
    ${[['ro', 'ro'], ['wells', 'wells'], ['safai', 'safai'], ['store', 'store']].map(([a, k]) => html`
      <article class="card">${raw(art(a))}<h3>${t('p.' + k)}</h3><p>${t('p.' + k + '.long')}</p>
      <ul class="list small">${[1, 2, 3].map(n => html`<li>${t('p.' + k + '.b' + n)}</li>`)}</ul>
      ${k === 'store' ? html`<a class="link" href="#/store">${t('store.more')} →</a>` : html`<a class="link" href="#/contact">${t('p.report')} →</a>`}</article>`)}
  </div></section>`);
  fx(root);
}

/* ============ STORE (dignified wording: “member price”, never “poor”) ============ */
export async function store(root) {
  const c = await getConfig(); const s = c.store || {};
  const hasMap = s.lat != null && s.lng != null;
  mount(root, html`${hero(t('store.title'), t('store.lead'))}
  <section class="s"><div class="wrap grid" style="grid-template-columns:1.2fr .8fr;gap:2.5rem">
    <div class="prose">
      <h3>${t('store.how')}</h3>
      <ul class="list">${[1, 2, 3].map(i => html`<li>${t('store.h' + i)}</li>`)}</ul>
      <div class="banner info" style="margin-top:1.5rem">${t('store.privacy')}</div>
      <p><a class="btn btn-primary" href="#/apply">${t('nav.apply')} →</a></p>
    </div>
    <div class="card"><h3>${t('store.visit')}</h3>
      <dl class="kv"><dt>${t('store.addr')}</dt><dd>${tbd(pick(s, 'address'))}</dd><dt>${t('store.hours')}</dt><dd>${tbd(pick(s, 'hours'))}</dd><dt>${t('store.disc')}</dt><dd><span class="num">${s.discountPercent ?? 50}%</span></dd></dl>
      ${hasMap ? html`<iframe title="map" loading="lazy" style="border:0;width:100%;height:240px;margin-top:1rem;border-radius:4px" src="https://www.openstreetmap.org/export/embed.html?bbox=${s.lng - .006}%2C${s.lat - .004}%2C${+s.lng + .006}%2C${+s.lat + .004}&layer=mapnik&marker=${s.lat}%2C${s.lng}"></iframe>` : html`<p class="muted small" style="margin-top:1rem">${t('store.nomap')}</p>`}
    </div>
  </div></section>`);
}

/* ============ DONATE (no payment gateway: manual recording; online gateways = later phase) ============ */
export async function donate(root) {
  const c = await getConfig();
  const instr = pick(c.donation || {}, 'instructions');
  mount(root, html`${hero(t('don.title'), t('don.lead'))}
  <section class="s"><div class="wrap grid" style="grid-template-columns:1fr 1fr;gap:2.5rem">
    <div>
      <h3>${t('don.funds')}</h3>
      <div class="grid" style="grid-template-columns:1fr 1fr">${['zakat', 'sadaqah', 'fitrana', 'general'].map(k => html`<div class="card"><h3 style="font-size:1.05rem">${t('fund.' + k)}</h3><p class="muted small">${t('fund.' + k + 'd')}</p></div>`)}</div>
      <div class="banner info" style="margin-top:1.2rem">${t('don.segregated')}</div>
      <h3 style="margin-top:1.5rem">${t('don.how')}</h3>
      <div class="card"><p>${instr || t('don.instr.default')}</p><p class="small muted">${t('don.offline')}</p></div>
    </div>
    <form class="panel form" id="pledge" novalidate>
      <h3>${t('don.pledge')}</h3><p class="muted small">${t('don.pledge.d')}</p>
      ${field('name', t('f.name'), 'text')}${field('phone', t('f.mobile'), 'tel', { ltr: 1 })}
      <div class="field"><label for="f-type">${t('don.fund')}</label><select id="f-type" name="fund">${['zakat', 'sadaqah', 'fitrana', 'general'].map(k => html`<option value="${k}">${t('fund.' + k)}</option>`)}</select></div>
      <div class="field"><label for="f-amt">${t('don.amount')}</label><input id="f-amt" name="amount" type="number" min="0" inputmode="numeric" class="ltrinput"></div>
      <label class="chk" style="margin-bottom:1rem"><input type="checkbox" name="anon"> ${t('don.anon')}</label>
      <button class="btn btn-primary" type="submit">${t('don.send')}</button>
    </form>
  </div></section>`);
  const f = $('#pledge', root);
  f.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f));
    if (!d.name || !d.phone) return toast(t('err.fill'), 'bad');
    try {
      const msg = `Donation pledge — fund: ${d.fund}; amount: ${d.amount || 'not stated'}; anonymous: ${d.anon ? 'yes' : 'no'}`;
      const r = await sendOrQueue({ method: 'POST', url: '/api/contact', kind: null, body: { type: 'donation', name: d.name, phone: d.phone, message: msg }, onDoneToast: 'sent' });
      toast(r.queued ? t('queued') : t('don.thanks'), 'ok'); f.reset();
    } catch { toast(t('err.generic'), 'bad'); }
  };
}

/* ============ TRANSPARENCY (aggregate only) ============ */
export async function transparency(root) {
  let d; try { d = await api('GET', '/api/public/transparency'); } catch { d = null; }
  mount(root, html`${hero(t('tr.title'), t('tr.lead'))}
  <section class="s"><div class="wrap">
    ${d ? html`<div class="kpis" style="max-width:900px">
      <div class="kpi"><div class="num">${fmtNum(d.families)}</div><small>${t('c.families')}</small></div>
      <div class="kpi"><div class="num">${fmtNum(d.applicationsReceived)}</div><small>${t('tr.received')}</small></div>
      <div class="kpi"><div class="num">${fmtNum(d.decided)}</div><small>${t('tr.decided')}</small></div>
      <div class="kpi"><div class="num">${d.avgDaysToDecision ?? '—'}</div><small>${t('tr.days')}</small></div>
    </div>` : html`<div class="banner warn">${t('err.offline')}</div>`}
    <div class="prose"><div class="banner ok">${t('tr.privacy')}</div><p class="muted small">${t('tr.fin')}</p></div>
  </div></section>`);
}

/* ============ NEWS & GALLERY ============ */
export async function news(root) {
  mount(root, html`${hero(t('news.title'), t('news.lead'))}<section class="s"><div class="wrap"><div class="card center" style="padding:3rem"><div class="ico" style="margin-inline:auto">${ico('heart')}</div><h3>${t('news.empty')}</h3><p class="muted">${t('news.empty.d')}</p></div></div></section>`);
}

/* ============ CONTACT / HELPLINE ============ */
export async function contact(root) {
  const c = await getConfig(); const h = c.helpline || {};
  mount(root, html`${hero(t('ct.title'), t('ct.lead'))}
  <section class="s"><div class="wrap grid" style="grid-template-columns:.8fr 1.2fr;gap:2.5rem">
    <div class="card"><h3>${t('ct.helpline')}</h3>
      <dl class="kv"><dt>${t('ct.phone')}</dt><dd>${h.phone ? html`<a class="ltr" href="tel:${h.phone}">${h.phone}</a>` : t('tbd')}</dd>
      <dt>WhatsApp</dt><dd>${h.whatsapp ? html`<a class="ltr" href="https://wa.me/${h.whatsapp.replace(/\D/g, '')}">${h.whatsapp}</a>` : t('tbd')}</dd>
      <dt>${t('ct.email')}</dt><dd>${h.email ? html`<a class="ltr" href="mailto:${h.email}">${h.email}</a>` : t('tbd')}</dd>
      <dt>${t('store.hours')}</dt><dd>${tbd(pick(h, 'hours'))}</dd></dl>
      <div class="banner info" style="margin-top:1rem">${t('ct.sla')}</div></div>
    <form class="panel form" id="cf" novalidate><h3>${t('ct.form')}</h3>
      <div class="field"><label for="c-type">${t('ct.type')}</label><select id="c-type" name="type">${['inquiry', 'request', 'store', 'water', 'complaint'].map(k => html`<option value="${k}">${t('tk.' + k)}</option>`)}</select></div>
      ${field('name', t('f.name'), 'text')}${field('phone', t('f.mobile'), 'tel', { ltr: 1 })}
      <div class="field"><label for="c-msg">${t('ct.msg')}</label><textarea id="c-msg" name="message" required></textarea></div>
      <button class="btn btn-primary" type="submit">${t('send')}</button></form>
  </div></section>`);
  const f = $('#cf', root);
  f.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f));
    if (d.name.length < 2 || d.message.length < 5) return toast(t('err.fill'), 'bad');
    try { const r = await sendOrQueue({ method: 'POST', url: '/api/contact', kind: null, body: d, onDoneToast: 'sent' });
      toast(r.queued ? t('queued') : t('ct.ok', { no: r.data.no }), 'ok'); f.reset(); }
    catch { toast(t('err.generic'), 'bad'); }
  };
}

/* ============ VOLUNTEER ============ */
export async function volunteer(root) {
  mount(root, html`${hero(t('vol.title'), t('vol.lead'))}
  <section class="s"><div class="wrap"><form class="panel form" id="vf" novalidate>
    ${field('name', t('f.name'), 'text')}${field('phone', t('f.mobile'), 'tel', { ltr: 1 })}${field('area', t('f.area'), 'text')}
    <div class="field"><label for="v-sk">${t('vol.skills')}</label><textarea id="v-sk" name="skills"></textarea></div>
    <button class="btn btn-primary" type="submit">${t('send')}</button></form></div></section>`);
  const f = $('#vf', root);
  f.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f));
    try { const r = await sendOrQueue({ method: 'POST', url: '/api/volunteers', kind: null, body: d, onDoneToast: 'sent' }); toast(r.queued ? t('queued') : t('vol.ok'), 'ok'); f.reset(); }
    catch (er) { toast(er instanceof ApiError && er.data.error === 'validation' ? t('err.fill') : t('err.generic'), 'bad'); }
  };
}

/* ---------- small form helper used by simple public forms ---------- */
export function field(name, label, type = 'text', o = {}) {
  return html`<div class="field"><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="${type}" ${o.ltr ? raw('class="ltrinput" dir="ltr"') : ''} ${o.ltr ? raw('inputmode="tel"') : ''} autocomplete="off"></div>`;
}

/* ============ OTP GATE (shared by Apply + Status) ============ */
export function otpGate(root, { onVerified, intro }) {
  mount(root, html`<form class="panel form" id="otp1" novalidate>
      ${intro}
      <div class="field"><label for="o-m">${t('f.mobile')}</label><input id="o-m" class="ltrinput" dir="ltr" inputmode="tel" placeholder="03XX XXXXXXX" autocomplete="tel"><span class="e">${t('err.mobile')}</span></div>
      <button class="btn btn-primary" type="submit">${t('otp.send')}</button>
    </form>
    <form class="panel form" id="otp2" hidden novalidate>
      <div id="demo"></div>
      <div class="field"><label for="o-c">${t('otp.code')}</label><input id="o-c" class="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code"><span class="e">${t('err.otp')}</span></div>
      <div class="actions"><button type="button" class="btn btn-ghost" id="back">← ${t('back')}</button><button class="btn btn-primary" type="submit">${t('otp.verify')}</button></div>
    </form>`);
  const f1 = $('#otp1', root), f2 = $('#otp2', root); let mobile = '';
  f1.onsubmit = async e => {
    e.preventDefault(); const inp = $('#o-m', f1); mobile = inp.value;
    inp.closest('.field').classList.remove('err');
    try {
      const r = await api('POST', '/api/otp/request', { mobile });
      f1.hidden = true; f2.hidden = false; $('#o-c', f2).focus();
      $('#demo', f2).innerHTML = (r.devCode ? html`<div class="banner warn"><b>${t('otp.demo')}</b> ${t('otp.demo.d')}<br><span class="demo-code">${r.devCode}</span></div>` : html`<div class="banner info">${t('otp.staff')}</div>`).toString();
    } catch (er) {
      if (er instanceof NetError) return toast(t('otp.needs_net'), 'bad');
      if (er instanceof ApiError && er.status === 429) return toast(t('otp.rate'), 'bad');
      inp.closest('.field').classList.add('err');
    }
  };
  $('#back', f2).onclick = () => { f2.hidden = true; f1.hidden = false; };
  f2.onsubmit = async e => {
    e.preventDefault(); const inp = $('#o-c', f2); inp.closest('.field').classList.remove('err');
    try { const r = await api('POST', '/api/otp/verify', { mobile, code: inp.value }); tokens.applicant = r.token; onVerified(r.mobile); }
    catch { inp.closest('.field').classList.add('err'); }
  };
}

/* ============ STATUS LOOKUP ============ */
export async function status(root) {
  const host = html`${hero(t('stat.title'), t('stat.lead'))}<section class="s"><div class="wrap"><div id="st" style="max-width:760px"></div></div></section>`;
  mount(root, host);
  const box = $('#st', root);
  const show = async () => {
    try {
      const d = await api('GET', '/api/applications/mine', null, 'applicant');
      if (!d.applications.length) return mount(box, html`<div class="banner info">${t('stat.none')}</div><a class="btn btn-primary" href="#/apply">${t('nav.apply')}</a>`);
      mount(box, html`${d.applications.map(a => {
        const order = ['received', 'under_review', 'scheduled', 'approved']; const idx = a.status === 'rejected' ? 1 : order.indexOf(a.status === 'info_required' ? 'under_review' : a.status);
        return html`<article class="panel reveal" style="margin-bottom:1.2rem" data-ref="${a.ref}">
          <div class="ct" style="justify-content:space-between"><h3 style="margin:0"><span class="ltr">${a.ref}</span></h3>${statusBadge(a.status)}</div>
          <p class="muted small">${t('stat.submitted')}: ${fmtDate(a.submittedAt)} · ${t('stat.updated')}: ${fmtDate(a.updatedAt)}</p>
          <ol class="track">${order.map((s, i) => html`<li class="${i < idx || a.status === 'approved' ? 'done' : i === idx ? 'now' : ''}">${t('step.' + s)}</li>`)}</ol>
          <p><b>${getLang() === 'ur' ? a.message.ur : a.message.en}</b></p>
          ${a.beneficiaryId ? html`<div class="banner ok">${t('stat.card')}: <b class="ltr">${a.beneficiaryId}</b></div>` : ''}
          ${a.card ? cardPanel(a.card) : ''}
          ${a.status === 'rejected' ? html`<div class="banner info">${t('stat.appeal')}</div>` : ''}
          ${a.infoRequest ? html`<div class="banner warn"><b>${t('stat.need')}</b><br>${a.infoRequest.message}</div>
            <form class="inf" novalidate><div class="field"><label>${t('stat.reply')}</label><textarea name="note"></textarea></div>
            <div class="field"><label>${t('stat.file')}</label><input type="file" accept="image/*,application/pdf" name="file"></div>
            <button class="btn btn-primary" type="submit">${t('send')}</button></form>` : ''}
        </article>`;
      })}<p><button class="btn btn-ghost btn-sm" id="out">${t('stat.signout')}</button></p>`);
      $$('[data-printcard]', box).forEach(b => b.onclick = () => { const c = d.applications.find(x => x.card && x.card.no === b.dataset.printcard).card; printCard(c); });
      $('#out', box).onclick = () => { tokens.applicant = null; status(root); };
      $$('form.inf', box).forEach(f => f.onsubmit = async e => {
        e.preventDefault(); const ref = f.closest('article').dataset.ref; const fd = new FormData(f); const file = fd.get('file');
        const docs = []; if (file && file.size) { try { const r = await readImage(file); docs.push({ type: 'other', dataUrl: r.dataUrl }); } catch { return toast(t('err.file'), 'bad'); } }
        try { await api('POST', `/api/applications/${ref}/info`, { note: fd.get('note'), docs }, 'applicant'); toast(t('stat.thanks'), 'ok'); show(); }
        catch { toast(t('err.generic'), 'bad'); }
      });
    } catch (e) {
      if (e instanceof NetError) return mount(box, html`<div class="banner warn">${t('err.offline')}</div>`);
      tokens.applicant = null; gate();
    }
  };
  const gate = () => otpGate(box, { intro: html`<p class="muted">${t('stat.gate')}</p>`, onVerified: show });
  tokens.applicant ? show() : gate();
}
