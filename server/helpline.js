'use strict';
/**
 * Phase 3 (helpline side): ticket workflow with SLA, assignment, internal notes, public replies, resolve → feedback survey,
 * FAQ (bilingual, editable by staff) and a rule-based "smart helper" that SUGGESTS a category, priority and FAQ answers.
 * The suggestion is advice for the agent; nothing is routed, answered or closed automatically. No external AI/SMS API:
 * replies are queued in the outbox and sent by a person (WhatsApp / SMS link).
 */
const crypto = require('crypto');
const S = require('./store');
const V = require('./validate');
const { notifier } = require('./services');

const TYPES = ['request', 'store', 'water', 'complaint', 'inquiry', 'donation'];
const STATUSES = ['open', 'in_progress', 'waiting', 'resolved', 'closed'];
const RULES = [
  { type: 'water', words: ['water', 'paani', 'pani', 'پانی', 'tanki', 'tanker', 'tds', 'ro plant', 'plant', 'پلانٹ'] },
  { type: 'store', words: ['store', 'shop', 'card', 'kard', 'کارڈ', 'ration', 'راشن', 'discount', 'dukaan', 'دکان', 'price', 'qeemat', 'قیمت'] },
  { type: 'request', words: ['apply', 'application', 'darkhast', 'درخواست', 'status', 'madad', 'مدد', 'cnic', 'document', 'form'] },
  { type: 'complaint', words: ['complain', 'complaint', 'shikayat', 'شکایت', 'rude', 'bribe', 'fraud', 'cheat', 'dhoka', 'دھوکہ', 'rishwat', 'رشوت', 'badtameezi', 'بدتمیزی'] },
  { type: 'donation', words: ['donate', 'donation', 'zakat', 'زکوٰۃ', 'زکات', 'sadaqah', 'صدقہ', 'fitrana', 'فطرانہ', 'chanda', 'چندہ'] },
];
const URGENT = ['urgent', 'emergency', 'immediately', 'jaldi', 'فوری', 'ایمرجنسی', 'bimar', 'بیمار', 'hospital', 'ہسپتال'];
const SERIOUS = ['bribe', 'fraud', 'cheat', 'rishwat', 'رشوت', 'dhoka', 'دھوکہ'];

