'use strict';
/* End-to-end API test. Usage: BASE=http://localhost:3111 CREDS=path/to/FIRST_RUN_CREDENTIALS.txt node tests/api.test.js */
const fs = require('fs');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3000';
const creds = {};
for (const l of fs.readFileSync(process.env.CREDS || 'data/FIRST_RUN_CREDENTIALS.txt', 'utf8').split('\n').slice(1)) {
  const [u, , p] = l.trim().split(/\s+/); if (u) creds[u] = p;
}
const call = async (method, url, body, token) => {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const sample = (cnic, mobile, over = {}) => ({
  applicant: { fullName: 'Test Applicant', guardianName: 'Test Father', cnic, dob: '1985-04-12', mobile, maritalStatus: 'widowed' },
  address: { text: 'House 12, Street 4, Test Mohalla', area: 'Test Mohalla', lat: 32.16, lng: 74.18 },
  family: { size: 6, children: 4, elderly: 1, widows: 1, orphans: 2, disabled: 0, chronicIllness: false },
  economy: { monthlyIncome: 12000, earners: 1, incomeSource: 'Daily wage', housing: 'rented', debt: 30000 },
  needs: { items: ['ration', 'medical'], emergency: true, note: '' },
  references: [{ name: 'Ref One', phone: '03001112223', relation: 'Neighbour' }],
  docs: ['cnic_front', 'cnic_back', 'utility_bill'].map(type => ({ type, dataUrl: png })),
  consent: { accepted: true }, ...over,
});
async function login(u) {
  const a = await call('POST', '/api/admin/login', { username: u, password: creds[u] });
  assert.equal(a.status, 200, 'login ' + u);
  const b = await call('POST', '/api/admin/verify2fa', { challenge: a.body.challenge, code: a.body.devCode });
  assert.equal(b.status, 200, '2fa ' + u); return b.body.token;
}
(async () => {
  const mobile = '0300' + String(Date.now()).slice(-7);
  const o = await call('POST', '/api/otp/request', { mobile }); assert.equal(o.status, 200);
  const bad = await call('POST', '/api/otp/verify', { mobile, code: '000000' }); assert.equal(bad.status, 401);
  const v = await call('POST', '/api/otp/verify', { mobile, code: o.body.devCode }); assert.equal(v.status, 200);
  const tok = v.body.token;
  const cnic = '35202' + String(Date.now()).slice(-7) + '1';

  const inval = await call('POST', '/api/applications', { ...sample(cnic, mobile), consent: {} }, tok);
  assert.equal(inval.status, 400); assert(inval.body.fields.consent);
  const under = await call('POST', '/api/applications', sample(cnic, mobile, { applicant: { ...sample(cnic, mobile).applicant, dob: '2015-01-01' } }), tok);
  assert.equal(under.body.fields['applicant.dob'], 'under18');

  const ok = await call('POST', '/api/applications', sample(cnic, mobile), tok);
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); const ref = ok.body.ref;
  const dup = await call('POST', '/api/applications', sample(cnic, mobile), tok);
  assert.equal(dup.status, 409); assert.equal(dup.body.ref, ref);
  console.log('✓ OTP, validation, duplicate-CNIC guard,', ref);

  const mine = await call('GET', '/api/applications/mine', null, tok);
  assert.equal(mine.body.applications[0].status, 'under_review');
  assert(!('screening' in mine.body.applications[0]), 'public status must not leak score');
  assert.equal((await call('GET', '/api/applications/mine')).status, 401);
  console.log('✓ status lookup requires OTP session and hides internal data');

  const cm = await login('committee1'), cm2 = await login('committee2'), ve = await login('verifier1'), adm = await login('admin'), hl = await login('helpline1');
  const d = await call('GET', '/api/admin/applications/' + ref, null, adm);
  assert.equal(d.status, 200); assert.equal(d.body.screening.advisoryOnly, true);
  assert(d.body.screening.score > 50, 'expected a high score, got ' + d.body.screening.score);
  assert(d.body.assigneeId, 'auto-assigned to verifier');
  console.log('✓ screening score', d.body.screening.score, d.body.screening.priority, '· flags:', d.body.screening.flags.map(f => f.code).join(',') || 'none');

  assert.equal((await call('GET', '/api/admin/applications/' + ref, null, hl)).status, 403, 'helpline cannot see full file');
  assert.equal((await call('POST', `/api/admin/applications/${ref}/decision`, { action: 'approve' }, ve)).status, 403, 'verifier cannot decide');
  const early = await call('POST', `/api/admin/applications/${ref}/decision`, { action: 'approve', reason: 'ok' }, cm);
  assert.equal(early.status, 409); assert.equal(early.body.error, 'verification_required');
  console.log('✓ RBAC enforced; approval blocked until verification logged');

  assert.equal((await call('POST', `/api/admin/applications/${ref}/call`, { with: 'applicant', outcome: 'verified', checklist: { identity: true }, notes: 'Confirmed' }, ve)).status, 200);
  const vis = { clientId: 'c1', recommendation: 'verified', gps: { lat: 32.16, lng: 74.18 }, checklist: { homeMatches: true }, notes: 'Visited' };
  assert.equal((await call('POST', `/api/admin/applications/${ref}/visit`, vis, ve)).status, 200);
  assert.equal((await call('POST', `/api/admin/applications/${ref}/visit`, vis, ve)).body.duplicate, true, 'offline retry is idempotent');

  assert.equal((await call('POST', `/api/admin/applications/${ref}/decision`, { action: 'reject', reason: 'x', category: 'other' }, cm)).status, 400, 'reject needs a real reason');
  const ap = await call('POST', `/api/admin/applications/${ref}/decision`, { action: 'approve', reason: 'Verified by call and visit' }, cm);
  assert.equal(ap.body.status, 'approved'); assert(/^PB-\d{5}$/.test(ap.body.beneficiaryId));
  console.log('✓ approval →', ap.body.beneficiaryId);

  const s = await call('GET', '/api/admin/settings', null, adm); s.body.rules.twoPersonApproval = true;
  assert.equal((await call('PUT', '/api/admin/settings', s.body, adm)).status, 200);
  const m2 = '0301' + String(Date.now()).slice(-7), c2 = '35203' + String(Date.now()).slice(-7) + '3';
  const o2 = await call('POST', '/api/otp/request', { mobile: m2 }); const t2 = (await call('POST', '/api/otp/verify', { mobile: m2, code: o2.body.devCode })).body.token;
  const r2 = (await call('POST', '/api/applications', sample(c2, m2), t2)).body.ref;
  await call('POST', `/api/admin/applications/${r2}/call`, { outcome: 'verified', notes: 'ok' }, ve);
  const f1 = await call('POST', `/api/admin/applications/${r2}/decision`, { action: 'approve', reason: 'first' }, cm);
  assert.equal(f1.body.status, 'pending_second_approval');
  assert.equal((await call('POST', `/api/admin/applications/${r2}/decision`, { action: 'approve', reason: 'again' }, cm)).body.error, 'same_approver');
  assert.equal((await call('POST', `/api/admin/applications/${r2}/decision`, { action: 'approve', reason: 'second' }, cm2)).body.status, 'approved');
  console.log('✓ two-person approval: same approver refused, second approver finalises');
  s.body.rules.twoPersonApproval = false; await call('PUT', '/api/admin/settings', s.body, adm);

  const au = await call('GET', '/api/admin/audit?limit=500', null, adm);
  assert.equal(au.body.integrity.ok, true); assert(au.body.items.some(e => e.action === 'application.view'));
  console.log('✓ audit chain intact,', au.body.integrity.total, 'entries (views, decisions, logins recorded)');
  const ob = await call('GET', '/api/admin/outbox', null, adm); assert(ob.body.items.some(m => m.template === 'approved'));
  console.log('✓ notifications queued in outbox (no external gateway)');
  console.log('\nALL API TESTS PASSED');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
