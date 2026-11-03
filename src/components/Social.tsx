import React, {useId} from 'react';
import {Link} from 'react-router-dom';
import clsx from 'clsx';
import {I} from './Icons';
import {BADGES, COVERS, FRAMES, TIER_NAME, type BadgeDef} from '../lib/rules';

/* Общие элементы профилей: многослойные значки, рамки аватара, обложки, карточка игрока */

const METAL: Record<number, [string, string, string]> = {
  1: ['#ffd2a8', '#c7773a', '#5a2c10'],
  2: ['#ffffff', '#b9c3d1', '#4c5564'],
  3: ['#fff4b8', '#ffc233', '#7a4a00'],
};
const hex = (cx: number, cy: number, r: number, rot = 0) =>
  Array.from({length: 6}, (_, i) => { const a = ((i * 60 + rot) * Math.PI) / 180; return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`; }).join(' ');
const star = (n: number, r1: number, r2: number) =>
  Array.from({length: n * 2}, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? r2 : r1; return `${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}`; }).join(' ');

/**
 * Значок из 6 слоёв: лучи (золото/особый) → металлическая оправа (форма зависит от уровня) → насечки →
 * эмалевая пластина цвета значка → иконка → блик. Уровень 0 — «силуэт» неполученного значка.
 */
export function Badge({id, tier, size = 56, className, title}: {id: string; tier: number; size?: number; className?: string; title?: string}) {
  const uid = useId().replace(/:/g, '');
  const b = BADGES.find((x) => x.id === id);
  if (!b) return null;
  const Ico = (I as any)[b.icon] || I.star;
  const t = Math.max(0, Math.min(4, tier));
  const m = t === 4 ? [lighten(b.hue), b.hue, '#1a0f05'] : METAL[t] || ['#3a3f4b', '#262a33', '#15171c'];
  return (
    <span className={clsx('bdg', 't' + t, className)} style={{width: size, height: size, '--h': b.hue} as any} title={title ?? `${b.name}${t ? ' · ' + TIER_NAME[t] : ''} — ${b.desc}`}>
      <svg viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id={uid + 'm'} x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor={m[0]} /><stop offset=".55" stopColor={m[1]} /><stop offset="1" stopColor={m[2]} /></linearGradient>
          <radialGradient id={uid + 'e'} cx=".5" cy=".35" r=".7"><stop offset="0" stopColor={t ? b.hue : '#2a2e37'} stopOpacity={t ? 0.95 : 1} /><stop offset="1" stopColor="#0b0c10" /></radialGradient>
          <linearGradient id={uid + 'g'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        {t >= 3 && <polygon className="bdg-rays" points={star(t === 4 ? 16 : 12, 31.5, 22)} fill={t === 4 ? b.hue : '#ffc233'} opacity=".35" />}
        {t <= 1 && <polygon points={hex(32, 32, 27, 30)} fill={`url(#${uid}m)`} />}
        {t === 2 && <polygon points="32,4 52,12 58,32 52,52 32,60 12,52 6,32 12,12" fill={`url(#${uid}m)`} />}
        {t >= 3 && <polygon points={star(8, 29, 24.5)} fill={`url(#${uid}m)`} />}
        <circle cx="32" cy="32" r="21" fill="none" stroke="#000" strokeOpacity=".35" strokeWidth="1.5" strokeDasharray={t >= 2 ? '1.6 2.4' : 'none'} />
        <polygon points={hex(32, 32, 18.5, 30)} fill={`url(#${uid}e)`} stroke="#000" strokeOpacity=".5" strokeWidth="1" />
        <svg x="21" y="21" width="22" height="22" viewBox="0 0 24 24" color={t ? '#fff' : '#5b6170'}><Ico width="24" height="24" strokeWidth={2} /></svg>
        <path d="M14 22 C 20 10, 44 10, 50 22 L 46 25 C 40 17, 24 17, 18 25 Z" fill={`url(#${uid}g)`} opacity={t ? 0.7 : 0.2} />
        {t > 0 && t < 4 && <g className="bdg-pips">{Array.from({length: t}, (_, i) => <circle key={i} cx={32 + (i - (t - 1) / 2) * 6} cy="57" r="2.2" fill={m[0]} stroke="#000" strokeOpacity=".5" />)}</g>}
      </svg>
    </span>
  );
}
function lighten(h: string) {
  const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, k = (v: number) => Math.round(v + (255 - v) * 0.6);
  return '#' + ((k(r) << 16) | (k(g) << 8) | k(b)).toString(16).padStart(6, '0');
}
export const badgeDef = (id: string): BadgeDef | undefined => BADGES.find((b) => b.id === id);

/** Аватар в рамке. ring — доля опыта до следующего уровня (0–1) */
export function Avatar({src, frame = 'steel', size = 44, lv, ring, online, className, children}: {src: string; frame?: string; size?: number; lv?: number; ring?: number; online?: boolean; className?: string; children?: React.ReactNode}) {
  const f = FRAMES.some((x) => x.id === frame) ? frame : 'steel';
  return (
    <span className={clsx('afr', 'f-' + f, className)} style={{width: size, height: size} as any}>
      <i className="afr-r" />
      {ring !== undefined && <svg viewBox="0 0 100 100" className="afr-xp"><circle cx="50" cy="50" r="47" pathLength={100} /><circle cx="50" cy="50" r="47" pathLength={100} className="p" style={{strokeDasharray: `${Math.max(0, Math.min(1, ring)) * 100} 100`}} /></svg>}
      <span className="afr-img">{src ? <img src={src} alt="" /> : null}{children}</span>
      {lv !== undefined && <b className="afr-lv">{lv}</b>}
      {online !== undefined && <i className={clsx('afr-on', online && 'on')} title={online ? 'В сети' : 'Не в сети'} />}
    </span>
  );
}

/** Обложка профиля: картинка из hero/ или градиент g-* */
export function coverProps(id: string): {className: string; style?: React.CSSProperties} {
  const c = COVERS.find((x) => x.id === id) ? id : 'port';
  return c.startsWith('g-') ? {className: 'pf-bg cv-' + c} : {className: 'pf-bg', style: {backgroundImage: `url(hero/${c}.webp)`}};
}

export type Card = {id: string; name: string; avatar: string; level: number; frame: string; online: boolean; banned?: boolean};
/** Строка игрока в списках друзей / поиска */
export function PlayerRow({p, children, sub}: {p: Card; children?: React.ReactNode; sub?: React.ReactNode}) {
  return (
    <div className={clsx('prow', p.online && 'on')}>
      <Link to={'/user/' + p.id} className="prow-l">
        <Avatar src={p.avatar} frame={p.frame} size={44} online={p.online} />
        <span><b>{p.name}</b><small>{sub ?? <>Уровень {p.level} · {p.online ? <span className="gn">в сети</span> : 'не в сети'}</>}</small></span>
      </Link>
      <span className="prow-a">{children}</span>
    </div>
  );
}