const SEED_FAQ = [
  { qEn: 'How do I apply for help?', qUr: 'مدد کے لیے درخواست کیسے دوں؟', aEn: 'Open “Apply” on this website, enter your mobile number and the code we send, then fill in the form. It takes about 10–15 minutes, and you can save and continue later. If you cannot use the website, call the helpline and a volunteer will fill it in with you.', aUr: 'اس ویب سائٹ پر “درخواست دیں” کھولیں، اپنا موبائل نمبر اور موصول ہونے والا کوڈ درج کریں، پھر فارم بھریں۔ اس میں تقریباً 10–15 منٹ لگتے ہیں اور آپ محفوظ کر کے بعد میں جاری رکھ سکتے ہیں۔ ویب سائٹ استعمال نہ کر سکیں تو ہیلپ لائن پر فون کریں، رضاکار آپ کے ساتھ فارم بھر دے گا۔', keywords: ['apply', 'application', 'darkhast', 'form', 'درخواست'] },
  { qEn: 'Which documents do I need?', qUr: 'کون سے دستاویزات درکار ہیں؟', aEn: 'A clear photo of the front and back of your CNIC, and a recent utility bill or other proof of address. Please hold the phone steady and make sure all four corners are visible.', aUr: 'شناختی کارڈ کے آگے اور پیچھے کی صاف تصویر، اور حالیہ یوٹیلیٹی بل یا رہائش کا کوئی ثبوت۔ فون سیدھا رکھیں اور چاروں کونے نظر آئیں۔', keywords: ['document', 'cnic', 'bill', 'photo', 'شناختی', 'بل'] },
  { qEn: 'How can I check my application status?', qUr: 'اپنی درخواست کی صورتحال کیسے دیکھوں؟', aEn: 'Open “Check status”, enter the mobile number you used and the code we send. You will see which step your application is at. We never show other people’s information.', aUr: '“درخواست دیکھیں” کھولیں، وہی موبائل نمبر اور موصول ہونے والا کوڈ درج کریں۔ آپ کو نظر آئے گا کہ درخواست کس مرحلے پر ہے۔ ہم کسی اور کی معلومات نہیں دکھاتے۔', keywords: ['status', 'check', 'track', 'صورتحال', 'درخواست'] },
  { qEn: 'Why was more information requested?', qUr: 'مزید معلومات کیوں مانگی گئیں؟', aEn: 'Sometimes a photo is unclear or a detail does not match. This is not a rejection. Open “Check status” and send the missing information, or call the helpline.', aUr: 'کبھی تصویر واضح نہیں ہوتی یا کوئی تفصیل نہیں ملتی۔ یہ انکار نہیں ہے۔ “درخواست دیکھیں” میں مطلوبہ معلومات بھیج دیں یا ہیلپ لائن پر فون کریں۔', keywords: ['information', 'more', 'info', 'معلومات'] },
  { qEn: 'What is the member card and how do I get it?', qUr: 'ممبر کارڈ کیا ہے اور کیسے ملتا ہے؟', aEn: 'After approval you get a digital card with a QR code, shown on the “Check status” page. Visit the store with your original CNIC so staff can activate it, then show it at the counter for member prices.', aUr: 'منظوری کے بعد آپ کو کیو آر کوڈ والا ڈیجیٹل کارڈ ملتا ہے جو “درخواست دیکھیں” کے صفحے پر نظر آتا ہے۔ اصل شناختی کارڈ کے ساتھ اسٹور آئیں تاکہ عملہ اسے فعال کرے، پھر کاؤنٹر پر دکھا کر ممبر قیمت پر خریداری کریں۔', keywords: ['card', 'kard', 'qr', 'member', 'کارڈ', 'ممبر'] },
  { qEn: 'I lost my card or my phone.', qUr: 'میرا کارڈ یا فون گم ہو گیا ہے۔', aEn: 'Please tell us as soon as possible by calling the helpline or visiting the store. The committee will block the old card and issue a new one after checking your ID.', aUr: 'براہِ کرم جلد از جلد ہیلپ لائن پر فون کر کے یا اسٹور آ کر بتائیں۔ کمیٹی پرانا کارڈ بند کر کے شناخت دیکھنے کے بعد نیا کارڈ جاری کرے گی۔', keywords: ['lost', 'gum', 'stolen', 'phone', 'گم', 'چوری'] },
  { qEn: 'Is my information private?', qUr: 'کیا میری معلومات محفوظ ہیں؟', aEn: 'Yes. We never publish lists of beneficiaries, and only authorised staff can see your file. Every access is recorded.', aUr: 'جی ہاں۔ ہم مستحقین کی فہرست کبھی شائع نہیں کرتے، اور صرف مجاز عملہ آپ کی فائل دیکھ سکتا ہے۔ ہر رسائی درج ہوتی ہے۔', keywords: ['private', 'privacy', 'safe', 'secret', 'راز', 'محفوظ'] },
];

