/* Point of sale — offline-first.
   - Items + a card roster (hashes only, no CNIC) are cached on the device, encrypted with a PIN (AES-GCM, key from PBKDF2).
   - Cards are verified LOCALLY (signed QR or manual code vs. cached hashes) so selling works with no internet.
   - Every sale/return/shift event is queued in the IndexedDB outbox and replayed in order; the server re-checks
     stock, quotas and card validity and raises ALERTS for people to review (it never silently drops a sale).
   - The POS never decides eligibility; it only checks that a card is active. Suspension is a committee decision. */
import { t, getLang } from './i18n.js';
import { html, raw, mount, $, $$, api, tokens, toast, modal, kv, outbox, NetError, ApiError, fmtNum, pkr, fmtDate, printHtml, debounce } from './util.js';
import { receiptHtml } from './receipt.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u8 => btoa(String.fromCharCode(...u8)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const r2 = n => Math.round(n * 100) / 100;

let key = null, salt = null, V = null;       // V = { cache:{items,roster,settings,fetchedAt}, recent:[...], cashier }
let dev = null, shift = null, seq = 0;       // plain kv: device, shift totals, bill counter (no personal data)
let cart = [], cust = null, tab = 'sell', root = null, onLang = null, lastAct = Date.now(), timers = [];

/* ---------- encrypted vault ---------- */
async function deriveKey(pin, s) {
  const km = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: s, iterations: 150000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal() {
  if (!key || !V) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(V))));
  await kv.set('pos.vault', { salt: b64(salt), iv: b64(iv), ct: b64(ct) });
}
async function openVault(pin) {
  const r = await kv.get('pos.vault'); if (!r) return false;
  try { const k = await deriveKey(pin, unb64(r.salt)); const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.iv) }, k, unb64(r.ct)); V = JSON.parse(dec.decode(pt)); key = k; salt = unb64(r.salt); return true; }
  catch { return false; }
}
async function createVault(pin) { salt = crypto.getRandomValues(new Uint8Array(16)); key = await deriveKey(pin, salt); V = { cache: null, recent: [], cashier: '' }; }
const lock = () => { key = null; V = null; salt = null; cart = []; cust = null; timers.forEach(clearInterval); timers = []; if (root) gate(); };
async function wipeLocal() { await kv.del('pos.vault'); key = V = salt = null; cart = []; cust = null; try { await api('POST', '/api/pos/wiped', { deviceId: dev.id }, 'admin'); } catch { } }

/* ---------- entry ---------- */
export async function posRoute(app, opts) {
  root = app; onLang = opts.onLang; document.title = t('pos.title') + ' · ' + t('brand');
  dev = await kv.get('pos.device'); seq = (await kv.get('pos.seq')) || 0; shift = (await kv.get('pos.shift')) || null;
  ['pointerdown', 'keydown'].forEach(e => root.addEventListener(e, () => { lastAct = Date.now(); }, { passive: true }));
  if (V) return main(); gate();
}

