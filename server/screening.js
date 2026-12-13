'use strict';
/**
 * Advisory need screening (Step 2 of the approval workflow).
 *
 * GOVERNANCE: this produces a score + priority + flags as a *recommendation*.
 * It never approves, rejects, or suspends anything. Every factor is recorded
 * with a human-readable reason (English + Urdu) so a committee member can see
 * exactly why the number is what it is, and can disagree with it.
 *
 * Fairness: only economic/household factors are used. No religion, ethnicity,
 * sect, region, or name-derived signals ever enter the score.
 *
 * Max points: income 35 + dependents 15 + vulnerability 25 + earners 10
 *             + housing/debt 10 + urgency 5 = 100
 */

const RULES_VERSION = 'rules-v1';

function round(n) { return Math.round(n * 10) / 10; }

function score(app, rules) {
  const ceiling = Math.max(1, Number(rules.incomeCeilingPerCapita) || 10000);
  const f = app.family, e = app.economy, n = app.needs;
  const size = Math.max(1, f.size);
  const factors = [];
  const add = (key, pts, max, en, ur) => factors.push({ key, points: round(pts), max, en, ur });

  // 1. Income per household member (35)
  const perCapita = e.monthlyIncome / size;
  const incomePts = e.monthlyIncome === 0 ? 35 : 35 * (1 - Math.min(1, perCapita / ceiling));
  add('income', incomePts, 35,
    `Monthly income PKR ${e.monthlyIncome.toLocaleString('en-US')} for ${size} member(s) = PKR ${Math.round(perCapita).toLocaleString('en-US')} per person (reference ceiling PKR ${ceiling.toLocaleString('en-US')}).`,
    `ماہانہ آمدنی ${e.monthlyIncome.toLocaleString('en-US')} روپے، ${size} افراد، یعنی فی فرد تقریباً ${Math.round(perCapita).toLocaleString('en-US')} روپے (حوالہ حد ${ceiling.toLocaleString('en-US')})۔`);

  // 2. Dependents: children + elderly (15)
  const deps = f.children + f.elderly;
  add('dependents', Math.min(15, deps * 3), 15,
    `${f.children} child(ren) and ${f.elderly} elderly member(s) depend on the household.`,
    `${f.children} بچے اور ${f.elderly} بزرگ گھرانے پر انحصار کرتے ہیں۔`);

  // 3. Vulnerability (25, capped)
  let vul = 0; const vEn = [], vUr = [];
  if (f.widows > 0) { vul += 10; vEn.push('widow in household'); vUr.push('گھر میں بیوہ'); }
  if (f.orphans > 0) { vul += 8; vEn.push('orphan(s)'); vUr.push('یتیم بچے'); }
  if (f.disabled > 0) { vul += 10; vEn.push('person(s) with disability'); vUr.push('معذور فرد'); }
  if (f.chronicIllness) { vul += 7; vEn.push('chronic illness'); vUr.push('دائمی بیماری'); }
  add('vulnerability', Math.min(25, vul), 25,
    vEn.length ? `Reported: ${vEn.join(', ')} (to be confirmed by documents/visit).` : 'No vulnerability factors reported.',
    vUr.length ? `بتایا گیا: ${vUr.join('، ')} (دستاویزات/وزٹ سے تصدیق ہوگی)۔` : 'کوئی خاص کمزوری درج نہیں۔');

  // 4. Earning members (10)
  let ePts = 0;
  if (e.earners === 0) ePts = 10; else if (e.earners === 1 && size >= 4) ePts = 5;
  add('earners', ePts, 10,
    `${e.earners} earning member(s) for ${size} people.`,
    `${size} افراد کے لیے ${e.earners} کمانے والے۔`);

  // 5. Housing + debt (10)
  const hPts = (e.housing === 'rented' ? 5 : 0) + (e.debt > 0 ? 5 : 0);
  add('housing', hPts, 10,
    `${e.housing === 'rented' ? 'Rents home' : 'Owns/other housing'}${e.debt > 0 ? `; outstanding debt PKR ${e.debt.toLocaleString('en-US')}` : '; no debt reported'}.`,
    `${e.housing === 'rented' ? 'کرائے کا گھر' : 'اپنا/دیگر رہائش'}${e.debt > 0 ? `؛ قرض ${e.debt.toLocaleString('en-US')} روپے` : '؛ قرض درج نہیں'}۔`);

  // 6. Urgency (5)
  add('urgency', n.emergency ? 5 : 0, 5,
    n.emergency ? 'Applicant marked the need as an emergency.' : 'Not marked as an emergency.',
    n.emergency ? 'درخواست دہندہ نے ہنگامی ضرورت بتائی۔' : 'ہنگامی ضرورت نہیں بتائی۔');

  const total = Math.max(0, Math.min(100, Math.round(factors.reduce((s, x) => s + x.points, 0))));
  const priority = total >= 70 ? 'emergency' : total >= 40 ? 'normal' : 'low';
  return { total, priority, factors };
}

