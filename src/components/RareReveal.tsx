import React, {useEffect, useRef} from 'react';
import {motion} from 'framer-motion';
import {sfx} from '../lib/sound';

/** Видео-заставка перед редким дропом: красная (Тайное) и золотая (★ / Контрабанда) */
export default function RareReveal({kind, onDone}: {kind: 'red' | 'gold'; onDone: () => void}) {
  const v = useRef<HTMLVideoElement>(null);
  const fired = useRef(false);
  const end = () => { if (fired.current) return; fired.current = true; onDone(); };
  useEffect(() => {
    if (kind === 'red') sfx.alarm(); else sfx.gold();
    v.current?.play().catch(() => {});
    const t = setTimeout(end, 7000);
    const k = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === ' ') && end();
    addEventListener('keydown', k);
    return () => { clearTimeout(t); removeEventListener('keydown', k); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <motion.div className={'rr rr-' + kind} initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0, transition: {duration: 0.25}}}>
      <video ref={v} src={`video/rare-${kind}.mp4`} muted playsInline autoPlay preload="auto" onEnded={end} onError={end} />
      <div className="rr-bars"><i /><i /></div>
      <button className="rr-skip" onClick={end}>Пропустить ›</button>
    </motion.div>
  );
}
