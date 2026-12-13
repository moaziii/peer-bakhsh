/* Bilingual layer: Urdu (RTL, default) + English (LTR). t(key) falls back ur → en → key. */
import { DICT } from './dict.js';

let lang = localStorage.getItem('pb_lang') || 'ur';
export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'ur';
  localStorage.setItem('pb_lang', lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
}
export function t(key, vars) {
  const e = DICT[key];
  let s = e ? (e[lang] || e.en || e.ur) : key;
  if (vars) for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}
/** pick the right language of a bilingual pair coming from the server */
export const pick = (o, base) => o ? (lang === 'ur' ? (o[base + 'Ur'] || o[base + 'En'] || '') : (o[base + 'En'] || o[base + 'Ur'] || '')) : '';
export const pair = o => o ? (lang === 'ur' ? o.ur || o.en : o.en || o.ur) : '';
setLang(lang);
