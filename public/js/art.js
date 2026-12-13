/* Original illustrations (no stock photos, no real people: privacy and dignity first).
   Each scene is a layered, soft-3D SVG. A real photo placed at /img/<name>.jpg is shown on top automatically. */
const defs = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const cyl = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>`;

const SCENES = {
  ro: `<svg viewBox="0 0 400 300" role="img" aria-hidden="true"><defs>${defs('roSky', [[0, '#bfe9f1'], [1, '#f1fbfc']])}${cyl('roT', '#0a5b76', '#3fb4cf')}${cyl('roF', '#14839f', '#7ed8e6')}${defs('roW', [[0, '#7fdcea'], [1, '#1b8fae']])}</defs>
    <rect width="400" height="300" fill="url(#roSky)"/><circle cx="330" cy="62" r="34" fill="#ffe3a3" opacity=".9"/><ellipse cx="200" cy="268" rx="170" ry="22" fill="#0a5b76" opacity=".16"/>
    <rect x="150" y="196" width="60" height="9" rx="4" fill="#0a5b76"/><rect x="214" y="196" width="26" height="9" rx="4" fill="#0a5b76"/><rect x="262" y="196" width="48" height="9" rx="4" fill="#0a5b76"/>
    <g><rect x="56" y="86" width="104" height="170" fill="url(#roT)"/><ellipse cx="108" cy="256" rx="52" ry="12" fill="#07475c"/><ellipse cx="108" cy="86" rx="52" ry="12" fill="#8fe0ee"/><rect x="74" y="110" width="9" height="126" rx="4" fill="#fff" opacity=".35"/><rect x="92" y="150" width="34" height="34" rx="6" fill="#fff" opacity=".9"/><path d="M109 156c-6 8-9 12-9 16a9 9 0 0 0 18 0c0-4-3-8-9-16z" fill="#1b8fae"/></g>
    <g><rect x="186" y="130" width="42" height="126" fill="url(#roF)"/><ellipse cx="207" cy="256" rx="21" ry="6" fill="#0d6d87"/><ellipse cx="207" cy="130" rx="21" ry="6" fill="#bff0f6"/><rect x="194" y="146" width="5" height="90" rx="2" fill="#fff" opacity=".4"/>
    <rect x="240" y="150" width="42" height="106" fill="url(#roF)"/><ellipse cx="261" cy="256" rx="21" ry="6" fill="#0d6d87"/><ellipse cx="261" cy="150" rx="21" ry="6" fill="#bff0f6"/><rect x="248" y="164" width="5" height="74" rx="2" fill="#fff" opacity=".4"/></g>
    <g><rect x="318" y="110" width="12" height="146" rx="5" fill="#0a5b76"/><rect x="318" y="110" width="52" height="12" rx="5" fill="#0a5b76"/><rect x="360" y="110" width="12" height="30" rx="5" fill="#0a5b76"/><path d="M366 152c-5 7-8 10-8 14a8 8 0 0 0 16 0c0-4-3-7-8-14z" fill="url(#roW)"><animateTransform attributeName="transform" type="translate" values="0 -6;0 34;0 34" keyTimes="0;.7;1" dur="2.2s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;1;0" keyTimes="0;.7;1" dur="2.2s" repeatCount="indefinite"/></path>
    <ellipse cx="366" cy="250" rx="34" ry="8" fill="#5fd0d6" opacity=".7"/><rect x="346" y="214" width="40" height="38" rx="8" fill="#f2a93b"/><rect x="354" y="206" width="14" height="10" rx="3" fill="#cc8416"/></g></svg>`,

  wells: `<svg viewBox="0 0 400 300" role="img" aria-hidden="true"><defs>${defs('weSky', [[0, '#ffd9a0'], [.55, '#fdeccc'], [1, '#f3f9fa']])}${cyl('weS', '#8d8171', '#c9bba5')}${defs('weH', [[0, '#9fcf9a'], [1, '#5fa77a']])}</defs>
    <rect width="400" height="300" fill="url(#weSky)"/><circle cx="90" cy="84" r="40" fill="#fff6dc"/><path d="M0 214c60-50 120-50 190-10s140 30 210-20v116H0z" fill="url(#weH)"/><path d="M0 250c80-30 170-20 240 0s110 8 160-10v60H0z" fill="#3f8c68"/>
    <ellipse cx="200" cy="264" rx="108" ry="14" fill="#06283d" opacity=".18"/>
    <rect x="112" y="128" width="9" height="124" rx="3" fill="#6b4a2b"/><rect x="279" y="128" width="9" height="124" rx="3" fill="#6b4a2b"/>
    <path d="M92 134L200 64l108 70z" fill="#b8532e"/><path d="M92 134L200 64v18L110 138z" fill="#d9703f"/><path d="M200 64l108 70h-14L200 80z" fill="#8f3f22"/><rect x="190" y="116" width="20" height="5" fill="#6b4a2b"/>
    <path d="M200 121v44" stroke="#4a3320" stroke-width="3"/><path d="M188 165h24l-3 22h-18z" fill="#f2a93b"/><ellipse cx="200" cy="165" rx="12" ry="4" fill="#cc8416"/>
    <rect x="126" y="196" width="148" height="62" fill="url(#weS)"/><ellipse cx="200" cy="258" rx="74" ry="14" fill="#8d8171"/><ellipse cx="200" cy="196" rx="74" ry="16" fill="#ddd0b8"/><ellipse cx="200" cy="198" rx="60" ry="11" fill="#1b8fae"/><ellipse cx="200" cy="197" rx="40" ry="6" fill="#7fdcea" opacity=".8"><animate attributeName="rx" values="26;56;26" dur="3.4s" repeatCount="indefinite"/><animate attributeName="opacity" values=".9;.1;.9" dur="3.4s" repeatCount="indefinite"/></ellipse>
    <g stroke="#7a6d5b" stroke-width="1.4" opacity=".55"><path d="M126 218h148M126 238h148M162 196v22M200 196v22M238 196v22M144 218v20M182 218v20M220 218v20M256 218v20"/></g></svg>`,

  safai: `<svg viewBox="0 0 400 300" role="img" aria-hidden="true"><defs>${defs('saSky', [[0, '#c8ecf2'], [1, '#f4fbfb']])}${defs('saRd', [[0, '#5b7380'], [1, '#3e5461']])}</defs>
    <rect width="400" height="300" fill="url(#saSky)"/><path d="M0 170h400v130H0z" fill="#cdeccf"/>
    <g><rect x="30" y="96" width="92" height="84" fill="#fbe3b6"/><path d="M22 98l54-40 54 40z" fill="#c9572d"/><rect x="48" y="118" width="22" height="26" rx="3" fill="#5fd0d6"/><rect x="84" y="118" width="22" height="26" rx="3" fill="#5fd0d6"/><rect x="62" y="150" width="28" height="30" fill="#8f5b34"/>
    <rect x="146" y="78" width="100" height="102" fill="#d6ecf2"/><rect x="146" y="70" width="100" height="12" fill="#0f6e8c"/><g fill="#fff"><rect x="160" y="96" width="20" height="20" rx="2"/><rect x="190" y="96" width="20" height="20" rx="2"/><rect x="220" y="96" width="14" height="20" rx="2"/><rect x="160" y="128" width="20" height="20" rx="2"/><rect x="190" y="128" width="20" height="20" rx="2"/></g><rect x="206" y="152" width="26" height="28" fill="#0f6e8c"/>
    <rect x="268" y="108" width="86" height="72" fill="#f9d6c2"/><path d="M262 110l49-36 49 36z" fill="#0f6e8c"/><rect x="282" y="126" width="20" height="22" rx="3" fill="#fff"/><rect x="318" y="126" width="22" height="54" fill="#8f5b34"/></g>
    <path d="M0 214L400 190v110H0z" fill="url(#saRd)"/><path d="M0 252h400" stroke="#fff" stroke-width="4" stroke-dasharray="26 22" opacity=".7"/>
    <g><rect x="372" y="150" width="8" height="40" fill="#6b4a2b"/><circle cx="376" cy="138" r="26" fill="#3f9c6c"/><circle cx="362" cy="152" r="16" fill="#58b883"/></g>
    <g><rect x="206" y="196" width="34" height="42" rx="5" fill="#2f8f66"/><rect x="202" y="190" width="42" height="9" rx="4" fill="#1f6f4d"/><path d="M216 208l8 20M232 208l-8 20" stroke="#bdecd2" stroke-width="3" stroke-linecap="round"/></g>
    <g stroke-linecap="round"><path d="M90 192l46 62" stroke="#8f5b34" stroke-width="5"/><path d="M128 242l26 24-20 6-14-16z" fill="#e0b23c"/></g>
    <g fill="#fff"><path d="M58 40l4 12 12 4-12 4-4 12-4-12-12-4 12-4z"><animate attributeName="opacity" values="1;.2;1" dur="2.4s" repeatCount="indefinite"/></path><path d="M312 36l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"><animate attributeName="opacity" values=".2;1;.2" dur="2.4s" repeatCount="indefinite"/></path></g></svg>`,

  store: `<svg viewBox="0 0 400 300" role="img" aria-hidden="true"><defs>${defs('stSky', [[0, '#fde7bd'], [1, '#f4fafb']])}${defs('stW', [[0, '#e6f6f9'], [1, '#bfe3ea']])}</defs>
    <rect width="400" height="300" fill="url(#stSky)"/><ellipse cx="200" cy="270" rx="176" ry="16" fill="#06283d" opacity=".15"/>
    <rect x="56" y="104" width="288" height="164" fill="#fff6e6"/><rect x="74" y="140" width="170" height="96" rx="6" fill="url(#stW)"/>
    <g><rect x="82" y="150" width="150" height="5" rx="2" fill="#6b4a2b"/><rect x="82" y="190" width="150" height="5" rx="2" fill="#6b4a2b"/>
    <rect x="86" y="128" width="0" height="0"/><rect x="88" y="164" width="22" height="26" rx="3" fill="#f2a93b"/><rect x="114" y="170" width="18" height="20" rx="3" fill="#2f8f66"/><rect x="136" y="160" width="24" height="30" rx="3" fill="#0f6e8c"/><rect x="164" y="168" width="20" height="22" rx="3" fill="#c9572d"/><rect x="188" y="162" width="26" height="28" rx="3" fill="#f2a93b"/>
    <rect x="88" y="204" width="26" height="30" rx="3" fill="#0f6e8c"/><rect x="118" y="210" width="20" height="24" rx="3" fill="#f2a93b"/><rect x="142" y="206" width="26" height="28" rx="3" fill="#2f8f66"/><rect x="172" y="212" width="22" height="22" rx="3" fill="#c9572d"/><rect x="198" y="204" width="26" height="30" rx="3" fill="#0f6e8c"/></g>
    <rect x="262" y="140" width="62" height="128" rx="4" fill="#0f6e8c"/><rect x="270" y="150" width="46" height="62" rx="3" fill="#bff0f6"/><circle cx="312" cy="240" r="4" fill="#ffd27a"/>
    <g>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M${48 + i * 38} 88h38v28a19 19 0 0 1-38 0z" fill="${i % 2 ? '#fff' : '#0f6e8c'}"/>`).join('')}<rect x="48" y="76" width="304" height="14" rx="4" fill="#06283d"/></g>
    <g transform="translate(300 44) rotate(8)"><rect width="74" height="46" rx="8" fill="#0b5f7a"/><rect x="8" y="10" width="26" height="6" rx="3" fill="#f2a93b"/><rect x="8" y="22" width="40" height="4" rx="2" fill="#fff" opacity=".7"/><rect x="48" y="26" width="18" height="14" rx="3" fill="#fff"/><animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0 -6;0 0" dur="4s" repeatCount="indefinite"/></g></svg>`,
};

