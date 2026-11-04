#!/usr/bin/env node
/*
  KONTRA · обложки баннеров (hero/*.webp) и монета Золотой пломбы (fx/seal.webp) — вектор + реальные рендеры скинов.
  Заменяют старые нейро-картинки. Слева кадр тёмный: там лежит текст слайда.

    node scripts/hero-art.mjs        # всё
    node scripts/hero-art.mjs seal   # одно
*/
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const sharp = (await import(process.env.SHARP_PATH || 'sharp').catch(() => { console.error('Нужен sharp: npm i --no-save sharp'); process.exit(1); })).default;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMG = path.join(ROOT, 'scripts/.cache/img');
const W = 1920, H = 1000;

const rng = (seed) => { let x = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11) || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };
const png = async (file, w) => 'data:image/png;base64,' + (await sharp(file).resize({width: w}).png({compressionLevel: 6}).toBuffer()).toString('base64');
const skin = (id, w) => png(path.join(IMG, id + '.png'), w);
const webp = async (rel, w) => 'data:image/png;base64,' + (await sharp(path.join(ROOT, 'public', rel)).resize({width: w}).png().toBuffer()).toString('base64');

const DEFS = `
  <filter id="b60" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="60"/></filter>
  <filter id="b24" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="24"/></filter>
  <filter id="b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="14"/><feOffset dy="22"/><feComponentTransfer><feFuncA type="linear" slope=".75"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0"/></filter>
  <radialGradient id="vig" cx=".62" cy=".45" r=".75"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>`;
