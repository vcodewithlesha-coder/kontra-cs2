import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, Navigate, useParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {BASES, CASES, CASE, RARITY, SKIN, SKIN_CAT, WEARS, caseImg, fullName, CAT_LABEL, RISK_LABEL, type CaseCat, type CaseDef, type Rarity, type WearK} from '../data/catalog';
import {caseOdds, goldEv, sealChance} from '../lib/chances';
import {useStore, useUI, type ForceMode, type WdStatus} from '../store';
import {I} from '../components/Icons';
import {Counter, Lever, Seg, Ava, copy} from '../components/ui';
import RareReveal from '../components/RareReveal';
import GoldenSeal from '../components/GoldenSeal';
import {api, errToast} from '../lib/api';
import {rub, num, dateTime, ago} from '../lib/format';
import {WD_LABEL} from './Profile';
import NotFound from './NotFound';

/* Панель администратора: все данные — с сервера (/api/admin/*), каждая вкладка — свой адрес /admin/<вкладка> */
const TABS = [
  {v: 'dashboard', l: 'Дашборд', i: I.chart}, {v: 'users', l: 'Пользователи', i: I.users}, {v: 'cases', l: 'Кейсы', i: I.crate}, {v: 'skins', l: 'Скины', i: I.market},
  {v: 'withdrawals', l: 'Выводы', i: I.steamTrade}, {v: 'promos', l: 'Промокоды', i: I.ticket}, {v: 'invites', l: 'Инвайты', i: I.userPlus}, {v: 'partners', l: 'Партнёры', i: I.link},
  {v: 'tickets', l: 'Обращения', i: I.chat}, {v: 'settings', l: 'Настройки', i: I.gear}, {v: 'log', l: 'Журнал', i: I.clock}, {v: 'test', l: 'Тест анимаций', i: I.film},
];

/** Загрузка данных вкладки + перезагрузка по требованию */
function useAdm<T>(path: string | null, every = 0) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try { const r = await api<T>(path, undefined, {defer: true}); if (n === seq.current) { setData(r); setErr(''); } } catch (e: any) { if (n === seq.current) setErr(e.message || 'Ошибка'); }
  }, [path]);
  useEffect(() => {
    load();
    if (!every) return;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), every);
    return () => clearInterval(t);
  }, [load, every]);
  return {data, err, reload: load};
}
const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) useUI.getState().toast(ok, 'ok'); return true; } catch (e) { errToast(e); return false; } };
const post = (p: string, b: unknown) => api(p, b, {defer: true});
const del = (p: string) => api(p, undefined, {method: 'DELETE', defer: true});

