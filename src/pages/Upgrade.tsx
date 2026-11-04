import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {BY_PRICE, SKIN, RARITY, fullName, wearName} from '../data/catalog';
import {requireAuth, useStore, useUI} from '../store';
import ItemCard from '../components/ItemCard';
import {I} from '../components/Icons';
import {Lever, SecH, Rays, Seg} from '../components/ui';
import {rub, pct} from '../lib/format';
import {api, errToast} from '../lib/api';
import {UPG_EDGE, UPG_MAXC, UPG_MAX_ITEMS, upgChance} from '../lib/rules';
import {sfx} from '../lib/sound';
import {burst, confetti} from '../lib/fx';
import {dropFx, fxTier} from '../lib/dropfx';

const MULTS = [1.5, 2, 3, 5, 10, 20];
const PAGE = 60;
/** Подбор целей по множителю: начинаем с ±8% и расширяем окно, пока не наберётся хотя бы 12 скинов (но не шире ±30%) */
const TOL0 = 0.08, TOL_STEP = 0.04, TOL_MAX = 0.3, TOL_MIN_RESULTS = 12;
const TCATS = [{v: 'all', l: 'Все'}, {v: 'knife', l: 'Ножи'}, {v: 'gloves', l: 'Перчатки'}, {v: 'rifle', l: 'Винтовки'}, {v: 'sniper', l: 'AWP и др.'}, {v: 'pistol', l: 'Пистолеты'}, {v: 'other', l: 'Прочее'}];
const SEARCH = new Map<string, string>();
const sname = (id: string) => { let v = SEARCH.get(id); if (!v) { const s = SKIN[id]; v = (fullName(s) + ' ' + s.wear).toLowerCase(); SEARCH.set(id, v); } return v; };
const fmtM = (m: number) => '×' + String(m).replace('.', ',');

type Phase = 'idle' | 'spin' | 'win' | 'lose';

