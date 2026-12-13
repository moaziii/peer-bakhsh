'use strict';
/**
 * Phase 2: beneficiary card, items & stock, POS sync (offline-first), returns, shifts, alerts, reports.
 * No external services. The POS verifies cards locally (signed QR / manual code against a cached roster)
 * so it keeps working offline; the server re-checks everything when the sale is synced and raises
 * ALERTS for people to review. Nothing here blocks, suspends or approves anyone automatically:
 * card suspension/reactivation is a human decision (committee/admin) with a written reason.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const S = require('./store');
const V = require('./validate');
const { notifier } = require('./services');

const PKT = 5 * 3600e3; // Pakistan Standard Time (no DST) — "month" and "day" for quotas/reports
const monthKey = iso => new Date(Date.parse(iso) + PKT).toISOString().slice(0, 7);
const dayKey = iso => new Date(Date.parse(iso) + PKT).toISOString().slice(0, 10);
const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

module.exports = function install({ route, need, can, bad, HttpError, db, getApp, timeline, ip }) {
  const settings = () => db.settings.store;

  /* ============ CARDS ============ */
  const cardSig = c => b32(crypto.createHmac('sha256', c.secret).update(c.no + '|' + c.beneficiaryId).digest().subarray(0, 8));
  const cardPayload = c => `PB1.${c.no}.${cardSig(c)}`;
  const cardCode = c => { const s = cardSig(c).slice(0, 6); return s.slice(0, 3) + '-' + s.slice(3); };
  const cardFor = ben => [...db.cards].reverse().find(c => c.beneficiaryId === ben && c.status !== 'replaced');
  const setCardStatus = (c, to, by, action, reason) => {
    c.status = to; c.history.push({ at: S.now(), action, to, by: by ? { id: by.id, name: by.name } : null, reason: reason || '' });
    const app = db.applications.find(a => a.beneficiaryId === c.beneficiaryId); if (app) app.cardStatus = to;
  };
  function issueCard(app, user) {
    const n = S.nextRef('card');
    const c = { no: String(n).padStart(5, '0'), beneficiaryId: app.beneficiaryId, ref: app.ref, secret: crypto.randomBytes(32).toString('hex'),
      status: 'pending_handover', issuedAt: S.now(), validUntil: app.nextReviewAt, handover: null, history: [] };
    c.history.push({ at: c.issuedAt, action: 'issue', to: 'pending_handover', by: user ? { id: user.id, name: user.name } : null, reason: '' });
    db.cards.push(c); app.cardStatus = 'pending_handover';
    S.audit(user, 'card.issue', 'card', c.no, { beneficiaryId: c.beneficiaryId }, '');
    return c;
  }
  // migration safety: approved applications that have no card yet
  for (const a of db.applications) if (a.status === 'approved' && a.beneficiaryId && !cardFor(a.beneficiaryId)) issueCard(a, null);

  const cardWasValidAt = (c, atIso) => {
    let st = null; const t = Date.parse(atIso);
    for (const h of c.history) if (Date.parse(h.at) <= t) st = h.to;
    return st === 'active';
  };

  /* monthly usage per card (sales minus returns) */
  function monthUsage(month) {
    const m = new Map(); const get = no => m.get(no) || (m.set(no, { spend: 0, items: {} }), m.get(no));
    for (const s of db.sales) if (s.cardNo && monthKey(s.at) === month) { const u = get(s.cardNo); u.spend += s.total; for (const l of s.lines) u.items[l.itemId] = (u.items[l.itemId] || 0) + l.qty; }
    for (const r of db.returns) if (r.cardNo && monthKey(r.at) === month) { const u = get(r.cardNo); u.spend -= r.refund; for (const l of r.lines) u.items[l.itemId] = (u.items[l.itemId] || 0) - l.qty; }
    return m;
  }

  /** What the beneficiary sees on the website. No internal reasons are ever shown. */
  function publicCard(app) {
    if (app.status !== 'approved' || !app.beneficiaryId) return null;
    const c = cardFor(app.beneficiaryId); if (!c) return null;
    const cap = num(settings().monthlyCapAmount);
    const u = monthUsage(monthKey(S.now())).get(c.no) || { spend: 0 };
    return { no: c.no, status: c.status, payload: ['active', 'pending_handover'].includes(c.status) ? cardPayload(c) : null, code: cardCode(c),
      validUntil: c.validUntil, name: app.applicant.fullName, guardian: app.applicant.guardianName, beneficiaryId: c.beneficiaryId,
      discountPercent: settings().discountPercent, cap: cap || null, spent: r2(Math.max(0, u.spend)) };
  }

  route('GET', '/api/admin/cards', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'cards.read');
    const q = (query.q || '').toLowerCase().trim();
    let list = db.cards.filter(c => c.status !== 'replaced' || query.all === '1');
    if (query.status) list = list.filter(c => c.status === query.status);
    const rows = list.map(c => { const a = db.applications.find(x => x.beneficiaryId === c.beneficiaryId); return { no: c.no, beneficiaryId: c.beneficiaryId, name: a ? a.applicant.fullName : '', ref: c.ref, status: c.status, issuedAt: c.issuedAt, validUntil: c.validUntil, handoverAt: c.handover && c.handover.at }; })
      .filter(r => !q || r.no.includes(q) || r.beneficiaryId.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    return { items: rows.reverse().slice(0, 300), canManage: can(user, 'cards.manage'), canHandover: can(user, 'cards.handover') };
  });
  route('GET', '/api/admin/cards/:no', { auth: 'admin' }, ({ user, params }) => {
    need(user, 'cards.read');
    const c = db.cards.find(x => x.no === params.no); if (!c) throw new HttpError(404, 'not_found');
    const a = db.applications.find(x => x.beneficiaryId === c.beneficiaryId);
    return { no: c.no, beneficiaryId: c.beneficiaryId, status: c.status, issuedAt: c.issuedAt, validUntil: c.validUntil, history: c.history,
      name: a.applicant.fullName, guardian: a.applicant.guardianName, area: a.address.area, hasPhoto: !!(c.handover && c.handover.photoDocId),
      payload: ['active', 'pending_handover'].includes(c.status) ? cardPayload(c) : null, code: cardCode(c),
      org: db.settings.org, store: settings(), canManage: can(user, 'cards.manage'), canHandover: can(user, 'cards.handover') && c.status === 'pending_handover' };
  });
  route('GET', '/api/admin/cards/:no/photo', { auth: 'admin', raw: true }, ({ user, params, res }) => {
    need(user, 'cards.read');
    const c = db.cards.find(x => x.no === params.no); const d = c && c.handover && db.docs.find(x => x.id === c.handover.photoDocId);
    if (!d) throw new HttpError(404, 'not_found');
    res.writeHead(200, { 'Content-Type': d.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(path.join(S.UPLOAD_DIR, d.id)).pipe(res);
  });
  // Handover = the person collects the card at the store; staff check ID (last 4 CNIC digits) and take a photo. Activates the card.
  route('POST', '/api/admin/cards/:no/handover', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'cards.handover');
    const c = db.cards.find(x => x.no === params.no); if (!c) throw new HttpError(404, 'not_found');
    if (c.status !== 'pending_handover') throw new HttpError(409, 'bad_state');
    const key = 'hv:' + c.no; const th = db.throttles[key] = (db.throttles[key] || []).filter(x => Date.now() - x < 10 * 60e3);
    if (th.length >= 5) throw new HttpError(429, 'locked');
    const app = db.applications.find(a => a.beneficiaryId === c.beneficiaryId);
    if (String(body.cnicLast4 || '').trim() !== app.applicant.cnic.slice(-4)) { th.push(Date.now()); S.audit(user, 'card.handover.id_mismatch', 'card', c.no, {}, ip(req)); throw new HttpError(409, 'id_mismatch'); }
    let photoDocId = null;
    if (body.photo) {
      const p = V.parseDataUrl(body.photo); if (!p || !/^image\//.test(p.mime)) throw bad('bad_document');
      photoDocId = S.uid(8); fs.writeFileSync(path.join(S.UPLOAD_DIR, photoDocId), p.buf);
      const meta = { id: photoDocId, type: 'card_photo', mime: p.mime, size: p.buf.length, uploadedAt: S.now(), verified: true };
      db.docs.push(meta); app.docs.push(meta);
    }
    c.handover = { at: S.now(), by: { id: user.id, name: user.name }, photoDocId };
    setCardStatus(c, 'active', user, 'handover', 'Identity checked against CNIC (last 4 digits).');
    timeline(app, 'card_handover', user, `Card ${c.no} handed over and activated.`);
    S.audit(user, 'card.handover', 'card', c.no, { beneficiaryId: c.beneficiaryId, photo: !!photoDocId }, ip(req));
    return { ok: true };
  });
  // Human decisions on cards (committee / admin) — always with a written reason.
  route('POST', '/api/admin/cards/:no/status', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'cards.manage');
    const c = db.cards.find(x => x.no === params.no); if (!c) throw new HttpError(404, 'not_found');
    const reason = V.str(body.reason, 400); if (reason.length < 10) throw bad('reason_required');
    const app = db.applications.find(a => a.beneficiaryId === c.beneficiaryId);
    const a = body.action; let out = {};
    if (a === 'suspend') { if (c.status !== 'active') throw new HttpError(409, 'bad_state'); setCardStatus(c, 'suspended', user, a, reason); }
    else if (a === 'reactivate') { if (c.status !== 'suspended') throw new HttpError(409, 'bad_state'); setCardStatus(c, 'active', user, a, reason); }
    else if (a === 'lost' || a === 'reissue') {
      if (!['active', 'suspended', 'pending_handover'].includes(c.status)) throw new HttpError(409, 'bad_state');
      setCardStatus(c, a === 'lost' ? 'lost' : 'replaced', user, a, reason);
      const n = issueCard(app, user); out = { newCard: n.no };
    } else throw bad('bad_action');
    timeline(app, 'card_' + a, user, `Card ${c.no}: ${a}. ${reason}`);
    if (a === 'suspend') notifier.queue({ to: app.applicant.mobile, channel: 'sms', template: 'card', ref: app.ref,
      ur: 'آپ کے کارڈ کے بارے میں براہِ کرم ہمارے دفتر یا ہیلپ لائن سے رابطہ کریں۔', en: 'Please contact our office or helpline regarding your card.' });
    S.audit(user, 'card.' + a, 'card', c.no, { beneficiaryId: c.beneficiaryId, reason }, ip(req));
    return { ok: true, ...out };
  });
  // Store staff can raise a concern; the committee decides.
  route('POST', '/api/admin/cards/:no/flag', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'cards.read');
    const c = db.cards.find(x => x.no === params.no); if (!c) throw new HttpError(404, 'not_found');
    const note = V.str(body.note, 400); if (note.length < 5) throw bad('reason_required');
    addAlert('card_concern', 'warn', 'card', c.no, { note, by: user.name });
    S.audit(user, 'card.flag', 'card', c.no, { note }, ip(req)); return { ok: true };
  });

  /* ============ ALERTS ============ */
  function addAlert(type, severity, refType, refId, detail) {
    const a = { id: S.uid(5), at: S.now(), type, severity, refType, refId, detail: detail || {}, status: 'open', resolvedBy: null, resolvedAt: null, note: '' };
    db.alerts.push(a); return a;
  }
  route('GET', '/api/admin/alerts', { auth: 'admin' }, ({ user, query }) => {
    if (!can(user, 'alerts.manage') && !can(user, 'reports.read')) throw new HttpError(403, 'forbidden');
    let l = db.alerts; if (query.status) l = l.filter(a => a.status === query.status);
    return { items: [...l].reverse().slice(0, 300), canResolve: can(user, 'alerts.manage') };
  });
  route('POST', '/api/admin/alerts/:id/resolve', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'alerts.manage');
    const a = db.alerts.find(x => x.id === params.id); if (!a) throw new HttpError(404, 'not_found');
    const note = V.str(body.note, 400); if (note.length < 3) throw bad('reason_required');
    a.status = 'resolved'; a.resolvedBy = user.name; a.resolvedAt = S.now(); a.note = note;
    S.audit(user, 'alert.resolve', 'alert', a.id, { type: a.type, note }, ip(req)); return { ok: true };
  });

  /* ============ ITEMS & STOCK ============ */
  const memberPrice = it => it.memberPrice != null ? it.memberPrice : r2(it.price * (1 - Math.min(100, num(settings().discountPercent)) / 100));
  function applyItem(it, b) {
    const nameEn = V.str(b.nameEn, 80); if (nameEn.length < 2) throw bad('validation');
    const price = num(b.price, -1); if (price < 0) throw bad('validation');
    const dup = x => x !== it;
    const sku = V.str(b.sku, 40), barcode = V.str(b.barcode, 40);
    if (sku && db.items.some(x => dup(x) && x.sku === sku)) throw new HttpError(409, 'duplicate_sku');
    if (barcode && db.items.some(x => dup(x) && x.barcode === barcode)) throw new HttpError(409, 'duplicate_sku');
    Object.assign(it, { sku, barcode, nameEn, nameUr: V.str(b.nameUr, 80) || nameEn, category: V.str(b.category, 40) || 'general', unit: V.str(b.unit, 12) || 'pc',
      cost: num(b.cost), price, memberPrice: (b.memberPrice === '' || b.memberPrice == null) ? null : num(b.memberPrice),
      minStock: num(b.minStock), monthlyLimitQty: num(b.monthlyLimit != null ? b.monthlyLimit : b.monthlyLimitQty), active: b.active !== false });
    return it;
  }
  function stockIn(it, qty, { expiry = null, cost = null, by = null, reason = 'stock_in', note = '' } = {}) {
    db.batches.push({ id: S.uid(5), itemId: it.id, qty, remaining: qty, expiry: expiry || null, cost: cost == null ? it.cost : cost, at: S.now() });
    it.qty = r3(it.qty + qty);
    db.movements.push({ id: S.uid(5), itemId: it.id, qty, reason, note, by: by ? by.name : null, at: S.now() });
  }
  function consume(it, qty, reason, note, by) {
    let left = qty;
    const bs = db.batches.filter(b => b.itemId === it.id && b.remaining > 0).sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.at.localeCompare(b.at));
    for (const b of bs) { if (left <= 0) break; const take = Math.min(b.remaining, left); b.remaining = r3(b.remaining - take); left = r3(left - take); }
    it.qty = r3(it.qty - qty);
    db.movements.push({ id: S.uid(5), itemId: it.id, qty: -qty, reason, note, by: by ? by.name : null, at: S.now() });
  }
  const itemView = it => ({ ...it, memberPriceEffective: memberPrice(it) });

  route('GET', '/api/admin/items', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'items.read');
    const q = (query.q || '').toLowerCase().trim();
    const items = db.items.filter(i => !q || i.nameEn.toLowerCase().includes(q) || i.nameUr.includes(q) || i.sku.toLowerCase().includes(q) || i.barcode === q);
    return { items: items.map(itemView), canManage: can(user, 'items.manage'), canStock: can(user, 'stock.manage'), discountPercent: settings().discountPercent };
  });
  route('POST', '/api/admin/items', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'items.manage');
    const it = applyItem({ id: S.uid(5), qty: 0, createdAt: S.now() }, body);
    db.items.push(it);
    if (num(body.qty) > 0) stockIn(it, num(body.qty), { by: user, note: 'opening stock', expiry: body.expiry });
    S.audit(user, 'item.create', 'item', it.id, { name: it.nameEn, price: it.price }, ip(req)); return itemView(it);
  });
  route('POST', '/api/admin/items/import', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'items.manage');
    const rows = parseCsv(String(body.csv || '').slice(0, 400000));
    if (rows.length < 2) throw bad('validation');
    if (rows.length > 801) throw bad('too_many_rows');
    const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
    const out = { created: 0, updated: 0, errors: [] };
    rows.slice(1).forEach((r, i) => {
      const o = {}; head.forEach((h, j) => { o[h] = (r[j] || '').trim(); });
      try {
        const b = { sku: o.sku, barcode: o.barcode, nameEn: o.nameen || o.name, nameUr: o.nameur, category: o.category, unit: o.unit, cost: o.cost, price: o.price, memberPrice: o.memberprice, minStock: o.minstock, monthlyLimit: o.monthlylimit };
        const ex = (o.sku && db.items.find(x => x.sku === o.sku)) || (o.barcode && db.items.find(x => x.barcode === o.barcode));
        if (ex) { applyItem(ex, { ...ex, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== '')) }); out.updated++; }
        else { const it = applyItem({ id: S.uid(5), qty: 0, createdAt: S.now() }, b); db.items.push(it); if (num(o.qty) > 0) stockIn(it, num(o.qty), { by: user, note: 'opening stock (import)' }); out.created++; }
      } catch (e) { out.errors.push({ row: i + 2, error: e.code || 'validation' }); }
    });
    S.audit(user, 'item.import', 'item', '*', { created: out.created, updated: out.updated, errors: out.errors.length }, ip(req)); return out;
  });
  route('POST', '/api/admin/items/:id', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'items.manage');
    const it = db.items.find(x => x.id === params.id); if (!it) throw new HttpError(404, 'not_found');
    const before = { price: it.price, memberPrice: it.memberPrice, active: it.active };
    applyItem(it, { ...it, ...body });
    S.audit(user, 'item.update', 'item', it.id, { name: it.nameEn, before, after: { price: it.price, memberPrice: it.memberPrice, active: it.active } }, ip(req)); return itemView(it);
  });
  route('POST', '/api/admin/items/:id/stock', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'stock.manage');
    const it = db.items.find(x => x.id === params.id); if (!it) throw new HttpError(404, 'not_found');
    const qty = num(body.qty, -1); if (qty <= 0 || qty > 1e6) throw bad('validation');
    const note = V.str(body.note, 200); const type = body.type;
    if (type === 'in') stockIn(it, qty, { by: user, expiry: /^\d{4}-\d{2}-\d{2}$/.test(body.expiry || '') ? body.expiry : null, cost: body.cost === '' || body.cost == null ? null : num(body.cost), note });
    else if (type === 'adjust_up') { if (note.length < 5) throw bad('reason_required'); stockIn(it, qty, { by: user, reason: 'adjust', note }); }
    else if (type === 'adjust_down' || type === 'waste') { if (note.length < 5) throw bad('reason_required'); consume(it, qty, type === 'waste' ? 'waste' : 'adjust', note, user); }
    else throw bad('bad_action');
    S.audit(user, 'stock.' + type, 'item', it.id, { qty, note, now: it.qty }, ip(req)); return itemView(it);
  });
  route('GET', '/api/admin/items/:id/movements', { auth: 'admin' }, ({ user, params }) => {
    need(user, 'items.read');
    return { items: db.movements.filter(m => m.itemId === params.id).slice(-100).reverse() };
  });

  /* ============ DEVICES (POS tablets/PCs) ============ */
  const devView = d => ({ id: d.id, name: d.name, series: d.series, active: d.active, paired: d.paired, pairedBy: d.pairedBy, lastSync: d.lastSync, wipe: d.wipe });
  const makeCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.randomBytes(8)].map(b => A[b % A.length]).join(''); };
  route('GET', '/api/admin/devices', { auth: 'admin' }, ({ user }) => { need(user, 'devices.manage'); return { items: db.devices.map(devView) }; });
  route('POST', '/api/admin/devices', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'devices.manage');
    const name = V.str(body.name, 40), series = String(body.series || '').toUpperCase();
    if (name.length < 2 || !/^[A-Z]{1,2}$/.test(series)) throw bad('validation');
    if (db.devices.some(d => d.series === series)) throw new HttpError(409, 'duplicate_series');
    const code = makeCode();
    const d = { id: S.uid(5), name, series, active: true, paired: false, pairHash: S.sha(code), pairedBy: null, lastSync: null, wipe: false, createdAt: S.now() };
    db.devices.push(d); S.audit(user, 'device.create', 'device', d.id, { name, series }, ip(req));
    return { device: devView(d), pairCode: code };
  });
  route('POST', '/api/admin/devices/:id', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'devices.manage');
    const d = db.devices.find(x => x.id === params.id); if (!d) throw new HttpError(404, 'not_found');
    let out = {};
    if (body.active !== undefined) d.active = !!body.active;
    if (body.wipe !== undefined) d.wipe = !!body.wipe;
    if (body.repair) { const code = makeCode(); d.pairHash = S.sha(code); d.paired = false; out.pairCode = code; }
    S.audit(user, 'device.update', 'device', d.id, { active: d.active, wipe: d.wipe, repair: !!body.repair }, ip(req));
    return { device: devView(d), ...out };
  });

  /* ============ POS ============ */
  const posSettings = () => { const s = db.settings; return { discountPercent: num(s.store.discountPercent), monthlyCap: num(s.store.monthlyCapAmount), org: s.org, footerEn: s.store.receiptFooterEn, footerUr: s.store.receiptFooterUr, addressEn: s.store.addressEn, addressUr: s.store.addressUr, helpline: s.helpline.phone }; };
  function deviceOf(id) {
    const d = db.devices.find(x => x.id === id);
    if (!d || !d.paired) throw new HttpError(403, 'device_unknown', { wipe: true });
    if (!d.active) throw new HttpError(403, 'device_revoked', { wipe: true });
    return d;
  }
  route('POST', '/api/pos/pair', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'pos.sell');
    const key = 'pair:' + user.id; const th = db.throttles[key] = (db.throttles[key] || []).filter(x => Date.now() - x < 10 * 60e3);
    if (th.length >= 8) throw new HttpError(429, 'locked');
    const h = S.sha(String(body.code || '').trim().toUpperCase());
    const d = db.devices.find(x => x.pairHash === h && !x.paired && x.active);
    if (!d) { th.push(Date.now()); throw new HttpError(404, 'bad_code'); }
    d.paired = true; d.pairedBy = user.name; d.wipe = false;
    S.audit(user, 'device.pair', 'device', d.id, { series: d.series }, ip(req)); return { device: devView(d) };
  });
  route('GET', '/api/pos/bootstrap', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'pos.sell');
    const d = deviceOf(query.deviceId); d.lastSync = S.now();
    const month = monthKey(S.now()); const usage = monthUsage(month);
    const roster = db.cards.filter(c => c.status !== 'replaced').map(c => {
      const a = db.applications.find(x => x.beneficiaryId === c.beneficiaryId); const sig = cardSig(c); const u = usage.get(c.no);
      return { no: c.no, ben: c.beneficiaryId, name: a ? a.applicant.fullName : '', st: c.status, vu: c.validUntil, sh: S.sha(sig), ch: S.sha(sig.slice(0, 6)), us: u ? r2(u.spend) : 0, ui: u ? u.items : {} };
    });
    const items = db.items.filter(i => i.active).map(i => ({ id: i.id, sku: i.sku, barcode: i.barcode, nameEn: i.nameEn, nameUr: i.nameUr, category: i.category, unit: i.unit, price: i.price, mp: memberPrice(i), lim: i.monthlyLimitQty, qty: i.qty }));
    return { serverTime: S.now(), month, device: devView(d), settings: posSettings(), items, roster, wipe: d.wipe };
  });
  route('POST', '/api/pos/wiped', { auth: 'admin' }, ({ user, body }) => {
    need(user, 'pos.sell'); const d = db.devices.find(x => x.id === body.deviceId); if (d) d.wipe = false; return { ok: true };
  });

  const bad422 = (code, clientId) => new HttpError(422, code, { clientId });
  const validAt = v => { const t = Date.parse(v); return Number.isFinite(t) && t < Date.now() + 864e5 && t > Date.now() - 400 * 864e5 ? new Date(t).toISOString() : null; };

  function doSale(ev, user, dev) {
    const dup = db.sales.find(s => s.clientId === ev.clientId); if (dup) return { clientId: ev.clientId, ok: true, duplicate: true };
    const at = validAt(ev.at); if (!at) throw bad422('bad_time', ev.clientId);
    const billNo = String(ev.billNo || '');
    if (!/^[A-Z]{1,2}-\d{3,8}$/.test(billNo) || billNo.split('-')[0] !== dev.series) throw bad422('bad_bill', ev.clientId);
    if (!Array.isArray(ev.lines) || !ev.lines.length || ev.lines.length > 60) throw bad422('bad_lines', ev.clientId);
    const type = ev.customerType === 'member' ? 'member' : 'public';
    let card = null;
    if (type === 'member') { card = db.cards.find(c => c.no === String(ev.cardNo)); if (!card) throw bad422('unknown_card', ev.clientId); }
    const flags = [];
    const lines = ev.lines.map(l => {
      const it = db.items.find(x => x.id === l.itemId); if (!it) throw bad422('unknown_item', ev.clientId);
      const qty = r3(Number(l.qty)), price = Number(l.unitPrice);
      if (!(qty > 0 && qty <= 1000) || !Number.isFinite(price) || price < 0) throw bad422('bad_lines', ev.clientId);
      const expected = type === 'member' ? memberPrice(it) : it.price;
      if (Math.abs(expected - price) > 0.01) flags.push({ type: 'price_mismatch', detail: { item: it.nameEn, charged: price, expected } });
      return { itemId: it.id, nameEn: it.nameEn, nameUr: it.nameUr, unit: it.unit, qty, unitPrice: r2(price), listPrice: it.price };
    });
    const total = r2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
    const list = r2(lines.reduce((s, l) => s + l.qty * l.listPrice, 0));
    if (type === 'member') {
      if (!cardWasValidAt(card, at)) flags.push({ type: 'card_invalid', detail: { card: card.no, now: card.status } });
      const u = monthUsage(monthKey(at)).get(card.no) || { spend: 0, items: {} };
      const cap = num(settings().monthlyCapAmount);
      if (cap > 0 && u.spend + total > cap + 0.01) flags.push({ type: 'quota_exceeded', detail: { kind: 'spend', used: r2(u.spend), thisSale: total, cap } });
      for (const l of lines) { const it = db.items.find(x => x.id === l.itemId); if (it.monthlyLimitQty > 0 && (u.items[l.itemId] || 0) + l.qty > it.monthlyLimitQty + 1e-9) flags.push({ type: 'quota_exceeded', detail: { kind: 'item', item: it.nameEn, used: u.items[l.itemId] || 0, qty: l.qty, limit: it.monthlyLimitQty } }); }
    }
    if (db.sales.some(s => s.billNo === billNo)) flags.push({ type: 'duplicate_bill', detail: { billNo } });
    const method = ev.payment && ev.payment.method === 'other' ? 'other' : 'cash';
    const sale = { id: S.uid(6), clientId: ev.clientId, billNo, deviceId: dev.id, series: dev.series, shiftClientId: ev.shiftClientId || null,
      cashier: { id: user.id, name: user.name }, at, syncedAt: S.now(), customerType: type, cardNo: card ? card.no : null, beneficiaryId: card ? card.beneficiaryId : null,
      lines, subtotal: list, discount: r2(Math.max(0, list - total)), total, payment: { method, tendered: num(ev.payment && ev.payment.tendered, total), change: num(ev.payment && ev.payment.change) }, flags: flags.map(f => f.type) };
    db.sales.push(sale);
    for (const l of lines) {
      const it = db.items.find(x => x.id === l.itemId); consume(it, l.qty, 'sale', billNo, user);
      if (it.qty < 0) flags.push({ type: 'oversold', detail: { item: it.nameEn, qtyNow: it.qty } });
    }
    sale.flags = [...new Set(flags.map(f => f.type))];
    for (const f of flags) addAlert(f.type, f.type === 'card_invalid' || f.type === 'quota_exceeded' ? 'warn' : 'info', 'sale', billNo, f.detail);
    return { clientId: ev.clientId, ok: true, flags: sale.flags };
  }

  function doReturn(ev, user, dev) {
    if (db.returns.find(r => r.clientId === ev.clientId)) return { clientId: ev.clientId, ok: true, duplicate: true };
    const at = validAt(ev.at); if (!at) throw bad422('bad_time', ev.clientId);
    const sale = db.sales.find(s => s.billNo === String(ev.billNo || '')); if (!sale) throw bad422('bill_not_found', ev.clientId);
    const reason = V.str(ev.reason, 200); if (reason.length < 3) throw bad422('reason_required', ev.clientId);
    if (!Array.isArray(ev.lines) || !ev.lines.length) throw bad422('bad_lines', ev.clientId);
    const done = {}; for (const r of db.returns.filter(x => x.billNo === sale.billNo)) for (const l of r.lines) done[l.itemId] = (done[l.itemId] || 0) + l.qty;
    const lines = ev.lines.map(l => {
      const sl = sale.lines.find(x => x.itemId === l.itemId); const qty = r3(Number(l.qty));
      if (!sl || !(qty > 0) || qty + (done[l.itemId] || 0) > sl.qty + 1e-9) throw bad422('return_exceeds_sale', ev.clientId);
      return { itemId: sl.itemId, nameEn: sl.nameEn, nameUr: sl.nameUr, qty, unitPrice: sl.unitPrice };
    });
    const refund = r2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
    const restock = ev.restock === 'damaged' ? 'damaged' : 'restock';
    const ret = { id: S.uid(6), clientId: ev.clientId, billNo: sale.billNo, saleId: sale.id, cardNo: sale.cardNo, deviceId: dev.id, shiftClientId: ev.shiftClientId || null, at, syncedAt: S.now(), lines, refund, reason, restock, by: { id: user.id, name: user.name } };
    db.returns.push(ret);
    for (const l of lines) {
      const it = db.items.find(x => x.id === l.itemId);
      if (restock === 'restock') stockIn(it, l.qty, { by: user, reason: 'return', note: sale.billNo });
      else db.movements.push({ id: S.uid(5), itemId: it.id, qty: 0, reason: 'return_damaged', note: `${sale.billNo} × ${l.qty}`, by: user.name, at: S.now() });
    }
    if (!can(user, 'stock.manage')) addAlert('return_review', 'info', 'return', sale.billNo, { refund, reason, by: user.name });
    S.audit(user, 'pos.return', 'sale', sale.billNo, { refund, restock, reason }, '');
    return { clientId: ev.clientId, ok: true };
  }

  function shiftTotals(sh) {
    const sales = db.sales.filter(s => s.shiftClientId === sh.clientId), rets = db.returns.filter(r => r.shiftClientId === sh.clientId);
    const cash = r2(sales.filter(s => s.payment.method === 'cash').reduce((a, s) => a + s.total, 0));
    const refunds = r2(rets.reduce((a, r) => a + r.refund, 0));
    return { sales: sales.length, total: r2(sales.reduce((a, s) => a + s.total, 0)), discount: r2(sales.reduce((a, s) => a + s.discount, 0)), cash, refunds, expected: r2(sh.openingFloat + cash - refunds) };
  }
  function doShift(ev, user, dev) {
    if (ev.type === 'shift_open') {
      if (db.shifts.find(s => s.clientId === ev.clientId)) return { clientId: ev.clientId, ok: true, duplicate: true };
      const at = validAt(ev.at); if (!at) throw bad422('bad_time', ev.clientId);
      for (const o of db.shifts.filter(s => s.deviceId === dev.id && s.status === 'open')) addAlert('shift_not_closed', 'info', 'shift', o.clientId, { cashier: o.cashier.name, openedAt: o.openedAt });
      db.shifts.push({ id: S.uid(5), clientId: ev.clientId, deviceId: dev.id, series: dev.series, cashier: { id: user.id, name: user.name }, openedAt: at, openingFloat: num(ev.openingFloat), status: 'open', closedAt: null, countedCash: null, expected: null, difference: null, totals: null });
      return { clientId: ev.clientId, ok: true };
    }
    const sh = db.shifts.find(s => s.clientId === ev.shiftClientId); if (!sh) throw bad422('shift_not_found', ev.clientId);
    if (sh.status === 'closed') return { clientId: ev.clientId, ok: true, duplicate: sh.closeClientId === ev.clientId };
    const at = validAt(ev.at); if (!at) throw bad422('bad_time', ev.clientId);
    const tot = shiftTotals(sh);
    Object.assign(sh, { status: 'closed', closeClientId: ev.clientId, closedAt: at, countedCash: num(ev.countedCash), expected: tot.expected, totals: tot });
    sh.difference = r2(sh.countedCash - sh.expected);
    if (Math.abs(sh.difference) > 0.009) addAlert('cash_difference', 'warn', 'shift', sh.clientId, { cashier: sh.cashier.name, expected: sh.expected, counted: sh.countedCash, difference: sh.difference });
    S.audit(user, 'shift.close', 'shift', sh.id, { difference: sh.difference, total: tot.total }, '');
    return { clientId: ev.clientId, ok: true, shift: { expected: sh.expected, counted: sh.countedCash, difference: sh.difference, totals: tot } };
  }

  route('POST', '/api/pos/sync', { auth: 'admin' }, ({ user, body }) => {
    need(user, 'pos.sell');
    const dev = deviceOf(body.deviceId); dev.lastSync = S.now();
    const evs = Array.isArray(body.events) ? body.events.slice(0, 100) : [];
    const results = [];
    for (const ev of evs) {
      if (!ev || typeof ev.clientId !== 'string' || ev.clientId.length < 8 || ev.clientId.length > 64) throw bad('bad_event');
      if (ev.type === 'sale') results.push(doSale(ev, user, dev));
      else if (ev.type === 'return') results.push(doReturn(ev, user, dev));
      else if (ev.type === 'shift_open' || ev.type === 'shift_close') results.push(doShift(ev, user, dev));
      else throw bad('bad_event');
    }
    return { results, wipe: dev.wipe, serverTime: S.now() };
  });

  /* ============ SALES / SHIFTS / REPORTS ============ */
  route('GET', '/api/admin/sales', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'sales.read');
    const q = (query.q || '').toLowerCase().trim(); const day = /^\d{4}-\d{2}-\d{2}$/.test(query.date || '') ? query.date : '';
    let l = db.sales; if (day) l = l.filter(s => dayKey(s.at) === day); if (query.flagged === '1') l = l.filter(s => s.flags.length);
    if (q) l = l.filter(s => s.billNo.toLowerCase().includes(q) || (s.beneficiaryId || '').toLowerCase().includes(q));
    return { items: [...l].reverse().slice(0, 200).map(s => ({ billNo: s.billNo, at: s.at, total: s.total, discount: s.discount, customerType: s.customerType, beneficiaryId: s.beneficiaryId, cashier: s.cashier.name, flags: s.flags, lines: s.lines.length, method: s.payment.method })), total: l.length };
  });
  route('GET', '/api/admin/sales/:billNo', { auth: 'admin' }, ({ user, params }) => {
    need(user, 'sales.read');
    const s = db.sales.find(x => x.billNo === params.billNo); if (!s) throw new HttpError(404, 'not_found');
    return { sale: s, returns: db.returns.filter(r => r.billNo === s.billNo), settings: posSettings() };
  });
  route('GET', '/api/admin/shifts', { auth: 'admin' }, ({ user }) => {
    need(user, 'shifts.read');
    return { items: [...db.shifts].reverse().slice(0, 100).map(s => ({ ...s, live: s.status === 'open' ? shiftTotals(s) : null })) };
  });
  route('GET', '/api/admin/reports/daily', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'reports.read');
    const today = dayKey(S.now()); const day = /^\d{4}-\d{2}-\d{2}$/.test(query.date || '') ? query.date : today;
    const sales = db.sales.filter(s => dayKey(s.at) === day), rets = db.returns.filter(r => dayKey(r.at) === day);
    const sum = (a, f) => r2(a.reduce((x, y) => x + f(y), 0));
    const byType = {}, byMethod = {}, top = {};
    for (const s of sales) {
      (byType[s.customerType] = byType[s.customerType] || { n: 0, total: 0 }).n++; byType[s.customerType].total = r2(byType[s.customerType].total + s.total);
      (byMethod[s.payment.method] = byMethod[s.payment.method] || { n: 0, total: 0 }).n++; byMethod[s.payment.method].total = r2(byMethod[s.payment.method].total + s.total);
      for (const l of s.lines) { const t = top[l.itemId] = top[l.itemId] || { itemId: l.itemId, nameEn: l.nameEn, nameUr: l.nameUr, qty: 0, amount: 0 }; t.qty = r3(t.qty + l.qty); t.amount = r2(t.amount + l.qty * l.unitPrice); }
    }
    const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const low = db.items.filter(i => i.active && (i.qty <= 0 || (i.minStock > 0 && i.qty <= i.minStock))).map(i => ({ id: i.id, nameEn: i.nameEn, nameUr: i.nameUr, qty: i.qty, minStock: i.minStock, unit: i.unit }));
    const expiring = db.batches.filter(b => b.remaining > 0 && b.expiry && b.expiry <= in30).map(b => { const i = db.items.find(x => x.id === b.itemId); return { nameEn: i.nameEn, nameUr: i.nameUr, remaining: b.remaining, expiry: b.expiry, expired: b.expiry < today }; });
    const month = monthKey(S.now()); const monthSales = db.sales.filter(s => monthKey(s.at) === month);
    // advisory patterns — for a person to look at, never an automatic action
    const per = {}; for (const s of sales.filter(x => x.cardNo)) { const p = per[s.cardNo] = per[s.cardNo] || { n: 0, devices: new Set() }; p.n++; p.devices.add(s.deviceId); }
    const cap = num(settings().monthlyCapAmount); const usage = monthUsage(month); const notes = [];
    for (const [no, p] of Object.entries(per)) { if (p.n >= 3) notes.push({ card: no, kind: 'many_visits', n: p.n }); if (p.devices.size >= 2) notes.push({ card: no, kind: 'many_devices', n: p.devices.size }); }
    if (cap > 0) for (const [no, u] of usage) if (u.spend >= cap * 0.9) notes.push({ card: no, kind: 'near_cap', spend: r2(u.spend), cap });
    return { day, today, sales: { n: sales.length, total: sum(sales, s => s.total), list: sum(sales, s => s.subtotal), discount: sum(sales, s => s.discount) }, returns: { n: rets.length, refund: sum(rets, r => r.refund) },
      byType, byMethod, top: Object.values(top).sort((a, b) => b.amount - a.amount).slice(0, 8), low, expiring, negative: db.items.filter(i => i.qty < 0).length,
      month: { key: month, sales: monthSales.length, total: sum(monthSales, s => s.total), discount: sum(monthSales, s => s.discount) },
      openAlerts: db.alerts.filter(a => a.status === 'open').length, openShifts: db.shifts.filter(s => s.status === 'open').length, notes: { advisoryOnly: true, items: notes } };
  });

  return { issueCard, publicCard, stockIn, consume, addAlert, memberPrice };
};

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
