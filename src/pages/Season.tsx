import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import clsx from 'clsx';
import {motion} from 'framer-motion';
import {requireAuth, useStore, useUI} from '../store';
import {api, errToast} from '../lib/api';
import {I} from '../components/Icons';
import {Avatar, Badge, coverProps} from '../components/Social';
import {Counter, SecH, useNow} from '../components/ui';
import {BY_PRICE} from '../data/catalog';
import {COVERS, FRAMES, BADGES} from '../lib/rules';
import {EVENT_THEMES, seasonLevel, xpMul, type Reward} from '../lib/season';
import {num, plural, rub} from '../lib/format';
import {dropFx} from '../lib/dropfx';
import {sfx} from '../lib/sound';

/* Сезонный пропуск: 30 уровней, бесплатный и премиум-трек, опыт за игру (1 ₽ ставок = 1 XP) */

/** Ближайший по цене скин — картинка-превью для награды «скин ≈ N ₽» */
const skinFor = (p: number) => BY_PRICE.length ? BY_PRICE.reduce((a, s) => (Math.abs(s.price - p) < Math.abs(a.price - p) ? s : a), BY_PRICE[0]) : null;

export function rewardName(r: Reward) {
  if (r.k === 'bal') return `${rub(+r.v)} на баланс`;
  if (r.k === 'skin') return `Скин ≈ ${rub(+r.v)}`;
  if (r.k === 'frame') return `Рамка «${FRAMES.find((f) => f.id === r.v)?.name ?? r.v}»`;
  if (r.k === 'cover') return `Обложка «${COVERS.find((c) => c.id === r.v)?.name ?? r.v}»`;
  return `Значок «${BADGES.find((b) => b.id === r.v)?.name ?? r.v}»`;
}

/** Иконка награды: монеты, превью скина, рамка на аватаре, мини-обложка или значок */
export function RewardArt({r, avatar}: {r: Reward; avatar?: string}) {
  if (r.k === 'bal') return <span className="sp-coin"><b>{num(+r.v)}</b><small>₽</small></span>;
  if (r.k === 'skin') { const s = skinFor(+r.v); return s ? <img className="sp-skin" src={s.img} alt="" loading="lazy" /> : <I.box />; }
  if (r.k === 'frame') return <Avatar src={avatar || 'brand/emblem.webp'} frame={String(r.v)} size={46} />;
  if (r.k === 'cover') return <span className="sp-cv"><span {...coverProps(String(r.v))} /></span>;
  return <Badge id={String(r.v)} tier={1} size={44} />;
}

function Cell({r, state, onClaim, avatar, prem}: {r?: Reward | null; state: 'lock' | 'ready' | 'done' | 'plock'; onClaim: () => void; avatar?: string; prem?: boolean}) {
  if (!r) return <div className={clsx('sp-cell empty', prem && 'pr')} />;
  return (
    <button className={clsx('sp-cell', state, prem && 'pr', 'k-' + r.k)} onClick={state === 'ready' ? onClaim : undefined} title={rewardName(r)} disabled={state !== 'ready'}>
      <span className="sp-art"><RewardArt r={r} avatar={avatar} /></span>
      <small>{rewardName(r)}</small>
      {state === 'ready' && <em className="sp-get">Забрать</em>}
      {state === 'done' && <em className="sp-ok"><I.check /></em>}
      {(state === 'lock' || state === 'plock') && <em className="sp-lk"><I.lock /></em>}
    </button>
  );
}

