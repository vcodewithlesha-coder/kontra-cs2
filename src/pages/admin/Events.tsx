import React, {useEffect, useState} from 'react';
import clsx from 'clsx';
import {CASE, caseImg} from '../../data/catalog';
import {useStore, type Banner} from '../../store';
import {I} from '../../components/Icons';
import {Lever, Modal, Seg} from '../../components/ui';
import {BADGES, COVERS, FRAMES} from '../../lib/rules';
import {EVENT_THEMES, NO_EVENT, defaultSeason, tierXp, type EventCfg, type Reward, type RewardKind, type Season} from '../../lib/season';
import {asset} from '../../lib/net';
import {dateTime, num, rub} from '../../lib/format';
import {RewardArt} from '../Season';
import {act, del, post, useAdm, H, Loading, Upload} from './kit';

/* Ивенты (тема, множитель опыта, ивент-кейсы), баннеры на главной и редактор сезонного пропуска */

/** ISO → значение для <input type="datetime-local"> в местном времени и обратно */
const toLocal = (iso: string | number) => { if (!iso) return ''; const d = new Date(iso); return isNaN(+d) ? '' : new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : '');
const HERO = ['hero/port.webp', 'hero/battles.webp', 'hero/upgrade.webp', 'hero/rare-red.webp', 'hero/rare-gold.webp', 'hero/seal.webp'];

function EventEd() {
  const ev = useStore((s) => s.cfg.event);
  const [d, setD] = useState<EventCfg>(ev);
  useEffect(() => setD(ev), [ev]);
  const up = (p: Partial<EventCfg>) => setD((x) => ({...x, ...p}));
  const th = EVENT_THEMES.find((t) => t.v === d.theme)!;
  const save = (e: EventCfg, ok: string) => act(() => post('/admin/settings', {event: e}), ok);
  const live = ev.theme !== 'none' && (!ev.ends || Date.parse(ev.ends) > Date.now());
  const cases = Object.values(CASE).filter((c) => c.id !== 'daily' && c.id !== 'gold');
  return (
    <section className="panel glass ae">
      <div className="ae-h"><b className="disp">Ивент</b>{live ? <span className="chip gn">Идёт · {EVENT_THEMES.find((t) => t.v === ev.theme)?.l}</span> : <span className="chip">Выключен</span>}<span className="sp" />
        {live && <button className="btn btn-sm btn-line" onClick={() => save({...NO_EVENT}, 'Ивент выключен')}>Выключить</button>}</div>
      <div className="ae-themes">
        {EVENT_THEMES.map((t) => <button key={t.v} className={clsx('ae-th', d.theme === t.v && 'on')} style={{'--eh': t.hue} as any} onClick={() => up({theme: t.v, title: d.title || (t.v === 'none' ? '' : t.l + ' на KONTRA')})}><span>{t.emoji || '—'}</span>{t.l}</button>)}
      </div>
      {d.theme !== 'none' && (
        <>
          <div className="ae-grid">
            <label><span className="label">Заголовок</span><input className="field" value={d.title} maxLength={60} onChange={(e) => up({title: e.target.value})} placeholder={th.l} /></label>
            <label><span className="label">Окончание</span><input className="field" type="datetime-local" value={toLocal(d.ends)} onChange={(e) => up({ends: fromLocal(e.target.value)})} /></label>
            <label className="wide"><span className="label">Описание</span><input className="field" value={d.sub} maxLength={140} onChange={(e) => up({sub: e.target.value})} placeholder="Снег, подарки и двойной опыт до конца недели" /></label>
            <label><span className="label">Множитель опыта · ×{d.xpMul}</span><input type="range" min={1} max={5} step={0.5} value={d.xpMul} onChange={(e) => up({xpMul: +e.target.value})} /></label>
            <div className="ae-lv"><span className="label">Украшения сайта</span><Lever on={d.deco} onChange={(v) => up({deco: v})}>{d.deco ? 'Снег/угли/лепестки' : 'Без частиц'}</Lever></div>
          </div>
          <div className="label" style={{margin: '14px 0 8px'}}>Ивент-кейсы на главной · {d.cases.length}/12</div>
          <div className="ae-cases">
            {cases.map((c) => { const on = d.cases.includes(c.id); return (
              <button key={c.id} className={clsx('ae-case', on && 'on')} onClick={() => up({cases: on ? d.cases.filter((x) => x !== c.id) : [...d.cases, c.id].slice(0, 12)})}>
                <img src={caseImg(c.id)} alt="" loading="lazy" /><span>{c.name}</span><small className="mu">{rub(c.price)}</small>{on && <i><I.check /></i>}
              </button>); })}
          </div>
          <div className={'ae-prev evs ev-' + d.theme} style={{'--eh': th.hue} as any}>
            <div className="evs-in"><span className="evs-e">{th.emoji}</span><b className="evs-t">{d.title || th.l}</b>{d.sub && <span className="evs-s mu">{d.sub}</span>}{d.xpMul > 1 && <span className="evs-x">XP ×{d.xpMul}</span>}{d.ends && <span className="evs-c"><I.clock />до {dateTime(Date.parse(d.ends))}</span>}</div>
          </div>
        </>
      )}
      <div className="ae-foot"><span className="mu">Ивент добавит слайд в баннер, полосу под шапкой, частицы и множитель опыта для уровней и сезона.</span><span className="sp" />
        <button className="btn btn-or" onClick={() => save(d, d.theme === 'none' ? 'Ивент выключен' : 'Ивент запущен')}>{d.theme === 'none' ? 'Сохранить' : live ? 'Сохранить ивент' : 'Запустить ивент'}</button></div>
    </section>
  );
}

