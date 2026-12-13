/* Application wizard. Used by the public "Apply" page (mobile verified by OTP) and by staff for assisted entry.
   Drafts autosave to IndexedDB so a dropped connection never loses a long form. */
import { t } from './i18n.js';
import { html, raw, mount, $, $$, api, tokens, toast, kv, debounce, readImage, sendOrQueue, ApiError, NetError, fmtNum } from './util.js';
import { otpGate } from './public.js';

const get = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
const set = (o, p, v) => { const ks = p.split('.'); let a = o; ks.slice(0, -1).forEach(k => { a = a[k] ??= {}; }); a[ks.at(-1)] = v; };
const blank = () => ({
  applicant: { fullName: '', guardianName: '', cnic: '', dob: '', mobile: '', maritalStatus: '' },
  address: { text: '', area: '', lat: '', lng: '' },
  family: { size: '', children: 0, elderly: 0, widows: 0, orphans: 0, disabled: 0, chronicIllness: false },
  economy: { monthlyIncome: '', earners: '', incomeSource: '', housing: '', debt: 0 },
  needs: { items: [], emergency: false, note: '' },
  references: [{ name: '', phone: '', relation: '' }, { name: '', phone: '', relation: '' }],
  docs: {}, cnicConfirm: false, consent: { accepted: false },
});
const digits = s => String(s || '').replace(/\D/g, '');
const mobileOk = s => { let d = digits(s); if (d.startsWith('0092')) d = d.slice(4); else if (d.startsWith('92') && d.length === 12) d = d.slice(2); else if (d.startsWith('0') && d.length === 11) d = d.slice(1); return /^3\d{9}$/.test(d); };
const DOCS = [['cnic_front', 1], ['cnic_back', 1], ['utility_bill', 1], ['medical_proof', 0], ['widow_proof', 0], ['disability_proof', 0], ['home_photo', 0]];
const NEEDS = ['ration', 'medical', 'education', 'water', 'clothing', 'other'];