module.exports = function install({ route, need, can, bad, HttpError, db, ip }) {
  const sla = () => db.settings.rules.ticketSlaHours || 48;
  const open = t => !['resolved', 'closed'].includes(t.status);
  const dueAt = t => new Date(Date.parse(t.at) + (t.priority === 'high' ? sla() / 2 : sla()) * 36e5).toISOString();
  const norm = t => { t.history = t.history || []; t.publicReplies = t.publicReplies || []; t.survey = t.survey || null; t.notes = t.notes || []; return t; };
  const view = t => { norm(t); return { ...t, dueAt: dueAt(t), overdue: open(t) && Date.now() > Date.parse(dueAt(t)), assigneeName: (db.users.find(u => u.id === t.assignee) || {}).name || '' }; };
  const hist = (t, user, action, text) => t.history.push({ at: S.now(), by: user ? user.name : 'public', action, text: text || '' });

  /* ---------- FAQ ---------- */
  if (!db.faq.length && !db.settings.faqSeeded) { SEED_FAQ.forEach((f, i) => db.faq.push({ id: S.uid(4), order: i + 1, ...f, published: true })); db.settings.faqSeeded = true; }
  const faqView = f => ({ id: f.id, order: f.order, qEn: f.qEn, qUr: f.qUr, aEn: f.aEn, aUr: f.aUr });

  /* ---------- rule-based helper (advice only) ---------- */
  function suggest(message, givenType) {
    const m = ' ' + String(message || '').toLowerCase() + ' '; const hit = w => m.includes(w);
    let best = null, bestN = 0, matched = [];
    for (const r of RULES) { const ws = r.words.filter(hit); if (ws.length > bestN) { best = r.type; bestN = ws.length; matched = ws; } }
    const type = best || givenType || 'inquiry';
    const priority = (type === 'water' || URGENT.some(hit) || SERIOUS.some(hit)) ? 'high' : 'normal';
    const faq = db.faq.filter(f => f.published).map(f => ({ id: f.id, n: [...f.keywords, ...(f.qEn.toLowerCase().split(/\W+/).filter(w => w.length > 4))].filter(w => hit(w.toLowerCase())).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).map(x => x.id);
    return { type, priority, faq, matched: matched.slice(0, 4), advisoryOnly: true };
  }

  const notify = (t, text) => { if (/^\+?\d{9,}$/.test((t.phone || '').replace(/[\s-]/g, ''))) notifier.queue({ to: t.phone, channel: 'whatsapp', template: 'ticket', ref: t.no, ur: text, en: text }); };

  /* ---------- staff: tickets ---------- */
  function stats() {
    const all = db.tickets.map(norm), res = all.filter(t => t.resolvedAt);
    const avgH = res.length ? Math.round(res.reduce((a, t) => a + (Date.parse(t.resolvedAt) - Date.parse(t.at)), 0) / res.length / 36e5 * 10) / 10 : null;
    const rated = all.filter(t => t.survey && t.survey.rating); const dist = [0, 0, 0, 0, 0]; rated.forEach(t => dist[t.survey.rating - 1]++);
    const within = res.filter(t => Date.parse(t.resolvedAt) <= Date.parse(dueAt(t))).length;
    return { open: all.filter(open).length, overdue: all.filter(t => open(t) && Date.now() > Date.parse(dueAt(t))).length, resolved: res.length, avgResolveHours: avgH, withinSla: res.length ? Math.round(within / res.length * 100) : null,
      rating: rated.length ? Math.round(rated.reduce((a, t) => a + t.survey.rating, 0) / rated.length * 10) / 10 : null, ratings: dist, rated: rated.length };
  }
  route('GET', '/api/admin/tickets', { auth: 'admin' }, ({ user, query }) => {
    need(user, 'tickets.read');
    let l = db.tickets; if (query.status === 'active') l = l.filter(open); else if (STATUSES.includes(query.status)) l = l.filter(t => t.status === query.status);
    if (query.mine === '1') l = l.filter(t => t.assignee === user.id);
    const staff = db.users.filter(u => u.active && ['helpline', 'approver', 'super_admin'].includes(u.role)).map(u => ({ id: u.id, name: u.name }));
    return { items: [...l].reverse().map(view), volunteers: [...db.volunteers].reverse(), slaHours: sla(), staff, stats: stats(), faq: db.faq.filter(f => f.published).map(f => ({ id: f.id, qEn: f.qEn, qUr: f.qUr, aEn: f.aEn, aUr: f.aUr })), canWrite: can(user, 'tickets.write'), me: user.id };
  });
  route('POST', '/api/admin/tickets', { auth: 'admin' }, ({ user, body, req }) => {          // log a phone call / walk-in
    need(user, 'tickets.write');
    const t = norm({ id: S.uid(5), no: 'T-' + String(S.nextRef('ticket')).padStart(5, '0'), at: S.now(), type: TYPES.includes(body.type) ? body.type : 'inquiry', name: V.str(body.name, 80), phone: V.normMobile(body.phone) || V.str(body.phone, 20), message: V.str(body.message, 1500), status: 'open', priority: body.priority === 'high' ? 'high' : 'normal', assignee: user.id, channel: 'staff', notes: [] });
    if (t.name.length < 2 || t.message.length < 5) throw bad('validation');
    t.hint = suggest(t.message, t.type); hist(t, user, 'create', 'logged by staff'); db.tickets.push(t);
    S.audit(user, 'ticket.create', 'ticket', t.no, { type: t.type, channel: 'staff' }, ip(req)); return view(t);
  });
  route('POST', '/api/admin/tickets/:id', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'tickets.write');
    const t = db.tickets.find(x => x.id === params.id); if (!t) throw new HttpError(404, 'not_found'); norm(t);
    const reply = V.str(body.reply, 800), note = V.str(body.note, 500);
    if (body.type !== undefined && TYPES.includes(body.type) && body.type !== t.type) { hist(t, user, 'type', `${t.type} → ${body.type}`); t.type = body.type; }
    if (body.priority !== undefined && ['normal', 'high'].includes(body.priority) && body.priority !== t.priority) { hist(t, user, 'priority', `${t.priority} → ${body.priority}`); t.priority = body.priority; }
    if (body.assignee !== undefined) { const u = body.assignee ? db.users.find(x => x.id === body.assignee && x.active) : null; if (body.assignee && !u) throw bad('validation'); t.assignee = u ? u.id : null; hist(t, user, 'assign', u ? u.name : '—'); }
    if (note) { t.notes.push({ at: S.now(), by: user.name, text: note }); hist(t, user, 'note'); }
    if (reply) { if (reply.length < 3) throw bad('validation'); t.publicReplies.push({ at: S.now(), by: user.name, text: reply }); hist(t, user, 'reply'); notify(t, `${t.no}: ${reply}`); }
    if (body.status !== undefined && body.status !== t.status) {
      if (!STATUSES.includes(body.status)) throw bad('validation');
      if (body.status === 'resolved') {
        if (!t.publicReplies.length || (!reply && !t.publicReplies.some(r => Date.parse(r.at) > Date.parse(t.at)))) throw bad('reason_required');   // never resolve silently: the caller must have been told something
        t.resolvedAt = S.now(); t.survey = { code: [...crypto.randomBytes(6)].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''), sentAt: S.now(), rating: null, comment: '', at: null };
        const proto = (req.headers['x-forwarded-proto'] || 'http'); const base = `${proto}://${req.headers.host}`;
        notify(t, `${t.no}: Your request was marked resolved. Please tell us how we did: ${base}/#/feedback  (ticket ${t.no}, code ${t.survey.code}) — Thank you. / آپ کی درخواست نمٹا دی گئی ہے۔ ہماری خدمت کے بارے میں رائے دیں: ${base}/#/feedback (ٹکٹ ${t.no}، کوڈ ${t.survey.code})`);
      } else if (['open', 'in_progress', 'waiting'].includes(body.status) && ['resolved', 'closed'].includes(t.status)) { t.resolvedAt = null; }
      hist(t, user, 'status', `${t.status} → ${body.status}`); t.status = body.status;
    }
    S.audit(user, 'ticket.update', 'ticket', t.no, { status: t.status, priority: t.priority }, ip(req)); return view(t);
  });

  /* ---------- staff: FAQ ---------- */
  route('GET', '/api/admin/faq', { auth: 'admin' }, ({ user }) => { need(user, 'faq.manage'); return { items: [...db.faq].sort((a, b) => a.order - b.order) }; });
  const faqFields = (f, b) => {
    const qEn = V.str(b.qEn, 200), aEn = V.str(b.aEn, 2000), qUr = V.str(b.qUr, 200), aUr = V.str(b.aUr, 2000); if (!(qEn && aEn) && !(qUr && aUr)) throw bad('validation');
    Object.assign(f, { qEn: qEn || qUr, aEn: aEn || aUr, qUr: qUr || qEn, aUr: aUr || aEn, keywords: String(b.keywords || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 20), published: b.published !== false, order: Number.isFinite(Number(b.order)) ? Number(b.order) : f.order });
  };
  route('POST', '/api/admin/faq', { auth: 'admin' }, ({ user, body, req }) => {
    need(user, 'faq.manage'); const f = { id: S.uid(4), order: db.faq.length + 1 }; faqFields(f, body); db.faq.push(f); S.audit(user, 'faq.create', 'faq', f.id, {}, ip(req)); return f;
  });
  route('POST', '/api/admin/faq/:id', { auth: 'admin' }, ({ user, params, body, req }) => {
    need(user, 'faq.manage'); const i = db.faq.findIndex(x => x.id === params.id); if (i < 0) throw new HttpError(404, 'not_found');
    if (body.remove) { db.faq.splice(i, 1); S.audit(user, 'faq.delete', 'faq', params.id, {}, ip(req)); return { ok: true }; }
    faqFields(db.faq[i], { ...db.faq[i], keywords: db.faq[i].keywords.join(','), ...body }); S.audit(user, 'faq.update', 'faq', params.id, {}, ip(req)); return db.faq[i];
  });

  /* ---------- public ---------- */
  route('GET', '/api/public/faq', {}, () => ({ items: db.faq.filter(f => f.published).sort((a, b) => a.order - b.order).map(faqView) }));
  const throttle = (key, max = 8) => { const th = db.throttles[key] = (db.throttles[key] || []).filter(x => Date.now() - x < 10 * 60e3); if (th.length >= max) throw new HttpError(429, 'locked'); return th; };
  const mine = (no, phone) => { const t = db.tickets.find(x => x.no === String(no || '').trim().toUpperCase()); const p = V.normMobile(phone) || ''; return t && p && (V.normMobile(t.phone) === p) ? t : null; };
  route('POST', '/api/public/ticket-status', {}, ({ body }) => {
    const th = throttle('ts:' + String(body.no || '').toUpperCase()); const t = mine(body.no, body.phone);
    if (!t) { th.push(Date.now()); throw new HttpError(404, 'not_found'); } norm(t);
    return { no: t.no, status: t.status, at: t.at, type: t.type, replies: t.publicReplies.map(r => ({ at: r.at, text: r.text })), canRate: t.status === 'resolved' && !!t.survey && !t.survey.rating };
  });
  route('POST', '/api/public/feedback', {}, ({ body }) => {
    const th = throttle('fb:' + String(body.no || '').toUpperCase()); const t = db.tickets.find(x => x.no === String(body.no || '').trim().toUpperCase());
    const rating = Math.round(Number(body.rating));
    if (!t || !t.survey || t.survey.code !== String(body.code || '').trim().toUpperCase()) { th.push(Date.now()); throw new HttpError(404, 'not_found'); }
    if (t.survey.rating) throw new HttpError(409, 'already_rated'); if (!(rating >= 1 && rating <= 5)) throw bad('validation');
    t.survey.rating = rating; t.survey.comment = V.str(body.comment, 500); t.survey.at = S.now(); hist(t, null, 'survey', `rating ${rating}`);
    if (rating <= 2) { t.status = 'open'; t.resolvedAt = null; hist(t, null, 'status', 'reopened after low rating — needs a call-back'); t.priority = 'high'; }   // a person follows up; nothing automatic is sent
    S.audit(null, 'ticket.feedback', 'ticket', t.no, { rating }, ''); return { ok: true };
  });

  return { suggest };
};