/* ---------- gate: sign in → pair → PIN ---------- */
async function gate() {
  const hasVault = !!(await kv.get('pos.vault')); const online = navigator.onLine; const signed = !!tokens.admin;
  const shellOpen = body => mount(root, html`<div class="pos-gate"><div class="panel reveal"><img class="logo-lg" src="/img/logo-256.png" width="96" height="96" alt=""><div class="eyebrow">${t('brand')}</div><h2>${t('pos.title')}</h2>${body}<p class="small" style="margin-top:1rem"><button class="btn btn-ghost btn-sm" id="gl">${getLang() === 'ur' ? 'English' : 'اردو'}</button> <a class="link" href="#/admin">${t('pos.console')}</a></p></div></div>`);
  const post = () => { $('#gl', root).onclick = onLang; };
  const goLogin = () => { sessionStorage.setItem('pb_next', '#/pos'); location.hash = '#/admin/login'; };

  if (!signed && (!hasVault || online)) {
    shellOpen(html`<p>${t('pos.signin.d')}</p><button class="btn btn-primary" id="si" style="width:100%">${t('adm.login')}</button>${hasVault ? html`<button class="btn btn-ghost" id="off" style="width:100%;margin-top:.6rem">${t('pos.offline.cont')}</button>` : ''}`); post();
    $('#si', root).onclick = goLogin; const off = $('#off', root); if (off) off.onclick = () => pinScreen(false); return;
  }
  if (signed && online) {
    let me; try { me = await api('GET', '/api/admin/me', null, 'admin'); } catch (e) { if (!(e instanceof NetError)) { shellOpen(html`<p>${t('pos.signin.d')}</p><button class="btn btn-primary" id="si">${t('adm.login')}</button>`); post(); $('#si', root).onclick = goLogin; return; } }
    if (me) { if (!me.perms.includes('*') && !me.perms.includes('pos.sell')) { shellOpen(html`<div class="banner bad">${t('e.forbidden')}</div>`); post(); return; } gate.me = me.user; }
    if (!dev && me) return pairScreen(shellOpen, post);
  }
  pinScreen(signed && online && !!dev, shellOpen, post);
}
function pairScreen(shellOpen, post) {
  shellOpen(html`<p>${t('pos.pair.d')}</p><form id="pf" novalidate><div class="field"><label>${t('pos.pair.code')}</label><input name="c" class="ltrinput" dir="ltr" maxlength="8" style="text-transform:uppercase;letter-spacing:.2em" autocomplete="off"></div><button class="btn btn-primary" style="width:100%">${t('pos.pair')}</button></form>`); post();
  $('#pf', root).onsubmit = async e => { e.preventDefault(); try { const r = await api('POST', '/api/pos/pair', { code: e.target.c.value }, 'admin'); dev = { id: r.device.id, series: r.device.series, name: r.device.name }; await kv.set('pos.device', dev); gate(); } catch (er) { toast(er instanceof ApiError && er.status === 429 ? t('e.locked') : t('pos.pair.bad'), 'bad'); } };
}
async function pinScreen(canRefresh, shellOpen, post) {
  const hasVault = !!(await kv.get('pos.vault'));
  if (!shellOpen) { shellOpen = body => mount(root, html`<div class="pos-gate"><div class="panel reveal"><h2>${t('pos.title')}</h2>${body}</div></div>`); post = () => { }; }
  if (!hasVault && !(canRefresh && dev)) { shellOpen(html`<div class="banner warn">${t('pos.firstonline')}</div>`); post(); return; }
  shellOpen(html`<p>${hasVault ? t('pos.pin.unlock') : t('pos.pin.create')}</p><form id="pn" novalidate><div class="field"><label>${t('pos.pin')}</label><input name="p" type="password" inputmode="numeric" maxlength="6" class="otp" autocomplete="off"></div>
    ${hasVault ? '' : html`<div class="field"><label>${t('pos.pin2')}</label><input name="p2" type="password" inputmode="numeric" maxlength="6" class="otp" autocomplete="off"></div><p class="small muted">${t('pos.pin.why')}</p>`}<button class="btn btn-primary" style="width:100%">${hasVault ? t('pos.unlock') : t('pos.pin.set')}</button></form>`); post();
  $('#pn', root).onsubmit = async e => { e.preventDefault(); const p = e.target.p.value;
    if (!/^\d{6}$/.test(p)) return toast(t('pos.pin.fmt'), 'bad');
    const f = (await kv.get('pos.fails')) || { n: 0, until: 0 }; if (Date.now() < f.until) return toast(t('pos.pin.wait', { s: Math.ceil((f.until - Date.now()) / 1000) }), 'bad');
    if (hasVault) { if (!(await openVault(p))) { f.n++; f.until = f.n >= 3 ? Date.now() + Math.min(300, 2 ** f.n) * 1000 : 0; await kv.set('pos.fails', f); return toast(t('pos.pin.bad'), 'bad'); } await kv.del('pos.fails'); }
    else { if (p !== e.target.p2.value) return toast(t('pos.pin.mismatch'), 'bad'); await createVault(p); }
    if (gate.me) V.cashier = gate.me.name;
    if (canRefresh) { const ok = await refresh(); if (!ok && !V.cache) { key = V = null; return toast(t('err.offline'), 'bad'); } } await seal();
    main(); };
}

