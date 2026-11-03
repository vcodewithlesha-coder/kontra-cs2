import React, {useEffect, useRef, useState} from 'react';
import {motion} from 'framer-motion';
import Reels from './Reels';
import {Rays} from './ui';
import {useStore} from '../store';
import {CASE} from '../data/catalog';
import {caseOdds, pickByRoll} from '../lib/chances';
import {buildLane, idleLane, LEN_H, WIN_H} from '../lib/reel';
import {sfx} from '../lib/sound';
import {pct} from '../lib/format';
import {burst} from '../lib/fx';

/** Золотая пломба: монета падает и штампует, затем вскрывается Золотой контейнер */
export default function GoldenSeal({onDone, chance, win: won}: {onDone: (skin: string) => void; chance?: number; /** что выпало (решил сервер); без него — демо для админки */ win?: string}) {
  const fast = useStore((s) => s.settings.fast);
  const [phase, setPhase] = useState<'drop' | 'ready' | 'open' | 'spin'>('drop');
  const [lanes, setLanes] = useState(() => [idleLane('gold', LEN_H)]);
  const [key, setKey] = useState(0);
  const res = useRef('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sfx.whoosh();
    const a = setTimeout(() => {
      sfx.stamp();
      box.current?.classList.add('shake');
      burst({x: innerWidth / 2, y: innerHeight * 0.42, colors: ['#ffe58a', '#ffc233', '#fff4cf', '#c88a10'], n: 140, speed: 15, life: 90, size: 2.6});
      burst({x: innerWidth / 2, y: innerHeight * 0.42, colors: ['#ffd25a', '#fff'], n: 40, speed: 7, shape: 'dot', life: 120, g: 0.05, size: 2.5});
    }, 950);
    const b = setTimeout(() => { sfx.gold(); setPhase('ready'); }, 1500);
    const c = fast ? setTimeout(start, 2600) : 0;
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(c as any); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function start() {
    if (phase === 'open' || phase === 'spin' || res.current) return;
    setPhase('open');
    sfx.open();
    const o = caseOdds(CASE.gold, 0, useStore.getState().cfg.rtp);
    const win = won || pickByRoll(o.ids, o.ch, Math.random());
    res.current = win;
    setTimeout(() => {
      setLanes([buildLane('gold', win, LEN_H, WIN_H, false)]);
      setPhase('spin');
      setKey(1);
    }, 900);
  }

  return (
    <motion.div className="gs" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
      <div className="gs-in" ref={box}>
        <Rays color="#ffc233" className="gs-rays" />
        {(phase === 'drop' || phase === 'ready') && (
          <>
            <motion.img className="gs-coin" src="fx/seal.webp" alt="" initial={{y: -520, rotateY: 0, scale: 1.25}} animate={{y: 0, rotateY: 1080, scale: 1}} transition={{duration: 0.95, ease: [0.5, 0, 0.75, 0]}} />
            <motion.div className="gs-t" initial={{opacity: 0, y: 24}} animate={phase === 'ready' ? {opacity: 1, y: 0} : {}}>
              <div className="gs-k">{chance ? <>Шанс {pct(chance * 100)} — и он ваш</> : 'Пломба найдена'}</div>
              <h2>Золотая пломба</h2>
              <p>Пломба вскрывает Золотой контейнер. Внутри — только ★ ножи и перчатки.</p>
              <button className="btn btn-gold btn-lg" onClick={start}>Вскрыть контейнер</button>
            </motion.div>
          </>
        )}
        {(phase === 'open' || phase === 'spin') && (
          <motion.div className="gs-open" initial={{opacity: 0, scale: 0.9}} animate={{opacity: 1, scale: 1}}>
            {phase === 'open' ? (
              <img className="gs-case shake-l" src="cases/gold.webp" alt="" />
            ) : (
              <>
                <h3 className="gs-h">Золотой контейнер</h3>
                <Reels lanes={lanes} win={WIN_H} spinKey={key} duration={fast ? 2600 : 6200} onDone={() => setTimeout(() => onDone(res.current), 650)} className="gold-reel" />
              </>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
