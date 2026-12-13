'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const S = require('./store');
const installPos = require('./pos');
const installAccounts = require('./accounts');
const installHelpline = require('./helpline');
const V = require('./validate');
const { screen } = require('./screening');
const { notifier, otp } = require('./services');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');
S.load();
const db = S.db;

class HttpError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
const bad = (code, extra) => new HttpError(400, code, extra);

let posMod = null, accMod = null, helpMod = null;
/* ---------------- RBAC ---------------- */
const ROLES = ['super_admin', 'approver', 'verifier', 'cashier', 'store_manager', 'accountant', 'helpline', 'technical'];
const PERMS = {
  super_admin: ['*'],
  approver: ['app.read', 'app.decide', 'app.assign', 'people.read', 'audit.read', 'tickets.read', 'outbox.read', 'pii',
    'cards.read', 'cards.manage', 'cards.handover', 'sales.read', 'alerts.manage', 'reports.read', 'shifts.read',
    'purch.read', 'purch.approve', 'acct.read', 'acct.approve', 'faq.manage'],
  verifier: ['app.read.assigned', 'app.call', 'app.visit', 'pii'],
  helpline: ['app.read.limited', 'app.create', 'tickets.read', 'tickets.write', 'outbox.read', 'faq.manage'],
  cashier: ['pos.sell'],
  store_manager: ['pos.sell', 'items.read', 'items.manage', 'stock.manage', 'cards.read', 'cards.handover', 'sales.read', 'shifts.read', 'alerts.manage', 'devices.manage', 'reports.read', 'purch.read', 'purch.manage'],
  accountant: ['items.read', 'sales.read', 'shifts.read', 'reports.read', 'purch.read', 'acct.read', 'acct.write'],
  technical: ['devices.manage'],
};
const can = (user, p) => user && (PERMS[user.role].includes('*') || PERMS[user.role].includes(p));
const need = (user, p) => { if (!can(user, p)) throw new HttpError(403, 'forbidden'); };

/* ---------------- helpers ---------------- */
const TOKEN_TTL = { admin: 8 * 3600e3, applicant: 24 * 3600e3 };
function newSession(kind, data) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({ id: S.sha(token), kind, ...data, createdAt: S.now(), expires: Date.now() + TOKEN_TTL[kind] });
  S.save();
  return token;
}
function getSession(req, kind) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  const id = S.sha(token);
  const s = db.sessions.find(x => x.id === id && x.kind === kind && x.expires > Date.now() && !x.revoked);
  return s || null;
}
const pubUser = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, mobile: u.mobile, active: u.active });
/* Behind nginx (TRUST_PROXY=1) the real client address comes from X-Real-IP, which nginx sets itself.
   It is only trusted when the connection really comes from this machine, so it cannot be forged from outside. */
const ip = req => {
  const ra = req.socket.remoteAddress || '';
  if (process.env.TRUST_PROXY === '1' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ra)) { const x = String(req.headers['x-real-ip'] || '').trim(); if (/^[0-9a-fA-F:.]{3,45}$/.test(x)) return x; }
  return ra;
};
const ageDays = iso => Math.floor((Date.now() - new Date(iso)) / 864e5);
const publicStatus = a => a.status === 'pending_second_approval' ? 'under_review' : a.status;

const STATUS_MSG = {
  received: { ur: 'آپ کی درخواست موصول ہو گئی ہے۔', en: 'Your application has been received.' },
  under_review: { ur: 'آپ کی درخواست زیرِ جائزہ ہے۔ ہماری ٹیم رابطہ کر سکتی ہے۔', en: 'Your application is under review. Our team may contact you.' },
  info_required: { ur: 'ہمیں کچھ مزید معلومات درکار ہیں۔', en: 'We need a little more information from you.' },
  scheduled: { ur: 'آپ کی تصدیق کے لیے کال/وزٹ طے کی گئی ہے۔', en: 'A verification call or visit has been scheduled.' },
  approved: { ur: 'آپ کی درخواست منظور ہو گئی ہے۔ اپنا ڈیجیٹل کارڈ لینے کے لیے اسٹور تشریف لائیں۔', en: 'Your application is approved. Please visit the store to receive your digital card.' },
  rejected: { ur: 'ہم اس وقت آپ کی درخواست منظور نہیں کر سکے۔ آپ اپیل کر سکتے ہیں۔', en: 'We could not approve your application at this time. You may appeal.' },
};
const REJECT_CATEGORIES = {
  incomplete_docs: { ur: 'دستاویزات نامکمل رہیں', en: 'documents were incomplete' },
  above_criteria: { ur: 'موجودہ معیار پر پورا نہ اترنا', en: 'current eligibility criteria were not met' },
  not_verified: { ur: 'تصدیق مکمل نہ ہو سکی', en: 'verification could not be completed' },
  duplicate: { ur: 'ڈپلیکیٹ درخواست', en: 'duplicate application' },
  other: { ur: 'دیگر وجہ', en: 'other reason' },
};