export async function wizard(root, { staff = false } = {}) {
  const KEY = staff ? 'draft-staff' : 'draft-apply';
  let data = blank(), step = 0, errs = {};
  const saved = await kv.get(KEY).catch(() => null);
  if (saved && saved.data) { data = Object.assign(blank(), saved.data); step = saved.step || 0; }
  if (!staff && sessionStorage.getItem('pb_am')) data.applicant.mobile = sessionStorage.getItem('pb_am');
  const persist = debounce(() => kv.set(KEY, { data, step }).catch(() => {}), 350);

  /* ---------- field builders ---------- */
  const E = p => errs[p] ? 'err' : '';
  const input = (p, label, o = {}) => html`<div class="field ${E(p)}" data-f="${p}"><label for="w-${p}">${label}</label>
    <input id="w-${p}" data-p="${p}" type="${o.type || 'text'}" value="${get(data, p) ?? ''}" ${o.ltr ? raw('class="ltrinput" dir="ltr"') : ''} ${o.num ? raw('inputmode="numeric" min="0"') : ''} ${o.ro ? 'readonly' : ''} ${o.ph ? raw(`placeholder="${o.ph}"`) : ''} autocomplete="off">
    ${o.hint ? html`<span class="hint">${o.hint}</span>` : ''}<span class="e">${t('err.' + (errs[p] || 'required'))}</span></div>`;
  const select = (p, label, opts, prefix) => html`<div class="field ${E(p)}" data-f="${p}"><label for="w-${p}">${label}</label><select id="w-${p}" data-p="${p}"><option value="">—</option>${opts.map(v => html`<option value="${v}" ${get(data, p) === v ? 'selected' : ''}>${t(prefix + v)}</option>`)}</select><span class="e">${t('err.required')}</span></div>`;
  const textarea = (p, label, hint) => html`<div class="field" data-f="${p}"><label for="w-${p}">${label}</label><textarea id="w-${p}" data-p="${p}">${get(data, p) ?? ''}</textarea>${hint ? html`<span class="hint">${hint}</span>` : ''}</div>`;
  const check = (p, label) => html`<label class="chk"><input type="checkbox" data-p="${p}" ${get(data, p) ? 'checked' : ''}> ${label}</label>`;

  /* ---------- steps ---------- */
  const STEPS = [
    { k: 'personal', fields: ['applicant.fullName', 'applicant.guardianName', 'applicant.cnic', 'applicant.dob', 'applicant.mobile', 'applicant.maritalStatus'],
      view: () => html`<div class="row">${input('applicant.fullName', t('f.fullName'))}${input('applicant.guardianName', t('f.guardian'), { hint: t('f.guardian.h') })}</div>
        <div class="row">${input('applicant.cnic', t('f.cnic'), { ltr: 1, num: 1, ph: '35202-1234567-1', hint: t('f.cnic.h') })}${input('applicant.dob', t('f.dob'), { type: 'date', ltr: 1 })}</div>
        <div class="row">${input('applicant.mobile', t('f.mobile'), { ltr: 1, ro: !staff, hint: staff ? '' : t('f.mobile.h') })}${select('applicant.maritalStatus', t('f.marital'), ['single', 'married', 'widowed', 'divorced'], 'ms.')}</div>`,
      check: () => {
        const a = data.applicant, e = {};
        if (a.fullName.trim().length < 3) e['applicant.fullName'] = 'required';
        if (a.guardianName.trim().length < 3) e['applicant.guardianName'] = 'required';
        if (digits(a.cnic).length !== 13) e['applicant.cnic'] = 'cnic';
        if (!mobileOk(a.mobile)) e['applicant.mobile'] = 'mobile';
        if (!a.maritalStatus) e['applicant.maritalStatus'] = 'required';
        if (!a.dob) e['applicant.dob'] = 'required'; else if ((Date.now() - new Date(a.dob)) / 31557600000 < 18) e['applicant.dob'] = 'under18';
        return e;
      } },
    { k: 'address', fields: ['address.text', 'address.area'],
      view: () => html`${input('address.area', t('f.area'), { hint: t('f.area.h') })}${textarea('address.text', t('f.address'))}
        <div class="field" data-f="address.text"><span class="e">${t('err.required')}</span></div>
        <div class="card" style="margin-bottom:1rem"><b>${t('f.pin')}</b><p class="muted small">${t('f.pin.h')}</p>
          <div class="ct"><button type="button" class="btn btn-ghost btn-sm" id="gps">📍 ${t('f.gps')}</button><span id="gpsout" class="small muted ltr">${data.address.lat ? `${(+data.address.lat).toFixed(5)}, ${(+data.address.lng).toFixed(5)}` : ''}</span></div>
          ${data.address.lat ? html`<iframe title="map" style="border:0;width:100%;height:190px;margin-top:.8rem;border-radius:4px" src="https://www.openstreetmap.org/export/embed.html?bbox=${+data.address.lng - .004}%2C${+data.address.lat - .003}%2C${+data.address.lng + .004}%2C${+data.address.lat + .003}&layer=mapnik&marker=${data.address.lat}%2C${data.address.lng}"></iframe>` : ''}</div>`,
      check: () => { const e = {}; if (data.address.area.trim().length < 2) e['address.area'] = 'required'; if (data.address.text.trim().length < 8) e['address.text'] = 'required'; return e; },
      after: () => { const b = $('#gps'); if (b) b.onclick = () => {
        if (!navigator.geolocation) return toast(t('err.gps'), 'bad');
        b.disabled = true; navigator.geolocation.getCurrentPosition(p => { data.address.lat = p.coords.latitude; data.address.lng = p.coords.longitude; persist(); draw(); }, () => { b.disabled = false; toast(t('err.gps'), 'bad'); }, { enableHighAccuracy: true, timeout: 12000 });
      }; } },
    { k: 'family', fields: ['family.size'],
      view: () => html`<p class="muted">${t('fam.lead')}</p><div class="row">${input('family.size', t('f.size'), { type: 'number', num: 1, ltr: 1 })}${input('family.children', t('f.children'), { type: 'number', num: 1, ltr: 1, hint: t('f.children.h') })}
        ${input('family.elderly', t('f.elderly'), { type: 'number', num: 1, ltr: 1, hint: t('f.elderly.h') })}${input('family.widows', t('f.widows'), { type: 'number', num: 1, ltr: 1 })}
        ${input('family.orphans', t('f.orphans'), { type: 'number', num: 1, ltr: 1 })}${input('family.disabled', t('f.disabled'), { type: 'number', num: 1, ltr: 1 })}</div>${check('family.chronicIllness', t('f.chronic'))}`,
      check: () => { const f = data.family, e = {}; const n = v => v === '' || v == null ? NaN : Number(v);
        if (!(n(f.size) >= 1)) e['family.size'] = 'number';
        for (const k of ['children', 'elderly', 'widows', 'orphans', 'disabled']) if (!(n(f[k]) >= 0)) e['family.' + k] = 'number';
        return e; } },
    { k: 'economy', fields: ['economy.monthlyIncome', 'economy.earners', 'economy.housing'],
      view: () => html`<p class="muted">${t('eco.lead')}</p><div class="row">${input('economy.monthlyIncome', t('f.income'), { type: 'number', num: 1, ltr: 1, hint: t('f.income.h') })}${input('economy.earners', t('f.earners'), { type: 'number', num: 1, ltr: 1 })}</div>
        ${input('economy.incomeSource', t('f.source'), { hint: t('f.source.h') })}<div class="row">${select('economy.housing', t('f.housing'), ['rented', 'owned', 'other'], 'hs.')}${input('economy.debt', t('f.debt'), { type: 'number', num: 1, ltr: 1, hint: t('f.debt.h') })}</div>`,
      check: () => { const x = data.economy, e = {}; const n = v => v === '' || v == null ? NaN : Number(v);
        if (!(n(x.monthlyIncome) >= 0)) e['economy.monthlyIncome'] = 'number'; if (!(n(x.earners) >= 0)) e['economy.earners'] = 'number';
        if (!x.housing) e['economy.housing'] = 'required'; if (!(n(x.debt) >= 0)) e['economy.debt'] = 'number'; return e; } },
    { k: 'needs', fields: ['needs.items'],
      view: () => html`<div class="field ${E('needs.items')}" data-f="needs.items"><label>${t('f.needs')}</label><div class="chips">${NEEDS.map(v => html`<label class="chk"><input type="checkbox" data-need="${v}" ${data.needs.items.includes(v) ? 'checked' : ''}> ${t('need.' + v)}</label>`)}</div><span class="e">${t('err.required')}</span></div>
        ${check('needs.emergency', t('f.emergency'))}<div style="height:1rem"></div>${textarea('needs.note', t('f.note'))}`,
      check: () => data.needs.items.length ? {} : { 'needs.items': 'required' } },
    { k: 'docs', fields: ['docs'],
      view: () => html`<div class="banner info">${t('docs.lead')}</div>
        <div class="docs">${DOCS.map(([k, req]) => { const d = data.docs[k]; const small = d && !d.pdf && (d.w < 700 || d.h < 450);
          return html`<div class="doc ${d ? 'has' : ''} ${errs['docs.' + k] ? 'err' : ''}" data-f="docs.${k}"><b>${t('doc.' + k)} ${req ? html`<span class="pill">${t('required')}</span>` : ''}</b>
            ${d ? (d.pdf ? html`<div class="small">PDF ✓</div>` : html`<img src="${d.dataUrl}" alt="">`) : ''}
            ${small ? html`<span class="small" style="color:var(--amber)">⚠ ${t('docs.small')}</span>` : ''}
            <input type="file" accept="image/*,application/pdf" ${staff ? raw('capture="environment"') : ''} data-doc="${k}" aria-label="${t('doc.' + k)}">
            ${d ? html`<button type="button" class="btn btn-ghost btn-sm" data-rm="${k}">${t('remove')}</button>` : ''}
            <span class="e small" style="color:var(--red);${errs['docs.' + k] ? '' : 'display:none'}">${t('err.required')}</span></div>`; })}</div>
        <div class="consent" style="margin-top:1.4rem"><b>${t('docs.verify')}</b><p class="small">${t('docs.verify.d')}</p>
          <dl class="kv"><dt>${t('f.fullName')}</dt><dd>${data.applicant.fullName}</dd><dt>${t('f.cnic')}</dt><dd class="ltr">${digits(data.applicant.cnic).replace(/^(\d{5})(\d{7})(\d)$/, '$1-$2-$3')}</dd></dl>
          <div class="field ${errs.cnicConfirm ? 'err' : ''}" style="margin:.8rem 0 0"><label class="chk"><input type="checkbox" data-p="cnicConfirm" ${data.cnicConfirm ? 'checked' : ''}> ${t('docs.confirm')}</label><span class="e">${t('err.required')}</span></div></div>`,
      check: () => { const e = {}; for (const [k, req] of DOCS) if (req && !data.docs[k]) e['docs.' + k] = 'required'; if (!data.cnicConfirm) e.cnicConfirm = 'required'; return e; },
      after: () => {
        $$('input[data-doc]').forEach(inp => inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
          try { data.docs[inp.dataset.doc] = await readImage(f); delete errs['docs.' + inp.dataset.doc]; persist(); draw(); } catch (e) { toast(t(e.message === 'big' ? 'err.big' : 'err.file'), 'bad'); } });
        $$('[data-rm]').forEach(b => b.onclick = () => { delete data.docs[b.dataset.rm]; persist(); draw(); });
      } },
    { k: 'refs', fields: ['references'],
      view: () => html`<p class="muted">${t('ref.lead')}</p>${[0, 1].map(i => html`<div class="card" style="margin-bottom:1rem"><b>${t('ref.n', { n: i + 1 })}${i === 1 ? html` <span class="muted small">(${t('optional')})</span>` : ''}</b>
        <div class="row">${input(`references.${i}.name`, t('f.name'))}${input(`references.${i}.phone`, t('f.mobile'), { ltr: 1 })}</div>${input(`references.${i}.relation`, t('ref.rel'))}</div>`)}`,
      check: () => { const e = {}; data.references.forEach((r, i) => { const used = r.name || r.phone || r.relation; if (i === 0 || used) { if (r.name.trim().length < 3) e[`references.${i}.name`] = 'required'; if (!mobileOk(r.phone)) e[`references.${i}.phone`] = 'mobile'; } }); return e; } },
    { k: 'consent', fields: ['consent'],
      view: () => html`<div class="review">
        <div class="card"><b>${t('rev.you')}</b><dl class="kv"><dt>${t('f.fullName')}</dt><dd>${data.applicant.fullName}</dd><dt>${t('f.cnic')}</dt><dd class="ltr">${digits(data.applicant.cnic)}</dd><dt>${t('f.mobile')}</dt><dd class="ltr">${data.applicant.mobile}</dd><dt>${t('f.area')}</dt><dd>${data.address.area}</dd></dl></div>
        <div class="card"><b>${t('rev.house')}</b><dl class="kv"><dt>${t('f.size')}</dt><dd>${data.family.size}</dd><dt>${t('f.income')}</dt><dd>PKR ${fmtNum(data.economy.monthlyIncome)}</dd><dt>${t('f.needs')}</dt><dd>${data.needs.items.map(v => t('need.' + v)).join('، ')}</dd><dt>${t('rev.docs')}</dt><dd>${Object.keys(data.docs).length}</dd></dl></div></div>
        <div class="consent" style="margin-top:1.2rem"><b>${t('cons.title')}</b><p>${staff ? t('cons.staff') : t('cons.text')}</p><ul class="list small"><li>${t('cons.1')}</li><li>${t('cons.2')}</li><li>${t('cons.3')}</li></ul></div>
        <div class="field ${errs.consent ? 'err' : ''}"><label class="chk"><input type="checkbox" data-p="consent.accepted" ${data.consent.accepted ? 'checked' : ''}> ${t('cons.accept')}</label><span class="e">${t('err.required')}</span></div>`,
      check: () => data.consent.accepted ? {} : { consent: 'required' } },
  ];
  const stepOfField = f => ['applicant', 'address', 'family', 'economy', 'needs', 'docs', 'references', 'consent'].indexOf(f.split('.')[0]);

  /* ---------- render ---------- */
  function draw() {
    const S = STEPS[step], last = step === STEPS.length - 1;
    mount(root, html`<form class="panel form reveal" id="wz" novalidate>
      <div class="steplabel"><b>${t('step.n', { n: step + 1, m: STEPS.length })}</b><span class="muted small">${t('wz.' + S.k)}</span></div>
      <ol class="stepper" aria-hidden="true">${STEPS.map((_, i) => html`<li class="${i < step ? 'done' : i === step ? 'now' : ''}"></li>`)}</ol>
      <h2 style="font-size:1.6rem">${t('wz.' + S.k)}</h2>${S.view()}
      <div class="actions"><button type="button" class="btn btn-ghost" id="prev" ${step === 0 ? 'disabled' : ''}>← ${t('back')}</button>
        <button type="submit" class="btn btn-primary" id="next">${last ? t('submit') : t('next') + ' →'}</button></div>
      <p class="small muted center" style="margin-top:1rem">💾 ${t('wz.draft')}</p></form>`);
    const form = $('#wz', root);
    form.oninput = form.onchange = e => {
      const el = e.target; if (el.dataset.need) { const s = new Set(data.needs.items); el.checked ? s.add(el.dataset.need) : s.delete(el.dataset.need); data.needs.items = [...s]; persist(); return; }
      if (!el.dataset.p) return; set(data, el.dataset.p, el.type === 'checkbox' ? el.checked : el.value); persist();
      const w = el.closest('.field'); if (w) w.classList.remove('err');
    };
    $('#prev', root).onclick = () => { step = Math.max(0, step - 1); persist(); draw(); window.scrollTo({ top: 0 }); };
    form.onsubmit = async e => { e.preventDefault(); errs = STEPS[step].check(); if (Object.keys(errs).length) { draw(); const f = $('.err'); f && f.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      if (!last) { step++; persist(); draw(); window.scrollTo({ top: 0 }); } else submit(); };
    if (S.after) S.after();
  }

  /* ---------- submit ---------- */
  async function submit() {
    const btn = $('#next'); btn.disabled = true;
    const body = { applicant: data.applicant, address: data.address, family: data.family, economy: data.economy, needs: data.needs,
      references: data.references.filter(r => r.name || r.phone), consent: { accepted: true }, docs: Object.entries(data.docs).map(([type, d]) => ({ type, dataUrl: d.dataUrl })) };
    const kind = staff ? 'admin' : 'applicant';
    try {
      const r = await sendOrQueue({ method: 'POST', url: staff ? '/api/admin/applications' : '/api/applications', kind, body, onDoneToast: 'app.synced' });
      await kv.del(KEY);
      done(r.queued ? null : r.data.ref);
    } catch (e) {
      btn.disabled = false;
      if (e instanceof ApiError && e.data.error === 'validation') {
        errs = Object.fromEntries(Object.entries(e.data.fields).map(([k, v]) => [k, v]));
        const first = Math.min(...Object.keys(errs).map(stepOfField).filter(i => i >= 0));
        step = Number.isFinite(first) ? first : 0; draw(); return toast(t('err.fix'), 'bad');
      }
      if (e instanceof ApiError && e.data.error === 'duplicate_cnic') return mount(root, html`<div class="panel reveal"><div class="banner warn"><b>${t('dup.title')}</b><p style="margin:.4rem 0 0">${e.data.ref ? t('dup.mine', { ref: e.data.ref }) : t('dup.other')}</p></div><div class="ct"><a class="btn btn-primary" href="#/status">${t('nav.status')}</a><a class="btn btn-ghost" href="#/contact">${t('nav.contact')}</a></div></div>`);
      if (e instanceof ApiError && e.status === 401) { tokens.applicant = null; sessionStorage.removeItem('pb_am'); return toast(t('err.session'), 'bad'); }
      toast(t('err.generic'), 'bad');
    }
  }
  function done(ref) {
    mount(root, html`<div class="panel reveal center"><div class="ico" style="margin-inline:auto;background:var(--green);color:#fff">✓</div>
      <h2>${ref ? t('done.title') : t('done.queued')}</h2>
      ${ref ? html`<p>${t('done.ref')}</p><p><span class="num" style="font-size:2rem;font-weight:800;color:var(--green)">${ref}</span></p>` : html`<p>${t('done.queued.d')}</p>`}
      <p class="muted">${staff ? t('done.staff') : t('done.next')}</p>
      <div class="ct" style="justify-content:center">${staff ? html`<a class="btn btn-primary" href="#/admin/applications">${t('adm.apps')}</a>` : html`<a class="btn btn-primary" href="#/status">${t('nav.status')}</a><a class="btn btn-ghost" href="#/">${t('nav.home')}</a>`}</div></div>`);
    window.scrollTo({ top: 0 });
  }
  draw();
}

/* Public Apply page = OTP gate → wizard */
export async function apply(root) {
  const { html: h, mount: m } = { html, mount };
  m(root, h`<div class="pagehead"><div class="wrap reveal"><div class="eyebrow">${t('brand')}</div><h1>${t('apply.title')}</h1><p class="muted" style="max-width:40em;margin-top:1rem">${t('apply.lead')}</p></div></div>
    <section class="s"><div class="wrap" style="max-width:820px"><div class="banner ok">🔒 ${t('apply.privacy')}</div><div id="ap"></div></div></section>`);
  const box = $('#ap', root);
  const start = () => wizard(box, { staff: false });
  if (tokens.applicant && sessionStorage.getItem('pb_am')) start();
  else otpGate(box, { intro: html`<h3>${t('apply.gate')}</h3><p class="muted">${t('apply.gate.d')}</p>`, onVerified: mobile => { sessionStorage.setItem('pb_am', mobile); start(); } });
}