/* ---------- data refresh (online) ---------- */
async function pendingEvents() { return (await outbox.all()).filter(i => i.keep && i.state === 'pending').flatMap(i => i.body.events); }
function applySale(ev, c) {
  for (const l of ev.lines) { const it = c.items.find(x => x.id === l.itemId); if (it) it.qty = r2(it.qty - l.qty); }
  if (ev.cardNo && c.roster[ev.cardNo]) { const r = c.roster[ev.cardNo]; r.us = r2(r.us + ev.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)); for (const l of ev.lines) r.ui[l.itemId] = (r.ui[l.itemId] || 0) + l.qty; }
}
function applyReturn(ev, c) {
  const bill = V.recent.find(b => b.billNo === ev.billNo); const up = id => bill && bill.lines.find(l => l.itemId === id).unitPrice;
  for (const l of ev.lines) { if (ev.restock !== 'damaged') { const it = c.items.find(x => x.id === l.itemId); if (it) it.qty = r2(it.qty + l.qty); }
    if (bill && bill.cardNo && c.roster[bill.cardNo]) { const r = c.roster[bill.cardNo]; r.us = r2(r.us - l.qty * up(l.itemId)); r.ui[l.itemId] = (r.ui[l.itemId] || 0) - l.qty; } }
}
async function refresh() {
  if (!navigator.onLine || !tokens.admin || !dev) return false;
  try {
    await outbox.flush();
    const d = await api('GET', '/api/pos/bootstrap?deviceId=' + dev.id, null, 'admin');
    if (d.wipe) { await wipeLocal(); toast(t('pos.wiped'), 'bad'); if (root) gate(); return false; }
    const c = { items: d.items, roster: Object.fromEntries(d.roster.map(r => [r.no, r])), settings: d.settings, fetchedAt: Date.now() };
    for (const ev of await pendingEvents()) { if (ev.type === 'sale') applySale(ev, c); else if (ev.type === 'return') applyReturn(ev, c); }
    V.cache = c; await seal(); return true;
  } catch (e) {
    if (e instanceof ApiError && e.status === 403 && e.data.wipe) { await wipeLocal(); await kv.del('pos.device'); dev = null; toast(t('pos.revoked'), 'bad'); if (root) gate(); }
    return false;
  }
}

/* ---------- queueing ---------- */
async function dispatch(ev) {
  const item = { method: 'POST', url: '/api/pos/sync', body: { deviceId: dev.id, events: [ev] }, kind: 'admin', keep: true, meta: { type: ev.type, billNo: ev.billNo || '' } };
  const blocked = (await outbox.all()).some(i => i.keep && i.state === 'pending');   // keep strict order
  if (blocked || !navigator.onLine) { await outbox.add(item); outbox.flush(); return { queued: true }; }
  try { const r = await api('POST', item.url, item.body, 'admin'); return { sent: true, flags: (r.results[0] && r.results[0].flags) || [] }; }
  catch (e) {
    if (e instanceof NetError || (e instanceof ApiError && e.status === 401)) { await outbox.add(item); return { queued: true, auth: e instanceof ApiError }; }
    if (e instanceof ApiError) { const id = await outbox.add(item); await outbox.mark(id, { state: 'rejected', error: (e.data && e.data.error) || String(e.status) }); return { rejected: e.data && e.data.error }; }
    throw e;
  }
}

/* ---------- main screen ---------- */
const C = () => V.cache; const roster = () => C().roster;
const nm = x => getLang() === 'ur' ? (x.nameUr || x.nameEn) : x.nameEn;
const unit = it => cust ? it.mp : it.price;
const cartTotal = () => r2(cart.reduce((s, l) => s + l.qty * unit(C().items.find(i => i.id === l.id)), 0));
const cartList = () => r2(cart.reduce((s, l) => s + l.qty * C().items.find(i => i.id === l.id).price, 0));
const capOf = () => C().settings.monthlyCap || 0;
const lastName = () => V.cashier || '';

const onNet = () => { if (V && root && root.isConnected && $('#pbar')) paintBar(); };
async function main() {
  if (!V || !V.cache) return gate();
  document.body.classList.add('pos');
  timers.forEach(clearInterval); timers = [];
  timers.push(setInterval(() => { if (V && Date.now() - lastAct > 5 * 60e3) { toast(t('pos.autolock'), 'bad'); lock(); } }, 15000));
  timers.push(setInterval(() => { if (V && !cart.length && !$('.modal')) refresh().then(() => { if (V && tab === 'sell' && !$('.modal')) paint(); }); }, 120000));
  ['pb-outbox', 'online', 'offline'].forEach(ev => { window.removeEventListener(ev, onNet); window.addEventListener(ev, onNet); });
  paint();
}
async function paintBar() {
  const bar = $('#pbar'); if (!bar) return;
  const all = await outbox.all(); const pend = all.filter(i => i.keep && i.state === 'pending').length, rej = all.filter(i => i.keep && i.state === 'rejected').length;
  $('#pstat', bar).innerHTML = html`<span class="dot ${navigator.onLine ? 'on' : 'off'}"></span>${navigator.onLine ? t('pos.online') : t('pos.offlinemode')}${pend ? html` · <b>${pend}</b> ${t('pos.pending')}` : ''}${rej ? html` · <a href="#/pos" id="rjl" style="color:#ffd27a"><b>${rej}</b> ${t('pos.issues')}</a>` : ''}`.toString();
  const rl = $('#rjl', bar); if (rl) rl.onclick = e => { e.preventDefault(); tab = 'shift'; paint(); };
}
function paint() {
  const age = Math.round((Date.now() - C().fetchedAt) / 60000);
  mount(root, html`<div class="pos-app"><header id="pbar" class="pos-bar"><div class="pb-l"><b>${t('pos.title')}</b> <span class="mono">${dev.series}</span></div>
    <nav class="pos-tabs">${['sell', 'bills', 'shift'].map(k => html`<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${t('pos.tab.' + k)}</button>`)}</nav>
    <div class="pb-r"><span id="pstat"></span><span class="muted-w" title="${t('pos.data.age')}">${t('pos.data')} ${age < 1 ? t('pos.now') : age + 'm'}</span><button class="btn btn-sm btn-light" id="rf">⟳</button><button class="btn btn-sm btn-light" id="lg">${getLang() === 'ur' ? 'EN' : 'اردو'}</button><button class="btn btn-sm btn-light" id="lk">🔒</button><a class="btn btn-sm btn-light" href="#/admin">✕</a></div></header>
    <div id="pbody"></div></div>`);
  $$('[data-tab]', root).forEach(b => b.onclick = () => { tab = b.dataset.tab; paint(); });
  $('#lk', root).onclick = lock; $('#lg', root).onclick = onLang;
  $('#rf', root).onclick = async () => { toast((await refresh()) ? t('pos.refreshed') : t('pos.refresh.fail'), 'ok'); paint(); };
  paintBar();
  ({ sell: sellTab, bills: billsTab, shift: shiftTab })[tab]();
}