function timeline(app, type, by, text) {
  app.timeline.push({ at: S.now(), type, by: by ? { id: by.id, name: by.name } : null, text });
  app.updatedAt = S.now();
}
const summary = (a, maskPii, users) => ({
  ref: a.ref, name: a.applicant.fullName, mobile: a.applicant.mobile,
  cnic: maskPii ? V.maskCnic(a.applicant.cnic) : V.fmtCnic(a.applicant.cnic),
  area: a.address.area, status: a.status, priority: a.screening.priority, score: a.screening.score,
  flags: a.screening.flags.filter(f => f.severity !== 'info').length,
  createdAt: a.createdAt, ageDays: ageDays(a.createdAt), channel: a.channel,
  assignee: a.assigneeId ? (users.find(u => u.id === a.assigneeId) || {}).name || null : null,
  assigneeId: a.assigneeId || null, beneficiaryId: a.beneficiaryId || null,
});

/* ---------------- application creation ---------------- */
function leastLoadedVerifier() {
  const vs = db.users.filter(u => u.role === 'verifier' && u.active);
  if (!vs.length) return null;
  const open = u => db.applications.filter(a => a.assigneeId === u.id && !['approved', 'rejected'].includes(a.status)).length;
  return vs.sort((x, y) => open(x) - open(y))[0];
}

function createApplication(body, { channel, actor, mobile }) {
  const { err, value } = V.validateApplication(body, { mobileOverride: mobile });
  if (Object.keys(err).length) throw bad('validation', { fields: err });
  if (mobile && value.applicant.mobile !== mobile) throw bad('validation', { fields: { 'applicant.mobile': 'mismatch' } });

  const active = db.applications.find(a => a.applicant.cnic === value.applicant.cnic && a.status !== 'rejected');
  if (active) {
    const mine = active.applicant.mobile === value.applicant.mobile;
    throw new HttpError(409, 'duplicate_cnic', mine ? { ref: active.ref, status: publicStatus(active) } : {});
  }

  const docs = [];
  for (const d of value.docs) {
    const p = V.parseDataUrl(d.dataUrl);
    if (!p) throw bad('bad_document', { type: d.type });
    const id = S.uid(8);
    fs.writeFileSync(path.join(S.UPLOAD_DIR, id), p.buf);
    const meta = { id, type: d.type, mime: p.mime, size: p.buf.length, uploadedAt: S.now(), verified: false };
    db.docs.push(meta); docs.push(meta);
  }
  const n = S.nextRef('app');
  const app = {
    id: S.uid(8), ref: 'PB-A-' + String(n).padStart(6, '0'),
    createdAt: S.now(), updatedAt: S.now(), channel, createdBy: actor ? actor.id : null,
    status: 'received', applicant: value.applicant, address: value.address, family: value.family,
    economy: value.economy, needs: value.needs, references: value.references, docs,
    consent: { accepted: true, at: S.now(), takenByStaff: channel === 'staff' ? actor.id : null },
    reapplication: db.applications.some(a => a.applicant.cnic === value.applicant.cnic),
    timeline: [], calls: [], visits: [], decisions: [], schedule: [], infoRequest: null,
    assigneeId: null, pendingApproval: null, beneficiaryId: null, nextReviewAt: null,
  };
  timeline(app, 'received', actor, channel === 'staff' ? 'Application entered by staff on behalf of the applicant.' : 'Application submitted online.');
  app.screening = screen(app, db.applications, db.settings.rules);
  app.status = 'under_review';
  timeline(app, 'screened', null, `Automatic screening ran (${app.screening.version}). Score ${app.screening.score}/100 · priority ${app.screening.priority} · advisory only.`);
  const v = leastLoadedVerifier();
  if (v) { app.assigneeId = v.id; timeline(app, 'assigned', null, `Auto-assigned to verifier ${v.name}.`); }
  db.applications.push(app);
  notifier.queue({ to: app.applicant.mobile, channel: 'sms', template: 'received', ref: app.ref,
    ur: `آپ کی درخواست موصول ہو گئی۔ حوالہ نمبر: ${app.ref}۔ پیر بخش ویلفیئر`, en: `Your application was received. Reference: ${app.ref}. Peer Bakhsh Welfare` });
  S.audit(actor, 'application.create', 'application', app.ref, { channel, score: app.screening.score, flags: app.screening.flags.length }, '');
  return app;
}

/* ---------------- decision engine (human only) ---------------- */
function finalizeApproval(app, user, reason) {
  app.beneficiaryId = 'PB-' + String(S.nextRef('ben')).padStart(5, '0');
  app.status = 'approved';
  const d = new Date(); d.setMonth(d.getMonth() + (db.settings.rules.renewalMonths || 12));
  app.nextReviewAt = d.toISOString();
  app.pendingApproval = null;
  timeline(app, 'approved', user, `Approved. Beneficiary ID ${app.beneficiaryId}. ${reason || ''}`);
  posMod.issueCard(app, user);
  notifier.queue({ to: app.applicant.mobile, channel: 'sms', template: 'approved', ref: app.ref, ...STATUS_MSG.approved });
}

