#!/usr/bin/env node
/*
  KONTRA · векторные обложки кейсов (замена старых нейро-картинок).
  Кейс рисуется в SVG (корпус, замки, ручка, шильдик с эмблемой и названием), сзади — топ-скины кейса
  из оригиналов 512×384 (scripts/.cache/img). Рендер через sharp в 1240×956 (2× от слота 620×478) WebP с прозрачностью.

    node scripts/case-art.mjs            # все собственные кейсы
    node scripts/case-art.mjs heavy ak   # только указанные
    node scripts/case-art.mjs --svg      # дополнительно сохранить .svg рядом (отладка)
*/
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// sharp не входит в зависимости сайта: npm i --no-save sharp (или SHARP_PATH=…/sharp/lib/index.js)
const sharp = (await import(process.env.SHARP_PATH || 'sharp').catch(() => { console.error('Нужен sharp: npm i --no-save sharp'); process.exit(1); })).default;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/seed/catalog.json'), 'utf8'));
const IMG = path.join(ROOT, 'scripts/.cache/img');
const W = 1240, H = 956;
const RAR = {consumer: '#b0c3d9', industrial: '#5e98d9', milspec: '#4b69ff', restricted: '#8847ff', classified: '#d32ce6', covert: '#eb4b4b', gold: '#ffc233', contraband: '#ffae39'};

/* ---------- цвет ---------- */
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const lit = (a, t) => mix(a, '#ffffff', t), drk = (a, t) => mix(a, '#000000', t);

/* ---------- материалы корпуса ---------- */
const SHELL = {
  steel: ['#4a515c', '#1d2127'], black: ['#2c2f35', '#0d0e11'], gold: ['#ffd76a', '#8a5a00'], white: ['#e8ebef', '#8e98a4'],
  olive: ['#58633f', '#232a17'], rust: ['#8a5530', '#33190b'], navy: ['#2c3e5e', '#0e1626'], red: ['#8a2424', '#300909'],
  violet: ['#47307a', '#170d2c'], teal: ['#245a58', '#0b2221'], copper: ['#b0703f', '#4a230d'], ice: ['#a9d8ef', '#2f6283'],
  pink: ['#8a2d6c', '#2c0b22'], lime: ['#4f6b1f', '#1a2608'], silver: ['#c9cfd8', '#5d6672'],
};

/* ---------- темы собственных кейсов: корпус, узор шильдика, эмблема, подпись ---------- */
const T = {
  daily: {shell: 'ice', pat: 'dots', glyph: 'gift', tag: 'FREE · 24H'},
  gold: {shell: 'gold', pat: 'rays', glyph: 'star', tag: '★ ONLY', metal: 'gold'},
  kopeyka: {shell: 'silver', pat: 'dots', glyph: 'coin', tag: '9 ₽'},
  meloch: {shell: 'steel', pat: 'dots', glyph: 'coins', tag: 'LOOSE CHANGE'},
  kiosk: {shell: 'teal', pat: 'grid', glyph: 'kiosk', tag: 'OPEN 24/7'},
  opt: {shell: 'copper', pat: 'tape', glyph: 'box', tag: 'WHOLESALE'},
  sdacha: {shell: 'teal', pat: 'waves', glyph: 'back', tag: 'LOW RISK'},
  fifty: {shell: 'white', pat: 'split', glyph: 'fifty', tag: '50 / 50'},
  night: {shell: 'navy', pat: 'stars', glyph: 'moon', tag: 'LAST FLIGHT'},
  hodovoy: {shell: 'rust', pat: 'chevron', glyph: 'fire', tag: 'BESTSELLERS'},
  seal: {shell: 'red', pat: 'hazard', glyph: 'seal', tag: 'SEALED'},
  toxic: {shell: 'lime', pat: 'hazard', glyph: 'bio', tag: 'BIOHAZARD'},
  confiscat: {shell: 'olive', pat: 'stencil', glyph: 'stamp', tag: 'EVIDENCE'},
  schetchik: {shell: 'black', pat: 'grid', glyph: 'counter', tag: 'STATTRAK™'},
  drob: {shell: 'rust', pat: 'hazard', glyph: 'shells', tag: 'SHOTGUNS'},
  pp: {shell: 'navy', pat: 'chevron', glyph: 'bullets', tag: 'SMG'},
  karman: {shell: 'violet', pat: 'hex', glyph: 'bullet', tag: 'PISTOLS'},
  deagle: {shell: 'black', pat: 'rays', glyph: 'wings', tag: 'DESERT EAGLE'},
  pricel: {shell: 'navy', pat: 'grid', glyph: 'scope', tag: 'SNIPER'},
  m4: {shell: 'navy', pat: 'hex', glyph: 'txt:M4', tag: 'M4A4 · M4A1-S'},
  ak: {shell: 'red', pat: 'stencil', glyph: 'txt:AK', tag: 'AK-47'},
  heavy: {shell: 'black', pat: 'hazard', glyph: 'scope', tag: 'AWP ONLY'},
  orange: {shell: 'rust', pat: 'cracks', glyph: 'gear', tag: 'RUST'},
  noir: {shell: 'black', pat: 'split', glyph: 'noir', tag: 'BLACK & WHITE'},
  purple: {shell: 'violet', pat: 'hex', glyph: 'gem', tag: 'AMETHYST'},
  blue: {shell: 'ice', pat: 'cracks', glyph: 'snow', tag: '−20 °C'},
  red: {shell: 'red', pat: 'chevron', glyph: 'line', tag: 'REDLINE'},
  neon: {shell: 'pink', pat: 'grid', glyph: 'bolt', tag: 'GLOW'},
  goldc: {shell: 'gold', pat: 'stars', glyph: 'star', tag: 'GOLD RESERVE', metal: 'gold'},
  finka: {shell: 'black', pat: 'carbon', glyph: 'knife', tag: '★ KNIVES'},
  casino: {shell: 'red', pat: 'diamonds', glyph: 'chip', tag: 'UNDERGROUND'},
  gloves: {shell: 'violet', pat: 'carbon', glyph: 'glove', tag: '★ GLOVES'},
  contra: {shell: 'black', pat: 'hazard', glyph: 'bolt', tag: 'CONTRABAND'},
  diplo: {shell: 'black', pat: 'carbon', glyph: 'case', tag: 'DIPLOMATIC', metal: 'gold'},
  enot: {shell: 'gold', pat: 'rays', glyph: 'paw', tag: 'LIMITED 500', metal: 'gold'},
  doppler: {shell: 'pink', pat: 'waves', glyph: 'gem', tag: 'DOPPLER'},
  roller: {shell: 'gold', pat: 'diamonds', glyph: 'crown', tag: 'HIGH ROLLER', metal: 'gold'},
};