const NEW_B: Banner = {id: 0, title: '', sub: '', img: 'hero/rare-gold.webp', link: '/', btn: 'Открыть', color: '#ff5a1f', sort: 0, active: true, starts: 0, ends: 0};
function BannerEd({b, onClose, onSaved}: {b: Banner; onClose: () => void; onSaved: (l: Banner[]) => void}) {
  const [d, setD] = useState<Banner>(b);
  const up = (p: Partial<Banner>) => setD((x) => ({...x, ...p}));
  const save = () => act(async () => { const r = await post('/admin/banners', {...d, starts: d.starts ? new Date(d.starts).toISOString() : null, ends: d.ends ? new Date(d.ends).toISOString() : null}); onSaved(r.list); onClose(); }, b.id ? 'Баннер сохранён' : 'Баннер добавлен');
  return (
    <Modal onClose={onClose} w={760} className="m-ban">
      <h3 className="disp">{b.id ? 'Баннер' : 'Новый баннер'}</h3>
      <div className="ab-prev hero" style={{'--bc': d.color} as any}>
        <div className="hero-s"><div className="hero-art" style={{backgroundImage: d.img ? `url("${encodeURI(asset(d.img))}")` : undefined}} />
          <div className="hero-c"><span className="stamp hero-stamp">Новое</span><h1>{d.title || 'Заголовок баннера'}</h1>{d.sub && <p>{d.sub}</p>}{d.link && <div className="hero-cta"><span className="btn btn-or">{d.btn || 'Подробнее'}<I.arrow className="ico" /></span></div>}</div></div>
      </div>
      <div className="ae-grid">
        <label className="wide"><span className="label">Заголовок</span><input className="field" value={d.title} maxLength={80} onChange={(e) => up({title: e.target.value})} placeholder="Новый кейс «Кровь и сталь»" /></label>
        <label className="wide"><span className="label">Текст</span><input className="field" value={d.sub} maxLength={200} onChange={(e) => up({sub: e.target.value})} placeholder="Ножи и перчатки с шансом до 3%" /></label>
        <label><span className="label">Кнопка</span><input className="field" value={d.btn} maxLength={30} onChange={(e) => up({btn: e.target.value})} /></label>
        <label><span className="label" title="Например /case/heavy или https://…">Ссылка</span><input className="field" value={d.link} maxLength={300} onChange={(e) => up({link: e.target.value})} /></label>
        <label><span className="label">Цвет</span><span className="row"><input type="color" value={d.color} onChange={(e) => up({color: e.target.value})} /><input className="field" value={d.color} onChange={(e) => up({color: e.target.value})} style={{width: 110}} /></span></label>
        <label><span className="label">Порядок</span><input className="field" type="number" value={d.sort} onChange={(e) => up({sort: +e.target.value})} /></label>
        <label><span className="label">Показ с</span><input className="field" type="datetime-local" value={toLocal(d.starts)} onChange={(e) => up({starts: e.target.value ? Date.parse(fromLocal(e.target.value)) : 0})} /></label>
        <label><span className="label">Показ до</span><input className="field" type="datetime-local" value={toLocal(d.ends)} onChange={(e) => up({ends: e.target.value ? Date.parse(fromLocal(e.target.value)) : 0})} /></label>
      </div>
      <div className="label" style={{margin: '14px 0 8px'}}>Картинка</div>
      <div className="ab-imgs">
        {HERO.map((h) => <button key={h} className={clsx('ab-img', d.img === h && 'on')} style={{backgroundImage: `url(${h})`}} onClick={() => up({img: h})} aria-label={h} />)}
        {d.img && !HERO.includes(d.img) && <button className="ab-img on" style={{backgroundImage: `url("${encodeURI(asset(d.img))}")`}} aria-label="Своя картинка" />}
        <Upload onUrl={(u) => up({img: u})} label="Своя картинка" />
      </div>
      <div className="ae-foot"><Lever on={d.active} onChange={(v) => up({active: v})}>{d.active ? 'Показывается' : 'Скрыт'}</Lever><span className="sp" /><button className="btn btn-ghost" onClick={onClose}>Отмена</button><button className="btn btn-or" onClick={save} disabled={!d.title.trim()}>Сохранить</button></div>
    </Modal>
  );
}