function decide(app, user, b) {
  need(user, 'app.decide');
  const action = b.action, reason = V.str(b.reason, 600);
  if (['approved', 'rejected'].includes(app.status) && action !== 'reopen') throw new HttpError(409, 'already_final');
  const log = extra => app.decisions.push({ id: S.uid(5), at: S.now(), by: { id: user.id, name: user.name, role: user.role }, action, reason, ...extra });

  if (action === 'approve') {
    const rules = db.settings.rules;
    const verified = app.calls.some(c => c.outcome === 'verified') || app.visits.some(v => v.recommendation === 'verified');
    let override = false;
    if (rules.requireVerificationBeforeApproval && !verified) {
      if (V.str(b.override, 400).length < 10) throw new HttpError(409, 'verification_required');
      override = true;
    }
    if (rules.twoPersonApproval) {
      if (!app.pendingApproval) {
        app.pendingApproval = { by: user.id, name: user.name, at: S.now(), reason, override };
        app.status = 'pending_second_approval';
        log({ stage: 'first', override });
        timeline(app, 'first_approval', user, `First approval by ${user.name}. Awaiting a second, different approver.`);
        S.audit(user, 'application.approve.first', 'application', app.ref, { override }, '');
        return;
      }
      if (app.pendingApproval.by === user.id) throw new HttpError(409, 'same_approver');
      log({ stage: 'second', override });
      finalizeApproval(app, user, `Second approval by ${user.name}.`);
    } else {
      log({ stage: 'single', override });
      finalizeApproval(app, user, reason);
    }
    if (override) timeline(app, 'override', user, `Verification requirement overridden: ${V.str(b.override, 400)}`);
    S.audit(user, 'application.approve', 'application', app.ref, { override, beneficiaryId: app.beneficiaryId }, '');
  } else if (action === 'reject') {
    const cat = REJECT_CATEGORIES[b.category] ? b.category : null;
    if (!cat || reason.length < 10) throw bad('reason_required');
    app.status = 'rejected'; app.pendingApproval = null;
    log({ category: cat });
    timeline(app, 'rejected', user, `Rejected (${cat}). ${reason}`);
    const c = REJECT_CATEGORIES[cat];
    notifier.queue({ to: app.applicant.mobile, channel: 'sms', template: 'rejected', ref: app.ref,
      ur: `آپ کی درخواست ${app.ref} اس وقت منظور نہیں ہو سکی (${c.ur})۔ آپ ہیلپ لائن پر اپیل کر سکتے ہیں۔`,
      en: `Your application ${app.ref} could not be approved at this time (${c.en}). You may appeal via the helpline.` });
    S.audit(user, 'application.reject', 'application', app.ref, { category: cat }, '');
  } else if (action === 'info') {
    if (reason.length < 5) throw bad('reason_required');
    app.status = 'info_required'; app.pendingApproval = null;
    app.infoRequest = { message: reason, at: S.now(), by: user.name, responded: false };
    log({});
    timeline(app, 'info_requested', user, `More information requested: ${reason}`);
    notifier.queue({ to: app.applicant.mobile, channel: 'sms', template: 'info', ref: app.ref,
      ur: `آپ کی درخواست ${app.ref} پر مزید معلومات درکار ہیں۔ براہِ کرم ویب سائٹ پر اسٹیٹس دیکھیں۔`, en: `More information is needed for ${app.ref}. Please check your status on the website.` });
    S.audit(user, 'application.request_info', 'application', app.ref, {}, '');
  } else if (action === 'reopen') {
    if (user.role !== 'super_admin' || reason.length < 10) throw new HttpError(403, 'forbidden');
    app.status = 'under_review'; app.beneficiaryId = app.status === 'approved' ? app.beneficiaryId : app.beneficiaryId;
    log({});
    timeline(app, 'reopened', user, `Reopened: ${reason}`);
    S.audit(user, 'application.reopen', 'application', app.ref, {}, '');
  } else throw bad('bad_action');
}

/* ---------------- routes ---------------- */
const routes = [];
const route = (method, pattern, opts, fn) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, opts, fn });
};
const getApp = ref => { const a = db.applications.find(x => x.ref === ref); if (!a) throw new HttpError(404, 'not_found'); return a; };

const publicSettings = () => {
  const s = db.settings;
  const approved = db.applications.filter(a => a.status === 'approved').length;
  return {
    org: s.org, helpline: s.helpline, store: s.store, donation: s.donation,
    counters: { ...s.counters, families: s.counters.families + approved },
    otpMode: otp.mode,
  };
};

route('GET', '/api/health', {}, () => ({ ok: true }));
route('GET', '/api/public/config', {}, () => publicSettings());

/* applicant OTP */
route('POST', '/api/otp/request', {}, ({ body }) => {
  const m = V.normMobile(body.mobile);
  if (!m) throw bad('mobile');
  const r = otp.issue('m:' + m, 'applicant');
  if (r.error) throw new HttpError(429, r.error);
  return { ok: true, mode: otp.mode, devCode: r.devCode };
});
route('POST', '/api/otp/verify', {}, ({ body }) => {
  const m = V.normMobile(body.mobile);
  if (!m || !otp.check('m:' + m, body.code)) throw new HttpError(401, 'bad_code');
  return { token: newSession('applicant', { mobile: m }), mobile: m };
});