/* ---------- детерминированный рандом ---------- */
const rng = (seed) => { let x = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };

/* ---------- эмблемы (центр 0,0, размер ~±60) ---------- */
function glyph(k, c) {
  const F = `fill="${c}"`, S = (w = 11) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  if (k.startsWith('txt:')) return `<text x="0" y="24" text-anchor="middle" font-family="Dela Gothic One" font-size="70" ${F}>${k.slice(4)}</text>`;
  const star = (n, r1, r2, rot = -90) => Array.from({length: n * 2}, (_, i) => { const a = ((i * 180) / n + rot) * Math.PI / 180, r = i % 2 ? r2 : r1; return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`; }).join(' ');
  switch (k) {
    case 'star': return `<polygon points="${star(5, 60, 25)}" ${F}/>`;
    case 'crown': return `<path d="M-58 30 L-50 -34 L-22 -4 L0 -46 L22 -4 L50 -34 L58 30 Z" ${F}/><rect x="-58" y="36" width="116" height="14" rx="4" ${F}/>`;
    case 'gift': return `<rect x="-52" y="-14" width="104" height="66" rx="6" ${F}/><rect x="-60" y="-34" width="120" height="24" rx="5" ${F}/><rect x="-7" y="-34" width="14" height="86" fill="#000" opacity=".45"/><path d="M0 -34 C -14 -66 -46 -60 -36 -40 M0 -34 C 14 -66 46 -60 36 -40" ${S()}/>`;
    case 'coin': return `<circle r="56" ${F}/><circle r="44" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="5"/><text y="26" text-anchor="middle" font-family="Dela Gothic One" font-size="70" fill="#000" fill-opacity=".55">₽</text>`;
    case 'coins': return `<ellipse cx="-14" cy="30" rx="46" ry="16" ${F} opacity=".7"/><ellipse cx="-14" cy="16" rx="46" ry="16" ${F}/><circle cx="18" cy="-12" r="40" ${F}/><text x="18" y="8" text-anchor="middle" font-family="Dela Gothic One" font-size="50" fill="#000" fill-opacity=".5">₽</text>`;
    case 'fifty': return `<circle r="56" ${F}/><path d="M0 -56 A56 56 0 0 0 0 56 Z" fill="#000" opacity=".75"/><circle r="56" fill="none" stroke="${c}" stroke-width="6"/>`;
    case 'noir': return `<circle r="56" fill="#fff"/><path d="M0 -56 A56 56 0 0 0 0 56 A28 28 0 0 0 0 0 A28 28 0 0 1 0 -56Z" fill="#0b0b0d"/><circle cy="-28" r="9" fill="#0b0b0d"/><circle cy="28" r="9" fill="#fff"/>`;
    case 'moon': return `<path d="M18 -56 A58 58 0 1 0 54 30 A46 46 0 1 1 18 -56 Z" ${F}/><polygon points="${star(4, 16, 5)}" transform="translate(34 -18)" ${F}/>`;
    case 'fire': return `<path d="M0 -60 C 26 -30 48 -12 44 18 C 40 46 18 60 0 60 C -24 60 -46 42 -44 14 C -42 -8 -24 -18 -18 -40 C -6 -26 -2 -16 2 -6 C 10 -22 8 -42 0 -60 Z" ${F}/><path d="M0 8 C 12 20 16 30 12 40 C 8 50 -8 50 -12 40 C -16 30 -8 20 0 8Z" fill="#000" opacity=".35"/>`;
    case 'seal': return `<circle r="56" fill="none" stroke="${c}" stroke-width="9"/><circle r="40" ${F}/><polygon points="${star(5, 30, 13)}" fill="#000" opacity=".5"/>${Array.from({length: 24}, (_, i) => `<rect x="-3" y="-62" width="6" height="9" ${F} transform="rotate(${i * 15})"/>`).join('')}`;
    case 'bio': return `<g ${F}>${[0, 120, 240].map((a) => `<path transform="rotate(${a})" d="M0 -18 C -14 -26 -20 -44 -10 -58 C -30 -50 -38 -28 -26 -10 Z M0 -18 C 14 -26 20 -44 10 -58 C 30 -50 38 -28 26 -10 Z"/>`).join('')}</g><circle r="14" fill="none" stroke="${c}" stroke-width="7"/><circle r="40" fill="none" stroke="${c}" stroke-width="7" stroke-dasharray="26 16" transform="rotate(-30)"/>`;
    case 'stamp': return `<g transform="rotate(-14)"><rect x="-58" y="-24" width="116" height="48" rx="5" fill="none" stroke="${c}" stroke-width="6"/><text y="9" text-anchor="middle" font-family="Dela Gothic One" font-size="23" ${F}>ИЗЪЯТО</text></g><path d="M-40 34 H40" stroke="${c}" stroke-width="5" stroke-linecap="round" opacity=".6"/>`;
    case 'box': return `<path d="M-54 -26 L0 -52 L54 -26 L54 32 L0 58 L-54 32 Z" ${F}/><path d="M-54 -26 L0 0 L54 -26 M0 0 V58" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="6"/><path d="M-27 -39 L27 -13" stroke="#000" stroke-opacity=".3" stroke-width="12"/>`;
    case 'kiosk': return `<rect x="-50" y="-6" width="100" height="58" rx="4" ${F}/><path d="M-60 -10 L-50 -46 H50 L60 -10 Z" ${F}/>${[-45, -15, 15, 45].map((x) => `<path d="M${x - 15} -10 a15 14 0 0 0 30 0" fill="#000" opacity=".35"/>`).join('')}<rect x="-30" y="10" width="60" height="28" fill="#000" opacity=".45"/><text x="0" y="33" text-anchor="middle" font-family="Tektur" font-weight="800" font-size="22" ${F}>24</text>`;
    case 'back': return `<path d="M-30 -36 H22 A36 36 0 0 1 22 36 H-36" ${S(14)}/><path d="M-12 -62 L-42 -36 L-12 -10" ${S(14)}/>`;
    case 'counter': return `<rect x="-66" y="-34" width="132" height="68" rx="8" fill="#000" opacity=".55"/><text y="18" text-anchor="middle" font-family="Tektur" font-weight="800" font-size="50" letter-spacing="4" ${F}>0000</text>`;
    case 'shells': return [-36, 0, 36].map((x) => `<rect x="${x - 13}" y="-52" width="26" height="80" rx="9" ${F}/><rect x="${x - 15}" y="26" width="30" height="24" rx="3" fill="#d9a441"/>`).join('');
    case 'bullets': return [-34, 0, 34].map((x) => `<path d="M${x - 11} 52 V-18 C ${x - 11} -40 ${x} -56 ${x} -56 C ${x} -56 ${x + 11} -40 ${x + 11} -18 V52 Z" ${F}/><rect x="${x - 12}" y="22" width="24" height="30" rx="2" fill="#d9a441"/>`).join('');
    case 'bullet': return `<path d="M-16 56 V-14 C -16 -44 0 -62 0 -62 C 0 -62 16 -44 16 -14 V56 Z" ${F}/><rect x="-18" y="14" width="36" height="42" rx="3" fill="#d9a441"/>`;
    case 'wings': return `<path d="M0 -10 C -20 -40 -50 -50 -66 -42 C -52 -34 -44 -26 -40 -16 C -52 -20 -60 -16 -66 -10 C -50 -4 -38 4 -30 14 C -40 14 -46 20 -50 26 C -30 26 -12 24 0 40 Z" ${F}/><path d="M0 -10 C 20 -40 50 -50 66 -42 C 52 -34 44 -26 40 -16 C 52 -20 60 -16 66 -10 C 50 -4 38 4 30 14 C 40 14 46 20 50 26 C 30 26 12 24 0 40 Z" ${F}/><polygon points="0,-34 9,-14 0,52 -9,-14" ${F}/>`;
    case 'scope': return `<circle r="46" fill="none" stroke="${c}" stroke-width="9"/><circle r="8" ${F}/><path d="M0 -66 V-22 M0 22 V66 M-66 0 H-22 M22 0 H66" ${S(9)}/>`;
    case 'gear': return `<g ${F}>${Array.from({length: 8}, (_, i) => `<rect x="-11" y="-62" width="22" height="24" rx="3" transform="rotate(${i * 45})"/>`).join('')}<circle r="46"/></g><circle r="18" fill="#000" opacity=".55"/>`;
    case 'gem': return `<polygon points="-56,-16 -30,-46 30,-46 56,-16 0,56" ${F}/><path d="M-56 -16 H56 M-30 -46 L-14 -16 L0 56 L14 -16 L30 -46 M-14 -16 L0 -46 L14 -16" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="4"/><polygon points="-30,-46 -14,-16 -56,-16" fill="#fff" opacity=".35"/>`;
    case 'snow': return `<g ${S(9)}>${[0, 60, 120].map((a) => `<path transform="rotate(${a})" d="M0 -60 V60 M-14 -46 L0 -32 L14 -46 M-14 46 L0 32 L14 46"/>`).join('')}</g>`;
    case 'line': return `<path d="M-62 26 L-22 26 L-6 -34 L14 46 L30 0 L62 0" ${S(12)}/>`;
    case 'bolt': return `<polygon points="12,-62 -38,8 -6,8 -16,62 38,-12 6,-12" ${F}/>`;
    case 'knife': return `<path d="M-64 30 C -20 -6 24 -30 66 -40 C 50 -14 18 12 -20 26 Z" ${F}/><rect x="-74" y="22" width="40" height="20" rx="6" transform="rotate(-28 -54 32)" fill="#000" opacity=".6"/><path d="M-30 18 C 4 0 30 -14 52 -30" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none"/>`;
    case 'chip': return `<circle r="58" ${F}/><circle r="40" fill="#000" opacity=".4"/>${Array.from({length: 8}, (_, i) => `<rect x="-8" y="-58" width="16" height="16" fill="#fff" opacity=".9" transform="rotate(${i * 45})"/>`).join('')}<polygon points="${star(4, 22, 9, 0)}" ${F}/>`;
    case 'glove': return `<g ${F}><rect x="-40" y="-8" width="72" height="62" rx="16"/>${[-34, -14, 6].map((x, i) => `<rect x="${x}" y="${-56 + i * 2}" width="18" height="60" rx="9"/>`).join('')}<rect x="26" y="-44" width="17" height="54" rx="8.5"/><rect x="24" y="-6" width="16" height="44" rx="8" transform="rotate(38 32 16)"/></g><rect x="-44" y="40" width="80" height="16" rx="4" fill="#000" opacity=".4"/>`;
    case 'case': return `<rect x="-62" y="-26" width="124" height="80" rx="10" ${F}/><path d="M-24 -26 V-46 H24 V-26" ${S()}/><rect x="-62" y="4" width="124" height="8" fill="#000" opacity=".4"/><rect x="-10" y="-2" width="20" height="20" rx="3" fill="#000" opacity=".5"/>`;
    case 'paw': return `<g ${F}><ellipse cx="0" cy="24" rx="34" ry="30"/><ellipse cx="-42" cy="-12" rx="13" ry="17" transform="rotate(-20 -42 -12)"/><ellipse cx="-16" cy="-40" rx="13" ry="18"/><ellipse cx="16" cy="-40" rx="13" ry="18"/><ellipse cx="42" cy="-12" rx="13" ry="17" transform="rotate(20 42 -12)"/></g>`;
    default: return `<polygon points="${star(5, 58, 24)}" ${F}/>`;
  }
}

/* ---------- узоры шильдика (в координатах шильдика) ---------- */
function pattern(k, ac, w, h, R) {
  const o = [];
  if (k === 'hazard') for (let x = -h; x < w + h; x += 56) o.push(`<polygon points="${x},0 ${x + 28},0 ${x + 28 + h},${h} ${x + h},${h}" fill="${ac}" opacity=".22"/>`);
  if (k === 'tape') { o.push(`<rect x="0" y="${h * 0.38}" width="${w}" height="${h * 0.24}" fill="#c9a35a" opacity=".5"/>`); o.push(`<rect x="${w * 0.62}" y="0" width="${h * 0.22}" height="${h}" fill="#c9a35a" opacity=".35"/>`); }
  if (k === 'dots') for (let y = 10; y < h; y += 22) for (let x = 10 + ((y / 22) % 2) * 11; x < w; x += 22) o.push(`<circle cx="${x}" cy="${y}" r="${2 + 3.4 * (x / w)}" fill="${ac}" opacity=".22"/>`);
  if (k === 'grid') { for (let x = 0; x < w; x += 32) o.push(`<path d="M${x} 0V${h}" stroke="${ac}" stroke-opacity=".16" stroke-width="2"/>`); for (let y = 0; y < h; y += 32) o.push(`<path d="M0 ${y}H${w}" stroke="${ac}" stroke-opacity=".16" stroke-width="2"/>`); }
  if (k === 'hex') { const r = 26, dx = r * 1.732; for (let y = 0, j = 0; y < h + r; y += r * 1.5, j++) for (let x = (j % 2) * dx / 2; x < w + r; x += dx) o.push(`<polygon points="${Array.from({length: 6}, (_, i) => { const a = (i * 60 + 30) * Math.PI / 180; return `${(x + r * 0.9 * Math.cos(a)).toFixed(1)},${(y + r * 0.9 * Math.sin(a)).toFixed(1)}`; }).join(' ')}" fill="none" stroke="${ac}" stroke-opacity=".2" stroke-width="2.5"/>`); }
  if (k === 'chevron') for (let x = -60; x < w + 60; x += 46) o.push(`<path d="M${x} 0 L${x + 40} ${h / 2} L${x} ${h}" fill="none" stroke="${ac}" stroke-opacity=".18" stroke-width="12"/>`);
  if (k === 'waves') for (let y = 12; y < h; y += 26) o.push(`<path d="M0 ${y} ${Array.from({length: Math.ceil(w / 60)}, (_, i) => `Q ${i * 60 + 15} ${y - 12} ${i * 60 + 30} ${y} T ${i * 60 + 60} ${y}`).join(' ')}" fill="none" stroke="${ac}" stroke-opacity=".2" stroke-width="4"/>`);
  if (k === 'stars') for (let i = 0; i < 70; i++) o.push(`<circle cx="${(R() * w).toFixed(1)}" cy="${(R() * h).toFixed(1)}" r="${(0.8 + R() * 2.6).toFixed(1)}" fill="#fff" opacity="${(0.15 + R() * 0.5).toFixed(2)}"/>`);
  if (k === 'rays') for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.push(`<path d="M150 ${h / 2} L${150 + Math.cos(a) * 900} ${h / 2 + Math.sin(a) * 900} L${150 + Math.cos(a + 0.09) * 900} ${h / 2 + Math.sin(a + 0.09) * 900}Z" fill="${ac}" opacity=".13"/>`); }
  if (k === 'split') o.push(`<polygon points="${w * 0.42},0 ${w},0 ${w},${h} ${w * 0.3},${h}" fill="#fff" opacity=".09"/>`);
  if (k === 'stencil') for (let i = 0; i < 5; i++) o.push(`<text x="${(R() * w * 0.8).toFixed(0)}" y="${(40 + R() * (h - 60)).toFixed(0)}" font-family="Tektur" font-weight="800" font-size="${(26 + R() * 30).toFixed(0)}" fill="${ac}" opacity=".12">${['CARGO', 'NO 451', 'FRAGILE', 'KONTRA', '7.62', 'MIL-SPEC'][i % 6]}</text>`);
  if (k === 'cracks') for (let i = 0; i < 9; i++) { let x = R() * w, y = R() * h, d = `M${x.toFixed(0)} ${y.toFixed(0)}`; for (let s = 0; s < 7; s++) { x += (R() - 0.5) * 70; y += (R() - 0.3) * 40; d += ` L${x.toFixed(0)} ${y.toFixed(0)}`; } o.push(`<path d="${d}" fill="none" stroke="${ac}" stroke-opacity=".24" stroke-width="${(1.5 + R() * 2).toFixed(1)}"/>`); }
  if (k === 'carbon') for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) o.push(`<rect x="${x}" y="${y}" width="6" height="12" fill="#fff" opacity="${((x / 12 + y / 12) % 2 ? 0.035 : 0.07)}"/>`);
  if (k === 'diamonds') for (let y = 0, j = 0; y < h + 40; y += 40, j++) for (let x = (j % 2) * 30; x < w + 40; x += 60) o.push(`<polygon points="${x},${y - 18} ${x + 14},${y} ${x},${y + 18} ${x - 14},${y}" fill="${ac}" opacity=".15"/>`);
  return o.join('');
}