function Banners() {
  const {data, err} = useAdm<{list: Banner[]}>('/admin/banners');
  const [list, setList] = useState<Banner[] | null>(null);
  const [ed, setEd] = useState<Banner | null>(null);
  useEffect(() => { if (data) setList(data.list); }, [data]);
  const now = Date.now();
  const toggle = (b: Banner) => act(async () => setList((await post('/admin/banners', {...b, active: !b.active, starts: b.starts ? new Date(b.starts).toISOString() : null, ends: b.ends ? new Date(b.ends).toISOString() : null})).list));
  const remove = (b: Banner) => confirm(`Удалить баннер «${b.title}»?`) && act(async () => setList((await del('/admin/banners/' + b.id)).list), 'Баннер удалён');
  return (
    <section className="panel glass ae">
      <div className="ae-h"><b className="disp">Баннеры на главной</b><span className="mu">идут в слайдере перед стандартными</span><span className="sp" /><button className="btn btn-sm btn-or" onClick={() => setEd(NEW_B)}><I.plus className="ico" />Баннер</button></div>
      {!list ? <Loading err={err} /> : !list.length ? <div className="mu ae-empty">Своих баннеров нет — на главной показываются стандартные слайды</div> : (
        <div className="ab-list">
          {list.map((b) => {
            const st = !b.active ? 'Скрыт' : b.starts && b.starts > now ? 'Запланирован' : b.ends && b.ends <= now ? 'Завершён' : 'Показывается';
            return (
              <div key={b.id} className={clsx('ab-row', st !== 'Показывается' && 'off')} style={{'--bc': b.color} as any}>
                <span className="ab-th" style={{backgroundImage: b.img ? `url("${encodeURI(asset(b.img))}")` : undefined}} />
                <span className="ab-t"><b>{b.title}</b><small className="mu">{b.sub || '—'}</small><small className="mu">{b.link || 'без ссылки'}{b.ends ? ` · до ${dateTime(b.ends)}` : ''}</small></span>
                <span className={clsx('chip', st === 'Показывается' && 'gn')}>{st}</span>
                <Lever on={b.active} onChange={() => toggle(b)}>{''}</Lever>
                <button className="iconbtn" onClick={() => setEd(b)} aria-label="Изменить"><I.pen /></button>
                <button className="iconbtn" onClick={() => remove(b)} aria-label="Удалить"><I.trash /></button>
              </div>
            );
          })}
        </div>
      )}
      {ed && <BannerEd b={ed} onClose={() => setEd(null)} onSaved={setList} />}
    </section>
  );
}