export default function Upgrade() {
  const user = useStore((s) => s.user);
  const inv = useStore((s) => s.inv);
  const balance = useStore((s) => s.balance);
  const fast = useStore((s) => s.settings.fast);
  const setSettings = useStore((s) => s.setSettings);
  const catV = useStore((s) => s.catV);
  const [sp] = useSearchParams();
  const [sel, setSel] = useState<string[]>(() => (sp.get('from') ? [sp.get('from')!] : []));
  const [bal, setBal] = useState(0);
  const [target, setTarget] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'asc' | 'desc'>('asc');
  const [tcat, setTcat] = useState('all');
  const [page, setPage] = useState(1);
  const [mult, setMult] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [rot, setRot] = useState(0);
  const [won, setWon] = useState<string | null>(null);
  const [lastStake, setLastStake] = useState(0);
  const [lastCh, setLastCh] = useState(0);
  const ringRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const release = useRef<null | (() => void)>(null);
  useEffect(() => () => release.current?.(), []);

  const owned = inv.filter((x) => x.status === 'owned');
  const selItems = sel.map((u) => inv.find((x) => x.uid === u)).filter((x) => x && x.status === 'owned') as typeof inv;
  const stake = selItems.reduce((a, x) => a + SKIN[x.skin].price, 0) + bal;
  const tp = target ? SKIN[target].price : 0;
  const chance = target && stake > 0 && tp > stake ? upgChance(stake, tp) : 0;
  const curMult = target && stake > 0 ? tp / stake : 0;
  const err = !user ? '' : !stake ? 'Выберите скины или добавьте баланс' : !target ? 'Выберите цель' : tp <= stake ? 'Цель должна быть дороже ставки' : chance < 0.01 ? 'Шанс меньше 1% — выберите цель дешевле' : '';

  // базовый список целей: дороже ставки, с учётом категории и поиска
  const base = useMemo(() => {
    const min = Math.max(stake * 1.05, 1), max = Math.max(stake, 10) * 120;
    const ql = q.trim().toLowerCase();
    return BY_PRICE.filter((s) => s.price > min && s.price < max && (tcat === 'all' || (tcat === 'other' ? !['knife', 'gloves', 'rifle', 'sniper', 'pistol'].includes(s.cat) : s.cat === tcat)) && (!ql || sname(s.id).includes(ql)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stake, q, tcat, catV]);
  // фильтр по множителю с адаптивным допуском
  const mf = useMemo(() => {
    if (!mult || !stake) return null;
    const goal = stake * mult;
    let tol = TOL0, ids = base;
    for (;;) {
      const lo = goal * (1 - tol), hi = goal * (1 + tol);
      ids = base.filter((s) => s.price >= lo && s.price <= hi);
      if (ids.length >= TOL_MIN_RESULTS || tol >= TOL_MAX - 1e-9) break;
      tol = Math.min(TOL_MAX, tol + TOL_STEP);
    }
    return {goal, tol, list: ids};
  }, [mult, stake, base]);
  const targets = useMemo(() => {
    const l = mf ? [...mf.list] : [...base];
    if (mf) l.sort((a, b) => Math.abs(a.price - mf.goal) - Math.abs(b.price - mf.goal) || a.price - b.price);
    else if (sort === 'desc') l.reverse();
    return l;
  }, [base, mf, sort]);
  useEffect(() => setPage(1), [stake, q, sort, tcat, mult]);
  useEffect(() => { if (target && SKIN[target].price <= stake && phase !== 'spin') setTarget(null); }, [stake, target, phase]);
  // множитель выбран — сразу берём ближайшую по цене цель
  useEffect(() => {
    if (!mf || phase === 'spin') return;
    const best = mf.list.reduce<(typeof mf.list)[number] | null>((a, s) => (!a || Math.abs(s.price - mf.goal) < Math.abs(a.price - mf.goal) ? s : a), null);
    if (best) setTarget(best.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mf?.goal, mf?.list.length]);

  const toggle = (u: string) => {
    if (phase === 'spin') return;
    sfx.click();
    if (phase !== 'idle') { setPhase('idle'); setWon(null); }
    setSel((s) => (s.includes(u) ? s.filter((x) => x !== u) : s.length >= UPG_MAX_ITEMS ? s : [...s, u]));
  };
  const pickMult = (m: number) => {
    if (!stake || phase === 'spin') return;
    sfx.click();
    if (phase !== 'idle') { setPhase('idle'); setWon(null); }
    setMult(mult === m ? null : m);
  };

  const spin = async () => {
    if (!requireAuth() || err || !target || phase === 'spin') return;
    const bx = boxRef.current?.getBoundingClientRect();
    if (bx && (bx.top < 70 || bx.bottom > innerHeight)) boxRef.current!.scrollIntoView({behavior: 'smooth', block: 'center'});
    release.current?.();
    release.current = useStore.getState().hold();
    setPhase('spin');
    setWon(null);
    setLastStake(stake);
    setLastCh(chance);
    let r: {win: boolean; roll: number; chance: number; uid?: string; me: any};
    try {
      r = await api('/upgrade', {items: selItems.map((x) => x.uid), balance: bal, target, fast}, {defer: true});
    } catch (e) {
      release.current?.(); release.current = null;
      setPhase('idle');
      errToast(e, bal);
      return;
    }
    if (r.me) useStore.getState().applyBalance(r.me.balance);
    sfx.whoosh();
    // крутится только тонкое внешнее кольцо с треугольником: он останавливается на roll·360° (по часовой от верха);
    // кольцо шанса заполнено от верха по часовой на chance·360°, поэтому выигрыш = треугольник внутри заливки
    const final = rot - (rot % 360) + 360 * (fast ? 3 : 6) + r.roll * 360;
    const from = rot, dur = fast ? 2100 : 5200, t0 = performance.now();
    let last = Math.floor(from / 12);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3.6);
      const a = from + (final - from) * e;
      if (ringRef.current) ringRef.current.style.transform = `rotate(${a}deg)`;
      const k = Math.floor(a / 12);
      if (k !== last) { last = k; sfx.tick(1.3); }
      if (t < 1) requestAnimationFrame(step);
      else done(r, final);
    };
    requestAnimationFrame(step);
  };
  const done = (r: {win: boolean; me: any}, final: number) => {
    setRot(final);
    if (r.me) useStore.getState().applyMe(r.me, true);
    release.current?.(); release.current = null;
    if (r.win && target) {
      setWon(target);
      setPhase('win');
      sfx.win(RARITY[SKIN[target].rarity].tier);
      confetti();
      const b = boxRef.current?.getBoundingClientRect();
      if (b) burst({x: b.left + b.width / 2, y: b.top + b.height / 2, colors: ['#3be38b', '#fff', '#ffc233'], n: 120, speed: 14});
      dropFx(fxTier(target) ?? 'win', {el: boxRef.current, label: fxTier(target) ? undefined : 'Апгрейд!'});
    } else {
      setPhase('lose');
      sfx.lose();
      boxRef.current?.classList.remove('shake');
      void boxRef.current?.offsetWidth;
      boxRef.current?.classList.add('shake');
    }
    setSel([]);
    setBal(0);
  };
  const reset = () => { setPhase('idle'); setWon(null); setTarget(null); setMult(null); };

  // заполнение кольца = шанс; во время прокрутки и после результата — шанс этой попытки, чтобы было видно, куда попал треугольник
  const fill = phase === 'idle' ? chance * 100 : lastCh * 100;
  const shown = phase === 'win' || phase === 'lose' ? lastStake : stake;

  return (
    <div className="wrap upg">
      <SecH title="Апгрейд" sub="Взлом сейфа: ставка из скинов и баланса против одной цели">
        <Lever on={fast} onChange={(v) => setSettings({fast: v})}>Быстро</Lever>
      </SecH>
      <div className="upg-top">
        <div className="panel glass upg-side upg-stake">
          <div className="upg-sh"><b>Ставка</b><span className="hud">{selItems.length}/{UPG_MAX_ITEMS} ячеек</span></div>
          <div className="upg-lockers">
            {Array.from({length: UPG_MAX_ITEMS}, (_, i) => {
              const it = selItems[i];
              const s = it ? SKIN[it.skin] : null;
              return (
                <div key={i} className={clsx('lk', s && 'full')} style={s ? ({'--rc': RARITY[s.rarity].color} as any) : undefined}>
                  <span className="lk-n">{String(i + 1).padStart(2, '0')}</span>
                  <AnimatePresence mode="popLayout">
                    {s ? (
                      <motion.button key={it.uid} className="lk-in" onClick={() => toggle(it.uid)} initial={{y: -26, opacity: 0}} animate={{y: 0, opacity: 1}} exit={{scale: 0.4, opacity: 0}} title="Убрать из ставки">
                        <img src={s.img} alt="" /><b>{rub(s.price)}</b><i><I.x /></i>
                      </motion.button>
                    ) : <motion.span key="e" className="lk-e" initial={{opacity: 0}} animate={{opacity: 1}}><I.plus /></motion.span>}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
          <div className="upg-bal">
            <div className="row" style={{justifyContent: 'space-between'}}><span className="label">С баланса</span><b className="hud">{rub(bal)}</b></div>
            <input type="range" min={0} max={Math.max(0, Math.floor(balance))} value={Math.min(bal, Math.floor(balance))} onChange={(e) => { setBal(+e.target.value); if (phase !== 'spin') { setPhase('idle'); setWon(null); } }} disabled={!user || phase === 'spin'} />
            <div className="row upg-q">{[0.1, 0.25, 0.5, 1].map((f) => <button key={f} onClick={() => setBal(Math.floor(balance * f))} disabled={!user || phase === 'spin'}>{f === 1 ? 'Всё' : Math.round(f * 100) + '%'}</button>)}</div>
          </div>
          <div className="upg-sum"><span>Сумма ставки</span><b>{rub(shown)}</b></div>
        </div>

        <div className={clsx('upg-dial', 'ph-' + phase)} ref={boxRef}>
          <svg viewBox="0 0 400 400" className="upg-ticks" aria-hidden>
            {Array.from({length: 72}, (_, i) => {
              const a = (i / 72) * Math.PI * 2, r1 = 198, r2 = i % 6 ? 193 : 188;
              return <line key={i} x1={200 + Math.sin(a) * r1} y1={200 - Math.cos(a) * r1} x2={200 + Math.sin(a) * r2} y2={200 - Math.cos(a) * r2} strokeWidth={i % 6 ? 1.5 : 2.5} />;
            })}
          </svg>
          {/* слои от края к центру: тонкое кольцо с треугольником (вращается) → шкала с полосками (стоит) → кольцо шанса → чёрный центр */}
          <div className="upg-knob">
            <div className="upg-inner"><img src="fx/dial.webp" alt="" draggable={false} /></div>
            <div className="upg-outer" ref={ringRef} style={{transform: `rotate(${rot}deg)`}}><img src="fx/dial.webp" alt="" draggable={false} /></div>
          </div>
          <i className="upg-well" />
          <LiquidRing p={fill} phase={phase} />
          <div className="upg-center">
            <i className="upg-cglow" />
            <div className="upg-ct">
              <AnimatePresence mode="wait">
                {phase === 'win' ? (
                  <motion.div key="w" initial={{scale: 0.4, opacity: 0}} animate={{scale: 1, opacity: 1}} className="upg-res"><b>Взломан</b><span>{won ? rub(SKIN[won].price) : ''}</span></motion.div>
                ) : phase === 'lose' ? (
                  <motion.div key="l" initial={{scale: 0.4, opacity: 0}} animate={{scale: 1, opacity: 1}} className="upg-res"><b>Тревога</b><span>сейф закрыт</span></motion.div>
                ) : (
                  <motion.div key="c" initial={{opacity: 0}} animate={{opacity: 1}} className="upg-ch">
                    <b>{chance ? pct(chance * 100) : '0%'}</b>
                    <span>{curMult ? '×' + curMult.toFixed(2).replace('.', ',') : 'шанс'}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <div className={clsx('panel glass upg-side upg-show', (won || target) && 'has', phase === 'win' && 'won', phase === 'lose' && 'lost')} style={target ? ({'--rc': RARITY[SKIN[won || target].rarity].color} as any) : undefined}>
          <div className="upg-sh"><b>Цель</b>{target && phase !== 'spin' && <button className="mu hud" onClick={reset}>сбросить</button>}</div>
          <div className="upg-vitrine">
            <div className="vt-spot" />
            <div className="vt-floor" />
            <AnimatePresence mode="wait">
              {(won || target) ? (() => {
                const s = SKIN[won || target!];
                return (
                  <motion.div key={(won ? 'w' : '') + s.id} className="vt-item" initial={{y: 24, opacity: 0, scale: 0.9}} animate={{y: 0, opacity: 1, scale: 1}} exit={{opacity: 0, y: -10}}>
                    {won && <Rays color="#3be38b" />}
                    <img src={s.img} alt="" />
                    <div className="vt-meta">
                      <small>{s.st ? 'StatTrak™ ' : ''}{s.weapon} · {wearName(s)}</small>
                      <b>{s.name}</b>
                      <div className="vt-p"><span>{rub(s.price)}</span>{curMult > 0 && !won && <em>{'×' + curMult.toFixed(2).replace('.', ',')}</em>}</div>
                    </div>
                  </motion.div>
                );
              })() : (
                <motion.div key="none" className="upg-none" initial={{opacity: 0}} animate={{opacity: 1}}><I.dial /><span>Выберите скин внизу или нажмите множитель</span></motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="upg-mults">
            {MULTS.map((m) => <button key={m} className={clsx(mult === m && 'on')} onClick={() => pickMult(m)} disabled={!stake || phase === 'spin'}>{fmtM(m)}</button>)}
          </div>
        </div>
      </div>

      <div className="upg-go">
        {!user ? <button className="btn btn-steam btn-xl" onClick={() => useUI.getState().open('login')}>Войдите, чтобы играть</button>
          : phase === 'win' || phase === 'lose' ? <button className="btn btn-or btn-xl" onClick={reset}>Новый взлом</button>
          : <button className="btn btn-or btn-xl" onClick={spin} disabled={!!err || phase === 'spin'}>{phase === 'spin' ? 'Крутим замок…' : err || <>Взломать · шанс {pct(chance * 100)}</>}</button>}
        <p className="mu">Шанс = ставка / цена цели × {String(UPG_EDGE).replace('.', ',')} (не более {Math.round(UPG_MAXC * 100)}%). Результат решает сервер, его можно проверить в разделе <Link to="/fair" className="or">Честная игра</Link>.</p>
      </div>

      <div className="upg-lists">
        <div className="panel glass upg-list">
          <div className="upg-lh"><b>Ваш склад</b><span className="mu">{owned.length} предметов</span></div>
          {!user ? <div className="empty">Войдите, чтобы увидеть инвентарь</div>
            : !owned.length ? <div className="empty"><img src="brand/emblem.webp" alt="" />Склад пуст. <Link to="/" className="or">Откройте кейс</Link> или <Link to="/market" className="or">купите скин</Link></div>
            : <div className="igrid sm">{[...owned].sort((a, b) => SKIN[b.skin].price - SKIN[a.skin].price).map((it) => <ItemCard key={it.uid} skin={it.skin} inv={it} check selected={sel.includes(it.uid)} onClick={() => toggle(it.uid)} />)}</div>}
        </div>
        <div className="panel glass upg-list">
          <div className="upg-lh">
            <b>Выбор цели</b>
            <div className="srch"><I.search className="ico" /><input placeholder="Поиск" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <button className="iconbtn" onClick={() => setSort(sort === 'asc' ? 'desc' : 'asc')} title={sort === 'asc' ? 'Сначала дешёвые' : 'Сначала дорогие'} disabled={!!mf}><I.sort className="ico" /></button>
          </div>
          <div className="upg-tf">
            <Seg value={tcat} onChange={setTcat} options={TCATS} />
            <div className="row" style={{gap: 8}}>
              {mf && (
                <motion.button className="upg-mchip" onClick={() => setMult(null)} initial={{scale: 0.7, opacity: 0}} animate={{scale: 1, opacity: 1}} title="Сбросить фильтр множителя">
                  {fmtM(mult!)} <small>±{Math.round(mf.tol * 100)}%</small><I.x />
                </motion.button>
              )}
              <span className="mu hud">{targets.length} целей</span>
            </div>
          </div>
          {!targets.length && <div className="empty">{!stake ? 'Сначала выберите ставку — список целей подстроится под неё' : mf ? `Около ${rub(mf.goal)} ничего нет даже с допуском ±${Math.round(TOL_MAX * 100)}% — смените категорию или множитель` : 'Нет подходящих целей — измените фильтр или ставку'}</div>}
          <div className="igrid sm">
            {targets.slice(0, page * PAGE).map((s) => (
              <ItemCard key={s.id} skin={s.id} selected={target === s.id} onClick={() => { if (phase === 'spin') return; sfx.click(); setTarget(s.id); setPhase('idle'); setWon(null); }}>
                {stake > 0 && <span className="ic-mult">×{(s.price / stake).toFixed(1).replace('.', ',')}</span>}
              </ItemCard>
            ))}
          </div>
          {targets.length > page * PAGE && <div className="more"><button className="btn btn-line" onClick={() => setPage(page + 1)}>Показать ещё · {targets.length - page * PAGE}</button></div>}
        </div>
      </div>
    </div>
  );
}

/** Кольцо шанса между чёрным центром и вращающимся кольцом: жидкость в стеклянном канале, заполнена от верха по часовой на шанс.
    Градиент вдоль заполнения, яркая «голова», переливы и пузырьки. На выигрыш — зелёная, на проигрыш — красная, заливка остаётся на шансе */
function LiquidRing({p, phase}: {p: number; phase: Phase}) {
  return (
    <div className={clsx('lr', 'lr-' + phase, p <= 0.05 && 'lr-empty')} style={{'--lp': Math.max(0, Math.min(100, p))} as any} aria-hidden>
      <i className="lr-tube" />
      <div className="lr-slosh">
        <div className="lr-liq">
          <i className="lr-base" />
          <i className="lr-flow" />
          <i className="lr-flow2" />
          {Array.from({length: 7}, (_, k) => <i key={k} className="lr-bub" style={{'--k': k} as any} />)}
        </div>
        <i className="lr-head"><b /></i>
      </div>
      <i className="lr-glass" />
    </div>
  );
}