/* ---------- sell ---------- */
function sellTab() {
  const body = $('#pbody', root);
  mount(body, html`<div class="pos-grid"><section class="pos-items"><div class="pos-search"><input id="ps" type="search" placeholder="${t('pos.search')}" autocomplete="off" value=""></div><div class="pos-tiles" id="tiles"></div></section>
    <aside class="pos-cart"><div id="cust"></div><div id="lines" class="lines"></div><div id="tot"></div></aside></div>`);
  const tiles = () => { const q = $('#ps').value.trim().toLowerCase(); const its = C().items.filter(i => !q || i.nameEn.toLowerCase().includes(q) || (i.nameUr || '').includes(q) || i.sku.toLowerCase() === q || i.barcode === q).slice(0, 80);
    $('#tiles').innerHTML = its.length ? its.map(i => html`<button class="tile" data-id="${i.id}"><b>${nm(i)}</b><span class="pr">${fmtNum(unit(i))}${cust && i.price !== i.mp ? html` <s>${fmtNum(i.price)}</s>` : ''}</span><small class="${i.qty <= 0 ? 'neg' : ''}">${i.qty <= 0 ? t('pos.nostock') : fmtNum(i.qty) + ' ' + i.unit}</small></button>`).join('') : html`<p class="muted">${t('none')}</p>`.toString();
    $$('#tiles .tile').forEach(b => b.onclick = () => add(b.dataset.id)); };
  $('#ps').oninput = debounce(tiles, 120);
  $('#ps').onkeydown = e => { if (e.key === 'Enter') { const q = e.target.value.trim(); const it = C().items.find(i => i.barcode === q || i.sku.toLowerCase() === q.toLowerCase()); if (it) { add(it.id); e.target.value = ''; tiles(); } } };
  tiles(); renderCust(); renderCart();
}
function renderCust() {
  const el = $('#cust'); if (!el) return;
  if (!cust) { el.innerHTML = html`<div class="cust-box"><div><b>${t('pos.public')}</b><div class="small muted">${t('pos.public.d')}</div></div><button class="btn btn-primary btn-sm" id="cm">▦ ${t('pos.member')}</button></div>`.toString(); $('#cm').onclick = cardModal; return; }
  const r = roster()[cust.no], cap = capOf();
  el.innerHTML = html`<div class="cust-box member"><div><b>${cust.name}</b> <span class="mono">${cust.ben}</span>${cap ? html`<div class="small">${t('pos.remaining')}: <b>${pkr(Math.max(0, r2(cap - r.us)))}</b></div>` : ''}</div><button class="btn btn-ghost btn-sm" id="cx">${t('pos.clear')}</button></div>`.toString();
  $('#cx').onclick = () => { cust = null; sellTab(); };
}
function add(id, step = 1) {
  const it = C().items.find(i => i.id === id); const ex = cart.find(l => l.id === id); const q = (ex ? ex.qty : 0) + step;
  if (q <= 0) { cart = cart.filter(l => l.id !== id); return renderCart(); }
  if (cust && it.lim > 0 && (roster()[cust.no].ui[id] || 0) + q > it.lim + 1e-9) return toast(t('pos.limit.item', { n: it.lim }), 'bad');
  if (ex) ex.qty = q; else cart.push({ id, qty: q }); renderCart();
}
function renderCart() {
  const L = $('#lines'), T = $('#tot'); if (!L) return;
  L.innerHTML = cart.length ? cart.map(l => { const it = C().items.find(i => i.id === l.id); return html`<div class="ln"><div class="nm"><b>${nm(it)}</b><small>${fmtNum(unit(it))} × ${l.qty}</small></div><div class="qty"><button data-d="-1" data-id="${l.id}">−</button><b>${l.qty}</b><button data-d="1" data-id="${l.id}">+</button></div><b class="amt">${fmtNum(r2(l.qty * unit(it)))}</b></div>`; }).join('') : html`<p class="muted center" style="padding:2rem 0">${t('pos.empty')}</p>`.toString();
  $$('#lines [data-d]').forEach(b => b.onclick = () => add(b.dataset.id, Number(b.dataset.d)));
  const tot = cartTotal(), list = cartList(), over = cust && capOf() && roster()[cust.no].us + tot > capOf() + 0.01;
  T.innerHTML = html`${cust && list > tot ? html`<div class="trow"><span>${t('rc.list')}</span><span>${fmtNum(list)}</span></div><div class="trow sv"><span>${t('rc.saving')}</span><span>− ${fmtNum(r2(list - tot))}</span></div>` : ''}
    <div class="trow big"><span>${t('rc.total')}</span><b>PKR ${fmtNum(tot)}</b></div>${over ? html`<div class="banner warn">${t('pos.limit.cap')}</div>` : ''}
    <div class="ct"><button class="btn btn-primary" id="pay" style="flex:1;min-height:52px;font-size:1.1rem" ${cart.length && !over ? '' : 'disabled'}>${t('pos.charge')}</button><button class="btn btn-ghost" id="cl" ${cart.length ? '' : 'disabled'}>${t('pos.clear')}</button></div>`.toString();
  $('#pay').onclick = payModal; $('#cl').onclick = () => { cart = []; renderCart(); };
}