export const SCENE_KEYS = ['ro', 'wells', 'safai', 'store'];
/* figure with the illustration; a real photo at /img/<name>.jpg replaces it if present */
export function art(kind, name = kind) {
  return `<figure class="art">${SCENES[kind] || ''}<img src="/img/${name}.jpg" alt="" loading="lazy"></figure>`;
}

/* hero: a glass drop, its ripples and small satellites, built to be moved in 3D by fx.js */
export const heroScene = label => `<div class="scene" id="scene" aria-hidden="true"><div class="stage">
  <div class="pool"><i></i><i></i><i></i><i></i></div>
  <div class="sat s1"><svg viewBox="0 0 40 50"><use href="#pbdrop"/></svg></div><div class="sat s2"><svg viewBox="0 0 40 50"><use href="#pbdrop"/></svg></div><div class="sat s3"><svg viewBox="0 0 40 50"><use href="#pbdrop"/></svg></div>
  <div class="orb"><svg viewBox="0 0 200 250"><defs>
    <radialGradient id="dg" cx=".35" cy=".32" r=".85"><stop offset="0" stop-color="#d9fbff"/><stop offset=".35" stop-color="#5fd0d6"/><stop offset=".8" stop-color="#0f6e8c"/><stop offset="1" stop-color="#06283d"/></radialGradient>
    <symbol id="pbdrop" viewBox="0 0 40 50"><path d="M20 2C20 2 4 22 4 33a16 16 0 0 0 32 0C36 22 20 2 20 2z" fill="url(#dg)"/><ellipse cx="14" cy="30" rx="3" ry="6" fill="#fff" opacity=".5" transform="rotate(18 14 30)"/></symbol></defs>
    <path d="M100 6C100 6 22 108 22 168a78 78 0 0 0 156 0C178 108 100 6 100 6z" fill="url(#dg)"/>
    <path d="M100 6C100 6 22 108 22 168a78 78 0 0 0 156 0C178 108 100 6 100 6z" fill="none" stroke="#bff0f6" stroke-width="2" opacity=".6"/>
    <ellipse cx="62" cy="158" rx="12" ry="34" fill="#fff" opacity=".55" transform="rotate(16 62 158)"/><ellipse cx="138" cy="214" rx="22" ry="8" fill="#fff" opacity=".22"/></svg></div>
  <div class="medal"><img src="/img/logo-512.png" alt=""></div></div></div>`;
