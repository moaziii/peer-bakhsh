/* Public pages added in Phase 3: FAQ, ticket status lookup, feedback after a ticket is resolved. No account needed.
   A ticket is looked up with its number AND the phone used; the public view never shows internal notes. */
import { t, getLang } from './i18n.js';
import { html, mount, $, $$, api, toast, fmtDate, ApiError, NetError } from './util.js';

const hero = (title, sub) => html`<div class="pagehead"><div class="wrap reveal"><div class="eyebrow">${t('brand')}</div><h1>${title}</h1>${sub ? html`<p class="lead muted" style="margin-top:1rem;max-width:40em">${sub}</p>` : ''}</div></div>`;
const msg = e => e instanceof NetError ? t('err.offline') : e instanceof ApiError && e.status === 404 ? t('tk.notfound') : e instanceof ApiError && e.status === 429 ? t('e.locked') : e instanceof ApiError && t('e.' + e.data.error) !== 'e.' + e.data.error ? t('e.' + e.data.error) : t('err.generic');

export async function faq(root) {
  mount(root, html`${hero(t('faq.title'), t('faq.lead'))}<section class="s"><div class="wrap" style="max-width:820px" id="fq"><p class="muted">…</p></div></section>`);
  const box = $('#fq', root); const ur = getLang() === 'ur';
  try {
    const d = await api('GET', '/api/public/faq');
    mount(box, html`${d.items.length ? d.items.map(f => html`<details class="panel" style="margin-bottom:.8rem"><summary style="cursor:pointer;font-weight:700">${ur ? f.qUr : f.qEn}</summary><p style="margin-top:.8rem;white-space:pre-wrap">${ur ? f.aUr : f.aEn}</p></details>`) : html`<p class="muted">${t('none')}</p>`}
      <div class="banner info" style="margin-top:1.5rem">${t('faq.more')} <a href="#/contact">${t('nav.contact')}</a> · <a href="#/ticket">${t('tk.check')}</a></div>`);
  } catch (e) { mount(box, html`<div class="banner warn">${msg(e)}</div>`); }
}

export async function ticket(root) {
  mount(root, html`${hero(t('tk.check'), t('tk.check.lead'))}<section class="s"><div class="wrap" style="max-width:640px">
    <form class="panel form" id="tf" novalidate><div class="field"><label for="tn">${t('tk.no')}</label><input id="tn" name="no" dir="ltr" class="ltrinput" placeholder="T-00001" autocomplete="off"></div>
      <div class="field"><label for="tp">${t('f.mobile')}</label><input id="tp" name="phone" type="tel" dir="ltr" class="ltrinput" autocomplete="tel"></div><p><button class="btn btn-primary">${t('tk.lookup')}</button></p></form><div id="tr" style="margin-top:1.5rem"></div></div></section>`);
  const f = $('#tf', root), out = $('#tr', root);
  f.onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(f));
    try {
      const d = await api('POST', '/api/public/ticket-status', v);
      mount(out, html`<article class="panel"><div class="ct" style="justify-content:space-between"><h3 style="margin:0" class="ltr">${d.no}</h3><span class="badge b-${d.status === 'resolved' || d.status === 'closed' ? 'resolved' : 'open'}">${t('tks.' + d.status)}</span></div>
        <p class="muted small">${t('tk.' + d.type)} · ${fmtDate(d.at)}</p>
        ${d.replies.length ? html`<h4>${t('tk.replies.pub')}</h4><ul class="list">${d.replies.map(r => html`<li><span class="small muted">${fmtDate(r.at, true)}</span><span style="flex:1;white-space:pre-wrap">${r.text}</span></li>`)}</ul>` : html`<p class="muted">${t('tk.noreply')}</p>`}
        ${d.canRate ? html`<a class="btn btn-gold" href="#/feedback?no=${d.no}">${t('fb.rate')}</a>` : ''}</article>`);
    } catch (er) { mount(out, html`<div class="banner bad">${msg(er)}</div>`); } };
  const q = new URLSearchParams(location.hash.split('?')[1] || ''); if (q.get('no')) f.no.value = q.get('no');
}

export async function feedback(root) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  mount(root, html`${hero(t('fb.title'), t('fb.lead'))}<section class="s"><div class="wrap" style="max-width:640px"><form class="panel form" id="ff" novalidate>
    <div class="field"><label for="fn">${t('tk.no')}</label><input id="fn" name="no" dir="ltr" class="ltrinput" value="${q.get('no') || ''}"></div>
    <div class="field"><label for="fc">${t('fb.code')}</label><input id="fc" name="code" dir="ltr" class="ltrinput" autocomplete="off" style="text-transform:uppercase"></div>
    <fieldset class="field" style="border:0;padding:0"><legend>${t('fb.rating')}</legend><div class="ct" role="radiogroup">${[1, 2, 3, 4, 5].map(n => html`<label class="btn btn-ghost" style="cursor:pointer"><input type="radio" name="rating" value="${n}" style="margin-inline-end:.3rem">${n} ★</label>`)}</div></fieldset>
    <div class="field"><label for="fm">${t('fb.comment')} (${t('optional')})</label><textarea id="fm" name="comment" maxlength="500"></textarea></div><p><button class="btn btn-primary">${t('send')}</button></p><p class="small muted">${t('fb.low')}</p></form><div id="fo"></div></div></section>`);
  const f = $('#ff', root);
  f.onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); if (!v.rating) return toast(t('fb.pick'), 'bad');
    try { await api('POST', '/api/public/feedback', v); mount($('#fo', root), html`<div class="banner ok">${t('fb.thanks')}</div>`); f.hidden = true; }
    catch (er) { toast(er instanceof ApiError && er.status === 409 ? t('e.already_rated') : msg(er), 'bad'); } };
}
