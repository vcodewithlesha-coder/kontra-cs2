import React, {useEffect, useMemo, useState} from 'react';
import {Link, Navigate, useNavigate, useParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {SKIN, RARITY, CASE, nearestByPrice} from '../data/catalog';
import {BOT, AVATARS} from '../data/bots';
import {levelInfo, useStore, useUI, type ItemStatus, type WdStatus, type Profile as Prof} from '../store';
import {api, errToast} from '../lib/api';
import {logout} from '../lib/session';
import {ACCENTS, BADGES, COVERS, FRAMES, MAX_SHOW_BADGES, MAX_SHOWCASE, MODE_LABEL, TIER_NAME, TRADE_RE, unlocked, type BMode} from '../lib/rules';
import ItemCard from '../components/ItemCard';
import {I, SteamLogo} from '../components/Icons';
import {Counter, Lever, Seg, copy, Rays} from '../components/ui';
import {BG_KINDS} from '../components/BgShader';
import {Avatar, Badge, PlayerRow, badgeDef, coverProps, type Card} from '../components/Social';
import {rub, dateRu, dateTime, num, ago} from '../lib/format';
import {sfx} from '../lib/sound';
import NotFound from './NotFound';
import {siteUrl} from '../lib/net';

const ST_LABEL: Record<ItemStatus, string> = {owned: '', sold: 'Продан', withdrawn: 'Выведен', withdrawing: 'В пути', burned: 'Сгорел', used: 'Обменян'};
const TABS = [{v: 'inventory', l: 'Склад'}, {v: 'withdrawals', l: 'Выводы'}, {v: 'deposits', l: 'Пополнения'}, {v: 'history', l: 'История'}, {v: 'friends', l: 'Друзья'},
  {v: 'badges', l: 'Значки'}, {v: 'customize', l: 'Оформление'}, {v: 'settings', l: 'Настройки'}];
const patchMe = (b: Record<string, string>, ok: string) => api('/me', b, {method: 'PATCH'}).then(() => { useUI.getState().toast(ok, 'ok'); return true; }, (e) => { errToast(e); return false; });
const ST_COLOR: Record<ItemStatus, string> = {owned: '', sold: 'var(--mu)', withdrawn: '#66c0f4', withdrawing: 'var(--gd)', burned: 'var(--rd)', used: 'var(--vi)'};
export const WD_LABEL: Record<WdStatus, [string, string]> = {moderation: ['На проверке', 'var(--gd)'], searching: ['Поиск бота', 'var(--bl)'], sent: ['Обмен отправлен', '#66c0f4'], done: ['Доставлен', 'var(--gn)'], declined: ['Отклонён', 'var(--rd)']};

function Dossier({rows}: {rows: [string, React.ReactNode][]}) {
  return <div className="dossier">{rows.map(([k, v]) => <div key={k} className="ds-r"><span>{k}</span><i /><b>{v}</b></div>)}</div>;
}

/** Публичные данные профиля с сервера (значки, статистика, отношения) */
type Pub = Card & {steam: string; account: number; joined: number; seen: number; role: string; partner: boolean; bio: string; cover: string; accent: string; xp: number;
  badges: {id: string; tier: number}[]; shown: string[]; showcase: string[]; best: string | null; stats: Record<string, number | boolean>;
  relation: 'none' | 'self' | 'friends' | 'out' | 'in'; privateInv: boolean; inv: {count: number; value: number}; friends: number};

function usePub(id: string, dep: unknown = 0) {
  const [p, setP] = useState<Pub | null | undefined>(undefined);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!/^u\d+$/.test(id)) { setP(null); return; }
    let alive = true;
    api<Pub>('/users/' + id).then((u) => alive && setP(u), () => alive && setP((x) => (x === undefined ? null : x)));
    return () => { alive = false; };
  }, [id, dep, n]);
  return [p, () => setN((x) => x + 1)] as const;
}

export default function Profile() {
  const user = useStore((s) => s.user);
  if (!user) {
    return (
      <div className="wrap nf">
        <img src="brand/emblem.webp" alt="" />
        <h1 className="disp" style={{fontSize: 44}}>Профиль</h1>
        <p className="mu">Войдите, чтобы увидеть инвентарь, друзей, значки и историю.</p>
        <button className="btn btn-steam btn-lg" onClick={() => useUI.getState().open('login')}><SteamLogo className="ico" />Войти</button>
      </div>
    );
  }
  return <Me />;
}

