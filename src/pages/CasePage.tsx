import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {CASE, RARITY, SKIN, CAT_LABEL, RISK_LABEL, caseImg, fullName} from '../data/catalog';
import {caseOdds, multOf, officialTiles, pickByRoll} from '../lib/chances';
import {buildLane, idleLane, LEN_H, LEN_V, WIN_H, WIN_V, tierOf} from '../lib/reel';
import {requireAuth, useFeed, useStore, useUI, usePriceOf, type SrcType} from '../store';
import Reels from '../components/Reels';
import ItemCard, {RareTile, SealTile} from '../components/ItemCard';
import {TAPE} from '../components/CaseCard';
import RareReveal from '../components/RareReveal';
import GoldenSeal from '../components/GoldenSeal';
import {Lever, Rays, SecH, Seg, hms, useNow, Ava} from '../components/ui';
import {I, SteamLogo} from '../components/Icons';
import {rub, num, ago, pct} from '../lib/format';
import {api, errToast} from '../lib/api';
import {sfx} from '../lib/sound';
import {burst, confetti} from '../lib/fx';
import {dropFx, fxTier, type FxTier} from '../lib/dropfx';
import NotFound from './NotFound';

type Res = {skin: string; src: SrcType; uid?: string; sold?: boolean};
type Phase = 'idle' | 'opening' | 'spin' | 'seal' | 'reveal' | 'result';

export default function CasePage() {
  const {id = ''} = useParams();
  const c = CASE[id];
  if (!c) return <NotFound />;
  return <CaseView key={id} id={id} />;
}

