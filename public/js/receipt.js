/* Thermal-style receipt (58/80 mm). Respectful wording: members see "your saving", never "subsidy" or "poor".
   Member identity is shown only as the last digits of the member ID. */
import { t, getLang } from './i18n.js';
import { html, fmtNum, fmtDate } from './util.js';

export function receiptHtml(sale, settings = {}, { screen = false } = {}) {
  const ur = getLang() === 'ur'; const nm = l => ur ? (l.nameUr || l.nameEn) : l.nameEn;
  const org = settings.org || {}; const foot = ur ? settings.footerUr : settings.footerEn; const addr = ur ? settings.addressUr : settings.addressEn;
  const ben = sale.beneficiaryId ? '•••' + String(sale.beneficiaryId).slice(-3) : '';
  return html`<div class="receipt ${screen ? 'on-screen' : ''}" dir="${ur ? 'rtl' : 'ltr'}">
    <div class="rc-h"><img class="rc-logo" src="/img/logo-256.png" width="46" height="46" alt=""><br><b>${ur ? (org.nameUr || t('brand')) : (org.nameEn || t('brand'))}</b>${addr ? html`<div>${addr}</div>` : ''}${settings.helpline ? html`<div class="ltr">${settings.helpline}</div>` : ''}</div>
    <div class="rc-m"><span class="ltr">${sale.billNo}</span><span>${fmtDate(sale.at, true)}</span></div>
    <div class="rc-m"><span>${t('rc.cashier')}: ${sale.cashier && sale.cashier.name || ''}</span>${ben ? html`<span>${t('rc.member')}: <span class="ltr">${ben}</span></span>` : ''}</div>
    <hr>${sale.lines.map(l => html`<div class="rc-l"><span class="nm">${nm(l)}</span><span class="ltr">${l.qty} × ${fmtNum(l.unitPrice)}</span><b class="ltr">${fmtNum(Math.round(l.qty * l.unitPrice * 100) / 100)}</b></div>`)}<hr>
    ${sale.discount > 0 ? html`<div class="rc-l"><span class="nm">${t('rc.list')}</span><b class="ltr">${fmtNum(sale.subtotal)}</b></div><div class="rc-l"><span class="nm">${t('rc.saving')}</span><b class="ltr">− ${fmtNum(sale.discount)}</b></div>` : ''}
    <div class="rc-l rc-t"><span class="nm">${t('rc.total')}</span><b class="ltr">PKR ${fmtNum(sale.total)}</b></div>
    <div class="rc-l"><span class="nm">${t('pay.' + sale.payment.method)}</span><span class="ltr">${fmtNum(sale.payment.tendered)}</span><span class="ltr">${t('rc.change')} ${fmtNum(sale.payment.change)}</span></div>
    <div class="rc-f">${foot || t('rc.thanks')}</div><div class="rc-s">${t('tagline')}</div></div>`;
}