/* applicant: submit + status */
route('POST', '/api/applications', { auth: 'applicant' }, ({ body, session }) => {
  const app = createApplication(body, { channel: 'online', actor: null, mobile: session.mobile });
  return { ref: app.ref, status: publicStatus(app) };
});
route('GET', '/api/applications/mine', { auth: 'applicant' }, ({ session }) => {
  return {
    mobile: session.mobile,
    applications: db.applications.filter(a => a.applicant.mobile === session.mobile).map(a => ({
      ref: a.ref, name: a.applicant.fullName, submittedAt: a.createdAt, updatedAt: a.updatedAt,
      status: publicStatus(a), message: STATUS_MSG[publicStatus(a)],
      infoRequest: a.status === 'info_required' && a.infoRequest ? { message: a.infoRequest.message, at: a.infoRequest.at } : null,
      beneficiaryId: a.status === 'approved' ? a.beneficiaryId : null,
      card: posMod.publicCard(a),
      steps: ['received', 'under_review', 'scheduled', 'approved'],
    })),
  };
});
route('POST', '/api/applications/:ref/info', { auth: 'applicant' }, ({ params, body, session }) => {
  const a = getApp(params.ref);
  if (a.applicant.mobile !== session.mobile) throw new HttpError(404, 'not_found');
  if (a.status !== 'info_required') throw new HttpError(409, 'not_requested');
  const note = V.str(body.note, 800);
  if (note.length < 3 && !(body.docs || []).length) throw bad('required');
  for (const d of (body.docs || []).slice(0, 4)) {
    if (!V.DOC_TYPES.includes(d.type)) continue;
    const p = V.parseDataUrl(d.dataUrl); if (!p) throw bad('bad_document');
    const id = S.uid(8); fs.writeFileSync(path.join(S.UPLOAD_DIR, id), p.buf);
    const meta = { id, type: d.type, mime: p.mime, size: p.buf.length, uploadedAt: S.now(), verified: false };
    db.docs.push(meta); a.docs.push(meta);
  }
  a.infoRequest.responded = true; a.infoRequest.response = note; a.infoRequest.respondedAt = S.now();
  a.status = 'under_review';
  timeline(a, 'info_received', null, `Applicant responded: ${note}`);
  S.audit(null, 'application.info_response', 'application', a.ref, {}, '');
  return { ok: true };
});

/* public forms */
route('POST', '/api/contact', {}, ({ body }) => {
  const t = { id: S.uid(5), no: 'T-' + String(S.nextRef('ticket')).padStart(5, '0'), at: S.now(),
    type: ['request', 'store', 'water', 'complaint', 'inquiry', 'donation'].includes(body.type) ? body.type : 'inquiry',
    name: V.str(body.name, 80), phone: V.normMobile(body.phone) || V.str(body.phone, 20), message: V.str(body.message, 1500),
    status: 'open', priority: body.type === 'water' ? 'high' : 'normal', assignee: null, notes: [] };
  if (t.name.length < 2 || t.message.length < 5) throw bad('validation');
  t.history = [{ at: t.at, by: 'public', action: 'create', text: '' }]; t.publicReplies = []; t.survey = null; t.channel = 'web'; t.hint = helpMod.suggest(t.message, t.type);
  db.tickets.push(t); S.audit(null, 'ticket.create', 'ticket', t.no, { type: t.type }, ''); return { no: t.no };
});
route('POST', '/api/volunteers', {}, ({ body }) => {
  const v = { id: S.uid(5), at: S.now(), name: V.str(body.name, 80), phone: V.normMobile(body.phone), area: V.str(body.area, 80), skills: V.str(body.skills, 300), status: 'new' };
  if (v.name.length < 2 || !v.phone) throw bad('validation');
  db.volunteers.push(v); S.audit(null, 'volunteer.create', 'volunteer', v.id, {}, ''); return { ok: true };
});
route('GET', '/api/public/transparency', {}, () => {
  const apps = db.applications;
  const approved = apps.filter(a => a.status === 'approved').length;
  return {
    families: publicSettings().counters.families, applicationsReceived: apps.length, approved,
    decided: apps.filter(a => ['approved', 'rejected'].includes(a.status)).length,
    avgDaysToDecision: (() => { const d = apps.filter(a => a.decisions.length && ['approved', 'rejected'].includes(a.status)); return d.length ? Math.round(d.reduce((s, a) => s + (new Date(a.updatedAt) - new Date(a.createdAt)) / 864e5, 0) / d.length * 10) / 10 : null; })(),
    counters: publicSettings().counters, generatedAt: S.now(),
  };
});

/* ---------- admin auth ---------- */
route('POST', '/api/admin/login', {}, ({ body }) => {
  const u = db.users.find(x => x.username === V.str(body.username, 40).toLowerCase());
  const key = 'login:' + (u ? u.id : V.str(body.username, 40));
  const th = (db.throttles[key] = (db.throttles[key] || []).filter(t => Date.now() - t < 15 * 60e3));
  if (th.length >= 5) throw new HttpError(429, 'locked');
  if (!u || !u.active || !S.checkPassword(String(body.password || ''), u.pw)) {
    th.push(Date.now()); S.audit(null, 'login.failed', 'user', body.username || '', {}, ''); throw new HttpError(401, 'bad_credentials');
  }
  const r = otp.issue('u:' + u.id, 'admin');
  if (r.error) throw new HttpError(429, r.error);
  if (otp.mode === 'staff') notifier.queue({ to: u.mobile || u.username, channel: 'sms', template: 'admin_2fa', en: 'Staff login code issued (relay to user).', ur: 'اسٹاف لاگ اِن کوڈ' });
  const challenge = S.uid(12);
  db.throttles['ch:' + challenge] = { userId: u.id, exp: Date.now() + 5 * 60e3 };
  return { challenge, devCode: r.devCode, mode: otp.mode };
});
route('POST', '/api/admin/verify2fa', {}, ({ body, req }) => {
  const ch = db.throttles['ch:' + body.challenge];
  if (!ch || ch.exp < Date.now()) throw new HttpError(401, 'expired');
  const u = db.users.find(x => x.id === ch.userId);
  if (!otp.check('u:' + u.id, body.code)) throw new HttpError(401, 'bad_code');
  delete db.throttles['ch:' + body.challenge];
  const token = newSession('admin', { userId: u.id, device: V.str(req.headers['user-agent'], 90), ip: ip(req) });
  S.audit(u, 'login', 'user', u.username, {}, ip(req));
  return { token, user: pubUser(u) };
});
route('POST', '/api/admin/logout', { auth: 'admin' }, ({ session, user }) => { session.revoked = true; S.audit(user, 'logout', 'user', user.username, {}, ''); return { ok: true }; });
route('GET', '/api/admin/me', { auth: 'admin' }, ({ user }) => ({ user: pubUser(user), perms: PERMS[user.role], rules: db.settings.rules }));