/** Шапка профиля: обложка, рамка, ник, значки, био */
function Head({cover, accent, frame, avatar, name, level, ring, online, chips, bio, badges, side, nameEl, onAva, children}: {cover: string; accent: string; frame: string; avatar: string; name: string; level: number; ring?: number;
  online?: boolean; chips: React.ReactNode; bio: string; badges: {id: string; tier: number}[]; side?: React.ReactNode; nameEl?: React.ReactNode; onAva?: () => void; children?: React.ReactNode}) {
  const cv = coverProps(cover);
  return (
    <section className="pf-cover panel grain" style={{'--ac': accent || 'var(--or)'} as any}>
      <div {...cv} />
      <div className="pf-main">
        <div className="pf-ava">
          <Avatar src={avatar} frame={frame} size={132} lv={level} ring={ring} online={online}>
            {onAva && <button className="pf-chg" onClick={onAva} title="Сменить аватар"><I.refresh /></button>}
          </Avatar>
        </div>
        <div className="pf-id">
          {nameEl || <h1 className="disp">{name}</h1>}
          <div className="pf-chips">{chips}</div>
          {bio && <p className="pf-bio">{bio}</p>}
          {badges.length > 0 && <div className="pf-bdgs">{badges.map((b) => <Badge key={b.id} id={b.id} tier={b.tier} size={46} />)}</div>}
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

function Me() {
  const s = useStore();
  const user = s.user!;
  const {tab = 'inventory'} = useParams();
  const nav = useNavigate();
  const li = levelInfo(s.xp);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(user.name);
  const [trade, setTrade] = useState(user.trade);
  const [ava, setAva] = useState(false);
  const [pub, reload] = usePub(user.id, JSON.stringify(s.profile) + s.stats.opened + s.stats.upgradesWon + s.social.friendReqs);
  const best = s.stats.best ? s.inv.find((x) => x.uid === s.stats.best) : null;
  const profit = s.stats.won - s.stats.spent;
  const okTrade = TRADE_RE.test(trade.trim());
  useEffect(() => { setTrade(user.trade); }, [user.trade]);
  if (!TABS.some((t) => t.v === tab)) return <Navigate to="/profile/inventory" replace />;
  const avatars = user.steamAvatar ? [user.steamAvatar, ...AVATARS] : AVATARS;
  const earned = pub?.badges || [];
  const shown = (s.profile.badges.length ? s.profile.badges : pub?.shown || []).map((id) => earned.find((e) => e.id === id)).filter(Boolean) as {id: string; tier: number}[];
  const showcase = s.profile.showcase.map((u) => s.inv.find((x) => x.uid === u && x.status === 'owned')).filter(Boolean);
  const tabs = TABS.map((t) => (t.v === 'friends' && s.social.friendReqs ? {...t, l: <>{t.l}<b className="tab-n">{s.social.friendReqs}</b></>} : t));

  return (
    <div className="wrap prof" style={{'--ac': s.profile.accent || 'var(--or)'} as any}>
      <Head cover={s.profile.cover} accent={s.profile.accent} frame={s.profile.frame} avatar={user.avatar} name={user.name} level={li.level} ring={li.p} bio={s.profile.bio} badges={shown}
        onAva={() => setAva(!ava)}
        nameEl={edit ? (
          <form className="row" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && name.trim() !== user.name) await patchMe({name: name.trim().slice(0, 24)}, 'Ник изменён'); setEdit(false); }}>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={24} />
            <button className="btn btn-or btn-sm">Сохранить</button>
          </form>
        ) : <h1 className="disp">{user.name}<button className="pf-ed" onClick={() => setEdit(true)} aria-label="Изменить ник"><I.pen /></button></h1>}
        chips={<>
          {user.guest ? <span className="chip" title="Аккаунт без Steam: вход по логину и паролю">Логин: {s.social.login || '—'}</span>
            : <button className="chip" onClick={() => { copy(user.steam); useUI.getState().toast('SteamID64 скопирован', 'ok'); }}><SteamLogo width={12} height={12} />{user.steam}<I.copy width={12} height={12} /></button>}
          <span className="chip">На KONTRA с {dateRu(user.joined)}</span>
          <span className="chip" style={{'--cc': 'var(--gd)'} as any}>{Math.round(li.cur)} / {li.need} XP</span>
          {s.social.partner && <span className="chip" style={{'--cc': '#d32ce6'} as any}><I.film width={12} height={12} />Медиа-партнёр</span>}
          <Link className="chip lnk" to={'/user/' + user.id}><I.eye width={12} height={12} />Как видят другие</Link>
        </>}
        side={<div className="pf-bal"><small>Баланс</small><b><Counter value={s.balance} /></b><div className="row"><button className="btn btn-or btn-sm" onClick={() => useUI.getState().open('deposit')}>Пополнить</button></div></div>}>
        <AnimatePresence>
          {ava && (
            <motion.div className="pf-avas" initial={{opacity: 0, y: -10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}}>
              {avatars.map((a) => <button key={a} className={clsx(a === user.avatar && 'on')} title={a === user.steamAvatar ? 'Аватар из Steam' : undefined} onClick={() => { patchMe({avatar: a}, 'Аватар обновлён'); setAva(false); sfx.click(); }}><img src={a} alt="" /></button>)}
            </motion.div>
          )}
        </AnimatePresence>
      </Head>

      <div className="pf-grid">
        <aside className="pf-side">
          <div className="panel glass pf-box">
            <div className="label">Трейд-ссылка Steam</div>
            <div className="row" style={{marginTop: 10}}>
              <input className={clsx('field', trade && !okTrade && 'bad')} value={trade} onChange={(e) => setTrade(e.target.value)} />
              <button className="btn btn-ghost btn-sm" disabled={!okTrade || trade === user.trade} onClick={() => patchMe({trade: trade.trim()}, 'Трейд-ссылка сохранена')}>OK</button>
            </div>
            <small className="mu">{okTrade ? 'Ссылка корректна — выводы будут приходить на неё' : 'Формат: https://steamcommunity.com/tradeoffer/new/?partner=…&token=…'}</small>
          </div>
          {showcase.length > 0 && (
            <div className="panel glass pf-box">
              <div className="label">Витрина</div>
              <div className="pf-show">{showcase.map((it) => <ItemCard key={it!.uid} skin={it!.skin} inv={it!} onClick={() => useUI.getState().open('item', {item: {uid: it!.uid}})} />)}</div>
            </div>
          )}
          <div className="panel glass pf-box">
            <div className="label">Досье</div>
            <Dossier rows={[
              ['Открыто кейсов', num(s.stats.opened)],
              ['Потрачено', rub(s.stats.spent)],
              ['Выиграно', rub(s.stats.won)],
              ['Профит', <span className={profit >= 0 ? 'gn' : 'rd'}>{profit >= 0 ? '+' : ''}{rub(profit)}</span>],
              ['Батлы', `${s.stats.battlesWon} / ${s.stats.battles}`],
              ['Апгрейды', `${s.stats.upgradesWon} / ${s.stats.upgrades}`],
              ['Контракты', num(s.stats.contracts)],
              ['Пополнено', rub(s.stats.deposited)],
              ['Выведено в Steam', rub(s.stats.withdrawn)],
            ]} />
          </div>
          <Link to="/partner" className="panel glass pf-box pf-ref">
            <I.ticket className="ico" /><div><b>Партнёрская программа</b><small className="mu">{s.social.refBalance > 0 ? <>Начислено <b className="gn">{rub(s.social.refBalance)}</b> — заберите</> : 'Приглашайте друзей и получайте % с их пополнений'}</small></div><I.arrow className="ico a" />
          </Link>
          {best && (
            <div className="panel glass pf-box pf-best">
              <div className="label">Лучший дроп</div>
              <div className="pf-bw"><Rays color={RARITY[SKIN[best.skin].rarity].color} /><ItemCard skin={best.skin} inv={best} className="big" onClick={() => useUI.getState().open('item', {item: {uid: best.uid}})} /></div>
            </div>
          )}
        </aside>
        <div className="pf-body">
          <Seg value={tab} onChange={(v) => nav('/profile/' + v)} options={tabs as any} className="pf-tabs" />
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}} transition={{duration: 0.2}}>
              {tab === 'inventory' && <Inventory />}
              {tab === 'withdrawals' && <Withdrawals />}
              {tab === 'deposits' && <Txs kinds={['deposit', 'promo', 'bonus', 'ref']} empty="Пополнений пока не было" />}
              {tab === 'history' && <Txs empty="История операций пуста" />}
              {tab === 'friends' && <Friends />}
              {tab === 'badges' && <BadgesGrid pub={pub} />}
              {tab === 'customize' && <Customize pub={pub} onSaved={reload} />}
              {tab === 'settings' && <Settings />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/* ---------- значки: все, с прогрессом до следующего уровня ---------- */
function BadgesGrid({pub}: {pub: Pub | null | undefined}) {
  if (pub === undefined) return <div className="empty"><span className="spin" /> Загружаем значки…</div>;
  if (!pub) return <div className="empty">Значки недоступны</div>;
  const got = pub.badges.length;
  return (
    <div>
      <div className="bdg-sum mu">Получено <b className="tx">{got}</b> из {BADGES.length}. Значки растут: бронза → серебро → золото. Особые выдаются за редкие события.</div>
      <div className="bdg-grid">
        {BADGES.map((b) => {
          const tier = pub.badges.find((x) => x.id === b.id)?.tier || 0;
          const v = b.stat ? Number(pub.stats[b.stat] || 0) : 0;
          const next = b.steps?.find((x) => v < x);
          const prev = b.steps ? [0, ...b.steps][tier] || 0 : 0;
          const p = b.steps ? (next ? (v - prev) / (next - prev) : 1) : tier ? 1 : 0;
          return (
            <div key={b.id} className={clsx('panel glass bdg-c', !tier && 'off')} style={{'--h': b.hue} as any}>
              <Badge id={b.id} tier={tier} size={72} />
              <div className="bdg-t">
                <b>{b.name}</b>
                <small className="mu">{b.desc}</small>
                <span className="bdg-tier" style={{color: tier ? (tier === 4 ? b.hue : ['', '#e09a5f', '#cfd6e0', '#ffc233'][tier]) : 'var(--dim)'}}>{tier ? TIER_NAME[tier] : 'Не получен'}</span>
                {b.steps && <div className="bdg-bar"><i style={{width: Math.min(100, p * 100) + '%'}} /><span>{next ? `${num(v)} / ${num(next)}` : 'Максимум'}</span></div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- оформление профиля ---------- */
const lockText = (x: {lv?: number; badge?: string; u?: string}) => (x.u ? 'Награда сезонного пропуска' : x.badge ? `Значок «${badgeDef(x.badge)?.name}»` : `Уровень ${x.lv}`);
function Customize({pub, onSaved}: {pub: Pub | null | undefined; onSaved: () => void}) {
  const s = useStore();
  const p = s.profile;
  const [d, setD] = useState<Prof>(p);
  const [busy, setBusy] = useState(false);
  useEffect(() => setD(p), [p]);
  const level = levelInfo(s.xp).level;
  const earned = pub?.badges || [];
  const owned = useMemo(() => s.inv.filter((x) => x.status === 'owned').sort((a, b) => SKIN[b.skin].price - SKIN[a.skin].price).slice(0, 60), [s.inv]);
  const dirty = JSON.stringify(d) !== JSON.stringify(p);
  const up = (k: Partial<Prof>) => { setD({...d, ...k}); sfx.click(); };
  const toggle = (k: 'badges' | 'showcase', id: string, max: number) => {
    const l = d[k];
    if (l.includes(id)) up({[k]: l.filter((x) => x !== id)});
    else if (l.length < max) up({[k]: [...l, id]});
    else useUI.getState().toast(`Можно выбрать не больше ${max}`, 'info');
  };
  const save = async () => {
    setBusy(true);
    try {
      const diff: Record<string, unknown> = {};
      for (const k of Object.keys(d) as (keyof Prof)[]) if (JSON.stringify(d[k]) !== JSON.stringify(p[k])) diff[k] = d[k];
      await api('/me/profile', diff, {method: 'PATCH'});
      sfx.win(2);
      useUI.getState().toast('Профиль обновлён', 'ok');
      onSaved();
    } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  const user = s.user!;
  const shown = d.badges.map((id) => earned.find((e) => e.id === id)).filter(Boolean) as {id: string; tier: number}[];
  return (
    <div className="cz">
      <div className="cz-prev">
        <div className="label">Предпросмотр</div>
        <div className="cz-card" style={{'--ac': d.accent || 'var(--or)'} as any}>
          <div {...coverProps(d.cover)} />
          <Avatar src={user.avatar} frame={d.frame} size={78} lv={level} />
          <div className="cz-id"><b>{user.name}</b>{d.bio && <small>{d.bio}</small>}{shown.length > 0 && <span className="cz-bd">{shown.map((b) => <Badge key={b.id} id={b.id} tier={b.tier} size={30} />)}</span>}</div>
        </div>
      </div>

      <section className="panel glass cz-s">
        <h4>Обложка</h4>
        <div className="cz-covers">
          {COVERS.map((c) => {
            const ok = unlocked(c, level, earned, p.unlocks);
            return <button key={c.id} className={clsx('cz-cv', d.cover === c.id && 'on', !ok && 'lock')} onClick={() => ok ? up({cover: c.id}) : useUI.getState().toast('Откроется: ' + lockText(c), 'info')}>
              <div {...coverProps(c.id)} /><span>{c.name}{c.live && <i className="cz-live">LIVE</i>}</span>{!ok && <em><I.lock />{lockText(c)}</em>}
            </button>;
          })}
        </div>
      </section>

      <section className="panel glass cz-s">
        <h4>Рамка аватара</h4>
        <div className="cz-frames">
          {FRAMES.map((f) => {
            const ok = unlocked(f, level, earned, p.unlocks);
            return <button key={f.id} className={clsx('cz-fr', d.frame === f.id && 'on', !ok && 'lock')} onClick={() => ok ? up({frame: f.id}) : useUI.getState().toast('Откроется: ' + lockText(f), 'info')}>
              <Avatar src={user.avatar} frame={f.id} size={64} /><span>{f.name}</span>{!ok && <em><I.lock />{lockText(f)}</em>}
            </button>;
          })}
        </div>
      </section>

      <div className="cz-2">
        <section className="panel glass cz-s">
          <h4>Цвет акцента</h4>
          <div className="cz-acc">
            <button className={clsx(!d.accent && 'on')} onClick={() => up({accent: ''})} title="По умолчанию" style={{'--c2': 'var(--or)'} as any}><I.x /></button>
            {ACCENTS.map((a) => <button key={a} className={clsx(d.accent === a && 'on')} style={{'--c2': a} as any} onClick={() => up({accent: a})} aria-label={a} />)}
          </div>
        </section>
        <section className="panel glass cz-s">
          <h4>О себе <small className="mu">{d.bio.length}/160</small></h4>
          <textarea className="field" rows={3} maxLength={160} value={d.bio} onChange={(e) => setD({...d, bio: e.target.value})} placeholder="Пара слов о себе: любимое оружие, команда, стример…" />
        </section>
      </div>

      <section className="panel glass cz-s">
        <h4>Значки в шапке <small className="mu">{d.badges.length}/{MAX_SHOW_BADGES}{!d.badges.length && ' · если не выбрать — покажем самые редкие'}</small></h4>
        {earned.length ? (
          <div className="cz-bdgs">{earned.map((b) => <button key={b.id} className={clsx(d.badges.includes(b.id) && 'on')} onClick={() => toggle('badges', b.id, MAX_SHOW_BADGES)}><Badge id={b.id} tier={b.tier} size={52} /><span>{badgeDef(b.id)?.name}</span></button>)}</div>
        ) : <p className="mu">Пока нет значков — откройте кейс или выиграйте апгрейд. <Link className="lnk" to="/profile/badges">Все значки</Link></p>}
      </section>

      <section className="panel glass cz-s">
        <h4>Витрина предметов <small className="mu">{d.showcase.length}/{MAX_SHOWCASE} · видна всем в профиле</small></h4>
        {owned.length ? (
          <div className="cz-items">{owned.map((it) => <ItemCard key={it.uid} skin={it.skin} inv={it} check selected={d.showcase.includes(it.uid)} onClick={() => toggle('showcase', it.uid, MAX_SHOWCASE)} />)}</div>
        ) : <p className="mu">На складе пусто — витрину можно собрать из выбитых предметов.</p>}
      </section>

      <section className="panel glass cz-s">
        <div className="set-r" style={{padding: 0, border: 0}}><div><b>Скрыть инвентарь</b><small className="mu">Другие игроки не увидят ваш склад (витрина и значки останутся)</small></div><Lever on={d.privateInv} onChange={(v) => up({privateInv: v})}>{d.privateInv ? 'Скрыт' : 'Открыт'}</Lever></div>
      </section>

      <AnimatePresence>
        {dirty && (
          <motion.div className="cz-save panel" initial={{y: 40, opacity: 0}} animate={{y: 0, opacity: 1}} exit={{y: 40, opacity: 0}}>
            <span>Есть несохранённые изменения</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setD(p)}>Сбросить</button>
            <button className="btn btn-or btn-sm" disabled={busy} onClick={save}>{busy && <span className="spin" />}Сохранить</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- друзья ---------- */
type FriendsData = {friends: Card[]; incoming: Card[]; outgoing: Card[]};
function useFriendAct(after: () => void) {
  const [busy, setBusy] = useState('');
  const act = async (id: string, action: 'add' | 'accept' | 'decline' | 'remove' | 'cancel') => {
    if (!useStore.getState().user) { useUI.getState().open('login'); return; }
    if (action === 'remove' && !confirm('Удалить из друзей?')) return;
    setBusy(id);
    try {
      const r = await api<{relation: string}>('/friends/' + id, {action});
      sfx.click();
      useUI.getState().toast(r.relation === 'friends' ? 'Теперь вы друзья' : r.relation === 'out' ? 'Заявка отправлена' : action === 'decline' ? 'Заявка отклонена' : 'Готово', 'ok');
      after();
    } catch (e) { errToast(e); } finally { setBusy(''); }
  };
  return [act, busy] as const;
}
function Friends() {
  const reqs = useStore((s) => s.social.friendReqs);
  const [d, setD] = useState<FriendsData | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Card[] | null>(null);
  const load = () => api<FriendsData>('/friends').then(setD, errToast);
  const [act, busy] = useFriendAct(load);
  useEffect(() => { load(); }, [reqs]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return; }
    const t = setTimeout(() => api<{list: Card[]}>('/users?q=' + encodeURIComponent(q.trim())).then((r) => setFound(r.list), () => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  const me = useStore((s) => s.user?.id);
  const rel = (id: string) => (d?.friends.some((x) => x.id === id) ? 'friends' : d?.outgoing.some((x) => x.id === id) ? 'out' : d?.incoming.some((x) => x.id === id) ? 'in' : 'none');
  return (
    <div className="fr">
      <div className="fr-search"><I.search className="ico" /><input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти игрока по нику" /></div>
      {found && (
        <section className="panel glass fr-s">
          <h4>Поиск</h4>
          {found.filter((x) => x.id !== me).length ? found.filter((x) => x.id !== me).map((p) => (
            <PlayerRow key={p.id} p={p}><RelBtn rel={rel(p.id)} busy={busy === p.id} onAct={(a) => act(p.id, a)} /></PlayerRow>
          )) : <p className="mu">Никого не нашли</p>}
        </section>
      )}
      {!d ? <div className="empty"><span className="spin" /> Загружаем друзей…</div> : (
        <>
          {d.incoming.length > 0 && (
            <section className="panel glass fr-s fr-in">
              <h4>Заявки в друзья <b className="tab-n">{d.incoming.length}</b></h4>
              {d.incoming.map((p) => <PlayerRow key={p.id} p={p}><RelBtn rel="in" busy={busy === p.id} onAct={(a) => act(p.id, a)} /></PlayerRow>)}
            </section>
          )}
          <section className="panel glass fr-s">
            <h4>Друзья <small className="mu">{d.friends.length} · в сети {d.friends.filter((x) => x.online).length}</small></h4>
            {d.friends.length ? d.friends.map((p) => <PlayerRow key={p.id} p={p}><RelBtn rel="friends" busy={busy === p.id} onAct={(a) => act(p.id, a)} /></PlayerRow>)
              : <p className="mu">Друзей пока нет — найдите игрока через поиск или откройте профиль из ленты дропов и нажмите «Добавить в друзья».</p>}
          </section>
          {d.outgoing.length > 0 && (
            <section className="panel glass fr-s">
              <h4>Отправленные заявки</h4>
              {d.outgoing.map((p) => <PlayerRow key={p.id} p={p}><RelBtn rel="out" busy={busy === p.id} onAct={(a) => act(p.id, a)} /></PlayerRow>)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
function RelBtn({rel, busy, onAct, big}: {rel: string; busy?: boolean; onAct: (a: 'add' | 'accept' | 'decline' | 'remove' | 'cancel') => void; big?: boolean}) {
  const sz = big ? '' : ' btn-sm';
  if (busy) return <button className={'btn btn-ghost' + sz} disabled><span className="spin" /></button>;
  if (rel === 'self') return null;
  if (rel === 'friends') return <button className={'btn btn-line' + sz + ' rel-f'} onClick={() => onAct('remove')}><I.check className="ico" /><span>В друзьях</span></button>;
  if (rel === 'out') return <button className={'btn btn-line' + sz} onClick={() => onAct('cancel')} title="Отменить заявку"><I.clock className="ico" />Заявка отправлена</button>;
  if (rel === 'in') return <span className="row"><button className={'btn btn-or' + sz} onClick={() => onAct('accept')}><I.check className="ico" />Принять</button><button className={'btn btn-ghost' + sz} onClick={() => onAct('decline')}>Отклонить</button></span>;
  return <button className={'btn btn-or' + sz} onClick={() => onAct('add')}><I.userPlus className="ico" />Добавить в друзья</button>;
}

function Inventory() {
  const inv = useStore((s) => s.inv);
  const [f, setF] = useState<'owned' | 'all' | 'out'>('owned');
  const [sort, setSort] = useState<'new' | 'price'>('new');
  const [sel, setSel] = useState<string[]>([]);
  const [mode, setMode] = useState(false);
  const list = useMemo(() => {
    let l = inv.filter((x) => (f === 'owned' ? x.status === 'owned' : f === 'out' ? x.status === 'withdrawn' || x.status === 'withdrawing' : true));
    if (sort === 'price') l = [...l].sort((a, b) => SKIN[b.skin].price - SKIN[a.skin].price);
    return l;
  }, [inv, f, sort]);
  const owned = inv.filter((x) => x.status === 'owned');
  const total = owned.reduce((a, x) => a + SKIN[x.skin].price, 0);
  const selSum = sel.reduce((a, u) => { const it = inv.find((x) => x.uid === u); return a + (it ? SKIN[it.skin].price : 0); }, 0);
  const [busy, setBusy] = useState(false);
  const sell = async (ids: string[]) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{sum: number}>('/items/sell', {uids: ids});
      sfx.coin();
      useUI.getState().toast(`Продано на ${rub(r.sum)}`, 'ok');
      setSel([]); setMode(false);
    } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  return (
    <div>
      <div className="inv-bar">
        <Seg value={f} onChange={setF} options={[{v: 'owned', l: `На складе · ${owned.length}`}, {v: 'out', l: 'Выведенные'}, {v: 'all', l: 'Все'}]} />
        <button className="iconbtn" title="Сортировка" onClick={() => setSort(sort === 'new' ? 'price' : 'new')}><I.sort className="ico" /></button>
        <span className="sp" />
        <span className="mu hud">Стоимость склада: <b className="tx">{rub(total)}</b></span>
        {mode ? (
          <>
            <button className="btn btn-sm btn-ghost" onClick={() => { setMode(false); setSel([]); }}>Отмена</button>
            <button className="btn btn-sm btn-or" disabled={!sel.length || busy} onClick={() => sell(sel)}>Продать {sel.length} · {rub(selSum)}</button>
          </>
        ) : (
          <>
            <button className="btn btn-sm btn-ghost" onClick={() => setMode(true)} disabled={!owned.length}>Выбрать</button>
            <button className="btn btn-sm btn-line" onClick={() => owned.length && confirm(`Продать все ${owned.length} предметов за ${rub(total)}?`) && sell(owned.map((x) => x.uid))} disabled={!owned.length || busy}>Продать всё</button>
          </>
        )}
      </div>
      {!list.length ? (
        <div className="empty"><img src="brand/emblem.webp" alt="" />Здесь пока пусто.<br /><br /><Link to="/" className="btn btn-or">Открыть кейс</Link></div>
      ) : (
        <div className="igrid">
          {list.map((it) => (
            <ItemCard key={it.uid} skin={it.skin} inv={it} check={mode && it.status === 'owned'} selected={sel.includes(it.uid)} off={it.status !== 'owned'} stamp={ST_LABEL[it.status] || undefined} stampColor={ST_COLOR[it.status]}
              onClick={() => (mode && it.status === 'owned' ? setSel((s) => (s.includes(it.uid) ? s.filter((x) => x !== it.uid) : [...s, it.uid])) : useUI.getState().open('item', {item: {uid: it.uid}}))}>
              {!mode && it.status === 'owned' && (
                <div className="ic-acts" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => sell([it.uid])} title="Продать"><I.wallet /></button>
                  <button onClick={() => useUI.getState().open('withdraw', {wd: it.uid})} title="Вывести в Steam"><SteamLogo /></button>
                </div>
              )}
            </ItemCard>
          ))}
        </div>
      )}
    </div>
  );
}

function Withdrawals() {
  const wds = useStore((s) => s.wds);
  if (!wds.length) return <div className="empty"><img src="brand/emblem.webp" alt="" />Выводов пока не было. Выберите предмет на складе и нажмите «Вывести».</div>;
  return (
    <div className="panel glass tblw">
      <table className="tbl">
        <thead><tr><th>Предмет</th><th>Цена</th><th>Обмен</th><th>Дата</th><th>Статус</th><th /></tr></thead>
        <tbody>
          {wds.map((w) => (
            <tr key={w.id}>
              <td><div className="row"><img src={SKIN[w.skin].img} alt="" className="tbl-img" /><div><b>{SKIN[w.skin].name}</b><br /><small className="mu">{SKIN[w.skin].st ? 'ST™ ' : ''}{SKIN[w.skin].weapon} · {SKIN[w.skin].wear}</small></div></div></td>
              <td className="hud">{rub(w.price)}</td>
              <td className="hud mu">№{w.offer}<br /><small>{w.bot}</small></td>
              <td className="mu">{dateTime(w.at)}</td>
              <td><span className="st" style={{color: WD_LABEL[w.status][1]}}>{WD_LABEL[w.status][0]}</span></td>
              <td>{(w.status === 'sent' || w.status === 'searching' || w.status === 'moderation') && <button className="btn btn-sm btn-steam" onClick={() => useUI.getState().open('withdraw', {wd: w.uid})}>Открыть</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TX_LABEL: Record<string, string> = {deposit: 'Пополнение', sell: 'Продажа', buy: 'Покупка', open: 'Кейс', bonus: 'Бонус', promo: 'Промокод', upgrade: 'Апгрейд', battle: 'Батл', contract: 'Контракт', withdraw: 'Вывод', admin: 'Корректировка', ref: 'Партнёрка'};
function Txs({kinds, empty}: {kinds?: string[]; empty: string}) {
  const txs = useStore((s) => s.txs);
  const l = kinds ? txs.filter((t) => kinds.includes(t.kind)) : txs;
  if (!l.length) return <div className="empty"><img src="brand/emblem.webp" alt="" />{empty}</div>;
  return (
    <div className="panel glass tblw">
      <table className="tbl">
        <thead><tr><th>Дата</th><th>Тип</th><th>Описание</th><th style={{textAlign: 'right'}}>Сумма</th><th>Статус</th></tr></thead>
        <tbody>
          {l.map((t) => (
            <tr key={t.id}>
              <td className="mu">{dateTime(t.at)}</td>
              <td><span className="chip">{TX_LABEL[t.kind]}</span></td>
              <td>{t.note}</td>
              <td className={clsx('hud', t.amount >= 0 ? 'gn' : '')} style={{textAlign: 'right'}}>{t.amount >= 0 ? '+' : '−'}{rub(Math.abs(t.amount))}</td>
              <td><span className="st gn">Выполнено</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Settings() {
  const st = useStore((s) => s.settings);
  const set = useStore((s) => s.setSettings);
  const fair = useStore((s) => s.fair);
  const [c, setC] = useState(fair.client);
  const nav = useNavigate();
  return (
    <div className="panel glass pf-set">
      <div className="set-r"><div><b>Звуки</b><small className="mu">Тиканье рулетки, монеты, сирены</small></div><Lever on={st.sound} onChange={(v) => set({sound: v})}>{st.sound ? 'Вкл' : 'Выкл'}</Lever></div>
      <div className="set-r"><div><b>Быстрое открытие</b><small className="mu">Рулетка крутится в 3 раза быстрее</small></div><Lever on={st.fast} onChange={(v) => set({fast: v})}>{st.fast ? 'Вкл' : 'Выкл'}</Lever></div>
      <div className="set-r"><div><b>Эффекты редких дропов</b><small className="mu">Заставки перед «Тайным», ★ и контрабандой, вспышки побед и частицы ивентов</small></div><Lever on={st.anim} onChange={(v) => set({anim: v})}>{st.anim ? 'Вкл' : 'Выкл'}</Lever></div>
      <div className="set-r set-bg"><div><b>Фон сайта</b><small className="mu">Живой фон на WebGL. Выберите «Статичный», если устройство греется</small></div>
        <div className="bgk">{BG_KINDS.map((b) => <button key={b.v} className={clsx('bgk-b', 'bgk-' + b.v, st.bg === b.v && 'on')} onClick={() => set({bg: b.v})}><i />{b.l}</button>)}</div></div>
      <div className="set-r"><div><b>Client seed</b><small className="mu">Влияет на результат каждого открытия</small></div>
        <div className="row"><input className="field" value={c} onChange={(e) => setC(e.target.value)} style={{width: 200}} /><button className="btn btn-sm btn-ghost" onClick={() => api('/fair/client', {client: c}).then(() => useUI.getState().toast('Client seed обновлён, выдан новый server seed', 'ok'), errToast)}>Сохранить</button></div></div>
      <div className="set-r"><div><b>Выйти из аккаунта</b><small className="mu">Баланс и инвентарь хранятся на сервере — войдите снова с любого устройства</small></div><button className="btn btn-sm btn-line" onClick={() => { logout(); nav('/'); }}>Выйти</button></div>
    </div>
  );
}


/* ---------- Публичный профиль игрока ---------- */
const UTABS = [{v: 'overview', l: 'Обзор'}, {v: 'inventory', l: 'Инвентарь'}, {v: 'history', l: 'История'}, {v: 'badges', l: 'Значки'}, {v: 'friends', l: 'Друзья'}];

/** Бот из ленты (id не вида u123) — детерминированный профиль из его id */
function botProfile(id: string) {
  const b = BOT[id];
  if (!b) return null;
  let x = parseInt(b.steam.slice(-6));
  const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const items = Array.from({length: 14}, () => { const p = Math.exp(Math.log(15) + r() * (Math.log(60000) - Math.log(15))); const c = nearestByPrice(p, 6); return c[Math.floor(r() * c.length)].id; });
  const best = [...items].sort((a, c) => SKIN[c].price - SKIN[a].price)[0];
  return {...b, items, best, rows: [['Открыто кейсов', num(200 + Math.floor(r() * 9000))], ['Батлов', num(Math.floor(r() * 400))], ['Выведено', rub(Math.floor(r() * 900000))]] as [string, React.ReactNode][]};
}

export function UserPage() {
  const {id = '', tab = 'overview'} = useParams();
  const me = useStore((s) => s.user?.id);
  const reqs = useStore((s) => s.social.friendReqs);
  const nav = useNavigate();
  const [p, reload] = usePub(id, reqs);
  const [act, busy] = useFriendAct(reload);
  const bot = useMemo(() => (/^u\d+$/.test(id) ? null : botProfile(id)), [id]);
  if (bot) return <BotPage b={bot} />;
  if (p === undefined) return <div className="wrap"><div className="empty"><span className="spin" /> Загружаем профиль…</div></div>;
  if (!p) return <NotFound />;
  if (!UTABS.some((t) => t.v === tab)) return <Navigate to={'/user/' + id} replace />;
  const li = levelInfo(p.xp);
  const shown = p.shown.map((b) => p.badges.find((e) => e.id === b)).filter(Boolean) as {id: string; tier: number}[];
  const rows: [string, React.ReactNode][] = [
    ['Открыто кейсов', num(Number(p.stats.opened))], ['Батлы', `${p.stats.battlesWon} / ${p.stats.battles}`], ['Апгрейды', `${p.stats.upgradesWon} / ${p.stats.upgrades}`],
    ['Контракты', num(Number(p.stats.contracts))], ['Выведено', rub(Number(p.stats.withdrawn))], ['Друзей', num(p.friends)],
    ['Склад', p.privateInv ? 'скрыт' : `${p.inv.count} шт · ${rub(p.inv.value)}`],
  ];
  return (
    <div className="wrap prof" style={{'--ac': p.accent || 'var(--or)'} as any}>
      <Head cover={p.cover} accent={p.accent} frame={p.frame} avatar={p.avatar} name={p.name} level={li.level} online={p.online} bio={p.bio} badges={shown}
        chips={<>
          {p.steam ? <a className="chip" href={'https://steamcommunity.com/profiles/' + p.steam} target="_blank" rel="noreferrer"><SteamLogo width={12} height={12} />Steam</a> : <span className="chip">Аккаунт KONTRA</span>}
          <span className="chip">На KONTRA с {dateRu(p.joined)}</span>
          <span className={clsx('chip', p.online && 'gn')}>{p.online ? 'В сети' : p.seen ? 'Был ' + ago(p.seen) : 'Не в сети'}</span>
          {p.role === 'admin' && <span className="chip" style={{'--cc': 'var(--or)'} as any}><I.gear width={12} height={12} />Команда KONTRA</span>}
          {p.partner && <span className="chip" style={{'--cc': '#d32ce6'} as any}><I.film width={12} height={12} />Медиа-партнёр</span>}
          {p.banned && <span className="chip" style={{'--cc': 'var(--rd)'} as any}>Заблокирован</span>}
        </>}
        side={p.relation === 'self' ? <div className="pf-bal"><Link to="/profile/customize" className="btn btn-line btn-sm"><I.pen className="ico" />Оформление</Link></div>
          : <div className="pf-bal pf-rel"><RelBtn big rel={p.relation} busy={busy === p.id} onAct={(a) => act(p.id, a)} />
            <button className="iconbtn" title="Скопировать ссылку на профиль" onClick={() => { copy(siteUrl('/user/' + p.id)); useUI.getState().toast('Ссылка скопирована', 'ok'); }}><I.link className="ico" /></button></div>} />
      <div className="pf-grid">
        <aside className="pf-side">
          <div className="panel glass pf-box"><div className="label">Досье</div><Dossier rows={rows} /></div>
          {p.best && <div className="panel glass pf-box pf-best"><div className="label">Лучший дроп</div><div className="pf-bw"><Rays color={RARITY[SKIN[p.best].rarity].color} /><ItemCard skin={p.best} className="big" onClick={() => useUI.getState().open('item', {item: {skin: p.best!}})} /></div></div>}
        </aside>
        <div className="pf-body">
          <Seg value={tab} onChange={(v) => nav('/user/' + id + (v === 'overview' ? '' : '/' + v))} options={UTABS} className="pf-tabs" />
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}} transition={{duration: 0.2}}>
              {tab === 'overview' && <Overview p={p} />}
              {tab === 'inventory' && <PubInventory p={p} />}
              {tab === 'history' && <PubHistory id={p.id} />}
              {tab === 'badges' && <BadgesGrid pub={p} />}
              {tab === 'friends' && <PubFriends id={p.id} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Overview({p}: {p: Pub}) {
  return (
    <div className="uov">
      <section className="panel glass uov-s">
        <h4>Витрина</h4>
        {p.showcase.length ? <div className="uov-show">{p.showcase.map((s, i) => <div key={i} className="uov-it"><Rays color={RARITY[SKIN[s].rarity].color} /><ItemCard skin={s} className="big" onClick={() => useUI.getState().open('item', {item: {skin: s}})} /></div>)}</div>
          : <p className="mu">Игрок ещё не собрал витрину.</p>}
      </section>
      <section className="panel glass uov-s">
        <h4>Значки <small className="mu">{p.badges.length} из {BADGES.length}</small></h4>
        {p.badges.length ? <div className="uov-bdgs">{[...p.badges].sort((a, b) => b.tier - a.tier).map((b) => <div key={b.id}><Badge id={b.id} tier={b.tier} size={60} /><small>{badgeDef(b.id)?.name}</small></div>)}</div>
          : <p className="mu">Значков пока нет.</p>}
      </section>
    </div>
  );
}

function PubInventory({p}: {p: Pub}) {
  const [l, setL] = useState<{uid: string; skin: string; float: number; at: number}[] | null>(null);
  useEffect(() => { if (!p.privateInv) api<{list: any[]}>('/users/' + p.id + '/inventory').then((r) => setL(r.list.filter((x) => SKIN[x.skin])), () => setL([])); }, [p.id, p.privateInv]);
  if (p.privateInv) return <div className="empty"><I.lock className="ico" style={{width: 40, height: 40}} /><br />Игрок скрыл инвентарь</div>;
  if (!l) return <div className="empty"><span className="spin" /> Загружаем склад…</div>;
  if (!l.length) return <div className="empty"><img src="brand/emblem.webp" alt="" />На складе пусто</div>;
  return (
    <>
      <div className="inv-bar"><span className="mu hud">Предметов: <b className="tx">{p.inv.count}</b> · стоимость <b className="tx">{rub(p.inv.value)}</b></span></div>
      <div className="igrid">{l.map((it) => <ItemCard key={it.uid} skin={it.skin} onClick={() => useUI.getState().open('item', {item: {skin: it.skin}})} />)}</div>
    </>
  );
}

type HRow = {type: 'case' | 'gold' | 'upgrade' | 'contract' | 'battle'; at: number; skin?: string; caseId?: string; cost: number; chance?: number; win?: boolean; battle?: string; mode?: BMode};
const H_ICON = {case: I.crate, gold: I.shield, upgrade: I.dial, contract: I.contract, battle: I.swords};
function PubHistory({id}: {id: string}) {
  const [l, setL] = useState<HRow[] | null>(null);
  useEffect(() => { api<{list: HRow[]}>('/users/' + id + '/history').then((r) => setL(r.list), () => setL([])); }, [id]);
  if (!l) return <div className="empty"><span className="spin" /> Загружаем историю…</div>;
  if (!l.length) return <div className="empty"><img src="brand/emblem.webp" alt="" />Игрок ещё ничего не открывал</div>;
  return (
    <div className="panel glass hist">
      {l.map((h, i) => {
        const Ico = H_ICON[h.type];
        const sk = h.skin ? SKIN[h.skin] : null;
        const title = h.type === 'case' ? `Кейс «${CASE[h.caseId!]?.name || h.caseId}»` : h.type === 'gold' ? 'Золотая пломба' : h.type === 'upgrade' ? `Апгрейд · шанс ${(Number(h.chance) * 100).toFixed(1)}%`
          : h.type === 'contract' ? 'Контракт' : `Батл ${MODE_LABEL[h.mode!] || ''}`;
        const res = h.type === 'upgrade' || h.type === 'battle' ? (h.win ? <span className="gn">Победа</span> : <span className="rd">Проигрыш</span>) : null;
        return (
          <div key={i} className={clsx('hist-r', 't-' + h.type)} style={sk ? {'--rc': RARITY[sk.rarity].color} as any : undefined}>
            <span className="hist-i"><Ico /></span>
            <div className="hist-t"><b>{title}</b><small className="mu">{ago(h.at)} · {rub(h.cost)}{res && <> · {res}</>}</small></div>
            {sk ? <button className="hist-sk" onClick={() => useUI.getState().open('item', {item: {skin: sk.id}})}><img src={sk.img} alt="" /><span><b>{sk.name}</b><small>{rub(sk.price)}</small></span></button>
              : h.battle ? <Link className="btn btn-line btn-sm" to={'/battles/' + h.battle}>Повтор</Link> : null}
          </div>
        );
      })}
    </div>
  );
}

function PubFriends({id}: {id: string}) {
  const [l, setL] = useState<Card[] | null>(null);
  useEffect(() => { api<{list: Card[]}>('/users/' + id + '/friends').then((r) => setL(r.list), () => setL([])); }, [id]);
  if (!l) return <div className="empty"><span className="spin" /> Загружаем друзей…</div>;
  if (!l.length) return <div className="empty"><img src="brand/emblem.webp" alt="" />Друзей пока нет</div>;
  return <div className="panel glass fr-s">{l.map((p) => <PlayerRow key={p.id} p={p} />)}</div>;
}

function BotPage({b}: {b: NonNullable<ReturnType<typeof botProfile>>}) {
  return (
    <div className="wrap prof">
      <Head cover="port" accent="" frame="steel" avatar={b.avatar} name={b.name} level={b.level} bio="" badges={[]}
        chips={<><a className="chip" href={'https://steamcommunity.com/profiles/' + b.steam} target="_blank" rel="noreferrer"><SteamLogo width={12} height={12} />Steam</a><span className="chip">На KONTRA с {dateRu(b.joined)}</span></>} />
      <div className="pf-grid">
        <aside className="pf-side">
          <div className="panel glass pf-box"><div className="label">Досье</div><Dossier rows={b.rows} /></div>
          <div className="panel glass pf-box pf-best"><div className="label">Лучший дроп</div><div className="pf-bw"><Rays color={RARITY[SKIN[b.best].rarity].color} /><ItemCard skin={b.best} className="big" /></div></div>
        </aside>
        <div className="pf-body"><div className="label" style={{marginBottom: 14}}>Последние дропы</div>
          <div className="igrid">{b.items.map((s, i) => <ItemCard key={i} skin={s} onClick={() => useUI.getState().open('item', {item: {skin: s}})} />)}</div>
        </div>
      </div>
    </div>
  );
}
