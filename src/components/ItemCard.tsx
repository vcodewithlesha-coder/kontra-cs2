import React from 'react';
import clsx from 'clsx';
import {RARITY, SKIN} from '../data/catalog';
import {pct, rub} from '../lib/format';
import type {InvItem} from '../store';
import {I} from './Icons';

type P = {
  skin: string;
  inv?: InvItem;
  chance?: number;
  compact?: boolean;
  selected?: boolean;
  check?: boolean;
  off?: boolean;
  stamp?: React.ReactNode;
  stampColor?: string;
  price?: number;
  /** Подпись вместо цены (например, диапазон «120 – 4 500 ₽» у официальных кейсов) */
  priceText?: React.ReactNode;
  /** Не показывать износ (плитка-группа из нескольких износов) */
  noWear?: boolean;
  className?: string;
  onClick?: () => void;
  children?: React.ReactNode;
  style?: React.CSSProperties;
};

export const SEAL = 'seal';

export function SealTile({compact = true, chance, onClick}: {compact?: boolean; chance?: number; onClick?: () => void}) {
  const Tag: any = onClick ? 'button' : 'div';
  return (
    <Tag className={clsx('ic seal-tile', compact && 'cmp')} onClick={onClick}>
      <div className="ic-bg" />
      <div className="ic-holo" />
      <i className="spk s1" /><i className="spk s2" /><i className="spk s3" />
      <div className="ic-top"><span className="ic-rar"><i />Событие</span>{chance !== undefined && <span className="ic-c">{pct(chance * 100)}</span>}</div>
      <img className="ic-img" src="fx/seal.webp" alt="" />
      <div className="ic-b"><div className="ic-w">Золотая</div><div className="ic-n">Пломба</div>{!compact && <div className="ic-p gd">★ Контейнер</div>}</div>
      <div className="ic-bar" />
    </Tag>
  );
}

/** Плитка «★ Редкий особый предмет» официального кейса CS2 */
export function RareTile({chance, count, open, onClick}: {chance: number; count: number; open?: boolean; onClick?: () => void}) {
  return (
    <button type="button" className={clsx('ic rare-tile r-gold', open && 'sel')} onClick={onClick}>
      <div className="ic-bg" />
      <div className="ic-top"><span className="ic-rar"><i />★ Особый</span><span className="ic-c">{pct(chance * 100)}</span></div>
      <div className="rare-star">★</div>
      <div className="ic-b"><div className="ic-w">{count} {count % 10 === 1 && count % 100 !== 11 ? 'предмет' : 'предметов'}</div><div className="ic-n">Редкий особый предмет</div><div className="ic-p gd">{open ? 'Скрыть' : 'Показать все'}</div></div>
      <div className="ic-bar" />
    </button>
  );
}

export default function ItemCard({skin, inv, chance, compact, selected, check, off, stamp, stampColor, price, priceText, noWear, className, onClick, children, style}: P) {
  if (skin === SEAL) return <SealTile compact={compact} />;
  const s = SKIN[skin];
  if (!s) return null;
  const r = RARITY[s.rarity];
  const top = s.rarity === 'gold' || s.rarity === 'contraband';
  const wear = noWear || s.wear === 'VN' ? null : s.wear;
  // с кнопками внутри (продать / вывести) карточка — div с role=button: <button> в <button> браузеры не допускают
  const nested = !!onClick && children != null && children !== false;
  const Tag: any = onClick && !nested ? 'button' : 'div';
  const a11y = nested ? {role: 'button', tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick!(); } }} : {};
  return (
    <Tag type={onClick && !nested ? 'button' : undefined} {...a11y} className={clsx('ic', 'r-' + s.rarity, compact && 'cmp', selected && 'sel', off && 'off', className)} style={{'--rc': r.color, ...style} as any} onClick={onClick}>
      <div className="ic-bg" />
      {top && (<><div className="ic-holo" /><i className="spk s1" /><i className="spk s2" /><i className="spk s3" /></>)}
      <div className="ic-top">
        <span className="ic-rar"><i />{wear ?? (compact ? '' : r.label)}</span>
        {s.st && !noWear && <span className="ic-st">ST™</span>}
        {chance !== undefined && <span className="ic-c">{pct(chance * 100)}</span>}
      </div>
      {check && <span className="ic-chk" aria-hidden><I.check width={13} height={13} /></span>}
      <img className="ic-img" src={s.img} alt={s.weapon + ' | ' + s.name} loading="lazy" decoding="async" width={512} height={384} draggable={false} />
      <div className="ic-b">
        <div className="ic-w">{s.weapon}</div>
        <div className="ic-n">{s.name}</div>
        <div className={clsx('ic-p', priceText != null && 'rng')}>{priceText ?? rub(price ?? s.price)}</div>
      </div>
      <div className="ic-bar" />
      {stamp && <span className="stamp ic-stamp" style={{'--sc': stampColor} as any}>{stamp}</span>}
      {children}
    </Tag>
  );
}