/* ---------- admin: dashboard ---------- */
route('GET', '/api/admin/dashboard', { auth: 'admin' }, ({ user }) => {
  const apps = db.applications;
  const by = {};
  for (const s of ['received', 'under_review', 'info_required', 'scheduled', 'pending_second_approval', 'approved', 'rejected']) by[s] = apps.filter(a => a.status === s).length;
  const open = apps.filter(a => !['approved', 'rejected'].includes(a.status));
  const needsDecision = open.filter(a => a.calls.some(c => c.outcome === 'verified') || a.visits.some(v => v.recommendation === 'verified'));
  const days = [...Array(14)].map((_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10); return { d, n: apps.filter(a => a.createdAt.slice(0, 10) === d).length }; });
  const areas = {};
  apps.forEach(a => { areas[a.address.area] = (areas[a.address.area] || 0) + 1; });
  const sla = db.settings.rules.ticketSlaHours;
  return {
    byStatus: by, total: apps.length, open: open.length,
    awaitingDecision: needsDecision.length,
    flagged: open.filter(a => a.screening.flags.some(f => f.severity !== 'info')).length,
    emergency: open.filter(a => a.screening.priority === 'emergency').length,
    mine: db.applications.filter(a => a.assigneeId === user.id && !['approved', 'rejected'].includes(a.status)).length,
    series: days, areas: Object.entries(areas).sort((a, b) => b[1] - a[1]).slice(0, 8),
    tickets: { open: db.tickets.filter(t => !['resolved', 'closed'].includes(t.status)).length, overdue: db.tickets.filter(t => !['resolved', 'closed'].includes(t.status) && Date.now() - new Date(t.at) > (t.priority === 'high' ? sla / 2 : sla) * 36e5).length },
    outboxQueued: db.outbox.filter(m => m.status === 'queued').length,
    volunteers: db.volunteers.length,
  };
});

/* ---------- admin: applications ---------- */
function visibleApps(user) {
  if (can(user, 'app.read')) return db.applications;
  if (can(user, 'app.read.assigned')) return db.applications.filter(a => a.assigneeId === user.id);
  if (can(user, 'app.read.limited')) return db.applications;
  throw new HttpError(403, 'forbidden');
}
route('GET', '/api/admin/applications', { auth: 'admin' }, ({ user, query, req }) => {
  let list = visibleApps(user);
  const limited = !can(user, 'pii');
  const q = (query.q || '').toLowerCase().trim();
  if (query.status) list = list.filter(a => a.status === query.status);
  if (query.priority) list = list.filter(a => a.screening.priority === query.priority);
  if (query.flagged === '1') list = list.filter(a => a.screening.flags.some(f => f.severity !== 'info'));
  if (query.mine === '1') list = list.filter(a => a.assigneeId === user.id);
  if (q) {
    const dq = q.replace(/\D/g, '');
    list = list.filter(a => a.ref.toLowerCase().includes(q) || a.applicant.fullName.toLowerCase().includes(q) ||
      (a.beneficiaryId || '').toLowerCase().includes(q) || (dq.length >= 4 && (a.applicant.cnic.includes(dq) || a.applicant.mobile.includes(dq))));
  }
  const order = { emergency: 0, normal: 1, low: 2 };
  list = [...list].sort((a, b) => (order[a.screening.priority] - order[b.screening.priority]) || (new Date(a.createdAt) - new Date(b.createdAt)));
  S.audit(user, 'application.list', 'application', '*', { q: q ? 'search' : '', status: query.status || '' }, ip(req));
  return { items: list.slice(0, 300).map(a => summary(a, limited, db.users)), total: list.length };
});

