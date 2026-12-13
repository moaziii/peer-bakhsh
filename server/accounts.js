'use strict';
/**
 * Phase 3 (finance side): suppliers, purchase orders, goods receipt (GRN), supplier bills & credits, fund ledger.
 * Principles: money is recorded, never moved by software. Funds are kept separate; restricted funds (e.g. Zakat, Fitrana)
 * cannot be transferred out or used for store purchases unless the committee changes that setting. Corrections are
 * reversal entries (nothing is edited or deleted); closed periods are locked. Transfers and voids need the committee role.
 */
const S = require('./store');
const V = require('./validate');

const r2 = n => Math.round(n * 100) / 100;
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s));
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);   // PKT

const INCOME_CATS = ['donation', 'grant', 'store_sales', 'other_income'];
const EXPENSE_CATS = ['supplier_payment', 'salaries', 'utilities', 'ro_plant', 'wells', 'sanitation', 'welfare_aid', 'transport', 'other_expense'];

module.exports = function install({ route, need, can, bad, HttpError, db, ip, pos }) {
  const acct = () => db.settings.accounts;
  const fundOf = k => acct().funds.find(f => f.key === k);
  const nextNo = (kind, prefix, w) => prefix + String(S.nextRef(kind)).padStart(w, '0');

  /* ---------- ledger helpers ---------- */
  const liveSign = e => (e.kind === 'income' || e.kind === 'transfer_in') ? 1 : -1;
  function balances() {
    const b = Object.fromEntries(acct().funds.map(f => [f.key, 0]));
    for (const e of db.ledger) if (e.fund in b) b[e.fund] = r2(b[e.fund] + liveSign(e) * e.amount);
    return b;
  }
  function assertOpen(date) { const l = acct().lockedUntil; if (l && date <= l) throw new HttpError(409, 'period_locked'); }
  function addEntry({ date, fund, kind, category, amount, note, ref, by, transferId, voucher, voidOf }) {
    const e = { id: S.uid(6), no: nextNo('ledger', 'L-', 6), date, fund, kind, category, amount: r2(amount), note: note || '', voucher: voucher || '', ref: ref || null,
      by: by ? { id: by.id, name: by.name } : null, at: S.now(), transferId: transferId || null, voidOf: voidOf || null, reversedBy: null };
    db.ledger.push(e); return e;
  }
  function spend(fundKey, amount, forPurchase) {
    const f = fundOf(fundKey); if (!f) throw bad('bad_fund');
    if (forPurchase && f.restricted && !acct().allowRestrictedForPurchases) throw new HttpError(409, 'restricted_fund');
    if (balances()[fundKey] + 1e-9 < amount) throw new HttpError(409, 'fund_insufficient');
  }

  /* ============ SUPPLIERS ============ */
  const supView = s => ({ ...s, balance: r2(db.supplierBills.filter(b => b.supplierId === s.id).reduce((a, b) => a + b.amount - b.paid, 0)) });
  route('GET', '/api/admin/suppliers', { auth: 'admin' }, ({ user }) => {
    need(user, 'purch.read'); return { items: db.suppliers.map(supView), canManage: can(user, 'purch.manage') };
  });
  route('POST', '/api/admin/suppliers', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'purch.manage');
    const name = V.str(body.name, 80); if (name.length < 2) throw bad('validation');
    const s = { id: S.uid(5), no: nextNo('supplier', 'S-', 4), name, contact: V.str(body.contact, 80), phone: V.str(body.phone, 30), address: V.str(body.address, 200), notes: V.str(body.notes, 300), active: true, createdAt: S.now() };
    db.suppliers.push(s); S.audit(user, 'supplier.create', 'supplier', s.no, { name }, ip(req)); return supView(s);
  });
  route('POST', '/api/admin/suppliers/:id', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'purch.manage');
    const s = db.suppliers.find(x => x.id === params.id); if (!s) throw new HttpError(404, 'not_found');
    const name = V.str(body.name != null ? body.name : s.name, 80); if (name.length < 2) throw bad('validation');
    Object.assign(s, { name, contact: V.str(body.contact != null ? body.contact : s.contact, 80), phone: V.str(body.phone != null ? body.phone : s.phone, 30), address: V.str(body.address != null ? body.address : s.address, 200), notes: V.str(body.notes != null ? body.notes : s.notes, 300), active: body.active !== false });
    S.audit(user, 'supplier.update', 'supplier', s.no, { name, active: s.active }, ip(req)); return supView(s);
  });
  // supplier return (goods sent back) → stock goes down, a credit note reduces what we owe
  route('POST', '/api/admin/suppliers/:id/return', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'purch.manage');
    const s = db.suppliers.find(x => x.id === params.id); if (!s) throw new HttpError(404, 'not_found');
    const it = db.items.find(x => x.id === body.itemId); const qty = num(body.qty, -1), cost = num(body.unitCost, -1), reason = V.str(body.reason, 200);
    if (!it || qty <= 0 || cost < 0 || reason.length < 3) throw bad('validation');
    pos.consume(it, qty, 'supplier_return', `${s.no} ${reason}`, user);
    const credit = { id: S.uid(5), no: nextNo('bill', 'SB-', 5), supplierId: s.id, type: 'credit', poNo: null, grnNo: null, invoiceNo: '', date: today(), amount: -r2(qty * cost), paid: 0, status: 'open', payments: [], note: `${it.nameEn} × ${qty}: ${reason}`, createdAt: S.now() };
    db.supplierBills.push(credit); S.audit(user, 'supplier.return', 'supplier', s.no, { item: it.nameEn, qty, credit: credit.amount }, ip(req)); return credit;
  });

  /* ============ PURCHASE ORDERS ============ */
  const poView = po => ({ ...po, supplier: (db.suppliers.find(s => s.id === po.supplierId) || {}).name || '' });
  const findPo = no => { const p = db.purchaseOrders.find(x => x.no === no); if (!p) throw new HttpError(404, 'not_found'); return p; };
  const hist = (po, user, action, text) => po.history.push({ at: S.now(), by: user ? user.name : '', action, text: text || '' });
  function cleanLines(lines) {
    if (!Array.isArray(lines) || !lines.length || lines.length > 80) throw bad('validation');
    const seen = new Set();
    return lines.map(l => { const it = db.items.find(x => x.id === l.itemId); const qty = num(l.qty, -1), uc = num(l.unitCost, -1);
      if (!it || qty <= 0 || uc < 0 || seen.has(it.id)) throw bad('validation'); seen.add(it.id);
      return { itemId: it.id, nameEn: it.nameEn, nameUr: it.nameUr, unit: it.unit, qty, unitCost: r2(uc), received: 0, damaged: 0 }; });
  }
  const poTotal = lines => r2(lines.reduce((a, l) => a + l.qty * l.unitCost, 0));

  route('GET', '/api/admin/purchase-orders', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'purch.read');
    let l = db.purchaseOrders; if (query.status) l = l.filter(p => p.status === query.status);
    return { items: [...l].reverse().slice(0, 200).map(poView), canManage: can(user, 'purch.manage'), canApprove: can(user, 'purch.approve'), threshold: acct().purchaseApprovalAbove };
  });
  route('GET', '/api/admin/purchase-orders/:no', { auth: 'admin' }, ({ user, params }) => {
    need(user, 'purch.read'); const po = findPo(params.no);
    return { po: poView(po), grns: db.grns.filter(g => g.poNo === po.no), canManage: can(user, 'purch.manage'), canApprove: can(user, 'purch.approve'), me: user.id };
  });
  route('POST', '/api/admin/purchase-orders', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'purch.manage');
    const sup = db.suppliers.find(s => s.id === body.supplierId && s.active); if (!sup) throw bad('validation');
    const lines = cleanLines(body.lines);
    const po = { id: S.uid(5), no: nextNo('po', 'PO-', 5), supplierId: sup.id, status: 'draft', lines, total: poTotal(lines), note: V.str(body.note, 300), expectedDate: isDate(body.expectedDate) ? body.expectedDate : '',
      createdBy: { id: user.id, name: user.name }, createdAt: S.now(), approvedBy: null, history: [] };
    hist(po, user, 'create'); db.purchaseOrders.push(po);
    S.audit(user, 'po.create', 'po', po.no, { total: po.total, supplier: sup.name }, ip(req)); return poView(po);
  });
  route('POST', '/api/admin/purchase-orders/:no/edit', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'purch.manage'); const po = findPo(params.no); if (po.status !== 'draft') throw new HttpError(409, 'bad_state');
    po.lines = cleanLines(body.lines); po.total = poTotal(po.lines); po.note = V.str(body.note != null ? body.note : po.note, 300); if (body.expectedDate !== undefined) po.expectedDate = isDate(body.expectedDate) ? body.expectedDate : '';
    hist(po, user, 'edit'); S.audit(user, 'po.edit', 'po', po.no, { total: po.total }, ip(req)); return poView(po);
  });
  route('POST', '/api/admin/purchase-orders/:no/action', { auth: 'admin' }, ({ user, params, body, req }) => {
    const po = findPo(params.no); const a = body.action; const reason = V.str(body.reason, 300);
    if (a === 'submit') {
      need(user, 'purch.manage'); if (po.status !== 'draft') throw new HttpError(409, 'bad_state');
      const th = num(acct().purchaseApprovalAbove);
      if (th > 0 && po.total > th) { po.status = 'pending_approval'; hist(po, user, 'submit', 'needs approval'); } else { po.status = 'ordered'; po.orderedAt = S.now(); hist(po, user, 'ordered'); }
    } else if (a === 'approve' || a === 'reject') {
      need(user, 'purch.approve'); if (po.status !== 'pending_approval') throw new HttpError(409, 'bad_state');
      if (a === 'approve') { if (po.createdBy.id === user.id) throw new HttpError(409, 'same_approver'); po.status = 'ordered'; po.approvedBy = { id: user.id, name: user.name }; po.orderedAt = S.now(); hist(po, user, 'approve', reason); }
      else { if (reason.length < 5) throw bad('reason_required'); po.status = 'draft'; hist(po, user, 'reject', reason); }
    } else if (a === 'cancel') {
      need(user, 'purch.manage'); if (!['draft', 'pending_approval', 'ordered'].includes(po.status) || po.lines.some(l => l.received > 0)) throw new HttpError(409, 'bad_state');
      if (reason.length < 5) throw bad('reason_required'); po.status = 'cancelled'; hist(po, user, 'cancel', reason);
    } else if (a === 'close') {
      need(user, 'purch.manage'); if (po.status !== 'partial') throw new HttpError(409, 'bad_state');
      if (reason.length < 5) throw bad('reason_required'); po.status = 'received'; hist(po, user, 'close_short', reason);
    } else throw bad('bad_action');
    S.audit(user, 'po.' + a, 'po', po.no, { status: po.status, reason }, ip(req)); return poView(po);
  });
  // goods receipt: stock goes up by the GOOD quantity; damaged goods are recorded, not stocked, not billed
  route('POST', '/api/admin/purchase-orders/:no/receive', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'purch.manage'); const po = findPo(params.no);
    if (!['ordered', 'partial'].includes(po.status)) throw new HttpError(409, 'bad_state');
    const inLines = Array.isArray(body.lines) ? body.lines : []; const out = []; let amount = 0;
    for (const l of inLines) {
      const pl = po.lines.find(x => x.itemId === l.itemId); if (!pl) throw bad('validation');
      const rec = num(l.received), dmg = num(l.damaged); if (rec + dmg <= 0) continue;
      if (pl.received + rec > pl.qty * 1.1 + 1e-9) throw bad('over_receipt');
      const uc = (l.unitCost === '' || l.unitCost == null) ? pl.unitCost : num(l.unitCost, -1); if (uc < 0) throw bad('validation');
      const expiry = isDate(l.expiry) ? l.expiry : null;
      out.push({ itemId: pl.itemId, nameEn: pl.nameEn, nameUr: pl.nameUr, received: rec, damaged: dmg, unitCost: r2(uc), poCost: pl.unitCost, expiry }); amount += rec * uc;
    }
    if (!out.length) throw bad('validation');
    const grn = { id: S.uid(5), no: nextNo('grn', 'GRN-', 5), poNo: po.no, supplierId: po.supplierId, at: S.now(), by: { id: user.id, name: user.name }, invoiceNo: V.str(body.invoiceNo, 60), note: V.str(body.note, 300), lines: out, amount: r2(amount) };
    for (const l of out) {
      const pl = po.lines.find(x => x.itemId === l.itemId), it = db.items.find(x => x.id === l.itemId);
      pl.received = Math.round((pl.received + l.received) * 1000) / 1000; pl.damaged = Math.round((pl.damaged + l.damaged) * 1000) / 1000;
      if (l.received > 0 && it) {
        const have = Math.max(0, it.qty); it.cost = r2(((have * it.cost) + l.received * l.unitCost) / (have + l.received));   // weighted-average cost
        pos.stockIn(it, l.received, { expiry: l.expiry, cost: l.unitCost, by: user, reason: 'purchase', note: grn.no });
      }
      if (l.damaged > 0) pos.addAlert('damaged_goods', 'info', 'grn', grn.no, { item: l.nameEn, qty: l.damaged, supplier: (db.suppliers.find(s => s.id === po.supplierId) || {}).name });
      if (Math.abs(l.unitCost - l.poCost) > 0.005) pos.addAlert('price_variance', 'info', 'grn', grn.no, { item: l.nameEn, ordered: l.poCost, invoiced: l.unitCost });
    }
    db.grns.push(grn);
    po.status = po.lines.every(l => l.received + 1e-9 >= l.qty) ? 'received' : 'partial'; hist(po, user, 'receive', grn.no);
    let bill = null;
    if (grn.amount > 0) { bill = { id: S.uid(5), no: nextNo('bill', 'SB-', 5), supplierId: po.supplierId, type: 'bill', poNo: po.no, grnNo: grn.no, invoiceNo: grn.invoiceNo, date: today(), amount: grn.amount, paid: 0, status: 'open', payments: [], note: '', createdAt: S.now() }; db.supplierBills.push(bill); }
    S.audit(user, 'grn.create', 'po', po.no, { grn: grn.no, amount: grn.amount }, ip(req));
    return { grn, bill: bill && bill.no, po: poView(po) };
  });

  /* ============ SUPPLIER BILLS / PAYABLES ============ */
  const billView = b => { const s = db.suppliers.find(x => x.id === b.supplierId) || {}; return { ...b, supplier: s.name || '', due: r2(b.amount - b.paid) }; };
  const billStatus = b => { const due = r2(b.amount - b.paid); b.status = Math.abs(due) < 0.005 ? 'settled' : (b.paid !== 0 ? 'partial' : 'open'); };
  route('GET', '/api/admin/bills', { auth: 'admin' }, ({ user, query }) => {
    if (!can(user, 'purch.read') && !can(user, 'acct.read')) throw new HttpError(403, 'forbidden');
    let l = db.supplierBills; if (query.supplierId) l = l.filter(b => b.supplierId === query.supplierId); if (query.open === '1') l = l.filter(b => b.status !== 'settled');
    return { items: [...l].reverse().slice(0, 300).map(billView), canPay: can(user, 'acct.write'), funds: acct().funds, total: r2(db.supplierBills.reduce((a, b) => a + b.amount - b.paid, 0)) };
  });
  route('POST', '/api/admin/bills/:no/pay', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'acct.write'); const b = db.supplierBills.find(x => x.no === params.no); if (!b) throw new HttpError(404, 'not_found');
    if (b.type !== 'bill') throw new HttpError(409, 'bad_state');
    const amt = r2(num(body.amount, -1)), due = r2(b.amount - b.paid); const date = isDate(body.date) ? body.date : today();
    if (!(amt > 0) || amt > due + 0.005) throw bad('validation');
    assertOpen(date); spend(String(body.fund), amt, true);
    const method = ['cash', 'bank', 'other'].includes(body.method) ? body.method : 'cash';
    const e = addEntry({ date, fund: body.fund, kind: 'expense', category: 'supplier_payment', amount: amt, note: `${b.no} ${b.invoiceNo || ''}`.trim(), ref: { type: 'bill', id: b.no }, by: user, voucher: V.str(body.ref, 60) });
    b.paid = r2(b.paid + amt); b.payments.push({ at: S.now(), date, amount: amt, fund: body.fund, method, ref: V.str(body.ref, 60), entry: e.no, by: user.name }); billStatus(b);
    S.audit(user, 'bill.pay', 'bill', b.no, { amount: amt, fund: body.fund, entry: e.no }, ip(req)); return billView(b);
  });
  route('POST', '/api/admin/bills/:no/apply-credit', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'acct.write'); const b = db.supplierBills.find(x => x.no === params.no), c = db.supplierBills.find(x => x.no === body.creditNo);
    if (!b || !c || b.type !== 'bill' || c.type !== 'credit' || b.supplierId !== c.supplierId) throw bad('validation');
    const amt = r2(num(body.amount, -1)), avail = r2(-(c.amount - c.paid)), due = r2(b.amount - b.paid);
    if (!(amt > 0) || amt > avail + 0.005 || amt > due + 0.005) throw bad('validation');
    b.paid = r2(b.paid + amt); c.paid = r2(c.paid - amt); b.payments.push({ at: S.now(), date: today(), amount: amt, credit: c.no, by: user.name }); billStatus(b); billStatus(c);
    S.audit(user, 'bill.apply_credit', 'bill', b.no, { credit: c.no, amount: amt }, ip(req)); return billView(b);
  });

  /* ============ LEDGER ============ */
  const ledgerFilter = q => {
    let l = db.ledger;
    if (q.fund) l = l.filter(e => e.fund === q.fund); if (q.kind) l = l.filter(e => e.kind === q.kind); if (q.category) l = l.filter(e => e.category === q.category);
    if (isDate(q.from)) l = l.filter(e => e.date >= q.from); if (isDate(q.to)) l = l.filter(e => e.date <= q.to);
    const s = (q.q || '').toLowerCase().trim(); if (s) l = l.filter(e => e.no.toLowerCase().includes(s) || e.note.toLowerCase().includes(s) || e.voucher.toLowerCase().includes(s));
    return l;
  };
  const totals = l => { const t = { income: 0, expense: 0 }; for (const e of l) { if (e.kind === 'income') t.income += e.amount; else if (e.kind === 'expense') t.expense += e.amount; } return { income: r2(t.income), expense: r2(t.expense) }; };
  route('GET', '/api/admin/ledger', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'acct.read'); const l = ledgerFilter(query);
    return { items: [...l].reverse().slice(0, 500), count: l.length, totals: totals(l), balances: balances(), funds: acct().funds, lockedUntil: acct().lockedUntil, canWrite: can(user, 'acct.write'), canApprove: can(user, 'acct.approve'), cats: { income: INCOME_CATS, expense: EXPENSE_CATS } };
  });
  route('POST', '/api/admin/ledger', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'acct.write');
    const kind = body.kind === 'income' ? 'income' : body.kind === 'expense' ? 'expense' : null; if (!kind) throw bad('validation');
    const date = isDate(body.date) ? body.date : today(), amt = r2(num(body.amount, -1)), note = V.str(body.note, 300);
    if (!(amt >= 0.01 && amt <= 1e9) || note.length < 3 || !fundOf(body.fund) || !(kind === 'income' ? INCOME_CATS : EXPENSE_CATS).includes(body.category)) throw bad('validation');
    if (kind === 'expense' && body.category === 'supplier_payment') throw bad('use_bill_payment');
    assertOpen(date); if (kind === 'expense') spend(body.fund, amt, false);
    const e = addEntry({ date, fund: body.fund, kind, category: body.category, amount: amt, note, by: user, voucher: V.str(body.voucher, 60) });
    S.audit(user, 'ledger.add', 'ledger', e.no, { kind, fund: e.fund, amount: amt, category: e.category }, ip(req)); return e;
  });
  route('POST', '/api/admin/ledger/transfer', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'acct.approve');
    const from = fundOf(body.from), to = fundOf(body.to), amt = r2(num(body.amount, -1)), reason = V.str(body.reason, 300), date = isDate(body.date) ? body.date : today();
    if (!from || !to || from.key === to.key || !(amt >= 0.01) || reason.length < 10) throw bad('validation');
    if (from.restricted) throw new HttpError(409, 'restricted_fund');
    assertOpen(date); spend(from.key, amt, false);
    const tid = S.uid(5);
    const o = addEntry({ date, fund: from.key, kind: 'transfer_out', category: 'transfer', amount: amt, note: reason, by: user, transferId: tid });
    const i = addEntry({ date, fund: to.key, kind: 'transfer_in', category: 'transfer', amount: amt, note: reason, by: user, transferId: tid });
    S.audit(user, 'ledger.transfer', 'ledger', o.no, { from: from.key, to: to.key, amount: amt, reason }, ip(req)); return { out: o.no, in: i.no };
  });
  route('POST', '/api/admin/ledger/:no/void', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'acct.approve');
    const e = db.ledger.find(x => x.no === params.no); if (!e) throw new HttpError(404, 'not_found');
    const reason = V.str(body.reason, 300); if (reason.length < 10) throw bad('reason_required');
    if (e.reversedBy || e.voidOf) throw new HttpError(409, 'bad_state');
    assertOpen(e.date);
    const group = e.transferId ? db.ledger.filter(x => x.transferId === e.transferId) : [e];
    const flip = { income: 'expense', expense: 'income', transfer_in: 'transfer_out', transfer_out: 'transfer_in' };
    // reversing a transfer_in or an income must not push a fund negative
    for (const x of group) if (liveSign(x) > 0 && balances()[x.fund] + 1e-9 < x.amount) throw new HttpError(409, 'fund_insufficient');
    const made = group.map(x => { const r = addEntry({ date: x.date > today() ? x.date : today(), fund: x.fund, kind: flip[x.kind], category: x.category, amount: x.amount, note: 'VOID ' + x.no + ': ' + reason, by: user, transferId: x.transferId, voidOf: x.no }); x.reversedBy = r.no; return r.no; });
    // a voided supplier payment re-opens the bill
    if (e.ref && e.ref.type === 'bill') { const b = db.supplierBills.find(x => x.no === e.ref.id); if (b) { const p = b.payments.find(x => x.entry === e.no); if (p) { b.paid = r2(b.paid - p.amount); p.voided = true; billStatus(b); } } }
    S.audit(user, 'ledger.void', 'ledger', e.no, { reason, reversal: made }, ip(req)); return { reversal: made };
  });
  // post a closed shift's net sales to a (non-restricted) fund — once
  route('POST', '/api/admin/ledger/post-shift', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'acct.write');
    const sh = db.shifts.find(s => s.clientId === body.shiftClientId); if (!sh || sh.status !== 'closed') throw new HttpError(409, 'bad_state');
    const f = fundOf(body.fund); if (!f || f.restricted) throw bad('validation');
    if (db.ledger.some(e => e.ref && e.ref.type === 'shift' && e.ref.id === sh.clientId && !e.reversedBy && !e.voidOf)) throw new HttpError(409, 'already_posted');
    const net = r2(db.sales.filter(s => s.shiftClientId === sh.clientId).reduce((a, s) => a + s.total, 0) - db.returns.filter(r => r.shiftClientId === sh.clientId).reduce((a, r) => a + r.refund, 0));
    if (!(net > 0)) throw bad('validation');
    const date = sh.closedAt.slice(0, 10) > today() ? today() : new Date(Date.parse(sh.closedAt) + 5 * 3600e3).toISOString().slice(0, 10); assertOpen(date);
    const e = addEntry({ date, fund: f.key, kind: 'income', category: 'store_sales', amount: net, note: `Shift ${sh.series} ${sh.cashier.name}`, ref: { type: 'shift', id: sh.clientId }, by: user });
    S.audit(user, 'ledger.post_shift', 'ledger', e.no, { shift: sh.id, amount: net }, ip(req)); return e;
  });
  route('GET', '/api/admin/ledger.csv', { auth: 'admin', raw: true }, ({ user, query, res }) => {
    need(user, 'acct.read'); const q = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
    const rows = [['no', 'date', 'fund', 'kind', 'category', 'amount', 'voucher', 'note', 'by', 'ref', 'void_of'].join(',')].concat(ledgerFilter(query).map(e => [e.no, e.date, e.fund, e.kind, e.category, e.amount, q(e.voucher), q(e.note), q(e.by && e.by.name), q(e.ref ? e.ref.type + ':' + e.ref.id : ''), e.voidOf || ''].join(',')));
    S.audit(user, 'ledger.export', 'ledger', '*', { rows: rows.length - 1 }, '');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="ledger.csv"', 'Cache-Control': 'no-store' }); res.end('﻿' + rows.join('\n'));
  });

  /* ============ SUMMARY & SETTINGS ============ */
  route('GET', '/api/admin/accounts/summary', { auth: 'admin' }, ({ user, query }) => {
    if (!can(user, 'acct.read') && !can(user, 'purch.read')) throw new HttpError(403, 'forbidden');
    const month = today().slice(0, 7); const from = isDate(query.from) ? query.from : month + '-01', to = isDate(query.to) ? query.to : today();
    const period = db.ledger.filter(e => e.date >= from && e.date <= to); const cat = { income: {}, expense: {} };
    for (const e of period) if (e.kind === 'income' || e.kind === 'expense') cat[e.kind][e.category] = r2((cat[e.kind][e.category] || 0) + e.amount);
    const payables = r2(db.supplierBills.reduce((a, b) => a + b.amount - b.paid, 0));
    const stockValue = r2(db.items.reduce((a, i) => a + Math.max(0, i.qty) * (i.cost || 0), 0));
    const unposted = db.shifts.filter(s => s.status === 'closed' && !db.ledger.some(e => e.ref && e.ref.type === 'shift' && e.ref.id === s.clientId && !e.reversedBy && !e.voidOf)).map(s => ({ clientId: s.clientId, series: s.series, cashier: s.cashier.name, closedAt: s.closedAt, net: r2(db.sales.filter(x => x.shiftClientId === s.clientId).reduce((a, x) => a + x.total, 0) - db.returns.filter(r => r.shiftClientId === s.clientId).reduce((a, r) => a + r.refund, 0)) }));
    return { from, to, funds: acct().funds, balances: balances(), period: { ...totals(period), cat }, payables, stockValue, unposted, lockedUntil: acct().lockedUntil,
      pendingPo: db.purchaseOrders.filter(p => p.status === 'pending_approval').length, openPo: db.purchaseOrders.filter(p => ['ordered', 'partial'].includes(p.status)).length, canWrite: can(user, 'acct.write'), canApprove: can(user, 'acct.approve') };
  });
  route('GET', '/api/admin/accounts/settings', { auth: 'admin' }, ({ user }) => { need(user, 'acct.read'); return { ...acct(), canApprove: can(user, 'acct.approve') }; });
  route('POST', '/api/admin/accounts/settings', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'acct.approve'); const a = acct();
    if (body.lockedUntil !== undefined) { if (body.lockedUntil !== '' && !isDate(body.lockedUntil)) throw bad('validation'); if (body.lockedUntil && a.lockedUntil && body.lockedUntil < a.lockedUntil && !can(user, '*')) throw new HttpError(403, 'forbidden'); a.lockedUntil = body.lockedUntil; }
    if (body.purchaseApprovalAbove !== undefined) a.purchaseApprovalAbove = num(body.purchaseApprovalAbove);
    if (body.allowRestrictedForPurchases !== undefined) a.allowRestrictedForPurchases = !!body.allowRestrictedForPurchases;
    if (Array.isArray(body.funds)) {
      const next = body.funds.map(f => ({ key: String(f.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20), nameEn: V.str(f.nameEn, 60), nameUr: V.str(f.nameUr, 60) || V.str(f.nameEn, 60), restricted: !!f.restricted }));
      if (next.some(f => !f.key || !f.nameEn) || new Set(next.map(f => f.key)).size !== next.length) throw bad('validation');
      for (const old of a.funds) if (!next.some(f => f.key === old.key) && db.ledger.some(e => e.fund === old.key)) throw bad('fund_in_use');
      a.funds = next;
    }
    S.audit(user, 'accounts.settings', 'settings', 'accounts', { lockedUntil: a.lockedUntil, purchaseApprovalAbove: a.purchaseApprovalAbove, restrictedForPurchases: a.allowRestrictedForPurchases, funds: a.funds.length }, ip(req)); return { ok: true };
  });

  return {};
};