function CaseView({id}: {id: string}) {
  const c = CASE[id];
  const price = usePriceOf(id);
  const user = useStore((s) => s.user);
  const balance = useStore((s) => s.balance);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const rtp = useStore((s) => s.cfg.rtp);
  const sealShare = useStore((s) => s.cfg.seal);
  const force0 = useStore((s) => s.force);
  const nav = useNavigate();
  const daily = useStore((s) => s.daily);
  const limitLeft = useStore((s) => s.cfg.limitLeft[id]);
  const opens = useStore((s) => s.caseOpens[id] || 0);
  const drops = useFeed((s) => s.drops);
  const now = useNow(1000);
  const isDaily = id === 'daily', isGold = id === 'gold';
  const [n, setN] = useState(1);
  const [phase, setPhase] = useState<Phase>('idle');
  const [lanes, setLanes] = useState<string[][]>(() => [idleLane(id, LEN_H)]);
  const [spinKey, setSpinKey] = useState(0);
  const [results, setResults] = useState<Res[]>([]);
  const [reveal, setReveal] = useState<null | 'red' | 'gold'>(null);
  const [sealI, setSealI] = useState<number | null>(null);
  const wins = useRef<(Res & {gold?: string})[]>([]);
  const meRef = useRef<any>(null);
  const release = useRef<null | (() => void)>(null);
  const busyRef = useRef(false);
  useEffect(() => () => { release.current?.(); }, []);
  const [rareOpen, setRareOpen] = useState(false);
  const vertical = lanes.length > 1;

  const odds = useMemo(() => caseOdds(c, price, rtp, sealShare), [c, price, rtp, sealShare]);
  const tiles = useMemo(() => (c.off ? officialTiles(c, odds) : null), [c, odds]);
  const pSeal = odds.pSeal;
  const minP = SKIN[odds.ids[odds.ids.length - 1]].price, maxP = SKIN[odds.ids[0]].price;
  const cd = isDaily ? Math.max(0, 864e5 - (now - daily)) : 0;
  const soldOut = c.limit !== undefined && (limitLeft ?? 0) <= 0;
  const total = price * n;

  useEffect(() => { document.title = `${c.name} — кейс CS2 | KONTRA`; return () => { document.title = 'KONTRA — кейсы CS2, батлы и апгрейды'; }; }, [c.name]);

  const changeN = (v: number) => {
    if (phase !== 'idle' && phase !== 'result') return;
    setN(v);
    setPhase('idle');
    setSpinKey(0);
    setLanes(Array.from({length: v}, () => idleLane(id, v > 1 ? LEN_V : LEN_H)));
  };

  const open = async () => {
    if (!requireAuth() || busyRef.current) return;
    const sec = document.querySelector('section.cp');
    if (sec && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({behavior: 'smooth', block: 'start'});
    const st = useStore.getState();
    if (isGold && force0 !== 'seal' && force0 !== 'gold') return;
    if (isDaily && cd > 0) { useUI.getState().toast('Ежедневный кейс уже открыт сегодня', 'err'); return; }
    if (soldOut) return;
    if (!isDaily && !isGold && st.balance < total) {
      sfx.lose();
      useUI.getState().toast('Недостаточно средств на балансе', 'err');
      useUI.getState().open('deposit', {depositAmount: total - st.balance});
      return;
    }
    // результат решает сервер; пока крутится рулетка, обновления аккаунта придерживаем, чтобы не заспойлерить дроп
    busyRef.current = true;
    release.current?.();
    release.current = st.hold();
    setResults([]);
    setPhase('opening');
    sfx.open();
    const t0 = Date.now();
    let r: {results: {skin: string; seal: boolean; uid: string}[]; me: any};
    try {
      r = await api('/cases/' + id + '/open', {n: isDaily || isGold ? 1 : n, fast: settings.fast}, {defer: true});
    } catch (e) {
      release.current?.(); release.current = null; busyRef.current = false;
      setPhase('idle');
      errToast(e, total);
      return;
    }
    meRef.current = r.me;
    // баланс списываем сразу, предметы покажем после анимации
    if (r.me) useStore.getState().applyBalance(r.me.balance);
    wins.current = r.results.map((x) => ({skin: x.seal ? 'seal' : x.skin, src: x.seal ? 'gold' : 'case', uid: x.uid, gold: x.seal ? x.skin : undefined}));
    setTimeout(() => {
      setLanes(wins.current.map((w) => buildLane(id, w.skin, n > 1 ? LEN_V : LEN_H, n > 1 ? WIN_V : WIN_H)));
      setSpinKey((k) => k + 1);
      setPhase('spin');
    }, Math.max(0, (settings.fast ? 260 : 720) - (Date.now() - t0)));
  };

  const onLanded = () => {
    const seals = wins.current.map((w, i) => (w.skin === 'seal' ? i : -1)).filter((i) => i >= 0);
    if (seals.length) {
      setTimeout(() => { setSealI(seals[0]); setPhase('seal'); }, 500);
    } else setTimeout(finalize, settings.fast ? 200 : 450);
  };
  const onSealDone = (skin: string) => {
    if (sealI === null) return;
    wins.current[sealI] = {...wins.current[sealI], skin, src: 'gold'};
    const next = wins.current.findIndex((w) => w.skin === 'seal');
    if (next >= 0) { setSealI(null); setTimeout(() => setSealI(next), 50); }
    else { setSealI(null); finalize(); }
  };
  const finalize = () => {
    const res = wins.current.map((w) => ({skin: w.skin, src: w.src, uid: w.uid}));
    wins.current = res;
    if (meRef.current) useStore.getState().applyMe(meRef.current, true);
    meRef.current = null;
    release.current?.(); release.current = null; busyRef.current = false;
    setResults(res);
    const lvl = Math.max(...res.map((r) => (r.src === 'gold' ? 1 : wowOf(r.skin))));
    if (useStore.getState().settings.anim && lvl >= 2) { setReveal(lvl >= 3 ? 'gold' : 'red'); setPhase('reveal'); }
    else showResult();
  };
  /** Насколько «громко» показывать дроп: 3 — золотая анимация, 2 — красная, 1 — салют, 0 — тихо (минус) */
  const wowOf = (skin: string) => {
    const m = multOf(skin, id, price);
    const r = SKIN[skin].rarity, t = RARITY[r].tier;
    if (((r === 'gold' || r === 'contraband') && m >= 2) || m >= 25) return 3;
    if (m >= 5 && t >= 4) return 2;
    return m >= 2 ? 1 : 0;
  };
  const showResult = () => {
    setReveal(null);
    setPhase('result');
    const res = wins.current;
    const best = res.reduce((a, r) => (SKIN[r.skin].price > SKIN[a.skin].price ? r : a), res[0]);
    const lvl = Math.max(...res.map((r) => (r.src === 'gold' ? 3 : wowOf(r.skin))));
    const total = res.reduce((a, r) => a + SKIN[r.skin].price, 0);
    sfx.win(total >= price * n ? Math.max(3, tierOf(best.skin)) : Math.min(2, tierOf(best.skin)));
    // уровень эффекта — по самому редкому дропу; золотая печать всегда «золото»
    const RANK: FxTier[] = ['pink', 'red', 'gold'];
    const fx = res.reduce<FxTier | null>((a, r) => {
      const t = r.src === 'gold' ? 'gold' : fxTier(r.skin);
      return t && (!a || RANK.indexOf(t) > RANK.indexOf(a)) ? t : a;
    }, null);
    setTimeout(() => {
      if (fx) dropFx(fx, {el: document.querySelector('.cp-res')});
      if (lvl >= 3) confetti(['#ffc233', '#fff4cf', '#ff8a00', '#ffffff']);
      else if (lvl >= 1) burst({x: innerWidth / 2, y: innerHeight * 0.45, colors: ['#fff', RARITY[SKIN[best.skin].rarity].color], n: lvl >= 2 ? 110 : 70, speed: 12});
    }, 250);
  };

  const sellOne = async (i: number) => {
    const r = results[i];
    if (!r.uid || r.sold) return;
    try {
      const v = await api<{sum: number}>('/items/sell', {uids: [r.uid]});
      sfx.coin();
      useUI.getState().toast(`+${rub(v.sum)} на баланс`, 'ok');
      setResults((rs) => rs.map((x, k) => (k === i ? {...x, sold: true} : x)));
    } catch (e) { errToast(e); }
  };
  const sellAll = async () => {
    const ids = results.filter((r) => !r.sold && r.uid).map((r) => r.uid!);
    if (!ids.length) return;
    try {
      const v = await api<{sum: number}>('/items/sell', {uids: ids});
      sfx.coin();
      useUI.getState().toast(`Продано на ${rub(v.sum)}`, 'ok');
      setResults((rs) => rs.map((x) => ({...x, sold: true})));
    } catch (e) { errToast(e); }
  };
  const back = () => { setPhase('idle'); setSpinKey(0); setLanes(Array.from({length: n}, () => idleLane(id, n > 1 ? LEN_V : LEN_H))); };

  const resSum = results.filter((r) => !r.sold).reduce((a, r) => a + SKIN[r.skin].price, 0);
  const resTop = results.length ? RARITY[SKIN[results.reduce((a, r) => (tierOf(r.skin) > tierOf(a.skin) ? r : a), results[0]).skin].rarity].color : '#fff';
  const busy = phase === 'opening' || phase === 'spin' || phase === 'seal' || phase === 'reveal';
  const recent = drops.filter((d) => d.caseId === id).slice(0, 10);

  let cta: React.ReactNode;
  if (!user) cta = <button className="btn btn-steam btn-xl" onClick={() => useUI.getState().open('login')}><SteamLogo className="ico" />Войдите, чтобы открыть</button>;
  else if (isGold) cta = <div className="cp-lock"><img src="fx/seal.webp" alt="" />Открывается только Золотой пломбой — она может выпасть в любом платном кейсе</div>;
  else if (soldOut) cta = <button className="btn btn-ghost btn-xl" disabled>Тираж закончился</button>;
  else if (isDaily && cd > 0) cta = <button className="btn btn-ghost btn-xl" disabled><I.clock className="ico" />Через {hms(cd)}</button>;
  else if (!isDaily && balance < total) cta = <button className="btn btn-or btn-xl" onClick={() => useUI.getState().open('deposit', {depositAmount: total - balance})}><I.plus className="ico" />Пополнить на {rub(Math.ceil(total - balance))}</button>;
  else cta = <button className="btn btn-or btn-xl cp-open" onClick={open} disabled={busy}>{busy ? 'Открываем…' : isDaily ? 'Открыть бесплатно' : <>Открыть {n > 1 ? `×${n} ` : ''}за <span className="price">{rub(total)}</span></>}</button>;

  return (
    <div className="wrap cpage" style={{'--ac': c.accent} as any}>
      <div className="crumbs"><Link to="/">Кейсы</Link><span>/</span><span>{CAT_LABEL[c.cat]}</span><span>/</span><span className="mu">{c.name}</span></div>
      <section className={clsx('cp panel grain', 'ph-' + phase)}>
        <div className="cp-bg"><div className="cp-grid" /></div>
        <div className="cp-head">
          <div>
            <h1 className="disp">{c.name}</h1>
            <p className="mu">{c.desc}</p>
          </div>
          <div className="cp-chips">
            {c.badge && <span className={'tape tape-' + c.badge} style={{position: 'relative', '--r': '-3deg'} as any}>{TAPE[c.badge]}</span>}
            <span className="chip">{tiles ? `${tiles.reg.length} скинов + ★` : `${odds.ids.length} предметов`}</span>
            <span className="chip">{rub(minP)} — {rub(maxP)}</span>
            {opens > 0 && <span className="chip" style={{'--cc': 'var(--or)'} as any}>Вы открыли: {num(opens)}</span>}
          </div>
        </div>
        <div className={clsx('cp-main', vertical && phase !== 'idle' && phase !== 'opening' && 'tall')}>
          <AnimatePresence mode="wait">
            {(phase === 'idle' || phase === 'opening') && (
              <motion.div key="art" className="cp-art" initial={{opacity: 0, scale: 0.92}} animate={{opacity: 1, scale: 1}} exit={{opacity: 0, scale: 1.25, filter: 'brightness(3)'}} transition={{duration: 0.35}}>
                <Rays color={c.accent} />
                <div className="cp-floor" />
                <img src={caseImg(id)} alt={c.name} className={clsx('cp-img', phase === 'opening' && 'opening')} draggable={false} />
                {c.limit !== undefined && (
                  <div className="cp-limit"><span>Осталось <b>{limitLeft ?? 0}</b> из {c.limit}</span><div className="pbar gold"><i style={{width: `${((limitLeft ?? 0) / c.limit) * 100}%`}} /></div></div>
                )}
              </motion.div>
            )}
            {(phase === 'spin' || phase === 'seal' || phase === 'reveal') && (
              <motion.div key="reels" className="cp-reels" initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}}>
                <Reels lanes={lanes} win={vertical ? WIN_V : WIN_H} vertical={vertical} spinKey={spinKey} duration={vertical ? (settings.fast ? 2000 : 5200) : settings.fast ? 2200 : 6600} onDone={onLanded} />
              </motion.div>
            )}
            {phase === 'result' && (
              <motion.div key="res" className="cp-res" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
                <Rays color={resTop} />
                <div className={'res-grid n' + results.length}>
                  {results.map((r, i) => {
                    const inv = useStore.getState().inv.find((x) => x.uid === r.uid);
                    return (
                      <motion.div key={i} className="res-it" initial={{rotateY: 100, opacity: 0, y: 40}} animate={{rotateY: 0, opacity: 1, y: 0}} transition={{delay: i * 0.14, type: 'spring', stiffness: 140, damping: 15}}>
                        {r.src === 'gold' && <span className="res-src"><img src="fx/seal.webp" alt="" />Из Золотого контейнера</span>}
                        <ItemCard skin={r.skin} inv={inv} className="big" off={r.sold} stamp={r.sold ? 'Продано' : undefined} onClick={() => inv && useUI.getState().open('item', {item: {uid: inv.uid}})} />
                        <button className="btn btn-sm btn-ghost" onClick={() => sellOne(i)} disabled={r.sold}>{r.sold ? 'Продано' : <>Продать · {rub(SKIN[r.skin].price)}</>}</button>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="cp-ctrl">
          {phase === 'result' ? (
            <div className="cp-resact">
              <button className="btn btn-ghost btn-lg" onClick={back}><I.back className="ico" />К кейсу</button>
              <button className="btn btn-line btn-lg" onClick={sellAll} disabled={!resSum}>Продать всё · {rub(resSum)}</button>
              {!isDaily && !isGold && <button className="btn btn-or btn-lg" onClick={open} disabled={balance < total}>Ещё раз · {rub(total)}</button>}
            </div>
          ) : (
            <>
              <div className="cp-opts">
                {!isDaily && !isGold && <Seg value={n} onChange={changeN} options={[1, 2, 3, 4, 5].map((v) => ({v, l: '×' + v}))} />}
                <Lever on={settings.fast} onChange={(v) => setSettings({fast: v})}>Быстро</Lever>
              </div>
              <div className="cp-cta">{cta}</div>
              <div className="cp-side">
                {pSeal > 0 && <span className="cp-seal" title="Шанс выпадения Золотой пломбы"><img src="fx/seal.webp" alt="" />Пломба <b>{pct(pSeal * 100)}</b></span>}
                <Link to="/fair" className="cp-fair"><I.shield className="ico" />Честная игра</Link>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="csec" style={{marginTop: 46}}>
        <SecH title="Содержимое" sub={c.off ? `Реальные шансы CS2: 79,92 / 15,98 / 3,2 / 0,64 / 0,26 % · износ по float · StatTrak™ 10 %` : `${odds.ids.length} предметов · шансы рассчитаны под RTP ${Math.round(odds.rtp * 100)}%`} />
        <CaseStats odds={odds} c={c} price={price} />
        <div className="igrid">
          {pSeal > 0 && <SealTile compact={false} chance={pSeal} onClick={() => nav('/case/gold')} />}
          {tiles ? (
            <>
              {tiles.reg.map((t) => (
                <ItemCard key={t.base} skin={t.rep} noWear chance={t.chance * (1 - pSeal)} priceText={rng(t.min, t.max)} onClick={() => useUI.getState().open('item', {item: {skin: t.rep, chance: t.chance * (1 - pSeal), caseId: id}})} />
              ))}
              {tiles.rare.length > 0 && <RareTile chance={tiles.rareChance * (1 - pSeal)} count={tiles.rare.length} open={rareOpen} onClick={() => { sfx.click(); setRareOpen(!rareOpen); }} />}
            </>
          ) : odds.ids.map((sk, i) => (
            <ItemCard key={sk} skin={sk} chance={odds.ch[i] * (1 - pSeal)} onClick={() => useUI.getState().open('item', {item: {skin: sk, chance: odds.ch[i] * (1 - pSeal), caseId: id}})} />
          ))}
        </div>
        {tiles && rareOpen && (
          <div className="rare-list">
            <div className="label" style={{margin: '26px 0 12px'}}>★ Редкие особые предметы · {tiles.rare.length}</div>
            <div className="igrid">
              {tiles.rare.map((t) => (
                <ItemCard key={t.base} skin={t.rep} noWear chance={t.chance * (1 - pSeal)} priceText={rng(t.min, t.max)} onClick={() => useUI.getState().open('item', {item: {skin: t.rep, chance: t.chance * (1 - pSeal), caseId: id}})} />
              ))}
            </div>
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section className="csec">
          <SecH title="Недавно из этого кейса" />
          <div className="recent">
            {recent.map((d) => (
              <div key={d.id} className="rc" style={{'--rc': RARITY[SKIN[d.skin].rarity].color} as any}>
                <img src={SKIN[d.skin].img} alt="" />
                <div className="grow"><b>{fullName(SKIN[d.skin])} <span className="dim">{SKIN[d.skin].wear !== 'VN' ? SKIN[d.skin].wear : ''}</span></b><small className="row"><Ava src={d.user.avatar} size={16} />{d.user.name} · {ago(d.at)}</small></div>
                <span className="hud">{rub(SKIN[d.skin].price)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <AnimatePresence>
        {phase === 'seal' && sealI !== null && <GoldenSeal key={'seal' + sealI} chance={pSeal} win={wins.current[sealI]?.gold} onDone={onSealDone} />}
        {phase === 'reveal' && reveal && <RareReveal key="rr" kind={reveal} onDone={showResult} />}
      </AnimatePresence>
    </div>
  );
}

/** Диапазон цен плитки официального кейса: «89 013 – 317 620 ₽» */
const rng = (a: number, b: number) => (a === b ? rub(a) : `${rub(a).replace(/\u202F₽$/, '')} – ${rub(b)}`);

/** Статистика кейса: окуп, максимальный икс, RTP, риск */
function CaseStats({odds, c, price}: {odds: ReturnType<typeof caseOdds>; c: (typeof CASE)[string]; price: number}) {
  if (!price) return null;
  const risk = c.off ? (odds.profit < 0.12 ? 'Высокий' : 'Средний') : RISK_LABEL[c.risk || 'mid'];
  const lvl = c.off ? (odds.profit < 0.12 ? 3 : 2) : c.risk === 'high' ? 3 : c.risk === 'mid' ? 2 : 1;
  return (
    <div className="cs-stats">
      <div><small>Шанс окупа</small><b className="gn">{pct(odds.profit * 100)}</b><span>предмет дороже кейса</span></div>
      <div><small>Макс. выигрыш</small><b className="gd">×{num(odds.maxX)}</b><span>{rub(odds.maxX * price)}</span></div>
      <div><small>RTP</small><b>{(odds.rtp * 100).toFixed(1)}%</b><span>средний возврат</span></div>
      <div><small>Риск</small><b className={'risk r' + lvl}>{risk}<i /><i /><i /></b><span>{c.off ? 'шансы как в игре' : c.risk === 'fifty' ? 'почти 50/50' : 'разброс дропа'}</span></div>
    </div>
  );
}
