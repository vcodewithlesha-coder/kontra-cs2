import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {CASE, SKIN, RARITY} from '../data/catalog';
import {useBattles, SLOTS, MODE_LABEL, costOf, battleCases, meIn, type BMode, type Battle} from '../store/battles';
import {requireAuth, useStore, useUI, priceOf} from '../store';
import {buildLane, idleLane, LEN_V, WIN_V} from '../lib/reel';
import {api, errToast} from '../lib/api';
import {now} from '../lib/live';
import {B_ROUND, B_SPIN, B_MAX_ROUNDS} from '../lib/rules';
import Reels from '../components/Reels';
import ItemCard from '../components/ItemCard';
import {caseImg, CAT_LABEL, type CaseCat} from '../data/catalog';
import {I} from '../components/Icons';
import {Counter, Lever, SecH, Seg, Ava, Rays} from '../components/ui';
import {rub} from '../lib/format';
import {sfx} from '../lib/sound';
import {confetti} from '../lib/fx';
import {dropFx, fxTier, type FxTier} from '../lib/dropfx';
import NotFound from './NotFound';

function PlayersMini({b}: {b: Battle}) {
  const slots = b.players;
  const me = useStore((s) => s.user?.id);
  return (
    <div className={clsx('bl-pl', b.mode === '2v2' && 'team')}>
      {slots.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && (b.mode !== '2v2' || i === 2) && <span className="bl-vs">vs</span>}
          {p ? <Ava src={p.avatar} size={34} className={clsx(p.id === me && 'me', b.winners?.includes(i) && 'win')} /> : <span className="bl-empty"><I.plus /></span>}
        </React.Fragment>
      ))}
    </div>
  );
}

