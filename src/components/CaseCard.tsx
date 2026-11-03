import React, {useRef} from 'react';
import {Link} from 'react-router-dom';
import clsx from 'clsx';
import {CaseDef, SKIN, caseImg} from '../data/catalog';
import {rub} from '../lib/format';
import {usePriceOf} from '../store';
import {sfx} from '../lib/sound';

export const TAPE: Record<string, string> = {new: 'Новинка', hot: 'Хит', awp: 'Только AWP', gloves: 'Перчатки', knife: 'Ножи', limited: 'Лимит'};
export {caseImg};

export function useTilt<T extends HTMLElement>(max = 10) {
  const ref = useRef<T>(null);
  const onMouseMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-y * max).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * max * 1.3).toFixed(2)}deg`);
  };
  const onMouseLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  return {ref, onMouseMove, onMouseLeave};
}

const maxCache = new Map<string, number>();
const maxOf = (c: CaseDef) => {
  let m = maxCache.get(c.id);
  if (m === undefined) { m = c.items.reduce((a, i) => Math.max(a, SKIN[i]?.price || 0), 0); maxCache.set(c.id, m); }
  return m;
};

export default function CaseCard({c, sub, extra}: {c: CaseDef; sub?: React.ReactNode; extra?: React.ReactNode}) {
  const price = usePriceOf(c.id);
  const tilt = useTilt<HTMLAnchorElement>(9);
  const max = maxOf(c);
  const free = c.id === 'daily' || c.id === 'gold';
  return (
    <Link to={'/case/' + c.id} className={clsx('cc', free && 'free', c.id === 'gold' && 'goldc', c.off && 'off-case')} style={{'--ac': c.accent} as any} {...tilt} onMouseEnter={() => sfx.hover()}>
      <div className="cc-stage">
        <div className="cc-glow" />
        <div className="cc-floor" />
        <div className="cc-3d">
          <img className="cc-img" src={caseImg(c.id)} alt={c.name} loading="lazy" decoding="async" draggable={false} />
          {location.protocol !== 'file:' && <div className="cc-shine" style={{'--m': `url(${new URL(caseImg(c.id), document.baseURI).href})`} as any} />}
        </div>
        {c.badge && <span className={'tape tape-' + c.badge}>{TAPE[c.badge]}</span>}
        {extra}
      </div>
      <div className="cc-info">
        <div className="cc-t">
          <div className="cc-name">{c.name}</div>
          <div className="cc-sub">{sub ?? <>{c.off && c.year ? c.year + ' · ' : ''}до {rub(max)}</>}</div>
        </div>
        <div className="cc-tag">
          {price < c.price && <s>{rub(c.price)}</s>}
          <b>{c.id === 'daily' ? 'Бесплатно' : c.id === 'gold' ? '★ Пломба' : rub(price)}</b>
        </div>
      </div>
    </Link>
  );
}
