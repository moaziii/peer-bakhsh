'use strict';
/* Phase 3 API test: suppliers, purchase orders (approval), goods receipt, payables, fund ledger rules, helpline workflow, FAQ, survey.
   Usage: BASE=http://localhost:3111 CREDS=path/to/FIRST_RUN_CREDENTIALS.txt node tests/p3.test.js */
const fs = require('fs'), assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3000';
const creds = {}; for (const l of fs.readFileSync(process.env.CREDS || 'data/FIRST_RUN_CREDENTIALS.txt', 'utf8').split('\n').slice(1)) { const [u, , p] = l.trim().split(/\s+/); if (u) creds[u] = p; }
const call = async (m, u, b, t) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); const ct = r.headers.get('content-type') || ''; return { status: r.status, body: ct.includes('json') ? await r.json().catch(() => ({})) : await r.text(), ct }; };
async function login(u, p) { const a = await call('POST', '/api/admin/login', { username: u, password: p || creds[u] }); assert.equal(a.status, 200, 'login ' + u); const b = await call('POST', '/api/admin/verify2fa', { challenge: a.body.challenge, code: a.body.devCode }); return b.body.token; }
const ok = async (p, code = 200) => { const r = await p; assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
(async () => {
  const adm = await login('admin'), cm = await login('committee1'), hl = await login('helpline1');
  const sfx = String(Date.now()).slice(-6);
  const mk = (u, role) => call('POST', '/api/admin/users', { username: u, name: u, role, password: 'Passw0rd!' + u }, adm);
  await mk('mg' + sfx, 'store_manager'); await mk('ac' + sfx, 'accountant');
  const mg = await login('mg' + sfx, 'Passw0rd!mg' + sfx), ac = await login('ac' + sfx, 'Passw0rd!ac' + sfx);
  const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

  /* ---- purchasing ---- */
  const item = await ok(call('POST', '/api/admin/items', { sku: 'P3' + sfx, nameEn: 'Flour 10kg', price: 1500, cost: 1000, qty: 10 }, mg));
  const sup = await ok(call('POST', '/api/admin/suppliers', { name: 'Al-Noor Traders', phone: '03001234567' }, mg));
  assert.equal((await call('POST', '/api/admin/suppliers', { name: 'X Co' }, ac)).status, 403, 'accountant cannot create suppliers');
  await ok(call('POST', '/api/admin/accounts/settings', { purchaseApprovalAbove: 5000 }, cm));
  assert.equal((await call('POST', '/api/admin/accounts/settings', { purchaseApprovalAbove: 1 }, mg)).status, 403, 'only committee changes thresholds');
  const po = await ok(call('POST', '/api/admin/purchase-orders', { supplierId: sup.id, lines: [{ itemId: item.id, qty: 10, unitCost: 800 }] }, mg));   // total 8000
  assert.equal(po.status, 'draft'); assert.equal(po.total, 8000);
  assert.equal((await ok(call('POST', `/api/admin/purchase-orders/${po.no}/action`, { action: 'submit' }, mg))).status, 'pending_approval');
  assert.equal((await call('POST', `/api/admin/purchase-orders/${po.no}/action`, { action: 'approve' }, mg)).status, 403, 'creator has no approval right');
  assert.equal((await ok(call('POST', `/api/admin/purchase-orders/${po.no}/action`, { action: 'approve' }, cm))).status, 'ordered');
  console.log('✓ PO over the threshold needs a different person to approve');

  assert.equal((await call('POST', `/api/admin/purchase-orders/${po.no}/receive`, { lines: [{ itemId: item.id, received: 20 }] }, mg)).status, 400, 'over-receipt refused');
  const g1 = await ok(call('POST', `/api/admin/purchase-orders/${po.no}/receive`, { invoiceNo: 'INV-77', lines: [{ itemId: item.id, received: 6, damaged: 1, unitCost: 850, expiry: '2027-12-31' }] }, mg));
  assert.equal(g1.po.status, 'partial'); assert.equal(g1.grn.amount, 5100);
  let it = (await ok(call('GET', '/api/admin/items?q=Flour', null, mg))).items[0]; assert.equal(it.qty, 16, 'stock up by GOOD qty only');
  assert.equal(it.cost, Math.round((10 * 1000 + 6 * 850) / 16 * 100) / 100, 'weighted-average cost');
  const al = (await ok(call('GET', '/api/admin/alerts?status=open', null, mg))).items.map(a => a.type); assert(al.includes('damaged_goods') && al.includes('price_variance'));
  const g2 = await ok(call('POST', `/api/admin/purchase-orders/${po.no}/receive`, { lines: [{ itemId: item.id, received: 4 }] }, mg)); assert.equal(g2.po.status, 'received');
  console.log('✓ goods receipt: partial → received, stock/cost updated, damaged & price variance flagged');

  /* ---- payables & ledger ---- */
  const bills = (await ok(call('GET', '/api/admin/bills?open=1', null, ac))).items; assert.equal(bills.length, 2);
  const big = bills.find(b => b.amount === 5100);
  await ok(call('POST', '/api/admin/ledger', { kind: 'income', fund: 'general', category: 'donation', amount: 20000, note: 'Donation received', date: today }, ac));
  await ok(call('POST', '/api/admin/ledger', { kind: 'income', fund: 'zakat', category: 'donation', amount: 9000, note: 'Zakat received', date: today }, ac));
  assert.equal((await call('POST', '/api/admin/ledger', { kind: 'expense', fund: 'sadaqah', category: 'utilities', amount: 10, note: 'Electricity' }, ac)).status, 409, 'cannot overspend a fund');
  assert.equal((await call('POST', `/api/admin/bills/${big.no}/pay`, { fund: 'zakat', amount: 1000 }, ac)).status, 409, 'restricted fund cannot pay suppliers');
  assert.equal((await call('POST', `/api/admin/bills/${big.no}/pay`, { fund: 'general', amount: 99999 }, ac)).status, 400, 'cannot overpay');
  const paid = await ok(call('POST', `/api/admin/bills/${big.no}/pay`, { fund: 'general', amount: 2000, method: 'bank', ref: 'TRX1' }, ac)); assert.equal(paid.status, 'partial'); assert.equal(paid.due, 3100);
  assert.equal((await call('POST', '/api/admin/ledger/transfer', { from: 'general', to: 'sadaqah', amount: 100, reason: 'Rebalance funds for ration' }, ac)).status, 403, 'accountant cannot transfer');
  assert.equal((await call('POST', '/api/admin/ledger/transfer', { from: 'zakat', to: 'general', amount: 100, reason: 'Use zakat for general costs' }, cm)).status, 409, 'zakat cannot be transferred out');
  await ok(call('POST', '/api/admin/ledger/transfer', { from: 'general', to: 'sadaqah', amount: 1000, reason: 'Rebalance funds for ration' }, cm));
  let sum = await ok(call('GET', '/api/admin/accounts/summary', null, ac)); assert.deepEqual([sum.balances.general, sum.balances.sadaqah, sum.balances.zakat], [17000, 1000, 9000]);
  assert.equal(sum.payables, 6300, 'payables = 3100 + 3200');
  console.log('✓ funds stay separate; restricted funds locked; overspend/overpay refused; transfers need committee');

  /* ---- void, period lock, shift posting, CSV ---- */
  const led = (await ok(call('GET', '/api/admin/ledger', null, ac))).items;
  const gen = led.find(e => e.kind === 'income' && e.fund === 'general');
  assert.equal((await call('POST', `/api/admin/ledger/${gen.no}/void`, { reason: 'Entered twice by mistake' }, ac)).status, 403, 'accountant cannot void');
  assert.equal((await call('POST', `/api/admin/ledger/${gen.no}/void`, { reason: 'short' }, cm)).status, 400, 'reason required');
  assert.equal((await call('POST', `/api/admin/ledger/${gen.no}/void`, { reason: 'Entered twice by mistake' }, cm)).status, 409, 'voiding would take general below zero (already spent)');
  const e2 = await ok(call('POST', '/api/admin/ledger', { kind: 'income', fund: 'project', category: 'grant', amount: 500, note: 'Small grant', date: today }, ac));
  await ok(call('POST', `/api/admin/ledger/${e2.no}/void`, { reason: 'Entered twice by mistake' }, cm));
  assert.equal((await call('POST', `/api/admin/ledger/${e2.no}/void`, { reason: 'Entered twice by mistake' }, cm)).status, 409, 'cannot void twice');
  assert.equal((await ok(call('GET', '/api/admin/accounts/summary', null, ac))).balances.project, 0);
  await ok(call('POST', '/api/admin/accounts/settings', { lockedUntil: today }, cm));
  assert.equal((await call('POST', '/api/admin/ledger', { kind: 'income', fund: 'general', category: 'donation', amount: 5, note: 'Late entry', date: today }, ac)).status, 409, 'locked period refuses entries');
  await ok(call('POST', '/api/admin/accounts/settings', { lockedUntil: '' }, cm));
  const csv = await call('GET', '/api/admin/ledger.csv', null, ac); assert.equal(csv.status, 200); assert(/csv/.test(csv.ct) && csv.body.split('\n').length > 3, 'csv');
  console.log('✓ corrections are reversals; period lock; CSV export');

  /* ---- supplier return ---- */
  const q0 = (await ok(call('GET', '/api/admin/items?q=Flour', null, mg))).items[0].qty;
  await ok(call('POST', `/api/admin/suppliers/${sup.id}/return`, { itemId: item.id, qty: 2, unitCost: 850, reason: 'Wet bags returned' }, mg));
  assert.equal((await ok(call('GET', '/api/admin/items?q=Flour', null, mg))).items[0].qty, q0 - 2, 'return consumes stock');
  const cr = (await ok(call('GET', '/api/admin/bills?open=1', null, ac))).items.find(b => b.type === 'credit'); assert.equal(cr.amount, -1700);
  const ab = await ok(call('POST', `/api/admin/bills/${big.no}/apply-credit`, { creditNo: cr.no, amount: 1700 }, ac)); assert.equal(ab.due, 1400);
  console.log('✓ supplier return reduces stock, credit note offsets payable');

  /* ---- helpline ---- */
  const t1 = await ok(call('POST', '/api/contact', { type: 'inquiry', name: 'Bashir', phone: '03211234567', message: 'My water pump is broken and urgent help needed' }));
  let tl = await ok(call('GET', '/api/admin/tickets?status=active', null, hl)); const row = tl.items.find(x => x.no === t1.no); assert(row && row.hint && row.hint.advisoryOnly, 'rule-based hint is advisory');
  assert(tl.faq.length >= 3 && tl.slaHours > 0);
  const vols = tl.volunteers;
  assert.equal((await call('POST', `/api/admin/tickets/${row.id}`, { status: 'resolved' }, hl)).status, 400, 'cannot resolve silently');
  await ok(call('POST', `/api/admin/tickets/${row.id}`, { assignee: tl.staff[0].id, status: 'in_progress' }, hl));
  assert.equal((await ok(call('POST', `/api/admin/tickets/${row.id}`, { reply: 'Our team will visit tomorrow morning.' }, hl))).publicReplies.length, 1);
  const pub = await ok(call('POST', '/api/public/ticket-status', { no: t1.no, phone: '03211234567' })); assert.equal(pub.replies.length, 1); assert(!('notes' in pub) && !('history' in pub), 'public view leaks no internal data');
  assert.equal((await call('POST', '/api/public/ticket-status', { no: t1.no, phone: '03000000000' })).status, 404, 'wrong phone');
  const done = await ok(call('POST', `/api/admin/tickets/${row.id}`, { status: 'resolved', reply: 'Pump repaired. Please confirm.' }, hl)); assert(done.survey && done.survey.code);
  assert.equal((await call('POST', '/api/public/feedback', { no: t1.no, code: 'WRONGC', rating: 5 })).status, 404, 'wrong survey code');
  await ok(call('POST', '/api/public/feedback', { no: t1.no, code: done.survey.code, rating: 2, comment: 'Still leaking' }));
  assert.equal((await call('POST', '/api/public/feedback', { no: t1.no, code: done.survey.code, rating: 5 })).status, 409, 'rate once');
  tl = await ok(call('GET', '/api/admin/tickets?status=active', null, hl)); const re = tl.items.find(x => x.no === t1.no);
  assert.equal(re.status, 'open'); assert.equal(re.priority, 'high', 'low rating reopens for a human call-back');
  const logged = await ok(call('POST', '/api/admin/tickets', { name: 'Walk-in', phone: '03001111111', message: 'Needs ration card help', type: 'request', channel: 'phone' }, hl)); assert(logged.no);
  console.log('✓ helpline: advisory hints, no silent resolve, replies, survey, low rating reopens, public lookup safe');

  /* ---- FAQ ---- */
  const faq0 = (await ok(call('GET', '/api/public/faq'))).items.length; assert(faq0 >= 3);
  assert.equal((await call('POST', '/api/admin/faq', { qEn: 'Q?', aEn: 'A.' }, ac)).status, 403);
  const f = await ok(call('POST', '/api/admin/faq', { qEn: 'Where is the store?', aEn: 'Near the main road.', qUr: 'اسٹور کہاں ہے؟', aUr: 'مین روڈ کے قریب۔', keywords: ['store'] }, hl));
  assert.equal((await ok(call('GET', '/api/public/faq'))).items.length, faq0 + 1);
  await ok(call('POST', `/api/admin/faq/${f.id}`, { remove: true }, hl)); assert.equal((await ok(call('GET', '/api/public/faq'))).items.length, faq0);
  console.log('✓ FAQ admin + public');
  console.log('ALL PHASE 3 API CHECKS PASSED');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
