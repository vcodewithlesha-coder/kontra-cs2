import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {SKIN, RARITY} from '../data/catalog';
import {requireAuth, useStore, useUI} from '../store';
import ItemCard from '../components/ItemCard';
import {I} from '../components/Icons';
import {Rays, SecH, sleep} from '../components/ui';
import {rub} from '../lib/format';
import {api, errToast} from '../lib/api';
import {CTR_MAX, CTR_MIN} from '../lib/rules';
import {sfx} from '../lib/sound';
import {confetti, burst} from '../lib/fx';
import {dropFx, fxTier} from '../lib/dropfx';

type Phase = 'idle' | 'sign' | 'press' | 'done';
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const today = () => { const d = new Date(); return `«${d.getDate()}» ${MONTHS[d.getMonth()]} ${d.getFullYear()} г.`; };

export default function Contracts() {
  const user = useStore((s) => s.user);
  const inv = useStore((s) => s.inv);
  const done = useStore((s) => s.stats.contracts);
  const [sel, setSel] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [res, setRes] = useState<{skin: string; no: number} | null>(null);
  const [signed, setSigned] = useState(false);
  const sig = useRef<SigApi>(null);
  const release = useRef<null | (() => void)>(null);
  useEffect(() => () => release.current?.(), []);
  const owned = inv.filter((x) => x.status === 'owned');
  const items = sel.map((u) => inv.find((x) => x.uid === u)!).filter((x) => x && x.status === 'owned');
  const sum = items.reduce((a, x) => a + SKIN[x.skin].price, 0);
  const enough = items.length >= CTR_MIN && items.length <= CTR_MAX;

  const toggle = (u: string) => {
    if (phase !== 'idle') return;
    sfx.click();
    setSel((s) => (s.includes(u) ? s.filter((x) => x !== u) : s.length >= CTR_MAX ? s : [...s, u]));
  };
  const sign = async () => {
    if (!requireAuth() || !enough || phase !== 'idle') return;
    const png = sig.current?.png();
    if (!signed || !png) { useUI.getState().toast('Распишитесь в графе «Подпись владельца»', 'err'); sig.current?.nudge(); return; }
    release.current?.();
    release.current = useStore.getState().hold();
    setPhase('sign');
    sfx.whoosh();
    let r: {skin: string; uid: string; no: number; me: any};
    try {
      [r] = await Promise.all([api('/contract', {items: items.map((x) => x.uid), signature: png}, {defer: true}), sleep(900 + items.length * 70)]);
    } catch (e) {
      release.current?.(); release.current = null;
      setPhase('idle');
      errToast(e);
      return;
    }
    setPhase('press');
    await sleep(380);
    sfx.stamp();
    const mp = document.querySelector('.cd-mp')?.getBoundingClientRect();
    burst({x: mp ? mp.left + mp.width / 2 : innerWidth / 2, y: mp ? mp.top + mp.height / 2 : innerHeight * 0.4, colors: ['#b3261e', '#7a1a14', '#fff'], n: 70, speed: 10});
    await sleep(1100);
    useStore.getState().applyMe(r.me, true);
    release.current?.(); release.current = null;
    setRes({skin: r.skin, no: r.no});
    setPhase('done');
    sfx.win(RARITY[SKIN[r.skin].rarity].tier);
    if (SKIN[r.skin].price > sum) confetti();
    setTimeout(() => dropFx(fxTier(r.skin), {el: document.querySelector('.ctr-res, .cd-mp')}), 120);
    setSel([]);
  };
  const again = () => { setPhase('idle'); setRes(null); sig.current?.clear(); };

  const no = res ? String(res.no).padStart(6, '0') : String(done + 1).padStart(4, '0') + '-Ч';
  const clauses: Seg[] = useMemo(() => [
    {t: '1. Владелец — '}, {v: <u key="n">{user?.name || '_______________'}</u>}, {t: ' — передаёт Порту KONTRA предметы, перечисленные в Приложении 1, общей оценочной стоимостью '}, {v: <Num key="s" v={sum} />}, {t: '.\n'},
    {t: '2. Взамен Порт выдаёт один случайный предмет стоимостью от '}, {v: <Num key="a" v={sum * 0.25} />}, {t: ' (×0,25) до '}, {v: <Num key="b" v={sum * 4} gold />}, {t: ' (×4). Средний возврат — около ×0,91.\n'},
    {t: '3. Результат определяется честным броском (provably fair) на сервере и отмене после подписи не подлежит.\n'},
    {t: '4. Договор вступает в силу с момента подписи Владельца и оттиска печати Порта.'},
  ], [user?.name, sum]);

  return (
    <div className="wrap ctr">
      <SecH title="Контракты" sub={`От ${CTR_MIN} до ${CTR_MAX} скинов → один случайный стоимостью от ×0,25 до ×4`} />
      <div className={clsx('ctr-desk', 'ph-' + phase)}>
        <div className="cd-doc">
          <span className="cd-clip" aria-hidden />
          <header className="cd-head">
            <div className="cd-org"><img src="brand/emblem.webp" alt="" /><div><b>KONTRA · Торговый порт</b><small>Отдел обмена · форма КО-10</small></div></div>
            <div className="cd-no"><small>Договор №</small><b>KC-{no}</b><small>{today()}</small></div>
          </header>
          <h2 className="cd-title">Договор мены</h2>
          <div className="cd-body">
            <div className="cd-annex">
              <div className="cd-cap"><b>Приложение 1.</b> Перечень передаваемых предметов</div>
              <div className="cd-table" role="table">
                <div className="cd-tr cd-th" role="row"><span>№</span><span>Наименование</span><span>Сост.</span><span>Оценка</span></div>
                {Array.from({length: CTR_MAX}, (_, i) => {
                  const it = items[i];
                  const s = it ? SKIN[it.skin] : null;
                  return (
                    <div key={it ? it.uid : 'e' + i} className={clsx('cd-tr', s && 'full', !s && i < CTR_MIN && 'need')} role="row" onClick={() => it && toggle(it.uid)} title={it ? 'Вычеркнуть из договора' : undefined} style={s ? ({'--rc': RARITY[s.rarity].color, '--i': i} as any) : undefined}>
                      <span>{i + 1}.</span>
                      {s ? (
                        <>
                          <span className="cd-it"><img src={s.img} alt="" /><em className="tw">{s.st ? 'ST™ ' : ''}{s.weapon} | {s.name}</em></span>
                          <span className="tw">{s.wear}</span>
                          <span className="tw">{rub(s.price)}</span>
                        </>
                      ) : <><span className="cd-blank">{i < CTR_MIN ? 'обязательная строка' : ''}</span><span /><span /></>}
                    </div>
                  );
                })}
                <div className="cd-tr cd-tf" role="row"><span /><span>Итого: {items.length} шт.</span><span /><span><Num v={sum} /></span></div>
              </div>
            </div>
            <div className="cd-terms">
              <Typed segs={clauses} />
              <div className="cd-range">
                <div className="cd-scale"><i style={{left: `${(Math.log(1 / 0.25) / Math.log(16)) * 100}%`}} /></div>
                <div className="cd-rl"><span>×0,25 · <Num v={sum * 0.25} /></span><span>×1</span><span>×4 · <Num v={sum * 4} gold /></span></div>
              </div>
            </div>
          </div>
          <footer className="cd-foot">
            <div className="cd-sig">
              <span className="cd-lbl">Подпись владельца</span>
              <Signature ref={sig} disabled={phase !== 'idle' || !user} onChange={setSigned} />
              <div className="cd-sl"><span>{user?.name || '—'}</span>{signed && phase === 'idle' && <button onClick={() => sig.current?.clear()}><I.refresh />стереть</button>}</div>
            </div>
            <div className="cd-mp">
              <span className="cd-lbl">М. П.</span>
              <AnimatePresence>{(phase === 'press' || phase === 'done') && <Seal key="seal" no={no} />}</AnimatePresence>
            </div>
            <div className="cd-act">
              {!user ? <button className="btn btn-steam btn-lg" onClick={() => useUI.getState().open('login')}>Войти, чтобы подписать</button>
                : <button className="btn btn-or btn-lg" onClick={sign} disabled={!enough || phase !== 'idle'}>
                    {phase !== 'idle' ? <><span className="spin" />Оформляем…</> : items.length < CTR_MIN ? `Добавьте ещё ${CTR_MIN - items.length}` : !signed ? <><I.pen className="ico" />Распишитесь слева</> : <><I.stamp className="ico" />Подписать договор</>}
                  </button>}
              <small className="mu">Подпись сохраняется вместе с договором</small>
            </div>
          </footer>
        </div>
        <AnimatePresence>
          {phase === 'done' && res && (
            <motion.div className="ctr-out" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
              <motion.div className="ctr-res" initial={{scale: 0.5, y: 40, opacity: 0}} animate={{scale: 1, y: 0, opacity: 1}} transition={{type: 'spring', stiffness: 160, damping: 14, delay: 0.1}}>
                <Rays color={RARITY[SKIN[res.skin].rarity].color} />
                <small className="ctr-rn">Договор KC-{String(res.no).padStart(6, '0')} исполнен</small>
                <ItemCard skin={res.skin} className="big" />
                <div className="row" style={{justifyContent: 'center', marginTop: 14}}>
                  <button className="btn btn-ghost" onClick={again}>Новый договор</button>
                  <Link to="/profile/inventory" className="btn btn-line">В инвентарь</Link>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="panel glass upg-list" style={{marginTop: 22}}>
        <div className="upg-lh"><b>Ваш склад</b><span className="mu">в договоре {items.length}/{CTR_MAX}</span><span className="sp" />{owned.length > 0 && phase === 'idle' && <button className="btn btn-sm btn-ghost" onClick={() => setSel([...owned].sort((a, b) => SKIN[a.skin].price - SKIN[b.skin].price).slice(0, CTR_MAX).map((x) => x.uid))}>Самые дешёвые</button>}</div>
        {!user ? <div className="empty">Войдите, чтобы составить контракт <br /><br /><button className="btn btn-steam" onClick={() => useUI.getState().open('login')}>Войти</button></div>
          : !owned.length ? <div className="empty"><img src="brand/emblem.webp" alt="" />На складе пусто. <Link to="/" className="or">Откройте пару кейсов</Link></div>
          : <div className="igrid sm">{owned.map((it) => <ItemCard key={it.uid} skin={it.skin} inv={it} check selected={sel.includes(it.uid)} onClick={() => toggle(it.uid)} />)}</div>}
      </div>
    </div>
  );
}

/** Число «перепечатывается» машинкой при каждом изменении */
const Num = ({v, gold}: {v: number; gold?: boolean}) => <b key={Math.round(v * 100)} className={clsx('cd-num', gold && 'gd')}>{rub(v)}</b>;

/* ---------- текст, который печатается машинкой ---------- */
type Seg = {t: string} | {v: React.ReactNode};
function Typed({segs}: {segs: Seg[]}) {
  const total = segs.reduce((a, s) => a + ('t' in s ? s.t.length : 1), 0);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= total) return;
    const t = setTimeout(() => setN((x) => Math.min(total, x + 2)), 16);
    return () => clearTimeout(t);
  }, [n, total]);
  let left = n;
  const out: React.ReactNode[] = [];
  segs.forEach((s, i) => {
    if (left <= 0) return;
    if ('t' in s) { out.push(<React.Fragment key={i}>{s.t.slice(0, left)}</React.Fragment>); left -= s.t.length; }
    else { out.push(s.v); left -= 1; }
  });
  return <p className="cd-type">{out}{n < total && <i className="cd-caret" />}</p>;
}

