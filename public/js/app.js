/* App shell: hash router, public layout, language toggle, offline/sync indicator, service worker, admin auto-lock. */
import { t, getLang, setLang } from './i18n.js';
import { html, raw, mount, $, $$, tokens, outbox, toast } from './util.js';
import * as P from './public.js';
import { apply } from './wizard.js';
import { adminRoute, resetAdmin } from './admin.js';
import { posRoute } from './pos.js';
import * as P3 from './public3.js';

const app = $('#app');
let layout = null;
const ROUTES = {
  '': P.home, about: P.about, programs: P.programs, store: P.store, apply, status: P.status, donate: P.donate,
  transparency: P.transparency, news: P.news, contact: P.contact, volunteer: P.volunteer,
  faq: P3.faq, ticket: P3.ticket, feedback: P3.feedback,
};
const NAV = ['', 'about', 'programs', 'store', 'status', 'transparency', 'contact'];

async function buildPublic() {
  const c = await P.getConfig(); const h = c.helpline || {};
  mount(app, html`<div class="topbar"><div class="wrap"><span>${h.phone ? html`${t('ct.helpline')}: <a class="ltr" href="tel:${h.phone}">${h.phone}</a>` : t('top.msg')}</span><span class="hide-m">${t('top.dignity')}</span></div></div>
  <header class="site"><div class="wrap bar"><a class="brand" href="#/"><img class="logo" src="/img/logo-256.png" width="54" height="54" alt=""><span>${t('brand')}<small>${t('tagline')}</small></span></a>
    <nav class="main" id="nav" aria-label="main">${NAV.map(k => html`<a href="#/${k}" data-k="${k}">${t('nav.' + (k || 'home'))}</a>`)}<a href="#/donate" class="btn btn-gold" style="margin-top:.5rem;display:none" id="mdon">${t('nav.donate')}</a></nav>
    <div class="tools"><button class="btn btn-ghost lang" id="lang" aria-label="language">${getLang() === 'ur' ? 'English' : 'اردو'}</button><a class="btn btn-primary hide-m" href="#/apply">${t('nav.apply')}</a><button class="btn btn-ghost menu-btn" id="mb" aria-label="menu" aria-expanded="false">☰</button></div></div></header>
  <main id="main" tabindex="-1"></main>
  <footer class="site"><div class="wrap cols2"><div><div class="foot-brand"><img src="/img/logo-256.png" width="84" height="84" alt=""><div><b>${t('brand')}</b><span>${t('tagline')}</span><small>${t('slogan.line')}</small></div></div><p style="max-width:28em">${t('foot.about')}</p></div>
    <div><h4>${t('foot.links')}</h4><ul><li><a href="#/apply">${t('nav.apply')}</a></li><li><a href="#/status">${t('nav.status')}</a></li><li><a href="#/donate">${t('nav.donate')}</a></li><li><a href="#/faq">${t('nav.faq')}</a></li><li><a href="#/ticket">${t('tk.check')}</a></li><li><a href="#/volunteer">${t('nav.volunteer')}</a></li><li><a href="#/news">${t('nav.news')}</a></li></ul></div>
    <div><h4>${t('ct.helpline')}</h4><ul><li>${h.phone ? html`<a class="ltr" href="tel:${h.phone}">${h.phone}</a>` : t('tbd')}</li><li>${h.email || ''}</li><li><a href="#/admin">${t('foot.staff')}</a></li></ul></div></div></footer>`);
  $('#lang').onclick = toggleLang;
  const nav = $('#nav'), mb = $('#mb');
  mb.onclick = () => { const o = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', o); mb.textContent = o ? '✕' : '☰'; $('#mdon').style.display = o ? 'inline-flex' : 'none'; };
  nav.onclick = e => { if (e.target.closest('a')) { nav.classList.remove('open'); mb.textContent = '☰'; } };
}

function toggleLang() { setLang(getLang() === 'ur' ? 'en' : 'ur'); layout = null; app.innerHTML = ''; route(); }

async function route() {
  const hash = location.hash.slice(1) || '/'; const parts = hash.split('?')[0].split('/').filter(Boolean);
  const isAdmin = parts[0] === 'admin', isPos = parts[0] === 'pos';
  window.__noAuthRedirect = isPos;
  $('.skip').textContent = t('skip');
  const go = async () => {
    if (isPos) {
      if (layout !== 'pos') { app.innerHTML = ''; layout = 'pos'; }
      document.body.classList.remove('admin'); document.body.classList.add('pos');
      await posRoute(app, { onLang: toggleLang });
    } else if (isAdmin) {
      document.body.classList.remove('pos');
      if (layout !== 'admin') { app.innerHTML = ''; layout = 'admin'; }
      await adminRoute(parts.slice(1), app, { onLang: toggleLang });
    } else {
      document.body.classList.remove('admin', 'pos');
      if (layout !== 'public') { await buildPublic(); layout = 'public'; }
      const key = parts[0] || ''; const page = ROUTES[key] || P.home;
      $$('#nav a[data-k]').forEach(a => a.getAttribute('data-k') === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
      const main = $('#main'); main.innerHTML = '';
      document.title = (key ? t('nav.' + key) + ' · ' : '') + t('brand');
      await page(main);
      if (!location.hash.includes('keep')) window.scrollTo({ top: 0 });
    }
  };
  try {
    if (document.startViewTransition) { const vt = document.startViewTransition(go); vt.ready.catch(() => { }); vt.finished.catch(() => { }); await vt.updateCallbackDone; }
    else await go();
  }
  catch (e) { console.error(e); }
}
window.addEventListener('hashchange', route);

/* ---------- offline / sync indicator (pending count always visible) ---------- */
const net = document.createElement('div'); net.className = 'net'; net.setAttribute('role', 'status'); document.body.append(net);
async function paintNet() {
  const items = await outbox.all().catch(() => []); const pend = items.filter(i => i.state === 'pending').length, rej = items.filter(i => i.state === 'rejected' && !i.keep);
  const off = !navigator.onLine;
  net.classList.toggle('show', off || pend > 0 || rej.length > 0);
  net.innerHTML = '';
  if (off) net.append(Object.assign(document.createElement('span'), { textContent: '⚠ ' + t('net.offline') }));
  if (pend) { const b = document.createElement('b'); b.textContent = pend; net.append(t('net.pending'), ' ', b); if (!off) { const bt = Object.assign(document.createElement('button'), { className: 'btn btn-light btn-sm', textContent: t('net.sync') }); bt.onclick = () => outbox.flush(); net.append(bt); } }
  if (rej.length) { const bt = Object.assign(document.createElement('button'), { className: 'btn btn-light btn-sm', textContent: t('net.rejected', { n: rej.length }) }); bt.onclick = async () => { for (const r of rej) if (!r.keep) await outbox.remove(r.id); toast(t('net.dismissed')); }; net.append(bt); }
}
window.addEventListener('pb-outbox', async () => { paintNet(); try { const reg = await navigator.serviceWorker.ready; if (reg.sync) await reg.sync.register('pb-sync'); } catch { } });
window.addEventListener('online', async () => { await outbox.flush(); paintNet(); });
window.addEventListener('offline', paintNet);
setInterval(() => { outbox.flush().then(paintNet); }, 30000);

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { });
  navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'flush-outbox') outbox.flush().then(paintNet); });
}

/* ---------- staff auto-lock after 15 idle minutes ---------- */
let last = Date.now(); ['click', 'keydown', 'touchstart', 'pointermove'].forEach(ev => addEventListener(ev, () => { last = Date.now(); }, { passive: true }));
setInterval(() => { if (tokens.admin && location.hash !== '#/pos' && Date.now() - last > 15 * 60e3) { tokens.admin = null; resetAdmin(); toast(t('adm.locked'), 'bad'); if (location.hash.startsWith('#/admin')) location.hash = '#/admin/login'; } }, 20000);

route(); paintNet(); outbox.flush().then(paintNet);
