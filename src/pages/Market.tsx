import React, {useDeferredValue, useEffect, useMemo, useRef, useState} from 'react';
import {BY_PRICE, RARITY, WEARS, fullName, type Rarity, type Skin} from '../data/catalog';
import {useUI} from '../store';
import ItemCard from '../components/ItemCard';
import {I} from '../components/Icons';
import {Lever, SecH, Seg} from '../components/ui';
import {num} from '../lib/format';

const CATS = [{v: 'all', l: 'Все'}, {v: 'knife', l: 'Ножи'}, {v: 'gloves', l: 'Перчатки'}, {v: 'rifle', l: 'Винтовки'}, {v: 'sniper', l: 'Снайперские'}, {v: 'pistol', l: 'Пистолеты'}, {v: 'smg', l: 'ПП'}, {v: 'heavy', l: 'Тяжёлое'}];
const PAGE = 60;
const KEY = new Map<string, string>();
const key = (s: Skin) => { let k = KEY.get(s.id); if (!k) { k = (fullName(s) + ' ' + s.wear).toLowerCase(); KEY.set(s.id, k); } return k; };

export default function Market() {
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [rar, setRar] = useState<'all' | Rarity>('all');
  const [wear, setWear] = useState('all');
  const [st, setSt] = useState(false);
  const [sort, setSort] = useState<'pd' | 'pa' | 'n'>('pd');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [page, setPage] = useState(1);
  const more = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const ql = dq.trim().toLowerCase();
    const mn = +min || 0, mx = +max || Infinity;
    const l = BY_PRICE.filter((s) => s.cat !== 'equip' && (cat === 'all' || s.cat === cat) && (rar === 'all' || s.rarity === rar) && (wear === 'all' || s.wear === wear) && (!st || s.st) && s.price >= mn && s.price <= mx && (!ql || key(s).includes(ql)));
    if (sort === 'pd') return l.reverse();
    if (sort === 'n') return l.sort((a, b) => a.weapon.localeCompare(b.weapon) || a.name.localeCompare(b.name));
    return l;
  }, [cat, dq, rar, wear, st, sort, min, max]);
  useEffect(() => setPage(1), [cat, dq, rar, wear, st, sort, min, max]);

  // бесконечная прокрутка: подгружаем следующую страницу, когда низ списка показался на экране
  const hasMore = list.length > page * PAGE;
  useEffect(() => {
    const el = more.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setPage((p) => p + 1), {rootMargin: '600px'});
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, page]);

  return (
    <div className="wrap mkt">
      <SecH title="Маркет" sub={`${num(list.length)} предложений · реальные цены Skinport · покупка мгновенно на баланс`} />
      <div className="mkt-f panel glass">
        <div className="srch big"><I.search className="ico" /><input placeholder="Поиск: AK-47 Redline, Karambit, FN…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Seg value={cat} onChange={setCat} options={CATS} className="mkt-cats" />
        <div className="row mkt-r">
          <select className="field sel" value={rar} onChange={(e) => setRar(e.target.value as any)}>
            <option value="all">Любая редкость</option>
            {(Object.keys(RARITY) as Rarity[]).map((r) => <option key={r} value={r}>{RARITY[r].label}</option>)}
          </select>
          <select className="field sel" value={wear} onChange={(e) => setWear(e.target.value)}>
            <option value="all">Любой износ</option>
            {WEARS.slice(0, 5).map((w) => <option key={w.k} value={w.k}>{w.k} · {w.label}</option>)}
            <option value="VN">★ Без износа (vanilla)</option>
          </select>
          <input className="field" placeholder="Цена от" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} />
          <input className="field" placeholder="до" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} />
          <select className="field sel" value={sort} onChange={(e) => setSort(e.target.value as any)}>
            <option value="pd">Сначала дорогие</option><option value="pa">Сначала дешёвые</option><option value="n">По названию</option>
          </select>
          <Lever on={st} onChange={setSt}>StatTrak™</Lever>
        </div>
      </div>
      <div className="igrid">
        {list.slice(0, page * PAGE).map((s) => (
          <ItemCard key={s.id} skin={s.id} onClick={() => useUI.getState().open('item', {item: {skin: s.id, buy: true}})}>
            <span className="ic-buy">Купить</span>
          </ItemCard>
        ))}
      </div>
      {hasMore && <div className="more" ref={more}><button className="btn btn-line" onClick={() => setPage(page + 1)}>Показать ещё · осталось {num(list.length - page * PAGE)}</button></div>}
      {!list.length && <div className="empty">Ничего не нашлось — попробуйте изменить фильтры</div>}
    </div>
  );
}