/* ---------- топ-скины кейса ---------- */
const SK = new Map(CAT.skins.map((s) => [s.i, s]));
function topSkins(c, n) {
  const best = new Map();
  for (const id of c.items || []) {
    const [base, wear] = id.split('.');
    const s = SK.get(base);
    if (!s || !fs.existsSync(path.join(IMG, base + '.png'))) continue;
    const p = Math.max(...s.v.map((v) => v[2]));
    if (!best.has(base) || best.get(base).p < p) best.set(base, {base, p, r: s.r, w: s.w});
  }
  const list = [...best.values()].sort((a, b) => b.p - a.p);
  const out = [];
  for (const x of list) { if (out.length >= n) break; if (out.some((o) => o.w === x.w) && list.length > n * 2) continue; out.push(x); }
  for (const x of list) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
  return out;
}
const b64 = async (base, w) => 'data:image/png;base64,' + (await sharp(path.join(IMG, base + '.png')).resize({width: w}).png({compressionLevel: 6}).toBuffer()).toString('base64');

/* ---------- сборка SVG ---------- */
async function caseSvg(c) {
  const t = T[c.id];
  const R = rng(c.id);
  const ac = c.accent || '#ff5a1f';
  const [sa, sb] = SHELL[t.shell] || SHELL.steel;
  const goldM = t.metal === 'gold';
  const m1 = goldM ? '#fff1b8' : '#eef1f5', m2 = goldM ? '#d29a1c' : '#9aa3ae', m3 = goldM ? '#6b4100' : '#3d434c';
  const x0 = 170, x1 = 1070, y0 = 486, y1 = 872, r = 36;
  const front = `M${x0} ${y0} H${x1} V${y1 - r} Q${x1} ${y1} ${x1 - r} ${y1} H${x0 + r} Q${x0} ${y1} ${x0} ${y1 - r} Z`;
  const top = `M${x0} ${y0} L${x0 + 66} ${y0 - 76} H${x1 - 66} L${x1} ${y0} Z`;
  const px = 262, py = 556, pw = 716, ph = 246; // шильдик
  const skins = topSkins(c, 3);
  const L = skins.length;
  // раскладка скинов веером за кейсом: центр крупнее
  const slots = L >= 3 ? [{x: 360, y: 300, w: 450, rot: 20}, {x: 880, y: 300, w: 450, rot: -20, flip: true}, {x: 620, y: 268, w: 610, rot: -6}]
    : L === 2 ? [{x: 430, y: 292, w: 540, rot: 14}, {x: 820, y: 280, w: 560, rot: -10, flip: true}] : [{x: 620, y: 270, w: 650, rot: -7}];
  const order = L >= 3 ? [skins[1], skins[2], skins[0]] : L === 2 ? [skins[1], skins[0]] : skins;
  const imgs = await Promise.all(order.map((s, i) => b64(s.base, Math.round(slots[i].w))));
  // сначала подсветки всех скинов, потом сами скины — чтобы свечение центрального не «гасило» боковые
  const tf = (q) => `translate(${q.x} ${q.y}) rotate(${q.rot})${q.flip ? ' scale(-1 1)' : ''}`;
  const skinEls = order.map((s, i) => { const q = slots[i]; return `<g transform="${tf(q)}"><ellipse rx="${q.w * 0.4}" ry="${q.w * 0.2}" fill="${RAR[s.r] || ac}" opacity=".34" filter="url(#bl40)"/></g>`; }).join('')
    + order.map((s, i) => { const q = slots[i], h = q.w * 0.75; return `<g transform="${tf(q)}"><image href="${imgs[i]}" x="${-q.w / 2}" y="${-h / 2}" width="${q.w}" height="${h}" filter="url(#skSh)"/></g>`; }).join('');
  const name = c.name.toUpperCase();
  // название в 1–2 строки: перенос по пробелу ближе к середине
  let lines = [name];
  if (name.length > 10 && name.includes(' ')) {
    const sp = [...name].map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0).sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
    lines = [name.slice(0, sp), name.slice(sp + 1)];
  }
  const longest = Math.max(...lines.map((l) => l.length));
  const fsz = Math.min(lines.length > 1 ? 50 : 60, Math.floor(400 / (longest * 0.9)));
  const blockH = lines.length * fsz * 1.02 + 34 + 34;
  const ty = (ph - blockH) / 2 + fsz * 0.86;
  const no = String(Object.keys(T).indexOf(c.id) + 1).padStart(2, '0');
  const bars = Array.from({length: 30}, (_, i) => { const w = 2 + Math.floor(R() * 5); return `<rect x="${i * 8.6}" y="0" width="${w}" height="${i % 7 ? 20 : 26}" fill="#fff" opacity=".28"/>`; }).join('');
  const scratches = Array.from({length: 16}, () => { const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), l = 20 + R() * 70, a = (R() - 0.5) * 0.8; return `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${(Math.cos(a) * l).toFixed(0)} ${(Math.sin(a) * l).toFixed(0)}" stroke="#fff" stroke-opacity="${(0.04 + R() * 0.08).toFixed(2)}" stroke-width="${(1 + R() * 1.5).toFixed(1)}"/>`; }).join('');
  const sparks = Array.from({length: 7}, () => { const x = 160 + R() * 920, y = 70 + R() * 330, s = 6 + R() * 12; return `<path d="M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z" fill="${R() > 0.5 ? '#fff' : lit(ac, 0.4)}" opacity="${(0.55 + R() * 0.4).toFixed(2)}"/>`; }).join('');
  const latch = (cx) => `<g transform="translate(${cx} ${y0 - 6})">
      <rect x="-58" y="-16" width="116" height="92" rx="14" fill="#000" opacity=".45" filter="url(#bl6)"/>
      <rect x="-54" y="-20" width="108" height="88" rx="12" fill="url(#metal)"/>
      <rect x="-54" y="-20" width="108" height="88" rx="12" fill="none" stroke="${m3}" stroke-width="3"/>
      <rect x="-30" y="2" width="60" height="40" rx="7" fill="${drk(sb, 0.55)}"/>
      <rect x="-30" y="2" width="60" height="9" rx="4" fill="#000" opacity=".5"/>
      <circle cx="-40" cy="54" r="6" fill="${m3}"/><circle cx="40" cy="54" r="6" fill="${m3}"/>
      <path d="M-46 -12 H46" stroke="#fff" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>
    </g>`;
  const corner = (x, y, sx, sy) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path d="M-6 -6 H74 V22 H22 V74 H-6 Z" fill="url(#metal)" stroke="${m3}" stroke-width="3"/><circle cx="10" cy="10" r="6" fill="${m3}"/></g>`;
  const bg = t.shell === 'white' ? '#1a1d22' : '#0c0d10';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lit(sa, 0.06)}"/><stop offset=".55" stop-color="${sa}"/><stop offset="1" stop-color="${sb}"/></linearGradient>
    <linearGradient id="topf" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${lit(sa, 0.28)}"/><stop offset="1" stop-color="${drk(sa, 0.2)}"/></linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m1}"/><stop offset=".45" stop-color="${m2}"/><stop offset=".5" stop-color="${drk(m2, 0.12)}"/><stop offset="1" stop-color="${m3}"/></linearGradient>
    <linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(bg, ac, 0.1)}"/><stop offset="1" stop-color="${bg}"/></linearGradient>
    <linearGradient id="emb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lit(ac, 0.35)}"/><stop offset=".6" stop-color="${ac}"/><stop offset="1" stop-color="${drk(ac, 0.45)}"/></linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${ac}" stop-opacity=".55"/><stop offset=".55" stop-color="${ac}" stop-opacity=".16"/><stop offset="1" stop-color="${ac}" stop-opacity="0"/></radialGradient>
    <filter id="bl40" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
    <filter id="bl6" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="bl20" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="20"/></filter>
    <filter id="skSh" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="10"/><feOffset dy="16"/><feComponentTransfer><feFuncA type="linear" slope=".7"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0"/></filter>
    <filter id="embSh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="5"/><feOffset dy="5"/><feComponentTransfer><feFuncA type="linear" slope=".8"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <clipPath id="fc"><path d="${front}"/></clipPath>
    <clipPath id="pc"><rect x="0" y="0" width="${pw}" height="${ph}" rx="16"/></clipPath>
  </defs>
  <ellipse cx="620" cy="330" rx="560" ry="300" fill="url(#glow)"/>
  <path d="M620 520 L180 -40 H1060 Z" fill="${lit(ac, 0.35)}" opacity=".10" filter="url(#bl40)"/>
  ${skinEls}
  ${sparks}
  <ellipse cx="620" cy="${y1 + 22}" rx="500" ry="34" fill="#000" opacity=".7" filter="url(#bl20)"/>
  <rect x="${x0 + 84}" y="${y1 - 8}" width="120" height="26" rx="6" fill="${drk(sb, 0.6)}"/><rect x="${x1 - 204}" y="${y1 - 8}" width="120" height="26" rx="6" fill="${drk(sb, 0.6)}"/>
  <path d="${top}" fill="url(#topf)" stroke="url(#topf)" stroke-width="10" stroke-linejoin="round"/>
  <path d="M${x0 + 40} ${y0 - 22} H${x1 - 40}" stroke="#000" stroke-opacity=".25" stroke-width="4"/>
  <path d="M${x0 + 56} ${y0 - 52} H${x1 - 56}" stroke="#fff" stroke-opacity=".12" stroke-width="3"/>
  <g>
    <rect x="498" y="${y0 - 44}" width="54" height="30" rx="8" fill="url(#metal)"/><rect x="688" y="${y0 - 44}" width="54" height="30" rx="8" fill="url(#metal)"/>
    <path d="M525 ${y0 - 34} C 525 ${y0 - 110} 545 ${y0 - 120} 620 ${y0 - 120} C 695 ${y0 - 120} 715 ${y0 - 110} 715 ${y0 - 34}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="34" stroke-linecap="round" transform="translate(0 8)" filter="url(#bl6)"/>
    <path d="M525 ${y0 - 34} C 525 ${y0 - 110} 545 ${y0 - 120} 620 ${y0 - 120} C 695 ${y0 - 120} 715 ${y0 - 110} 715 ${y0 - 34}" fill="none" stroke="${drk(sb, 0.45)}" stroke-width="30" stroke-linecap="round"/>
    <path d="M533 ${y0 - 40} C 533 ${y0 - 104} 550 ${y0 - 112} 620 ${y0 - 112} C 690 ${y0 - 112} 707 ${y0 - 104} 707 ${y0 - 40}" fill="none" stroke="${lit(sa, 0.25)}" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>
  </g>
  <path d="${front}" fill="url(#shell)"/>
  <g clip-path="url(#fc)">
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="46" fill="${lit(sa, 0.1)}"/>
    <rect x="${x0}" y="${y0 + 46}" width="${x1 - x0}" height="5" fill="#000" opacity=".35"/>
    <rect x="${x0}" y="${y1 - 50}" width="${x1 - x0}" height="50" fill="${drk(sb, 0.25)}"/>
    <rect x="${x0}" y="${y1 - 52}" width="${x1 - x0}" height="3" fill="#fff" opacity=".12"/>
    ${[0, 1, 2].map((i) => `<rect x="${x0 + 24 + i * 16}" y="${y0 + 70}" width="7" height="${y1 - y0 - 140}" rx="3" fill="#000" opacity=".3"/><rect x="${x1 - 31 - i * 16}" y="${y0 + 70}" width="7" height="${y1 - y0 - 140}" rx="3" fill="#000" opacity=".3"/>`).join('')}
    ${scratches}
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" filter="url(#noise)" opacity=".07"/>
  </g>
  <g transform="translate(${px} ${py})">
    <rect x="-8" y="-8" width="${pw + 16}" height="${ph + 16}" rx="22" fill="#000" opacity=".45"/>
    <rect x="0" y="0" width="${pw}" height="${ph}" rx="16" fill="url(#plate)"/>
    <g clip-path="url(#pc)">${pattern(t.pat, ac, pw, ph, R)}
      <rect x="0" y="0" width="${pw}" height="${ph * 0.45}" fill="#fff" opacity=".04"/></g>
    <rect x="1.5" y="1.5" width="${pw - 3}" height="${ph - 3}" rx="15" fill="none" stroke="${ac}" stroke-width="3" stroke-opacity=".85"/>
    <g transform="translate(140 ${ph / 2})" filter="url(#embSh)">
      <polygon points="${Array.from({length: 6}, (_, i) => { const a = (i * 60 - 90) * Math.PI / 180; return `${(104 * Math.cos(a)).toFixed(1)},${(104 * Math.sin(a)).toFixed(1)}`; }).join(' ')}" fill="url(#metal)"/>
      <polygon points="${Array.from({length: 6}, (_, i) => { const a = (i * 60 - 90) * Math.PI / 180; return `${(92 * Math.cos(a)).toFixed(1)},${(92 * Math.sin(a)).toFixed(1)}`; }).join(' ')}" fill="url(#emb)"/>
      <polygon points="${Array.from({length: 6}, (_, i) => { const a = (i * 60 - 90) * Math.PI / 180; return `${(78 * Math.cos(a)).toFixed(1)},${(78 * Math.sin(a)).toFixed(1)}`; }).join(' ')}" fill="${drk(ac, 0.72)}"/>
      <g transform="scale(1.02)">${glyph(t.glyph, lit(ac, 0.2))}</g>
      <path d="M-70 -34 L0 -74 L70 -34" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
    </g>
    ${lines.map((l, i) => `<text x="276" y="${(ty + i * fsz * 1.02).toFixed(0)}" font-family="Dela Gothic One" font-size="${fsz}" fill="#fff" letter-spacing="1">${l}</text>`).join('')}
    <text x="278" y="${(ty + (lines.length - 1) * fsz * 1.02 + 40).toFixed(0)}" font-family="Tektur" font-weight="700" font-size="24" fill="${lit(ac, 0.15)}" letter-spacing="5">${t.tag.replace(/&/g, '&amp;')}</text>
    <g transform="translate(278 ${(ty + (lines.length - 1) * fsz * 1.02 + 58).toFixed(0)})">${bars}</g>
    <text x="${pw - 26}" y="${ph - 24}" text-anchor="end" font-family="Tektur" font-weight="800" font-size="22" fill="#fff" opacity=".35" letter-spacing="4">KONTRA · №${no}</text>
  </g>
  <path d="${front}" fill="url(#gloss)"/>
  <path d="M${x0 + 4} ${y0 + 1.5} H${x1 - 4}" stroke="#fff" stroke-opacity=".45" stroke-width="3"/>
  ${corner(x0, y0, 1, 1)}${corner(x1, y0, -1, 1)}${corner(x0, y1, 1, -1)}${corner(x1, y1, -1, -1)}
  ${latch(338)}${latch(902)}
</svg>`;
}

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const cases = CAT.cases.filter((c) => T[c.id] && (!only.length || only.includes(c.id)));
for (const c of cases) {
  const svg = await caseSvg(c);
  const out = path.join(ROOT, 'public', c.art || `cases/${c.id}.webp`);
  if (args.includes('--svg')) fs.writeFileSync(out.replace(/\.webp$/, '.svg'), svg);
  await sharp(Buffer.from(svg), {density: 72}).webp({quality: 86, alphaQuality: 90, effort: 5}).toFile(out);
  console.log('✓', c.id, '→', path.relative(ROOT, out), (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
