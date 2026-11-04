import React, {useDeferredValue, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {BASES, RARITY, SKIN, WEAR, WEARS, fullName, type Base, type Rarity, type Skin, type WearK} from '../data/catalog';
import {requireAuth, useStore, useUI} from '../store';
import ItemCard from '../components/ItemCard';
import {I} from '../components/Icons';
import {Lever, Modal, Rays, SecH, Seg} from '../components/ui';
import {num, rub} from '../lib/format';
import {api, errToast} from '../lib/api';
import {sfx} from '../lib/sound';
import {burst} from '../lib/fx';

/* Маркет: плитка = скин без износа («от X ₽»), по клику — компактное окно выбора износа / StatTrak™ / цены, как на lis-skins */
const CATS = [{v: 'all', l: 'Все'}, {v: 'knife', l: 'Ножи'}, {v: 'gloves', l: 'Перчатки'}, {v: 'rifle', l: 'Винтовки'}, {v: 'sniper', l: 'Снайперские'}, {v: 'pistol', l: 'Пистолеты'}, {v: 'smg', l: 'ПП'}, {v: 'heavy', l: 'Тяжёлое'}];
const SORTS = [{v: 'pd', l: 'Сначала дорогие'}, {v: 'pa', l: 'Сначала дешёвые'}, {v: 'r', l: 'По редкости'}, {v: 'n', l: 'По названию'}] as const;
type SortK = (typeof SORTS)[number]['v'];
const PAGES = [36, 60, 96];
const WK: WearK[] = ['FN', 'MW', 'FT', 'WW', 'BS', 'VN'];

type Group = {b: Base; vars: Skin[]; min: number; max: number; st: boolean; rep: Skin; key: string};
const groupsOf = (): Group[] => BASES.filter((b) => b.cat !== 'equip' && b.vars.length).map((b) => {
  const vars = b.vars.map((v) => SKIN[v]).filter(Boolean);
  const plain = vars.filter((v) => !v.st);
  const rep = [...(plain.length ? plain : vars)].sort((x, y) => x.price - y.price)[0];
  return {b, vars, min: Math.min(...vars.map((v) => v.price)), max: Math.max(...vars.map((v) => v.price)), st: vars.some((v) => v.st), rep, key: `${b.weapon} ${b.name}`.toLowerCase()};
}).filter((g) => g.rep);

export default function Market() {
  const catV = useStore((s) => s.catV);
  const all = useMemo(groupsOf, [catV]);
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [rar, setRar] = useState<'all' | Rarity>('all');
  const [wear, setWear] = useState<'all' | WearK>('all');
  const [st, setSt] = useState(false);
  const [sort, setSort] = useState<SortK>('pd');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [per, setPer] = useState(60);
  const [page, setPage] = useState(1);
  const [pick, setPick] = useState<Group | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const ql = dq.trim().toLowerCase();
    const mn = +min || 0, mx = +max || Infinity;
    // в группе остаются только варианты под фильтры (износ, StatTrak, цена) — по ним же «от X ₽»
    const out: (Group & {from: number})[] = [];
    for (const g of all) {
      if (cat !== 'all' && g.b.cat !== cat) continue;
      if (rar !== 'all' && g.b.rarity !== rar) continue;
      if (ql && !g.key.includes(ql)) continue;
      const v = g.vars.filter((s) => (wear === 'all' || s.wear === wear) && (!st || s.st) && s.price >= mn && s.price <= mx);
      if (!v.length) continue;
      out.push({...g, from: Math.min(...v.map((s) => s.price))});
    }
    const tier = (g: Group) => RARITY[g.b.rarity].tier;
    if (sort === 'pd') out.sort((a, b) => b.from - a.from);
    else if (sort === 'pa') out.sort((a, b) => a.from - b.from);
    else if (sort === 'r') out.sort((a, b) => tier(b) - tier(a) || b.from - a.from);
    else out.sort((a, b) => a.b.weapon.localeCompare(b.b.weapon) || a.b.name.localeCompare(b.b.name));
    return out;
  }, [all, cat, dq, rar, wear, st, sort, min, max]);
  useEffect(() => setPage(1), [cat, dq, rar, wear, st, sort, min, max, per]);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const cur = Math.min(page, pages);
  const go = (n: number) => { setPage(n); sfx.click(); const y = (top.current?.getBoundingClientRect().top ?? 0) + scrollY - 90; if (scrollY > y) window.scrollTo({top: y, behavior: 'smooth'}); };
  const offers = useMemo(() => list.reduce((a, g) => a + g.vars.length, 0), [list]);

  return (
    <div className="wrap mkt">
      <SecH title="Маркет" sub={`${num(list.length)} скинов · ${num(offers)} предложений · реальные цены Skinport · покупка мгновенно на баланс`} />
      <div className="mkt-f panel glass">
        <div className="srch big"><I.search className="ico" /><input placeholder="Поиск: AK-47 Redline, Karambit, Butterfly…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Seg value={cat} onChange={setCat} options={CATS} className="mkt-cats" />
        <div className="row mkt-r">
          <select className="field sel" value={rar} onChange={(e) => setRar(e.target.value as any)} aria-label="Редкость">
            <option value="all">Любая редкость</option>
            {(Object.keys(RARITY) as Rarity[]).map((r) => <option key={r} value={r}>{RARITY[r].label}</option>)}
          </select>
          <select className="field sel" value={wear} onChange={(e) => setWear(e.target.value as any)} aria-label="Износ">
            <option value="all">Любой износ</option>
            {WEARS.slice(0, 5).map((w) => <option key={w.k} value={w.k}>{w.k} · {w.label}</option>)}
            <option value="VN">★ Без износа (vanilla)</option>
          </select>
          <input className="field" placeholder="Цена от" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} aria-label="Цена от" />
          <input className="field" placeholder="до" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} aria-label="Цена до" />
          <select className="field sel" value={sort} onChange={(e) => setSort(e.target.value as SortK)} aria-label="Сортировка">
            {SORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
          <Lever on={st} onChange={setSt}>StatTrak™</Lever>
        </div>
      </div>
      <div className="mkt-bar" ref={top}>
        <span className="mu">Показано {num(Math.min(list.length, (cur - 1) * per + 1))}–{num(Math.min(list.length, cur * per))} из {num(list.length)}</span>
        <span className="sp" />
        <span className="mu">На странице</span>
        <Seg value={per} onChange={setPer} options={PAGES.map((n) => ({v: n, l: String(n)}))} className="mkt-per" />
      </div>
      <div className="igrid mkt-grid">
        {list.slice((cur - 1) * per, cur * per).map((g) => (
          <ItemCard key={g.b.id} skin={g.rep.id} noWear priceText={<>от {rub(g.from)}</>} onClick={() => { sfx.click(); setPick(g); }}>
            {g.st && <span className="mk-st" title="Есть StatTrak™">ST</span>}
            <span className="mk-w">{WK.filter((w) => g.vars.some((v) => v.wear === w)).map((w) => <i key={w}>{w === 'VN' ? '★' : w}</i>)}</span>
            <span className="ic-buy">Выбрать</span>
          </ItemCard>
        ))}
      </div>
      {!list.length && <div className="empty">Ничего не нашлось — попробуйте изменить фильтры</div>}
      {pages > 1 && <Pager cur={cur} pages={pages} go={go} />}
      <AnimatePresence>{pick && <Picker key={pick.b.id} g={pick} onClose={() => setPick(null)} prefWear={wear === 'all' ? undefined : wear} prefSt={st} />}</AnimatePresence>
    </div>
  );
}