/* ---------- подпись на canvas (мышь, тачпад, палец, стилус) ---------- */
type SigApi = {png: () => string | null; clear: () => void; nudge: () => void};
const Signature = React.forwardRef<SigApi, {disabled?: boolean; onChange: (ok: boolean) => void}>(function Signature({disabled, onChange}, ref) {
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const st = useRef({down: false, x: 0, y: 0, mx: 0, my: 0, w: 2.4, len: 0, pts: 0, t: 0});
  const ok = useRef(false);
  const setup = () => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1c3c8c'; g.fillStyle = '#1c3c8c';
  };
  useEffect(() => { setup(); }, []);
  const clear = () => {
    const c = cv.current;
    if (!c) return;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    st.current.len = 0; st.current.pts = 0;
    if (ok.current) { ok.current = false; onChange(false); }
  };
  React.useImperativeHandle(ref, () => ({
    clear,
    nudge: () => { const w = wrap.current; if (!w) return; w.classList.remove('nudge'); void w.offsetWidth; w.classList.add('nudge'); },
    png: () => {
      const c = cv.current;
      if (!c || !ok.current) return null;
      // сохраняем в 1×, без фона: подпись лёгкая (обычно 5–20 КБ)
      const r = c.getBoundingClientRect();
      const o = document.createElement('canvas');
      o.width = Math.min(640, Math.round(r.width)); o.height = Math.round((o.width / r.width) * r.height);
      o.getContext('2d')!.drawImage(c, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    },
  }));
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  const down = (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    cv.current!.setPointerCapture(e.pointerId);
    const p = pos(e);
    Object.assign(st.current, {down: true, x: p.x, y: p.y, mx: p.x, my: p.y, w: 2.4, t: performance.now()});
    const g = cv.current!.getContext('2d')!;
    g.beginPath(); g.arc(p.x, p.y, 1.2, 0, Math.PI * 2); g.fill();
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s.down || disabled) return;
    const g = cv.current!.getContext('2d')!;
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() || [e.nativeEvent];
    for (const ev of evs) {
      const r = cv.current!.getBoundingClientRect();
      const p = {x: ev.clientX - r.left, y: ev.clientY - r.top};
      const now = performance.now();
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (d < 0.8) continue;
      // чем быстрее ведём — тем тоньше линия, как у настоящей ручки
      const v = d / Math.max(1, now - s.t);
      const press = ev.pointerType === 'pen' && ev.pressure > 0 ? 0.6 + ev.pressure : 1;
      const w = Math.max(0.9, Math.min(3.4, (3.2 - v * 1.1) * press));
      s.w = s.w * 0.65 + w * 0.35;
      const mx = (s.x + p.x) / 2, my = (s.y + p.y) / 2;
      g.lineWidth = s.w;
      g.beginPath(); g.moveTo(s.mx, s.my); g.quadraticCurveTo(s.x, s.y, mx, my); g.stroke();
      s.mx = mx; s.my = my; s.x = p.x; s.y = p.y; s.t = now;
      s.len += d; s.pts++;
    }
    if (!ok.current && s.len > 70 && s.pts > 10) { ok.current = true; onChange(true); }
  };
  const up = () => { st.current.down = false; };
  return (
    <div ref={wrap} className={clsx('cd-pad', disabled && 'off')}>
      <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} aria-label="Поле для подписи" />
      <span className="cd-x">✕</span>
      {!ok.current && !disabled && <span className="cd-hint">распишитесь мышкой или пальцем</span>}
    </div>
  );
});

