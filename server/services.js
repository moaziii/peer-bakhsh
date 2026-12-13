'use strict';
/**
 * Service layer. NO external APIs are called anywhere in this project.
 * Each service is a small interface with a local implementation; replacing it
 * later (SMS gateway, WhatsApp, payments, OCR) means swapping one object,
 * not touching the workflow code.
 */
const crypto = require('crypto');
const S = require('./store');

/** Notifier: records every message in the outbox. A staff member sends it
 *  manually (copy / wa.me link / tel) until a gateway adapter is plugged in. */
const notifier = {
  mode: 'outbox',
  queue({ to, channel = 'sms', template, ur, en, ref }) {
    const m = { id: S.uid(6), at: S.now(), to, channel, template, ur, en, ref: ref || null, status: 'queued', sentBy: null, sentAt: null };
    S.db.outbox.push(m);
    S.save();
    return m;
  },
};

/** OTP provider: local. In 'dev' mode the code is returned to the browser and
 *  shown in a clearly-labelled demo banner. In 'staff' mode the code is only
 *  placed in the outbox so staff can relay it by phone/WhatsApp. */
const otp = {
  mode: process.env.OTP_MODE === 'staff' ? 'staff' : 'dev',
  issue(key, purpose) {
    const t = Date.now();
    const th = S.db.throttles[key] = (S.db.throttles[key] || []).filter(x => t - x < 10 * 60e3);
    if (th.length >= 3) return { error: 'rate_limited' };
    th.push(t);
    const code = String(crypto.randomInt(100000, 1000000));
    S.db.otps[key] = { hash: S.sha(key + code), expires: t + 5 * 60e3, attempts: 0, purpose };
    S.save();
    if (this.mode === 'staff') notifier.queue({ to: key, channel: 'sms', template: 'otp_relay', en: `OTP request for ${key} — code ${code} (relay to caller, expires in 5 min)`, ur: `OTP ${code}` });
    return { ok: true, devCode: this.mode === 'dev' ? code : undefined };
  },
  check(key, code) {
    const o = S.db.otps[key];
    if (!o || o.expires < Date.now()) return false;
    if (++o.attempts > 5) { delete S.db.otps[key]; return false; }
    if (o.hash !== S.sha(key + String(code).trim())) return false;
    delete S.db.otps[key];
    return true;
  },
};

/** Document reader: Phase 1 has no OCR. Staff/applicants type the CNIC fields;
 *  the reader slot exists so a local/offline OCR can be added later. */
const docReader = { available: false, read: async () => null };

module.exports = { notifier, otp, docReader };