/* ---------- card entry / verification (offline) ---------- */
async function verifyCard({ payload, no, code }) {
  let sig = null;
  if (payload) { const m = /^PB1\.(\d{3,8})\.([A-Z2-7]{13})$/.exec(payload.trim().toUpperCase()); if (!m) return { ok: false, why: 'invalid' }; no = m[1]; sig = m[2]; }
  else { no = String(no || '').replace(/\D/g, '').padStart(5, '0'); code = String(code || '').toUpperCase().replace(/[^A-Z2-7]/g, '').slice(0, 6); if (code.length < 6) return { ok: false, why: 'invalid' }; }
  const r = roster()[no]; if (!r) return { ok: false, why: 'unknown' };
  const good = payload ? (await sha256(sig)) === r.sh : (await sha256(code)) === r.ch;
  if (!good) return { ok: false, why: 'invalid' };
  if (r.st === 'pending_handover') return { ok: false, why: 'pending' };
  if (r.st !== 'active') return { ok: false, why: 'blocked' };       // reason is never shown to the cashier
  if (r.vu && Date.parse(r.vu) < Date.now()) return { ok: false, why: 'expired' };
  return { ok: true, card: r };
}
function cardModal() {
  const m = modal(html`<h3>${t('pos.member')}</h3><div id="cv-wrap"></div><div class="field"><label>${t('pos.scan.type')}</label><input id="cp" class="ltrinput" dir="ltr" autocomplete="off" placeholder="PB1.00012.…"></div>
    <details open><summary class="small muted">${t('pos.manual')}</summary><div class="row"><div class="field"><label>${t('card.no')}</label><input id="cn" class="ltrinput" dir="ltr" inputmode="numeric" maxlength="8"></div><div class="field"><label>${t('pos.code')}</label><input id="cc" class="ltrinput" dir="ltr" maxlength="7" style="text-transform:uppercase" placeholder="ABC-DEF"></div></div><button class="btn btn-primary btn-sm" id="cg">${t('pos.verify')}</button></details><div id="cmsg"></div>`);
  let stream = null, stop = false;
  const close = m.close; const done = () => { stop = true; if (stream) stream.getTracks().forEach(x => x.stop()); };
  const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { done(); obs.disconnect(); } }); obs.observe(document.body, { childList: true });
  const accept = async arg => { const r = await verifyCard(arg);
    if (!r.ok) { $('#cmsg', m.el).innerHTML = html`<div class="banner bad">${t('pos.card.' + r.why)}</div>`.toString(); return false; }
    cust = { no: r.card.no, ben: r.card.ben, name: r.card.name }; cart = cart.filter(l => { const it = C().items.find(i => i.id === l.id); return !(it.lim > 0 && (r.card.ui[l.id] || 0) + l.qty > it.lim); }); done(); close(); sellTab(); toast(t('pos.member.ok'), 'ok'); return true; };
  const cp = $('#cp', m.el); cp.focus(); cp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); accept({ payload: cp.value }); } };
  $('#cg', m.el).onclick = () => accept({ no: $('#cn', m.el).value, code: $('#cc', m.el).value });
  if ('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    $('#cv-wrap', m.el).innerHTML = `<button class="btn btn-ghost btn-sm" id="cam" type="button">📷 ${t('pos.camera')}</button>`;
    $('#cam', m.el).onclick = async () => { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = document.createElement('video'); v.srcObject = stream; v.setAttribute('playsinline', ''); v.muted = true; v.className = 'cam'; $('#cv-wrap', m.el).replaceChildren(v); await v.play();
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      const tick = async () => { if (stop) return; try { const f = await det.detect(v); if (f.length && await accept({ payload: f[0].rawValue })) return; } catch { } setTimeout(tick, 300); }; tick(); }
      catch { $('#cmsg', m.el).innerHTML = html`<div class="banner warn">${t('pos.camera.fail')}</div>`.toString(); } };
  } else $('#cv-wrap', m.el).innerHTML = html`<p class="small muted">${t('pos.camera.none')}</p>`.toString();
}

