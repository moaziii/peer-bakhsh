'use strict';
/** Input normalisation + validation for the beneficiary application. */

const digits = s => String(s || '').replace(/\D/g, '');

function normMobile(s) {
  let d = digits(s);
  if (d.startsWith('0092')) d = d.slice(4);
  else if (d.startsWith('92') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return /^3\d{9}$/.test(d) ? '0' + d : null;
}
function normCnic(s) { const d = digits(s); return d.length === 13 ? d : null; }
function fmtCnic(d) { return d ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : ''; }
function maskCnic(d) { return d ? `${d.slice(0, 5)}-*******-${d.slice(12)}` : ''; }
function maskMobile(m) { return m ? `${m.slice(0, 4)}***${m.slice(-3)}` : ''; }

const str = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const int = (v, min, max) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
};

const DOC_TYPES = ['cnic_front', 'cnic_back', 'utility_bill', 'medical_proof', 'widow_proof', 'disability_proof', 'home_photo', 'other'];
const NEED_ITEMS = ['ration', 'medical', 'education', 'water', 'clothing', 'other'];
const MARITAL = ['single', 'married', 'widowed', 'divorced'];
const HOUSING = ['rented', 'owned', 'other'];

function validateApplication(b, { mobileOverride } = {}) {
  const err = {};
  const a = b.applicant || {}, ad = b.address || {}, f = b.family || {}, e = b.economy || {}, n = b.needs || {};

  const applicant = {
    fullName: str(a.fullName, 80),
    guardianName: str(a.guardianName, 80),
    cnic: normCnic(a.cnic),
    dob: str(a.dob, 10),
    mobile: normMobile(mobileOverride || a.mobile),
    maritalStatus: MARITAL.includes(a.maritalStatus) ? a.maritalStatus : null,
  };
  if (applicant.fullName.length < 3) err['applicant.fullName'] = 'required';
  if (applicant.guardianName.length < 3) err['applicant.guardianName'] = 'required';
  if (!applicant.cnic) err['applicant.cnic'] = 'cnic';
  if (!applicant.mobile) err['applicant.mobile'] = 'mobile';
  if (!applicant.maritalStatus) err['applicant.maritalStatus'] = 'required';
  const dob = new Date(applicant.dob + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(applicant.dob) || isNaN(dob)) err['applicant.dob'] = 'required';
  else {
    const age = (Date.now() - dob.getTime()) / (365.25 * 864e5);
    if (age < 18) err['applicant.dob'] = 'under18';
    else if (age > 110) err['applicant.dob'] = 'required';
  }

  const lat = ad.lat === '' || ad.lat == null ? null : Number(ad.lat);
  const lng = ad.lng === '' || ad.lng == null ? null : Number(ad.lng);
  const address = {
    text: str(ad.text, 300),
    area: str(ad.area, 80),
    lat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : null,
    lng: Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : null,
  };
  if (address.text.length < 8) err['address.text'] = 'required';
  if (address.area.length < 2) err['address.area'] = 'required';

  const size = int(f.size, 1, 30);
  const family = {
    size,
    children: int(f.children || 0, 0, 30),
    elderly: int(f.elderly || 0, 0, 30),
    widows: int(f.widows || 0, 0, 30),
    orphans: int(f.orphans || 0, 0, 30),
    disabled: int(f.disabled || 0, 0, 30),
    chronicIllness: !!f.chronicIllness,
  };
  if (size == null) err['family.size'] = 'number';
  for (const k of ['children', 'elderly', 'widows', 'orphans', 'disabled']) if (family[k] == null) err['family.' + k] = 'number';

  const economy = {
    monthlyIncome: int(e.monthlyIncome, 0, 10000000),
    earners: int(e.earners, 0, 30),
    incomeSource: str(e.incomeSource, 120),
    housing: HOUSING.includes(e.housing) ? e.housing : null,
    debt: int(e.debt || 0, 0, 100000000),
  };
  if (economy.monthlyIncome == null) err['economy.monthlyIncome'] = 'number';
  if (economy.earners == null) err['economy.earners'] = 'number';
  if (!economy.housing) err['economy.housing'] = 'required';
  if (economy.debt == null) err['economy.debt'] = 'number';

  const items = (Array.isArray(n.items) ? n.items : []).filter(x => NEED_ITEMS.includes(x));
  const needs = { items, emergency: !!n.emergency, note: str(n.note, 600) };
  if (!items.length) err['needs.items'] = 'required';

  const references = (Array.isArray(b.references) ? b.references : []).slice(0, 2).map(r => ({
    name: str(r.name, 80), phone: normMobile(r.phone), relation: str(r.relation, 60),
  })).filter(r => r.name || r.phone);
  if (!references.length) err['references'] = 'required';
  references.forEach((r, i) => {
    if (r.name.length < 3) err[`references.${i}.name`] = 'required';
    if (!r.phone) err[`references.${i}.phone`] = 'mobile';
  });

  const consent = !!(b.consent && b.consent.accepted);
  if (!consent) err['consent'] = 'required';

  const docs = (Array.isArray(b.docs) ? b.docs : []).slice(0, 8).filter(d => d && DOC_TYPES.includes(d.type) && typeof d.dataUrl === 'string');
  const have = new Set(docs.map(d => d.type));
  for (const t of ['cnic_front', 'cnic_back', 'utility_bill']) if (!have.has(t)) err['docs.' + t] = 'required';

  return { err, value: { applicant, address, family, economy, needs, references, docs, consent } };
}

const DATA_URL = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;
function parseDataUrl(u, maxBytes = 3 * 1024 * 1024) {
  const m = DATA_URL.exec(u);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > maxBytes) return null;
  const mime = m[1];
  const ok = (mime === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8) ||
    (mime === 'image/png' && buf[0] === 0x89 && buf[1] === 0x50) ||
    (mime === 'image/webp' && buf.slice(0, 4).toString() === 'RIFF') ||
    (mime === 'application/pdf' && buf.slice(0, 4).toString() === '%PDF');
  return ok ? { mime, buf } : null;
}

module.exports = { validateApplication, normMobile, normCnic, fmtCnic, maskCnic, maskMobile, str, int, parseDataUrl, DOC_TYPES };
