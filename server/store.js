'use strict';
/**
 * Phase 1 persistence: a single JSON document with atomic writes.
 * This keeps the project runnable with zero installs. The relational design
 * that replaces it in production is in db/schema.sql (PostgreSQL); every
 * collection here maps 1:1 to a table there.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const DEFAULT_SETTINGS = {
  org: { nameEn: 'Peer Bakhsh Welfare', nameUr: 'پیر بخش ویلفیئر' },
  helpline: { phone: '', whatsapp: '', email: '', hoursEn: '', hoursUr: '' },
  store: { addressEn: '', addressUr: '', hoursEn: '', hoursUr: '', lat: null, lng: null, discountPercent: 50, monthlyCapAmount: 0, receiptFooterEn: '', receiptFooterUr: '' },
  counters: { families: 0, waterLiters: 0, sanitationDrives: 0, wellsServed: 0 },
  donation: { instructionsEn: '', instructionsUr: '' },
  accounts: { lockedUntil: '', purchaseApprovalAbove: 0, allowRestrictedForPurchases: false,
    funds: [
      { key: 'zakat', nameEn: 'Zakat', nameUr: 'زکوٰۃ', restricted: true }, { key: 'fitrana', nameEn: 'Fitrana', nameUr: 'فطرانہ', restricted: true },
      { key: 'sadaqah', nameEn: 'Sadaqah', nameUr: 'صدقہ', restricted: false }, { key: 'general', nameEn: 'General', nameUr: 'عمومی', restricted: false },
      { key: 'project', nameEn: 'Projects (RO / wells / sanitation)', nameUr: 'منصوبے (آر او / کنویں / صفائی)', restricted: false }] },
  rules: { incomeCeilingPerCapita: 10000, twoPersonApproval: false, requireVerificationBeforeApproval: true, renewalMonths: 12, ticketSlaHours: 48 },
};

let db = null;
let saveTimer = null;

function fresh() {
  return {
    v: 1,
    counters: { app: 0, ben: 0, ticket: 0, card: 0, item: 0, supplier: 0, po: 0, grn: 0, bill: 0, ledger: 0, faq: 0 },
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    users: [], sessions: [], otps: {}, throttles: {},
    applications: [], docs: [], outbox: [], tickets: [], volunteers: [], audit: [],
    // Phase 2
    cards: [], items: [], batches: [], movements: [], sales: [], returns: [], shifts: [], devices: [], alerts: [],
    // Phase 3
    suppliers: [], purchaseOrders: [], grns: [], supplierBills: [], ledger: [], faq: [],
  };
}

function load() {
  if (fs.existsSync(DB_FILE)) {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    // forward-fill any new settings keys
    for (const k of Object.keys(DEFAULT_SETTINGS)) db.settings[k] = Object.assign({}, DEFAULT_SETTINGS[k], db.settings[k] || {});
    const f = fresh();
    for (const k of Object.keys(f)) if (db[k] === undefined) db[k] = f[k];
    db.counters = Object.assign({}, f.counters, db.counters);
  } else {
    db = fresh();
  }
  return db;
}

function flush() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 80);
}
function saveNow() { clearTimeout(saveTimer); flush(); }

const uid = (n = 9) => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();

/* ---------- tamper-evident audit log (hash chain) ---------- */
function canonical(o) { return JSON.stringify(o, Object.keys(o).sort()); }
function audit(actor, action, entity, entityId, meta = {}, ip = '') {
  const prev = db.audit.length ? db.audit[db.audit.length - 1].hash : 'GENESIS';
  const entry = {
    seq: db.audit.length + 1, at: now(),
    actor: actor ? { id: actor.id, name: actor.name, role: actor.role } : { id: null, name: 'public', role: 'public' },
    action, entity, entityId, meta, ip, prev,
  };
  entry.hash = sha(prev + canonical({ seq: entry.seq, at: entry.at, actor: entry.actor.id, action, entity, entityId, meta: JSON.stringify(meta), ip }));
  db.audit.push(entry);
  save();
  return entry;
}
function verifyAudit() {
  let prev = 'GENESIS';
  for (const e of db.audit) {
    const h = sha(prev + canonical({ seq: e.seq, at: e.at, actor: e.actor.id, action: e.action, entity: e.entity, entityId: e.entityId, meta: JSON.stringify(e.meta), ip: e.ip }));
    if (e.prev !== prev || e.hash !== h) return { ok: false, brokenAt: e.seq, total: db.audit.length };
    prev = e.hash;
  }
  return { ok: true, total: db.audit.length };
}

/* ---------- passwords ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, s, h] = stored.split('$');
  const test = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64);
  return crypto.timingSafeEqual(test, Buffer.from(h, 'hex'));
}

function nextRef(kind) {
  const n = ++db.counters[kind];
  return n;
}

module.exports = {
  get db() { return db; }, load, save, saveNow, uid, sha, now, audit, verifyAudit,
  hashPassword, checkPassword, nextRef, DATA_DIR, UPLOAD_DIR, DEFAULT_SETTINGS,
};
