/* Small shared helpers: safe HTML templating, API client, IndexedDB (drafts + sync outbox), toasts. */
import { t, getLang } from './i18n.js';

/* ---------- auto-escaping html`` tag ---------- */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Safe(String(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const one = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(one).join('') : (v === false || v == null) ? '' : esc(v);
export function html(strings, ...vals) { let o = ''; strings.forEach((s, i) => { o += s; if (i < vals.length) o += one(vals[i]); }); return new Safe(o); }
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
export const mount = (el, tpl) => { el.innerHTML = tpl.toString(); return el; };

/* ---------- formatting ---------- */
export const fmtDate = (iso, withTime = false) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(getLang() === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
};
export const fmtNum = n => Number(n || 0).toLocaleString('en-US');
export const pkr = n => 'PKR ' + fmtNum(n);

/* ---------- toast ---------- */
export function toast(msg, kind = '') {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg;
  $('#toasts').append(el); setTimeout(() => el.remove(), 4200);
}

/* ---------- modal ---------- */
/* Print a fragment on its own (receipts, cards). pageCss e.g. '@page{size:80mm auto;margin:0}' */
export function printHtml(fragment, pageCss = '') {
  const z = document.createElement('div'); z.id = 'printzone'; z.innerHTML = fragment.toString();
  const st = document.createElement('style'); st.textContent = pageCss + '@media print{body>*:not(#printzone):not(style){display:none!important}#printzone{display:block!important}}@media screen{#printzone{display:none}}';
  document.body.append(st, z);
  const done = () => { z.remove(); st.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50); setTimeout(done, 60000);
}
export function modal(content) {
  const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  const box = document.createElement('div'); box.innerHTML = content.toString();
  const x = document.createElement('button'); x.className = 'btn btn-ghost btn-sm'; x.textContent = '✕'; x.style.cssText = 'position:absolute;inset-block-start:.5rem;inset-inline-end:.5rem'; x.setAttribute('aria-label', t('close'));
  box.prepend(x); m.append(box); document.body.append(m);
  const close = () => { m.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); x.onclick = close; m.onclick = e => { if (e.target === m) close(); };
  return { el: box, close };
}

/* ---------- tokens ---------- */
export const tokens = {
  get applicant() { return sessionStorage.getItem('pb_at'); }, set applicant(v) { v ? sessionStorage.setItem('pb_at', v) : sessionStorage.removeItem('pb_at'); },
  get admin() { return sessionStorage.getItem('pb_st'); }, set admin(v) { v ? sessionStorage.setItem('pb_st', v) : sessionStorage.removeItem('pb_st'); },
};

/* ---------- API ---------- */
export class ApiError extends Error { constructor(status, data) { super(data && data.error || 'error'); this.status = status; this.data = data || {}; } }
export class NetError extends Error {}
export async function api(method, url, body, kind) {
  const headers = { 'Content-Type': 'application/json' };
  const tok = kind && tokens[kind]; if (tok) headers.Authorization = 'Bearer ' + tok;
  let r;
  try { r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new NetError('offline'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && kind === 'admin') { tokens.admin = null; if (!window.__noAuthRedirect) location.hash = '#/admin/login'; }
    throw new ApiError(r.status, data);
  }
  return data;
}
export async function blobUrl(url, kind) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tokens[kind] } });
  if (!r.ok) throw new ApiError(r.status, {});
  return URL.createObjectURL(await r.blob());
}

/* ---------- IndexedDB: drafts (kv) + sync outbox ---------- */
let dbp;
const idb = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('pb-phase1', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('outbox', { keyPath: 'id' }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
const tx = async (store, mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); }); };
export const kv = {
  get: k => tx('kv', 'readonly', s => s.get(k)),
  set: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)),
  del: k => tx('kv', 'readwrite', s => s.delete(k)),
};

/* Sync outbox: every write that can happen offline is queued here, then replayed in order.
   2xx = done. 4xx = rejected by the server (kept, flagged, never retried blindly). Network error = retry later. */
export const outbox = {
  async add(item) { item.id = item.id || crypto.randomUUID(); item.createdAt = new Date().toISOString(); item.state = 'pending'; await tx('outbox', 'readwrite', s => s.put(item)); notifyOutbox(); return item.id; },
  async all() { return tx('outbox', 'readonly', s => s.getAll()); },
  async remove(id) { await tx('outbox', 'readwrite', s => s.delete(id)); notifyOutbox(); },
  async mark(id, patch) { const all = await this.all(); const it = all.find(x => x.id === id); if (it) await tx('outbox', 'readwrite', s => s.put({ ...it, ...patch })); notifyOutbox(); },
  async flush() {
    if (outbox.busy || !navigator.onLine) return 0; outbox.busy = true; let sent = 0;
    try {
      const items = (await this.all()).filter(i => i.state === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const it of items) {
        try { await api(it.method, it.url, it.body, it.kind); await this.remove(it.id); sent++; if (it.onDoneToast) toast(t(it.onDoneToast), 'ok'); }
        catch (e) {
          if (e instanceof NetError || (e instanceof ApiError && e.status === 401)) break; // offline or signed-out: keep everything queued
          await this.mark(it.id, { state: 'rejected', error: e.data && e.data.error || String(e.status) });
        }
      }
    } finally { outbox.busy = false; }
    return sent;
  },
};
export const notifyOutbox = () => window.dispatchEvent(new Event('pb-outbox'));

/* Queue-or-send: try now; if the network is down, queue and tell the user plainly. */
export async function sendOrQueue(item) {
  try { const r = await api(item.method, item.url, item.body, item.kind); return { sent: true, data: r }; }
  catch (e) { if (e instanceof NetError) { await outbox.add(item); return { queued: true }; } throw e; }
}

/* ---------- images: shrink before upload; clarity hints ---------- */
export function readImage(file, max = 1400) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      if (file.size > 2.5 * 1024 * 1024) return reject(new Error('big'));
      const r = new FileReader(); r.onload = () => resolve({ dataUrl: r.result, w: 0, h: 0, pdf: true, size: file.size }); return r.readAsDataURL(file);
    }
    if (!/^image\//.test(file.type)) return reject(new Error('type'));
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.8); URL.revokeObjectURL(url);
      resolve({ dataUrl, w: img.width, h: img.height, size: Math.round(dataUrl.length * 0.75) });
    };
    img.onerror = () => reject(new Error('type')); img.src = url;
  });
}

export const statusBadge = s => html`<span class="badge b-${s}">${t('st.' + s)}</span>`;
export const debounce = (fn, ms = 400) => { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; };
