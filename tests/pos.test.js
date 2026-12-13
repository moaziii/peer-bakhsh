'use strict';
/* Phase 2 API test (card, stock, offline-POS sync, returns, shifts, alerts, governance).
   Usage: BASE=http://localhost:3111 CREDS=path/to/FIRST_RUN_CREDENTIALS.txt node tests/pos.test.js */
const fs = require('fs'), assert = require('assert'), crypto = require('crypto');
const BASE = process.env.BASE || 'http://localhost:3000';
const creds = {};
for (const l of fs.readFileSync(process.env.CREDS || 'data/FIRST_RUN_CREDENTIALS.txt', 'utf8').split('\n').slice(1)) { const [u, , p] = l.trim().split(/\s+/); if (u) creds[u] = p; }
const call = async (method, url, body, token) => {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
async function login(u, p) {
  const a = await call('POST', '/api/admin/login', { username: u, password: p || creds[u] }); assert.equal(a.status, 200, 'login ' + u);
  const b = await call('POST', '/api/admin/verify2fa', { challenge: a.body.challenge, code: a.body.devCode }); assert.equal(b.status, 200); return b.body.token;
}
const uid = () => crypto.randomUUID();
(async () => {
  const adm = await login('admin'), cm = await login('committee1');
  /* --- an approved beneficiary (human decision, verified call logged) --- */
  const mobile = '0300' + String(Date.now()).slice(-7), cnic = '35202' + String(Date.now()).slice(-7) + '3';
  const o = await call('POST', '/api/otp/request', { mobile }); const v = await call('POST', '/api/otp/verify', { mobile, code: o.body.devCode }); const tok = v.body.token;
  const body = { applicant: { fullName: 'Card Holder', guardianName: 'Her Father', cnic, dob: '1985-04-12', mobile, maritalStatus: 'widowed' }, address: { text: 'House 1, Test Street', area: 'Test', lat: 32.1, lng: 74.1 },
    family: { size: 5, children: 3, elderly: 0, widows: 1, orphans: 2, disabled: 0, chronicIllness: false }, economy: { monthlyIncome: 9000, earners: 1, incomeSource: 'x', housing: 'rented', debt: 0 },
    needs: { items: ['ration'], emergency: false, note: '' }, references: [{ name: 'Ref One', phone: '03001112223', relation: 'n' }], docs: ['cnic_front', 'cnic_back', 'utility_bill'].map(type => ({ type, dataUrl: png })), consent: { accepted: true } };
  const ap = await call('POST', '/api/applications', body, tok); assert.equal(ap.status, 200, JSON.stringify(ap.body)); const ref = ap.body.ref;
  const ca = await call('POST', `/api/admin/applications/${ref}/call`, { with: 'applicant', outcome: 'verified', notes: 'ok', checklist: {} }, cm);
  if (ca.status !== 200) { const ve = await login('verifier1'); const c2 = await call('POST', `/api/admin/applications/${ref}/call`, { with: 'applicant', outcome: 'verified', notes: 'ok', checklist: {} }, ve); assert.equal(c2.status, 200, JSON.stringify(c2.body)); }
  const dec = await call('POST', `/api/admin/applications/${ref}/decision`, { action: 'approve', reason: 'Verified by call' }, cm); assert.equal(dec.status, 200, JSON.stringify(dec.body));
  const mine = await call('GET', '/api/applications/mine', null, tok); const card = mine.body.applications[0].card;
  assert(card && card.status === 'pending_handover' && /^PB1\.\d{5}\.[A-Z2-7]{13}$/.test(card.payload), 'card issued after approval');
  console.log('✓ approval issues a digital card (pending handover)', card.no);

  /* --- staff users --- */
  const mk = (username, role) => call('POST', '/api/admin/users', { username, name: username, role, password: 'Passw0rd!' + username }, adm);
  const sfx = String(Date.now()).slice(-5); const mgrU = 'mgr' + sfx, cashU = 'cash' + sfx;
  assert.equal((await mk(mgrU, 'store_manager')).status, 200); assert.equal((await mk(cashU, 'cashier')).status, 200);
  const mgr = await login(mgrU, 'Passw0rd!' + mgrU), cash = await login(cashU, 'Passw0rd!' + cashU);
  assert.equal((await call('GET', '/api/admin/items', null, cash)).status, 403, 'cashier cannot manage items');
  assert.equal((await call('GET', '/api/admin/cards', null, cash)).status, 403);
  assert.equal((await call('POST', `/api/admin/cards/${card.no}/status`, { action: 'suspend', reason: 'long enough reason' }, mgr)).status, 403, 'store manager cannot suspend');

  /* --- handover needs ID check --- */
  const hv1 = await call('POST', `/api/admin/cards/${card.no}/handover`, { cnicLast4: '0000' }, mgr); assert.equal(hv1.status, 409);
  const hv = await call('POST', `/api/admin/cards/${card.no}/handover`, { cnicLast4: cnic.slice(-4), photo: png }, mgr); assert.equal(hv.status, 200, JSON.stringify(hv.body));
  console.log('✓ handover checks CNIC digits, activates card; wrong digits refused');

  /* --- settings: cap 1000 --- */
  const st = (await call('GET', '/api/admin/settings', null, adm)).body; st.store.monthlyCapAmount = 1000; st.store.discountPercent = 50;
  assert.equal((await call('PUT', '/api/admin/settings', st, adm)).status, 200);

  /* --- items & stock --- */
  const it = await call('POST', '/api/admin/items', { sku: 'RICE' + sfx, nameEn: 'Rice 5kg', nameUr: 'چاول', price: 1000, cost: 700, unit: 'bag', minStock: 3, monthlyLimit: 2, qty: 10, expiry: '2027-06-01' }, mgr); assert.equal(it.status, 200, JSON.stringify(it.body));
  const rice = it.body; assert.equal(rice.memberPriceEffective, 500); assert.equal(rice.qty, 10);
  const oil = (await call('POST', '/api/admin/items', { sku: 'OIL' + sfx, nameEn: 'Oil 1L', price: 400, qty: 1 }, mgr)).body;
  assert.equal((await call('POST', '/api/admin/items', { sku: 'RICE' + sfx, nameEn: 'dup', price: 1 }, mgr)).status, 409, 'duplicate sku');
  const imp = await call('POST', '/api/admin/items/import', { csv: `sku,nameEn,price,qty\nSUG${sfx},Sugar 1kg,150,20\nbad${sfx},,x,1\n` }, mgr); assert.equal(imp.body.created, 1); assert.equal(imp.body.errors.length, 1);
  assert.equal((await call('POST', `/api/admin/items/${rice.id}/stock`, { type: 'adjust_down', qty: 1, note: 'x' }, mgr)).status, 400, 'adjust needs reason');
  console.log('✓ items, duplicate guard, CSV import, stock adjust needs a reason');

  /* --- device pairing --- */
  const series = 'T' + String.fromCharCode(65 + (Date.now() % 26));
  const dev = await call('POST', '/api/admin/devices', { name: 'Counter 1', series }, adm);
  assert.equal(dev.status, 200, JSON.stringify(dev.body));
  assert.equal((await call('POST', '/api/pos/pair', { code: 'WRONGCODE' }, cash)).status, 404);
  const pr = await call('POST', '/api/pos/pair', { code: dev.body.pairCode }, cash); assert.equal(pr.status, 200); const deviceId = pr.body.device.id;
  assert.equal((await call('POST', '/api/pos/pair', { code: dev.body.pairCode }, cash)).status, 404, 'code is single-use');
  const bs = await call('GET', '/api/pos/bootstrap?deviceId=' + deviceId, null, cash); assert.equal(bs.status, 200);
  const cardInfo = (await call('GET', '/api/admin/cards/' + card.no, null, mgr)).body; const sig = cardInfo.payload.split('.')[2];
  const r = bs.body.roster.find(x => x.no === card.no); assert.equal(r.st, 'active'); assert.equal(r.sh, sha(sig), 'roster lets the POS verify the QR offline'); assert.equal(r.ch, sha(sig.slice(0, 6)));
  assert(!JSON.stringify(bs.body).includes(cnic), 'no CNIC on device');
  console.log('✓ device pairing (single-use code), bootstrap roster verifies QR offline, no CNIC on device');

  /* --- offline-style sync: shift, member sale, replay (idempotent) --- */
  const S = series; const shiftId = uid(), now = new Date().toISOString();
  const sync = (events, token = cash) => call('POST', '/api/pos/sync', { deviceId, events }, token);
  assert.equal((await sync([{ clientId: shiftId, type: 'shift_open', at: now, openingFloat: 500 }])).status, 200);
  const saleEv = { clientId: uid(), type: 'sale', at: now, billNo: S + '-00001', shiftClientId: shiftId, customerType: 'member', cardNo: card.no, lines: [{ itemId: rice.id, qty: 1, unitPrice: 500 }], payment: { method: 'cash', tendered: 500, change: 0 } };
  const s1 = await sync([saleEv]); assert.equal(s1.status, 200, JSON.stringify(s1.body)); assert.deepEqual(s1.body.results[0].flags, []);
  const s1b = await sync([saleEv]); assert.equal(s1b.body.results[0].duplicate, true);
  let rn = (await call('GET', '/api/admin/items?q=Rice', null, mgr)).body.items[0]; assert.equal(rn.qty, 9, 'stock reduced once');
  console.log('✓ sale sync deducts stock once; replay is idempotent');

  /* --- flags: quota, wrong price, oversold --- */
  const ev2 = { clientId: uid(), type: 'sale', at: now, billNo: S + '-00002', shiftClientId: shiftId, customerType: 'member', cardNo: card.no, lines: [{ itemId: rice.id, qty: 2, unitPrice: 500 }, { itemId: oil.id, qty: 3, unitPrice: 100 }], payment: { method: 'cash', tendered: 2000, change: 600 } };
  const s2 = await sync([ev2]); assert.equal(s2.status, 200); const fl = s2.body.results[0].flags;
  assert(fl.includes('quota_exceeded') && fl.includes('price_mismatch') && fl.includes('oversold'), 'flags: ' + fl);
  const al = (await call('GET', '/api/admin/alerts?status=open', null, mgr)).body.items; assert(al.some(a => a.type === 'quota_exceeded'));
  assert.equal((await call('POST', `/api/admin/alerts/${al[0].id}/resolve`, { note: 'checked' }, mgr)).status, 200);
  assert.equal((await sync([{ ...ev2, clientId: uid(), billNo: 'ZZ-00001' }])).status, 422, 'bill series must match device');
  assert.equal((await sync([{ ...ev2, clientId: uid(), billNo: S + '-00003', cardNo: '99999' }])).status, 422, 'unknown card');
  console.log('✓ quota / price / oversold are flagged for humans (sale is recorded, not blocked)');

  /* --- return --- */
  assert.equal((await sync([{ clientId: uid(), type: 'return', at: now, billNo: S + '-00001', shiftClientId: shiftId, lines: [{ itemId: rice.id, qty: 5 }], reason: 'wrong item', restock: 'restock' }])).status, 422, 'cannot return more than sold');
  const rt = await sync([{ clientId: uid(), type: 'return', at: now, billNo: S + '-00001', shiftClientId: shiftId, lines: [{ itemId: rice.id, qty: 1 }], reason: 'wrong item', restock: 'restock' }]); assert.equal(rt.status, 200);
  assert((await call('GET', '/api/admin/alerts?status=open', null, mgr)).body.items.some(a => a.type === 'return_review'), 'cashier return is queued for manager review');

  /* --- shift close with a cash difference --- */
  const sc = await sync([{ clientId: uid(), type: 'shift_close', shiftClientId: shiftId, at: now, countedCash: 2000 }]); assert.equal(sc.status, 200);
  const sh = sc.body.results[0].shift;
  assert.equal(sh.expected, 1800, 'expected cash = 500 float + 500 + 1300 sales - 500 refund'); assert.equal(sh.difference, 200);
  assert((await call('GET', '/api/admin/alerts?status=open', null, mgr)).body.items.some(a => a.type === 'cash_difference'));
  console.log('✓ returns capped by quantity sold; cashier returns reviewed; shift close computes expected cash and flags a difference');

  /* --- governance: only committee/admin suspend; effect visible to POS; sale made before suspension is not flagged --- */
  const beforeSuspend = new Date().toISOString(); await new Promise(r => setTimeout(r, 20));
  const sus = await call('POST', `/api/admin/cards/${card.no}/status`, { action: 'suspend', reason: 'Reported misuse, under review' }, cm); assert.equal(sus.status, 200);
  assert.equal((await call('POST', `/api/admin/cards/${card.no}/status`, { action: 'suspend', reason: 'short' }, cm)).status, 400);
  const bs2 = await call('GET', '/api/pos/bootstrap?deviceId=' + deviceId, null, cash); assert.equal(bs2.body.roster.find(x => x.no === card.no).st, 'suspended');
  const past = beforeSuspend;
  const lateSync = await sync([{ clientId: uid(), type: 'sale', at: past, billNo: S + '-00010', customerType: 'member', cardNo: card.no, lines: [{ itemId: (imp.body.created ? bs.body.items.find(i => i.sku === 'SUG' + sfx).id : oil.id), qty: 1, unitPrice: 75 }], payment: { method: 'cash', tendered: 75, change: 0 } }]);
  assert.equal(lateSync.status, 200); assert(lateSync.body.results[0].flags.includes('card_invalid') === false, 'sale at a moment the card was still active is not flagged');
  const nowSale = await sync([{ clientId: uid(), type: 'sale', at: new Date().toISOString(), billNo: S + '-00011', customerType: 'member', cardNo: card.no, lines: [{ itemId: rice.id, qty: 1, unitPrice: 500 }], payment: { method: 'cash', tendered: 500, change: 0 } }]);
  assert(nowSale.body.results[0].flags.includes('card_invalid'), 'sale on a suspended card is flagged');
  assert.equal((await call('POST', `/api/admin/cards/${card.no}/status`, { action: 'reactivate', reason: 'Checked, all fine now' }, cm)).status, 200);
  const rep = await call('GET', '/api/admin/reports/daily', null, mgr); assert.equal(rep.status, 200); assert.equal(rep.body.notes.advisoryOnly, true); assert(rep.body.sales.n >= 3);
  console.log('✓ suspension/reactivation are human decisions with reasons; POS roster follows; reports are advisory');

  /* --- device control --- */
  assert.equal((await call('POST', '/api/admin/devices/' + deviceId, { wipe: true }, adm)).status, 200);
  assert.equal((await call('GET', '/api/pos/bootstrap?deviceId=' + deviceId, null, cash)).body.wipe, true, 'remote wipe flag reaches the device');
  assert.equal((await call('POST', '/api/admin/devices/' + deviceId, { active: false }, adm)).status, 200);
  const rv = await sync([]); assert.equal(rv.status, 403); assert.equal(rv.body.wipe, true);
  const au = await call('GET', '/api/admin/audit', null, adm); assert.equal(au.body.integrity.ok, true);
  console.log('✓ remote wipe + device revoke; audit chain intact');
  console.log('\nALL PHASE 2 API CHECKS PASSED');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