route('GET', '/api/admin/applications/:ref', { auth: 'admin' }, ({ user, params, req }) => {
  const a = getApp(params.ref);
  if (!visibleApps(user).includes(a)) throw new HttpError(403, 'forbidden');
  if (!can(user, 'pii')) throw new HttpError(403, 'forbidden');
  S.audit(user, 'application.view', 'application', a.ref, {}, ip(req));
  const { docs, ...rest } = a;
  return { ...rest, applicant: { ...a.applicant, cnicFmt: V.fmtCnic(a.applicant.cnic) }, docs, canDecide: can(user, 'app.decide'),
    canAssign: can(user, 'app.assign'), canCall: can(user, 'app.call') || can(user, 'app.decide') || can(user, '*'), canVisit: can(user, 'app.visit') || can(user, '*'),
    rejectCategories: Object.fromEntries(Object.entries(REJECT_CATEGORIES)), verifiers: can(user, 'app.assign') ? db.users.filter(u => u.role === 'verifier' && u.active).map(pubUser) : [] };
});
route('GET', '/api/admin/doc/:id', { auth: 'admin', raw: true }, ({ user, params, res, req }) => {
  const d = db.docs.find(x => x.id === params.id);
  if (!d || !can(user, 'pii')) throw new HttpError(404, 'not_found');
  const a = db.applications.find(x => x.docs.some(y => y.id === d.id));
  if (a && !visibleApps(user).includes(a)) throw new HttpError(403, 'forbidden');
  S.audit(user, 'document.view', 'document', d.id, { type: d.type, app: a && a.ref }, ip(req));
  res.writeHead(200, { 'Content-Type': d.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(path.join(S.UPLOAD_DIR, d.id)).pipe(res);
});
route('POST', '/api/admin/applications', { auth: 'admin' }, ({ user, body }) => {
  need(user, 'app.create');
  const a = createApplication(body, { channel: 'staff', actor: user });
  return { ref: a.ref };
});
route('POST', '/api/admin/applications/:ref/assign', { auth: 'admin' }, ({ user, params, body }) => {
  need(user, 'app.assign'); const a = getApp(params.ref);
  const v = db.users.find(u => u.id === body.userId && u.role === 'verifier' && u.active);
  if (!v) throw bad('bad_user');
  a.assigneeId = v.id; timeline(a, 'assigned', user, `Assigned to verifier ${v.name}.`);
  S.audit(user, 'application.assign', 'application', a.ref, { to: v.id }, ''); return { ok: true };
});
route('POST', '/api/admin/applications/:ref/schedule', { auth: 'admin' }, ({ user, params, body }) => {
  if (!(can(user, 'app.assign') || can(user, 'app.call'))) throw new HttpError(403, 'forbidden');
  const a = getApp(params.ref);
  if (['approved', 'rejected'].includes(a.status)) throw new HttpError(409, 'already_final');
  const type = body.type === 'visit' ? 'visit' : 'call';
  const at = new Date(body.at); if (isNaN(at)) throw bad('bad_date');
  a.schedule.push({ id: S.uid(4), type, at: at.toISOString(), by: user.name });
  if (['received', 'under_review'].includes(a.status)) a.status = 'scheduled';
  timeline(a, 'scheduled', user, `${type === 'visit' ? 'Field visit' : 'Verification call'} scheduled for ${at.toISOString().slice(0, 16).replace('T', ' ')}.`);
  S.audit(user, 'application.schedule', 'application', a.ref, { type }, ''); return { ok: true };
});
route('POST', '/api/admin/applications/:ref/call', { auth: 'admin' }, ({ user, params, body }) => {
  if (!(can(user, 'app.call') || can(user, '*') || can(user, 'app.decide'))) throw new HttpError(403, 'forbidden');
  const a = getApp(params.ref);
  if (!visibleApps(user).includes(a)) throw new HttpError(403, 'forbidden');
  const withWho = ['applicant', 'reference0', 'reference1'].includes(body.with) ? body.with : 'applicant';
  const outcome = ['verified', 'unreachable', 'inconsistent', 'refused'].includes(body.outcome) ? body.outcome : null;
  if (!outcome) throw bad('outcome');
  const cl = body.checklist || {};
  a.calls.push({ id: S.uid(4), at: S.now(), by: { id: user.id, name: user.name }, with: withWho, outcome, durationSec: V.int(body.durationSec || 0, 0, 7200) || 0, notes: V.str(body.notes, 800),
    checklist: { identity: !!cl.identity, household: !!cl.household, income: !!cl.income, need: !!cl.need } });
  timeline(a, 'call', user, `Call with ${withWho}: ${outcome}. ${V.str(body.notes, 200)}`);
  S.audit(user, 'application.call', 'application', a.ref, { with: withWho, outcome }, ''); return { ok: true };
});
route('POST', '/api/admin/applications/:ref/visit', { auth: 'admin' }, ({ user, params, body }) => {
  if (!(can(user, 'app.visit') || can(user, '*'))) throw new HttpError(403, 'forbidden');
  const a = getApp(params.ref);
  if (!visibleApps(user).includes(a)) throw new HttpError(403, 'forbidden');
  if (body.clientId) { const ex = a.visits.find(v => v.clientId === body.clientId); if (ex) return { ok: true, duplicate: true }; } // idempotent for offline retries
  const rec = ['verified', 'suspicious', 'reject'].includes(body.recommendation) ? body.recommendation : null;
  if (!rec) throw bad('recommendation');
  const photos = [];
  for (const d of (body.photos || []).slice(0, 6)) {
    const p = V.parseDataUrl(d); if (!p) continue;
    const id = S.uid(8); fs.writeFileSync(path.join(S.UPLOAD_DIR, id), p.buf);
    const meta = { id, type: 'visit_photo', mime: p.mime, size: p.buf.length, uploadedAt: S.now(), verified: false }; db.docs.push(meta); photos.push(meta.id); a.docs.push(meta);
  }
  const g = body.gps || {}; const cl = body.checklist || {};
  a.visits.push({ id: S.uid(4), clientId: V.str(body.clientId, 40) || null, at: S.now(), capturedAt: V.str(body.capturedAt, 30) || S.now(), by: { id: user.id, name: user.name },
    gps: Number.isFinite(Number(g.lat)) && g.lat !== '' && g.lat != null ? { lat: Number(g.lat), lng: Number(g.lng), accuracy: Number(g.accuracy) || null } : null,
    checklist: { homeMatches: !!cl.homeMatches, familyMatches: !!cl.familyMatches, incomeMatches: !!cl.incomeMatches, needGenuine: !!cl.needGenuine },
    notes: V.str(body.notes, 1000), recommendation: rec, photos });
  timeline(a, 'visit', user, `Field visit recommendation: ${rec}. ${V.str(body.notes, 200)}`);
  S.audit(user, 'application.visit', 'application', a.ref, { rec, photos: photos.length }, ''); return { ok: true };
});
route('POST', '/api/admin/applications/:ref/decision', { auth: 'admin' }, ({ user, params, body }) => {
  const a = getApp(params.ref); decide(a, user, body); S.save(); return { status: a.status, beneficiaryId: a.beneficiaryId };
});

/* ---------- admin: lists ---------- */
route('GET', '/api/admin/people', { auth: 'admin' }, ({ user, query }) => {
  need(user, 'people.read');
  const q = (query.q || '').toLowerCase();
  const list = db.applications.filter(a => a.status === 'approved' && (!q || a.applicant.fullName.toLowerCase().includes(q) || a.beneficiaryId.toLowerCase().includes(q) || a.applicant.mobile.includes(q)));
  return { items: list.map(a => ({ ...summary(a, false, db.users), cardStatus: a.cardStatus, nextReviewAt: a.nextReviewAt, family: a.family.size })) };
});
route('GET', '/api/admin/audit', { auth: 'admin' }, ({ user, query }) => {
  need(user, 'audit.read');
  const limit = Math.min(500, Number(query.limit) || 100);
  let list = db.audit; if (query.q) list = list.filter(e => JSON.stringify(e).toLowerCase().includes(query.q.toLowerCase()));
  return { items: list.slice(-limit).reverse(), integrity: S.verifyAudit() };
});
route('GET', '/api/admin/outbox', { auth: 'admin' }, ({ user }) => { need(user, 'outbox.read'); return { items: [...db.outbox].reverse().slice(0, 300) }; });
route('POST', '/api/admin/outbox/:id/sent', { auth: 'admin' }, ({ user, params }) => {
  need(user, 'outbox.read'); const m = db.outbox.find(x => x.id === params.id); if (!m) throw new HttpError(404, 'not_found');
  m.status = 'sent'; m.sentBy = user.name; m.sentAt = S.now(); S.audit(user, 'outbox.mark_sent', 'message', m.id, {}, ''); return { ok: true };
});

/* ---------- admin: users / sessions / settings ---------- */
route('GET', '/api/admin/users', { auth: 'admin' }, ({ user }) => { need(user, 'users.manage'); return { items: db.users.map(pubUser), roles: ROLES,
  sessions: db.sessions.filter(s => s.kind === 'admin' && s.expires > Date.now() && !s.revoked).map(s => ({ id: s.id, user: (db.users.find(u => u.id === s.userId) || {}).name, device: s.device, ip: s.ip, createdAt: s.createdAt })) }; });
route('POST', '/api/admin/users', { auth: 'admin' }, ({ user, body }) => {
  need(user, 'users.manage');
  const username = V.str(body.username, 30).toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (username.length < 3 || !ROLES.includes(body.role) || String(body.password || '').length < 10 || V.str(body.name, 60).length < 2) throw bad('validation');
  if (db.users.some(u => u.username === username)) throw new HttpError(409, 'exists');
  const u = { id: S.uid(5), username, name: V.str(body.name, 60), role: body.role, mobile: V.normMobile(body.mobile) || '', active: true, pw: S.hashPassword(body.password), createdAt: S.now() };
  db.users.push(u); S.audit(user, 'user.create', 'user', username, { role: u.role }, ''); return pubUser(u);
});
route('POST', '/api/admin/users/:id', { auth: 'admin' }, ({ user, params, body }) => {
  need(user, 'users.manage');
  const u = db.users.find(x => x.id === params.id); if (!u) throw new HttpError(404, 'not_found');
  if (u.id === user.id && body.active === false) throw bad('self');
  if (typeof body.active === 'boolean') { u.active = body.active; if (!u.active) db.sessions.forEach(s => { if (s.userId === u.id) s.revoked = true; }); }
  if (ROLES.includes(body.role) && u.id !== user.id) u.role = body.role;
  if (body.password) { if (String(body.password).length < 10) throw bad('validation'); u.pw = S.hashPassword(body.password); db.sessions.forEach(s => { if (s.userId === u.id) s.revoked = true; }); }
  S.audit(user, 'user.update', 'user', u.username, { active: u.active, role: u.role }, ''); return pubUser(u);
});
route('POST', '/api/admin/sessions/:id/revoke', { auth: 'admin' }, ({ user, params }) => {
  need(user, 'users.manage'); const s = db.sessions.find(x => x.id === params.id); if (!s) throw new HttpError(404, 'not_found');
  s.revoked = true; S.audit(user, 'session.revoke', 'session', params.id.slice(0, 8), {}, ''); return { ok: true };
});
route('GET', '/api/admin/settings', { auth: 'admin' }, ({ user }) => { need(user, 'settings.manage'); return db.settings; });
route('PUT', '/api/admin/settings', { auth: 'admin' }, ({ user, body }) => {
  need(user, 'settings.manage');
  const s = db.settings, n = x => Math.max(0, Number(x) || 0);
  const t = (o, k, max = 200) => V.str(o && o[k], max);
  s.helpline = { phone: t(body.helpline, 'phone', 30), whatsapp: t(body.helpline, 'whatsapp', 30), email: t(body.helpline, 'email', 80), hoursEn: t(body.helpline, 'hoursEn'), hoursUr: t(body.helpline, 'hoursUr') };
  s.store = { addressEn: t(body.store, 'addressEn', 300), addressUr: t(body.store, 'addressUr', 300), hoursEn: t(body.store, 'hoursEn'), hoursUr: t(body.store, 'hoursUr'),
    lat: body.store && body.store.lat !== '' && body.store.lat != null ? Number(body.store.lat) : null, lng: body.store && body.store.lng !== '' && body.store.lng != null ? Number(body.store.lng) : null,
    discountPercent: Math.min(100, n(body.store && body.store.discountPercent)), monthlyCapAmount: n(body.store && body.store.monthlyCapAmount),
    receiptFooterEn: t(body.store, 'receiptFooterEn', 160), receiptFooterUr: t(body.store, 'receiptFooterUr', 160) };
  s.counters = { families: n(body.counters && body.counters.families), waterLiters: n(body.counters && body.counters.waterLiters), sanitationDrives: n(body.counters && body.counters.sanitationDrives), wellsServed: n(body.counters && body.counters.wellsServed) };
  s.donation = { instructionsEn: t(body.donation, 'instructionsEn', 800), instructionsUr: t(body.donation, 'instructionsUr', 800) };
  const r = body.rules || {};
  s.rules = { incomeCeilingPerCapita: Math.max(1, n(r.incomeCeilingPerCapita) || 10000), twoPersonApproval: !!r.twoPersonApproval, requireVerificationBeforeApproval: r.requireVerificationBeforeApproval !== false,
    renewalMonths: Math.max(1, n(r.renewalMonths) || 12), ticketSlaHours: Math.max(1, n(r.ticketSlaHours) || 48) };
  S.audit(user, 'settings.update', 'settings', '*', { rules: s.rules }, ''); return s;
});
PERMS.super_admin = ['*'];
posMod = installPos({ route, need, can, bad, HttpError, db, getApp, timeline, ip });
accMod = installAccounts({ route, need, can, bad, HttpError, db, ip, pos: posMod });
helpMod = installHelpline({ route, need, can, bad, HttpError, db, ip });

/* ---------------- http plumbing ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://*.tile.openstreetmap.org; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://www.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'self'" };

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 24 * 1024 * 1024) { reject(new HttpError(413, 'too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(bad('bad_json')); } });
    req.on('error', reject);
  });
}
const sendJson = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC }); res.end(JSON.stringify(obj)); };

async function handleApi(req, res, url) {
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(url.pathname); if (!m) continue;
    const params = {}; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const ctx = { req, res, params, query: Object.fromEntries(url.searchParams), body: {}, session: null, user: null };
    if (r.opts.auth) {
      ctx.session = getSession(req, r.opts.auth);
      if (!ctx.session) throw new HttpError(401, 'unauthorized');
      if (r.opts.auth === 'admin') { ctx.user = db.users.find(u => u.id === ctx.session.userId && u.active); if (!ctx.user) throw new HttpError(401, 'unauthorized'); }
    }
    if (req.method !== 'GET') ctx.body = await readBody(req);
    const out = await r.fn(ctx);
    if (r.opts.raw) return;
    S.save(); return sendJson(res, 200, out);
  }
  throw new HttpError(404, 'not_found');
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  let file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html'); // SPA fallback
  const ext = path.extname(file);
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', ...SEC };
  headers['Cache-Control'] = ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300';
  res.writeHead(200, headers); fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    if (e instanceof HttpError) { if (!res.headersSent) sendJson(res, e.status, { error: e.code, ...(e.extra || {}) }); }
    else { console.error(e); if (!res.headersSent) sendJson(res, 500, { error: 'server_error' }); }
  }
});

/* ---------------- first-run seed ---------------- */
function seedUsers() {
  if (db.users.length) return;
  const mk = (username, name, role, mobile) => {
    const pw = crypto.randomBytes(9).toString('base64url');
    db.users.push({ id: S.uid(5), username, name, role, mobile, active: true, pw: S.hashPassword(pw), createdAt: S.now() });
    return `${username.padEnd(12)} ${role.padEnd(14)} ${pw}`;
  };
  const lines = [mk('admin', 'Super Admin', 'super_admin', ''), mk('committee1', 'Committee Member 1', 'approver', ''), mk('committee2', 'Committee Member 2', 'approver', ''),
    mk('verifier1', 'Verifier 1', 'verifier', ''), mk('helpline1', 'Helpline Agent 1', 'helpline', '')];
  const txt = 'FIRST-RUN STAFF CREDENTIALS (change/replace these, then delete this file)\n' + lines.join('\n') + '\n';
  fs.writeFileSync(path.join(S.DATA_DIR, 'FIRST_RUN_CREDENTIALS.txt'), txt, { mode: 0o600 });
  S.saveNow();
  console.log('\n' + txt);
}
seedUsers();
process.on('SIGINT', () => { S.saveNow(); process.exit(0); });
process.on('SIGTERM', () => { S.saveNow(); process.exit(0); });
server.listen(PORT, process.env.HOST || undefined, () => console.log(`Peer Bakhsh Welfare · Phase 3 → http://${process.env.HOST || 'localhost'}:${PORT}  (OTP mode: ${otp.mode})`));