const KINDS: {v: RewardKind | ''; l: string}[] = [{v: '', l: '—'}, {v: 'bal', l: '₽'}, {v: 'skin', l: 'Скин ≈ ₽'}, {v: 'frame', l: 'Рамка'}, {v: 'cover', l: 'Обложка'}, {v: 'badge', l: 'Значок'}];
const OPTS: Record<string, {id: string; name: string}[]> = {frame: FRAMES.filter((f) => f.id !== 'none'), cover: COVERS, badge: BADGES};
function RewardIn({r, onChange}: {r?: Reward | null; onChange: (r: Reward | null) => void}) {
  const k = r?.k || '';
  return (
    <span className="ar-in">
      <select className="field" value={k} onChange={(e) => { const v = e.target.value as RewardKind | ''; onChange(!v ? null : {k: v, v: v === 'bal' || v === 'skin' ? 50 : OPTS[v][0].id}); }}>
        {KINDS.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}
      </select>
      {r && (r.k === 'bal' || r.k === 'skin') && <input className="field" type="number" min={1} value={r.v} onChange={(e) => onChange({...r, v: Math.max(1, +e.target.value || 1)})} />}
      {r && OPTS[r.k] && <select className="field" value={String(r.v)} onChange={(e) => onChange({...r, v: e.target.value})}>{OPTS[r.k].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
      {r && <span className="ar-art"><RewardArt r={r} /></span>}
    </span>
  );
}

function SeasonEd() {
  const s0 = useStore((s) => s.cfg.season);
  const [d, setD] = useState<Season>(s0);
  useEffect(() => setD(s0), [s0]);
  const up = (p: Partial<Season>) => setD((x) => ({...x, ...p}));
  const tier = (i: number, p: Partial<Season['tiers'][0]>) => setD((x) => ({...x, tiers: x.tiers.map((t, j) => (j === i ? {...t, ...p} : t))}));
  const changedId = d.id !== s0.id;
  const save = () => {
    if (changedId && !confirm(`Новый ID сезона «${d.id}» — у всех игроков прогресс сезона начнётся с нуля. Продолжить?`)) return;
    act(() => post('/admin/settings', {season: d}), changedId ? 'Новый сезон запущен' : 'Сезон сохранён');
  };
  const total = d.tiers.reduce((a, t) => a + (t.free?.k === 'bal' ? +t.free.v : 0) + (t.prem?.k === 'bal' ? +t.prem.v : 0), 0);
  const skins = d.tiers.reduce((a, t) => a + (t.free?.k === 'skin' ? +t.free.v : 0) + (t.prem?.k === 'skin' ? +t.prem.v : 0), 0);
  return (
    <section className="panel glass ae">
      <div className="ae-h"><b className="disp">Сезонный пропуск</b><span className="mu">{d.tiers.length} ур. · ₽ {rub(total)} · скины ≈ {rub(skins)}</span><span className="sp" />
        <button className="btn btn-sm btn-ghost" onClick={() => confirm('Заменить уровни и награды на стандартные 30 уровней?') && setD({...defaultSeason(), id: d.id, name: d.name})}><I.refresh className="ico" />Стандартные уровни</button></div>
      <div className="ae-grid">
        <label className="wide"><span className="label">Название</span><input className="field" value={d.name} maxLength={60} onChange={(e) => up({name: e.target.value})} /></label>
        <label><span className="label">ID сезона (новый ID = новый сезон)</span><input className="field" value={d.id} maxLength={24} onChange={(e) => up({id: e.target.value.replace(/[^\w-]/g, '')})} /></label>
        <label><span className="label">Окончание</span><input className="field" type="datetime-local" value={toLocal(d.ends)} onChange={(e) => up({ends: fromLocal(e.target.value)})} /></label>
        <label><span className="label">Цена премиума, ₽</span><input className="field" type="number" min={0} value={d.price} onChange={(e) => up({price: Math.max(0, +e.target.value || 0)})} /></label>
      </div>
      {changedId && <div className="ae-warn"><I.bolt />ID изменён: после сохранения начнётся новый сезон, опыт и полученные награды обнулятся для всех</div>}
      <div className="tblw ae-tiers">
        <table className="tbl">
          <thead><tr><th>Ур.</th><th>XP (всего)</th><th>Бесплатно</th><th>Премиум</th><th /></tr></thead>
          <tbody>
            {d.tiers.map((t, i) => (
              <tr key={i}>
                <td><b>{i + 1}</b></td>
                <td><input className="field" type="number" min={1} value={t.xp} onChange={(e) => tier(i, {xp: Math.max(1, +e.target.value || 1)})} style={{width: 92}} /></td>
                <td><RewardIn r={t.free} onChange={(r) => tier(i, {free: r})} /></td>
                <td><RewardIn r={t.prem} onChange={(r) => tier(i, {prem: r})} /></td>
                <td><button className="iconbtn" onClick={() => setD((x) => ({...x, tiers: x.tiers.filter((_, j) => j !== i)}))} aria-label="Удалить уровень" disabled={d.tiers.length <= 1}><I.trash /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ae-foot">
        <button className="btn btn-sm btn-ghost" onClick={() => d.tiers.length < 60 && setD((x) => ({...x, tiers: [...x.tiers, {xp: Math.max(tierXp(x.tiers.length + 1), (x.tiers.at(-1)?.xp || 0) + 100), free: {k: 'bal', v: 50}, prem: {k: 'skin', v: 500}}]}))}><I.plus className="ico" />Уровень</button>
        <span className="mu">Опыт: 1 ₽ ставок = 1 XP. Последний уровень — {num(d.tiers.at(-1)?.xp || 0)} XP</span><span className="sp" />
        <button className="btn btn-ghost" onClick={() => setD(s0)}>Сбросить правки</button>
        <button className="btn btn-or" onClick={save}>Сохранить сезон</button>
      </div>
    </section>
  );
}

export function Events() {
  const [t, setT] = useState<'event' | 'banners' | 'season'>('event');
  return (
    <>
      <H t="Ивенты и сезон" s="праздничные темы, баннеры и сезонный пропуск">
        <Seg value={t} onChange={setT} options={[{v: 'event', l: 'Ивент'}, {v: 'banners', l: 'Баннеры'}, {v: 'season', l: 'Сезон'}]} />
      </H>
      {t === 'event' && <EventEd />}
      {t === 'banners' && <Banners />}
      {t === 'season' && <SeasonEd />}
    </>
  );
}