export default function Admin() {
  const user = useStore((s) => s.user);
  const {tab = 'dashboard'} = useParams();
  if (!user || user.role !== 'admin') return <NotFound />;
  if (!TABS.some((t) => t.v === tab)) return <Navigate to="/admin/dashboard" replace />;
  return (
    <div className="wrap adm">
      <aside className="adm-side panel glass">
        <div className="adm-brand"><img src="brand/emblem.webp" alt="" /><div><b>KONTRA</b><small className="mu">Панель управления</small></div></div>
        {TABS.map((t) => <Link key={t.v} to={'/admin/' + t.v} className={clsx('adm-tab', tab === t.v && 'on')}><t.i />{t.l}</Link>)}
        <Link to="/" className="adm-tab"><I.back />На сайт</Link>
      </aside>
      <main className="adm-main">
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}} transition={{duration: 0.2}}>
            {tab === 'dashboard' && <Dash />}
            {tab === 'users' && <Users />}
            {tab === 'cases' && <Cases />}
            {tab === 'skins' && <Skins />}
            {tab === 'withdrawals' && <Wds />}
            {tab === 'promos' && <Promos />}
            {tab === 'invites' && <Invites />}
            {tab === 'partners' && <Partners />}
            {tab === 'tickets' && <Tickets />}
            {tab === 'settings' && <Sett />}
            {tab === 'log' && <Log />}
            {tab === 'test' && <Test />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

const H = ({t, s, children}: {t: string; s?: string; children?: React.ReactNode}) => <div className="adm-h"><h2 className="disp">{t}</h2>{s && <span className="mu">{s}</span>}<span className="sp" />{children}</div>;
const Loading = ({err}: {err?: string}) => <div className="panel glass adm-row mu">{err ? <span className="rd">{err}</span> : <><span className="spin" />Загружаем…</>}</div>;
const Empty = ({cols, t = 'Пусто'}: {cols: number; t?: string}) => <tr><td colSpan={cols} className="mu" style={{textAlign: 'center', padding: 30}}>{t}</td></tr>;

/* ---------------------------------- дашборд ---------------------------------- */
type Stats = {depToday: number; depCount: number; wdToday: number; wdCount: number; users: number; usersToday: number; opened: number; online: number; rtp: number; spent: number; won: number;
  days: number[]; turnover: number[]; deposits: number[]; big: {id: number; skin: string; at: number; user: {id: string; name: string; avatar: string}}[]};
function Chart({a, b}: {a: number[]; b: number[]}) {
  const max = Math.max(1, ...a, ...b);
  const pts = (v: number[]) => v.map((x, i) => `${(i / (v.length - 1)) * 600},${190 - (x / max) * 170}`).join(' ');
  return (
    <svg viewBox="0 0 600 200" preserveAspectRatio="none">
      <defs><linearGradient id="ag" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity=".45" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></linearGradient></defs>
      {[40, 80, 120, 160].map((y) => <line key={y} x1="0" x2="600" y1={y} y2={y} stroke="#222630" />)}
      <polygon points={`0,200 ${pts(a)} 600,200`} fill="url(#ag)" />
      <polyline points={pts(a)} fill="none" stroke="#ff5a1f" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      <polyline points={pts(b)} fill="none" stroke="#3be38b" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
function Dash() {
  const {data: d, err} = useAdm<Stats>('/admin/stats', 8000);
  if (!d) return <><H t="Дашборд" /><Loading err={err} /></>;
  const kpi = [
    {l: 'Пополнения сегодня', v: d.depToday, s: `${d.depCount} платежей`, c: 'var(--gn)'}, {l: 'Выводы сегодня', v: d.wdToday, s: `${d.wdCount} обменов`, c: '#66c0f4'},
    {l: 'GGR сегодня', v: d.depToday - d.wdToday, c: 'var(--or)'}, {l: 'Онлайн (реальные)', v: d.online, m: false, c: 'var(--gd)'},
    {l: 'Игроков', v: d.users, m: false, s: `+${d.usersToday} сегодня`, c: 'var(--vi)'}, {l: 'RTP факт.', v: 0, txt: d.spent ? (d.rtp * 100).toFixed(1) + '%' : '—', s: `${num(d.opened)} открытий`, c: 'var(--tx)'},
  ];
  return (
    <>
      <H t="Дашборд" s="реальные данные из базы · обновление каждые 8 секунд" />
      <div className="adm-kpi">
        {kpi.map((k) => <div key={k.l} className="panel glass kpi" style={{'--kc': k.c} as any}><small>{k.l}</small><b>{k.txt ?? <Counter value={k.v} money={k.m !== false} />}</b>{k.s && <span className="mu kpi-s">{k.s}</span>}</div>)}
      </div>
      <div className="adm-2">
        <div className="panel glass adm-chart">
          <div className="row" style={{justifyContent: 'space-between'}}><b className="hud">14 дней</b><span className="hud"><i className="lg or" />оборот кейсов <i className="lg gn" />пополнения</span></div>
          <Chart a={d.turnover} b={d.deposits} />
        </div>
        <div className="panel glass adm-ev">
          <b className="hud">Крупные дропы</b>
          {!d.big.length && <span className="mu">Пока нет дропов дороже 3 000 ₽</span>}
          {d.big.filter((x) => SKIN[x.skin]).map((x) => (
            <Link key={x.id} to={'/user/' + x.user.id} className="row adm-evr"><img src={SKIN[x.skin].img} alt="" /><div className="grow"><b>{x.user.name}</b><small className="mu">{fullName(SKIN[x.skin])} · {SKIN[x.skin].wear} · {ago(x.at)}</small></div><span className="hud">{rub(SKIN[x.skin].price)}</span></Link>
          ))}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------- пользователи ---------------------------------- */
type URow = {id: number; steam: string; name: string; avatar: string; balance: number; deposited: number; withdrawn: number; level: number; banned: boolean; role: 'user' | 'admin'; guest: boolean; login: string;
  joined: number; seen: number; partner: boolean; refPct: number | null; refCode: string; refs: number; refEarned: number};
function Users() {
  const me = useStore((s) => s.user)!;
  const [q, setQ] = useState('');
  const [qq, setQq] = useState('');
  useEffect(() => { const t = setTimeout(() => setQq(q), 300); return () => clearTimeout(t); }, [q]);
  const {data, err, reload} = useAdm<{total: number; users: URow[]}>('/admin/users?q=' + encodeURIComponent(qq));
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <H t="Пользователи" s={data ? `${num(data.total)} зарегистрировано` : ''} />
      <div className="srch big" style={{marginBottom: 14}}><I.search className="ico" /><input placeholder="Ник, логин, SteamID64 или реф-код" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Игрок</th><th>Вход</th><th>Ур.</th><th>Баланс</th><th>Пополнено</th><th>Рефералы</th><th>Был</th><th>Статус</th><th /></tr></thead>
            <tbody>
              {!data.users.length && <Empty cols={9} t="Никого не нашли" />}
              {data.users.map((u) => (
                <React.Fragment key={u.id}>
                  <tr className={clsx('u' + u.id === me.id && 'me-row')}>
                    <td><Link to={'/user/u' + u.id} className="row"><Ava src={u.avatar} size={30} /><b>{u.name}</b>{u.role === 'admin' && <span className="chip or" style={{'--cc': 'var(--or)'} as any}>Админ</span>}{u.partner && <span className="chip" style={{'--cc': 'var(--vi)'} as any}>Партнёр</span>}</Link></td>
                    <td className="hud mu">{u.guest ? (u.login ? 'логин: ' + u.login : 'гость') : u.steam}</td>
                    <td>{u.level}</td><td className="hud">{rub(u.balance)}</td><td className="hud">{rub(u.deposited)}</td>
                    <td className="hud">{u.refs ? <>{u.refs} · {rub(u.refEarned)}</> : <span className="mu">—</span>}</td>
                    <td className="mu">{ago(u.seen)}</td>
                    <td>{u.banned ? <span className="st rd">Заблокирован</span> : <span className="st gn">Активен</span>}</td>
                    <td><button className="btn btn-sm btn-ghost" onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? 'Свернуть' : 'Управлять'}</button></td>
                  </tr>
                  {open === u.id && <tr className="adm-xrow"><td colSpan={9}><UserEdit u={u} self={'u' + u.id === me.id} onSaved={reload} /></td></tr>}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
function UserEdit({u, self, onSaved}: {u: URow; self: boolean; onSaved: () => void}) {
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const [code, setCode] = useState(u.refCode);
  const [pct, setPct] = useState(u.refPct == null ? '' : String(u.refPct));
  const save = async (b: Record<string, unknown>, ok: string) => { if (await act(() => post('/admin/users/' + u.id, b), ok)) onSaved(); };
  return (
    <div className="adm-ue">
      <div className="adm-ue-c">
        <b className="hud">Доступ</b>
        <Lever on={!u.banned} onChange={(v) => !self && save({ban: !v}, v ? 'Разблокирован' : 'Заблокирован')}>{u.banned ? 'Заблокирован' : 'Активен'}</Lever>
        <Lever on={u.role === 'admin'} onChange={(v) => !(self && !v) && save({role: v ? 'admin' : 'user'}, v ? 'Выданы права администратора' : 'Права сняты')}>Администратор</Lever>
      </div>
      <div className="adm-ue-c">
        <b className="hud">Баланс · {rub(u.balance)}</b>
        <div className="row"><input className="field sm" placeholder="+1000 или -500" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.-]/g, ''))} /><input className="field sm" placeholder="Комментарий" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <button className="btn btn-sm btn-or" disabled={!+amt} onClick={() => save({credit: +amt, note}, +amt > 0 ? `Начислено ${rub(+amt)}` : `Списано ${rub(-amt)}`).then(() => setAmt(''))}>Применить</button>
      </div>
      <div className="adm-ue-c">
        <b className="hud">Партнёрка · {u.refs} рефералов</b>
        <Lever on={u.partner} onChange={(v) => save({partner: v}, v ? 'Медиа-партнёр включён' : 'Статус партнёра снят')}>Медиа-партнёр</Lever>
        <div className="row"><input className="field sm" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Реф-код" /><input className="field sm" style={{width: 90}} value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d.]/g, ''))} placeholder="% (авто)" title="Свой процент. Пусто — по уровням" /></div>
        <button className="btn btn-sm btn-ghost" onClick={() => save({refCode: code, refPct: pct === '' ? null : +pct}, 'Партнёрка обновлена')}>Сохранить</button>
      </div>
    </div>
  );
}

/* ---------------------------------- кейсы ---------------------------------- */
function Cases() {
  const cfg = useStore((s) => s.cfg);
  useStore((s) => s.catV);
  const {data} = useAdm<{opens: Record<string, number>; real: Record<string, number>}>('/admin/cases');
  const [cat, setCat] = useState<CaseCat | 'all' | 'custom'>('all');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<CaseDef | 'new' | null>(null);
  const cats = [...new Set(CASES.map((c) => c.cat))] as CaseCat[];
  const list = CASES.filter((c) => (cat === 'all' || (cat === 'custom' ? c.custom : c.cat === cat)) && (!q || c.name.toLowerCase().includes(q.toLowerCase())));
  const setPrice = (id: string, v: string) => {
    const p = Math.round(+v.replace(',', '.'));
    if (!p || p === (cfg.prices[id] ?? CASE[id].price)) return;
    act(() => post('/admin/cases/' + id, {price: p}), `Цена «${CASE[id].name}» — ${rub(p)}`);
  };
  const remove = async (c: CaseDef) => {
    if (!confirm(`Удалить кейс «${c.name}»? Если его уже открывали — он будет скрыт.`)) return;
    await act(async () => { const r = await del('/admin/cases/' + c.id) as {hidden: boolean}; useUI.getState().toast(r.hidden ? 'Кейс уже открывали — он скрыт' : 'Кейс удалён', 'ok'); });
  };
  if (edit) return <CaseEditor init={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />;
  return (
    <>
      <H t="Кейсы" s={`${CASES.length} кейсов · цена, видимость, окупаемость и фактический RTP`}><button className="btn btn-or" onClick={() => setEdit('new')}><I.plus className="ico" />Создать кейс</button></H>
      <div className="row adm-cf">
        <div className="cnav">
          <button className={clsx(cat === 'all' && 'on')} onClick={() => setCat('all')}>Все <small>{CASES.length}</small></button>
          <button className={clsx(cat === 'custom' && 'on')} onClick={() => setCat('custom')}>Свои <small>{CASES.filter((c) => c.custom).length}</small></button>
          {cats.map((k) => <button key={k} className={clsx(cat === k && 'on')} onClick={() => setCat(k)}>{CAT_LABEL[k]}</button>)}
        </div>
        <input className="field sm" placeholder="Поиск кейса" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="panel glass tblw">
        <table className="tbl">
          <thead><tr><th>Кейс</th><th>Риск</th><th>Цена</th><th>Ожидание</th><th>RTP</th><th>RTP факт.</th><th>Окуп</th><th>Макс ×</th><th>Пломба</th><th>Открытий</th><th>Видимость</th><th /></tr></thead>
          <tbody>
            {!list.length && <Empty cols={12} t={cat === 'custom' ? 'Своих кейсов пока нет — нажмите «Создать кейс»' : 'Ничего не нашли'} />}
            {list.map((c) => {
              const price = cfg.prices[c.id] ?? c.price;
              const o = caseOdds(c, price, cfg.rtp, cfg.seal);
              const real = data?.real[c.id];
              return (
                <tr key={c.id}>
                  <td><Link to={'/case/' + c.id} className="row"><img src={caseImg(c.id)} alt="" className="tbl-img" loading="lazy" /><div><b>{c.name}</b>{c.custom ? <><br /><small className="or">свой кейс</small></> : c.year ? <><br /><small className="mu">{c.year}</small></> : null}</div></Link></td>
                  <td>{c.off ? <span className="mu">офиц.</span> : c.risk ? <span className={clsx('risk', 'r' + ({low: 1, fifty: 1, mid: 2, high: 3} as const)[c.risk])}>{RISK_LABEL[c.risk]}</span> : <span className="mu">—</span>}</td>
                  <td>{c.price > 0 ? <input key={price} className="field sm" style={{width: 92}} defaultValue={price} inputMode="numeric" onBlur={(e) => setPrice(c.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /> : <span className="mu">—</span>}</td>
                  <td className="hud">{rub(o.ev)}</td>
                  <td className={clsx('hud', price && o.rtp > 1 ? 'rd' : 'gn')}>{price ? (o.rtp * 100).toFixed(1) + '%' : '—'}</td>
                  <td className={clsx('hud', real !== undefined && real > 1 ? 'rd' : 'mu')}>{real !== undefined ? (real * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="hud">{price ? Math.round(o.profit * 100) + '%' : '—'}</td>
                  <td className="hud">{price ? '×' + (o.maxX >= 100 ? Math.round(o.maxX) : o.maxX.toFixed(1)) : '—'}</td>
                  <td className="hud mu">{o.pSeal ? (o.pSeal * 100).toFixed(3) + '%' : '—'}</td>
                  <td className="hud">{num(data?.opens[c.id] || 0)}</td>
                  <td><Lever on={!cfg.hidden[c.id]} onChange={(v) => act(() => post('/admin/cases/' + c.id, {hidden: !v}))}>{cfg.hidden[c.id] ? 'Скрыт' : 'Виден'}</Lever></td>
                  <td>{c.custom && <div className="row" style={{gap: 4}}><button className="iconbtn" title="Изменить" onClick={() => setEdit(c)}><I.pen className="ico" /></button><button className="iconbtn" title="Удалить" onClick={() => remove(c)}><I.trash className="ico" /></button></div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Загрузка картинки на сервер: файл → dataURL → /admin/upload → путь uploads/… */
async function uploadFile(f: File) {
  if (f.size > 2.5e6) throw new Error('Картинка больше 2,5 МБ');
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
  const r = await api<{url: string}>('/admin/upload', {data}, {defer: true});
  return r.url;
}
function Upload({onUrl, label = 'Загрузить'}: {onUrl: (u: string) => void; label?: string}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input ref={ref} type="file" accept="image/png,image/webp,image/jpeg,image/gif" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { onUrl(await uploadFile(f)); } catch (er) { errToast(er); } finally { setBusy(false); }
      }} />
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => ref.current?.click()} disabled={busy}>{busy ? <span className="spin" /> : <I.image className="ico" />}{label}</button>
    </>
  );
}

type Draft = {name: string; price: number; cat: CaseCat; accent: string; badge: string; desc: string; art: string; risk: 'low' | 'mid' | 'high'; rtp: number | null; items: string[]};
const ARTS = () => [...new Set(CASES.filter((c) => !c.off || c.cat === 'official').map((c) => caseImg(c.id)))].slice(0, 60);
const sid = (s: string) => s.toLowerCase();
function CaseEditor({init, onClose}: {init: CaseDef | null; onClose: () => void}) {
  const cfg = useStore((s) => s.cfg);
  const [d, setD] = useState<Draft>(() => init
    ? {name: init.name, price: init.price, cat: init.cat, accent: init.accent, badge: init.badge || '', desc: init.desc, art: init.art || caseImg(init.id), risk: (init.risk === 'fifty' ? 'low' : init.risk) || 'mid', rtp: init.rtp ?? null, items: [...init.items]}
    : {name: '', price: 199, cat: 'special', accent: '#ff7a1a', badge: 'NEW', desc: '', art: 'cases/kiosk.webp', risk: 'mid', rtp: null, items: []});
  const [q, setQ] = useState('');
  const [rar, setRar] = useState<Rarity | 'all'>('all');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({...x, ...p}));
  const pool = useMemo(() => {
    const ql = sid(q.trim());
    return Object.values(SKIN).filter((s) => (rar === 'all' || s.rarity === rar) && (!ql || sid(fullName(s) + ' ' + s.wear).includes(ql))).sort((a, b) => a.price - b.price).slice(0, 120);
  }, [q, rar]);
  const draft = useMemo<CaseDef>(() => ({id: '__pv:' + d.items.join('|') + ':' + d.risk + ':' + d.rtp, name: d.name, price: d.price, cat: d.cat, accent: d.accent, badge: d.badge, desc: d.desc, art: d.art, risk: d.risk, rtp: d.rtp ?? undefined, items: d.items}), [d]);
  const prices = d.items.map((x) => SKIN[x]?.price || 0);
  const problem = d.name.trim().length < 2 ? 'Название — от 2 символов' : !(d.price >= 1) ? 'Укажите цену' : d.items.length < 2 ? 'Добавьте хотя бы 2 скина'
    : Math.max(...prices) < d.price ? 'Нужен скин дороже кейса' : Math.min(...prices) > d.price * 0.9 ? 'Нужен скин дешевле 90% цены кейса' : '';
  const o = !problem || (d.items.length >= 2 && d.price > 0) ? (() => { try { return caseOdds(draft, d.price, cfg.rtp, cfg.seal); } catch { return null; } })() : null;
  const toggle = (id: string) => set({items: d.items.includes(id) ? d.items.filter((x) => x !== id) : d.items.length >= 200 ? d.items : [...d.items, id]});
  const save = async () => {
    if (problem) { useUI.getState().toast(problem, 'err'); return; }
    setBusy(true);
    const body = {...d, rtp: d.rtp};
    const ok = await act(() => (init ? api('/admin/cases/' + init.id, body, {method: 'PUT', defer: true}) : post('/admin/cases', body)), init ? 'Кейс сохранён' : 'Кейс создан — он уже на главной');
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <>
      <H t={init ? 'Редактор кейса' : 'Новый кейс'} s="изменения сразу появятся у всех игроков"><button className="btn btn-ghost" onClick={onClose}><I.back className="ico" />К списку</button><button className="btn btn-or" onClick={save} disabled={busy || !!problem}>{busy ? <span className="spin" /> : <I.check className="ico" />}Сохранить</button></H>
      <div className="ce">
        <div className="panel glass ce-form">
          <div className="ce-prev" style={{'--ac': d.accent} as any}>
            <img src={d.art} alt="" />
            {d.badge && <span className="ce-badge">{d.badge}</span>}
            <b>{d.name || 'Название кейса'}</b><span className="hud">{rub(d.price || 0)}</span>
          </div>
          <label className="label">Название</label>
          <input className="field" value={d.name} maxLength={40} onChange={(e) => set({name: e.target.value})} placeholder="Например, Ночной рейд" />
          <div className="ce-2">
            <div><label className="label">Цена, ₽</label><input className="field" inputMode="decimal" value={d.price || ''} onChange={(e) => set({price: +e.target.value.replace(',', '.').replace(/[^\d.]/g, '') || 0})} /></div>
            <div><label className="label">Раздел</label><select className="field sel" value={d.cat} onChange={(e) => set({cat: e.target.value as CaseCat})}>{(Object.keys(CAT_LABEL) as CaseCat[]).filter((k) => k !== 'free' && k !== 'official').map((k) => <option key={k} value={k}>{CAT_LABEL[k]}</option>)}</select></div>
          </div>
          <div className="ce-2">
            <div><label className="label">Риск</label><Seg value={d.risk} onChange={(v) => set({risk: v})} options={[{v: 'low', l: 'Низкий'}, {v: 'mid', l: 'Средний'}, {v: 'high', l: 'Высокий'}]} /></div>
            <div><label className="label">Цвет и бейдж</label><div className="row"><input type="color" className="ce-color" value={d.accent} onChange={(e) => set({accent: e.target.value})} /><input className="field" maxLength={12} value={d.badge} onChange={(e) => set({badge: e.target.value})} placeholder="NEW" /></div></div>
          </div>
          <label className="label">RTP кейса · {d.rtp == null ? 'по умолчанию (90%)' : Math.round(d.rtp * 100) + '%'}</label>
          <div className="row"><input type="range" min={60} max={98} value={Math.round((d.rtp ?? 0.9) * 100)} onChange={(e) => set({rtp: +e.target.value / 100})} style={{flex: 1}} />{d.rtp != null && <button className="btn btn-sm btn-ghost" onClick={() => set({rtp: null})}>сброс</button>}</div>
          <label className="label">Описание</label>
          <textarea className="field" rows={2} maxLength={300} value={d.desc} onChange={(e) => set({desc: e.target.value})} placeholder="Пара слов о кейсе" />
          <div className="row" style={{justifyContent: 'space-between'}}><label className="label">Картинка</label><Upload onUrl={(u) => set({art: u})} label="Своя картинка" /></div>
          <div className="ce-arts">
            {[...new Set([d.art, ...ARTS()])].map((a) => <button key={a} className={clsx(d.art === a && 'on')} onClick={() => set({art: a})}><img src={a} alt="" loading="lazy" /></button>)}
          </div>
        </div>
        <div className="ce-right">
          <div className="panel glass ce-odds">
            <div className="row" style={{justifyContent: 'space-between'}}><b className="hud">Содержимое · {d.items.length}</b>{problem ? <span className="rd hud">{problem}</span> : <span className="gn hud">готово к сохранению</span>}</div>
            {o && !problem && (
              <div className="ce-kpi">
                <div><small>Ожидание</small><b>{rub(o.ev)}</b></div><div><small>RTP</small><b className={o.rtp > 1 ? 'rd' : 'gn'}>{(o.rtp * 100).toFixed(1)}%</b></div>
                <div><small>Окуп</small><b>{Math.round(o.profit * 100)}%</b></div><div><small>Макс ×</small><b>×{o.maxX >= 100 ? Math.round(o.maxX) : o.maxX.toFixed(1)}</b></div>
                <div><small>Пломба</small><b>{o.pSeal ? (o.pSeal * 100).toFixed(3) + '%' : '—'}</b></div>
              </div>
            )}
            <div className="ce-items">
              {!d.items.length && <div className="empty">Добавьте скины из списка справа. Шансы рассчитаются автоматически под цену и RTP</div>}
              {(o && !problem ? o.ids : [...d.items].sort((a, b) => (SKIN[b]?.price || 0) - (SKIN[a]?.price || 0))).map((id) => {
                const s = SKIN[id];
                if (!s) return null;
                const i = o && !problem ? o.ids.indexOf(id) : -1;
                return (
                  <button key={id} className="ce-it" style={{'--rc': RARITY[s.rarity].color} as any} onClick={() => toggle(id)} title="Убрать">
                    <img src={s.img} alt="" /><span className="grow"><b>{fullName(s)}</b><small className="mu">{s.wear} · {rub(s.price)}</small></span>
                    {i >= 0 && <em>{(o!.ch[i] * 100).toFixed(o!.ch[i] < 0.01 ? 3 : 2)}%</em>}<I.x className="ico" />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="panel glass ce-pick">
            <div className="row" style={{gap: 8}}>
              <div className="srch grow"><I.search className="ico" /><input placeholder="Поиск скина: AK-47 Redline FT" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select className="field sel sm" value={rar} onChange={(e) => setRar(e.target.value as any)}><option value="all">Все редкости</option>{(Object.keys(RARITY) as Rarity[]).map((r) => <option key={r} value={r}>{RARITY[r].label}</option>)}</select>
            </div>
            <div className="ce-pool">
              {pool.map((s) => (
                <button key={s.id} className={clsx('ce-ps', d.items.includes(s.id) && 'on')} style={{'--rc': RARITY[s.rarity].color} as any} onClick={() => toggle(s.id)}>
                  <img src={s.img} alt="" loading="lazy" /><small>{s.weapon} · {s.wear}</small><b>{s.name}</b><span className="hud">{rub(s.price)}</span>{d.items.includes(s.id) && <i><I.check /></i>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------- скины ---------------------------------- */
const RAR_KEYS = Object.keys(RARITY) as Rarity[];
function Skins() {
  useStore((s) => s.catV);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'all' | 'custom'>('all');
  const [add, setAdd] = useState(false);
  const ql = sid(q.trim());
  const list = BASES.filter((b) => (only === 'all' || b.custom) && (!ql || sid(b.weapon + ' ' + b.name).includes(ql))).slice(0, ql || only === 'custom' ? 60 : 24);
  const setPrice = (id: string, v: string) => {
    const t = v.trim();
    const p = t === '' ? null : Math.round(+t.replace(',', '.') * 100) / 100;
    if (p !== null && !(p > 0)) return;
    if (p === SKIN[id]?.price) return;
    act(() => post('/admin/skins/' + encodeURIComponent(id) + '/price', {price: p}), p === null ? 'Цена сброшена к рыночной' : `Цена: ${rub(p)}`);
  };
  const remove = async (base: string) => { if (confirm('Удалить скин? Он пропадёт и из кейсов.')) await act(() => del('/admin/skins/' + encodeURIComponent(base)), 'Скин удалён'); };
  return (
    <>
      <H t="Скины" s={`${num(BASES.length)} скинов · ${num(Object.keys(SKIN).length)} вариантов износа`}><button className="btn btn-or" onClick={() => setAdd(!add)}>{add ? <><I.x className="ico" />Закрыть</> : <><I.plus className="ico" />Добавить скин</>}</button></H>
      <AnimatePresence>{add && <motion.div initial={{opacity: 0, height: 0}} animate={{opacity: 1, height: 'auto'}} exit={{opacity: 0, height: 0}} style={{overflow: 'hidden'}}><SkinForm onDone={() => setAdd(false)} /></motion.div>}</AnimatePresence>
      <div className="row adm-cf">
        <Seg value={only} onChange={setOnly} options={[{v: 'all', l: 'Все'}, {v: 'custom', l: 'Свои'}]} />
        <div className="srch" style={{width: 320}}><I.search className="ico" /><input placeholder="Оружие или название" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <div className="panel glass tblw">
        <table className="tbl">
          <thead><tr><th>Скин</th><th>Редкость</th><th>Варианты и цены (пустое поле — рыночная цена)</th><th /></tr></thead>
          <tbody>
            {!list.length && <Empty cols={4} t={only === 'custom' ? 'Своих скинов пока нет' : 'Ничего не нашли'} />}
            {list.map((b) => (
              <tr key={b.id}>
                <td><div className="row"><img src={b.img} alt="" className="tbl-img" loading="lazy" /><div><small className="mu">{b.weapon}</small><br /><b>{b.name}</b>{b.custom && <small className="or"> · свой</small>}</div></div></td>
                <td><span style={{color: RARITY[b.rarity].color}} className="hud">{RARITY[b.rarity].label}</span></td>
                <td><div className="sk-vars">{b.vars.map((v) => SKIN[v] && (
                  <label key={v} className={clsx('sk-v', SKIN[v].st && 'st')}><span>{SKIN[v].st ? 'ST ' : ''}{SKIN[v].wear}</span><input key={SKIN[v].price} className="field sm" defaultValue={SKIN[v].price} onBlur={(e) => setPrice(v, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></label>
                ))}</div></td>
                <td>{b.custom && <button className="iconbtn" title="Удалить" onClick={() => remove(b.id)}><I.trash className="ico" /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!ql && only === 'all' && <p className="mu" style={{fontSize: 12.5}}>Показаны первые 24 скина — воспользуйтесь поиском, чтобы найти нужный.</p>}
    </>
  );
}
function SkinForm({onDone}: {onDone: () => void}) {
  const [f, setF] = useState({weapon: '', name: '', rarity: 'classified' as Rarity, cat: 'rifle', img: ''});
  const [vars, setVars] = useState<Record<string, string>>({FT: ''});
  const [busy, setBusy] = useState(false);
  const keys = WEARS.flatMap((w) => [w.k + '', w.k + 's']);
  const save = async () => {
    const list = Object.entries(vars).filter(([, p]) => +p > 0).map(([k, p]) => ({wear: k.replace('s', '') as WearK, st: k.endsWith('s'), price: +p}));
    setBusy(true);
    const ok = await act(() => post('/admin/skins', {...f, vars: list}), `Скин ${f.weapon} | ${f.name} добавлен — его можно класть в кейсы`);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className="panel glass sk-form">
      <div className="sk-img">{f.img ? <img src={f.img} alt="" /> : <I.image />}<Upload onUrl={(u) => setF({...f, img: u})} label={f.img ? 'Заменить' : 'Картинка'} /></div>
      <div className="sk-f">
        <div className="ce-2">
          <div><label className="label">Оружие</label><input className="field" value={f.weapon} onChange={(e) => setF({...f, weapon: e.target.value})} placeholder="AK-47" /></div>
          <div><label className="label">Название</label><input className="field" value={f.name} onChange={(e) => setF({...f, name: e.target.value})} placeholder="Ночной рейд" /></div>
        </div>
        <div className="ce-2">
          <div><label className="label">Редкость</label><select className="field sel" value={f.rarity} onChange={(e) => setF({...f, rarity: e.target.value as Rarity})}>{RAR_KEYS.map((r) => <option key={r} value={r}>{RARITY[r].label}</option>)}</select></div>
          <div><label className="label">Тип</label><select className="field sel" value={f.cat} onChange={(e) => setF({...f, cat: e.target.value})}>{Object.entries(SKIN_CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        </div>
        <label className="label">Износ и цены, ₽ (отметьте нужные)</label>
        <div className="sk-w">
          {keys.map((k) => {
            const on = vars[k] !== undefined;
            return (
              <label key={k} className={clsx('sk-wc', on && 'on', k.endsWith('s') && 'st')}>
                <input type="checkbox" checked={on} onChange={() => setVars((v) => { const n = {...v}; if (on) delete n[k]; else n[k] = ''; return n; })} />
                <span>{k.endsWith('s') ? 'ST™ ' : ''}{k.replace('s', '') === 'VN' ? '★ без износа' : k.replace('s', '')}</span>
                {on && <input className="field sm" inputMode="decimal" value={vars[k]} onChange={(e) => setVars({...vars, [k]: e.target.value.replace(',', '.').replace(/[^\d.]/g, '')})} placeholder="цена" />}
              </label>
            );
          })}
        </div>
        <div className="row"><button className="btn btn-or" onClick={save} disabled={busy || !f.img || f.weapon.length < 2 || f.name.length < 2 || !Object.values(vars).some((p) => +p > 0)}>{busy ? <span className="spin" /> : <I.plus className="ico" />}Добавить скин</button><small className="mu">Картинка — PNG/WEBP на прозрачном фоне, до 2,5 МБ</small></div>
      </div>
    </div>
  );
}

/* ---------------------------------- выводы ---------------------------------- */
type WRow = {id: string; uid: string; skin: string; price: number; status: WdStatus; bot: string; offer: string; at: number; trade: string; user: {id: string; name: string; avatar: string}};
function Wds() {
  const manual = useStore((s) => s.cfg.manualWd);
  const {data, err, reload} = useAdm<{list: WRow[]}>('/admin/withdrawals', 6000);
  const setSt = async (id: string, status: WdStatus) => { if (await act(() => post('/admin/withdrawals/' + id, {status}))) reload(); };
  return (
    <>
      <H t="Выводы" s="очередь трейд-ботов" />
      <div className="panel glass adm-row">
        <Lever on={manual} onChange={(v) => act(() => post('/admin/settings', {manualWd: v}))}>Ручная модерация всех выводов</Lever>
        <span className="mu">Включите, чтобы новые выводы ждали одобрения здесь</span>
      </div>
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Игрок</th><th>Предмет</th><th>Цена</th><th>Бот</th><th>Создан</th><th>Статус</th><th>Действия</th></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={7} t="Заявок нет" />}
              {data.list.map((w) => (
                <tr key={w.id}>
                  <td><Link to={'/user/' + w.user.id} className="row"><Ava src={w.user.avatar} size={26} />{w.user.name}</Link></td>
                  <td><div className="row">{SKIN[w.skin] && <img src={SKIN[w.skin].img} alt="" className="tbl-img" />}{SKIN[w.skin] ? `${fullName(SKIN[w.skin])} · ${SKIN[w.skin].wear}` : w.skin}</div></td>
                  <td className="hud">{rub(w.price)}</td><td className="mu">{w.bot}</td><td className="mu" title={dateTime(w.at)}>{ago(w.at)}</td>
                  <td><span className="st" style={{color: WD_LABEL[w.status][1]}}>{WD_LABEL[w.status][0]}</span></td>
                  <td className="row">
                    {w.status === 'moderation' && <><button className="btn btn-sm btn-green" onClick={() => setSt(w.id, 'searching')}>Одобрить</button><button className="btn btn-sm btn-red" onClick={() => setSt(w.id, 'declined')}>Отклонить</button></>}
                    {(w.status === 'searching' || w.status === 'sent') && <><button className="btn btn-sm btn-ghost" onClick={() => setSt(w.id, 'done')}>Завершить</button><button className="btn btn-sm btn-line" onClick={() => setSt(w.id, 'declined')}>Вернуть</button></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- промокоды ---------------------------------- */
type PRow = {code: string; kind: 'deposit' | 'balance'; pct: number; amount: number; uses: number; max: number};
function Promos() {
  const {data, err, reload} = useAdm<{list: PRow[]}>('/admin/promos');
  const [f, setF] = useState({code: '', kind: 'deposit' as PRow['kind'], pct: 10, amount: 100, max: 100});
  const add = async () => { if (await act(() => post('/admin/promos', f), `Промокод ${f.code.toUpperCase()} создан`)) { setF({...f, code: ''}); reload(); } };
  return (
    <>
      <H t="Промокоды" />
      <div className="panel glass adm-form">
        <input className="field" placeholder="КОД" value={f.code} onChange={(e) => setF({...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')})} />
        <select className="field sel" value={f.kind} onChange={(e) => setF({...f, kind: e.target.value as any})}><option value="deposit">% к депозиту</option><option value="balance">₽ на баланс</option></select>
        <input className="field" inputMode="numeric" value={f.kind === 'deposit' ? f.pct : f.amount} onChange={(e) => { const v = +e.target.value.replace(/\D/g, '') || 0; setF(f.kind === 'deposit' ? {...f, pct: v} : {...f, amount: v}); }} title={f.kind === 'deposit' ? 'Процент' : 'Сумма'} />
        <input className="field" inputMode="numeric" value={f.max} onChange={(e) => setF({...f, max: +e.target.value.replace(/\D/g, '') || 1})} title="Лимит активаций" />
        <button className="btn btn-or" onClick={add} disabled={f.code.length < 3}><I.plus className="ico" />Создать</button>
      </div>
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Код</th><th>Тип</th><th>Значение</th><th>Активаций</th><th /></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={5} />}
              {data.list.map((p) => (
                <tr key={p.code}>
                  <td><b className="hud">{p.code}</b></td><td className="mu">{p.kind === 'deposit' ? 'Бонус к депозиту' : 'На баланс'}</td>
                  <td className="hud">{p.kind === 'deposit' ? `+${p.pct}%` : rub(p.amount || 0)}</td>
                  <td><div className="row"><div className="pbar sm" style={{width: 120}}><i style={{width: `${Math.min(100, (p.uses / Math.max(1, p.max)) * 100)}%`}} /></div><span className="hud mu">{num(p.uses)} / {num(p.max)}</span></div></td>
                  <td><button className="iconbtn" onClick={async () => { if (await act(() => del('/admin/promos/' + encodeURIComponent(p.code)), p.uses ? 'Промокод закрыт (у него есть активации)' : 'Удалён')) reload(); }} title="Удалить"><I.trash className="ico" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- инвайты ---------------------------------- */
type IRow = {code: string; max: number; uses: number; note: string; by: string; at: number};
function Invites() {
  const inviteOnly = useStore((s) => s.cfg.inviteOnly);
  const {data, err, reload} = useAdm<{list: IRow[]}>('/admin/invites');
  const [f, setF] = useState({code: '', count: 1, max: 1, note: ''});
  const [made, setMade] = useState<string[]>([]);
  const create = async () => {
    try {
      const r = await post('/admin/invites', {...f, code: f.count === 1 ? f.code : ''}) as {codes: string[]};
      setMade(r.codes); setF({...f, code: ''}); reload();
      useUI.getState().toast(`Создано кодов: ${r.codes.length}`, 'ok');
    } catch (e) { errToast(e); }
  };
  const link = (c: string) => location.origin + '/r/' + c;
  return (
    <>
      <H t="Инвайт-коды" s="приглашения для закрытой регистрации" />
      <div className="panel glass adm-row">
        <Lever on={inviteOnly} onChange={(v) => act(() => post('/admin/settings', {inviteOnly: v}), v ? 'Регистрация только по приглашениям' : 'Регистрация открыта')}>Регистрация только по коду</Lever>
        <span className="mu">Подходит и инвайт-код, и реф-код любого игрока. Первый пользователь сайта регистрируется без кода.</span>
      </div>
      <div className="panel glass adm-form inv-form">
        <input className="field" placeholder="Свой код (необязательно)" value={f.code} disabled={f.count > 1} onChange={(e) => setF({...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')})} />
        <label className="adm-fl"><small>Сколько кодов</small><input className="field" inputMode="numeric" value={f.count} onChange={(e) => setF({...f, count: Math.min(50, Math.max(1, +e.target.value.replace(/\D/g, '') || 1))})} /></label>
        <label className="adm-fl"><small>Активаций на код</small><input className="field" inputMode="numeric" value={f.max} onChange={(e) => setF({...f, max: Math.max(1, +e.target.value.replace(/\D/g, '') || 1)})} /></label>
        <input className="field" placeholder="Заметка: для кого" value={f.note} onChange={(e) => setF({...f, note: e.target.value})} />
        <button className="btn btn-or" onClick={create}><I.plus className="ico" />Создать</button>
      </div>
      {made.length > 0 && (
        <div className="panel glass adm-row inv-made">
          <b className="hud">Новые коды:</b>
          {made.map((c) => <button key={c} className="chip" onClick={() => { copy(link(c)); useUI.getState().toast('Ссылка скопирована', 'ok'); }} title={link(c)}>{c} <I.copy width={12} /></button>)}
          <button className="btn btn-sm btn-ghost" onClick={() => { copy(made.map(link).join('\n')); useUI.getState().toast('Все ссылки скопированы', 'ok'); }}>Скопировать все ссылки</button>
        </div>
      )}
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Код</th><th>Ссылка</th><th>Использован</th><th>Заметка</th><th>Создал</th><th /></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={6} t="Кодов пока нет" />}
              {data.list.map((x) => (
                <tr key={x.code} className={clsx(x.uses >= x.max && 'dim-row')}>
                  <td><b className="hud">{x.code}</b></td>
                  <td><button className="lnk mu" onClick={() => { copy(link(x.code)); useUI.getState().toast('Ссылка скопирована', 'ok'); }}>{link(x.code).replace(/^https?:\/\//, '')} <I.copy width={12} /></button></td>
                  <td className="hud">{x.uses} / {x.max}</td><td className="mu">{x.note || '—'}</td><td className="mu">{x.by} · {ago(x.at)}</td>
                  <td><button className="iconbtn" title="Удалить" onClick={async () => { if (await act(() => del('/admin/invites/' + encodeURIComponent(x.code)))) reload(); }}><I.trash className="ico" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- партнёры ---------------------------------- */
type PartRow = {id: number; name: string; avatar: string; code: string; pct: number | null; partner: boolean; earned: number; balance: number; clicks: number; refs: number; active: number; dep: number};
function Partners() {
  const {data, err, reload} = useAdm<{list: PartRow[]}>('/admin/partners');
  const upd = async (id: number, b: Record<string, unknown>, ok: string) => { if (await act(() => post('/admin/users/' + id, b), ok)) reload(); };
  return (
    <>
      <H t="Партнёры" s="реферальная программа и медиа-партнёры (блогеры, стримеры)" />
      <div className="panel glass adm-row mu" style={{fontSize: 13}}>Процент по умолчанию растёт с числом активных рефералов (3% → 10%). Медиа-партнёру можно задать свой процент — например, 15–25% для стримера.</div>
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Партнёр</th><th>Код</th><th>Переходы</th><th>Рефералы</th><th>Активные</th><th>Пополнили</th><th>Заработал</th><th>К выплате</th><th>Свой %</th><th>Медиа</th></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={10} t="Пока никто никого не пригласил" />}
              {data.list.map((p) => (
                <tr key={p.id}>
                  <td><Link to={'/user/u' + p.id} className="row"><Ava src={p.avatar} size={28} /><b>{p.name}</b></Link></td>
                  <td className="hud">{p.code}</td><td className="hud">{num(p.clicks)}</td><td className="hud">{num(p.refs)}</td><td className="hud">{num(p.active)}</td>
                  <td className="hud">{rub(p.dep)}</td><td className="hud gn">{rub(p.earned)}</td><td className="hud">{rub(p.balance)}</td>
                  <td><input key={String(p.pct)} className="field sm" style={{width: 70}} defaultValue={p.pct ?? ''} placeholder="авто" onBlur={(e) => { const v = e.target.value.trim(); if (v !== String(p.pct ?? '')) upd(p.id, {refPct: v === '' ? null : +v}, 'Процент обновлён'); }} /></td>
                  <td><Lever on={p.partner} onChange={(v) => upd(p.id, {partner: v}, v ? 'Медиа-партнёр' : 'Статус снят')}>{p.partner ? 'Да' : 'Нет'}</Lever></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- обращения ---------------------------------- */
type TRow = {id: number; topic: string; body: string; status: 'open' | 'answered' | 'closed'; reply: string; at: number; user: {id: string; name: string; avatar: string}};
const T_ST: Record<TRow['status'], [string, string]> = {open: ['Открыто', 'var(--gd)'], answered: ['Есть ответ', 'var(--gn)'], closed: ['Закрыто', 'var(--mu)']};
function Tickets() {
  const {data, err, reload} = useAdm<{list: TRow[]}>('/admin/tickets', 15000);
  const [open, setOpen] = useState<number | null>(null);
  const [txt, setTxt] = useState('');
  const send = async (id: number, b: Record<string, unknown>, ok: string) => { if (await act(() => post('/admin/tickets/' + id, b), ok)) { setTxt(''); reload(); } };
  return (
    <>
      <H t="Обращения" s={data ? `${data.list.filter((t) => t.status === 'open').length} ждут ответа` : ''} />
      {!data ? <Loading err={err} /> : (
        <div className="panel glass adm-tk">
          {!data.list.length && <div className="empty">Обращений нет</div>}
          {data.list.map((t) => (
            <div key={t.id} className={clsx('tk', open === t.id && 'on')}>
              <button className="row tk-h" onClick={() => { setOpen(open === t.id ? null : t.id); setTxt(t.reply); }}>
                <Ava src={t.user.avatar} size={28} /><b>{t.user.name}</b><span className="grow mu">{t.topic} — {t.body.slice(0, 80)}</span>
                <span className="st" style={{color: T_ST[t.status][1]}}>{T_ST[t.status][0]}</span><small className="mu">{ago(t.at)}</small>
              </button>
              {open === t.id && (
                <div className="tk-b">
                  <p>{t.body}</p>
                  <textarea className="field" rows={3} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Ответ игроку — он увидит его в поддержке и получит уведомление" />
                  <div className="row">
                    <button className="btn btn-sm btn-or" disabled={!txt.trim()} onClick={() => send(t.id, {reply: txt}, 'Ответ отправлен')}><I.send className="ico" />Ответить</button>
                    {t.status !== 'closed' ? <button className="btn btn-sm btn-ghost" onClick={() => send(t.id, {status: 'closed'}, 'Закрыто')}>Закрыть</button> : <button className="btn btn-sm btn-ghost" onClick={() => send(t.id, {status: 'open'}, 'Открыто снова')}>Открыть снова</button>}
                    <Link to={'/user/' + t.user.id} className="btn btn-sm btn-line">Профиль</Link>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------------------------------- настройки ---------------------------------- */
function Sett() {
  const a = useStore((s) => s.cfg);
  const [loc, setLoc] = useState({rtp: a.rtp, seal: a.seal, notice: a.notice, refBonus: a.refBonus});
  useEffect(() => setLoc({rtp: a.rtp, seal: a.seal, notice: a.notice, refBonus: a.refBonus}), [a.rtp, a.seal, a.notice, a.refBonus]);
  const save = (b: Record<string, unknown>, ok = 'Сохранено') => act(() => post('/admin/settings', b), ok);
  const commit = (k: 'rtp' | 'seal' | 'refBonus') => () => { if (loc[k] !== a[k]) save({[k]: loc[k]}); };
  return (
    <>
      <H t="Настройки" s="применяются сразу для всех игроков" />
      <div className="panel glass adm-set">
        <div className="set-r"><div><b>RTP кейсов</b><small className="mu">Доля возврата игроку в среднем по всем кейсам</small></div><div className="row"><input type="range" min={75} max={100} value={Math.round(loc.rtp * 100)} onChange={(e) => setLoc({...loc, rtp: +e.target.value / 100})} onPointerUp={commit('rtp')} onKeyUp={commit('rtp')} /><b className="hud" style={{width: 50}}>{Math.round(loc.rtp * 100)}%</b></div></div>
        <div className="set-r"><div><b>Доля Золотой пломбы в RTP</b><small className="mu">Шанс = доля × RTP × цена / {rub(goldEv())}; например, кейс за 299 ₽ — {CASE.seal ? (sealChance(CASE.seal, 299, loc.rtp, loc.seal) * 100).toFixed(3) : '—'}%</small></div><div className="row"><input type="range" min={0} max={100} value={Math.round(loc.seal * 1000)} onChange={(e) => setLoc({...loc, seal: +e.target.value / 1000})} onPointerUp={commit('seal')} onKeyUp={commit('seal')} /><b className="hud" style={{width: 50}}>{(loc.seal * 100).toFixed(1)}%</b></div></div>
        <div className="set-r"><div><b>Ручная модерация выводов</b><small className="mu">Все выводы ждут одобрения администратора</small></div><Lever on={a.manualWd} onChange={(v) => save({manualWd: v})}>{a.manualWd ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Вход по логину и паролю</b><small className="mu">Регистрация без Steam. Выключите, чтобы оставить только Steam</small></div><Lever on={a.guestLogin} onChange={(v) => save({guestLogin: v})}>{a.guestLogin ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Регистрация только по приглашению</b><small className="mu">Нужен инвайт-код или реф-код игрока</small></div><Lever on={a.inviteOnly} onChange={(v) => save({inviteOnly: v})}>{a.inviteOnly ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Бонус приглашённому к первому пополнению</b><small className="mu">Игрок, пришедший по реф-ссылке, получит +N% к первому депозиту</small></div><div className="row"><input type="range" min={0} max={50} value={loc.refBonus} onChange={(e) => setLoc({...loc, refBonus: +e.target.value})} onPointerUp={commit('refBonus')} onKeyUp={commit('refBonus')} /><b className="hud" style={{width: 50}}>+{loc.refBonus}%</b></div></div>
        <div className="set-r"><div><b>Фоновая активность</b><small className="mu">Боты в ленте дропов и батлах, чтобы сайт не выглядел пустым. На реальные деньги не влияет</small></div><Lever on={a.fake} onChange={(v) => save({fake: v})}>{a.fake ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r col-r"><div><b>Объявление над сайтом</b><small className="mu">Пустое поле — без баннера</small></div><div className="row"><input className="field" value={loc.notice} onChange={(e) => setLoc({...loc, notice: e.target.value})} placeholder="Например: Технические работы с 03:00 до 03:30 МСК" /><button className="btn btn-or" disabled={loc.notice === a.notice} onClick={() => save({notice: loc.notice}, loc.notice ? 'Объявление опубликовано' : 'Объявление снято')}>Сохранить</button></div></div>
      </div>
    </>
  );
}

/* ---------------------------------- журнал ---------------------------------- */
const LOG_L: Record<string, string> = {user: 'Игрок', settings: 'Настройки', case: 'Кейс', 'case+': 'Новый кейс', 'case~': 'Кейс изменён', 'case-': 'Кейс удалён', withdrawal: 'Вывод', 'promo+': 'Промокод', 'promo-': 'Промокод удалён',
  'invite+': 'Инвайты', 'invite-': 'Инвайт удалён', skin$: 'Цена скина', 'skin+': 'Новый скин', 'skin-': 'Скин удалён', ticket: 'Обращение'};
function Log() {
  const {data, err} = useAdm<{list: {id: number; admin: string; action: string; data: any; at: number}[]}>('/admin/log');
  return (
    <>
      <H t="Журнал действий" s="кто из администраторов что менял" />
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Когда</th><th>Админ</th><th>Действие</th><th>Детали</th></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={4} />}
              {data.list.map((l) => <tr key={l.id}><td className="mu" title={dateTime(l.at)}>{ago(l.at)}</td><td>{l.admin}</td><td><b>{LOG_L[l.action] || l.action}</b></td><td className="hud mu adm-log">{JSON.stringify(l.data)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- тест ---------------------------------- */
function Test() {
  const force = useStore((s) => s.force);
  const user = useStore((s) => s.user)!;
  const [rr, setRr] = useState<null | 'red' | 'gold'>(null);
  const [gs, setGs] = useState(false);
  const F: {v: ForceMode; l: string; d: string}[] = [
    {v: 'covert', l: 'Тайное', d: 'красная заставка'}, {v: 'gold', l: '★ Особый', d: 'золотая заставка'}, {v: 'seal', l: 'Золотая пломба', d: 'монета + контейнер'},
  ];
  return (
    <>
      <H t="Тест анимаций" s="подкрутка следующего открытия — только для вашего аккаунта" />
      <div className="adm-test">
        {F.map((x) => (
          <button key={x.v} className={clsx('panel glass tst', force === x.v && 'on')} onClick={() => act(() => post('/admin/force', {mode: force === x.v ? null : x.v}))}>
            <b>{x.l}</b><small className="mu">{x.d}</small><span className="chip">{force === x.v ? 'Сработает при следующем открытии' : 'Выключено'}</span>
          </button>
        ))}
      </div>
      <div className="row" style={{gap: 10, flexWrap: 'wrap', marginTop: 16}}>
        <button className="btn btn-red" onClick={() => setRr('red')}><I.film className="ico" />Видео «Код красный»</button>
        <button className="btn btn-gold" onClick={() => setRr('gold')}><I.film className="ico" />Видео «Код золотой»</button>
        <button className="btn btn-ghost" onClick={() => setGs(true)}>Анимация пломбы</button>
        <button className="btn btn-line" onClick={() => act(() => post('/admin/users/' + user.id.slice(1), {credit: 10000, note: 'Тестовое начисление'}), '+10 000 ₽')}>+10 000 ₽ на баланс</button>
        <Link to="/case/seal" className="btn btn-or">Открыть кейс</Link>
      </div>
      <AnimatePresence>
        {rr && <RareReveal key="rr" kind={rr} onDone={() => setRr(null)} />}
        {gs && <GoldenSeal key="gs" onDone={(s) => { setGs(false); useUI.getState().toast(`Из контейнера: ${fullName(SKIN[s])} (тест, не начислено)`, 'gold'); }} />}
      </AnimatePresence>
    </>
  );
}
