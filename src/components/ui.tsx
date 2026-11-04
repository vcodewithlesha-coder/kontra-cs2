import React, {useEffect, useRef, useState} from 'react';
import {motion} from 'framer-motion';
import {createPortal} from 'react-dom';
import {I} from './Icons';
import {num, rub} from '../lib/format';
import {sfx} from '../lib/sound';

/** Плавный счётчик чисел */
export function Counter({value, money = true, dur = 900, className}: {value: number; money?: boolean; dur?: number; className?: string}) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current, b = value;
    if (a === b) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      const x = a + (b - a) * e;
      setV(x);
      from.current = x;
      if (t < 1) raf = requestAnimationFrame(step);
      else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, dur]);
  return <span className={className}>{money ? rub(v) : num(v)}</span>;
}

/** Табло с перелистывающимися цифрами */
export function Flap({value, pad = 7}: {value: number; pad?: number}) {
  const s = String(Math.floor(value)).padStart(pad, '0');
  return (
    <span className="flap" aria-label={num(value)}>
      {s.split('').map((d, i) => (
        <React.Fragment key={i}>
          {i > 0 && (s.length - i) % 3 === 0 && <i className="flap-gap" />}
          <span className="flap-d"><motion.b key={d} initial={{rotateX: -90, opacity: 0}} animate={{rotateX: 0, opacity: 1}} transition={{duration: 0.35}}>{d}</motion.b></span>
        </React.Fragment>
      ))}
    </span>
  );
}

export function Modal({children, onClose, w = 560, className, hz}: {children: React.ReactNode; onClose: () => void; w?: number; className?: string; hz?: string}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  // портал в <body>: окно не обрезается панелями с transform / clip-path (админка, карточки)
  return createPortal(
    <motion.div className="ov" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div className={'mw ' + (className || '')} style={{'--mw': w + 'px'} as any} initial={{y: 40, scale: 0.95, opacity: 0}} animate={{y: 0, scale: 1, opacity: 1}} exit={{y: 24, scale: 0.97, opacity: 0}} transition={{type: 'spring', stiffness: 320, damping: 28}}>
        <div className="panel glass grain mw-p">
          <div className="hazard mw-hz" style={hz ? ({'--hz': hz} as any) : undefined} />
          <button className="iconbtn x" onClick={() => { sfx.click(); onClose(); }} aria-label="Закрыть"><I.x className="ico" /></button>
          {children}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/** Вращающиеся лучи за предметом */
export const Rays = ({color = '#ffc233', className = ''}: {color?: string; className?: string}) => <div className={'rays ' + className} style={{'--rc': color} as any} aria-hidden />;

export const Ava = ({src, size = 40, lv, className = ''}: {src: string; size?: number; lv?: number; className?: string}) => (
  <span className={'ava ' + className} style={{width: size, height: size}}>
    <img src={src} alt="" loading="lazy" />
    {lv !== undefined && <b className="ava-lv">{lv}</b>}
  </span>
);

export function useNow(interval = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return n;
}

export const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return [h, m, x].map((v) => String(v).padStart(2, '0')).join(':');
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Lever({on, onChange, children}: {on: boolean; onChange: (v: boolean) => void; children: React.ReactNode}) {
  return (
    <button type="button" className={'lever' + (on ? ' on' : '')} onClick={() => { sfx.click(); onChange(!on); }} aria-pressed={on}>
      <i />{children}
    </button>
  );
}

export function Seg<T extends string | number>({value, options, onChange, className}: {value: T; options: {v: T; l: React.ReactNode}[]; onChange: (v: T) => void; className?: string}) {
  return (
    <div className={'seg ' + (className || '')}>
      {options.map((o) => (
        <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => { sfx.click(); onChange(o.v); }}>{o.l}</button>
      ))}
    </div>
  );
}

export const copy = (t: string) => { try { navigator.clipboard?.writeText(t); } catch {} };

export const SecH = ({title, sub, more, children}: {title: React.ReactNode; sub?: React.ReactNode; more?: React.ReactNode; children?: React.ReactNode}) => (
  <div className="sec-h">
    <h2>{title}</h2>
    {sub && <span className="sec-sub">{sub}</span>}
    <span className="line" />
    {children}
    {more}
  </div>
);
