import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import ItemCard from './ItemCard';
import {sfx} from '../lib/sound';

type Props = {
  lanes: string[][];
  win: number;
  vertical?: boolean;
  spinKey: number;
  duration: number;
  idle?: number;
  onDone?: () => void;
  className?: string;
  stagger?: number;
};

const ease = (t: number) => 1 - Math.pow(1 - t, 4.2);

export default function Reels({lanes, win, vertical, spinKey, duration, idle = 3, onDone, className, stagger = 180}: Props) {
  const strips = useRef<(HTMLDivElement | null)[]>([]);
  const [landed, setLanded] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const final = useRef<{idx: number; jit: number[]} | null>(null);

  const metric = (el: HTMLDivElement) => {
    const a = el.children[0] as HTMLElement, b = el.children[1] as HTMLElement;
    const step = vertical ? b.offsetTop - a.offsetTop : b.offsetLeft - a.offsetLeft;
    const tile = vertical ? a.offsetHeight : a.offsetWidth;
    const view = vertical ? el.parentElement!.clientHeight : el.parentElement!.clientWidth;
    return {step, tile, view};
  };
  const pos = (m: {step: number; tile: number; view: number}, idx: number, j = 0) => m.view / 2 - (idx * m.step + m.tile / 2) - j;
  const set = (el: HTMLDivElement, v: number) => (el.style.transform = vertical ? `translate3d(0,${v}px,0)` : `translate3d(${v}px,0,0)`);

  useLayoutEffect(() => {
    const els = strips.current.slice(0, lanes.length).filter(Boolean) as HTMLDivElement[];
    if (!els.length) return;
    const ms = els.map(metric);
    setLanded(false);
    if (!spinKey) {
      final.current = {idx: idle, jit: ms.map(() => 0)};
      els.forEach((el, i) => set(el, pos(ms[i], idle)));
      return;
    }
    const jit = ms.map((m) => (Math.random() - 0.5) * m.tile * 0.72);
    final.current = {idx: win, jit};
    const from = ms.map((m) => pos(m, idle));
    const to = ms.map((m, i) => pos(m, win, jit[i]));
    const durs = els.map((_, i) => duration + i * stagger);
    let raf = 0, lastIdx = -1, lastTick = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      let all = true;
      els.forEach((el, i) => {
        const t = Math.min(1, (now - t0) / durs[i]);
        if (t < 1) all = false;
        const v = from[i] + (to[i] - from[i]) * ease(t);
        set(el, v);
        if (i === 0) {
          const idx = Math.floor((ms[0].view / 2 - v) / ms[0].step);
          if (idx !== lastIdx) {
            lastIdx = idx;
            if (now - lastTick > 38) { sfx.tick(0.9 + Math.random() * 0.2); lastTick = now; }
          }
        }
      });
      if (!all) raf = requestAnimationFrame(frame);
      else { setLanded(true); done.current?.(); }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinKey, lanes.length, vertical]);

  useEffect(() => {
    const rs = () => {
      const els = strips.current.slice(0, lanes.length).filter(Boolean) as HTMLDivElement[];
      const f = final.current;
      if (!f) return;
      els.forEach((el, i) => set(el, pos(metric(el), f.idx, f.jit[i] || 0)));
    };
    addEventListener('resize', rs);
    return () => removeEventListener('resize', rs);
  });

  return (
    <div className={clsx('reels', vertical ? 'v' : 'h', landed && spinKey > 0 && 'landed', className)} style={{'--n': lanes.length} as any}>
      {lanes.map((lane, li) => (
        <div className="reel" key={li}>
          <div className="reel-strip" ref={(el) => { strips.current[li] = el; }}>
            {lane.map((id, ti) => (
              <div className={clsx('tile', ti === win && spinKey > 0 && 'w')} key={ti}>
                <ItemCard skin={id} compact />
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="reel-mark" aria-hidden><i /><i /></div>
    </div>
  );
}