/** Нумерованные страницы: 1 … 4 5 [6] 7 8 … 20 */
function Pager({cur, pages, go}: {cur: number; pages: number; go: (n: number) => void}) {
  const nums: (number | '…')[] = [];
  const add = (n: number) => { if (!nums.includes(n)) nums.push(n); };
  add(1);
  if (cur - 2 > 2) nums.push('…');
  for (let n = Math.max(2, cur - 2); n <= Math.min(pages - 1, cur + 2); n++) add(n);
  if (cur + 2 < pages - 1) nums.push('…');
  if (pages > 1) add(pages);
  return (
    <nav className="pager" aria-label="Страницы">
      <button className="pg-a" disabled={cur <= 1} onClick={() => go(cur - 1)} aria-label="Назад"><I.back /></button>
      {nums.map((n, i) => n === '…' ? <span key={'e' + i} className="pg-e">…</span> : <button key={n} className={clsx('pg-n', n === cur && 'on')} onClick={() => go(n)} aria-current={n === cur ? 'page' : undefined}>{n}</button>)}
      <button className="pg-a nx" disabled={cur >= pages} onClick={() => go(cur + 1)} aria-label="Вперёд"><I.back /></button>
    </nav>
  );
}

/** Окно выбора: износ (с ценами), StatTrak™, диапазон float, покупка */
function Picker({g, onClose, prefWear, prefSt}: {g: Group; onClose: () => void; prefWear?: WearK; prefSt?: boolean}) {
  const balance = useStore((s) => s.balance);
  const user = useStore((s) => s.user);
  const hasSt = g.st, hasPlain = g.vars.some((v) => !v.st);
  const [st, setSt] = useState(!!prefSt && hasSt || !hasPlain);
  const of = (w: WearK, s = st) => g.vars.find((v) => v.wear === w && v.st === s);
  const first = (s: boolean) => (prefWear && of(prefWear, s) ? prefWear : WK.find((w) => of(w, s)) || 'FT');
  const [wear, setWear] = useState<WearK>(() => first(st));
  const [busy, setBusy] = useState(false);
  const v = of(wear) || of(first(st))!;
  const r = RARITY[g.b.rarity];
  const switchSt = (x: boolean) => { setSt(x); if (!of(wear, x)) setWear(first(x)); };
  const buy = async () => {
    if (!requireAuth() || busy || !v) return;
    setBusy(true);
    try {
      await api('/market/buy', {skin: v.id});
      sfx.coin();
      burst({x: innerWidth / 2, y: innerHeight / 2, colors: [r.color, '#fff'], n: 70});
      useUI.getState().toast(`${fullName(v)} (${v.wear}) — в инвентаре`, 'ok');
      onClose();
    } catch (e) { errToast(e, v.price); setBusy(false); }
  };
  if (!v) return null;
  const lack = !!user && balance + 1e-9 < v.price;
  return (
    <Modal onClose={onClose} w={720} className="m-pick" hz={r.color}>
      <div className="pk" style={{'--rc': r.color} as any}>
        <div className={clsx('pk-stage', 'r-' + g.b.rarity)}>
          <Rays color={r.color} />
          <AnimatePresence mode="popLayout">
            <motion.img key={v.id} src={v.img} alt="" initial={{opacity: 0, scale: 0.85, rotate: -4}} animate={{opacity: 1, scale: 1, rotate: 0}} exit={{opacity: 0, scale: 0.9}} transition={{type: 'spring', stiffness: 260, damping: 22}} />
          </AnimatePresence>
          <span className="pk-rar"><i />{r.label}</span>
        </div>
        <div className="pk-main">
          <small className="mu">{g.b.weapon}</small>
          <h3>{st && <span className="st-tag">StatTrak™</span>}{g.b.name}</h3>
          <div className="label pk-l">Износ</div>
          <div className="pk-wears">
            {WK.filter((w) => g.vars.some((x) => x.wear === w)).map((w) => {
              const x = of(w);
              return (
                <button key={w} className={clsx('pk-w', w === wear && 'on', !x && 'na')} disabled={!x} onClick={() => { sfx.click(); setWear(w); }} title={WEAR[w].label}>
                  <b>{w === 'VN' ? '★' : w}</b><span>{x ? rub(x.price) : 'нет'}</span>
                </button>
              );
            })}
          </div>
          {hasSt && hasPlain && (
            <div className="pk-st">
              <Seg value={st ? 'st' : 'n'} onChange={(x) => switchSt(x === 'st')} options={[{v: 'n', l: 'Обычный'}, {v: 'st', l: <><i className="st-dot" />StatTrak™</>}]} />
            </div>
          )}
          <div className="pk-float">
            <div className="row"><span className="label">Float</span><span className="hud mu">{WEAR[v.wear].label} · {v.minF.toFixed(2)} – {v.maxF.toFixed(2)}</span></div>
            <div className="pk-fl"><i style={{left: v.minF * 100 + '%', width: Math.max(1.5, (v.maxF - v.minF) * 100) + '%'}} />{[0.07, 0.15, 0.38, 0.45].map((x) => <em key={x} style={{left: x * 100 + '%'}} />)}</div>
          </div>
          <div className="pk-buy">
            <div><small className="mu">Цена</small><b className="disp">{rub(v.price)}</b></div>
            <button className={clsx('btn btn-lg', lack ? 'btn-line' : 'btn-or')} onClick={buy} disabled={busy}>{busy ? <span className="spin" /> : <I.market className="ico" />}{lack ? 'Пополнить' : 'Купить'}</button>
          </div>
          {lack && <small className="mu pk-lack">На балансе {rub(balance)} — не хватает {rub(v.price - balance)}</small>}
        </div>
      </div>
    </Modal>
  );
}