/* ---------- payment / sale ---------- */
async function requireShift() {
  if (shift) return true;
  tab = 'shift'; paint(); toast(t('pos.shift.need'), 'bad'); return false;
}
async function payModal() {
  if (!(await requireShift())) return;
  const tot = cartTotal(); let method = 'cash';
  const m = modal(html`<h3>${t('pos.charge')}</h3><p class="big-total">PKR ${fmtNum(tot)}</p>
    <div class="seg"><button data-m="cash" class="on">${t('pay.cash')}</button><button data-m="other">${t('pay.other')}</button></div><p class="small muted" id="oth" hidden>${t('pay.other.d')}</p>
    <div class="field" id="tf"><label>${t('pos.tendered')}</label><input id="td" type="number" inputmode="decimal" dir="ltr" class="ltrinput" value="${tot}" step="any"></div><p class="big-change">${t('rc.change')}: <b id="ch">0</b></p>
    <p><button class="btn btn-primary" id="ok" style="width:100%;min-height:52px">${t('pos.confirm')}</button></p>`);
  const upd = () => { const td = Number($('#td', m.el).value) || 0; $('#ch', m.el).textContent = fmtNum(r2(Math.max(0, td - tot))); $('#ok', m.el).disabled = method === 'cash' && td + 0.001 < tot; };
  $$('[data-m]', m.el).forEach(b => b.onclick = () => { method = b.dataset.m; $$('[data-m]', m.el).forEach(x => x.classList.toggle('on', x === b)); $('#tf', m.el).hidden = method !== 'cash'; $('#oth', m.el).hidden = method === 'cash'; upd(); });
  $('#td', m.el).oninput = upd; $('#td', m.el).select(); upd();
  $('#ok', m.el).onclick = async e => { e.target.disabled = true; const td = method === 'cash' ? Number($('#td', m.el).value) : tot; m.close(); await checkout({ method, tendered: td, change: method === 'cash' ? r2(Math.max(0, td - tot)) : 0 }); };
}
async function checkout(payment) {
  const items = C().items; seq += 1; await kv.set('pos.seq', seq);
  const billNo = dev.series + '-' + String(seq).padStart(5, '0'), at = new Date().toISOString();
  const lines = cart.map(l => { const it = items.find(i => i.id === l.id); return { itemId: it.id, qty: l.qty, unitPrice: unit(it) }; });
  const ev = { clientId: crypto.randomUUID(), type: 'sale', at, billNo, shiftClientId: shift.clientId, customerType: cust ? 'member' : 'public', cardNo: cust ? cust.no : null, lines, payment };
  const total = cartTotal(), list = cartList();
  const bill = { billNo, at, total, subtotal: list, discount: r2(Math.max(0, list - total)), customerType: ev.customerType, cardNo: ev.cardNo, beneficiaryId: cust ? cust.ben : null, cashier: { name: lastName() }, payment,
    lines: lines.map(l => { const it = items.find(i => i.id === l.itemId); return { ...l, nameEn: it.nameEn, nameUr: it.nameUr, listPrice: it.price }; }), returned: {} };
  applySale(ev, C()); V.recent.unshift(bill); V.recent.length = Math.min(V.recent.length, 60);
  shift.n++; shift.total = r2(shift.total + total); shift.discount = r2(shift.discount + bill.discount); if (payment.method === 'cash') shift.cash = r2(shift.cash + total);
  await kv.set('pos.shift', shift); await seal();
  cart = []; const res = await dispatch(ev); cust = null; paintBar();
  receiptModal(bill, res); sellTab();
}
function receiptModal(bill, res) {
  const st = C().settings; const s = { ...st, org: st.org };
  const msg = res && res.queued ? html`<div class="banner info">${res.auth ? t('pos.saved.auth') : t('pos.saved.offline')}</div>` : res && res.rejected ? html`<div class="banner bad">${t('pos.rejected', { e: res.rejected })}</div>` : res && res.flags && res.flags.length ? html`<div class="banner warn">${t('pos.flagged')}</div>` : html`<div class="banner ok">${t('pos.saved.ok')}</div>`;
  const m = modal(html`${msg}${receiptHtml(bill, s, { screen: true })}<div class="ct"><button class="btn btn-primary" id="rp">${t('rc.print')}</button><button class="btn btn-ghost" id="rn">${t('pos.newsale')}</button></div>`);
  $('#rp', m.el).onclick = () => printHtml(receiptHtml(bill, s), '@page{size:80mm auto;margin:0}'); $('#rn', m.el).onclick = m.close;
}