export default function SeasonPage() {
  const s = useStore((x) => x.cfg.season);
  const ev = useStore((x) => x.cfg.event);
  const me = useStore((x) => x.season);
  const user = useStore((x) => x.user);
  const balance = useStore((x) => x.balance);
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const xp = me.id === s.id ? me.xp : 0;
  const L = seasonLevel(s, xp);
  const claimed = useMemo(() => new Set(me.id === s.id ? me.claimed : []), [me, s.id]);
  const prem = !!user && me.prem && me.id === s.id;
  const left = s.ends ? Date.parse(s.ends) - now : 0;
  const over = !!s.ends && left <= 0;
  const mul = xpMul(ev, now);
  const theme = EVENT_THEMES.find((t) => t.v === ev.theme);
  const ready = s.tiers.reduce((a, t, i) => a + (i < L.tier ? (t.free && !claimed.has(i + 1 + 'f') ? 1 : 0) + (prem && t.prem && !claimed.has(i + 1 + 'p') ? 1 : 0) : 0), 0);
  const premLeft = s.tiers.reduce((a, t, i) => a + (i < L.tier && t.prem && !claimed.has(i + 1 + 'p') ? 1 : 0), 0);

  // прокручиваем трек к текущему уровню
  useEffect(() => {
    const el = track.current?.querySelector<HTMLElement>('.sp-col.cur');
    if (el && track.current) track.current.scrollTo({left: Math.max(0, el.offsetLeft - track.current.clientWidth / 2 + el.clientWidth / 2), behavior: 'smooth'});
  }, [L.tier, s.id]);

  const claim = async (body: object) => {
    if (!requireAuth() || busy) return;
    setBusy(true);
    try {
      const r = await api<{got: {label: string; reward: Reward}[]}>('/season/claim', body);
      sfx.win(r.got.some((g) => g.reward.k === 'skin') ? 4 : 2);
      dropFx('win', {label: r.got.length > 1 ? `+${r.got.length} ${plural(r.got.length, 'награда', 'награды', 'наград')}` : 'Награда'});
      useUI.getState().toast(r.got.length > 1 ? `Получено ${r.got.length} ${plural(r.got.length, 'награда', 'награды', 'наград')}: ${r.got.slice(0, 3).map((g) => g.label).join(', ')}${r.got.length > 3 ? '…' : ''}` : r.got[0]?.label || 'Награда получена', 'gold');
    } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  const buy = async () => {
    if (!requireAuth() || busy) return;
    if (balance < s.price) { useUI.getState().open('deposit'); return; }
    setBusy(true);
    try {
      await api('/season/premium', {});
      sfx.win(5);
      dropFx('gold', {label: 'Премиум'});
      useUI.getState().toast('Премиум-пропуск активирован' + (premLeft ? ` — доступно ${premLeft} ${plural(premLeft, 'награда', 'награды', 'наград')}` : ''), 'gold');
    } catch (e) { errToast(e); } finally { setBusy(false); }
  };

  const d = Math.floor(Math.max(0, left) / 864e5), h = Math.floor((Math.max(0, left) % 864e5) / 36e5);
  return (
    <div className="wrap sp">
      <SecH title="Сезонный пропуск" sub="Играйте, копите опыт сезона и забирайте награды каждого уровня" more={<Link to="/top?by=season" className="btn btn-sm btn-ghost"><I.trophy className="ico" />Топ сезона</Link>} />
      <section className={clsx('sp-hero panel grain', prem && 'is-prem')}>
        <div className="sp-hero-bg" aria-hidden style={{'--sp-art': 'url(hero/seal.webp)'} as React.CSSProperties} />
        <div className="sp-lvl">
          <svg viewBox="0 0 120 120" className="sp-ring"><circle cx="60" cy="60" r="52" pathLength={100} /><circle cx="60" cy="60" r="52" pathLength={100} className="p" style={{strokeDasharray: `${(L.max ? 1 : L.p) * 100} 100`}} /></svg>
          <b className="disp">{L.tier}</b><small>уровень</small>
        </div>
        <div className="sp-info">
          <span className="label">{s.id.toUpperCase()} · {s.tiers.length} {plural(s.tiers.length, 'уровень', 'уровня', 'уровней')}</span>
          <h1 className="disp">{s.name}</h1>
          <div className="sp-bar"><i style={{width: (L.max ? 100 : L.p * 100) + '%'}} /></div>
          <div className="sp-meta">
            <span>{L.max ? 'Максимальный уровень!' : <><b><Counter value={L.cur} money={false} /></b> / {num(L.need)} XP до {L.tier + 1} уровня</>}</span>
            <span className="mu">Всего {num(xp)} XP</span>
            {s.ends && <span className={clsx('sp-end', over && 'rd')}><I.clock />{over ? 'Сезон завершён' : `До конца ${d} д ${h} ч`}</span>}
            {mul > 1 && <span className="sp-mul">{theme?.emoji} XP ×{mul}</span>}
          </div>
          <p className="mu sp-how">Опыт: 1 ₽ в кейсах, апгрейдах и батлах = 1 XP, контракты — 0,5 XP за рубль, ежедневный кейс — 50 XP.{mul > 1 && ` Сейчас ивент «${ev.title || theme?.l}» — опыт ×${mul}.`}</p>
        </div>
        <div className="sp-act">
          {prem ? <span className="sp-badge"><I.star />Премиум активен</span> : (
            <button className="btn btn-gold sp-buy" onClick={buy} disabled={busy || over}>
              <I.star className="ico" /><span>Премиум за {rub(s.price)}</span>
            </button>
          )}
          {!prem && <small className="mu">Открывает второй трек{premLeft ? ` и сразу ${premLeft} ${plural(premLeft, 'награду', 'награды', 'наград')}` : ' с наградами на каждом уровне'}</small>}
          <button className={clsx('btn', ready ? 'btn-or' : 'btn-ghost')} onClick={() => claim({all: true})} disabled={busy || !ready}>
            <I.gift className="ico" />{ready ? `Забрать всё · ${ready}` : 'Нет новых наград'}
          </button>
        </div>
      </section>

      <div className="sp-track-w panel glass">
        <div className="sp-rows" aria-hidden><span>Бесплатно</span><span className="pr"><I.star />Премиум</span></div>
        <div className="sp-track" ref={track}>
          {s.tiers.map((t, i) => {
            const n = i + 1, open = n <= L.tier;
            const st = (k: 'f' | 'p') => (claimed.has(n + k) ? 'done' : !open ? 'lock' : k === 'p' && !prem ? 'plock' : 'ready') as 'lock' | 'ready' | 'done' | 'plock';
            return (
              <motion.div key={n} className={clsx('sp-col', open && 'open', n === L.tier + 1 && 'cur')} initial={{opacity: 0, y: 12}} animate={{opacity: 1, y: 0}} transition={{delay: Math.min(i, 14) * 0.025}}>
                <Cell r={t.free} state={st('f')} onClaim={() => claim({tier: n, track: 'free'})} avatar={user?.avatar} />
                <div className="sp-n"><i className="sp-fill" style={{'--p': open ? 1 : n === L.tier + 1 ? L.p : 0} as any} /><b>{n}</b><small>{num(t.xp)}</small></div>
                <Cell r={t.prem} state={st('p')} onClaim={() => claim({tier: n, track: 'prem'})} avatar={user?.avatar} prem />
              </motion.div>
            );
          })}
        </div>
      </div>
      {!user && <div className="sp-guest panel glass"><I.lock /><span>Войдите, чтобы копить опыт сезона и забирать награды</span><button className="btn btn-or btn-sm" onClick={() => requireAuth()}>Войти</button></div>}
      <p className="mu sp-note">Награды «скин ≈ N ₽» выдаются случайным предметом близкой цены, ₽ зачисляются на бонусный баланс. Рамки и обложки сразу появляются в <Link className="lnk" to="/profile/customize">Оформлении</Link>.</p>
    </div>
  );
}