/**
 * Consistency / duplicate flags. Flags are prompts for a human to look closer,
 * not accusations. Each has a severity: 'info' | 'warn' | 'alert'.
 */
function flags(app, others) {
  const out = [];
  const add = (code, severity, en, ur) => out.push({ code, severity, en, ur });
  const norm = s => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const addr = norm(app.address.text);

  const samePhone = others.filter(o => o.ref !== app.ref && o.applicant.mobile === app.applicant.mobile);
  if (samePhone.length) add('same_phone', 'warn',
    `${samePhone.length} other application(s) use the same mobile number (${samePhone.map(o => o.ref).join(', ')}).`,
    `${samePhone.length} دیگر درخواست(یں) اسی موبائل نمبر سے ہیں۔`);

  const sameAddr = addr.length > 8 ? others.filter(o => o.ref !== app.ref && norm(o.address.text) === addr) : [];
  if (sameAddr.length) add('same_address', 'warn',
    `${sameAddr.length} other application(s) list the same address (${sameAddr.map(o => o.ref).join(', ')}). Could be relatives in one house, or a duplicate.`,
    `${sameAddr.length} دیگر درخواست(یں) اسی پتے پر ہیں۔ ایک گھر کے رشتہ دار بھی ہو سکتے ہیں، یا ڈپلیکیٹ۔`);

  const sameCnic = others.filter(o => o.ref !== app.ref && o.applicant.cnic === app.applicant.cnic);
  if (sameCnic.length) add('same_cnic_previous', 'alert',
    `This CNIC appears in earlier application(s): ${sameCnic.map(o => `${o.ref} (${o.status})`).join(', ')}.`,
    `یہ CNIC پہلے کی درخواست(وں) میں موجود ہے۔`);

  const refPhones = app.references.map(r => r.phone);
  if (refPhones.includes(app.applicant.mobile)) add('reference_is_applicant', 'alert',
    'A reference uses the applicant\'s own mobile number.', 'ایک حوالہ کا نمبر درخواست دہندہ کا اپنا ہے۔');
  if (new Set(refPhones).size < refPhones.length) add('reference_duplicate', 'warn',
    'The same number is listed for both references.', 'دونوں حوالوں کا نمبر ایک ہی ہے۔');

  if (app.economy.monthlyIncome === 0 && app.economy.earners > 0) add('income_earner_mismatch', 'warn',
    'Income is 0 but earning members are listed.', 'آمدنی صفر ہے مگر کمانے والے افراد درج ہیں۔');
  if (app.economy.earners > app.family.size) add('earners_exceed_size', 'warn',
    'Earning members exceed household size.', 'کمانے والوں کی تعداد افراد سے زیادہ ہے۔');
  if (app.family.children + app.family.elderly > app.family.size) add('family_counts_exceed', 'warn',
    'Children + elderly exceed household size.', 'بچوں اور بزرگوں کی تعداد گھر کے افراد سے زیادہ ہے۔');

  const types = new Set(app.docs.map(d => d.type));
  const missing = ['cnic_front', 'cnic_back', 'utility_bill'].filter(t => !types.has(t));
  if (missing.length) add('missing_docs', 'info',
    `Missing documents: ${missing.join(', ')}.`, `ناقص دستاویزات: ${missing.join('، ')}۔`);
  if (app.family.widows > 0 && !types.has('widow_proof')) add('claim_without_proof', 'info',
    'Widow claim has no supporting proof attached yet.', 'بیوگی کا دعویٰ ہے مگر ثبوت منسلک نہیں۔');
  if (app.family.disabled > 0 && !types.has('disability_proof')) add('claim_without_proof_dis', 'info',
    'Disability claim has no supporting proof attached yet.', 'معذوری کا دعویٰ ہے مگر ثبوت منسلک نہیں۔');
  if (app.family.chronicIllness && !types.has('medical_proof')) add('claim_without_proof_med', 'info',
    'Chronic illness claim has no medical document attached yet.', 'دائمی بیماری کا دعویٰ ہے مگر میڈیکل ثبوت منسلک نہیں۔');

  return out;
}

function screen(app, others, rules) {
  const s = score(app, rules);
  return {
    version: RULES_VERSION,
    generatedAt: new Date().toISOString(),
    advisoryOnly: true,
    score: s.total,
    priority: s.priority,
    factors: s.factors,
    flags: flags(app, others),
  };
}

module.exports = { screen, RULES_VERSION };