/* ---------- bills & returns ---------- */
async function billsTab() {
  const body = $('#pbody', root); const pend = new Set((await outbox.all()).filter(i => i.keep && i.state === 'pending').map(i => i.meta && i.meta.billNo));
  mount(body, html`<div class="pos-page"><h2>${t('pos.tab.bills')}</h2>${V.recent.length ? html`<div class="tbl-wrap"><table class="t"><thead><tr><th>${t('sl.bill')}</th><th>${t('sl.time')}</th><th>${t('sl.cust')}</th><th>${t('sl.total')}</th><th></th></tr></thead><tbody>
    ${V.recent.map(b => html`<tr class="click" data-b="${b.billNo}"><td class="mono">${b.billNo}</td><td>${fmtDate(b.at, true)}</td><td>${b.customerType === 'member' ? t('pos.member.short') : t('pos.public')}</td><td><b>${fmtNum(b.total)}</b></td><td>${pend.has(b.billNo) ? html`<span class="badge b-scheduled">${t('pos.pending')}</span>` : html`<span class="badge b-approved">✓</span>`}${Object.keys(b.returned).length ? html` <span class="badge b-alert">${t('pos.returned')}</span>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">${t('none')}</p>`}</div>`);
  $$('[data-b]', body).forEach(r => r.onclick = () => billModal(V.recent.find(b => b.billNo === r.dataset.b)));
}
function billModal(b) {
  const st = C().settings;
  const m = modal(html`${receiptHtml(b, st, { screen: true })}<div class="ct"><button class="btn btn-ghost" id="rp">${t('rc.print')}</button><button class="btn btn-primary" id="rt">${t('pos.return')}</button></div>`);
  $('#rp', m.el).onclick = () => printHtml(receiptHtml(b, st), '@page{size:80mm auto;margin:0}');
  $('#rt', m.el).onclick = () => { m.close(); returnModal(b); };
}
function returnModal(b) {
  const m = modal(html`<h3>${t('pos.return')} · <span class="mono">${b.billNo}</span></h3><form id="rf2" novalidate>${b.lines.map(l => { const max = r2(l.qty - (b.returned[l.itemId] || 0)); return html`<div class="field"><label>${nm(l)} <span class="muted">(${t('pos.max')} ${max})</span></label><input type="number" step="any" min="0" max="${max}" name="${l.itemId}" value="0" dir="ltr" class="ltrinput" ${max <= 0 ? 'disabled' : ''}></div>`; })}
    <div class="field"><label>${t('pos.return.reason')}</label><input name="reason"></div><div class="field"><label>${t('pos.return.stock')}</label><select name="restock"><option value="restock">${t('pos.return.restock')}</option><option value="damaged">${t('pos.return.damaged')}</option></select></div>
    <p class="small muted">${t('pos.return.d')}</p><button class="btn btn-primary">${t('pos.return')}</button></form>`);
  $('#rf2', m.el).onsubmit = async e => { e.preventDefault(); const f = e.target; const lines = b.lines.map(l => ({ itemId: l.itemId, qty: Number(f[l.itemId].value) || 0 })).filter(l => l.qty > 0);
    if (!lines.length || f.reason.value.trim().length < 3) return toast(t('e.reason_required'), 'bad');
    for (const l of lines) if (l.qty > r2(b.lines.find(x => x.itemId === l.itemId).qty - (b.returned[l.itemId] || 0)) + 1e-9) return toast(t('e.return_exceeds_sale'), 'bad');
    const ev = { clientId: crypto.randomUUID(), type: 'return', at: new Date().toISOString(), billNo: b.billNo, shiftClientId: shift ? shift.clientId : null, lines, reason: f.reason.value.trim(), restock: f.restock.value };
    const refund = r2(lines.reduce((s, l) => s + l.qty * b.lines.find(x => x.itemId === l.itemId).unitPrice, 0));
    applyReturn(ev, C()); for (const l of lines) b.returned[l.itemId] = r2((b.returned[l.itemId] || 0) + l.qty);
    if (shift) { shift.refunds = r2(shift.refunds + (b.payment.method === 'cash' ? refund : 0)); await kv.set('pos.shift', shift); }
    await seal(); m.close(); const res = await dispatch(ev); paintBar(); toast(res.rejected ? t('pos.rejected', { e: res.rejected }) : t('pos.return.done', { n: fmtNum(refund) }), res.rejected ? 'bad' : 'ok'); billsTab(); };
}

/* ---------- shift ---------- */
async function shiftTab() {
  const body = $('#pbody', root); const rej = (await outbox.all()).filter(i => i.keep && i.state === 'rejected');
  const issues = rej.length ? html`<div class="box" style="margin-top:1.2rem"><h3>${t('pos.issues.title')}</h3><p class="small muted">${t('pos.issues.d')}</p><table class="t"><tbody>${rej.map(r => html`<tr><td class="mono">${r.meta.billNo || r.meta.type}</td><td class="neg">${t('e.' + r.error) !== 'e.' + r.error ? t('e.' + r.error) : r.error}</td><td class="ct"><button class="btn btn-ghost btn-sm" data-retry="${r.id}">${t('pos.retry')}</button><button class="btn btn-ghost btn-sm" data-drop="${r.id}">${t('pos.dismiss')}</button></td></tr>`)}</tbody></table></div>` : '';
  if (!shift) {
    mount(body, html`<div class="pos-page"><h2>${t('pos.shift.open.t')}</h2><form id="so" class="panel" style="max-width:420px" novalidate><div class="field"><label>${t('pos.float')}</label><input name="f" type="number" step="any" value="0" dir="ltr" class="ltrinput"></div><button class="btn btn-primary">${t('pos.shift.open')}</button></form>${issues}</div>`);
    $('#so', body).onsubmit = async e => { e.preventDefault(); const f = Math.max(0, Number(e.target.f.value) || 0); const ev = { clientId: crypto.randomUUID(), type: 'shift_open', at: new Date().toISOString(), openingFloat: f };
      shift = { clientId: ev.clientId, openedAt: ev.at, float: f, n: 0, total: 0, discount: 0, cash: 0, refunds: 0 }; await kv.set('pos.shift', shift); await dispatch(ev); paintBar(); tab = 'sell'; paint(); };
  } else {
    const exp = r2(shift.float + shift.cash - shift.refunds);
    mount(body, html`<div class="pos-page"><h2>${t('pos.shift.cur')}</h2><div class="kpis"><div class="kpi"><div class="num">${shift.n}</div><small>${t('rp.bills')}</small></div><div class="kpi"><div class="num">${fmtNum(shift.total)}</div><small>${t('rp.total')}</small></div><div class="kpi"><div class="num">${fmtNum(shift.discount)}</div><small>${t('rp.discount')}</small></div><div class="kpi"><div class="num">${fmtNum(exp)}</div><small>${t('sh.expected')}</small></div></div>
      <form id="sc" class="panel" style="max-width:420px" novalidate><p class="small muted">${t('pos.shift.since')}: ${fmtDate(shift.openedAt, true)}</p><div class="field"><label>${t('sh.counted')}</label><input name="c" type="number" step="any" dir="ltr" class="ltrinput"></div><button class="btn btn-primary">${t('pos.shift.close')}</button></form>${issues}</div>`);
    $('#sc', body).onsubmit = async e => { e.preventDefault(); const c = Number(e.target.c.value); if (!Number.isFinite(c) || c < 0 || e.target.c.value === '') return;
      const diff = r2(c - exp); if (!confirm(t('pos.shift.confirm', { d: (diff > 0 ? '+' : '') + fmtNum(diff) }))) return;
      const ev = { clientId: crypto.randomUUID(), type: 'shift_close', shiftClientId: shift.clientId, at: new Date().toISOString(), countedCash: c };
      const sh = shift; shift = null; await kv.del('pos.shift'); await dispatch(ev); paintBar(); toast(t('pos.shift.closed'), 'ok'); shiftTab(); void sh; };
  }
  $$('[data-retry]', body).forEach(b => b.onclick = async () => { await outbox.mark(b.dataset.retry, { state: 'pending', error: null }); await outbox.flush(); paintBar(); shiftTab(); });
  $$('[data-drop]', body).forEach(b => b.onclick = async () => { if (confirm(t('pos.dismiss.q'))) { await outbox.remove(b.dataset.drop); shiftTab(); } });
}