const frame = (inner, bg = '#0b0c10', extraDefs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${DEFS}${extraDefs}</defs>
  <rect width="${W}" height="${H}" fill="${bg}"/>${inner}
  <rect width="${W}" height="${H}" filter="url(#noise)" opacity=".05"/><rect width="${W}" height="${H}" fill="url(#vig)"/></svg>`;
const glow = (x, y, rx, ry, c, o = 0.6) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" opacity="${o}" filter="url(#b60)"/>`;
const rays = (x, y, n, c, o, len = 1400, w = 0.05, rot = 0) => Array.from({length: n}, (_, i) => { const a = (i / n) * Math.PI * 2 + rot; return `<path d="M${x} ${y} L${x + Math.cos(a - w) * len} ${y + Math.sin(a - w) * len} L${x + Math.cos(a + w) * len} ${y + Math.sin(a + w) * len}Z" fill="${c}" opacity="${o}"/>`; }).join('');
const sparks = (R, n, x0, x1, y0, y1, cs) => Array.from({length: n}, () => { const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), r = 1 + R() * 3.2; return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="${cs[Math.floor(R() * cs.length)]}" opacity="${(0.35 + R() * 0.6).toFixed(2)}"/>`; }).join('');
const star4 = (x, y, s, c, o = 0.9) => `<path d="M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z" fill="${c}" opacity="${o}"/>`;
const floor = (c, y = 760) => `<g opacity=".5">${Array.from({length: 22}, (_, i) => `<path d="M${1300 + (i - 11) * 40} ${y} L${1300 + (i - 11) * 260} ${H + 40}" stroke="${c}" stroke-opacity=".16" stroke-width="2"/>`).join('')}${Array.from({length: 7}, (_, i) => { const yy = y + (i * i) * 6 + i * 10; return `<path d="M0 ${yy} H${W}" stroke="${c}" stroke-opacity="${(0.05 + i * 0.03).toFixed(2)}" stroke-width="2"/>`; }).join('')}</g><rect y="${y - 2}" width="${W}" height="3" fill="${c}" opacity=".25" filter="url(#b8)"/>`;
const put = (href, x, y, w, rot = 0, flip = false, f = 'sh') => `<g transform="translate(${x} ${y}) rotate(${rot})${flip ? ' scale(-1 1)' : ''}"><image href="${href}" x="${-w / 2}" y="${-w * 0.375}" width="${w}" height="${w * 0.75}" filter="url(#${f})"/></g>`;

/** Монета пломбы: золото, насечки по краю, звезда, надпись по кругу */
function coin(r, uid = 'c') {
  const notch = Array.from({length: 72}, (_, i) => `<rect x="-3" y="${-r}" width="6" height="${r * 0.07}" fill="#7a4a00" opacity=".55" transform="rotate(${i * 5})"/>`).join('');
  const st = (n, r1, r2) => Array.from({length: n * 2}, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r2 : r1; return `${(q * Math.cos(a)).toFixed(1)},${(q * Math.sin(a)).toFixed(1)}`; }).join(' ');
  return `<defs>
    <radialGradient id="${uid}g" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#fff6c8"/><stop offset=".35" stop-color="#ffd24a"/><stop offset=".75" stop-color="#c98a12"/><stop offset="1" stop-color="#6b4100"/></radialGradient>
    <linearGradient id="${uid}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b0"/><stop offset=".5" stop-color="#b87a0c"/><stop offset="1" stop-color="#5a3500"/></linearGradient>
    <linearGradient id="${uid}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff8d8"/><stop offset="1" stop-color="#c98a12"/></linearGradient>
    <path id="${uid}p" d="M0 ${r * 0.71} A${r * 0.71} ${r * 0.71} 0 1 1 0.1 ${r * 0.71}"/>
  </defs>
  <circle r="${r}" fill="url(#${uid}r)"/>${notch}
  <circle r="${r * 0.9}" fill="url(#${uid}g)"/>
  <circle r="${r * 0.84}" fill="none" stroke="#7a4a00" stroke-opacity=".5" stroke-width="${r * 0.012}"/>
  <circle r="${r * 0.6}" fill="none" stroke="#7a4a00" stroke-opacity=".45" stroke-width="${r * 0.012}"/>
  <text font-family="Dela Gothic One" font-size="${r * 0.13}" fill="#6b4100" fill-opacity=".75" letter-spacing="${r * 0.025}"><textPath href="#${uid}p" startOffset="50%" text-anchor="middle">KONTRA · GOLDEN SEAL · KONTRA · GOLDEN SEAL ·</textPath></text>
  <polygon points="${st(5, r * 0.5, r * 0.21)}" fill="#6b4100" opacity=".35" transform="translate(${r * 0.02} ${r * 0.03})"/>
  <polygon points="${st(5, r * 0.5, r * 0.21)}" fill="url(#${uid}s)"/>
  <polygon points="${st(5, r * 0.5, r * 0.21)}" fill="none" stroke="#7a4a00" stroke-opacity=".55" stroke-width="${r * 0.012}"/>
  <path d="M${-r * 0.62} ${-r * 0.5} A${r * 0.8} ${r * 0.8} 0 0 1 ${r * 0.5} ${-r * 0.66}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${r * 0.03}" stroke-linecap="round"/>`;
}

const ART = {
  async seal() {
    const R = rng('seal');
    const [k1, k2] = await Promise.all([skin('karambit-fade', 640), skin('butterfly-knife-doppler-sapphire', 640)]);
    return frame(`${glow(1330, 470, 620, 420, '#ffb000', 0.55)}${rays(1330, 470, 28, '#ffd24a', 0.06, 1500, 0.04)}
      ${put(k1, 1060, 560, 640, 28)}${put(k2, 1610, 560, 640, -28, true)}
      <ellipse cx="1330" cy="860" rx="420" ry="40" fill="#000" opacity=".7" filter="url(#b24)"/>
      <g transform="translate(1330 470) rotate(-8)" filter="url(#sh)">${coin(300, 's')}</g>
      ${sparks(R, 90, 700, 1900, 60, 940, ['#ffd24a', '#fff4cf', '#ff9a1a'])}${star4(1080, 220, 26, '#fff')}${star4(1640, 300, 18, '#ffe9a0')}${star4(1520, 760, 14, '#fff')}`, '#0d0b07');
  },
  async battles() {
    const R = rng('battles');
    const [a, b] = await Promise.all([skin('ak-47-fire-serpent', 820), skin('m4a1-s-printstream', 820)]);
    return frame(`<polygon points="760,0 1420,0 1180,1000 520,1000" fill="#ff4651" opacity=".07"/>${glow(1000, 420, 520, 380, '#ff3040', 0.5)}${glow(1650, 560, 520, 380, '#2a7bff', 0.5)}
      <path d="M1290 -20 L1380 360 L1300 380 L1420 1020" fill="none" stroke="#fff" stroke-width="10" opacity=".85" filter="url(#b8)"/><path d="M1290 -20 L1380 360 L1300 380 L1420 1020" fill="none" stroke="#fff" stroke-width="4"/>
      ${floor('#ff8a8f', 800)}
      ${put(a, 1000, 470, 760, -12, true)}${put(b, 1580, 560, 720, 12)}
      <text x="1300" y="580" text-anchor="middle" font-family="Dela Gothic One" font-size="210" fill="#000" opacity=".55" filter="url(#b8)">VS</text>
      <text x="1290" y="565" text-anchor="middle" font-family="Dela Gothic One" font-size="210" fill="#fff" stroke="#ff4651" stroke-width="6" paint-order="stroke">VS</text>
      ${sparks(R, 80, 760, 1900, 40, 960, ['#ff8a8f', '#ffffff', '#7fb2ff'])}`, '#0a0b0f');
  },
  async upgrade() {
    const R = rng('upgrade');
    const [lo, hi] = await Promise.all([skin('p250-sand-dune', 360), skin('awp-gungnir', 640)]);
    const cx = 1420, cy = 480, r = 330;
    const ticks = Array.from({length: 120}, (_, i) => `<rect x="-2" y="${-r - 26}" width="4" height="${i % 10 ? 14 : 30}" fill="#fff" opacity="${i % 10 ? 0.25 : 0.6}" transform="rotate(${i * 3})"/>`).join('');
    const arc = (a0, a1, rr) => { const p = (a) => `${(Math.cos((a - 90) * Math.PI / 180) * rr).toFixed(1)} ${(Math.sin((a - 90) * Math.PI / 180) * rr).toFixed(1)}`; return `M${p(a0)} A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`; };
    return frame(`${glow(cx, cy, 560, 440, '#3be38b', 0.28)}${glow(cx + 60, cy - 40, 360, 300, '#ffc233', 0.22)}
      <g transform="translate(${cx} ${cy})">
        <circle r="${r + 60}" fill="none" stroke="#fff" stroke-opacity=".06" stroke-width="2"/>
        ${ticks}
        <circle r="${r}" fill="#0f1116" stroke="#2b2f3a" stroke-width="28"/>
        <path d="${arc(-30, 96, r)}" fill="none" stroke="#3be38b" stroke-width="28" stroke-linecap="round"/>
        <path d="${arc(-30, 96, r)}" fill="none" stroke="#3be38b" stroke-width="40" opacity=".5" filter="url(#b24)"/>
        <circle r="${r - 52}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2" stroke-dasharray="4 10"/>
        <polygon points="0,${-r - 58} -26,${-r - 104} 26,${-r - 104}" fill="#ff5a1f"/>
        <text y="${r - 92}" text-anchor="middle" font-family="Tektur" font-weight="800" font-size="56" fill="#3be38b" letter-spacing="2">35.0%</text>
      </g>
      ${put(hi, cx, cy - 20, 600, -10)}
      ${put(lo, 860, 640, 340, 8)}
      <path d="M1000 600 C 1060 560 1080 540 1100 520" fill="none" stroke="#ffc233" stroke-width="10" stroke-linecap="round" stroke-dasharray="2 22"/><polygon points="1112,500 1086,536 1124,538" fill="#ffc233"/>
      <text x="860" y="790" text-anchor="middle" font-family="Tektur" font-weight="800" font-size="44" fill="#ffc233" letter-spacing="3">×20</text>
      ${sparks(R, 60, 760, 1900, 60, 940, ['#3be38b', '#ffffff', '#ffc233'])}`, '#090b0c');
  },
  async 'rare-red'() {
    const R = rng('red');
    const a = await skin('awp-asiimov', 1000);
    return frame(`${glow(1330, 480, 700, 460, '#ff2030', 0.55)}${rays(1330, 480, 36, '#ff4651', 0.07, 1600, 0.035, 0.1)}
      ${[220, 330, 450].map((rr, i) => `<circle cx="1330" cy="480" r="${rr}" fill="none" stroke="#ff8a8f" stroke-opacity="${0.35 - i * 0.09}" stroke-width="${6 - i * 1.5}"/>`).join('')}
      ${floor('#ff4651', 800)}
      <ellipse cx="1330" cy="830" rx="460" ry="36" fill="#000" opacity=".7" filter="url(#b24)"/>
      ${put(a, 1330, 470, 1000, -8)}
      ${sparks(R, 110, 700, 1900, 40, 960, ['#ff4651', '#ffb3b7', '#ffffff'])}${star4(1050, 260, 22, '#fff')}${star4(1700, 360, 16, '#ffd0d3')}`, '#0e0708');
  },
  async 'rare-gold'() {
    const R = rng('gold');
    const k = await skin('karambit-doppler-ruby', 860);
    const g = await skin('sport-gloves-vice', 620);
    return frame(`${glow(1330, 470, 700, 460, '#ffb000', 0.55)}${rays(1330, 470, 40, '#ffd24a', 0.075, 1600, 0.03)}
      ${[200, 310, 430].map((rr, i) => `<circle cx="1330" cy="470" r="${rr}" fill="none" stroke="#ffe9a0" stroke-opacity="${0.4 - i * 0.1}" stroke-width="${6 - i * 1.5}"/>`).join('')}
      <ellipse cx="1330" cy="840" rx="460" ry="36" fill="#000" opacity=".7" filter="url(#b24)"/>
      ${put(g, 1570, 590, 540, -14)}${put(k, 1240, 470, 860, -14)}
      <text x="1330" y="210" text-anchor="middle" font-family="Dela Gothic One" font-size="120" fill="#ffd24a" opacity=".9">★</text>
      ${sparks(R, 130, 700, 1900, 30, 960, ['#ffd24a', '#fff4cf', '#ff9a1a'])}${star4(1020, 300, 26, '#fff')}${star4(1760, 260, 18, '#fff4cf')}`, '#0d0a05');
  },
  async port() {
    const R = rng('port');
    const ids = ['night', 'gloves', 'heavy'];
    const imgs = await Promise.all(ids.map((i) => webp(`cases/${i}.webp`, 760)));
    const pos = [{x: 960, w: 540, y: 540}, {x: 1660, w: 540, y: 540}, {x: 1310, w: 720, y: 490}];
    const fade = `<radialGradient id="pf" cx=".5" cy=".56" r=".52"><stop offset=".62" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="pm" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#pf)"/></mask>`;
    return frame(`${glow(1310, 430, 820, 380, '#ff5a1f', 0.32)}${glow(1700, 300, 400, 300, '#2a7bff', 0.18)}
      ${floor('#ff8a3d', 720)}
      ${pos.map((p, i) => { const h = p.w * 0.771; const im = `<image href="${imgs[i]}" x="${p.x - p.w / 2}" y="${p.y - h / 2}" width="${p.w}" height="${h}" mask="url(#pm)"/>`; return `${im}<g opacity=".16" transform="translate(0 ${2 * (p.y + h * 0.36)}) scale(1 -1)">${im}</g>`; }).join('')}
      <rect x="0" y="${H - 220}" width="${W}" height="220" fill="#0b0c10" opacity=".7" filter="url(#b24)"/>
      ${sparks(R, 70, 600, 1900, 40, 700, ['#ff8a3d', '#ffffff', '#ffc233'])}`, '#0a0b0e', fade);
  },
};

async function sealCoin() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="-320 -320 640 640"><defs>${DEFS}</defs><g filter="url(#sh)">${coin(270, 'x')}</g></svg>`;
  await sharp(Buffer.from(svg)).webp({quality: 90, alphaQuality: 95}).toFile(path.join(ROOT, 'public/fx/seal.webp'));
  console.log('✓ fx/seal.webp');
}

const only = process.argv.slice(2);
for (const [k, fn] of Object.entries(ART)) {
  if (only.length && !only.includes(k)) continue;
  const svg = await fn();
  const out = path.join(ROOT, 'public/hero', k + '.webp');
  await sharp(Buffer.from(svg)).webp({quality: 84, effort: 5}).toFile(out);
  console.log('✓ hero/' + k + '.webp', (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
if (!only.length || only.includes('coin')) await sealCoin();