export function BattlesList() {
  const list = useBattles((s) => s.list);
  const [f, setF] = useState<'all' | 'waiting' | 'running'>('all');
  const nav = useNavigate();
  const shown = list.filter((b) => (f === 'all' ? true : b.status === f));
  const me = useStore((s) => s.user?.id);
  const join = async (b: Battle) => {
    if (!requireAuth()) return;
    const cost = costOf(b);
    if (useStore.getState().balance < cost) { useUI.getState().open('deposit', {depositAmount: cost - useStore.getState().balance}); return; }
    try {
      const r = await api<{battle: Battle}>('/battles/' + b.id + '/join', {});
      useBattles.getState().upsert(r.battle);
      sfx.click();
      nav('/battles/' + b.id);
    } catch (e) { errToast(e, cost); }
  };
  return (
    <div className="wrap battles">
      <div className="bt-hero panel grain" style={{backgroundImage: 'url(hero/battles.webp)'}}>
        <div className="bt-hc">
          <span className="stamp" style={{'--sc': 'var(--rd)'} as any}>Арена</span>
          <h1 className="disp">Батлы</h1>
          <p>Одинаковые кейсы — разная удача. Победитель забирает дроп всех соперников.</p>
          <div className="row" style={{gap: 12, flexWrap: 'wrap'}}>
            <Link to="/battles/new" className="btn btn-or btn-lg"><I.plus className="ico" />Создать батл</Link>
            <span className="mu hud">{list.filter((b) => b.status === 'running').length} идут прямо сейчас</span>
          </div>
        </div>
      </div>
      <SecH title="Активные" sub={`${list.length} батлов`}>
        <Seg value={f} onChange={setF} options={[{v: 'all', l: 'Все'}, {v: 'waiting', l: 'Ждут игроков'}, {v: 'running', l: 'Идут'}]} />
      </SecH>
      <div className="bl">
        <AnimatePresence initial={false}>
          {shown.map((b) => {
            const cost = costOf(b);
            const inIt = !!me && b.players.some((p) => p?.id === me);
            return (
              <motion.div key={b.id} layout className={clsx('bl-row panel', b.status, inIt && 'mine')} initial={{opacity: 0, x: -30}} animate={{opacity: 1, x: 0}} exit={{opacity: 0, x: 30}}>
                <div className="bl-mode"><b>{MODE_LABEL[b.mode]}</b>{b.crazy && <span className="chip rd" style={{'--cc': 'var(--rd)'} as any}>Безумный</span>}</div>
                <PlayersMini b={b} />
                <div className="bl-cases">
                  {b.cases.slice(0, 6).map((c, i) => <img key={i} src={caseImg(c)} alt={CASE[c].name} title={CASE[c].name} className={clsx(i < b.round && 'done', i === b.round && b.status === 'running' && 'cur')} />)}
                  {b.cases.length > 6 && <span className="bl-more">+{b.cases.length - 6}</span>}
                </div>
                <div className="bl-info"><small className="mu">{b.status === 'running' ? `Раунд ${Math.min(b.round + 1, b.cases.length)} из ${b.cases.length}` : b.status === 'done' ? 'Завершён' : `${b.cases.length} раундов`}</small><b>{rub(cost)}</b></div>
                <div className="bl-act">
                  {b.status === 'waiting' && !inIt ? <button className="btn btn-or btn-sm" onClick={() => join(b)}>Войти · {rub(cost)}</button> : <Link to={'/battles/' + b.id} className="btn btn-ghost btn-sm"><I.eye className="ico" />Смотреть</Link>}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function BattleCreate() {
  const [mode, setMode] = useState<BMode>('1v1');
  const [crazy, setCrazy] = useState(false);
  const [cnt, setCnt] = useState<Record<string, number>>({kiosk: 1});
  const [cat, setCat] = useState<CaseCat | 'all'>('all');
  const hidden = useStore((s) => s.cfg.hidden);
  const catV = useStore((s) => s.catV);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const BATTLE_CASES = useMemo(() => battleCases(hidden), [hidden, catV]);
  const cats = useMemo(() => [...new Set(BATTLE_CASES.map((c) => c.cat))] as CaseCat[], [BATTLE_CASES]);
  const shown = cat === 'all' ? BATTLE_CASES : BATTLE_CASES.filter((c) => c.cat === cat || cnt[c.id]);
  const [busy, setBusy] = useState(false);
  const balance = useStore((s) => s.balance);
  const nav = useNavigate();
  const rounds = Object.values(cnt).reduce((a, b) => a + b, 0);
  const cost = Object.entries(cnt).reduce((a, [c, n]) => a + priceOf(c) * n, 0);
  const add = (c: string, d: number) => {
    sfx.click();
    setCnt((s) => {
      const v = Math.max(0, (s[c] || 0) + d);
      if (d > 0 && rounds >= B_MAX_ROUNDS) return s;
      const n = {...s, [c]: v};
      if (!v) delete n[c];
      return n;
    });
  };
  const create = async () => {
    if (!requireAuth() || !rounds || busy) return;
    const st = useStore.getState();
    if (st.balance < cost) { useUI.getState().open('deposit', {depositAmount: cost - st.balance}); return; }
    const cases = Object.entries(cnt).flatMap(([c, n]) => Array(n).fill(c));
    setBusy(true);
    try {
      const r = await api<{battle: Battle}>('/battles', {mode, crazy, cases});
      useBattles.getState().upsert(r.battle);
      sfx.win(2);
      nav('/battles/' + r.battle.id);
    } catch (e) { errToast(e, cost); setBusy(false); }
  };
  const MODES: {v: BMode; d: string}[] = [{v: '1v1', d: 'Дуэль'}, {v: '1v1v1', d: 'Трое'}, {v: '1v1v1v1', d: 'Каждый сам за себя'}, {v: '2v2', d: 'Команды'}];
  return (
    <div className="wrap bcreate">
      <div className="crumbs"><Link to="/battles">Батлы</Link><span>/</span><span className="mu">Новый батл</span></div>
      <SecH title="Новый батл" sub="До 10 раундов · игроки открывают одинаковые кейсы" />
      <div className="bc-modes">
        {MODES.map((m) => (
          <button key={m.v} className={clsx('bc-mode panel', mode === m.v && 'on')} onClick={() => { sfx.click(); setMode(m.v); }}>
            <div className="bc-dots">{Array.from({length: SLOTS[m.v]}, (_, i) => <i key={i} className={clsx(m.v === '2v2' && i >= 2 && 'b')} />)}</div>
            <b>{MODE_LABEL[m.v]}</b><small>{m.d}</small>
          </button>
        ))}
        <div className="bc-crazy panel">
          <Lever on={crazy} onChange={setCrazy}>Безумный режим</Lever>
          <small className="mu">Побеждает игрок с наименьшим дропом</small>
        </div>
      </div>
      <div className="cnav bc-cats">
        <button className={clsx(cat === 'all' && 'on')} onClick={() => setCat('all')}>Все <small>{BATTLE_CASES.length}</small></button>
        {cats.map((k) => <button key={k} className={clsx(cat === k && 'on')} onClick={() => { sfx.click(); setCat(k); }}>{CAT_LABEL[k]}</button>)}
      </div>
      <div className="bc-grid">
        {shown.map((c) => {
          const v = cnt[c.id] || 0;
          return (
            <div key={c.id} className={clsx('bc-case panel', v && 'on')} style={{'--ac': c.accent} as any}>
              <img src={caseImg(c.id)} alt="" loading="lazy" decoding="async" onClick={() => add(c.id, 1)} />
              <b>{c.name}</b>
              <span className="hud">{rub(priceOf(c.id))}</span>
              <div className="bc-cnt">
                <button onClick={() => add(c.id, -1)} disabled={!v}><I.minus /></button>
                <span>{v}</span>
                <button onClick={() => add(c.id, 1)} disabled={rounds >= B_MAX_ROUNDS}><I.plus /></button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bc-bar panel glass">
        <div><small className="mu">Раундов</small><b>{rounds} / {B_MAX_ROUNDS}</b></div>
        <div><small className="mu">Режим</small><b>{MODE_LABEL[mode]}{crazy ? ' · безумный' : ''}</b></div>
        <div><small className="mu">Стоимость входа</small><b className="or">{rub(cost)}</b></div>
        <span className="sp" />
        <button className="btn btn-or btn-lg" onClick={create} disabled={!rounds || busy}>{balance < cost && useStore.getState().user ? 'Пополнить и создать' : 'Создать батл'}</button>
      </div>
    </div>
  );
}

export function Arena() {
  const {id = ''} = useParams();
  const b = useBattles((s) => s.list.find((x) => x.id === id));
  const ready = useBattles((s) => s.ready);
  const [miss, setMiss] = useState(false);
  // батла нет в живом списке (завершён давно или открыт по ссылке) — спрашиваем сервер
  useEffect(() => {
    if (b || !ready) return;
    let off = false;
    api<{battle: Battle}>('/battles/' + id, undefined, {defer: true}).then((r) => { if (!off) useBattles.getState().upsert(r.battle); }).catch(() => { if (!off) setMiss(true); });
    return () => { off = true; };
  }, [id, b, ready]);
  if (!b) return miss ? <NotFound /> : <div className="wrap arena"><div className="ar-wait static"><span className="spin" /><b>Загружаем батл…</b></div></div>;
  return <ArenaView key={id} id={id} />;
}

/* Таймлайн батла задаёт сервер: раунд k крутится с startAt + k·B_ROUND в течение B_SPIN.
   Клиент только проигрывает его по серверным часам — зритель, зашедший посреди батла, видит то же самое. */
function ArenaView({id}: {id: string}) {
  const b = useBattles((s) => s.list.find((x) => x.id === id))!;
  const user = useStore((s) => s.user);
  const nav = useNavigate();
  const slots = SLOTS[b.mode];
  const [lanes, setLanes] = useState<string[][]>(() => b.players.map(() => idleLane(b.cases[0], LEN_V)));
  const [spinKey, setSpinKey] = useState(0);
  const [dur, setDur] = useState(B_SPIN);
  const [T, setT] = useState(now());
  const spun = useRef(-1);
  const cheered = useRef(false);
  const lastCount = useRef(0);
  const meIdx = user ? b.players.findIndex((p) => p?.id === user.id) : -1;
  const inIt = meIdx >= 0;

  useEffect(() => {
    const t = setInterval(() => setT(now()), 100);
    return () => clearInterval(t);
  }, []);

  const started = b.status === 'running' || b.status === 'done';
  const st0 = b.startAt || 0;
  const n = b.cases.length;
  const count = b.status === 'running' && T < st0 ? Math.ceil((st0 - T) / 1000) : null;
  const rIdx = started && T >= st0 ? Math.min(n - 1, Math.floor((T - st0) / B_ROUND)) : 0;
  const inSpin = b.status === 'running' && T >= st0 && T < st0 + rIdx * B_ROUND + B_SPIN;
  // сколько раундов уже «приземлилось» на экране
  const landed = b.status === 'done' && (!st0 || T >= st0 + (n - 1) * B_ROUND + B_SPIN) ? n
    : !started || T < st0 ? 0 : Math.min(b.drops.length, rIdx + (inSpin ? 0 : 1));
  const shown = b.drops.slice(0, landed);
  const t = b.players.map((_, i) => shown.reduce((a, r) => a + (r[i] ? SKIN[r[i]].price : 0), 0));
  const pot = t.reduce((a, v) => a + v, 0);
  const finished = b.status === 'done' && landed >= n;

  // отсчёт перед стартом
  useEffect(() => {
    if (count === null) return;
    if (count !== lastCount.current) { lastCount.current = count; sfx.tick(0.8); }
  }, [count]);
  // старт раунда: строим ленты с уже известным сервером дропом и докручиваем до нужного момента
  useEffect(() => {
    if (!inSpin || spun.current === rIdx) return;
    const row = b.drops[rIdx];
    if (!row) return;
    spun.current = rIdx;
    if (rIdx === 0) sfx.whoosh();
    const left = st0 + rIdx * B_ROUND + B_SPIN - now();
    setDur(Math.max(500, left));
    setLanes(row.map((w) => buildLane(b.cases[rIdx], w, LEN_V, WIN_V, false)));
    setSpinKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inSpin, rIdx, b.drops.length]);
  // зашли после окончания — сразу показываем последний раунд
  useEffect(() => {
    if (spun.current >= 0 || !finished || !b.drops[n - 1]) return;
    spun.current = n - 1;
    setLanes(b.drops[n - 1].map((w) => buildLane(b.cases[n - 1], w, LEN_V, WIN_V, false)));
    setDur(1);
    setSpinKey(1);
    cheered.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);
  useEffect(() => {
    if (!finished || cheered.current) return;
    cheered.current = true;
    if (!inIt) return;
    if (b.winners?.includes(meIdx)) {
      const take = b.mode === '2v2' ? b.drops.flatMap((r) => [r[meIdx], r[(meIdx + 2) % 4]]) : b.drops.flat();
      sfx.win(6); confetti();
      const RANK: FxTier[] = ['win', 'pink', 'red', 'gold'];
      const fx = take.reduce<FxTier>((a, s) => { const t = fxTier(s); return t && RANK.indexOf(t) > RANK.indexOf(a) ? t : a; }, 'win');
      dropFx(fx, {label: 'Победа'});
      useUI.getState().toast(`Победа! ${take.length} предметов на ${rub(take.reduce((a, s) => a + SKIN[s].price, 0))} — в инвентаре`, 'gold');
    } else sfx.lose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);
  // участник ждёт соперников: если никто не зашёл за ~8 секунд, зовём бота
  const filled = b.players.filter(Boolean).length;
  useEffect(() => {
    if (b.status !== 'waiting' || !inIt || b.creator !== user?.id) return;
    const tm = setTimeout(() => { if (document.visibilityState === 'visible') addBot(); }, 6000 + Math.random() * 4000);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.status, filled, inIt]);

  const onDone = () => {
    const row = b.drops[spun.current];
    if (!row) return;
    const top = Math.max(...row.map((s) => RARITY[SKIN[s].rarity].tier));
    if (top >= 5) sfx.win(top);
  };
  const addBot = async (slot?: number, all?: boolean) => {
    try {
      const r = await api<{battle: Battle}>('/battles/' + id + '/bot', slot !== undefined ? {slot} : all ? {all: true} : {}, {defer: true});
      useBattles.getState().upsert(r.battle);
      sfx.stamp();
    } catch (e) { errToast(e); }
  };
  const takeSeat = async (i: number) => {
    if (!requireAuth()) return;
    const cost = costOf(b);
    if (useStore.getState().balance < cost) { useUI.getState().open('deposit', {depositAmount: cost - useStore.getState().balance}); return; }
    try {
      const r = await api<{battle: Battle}>('/battles/' + id + '/join', {slot: i});
      useBattles.getState().upsert(r.battle);
      sfx.click();
    } catch (e) { errToast(e, cost); }
  };
  const cancel = async () => {
    try {
      await api('/battles/' + id + '/cancel', {});
      useUI.getState().toast('Батл отменён, деньги вернулись на баланс', 'ok');
      nav('/battles');
    } catch (e) { errToast(e); }
  };
  const round = started ? (T < st0 ? 0 : rIdx) : 0;

  const curCase = b.cases[round];
  const won = finished && meIdx >= 0 && b.winners?.includes(meIdx);
  return (
    <div className="wrap arena">
      <div className="crumbs"><Link to="/battles">Батлы</Link><span>/</span><span className="mu">{MODE_LABEL[b.mode]} · #{b.id.slice(1, 7).toUpperCase()}</span></div>
      <div className="ar-head panel glass">
        <div className="ar-hm"><b className="disp">{MODE_LABEL[b.mode]}</b>{b.crazy && <span className="chip rd" style={{'--cc': 'var(--rd)'} as any}>Безумный режим</span>}</div>
        <div className="ar-cases">
          {b.cases.map((c, i) => (
            <div key={i} className={clsx('ar-c', i < landed && 'done', i === round && b.status === 'running' && T >= st0 && i >= landed && 'cur')}>
              <img src={caseImg(c)} alt="" /><span>{i + 1}</span>
            </div>
          ))}
        </div>
        <div className="ar-pot"><small className="mu">Банк</small><b><Counter value={pot} /></b><small className="mu">Вход {rub(costOf(b))}</small></div>
      </div>

      <div className={clsx('ar-board', b.mode === '2v2' && 'team')} style={{'--n': slots} as any}>
        <div className="ar-players">
          {b.players.map((p, i) => (
            <div key={i} className={clsx('ar-p', i === meIdx && 'me', finished && (b.winners?.includes(i) ? 'win' : 'lose'), b.mode === '2v2' && (i < 2 ? 'ta' : 'tb'))}>
              {p ? (
                <motion.div className="ar-pi" initial={{scale: 0.6, opacity: 0}} animate={{scale: 1, opacity: 1}} transition={{type: 'spring', stiffness: 300, damping: 18}}>
                  <Ava src={p.avatar} size={48} lv={p.level} />
                  <div className="grow">{p.bot ? <b>{p.name}</b> : <Link to={'/user/' + p.id} className="ar-pn"><b>{p.name}</b></Link>}<small className="mu">{i === meIdx ? 'Вы' : p.bot ? 'Игрок' : 'Игрок KONTRA'}{b.mode === '2v2' ? (i < 2 ? ' · Команда A' : ' · Команда B') : ''}</small></div>
                  <b className="ar-t"><Counter value={t[i]} /></b>
                </motion.div>
              ) : (
                <div className="ar-pi empty">
                  <span className="bl-empty big"><I.user /></span>
                  <div className="grow"><b>Свободно</b><small className="mu">Ждём игрока…</small></div>
                  {b.status !== 'waiting' ? null : inIt ? <button className="btn btn-sm btn-ghost" onClick={() => addBot(i)}>Позвать бота</button> : user ? <button className="btn btn-sm btn-or" onClick={() => takeSeat(i)}>Занять · {rub(costOf(b))}</button> : <button className="btn btn-sm btn-steam" onClick={() => useUI.getState().open('login')}>Войти</button>}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="ar-reels">
          <Reels lanes={lanes} win={WIN_V} vertical spinKey={spinKey} duration={dur} stagger={60} onDone={onDone} />
          {b.mode === '2v2' && <span className="ar-vs">VS</span>}
          <AnimatePresence>
            {count !== null && <motion.div key={count} className="ar-count" initial={{scale: 2, opacity: 0}} animate={{scale: 1, opacity: 1}} exit={{scale: 0.5, opacity: 0}}>{count}</motion.div>}
            {b.status === 'waiting' && (
              <motion.div className="ar-wait" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
                <img src={caseImg(curCase)} alt="" /><b>Ожидаем игроков {filled}/{slots}</b>
                {inIt && (
                  <div className="row" style={{gap: 8, justifyContent: 'center'}}>
                    <button className="btn btn-sm btn-ghost" onClick={() => addBot(undefined, true)}><I.users className="ico" />Заполнить ботами</button>
                    {b.creator === user?.id && <button className="btn btn-sm btn-ghost" onClick={cancel}><I.x className="ico" />Отменить</button>}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="ar-drops">
          {b.players.map((_, i) => (
            <div key={i} className="ar-dc">
              {[...shown].reverse().map((r, k) => r[i] && (
                <motion.div key={shown.length - k} initial={{opacity: 0, y: -20, scale: 0.8}} animate={{opacity: 1, y: 0, scale: 1}}>
                  <ItemCard skin={r[i]} />
                </motion.div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {finished && (
          <motion.div className="ar-end panel glass grain" initial={{y: 40, opacity: 0}} animate={{y: 0, opacity: 1}}>
            <Rays color={won ? '#ffc233' : '#ff4651'} />
            <div className="ar-endc">
              {meIdx >= 0 ? <span className="stamp" style={{'--sc': won ? 'var(--gd)' : 'var(--rd)'} as any}>{won ? 'Победа' : 'Поражение'}</span> : <span className="stamp">Итог</span>}
              <div className="row" style={{justifyContent: 'center', gap: 10}}>
                {b.winners?.map((w) => b.players[w] && <Ava key={w} src={b.players[w]!.avatar} size={56} />)}
              </div>
              <b className="disp">{b.winners?.map((w) => b.players[w]?.name).join(' и ')}</b>
              <span className="mu">забира{b.winners && b.winners.length > 1 ? 'ют' : 'ет'} банк <b className="gd">{rub(pot)}</b></span>
              <div className="row" style={{justifyContent: 'center', gap: 10, marginTop: 8}}>
                <Link to="/battles/new" className="btn btn-or">Новый батл</Link>
                <button className="btn btn-ghost" onClick={() => nav('/battles')}>К списку</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