/** Круглая печать порта с «чернильной» неровностью */
function Seal({no}: {no: string}) {
  return (
    <motion.svg className="cd-seal" viewBox="0 0 200 200" initial={{scale: 2.4, opacity: 0, rotate: -34}} animate={{scale: 1, opacity: 0.92, rotate: -14}} transition={{type: 'spring', stiffness: 520, damping: 22}}>
      <defs>
        <filter id="ink"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" result="d" /><feComponentTransfer in="n" result="m"><feFuncA type="discrete" tableValues="1 1 1 0.35 1 1" /></feComponentTransfer><feComposite in="d" in2="m" operator="in" /></filter>
        <path id="sealc" d="M100 100 m-72 0 a72 72 0 1 1 144 0 a72 72 0 1 1 -144 0" />
      </defs>
      <g filter="url(#ink)" fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="94" strokeWidth="5" />
        <circle cx="100" cy="100" r="84" strokeWidth="1.6" />
        <circle cx="100" cy="100" r="54" strokeWidth="1.6" />
        <text fill="currentColor" stroke="none" fontSize="15" fontWeight="700" letterSpacing="2.4" fontFamily="var(--fh), sans-serif"><textPath href="#sealc">KONTRA · ТОРГОВЫЙ ПОРТ · ОТДЕЛ ОБМЕНА ·</textPath></text>
        <text x="100" y="98" textAnchor="middle" fill="currentColor" stroke="none" fontSize="17" fontWeight="800" fontFamily="var(--fd), sans-serif">ИСПОЛНЕНО</text>
        <text x="100" y="118" textAnchor="middle" fill="currentColor" stroke="none" fontSize="10.5" fontWeight="700" fontFamily="var(--fh), sans-serif">KC-{no}</text>
        <path d="M60 128h80" strokeWidth="1.4" />
      </g>
    </motion.svg>
  );
}
