/* Digital member card: rendering (screen + print), shown to the beneficiary and printable by store staff.
   The QR carries a signed token only (no name/CNIC). Reasons for suspension are never shown here. */
import { t, getLang } from './i18n.js';
import { html, raw, fmtDate, pkr, printHtml } from './util.js';
import { qrSvg } from './qr.js';

/** c: {no, payload, code, name, guardian, beneficiaryId, validUntil, status}; opts.photo: blob/object URL; opts.org */
export function cardFace(c, { photo = '', org = {} } = {}) {
  const ur = getLang() === 'ur';
  const live = c.payload && ['active', 'pending_handover'].includes(c.status);
  return html`<div class="mcard ${c.status !== 'active' ? 'dim' : ''}">
    <div class="mc-head"><img class="mc-logo" src="/img/logo-256.png" width="30" height="30" alt=""><b>${ur ? (org.nameUr || t('brand')) : (org.nameEn || t('brand'))}</b><span>${t('card.title')}</span></div>
    <div class="mc-body">
      <div class="mc-info">
        ${photo ? html`<img class="mc-photo" src="${photo}" alt="">` : ''}
        <div><div class="mc-name">${c.name}</div><div class="mc-sub">${c.guardian || ''}</div>
          <dl><dt>${t('card.id')}</dt><dd class="ltr">${c.beneficiaryId}</dd><dt>${t('card.no')}</dt><dd class="ltr">PBC-${c.no}</dd><dt>${t('card.valid')}</dt><dd>${fmtDate(c.validUntil)}</dd></dl></div>
      </div>
      <div class="mc-qr">${live ? raw(qrSvg(c.payload, { size: 132, label: 'QR ' + c.no })) : html`<div class="mc-off">${t('card.st.' + c.status)}</div>`}${live ? html`<small class="ltr">${c.code}</small>` : ''}</div>
    </div></div>`;
}

export const printCard = (c, opts) => printHtml(cardFace(c, opts), '@page{size:86mm 54mm;margin:0}');

/** Panel for the applicant's status page. */
export function cardPanel(c) {
  const msg = { pending_handover: t('card.msg.pending'), active: '', suspended: t('card.msg.suspended'), lost: t('card.msg.lost') }[c.status] || '';
  const meter = c.cap ? html`<div class="meter-wrap"><div class="small muted">${t('card.month')}: <b>${pkr(c.spent)}</b> / ${pkr(c.cap)}</div><div class="meter"><i style="width:${Math.min(100, c.spent / c.cap * 100)}%"></i></div></div>` : '';
  return html`<div class="card-panel">
    <h4 style="margin:1.2rem 0 .6rem">${t('card.mine')}</h4>
    ${cardFace(c)}
    ${msg ? html`<div class="banner ${c.status === 'pending_handover' ? 'info' : 'warn'}" style="margin-top:.8rem">${msg}</div>` : ''}
    ${c.status === 'active' ? html`<p class="small muted" style="margin-top:.6rem">${t('card.how', { p: c.discountPercent })}</p>${meter}` : ''}
    <p class="small muted">${t('card.private')}</p>
    ${c.payload ? html`<button class="btn btn-ghost btn-sm" data-printcard="${c.no}" type="button">${t('card.print')}</button>` : ''}
  </div>`;
}
