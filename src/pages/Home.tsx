import React, {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import CaseCard, {TAPE, useTilt} from '../components/CaseCard';
import ItemCard from '../components/ItemCard';
import {Flap, SecH, hms, useNow} from '../components/ui';
import {I} from '../components/Icons';
import {CASES, CASE, CAT_LABEL, SKIN, caseImg, fullName, type CaseCat} from '../data/catalog';
import {useFeed, useStore, usePriceOf, useUI} from '../store';
import {rub, num} from '../lib/format';
import {sfx} from '../lib/sound';
import {asset} from '../lib/net';
import {EVENT_THEMES, eventOn} from '../lib/season';
import type {Banner, Cfg} from '../store';

type Slide = {id: string; art: string; stamp: string; h: React.ReactNode; p: string; cta: string; to: string; alt?: string; alto?: string; ends?: number; color?: string; ev?: string};
const SLIDES: Slide[] = [
  {id: 'seal', art: 'hero/seal.webp', stamp: 'Событие', h: <>Золотая <span className="gold">пломба</span></>, p: 'В каждом платном кейсе — шанс найти пломбу и вскрыть Золотой контейнер. Внутри только ★ ножи и перчатки.', cta: 'Открыть кейс', to: '/case/seal', alt: 'Что внутри', alto: '/case/gold'},
  {id: 'battles', art: 'hero/battles.webp', stamp: 'До 4 игроков', h: <>Батлы <em>на&nbsp;вылет</em></>, p: 'Открывайте одни и те же кейсы против соперников — победитель забирает весь дроп. В безумном режиме выигрывает тот, кому повезло меньше.', cta: 'Создать батл', to: '/battles', alt: 'Смотреть батлы', alto: '/battles'},
  {id: 'upgrade', art: 'hero/upgrade.webp', stamp: 'до ×20', h: <>Взлом <em>сейфа</em></>, p: 'Поставьте до шести скинов, выберите цель и крутите кодовый замок. Шанс считается честно и виден до старта.', cta: 'В апгрейд', to: '/upgrade', alt: 'Контракты', alto: '/contracts'},
];
const endOfMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); };
const HERO_ART = ['hero/port.webp', 'hero/battles.webp', 'hero/upgrade.webp', 'hero/rare-red.webp', 'hero/rare-gold.webp', 'hero/seal.webp'];
/** Слайды героя: ивент (если идёт) → баннеры из админки → постоянные слайды */
function slidesOf(ev: Cfg['event'], banners: Banner[]): Slide[] {
  const out: Slide[] = [];
  if (eventOn(ev)) {
    const th = EVENT_THEMES.find((t) => t.v === ev.theme)!;
    out.push({id: 'event', art: 'hero/port.webp', stamp: `${th.emoji} Ивент`, h: ev.title || th.l, p: (ev.sub ? ev.sub + ' ' : '') + (ev.xpMul > 1 ? `Опыт ×${ev.xpMul} за всё — уровни и сезонный пропуск растут быстрее.` : ''),
      cta: ev.cases.length ? 'Ивент-кейсы' : 'Сезонный пропуск', to: ev.cases.length ? '#sec-event' : '/season', alt: 'Сезонный пропуск', alto: '/season', ends: ev.ends ? Date.parse(ev.ends) : undefined, color: th.hue, ev: ev.theme});
  }
  for (const b of banners) out.push({id: 'b' + b.id, art: b.img ? asset(b.img) : HERO_ART[b.id % HERO_ART.length], stamp: 'Новое', h: b.title, p: b.sub, cta: b.btn || 'Подробнее', to: b.link || '', ends: b.ends || undefined, color: b.color});
  return [...out, ...SLIDES];
}

function Hero() {
  const ev = useStore((x) => x.cfg.event);
  const banners = useStore((x) => x.cfg.banners);
  const slides = React.useMemo(() => slidesOf(ev, banners), [ev, banners]);
  const [i0, setI] = useState(0);
  const now = useNow(1000);
  const nav = useNavigate();
  const i = i0 % slides.length;
  useEffect(() => { const t = setTimeout(() => setI((x) => (x + 1) % slides.length), 7000); return () => clearTimeout(t); }, [i0, slides.length]);
  const s = slides[i];
  const go = (to: string) => {
    if (!to) return;
    if (to.startsWith('#')) { document.getElementById(to.slice(1))?.scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
    if (/^https:/.test(to)) { window.open(to, '_blank', 'noopener,noreferrer'); return; }
    nav(to);
  };
  const left = (s.ends ?? endOfMonth()) - now;
  const d = Math.floor(left / 864e5), [h, m, sec] = hms(left % 864e5).split(':');
  return (
    <section className={clsx('hero grain', s.ev && 'hero-ev ev-' + s.ev)} style={s.color ? ({'--bc': s.color} as any) : undefined}>
      <AnimatePresence mode="popLayout">
        <motion.div key={s.id} className="hero-s" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} transition={{duration: 0.6}}>
          <motion.div className="hero-art" style={{backgroundImage: `url("${encodeURI(s.art)}")`}} initial={{scale: 1.12, x: 40}} animate={{scale: 1.02, x: 0}} transition={{duration: 7.5, ease: 'linear'}} />
          <div className="hero-c">
            <motion.span className="stamp hero-stamp" initial={{scale: 2.2, opacity: 0, rotate: -20}} animate={{scale: 1, opacity: 1, rotate: -6}} transition={{delay: 0.25, type: 'spring', stiffness: 400, damping: 18}} onAnimationStart={() => i && sfx.stamp()}>{s.stamp}</motion.span>
            <motion.h1 initial={{y: 30, opacity: 0}} animate={{y: 0, opacity: 1}} transition={{delay: 0.1, duration: 0.5}}>{s.h}</motion.h1>
            <motion.p initial={{y: 20, opacity: 0}} animate={{y: 0, opacity: 1}} transition={{delay: 0.2}}>{s.p}</motion.p>
            <motion.div className="hero-cta" initial={{y: 20, opacity: 0}} animate={{y: 0, opacity: 1}} transition={{delay: 0.3}}>
              {s.to && <button className="btn btn-or btn-lg" onClick={() => go(s.to)}>{s.cta}<I.arrow className="ico" /></button>}
              {s.alt && s.alto && <button className="btn btn-line btn-lg" onClick={() => go(s.alto!)}>{s.alt}</button>}
            </motion.div>
          </div>
        </motion.div>
      </AnimatePresence>
      {(s.id === 'seal' || (s.ends && left > 0)) && (
        <div className="hero-timer" title="До конца события">
          <div><b>{d}</b><small>дн</small></div><div><b>{h}</b><small>час</small></div><div><b>{m}</b><small>мин</small></div><div><b>{sec}</b><small>сек</small></div>
        </div>
      )}
      <div className="hero-dots">
        {slides.map((x, k) => <button key={x.id} className={clsx(k === i && 'on', k < i && 'done')} onClick={() => setI(k)} aria-label={'Слайд ' + (k + 1)}><i /></button>)}
      </div>
    </section>
  );
}

const MODES = [
  {to: '/battles', t: 'Батлы', s: 'Кто кого', d: '1×1, 1×1×1×1, 2×2', bg: 'hero/battles.webp', c: '#ff4651', bp: '60% 40%'},
  {to: '/upgrade', t: 'Апгрейд', s: '×1,5 — ×20', d: 'Скин на скин подороже', bg: 'hero/upgrade.webp', c: '#ffc233', bp: '70% 50%'},
  {to: '/contracts', t: 'Контракты', s: '3–10 скинов', d: 'Обмен на один случайный', bg: 'hero/rare-red.webp', c: '#9a6bff', bp: '50% 50%'},
  {to: '/market', t: 'Маркет', s: 'Без ожидания', d: 'Любой скин сразу', bg: 'hero/port.webp', c: '#3be38b', bp: '50% 60%'},
];

function Featured() {
  const c = CASE.enot;
  const left = useStore((s) => s.cfg.limitLeft.enot ?? CASE.enot.limit ?? 0);
  const price = usePriceOf('enot');
  const tilt = useTilt<HTMLDivElement>(8);
  const top = [...c.items].sort((a, b) => SKIN[b].price - SKIN[a].price).slice(0, 3);
  const nav = useNavigate();
  return (
    <section className="feat panel glass grain" style={{'--ac': c.accent} as any}>
      <div className="feat-art" {...tilt}>
        <div className="cc-glow" />
        <div className="cc-3d"><img className="cc-img" src={caseImg('enot')} alt="" /></div>
        <span className="tape tape-limited" style={{top: '8%', left: '4%'}}>{TAPE.limited}</span>
      </div>
      <div className="feat-c">
        <span className="stamp" style={{'--sc': 'var(--gd)', '--r': '-4deg'} as any}>Тираж 500</span>
        <h2 className="disp">{c.name}</h2>
        <p className="mu">{c.desc} Когда закончится тираж — кейс уйдёт в архив навсегда.</p>
        <div className="feat-left">
          <div className="row" style={{justifyContent: 'space-between'}}><span className="label">Осталось</span><b className="hud"><span className="gd">{left}</span> / 500</b></div>
          <div className="pbar gold"><i style={{width: `${(left / 500) * 100}%`}} /></div>
        </div>
        <div className="feat-items">{top.map((id) => <ItemCard key={id} skin={id} onClick={() => useUI.getState().open('item', {item: {skin: id, caseId: 'enot'}})} />)}</div>
        <div className="row" style={{gap: 14, flexWrap: 'wrap'}}>
          <button className="btn btn-gold btn-lg" onClick={() => nav('/case/enot')}>Открыть за {rub(price)}</button>
          <span className="mu" style={{fontSize: 13}}>Внутри {c.items.length} предметов, топ — {fullName(SKIN[top[0]])}</span>
        </div>
      </div>
    </section>
  );
}

function Board() {
  const opened = useFeed((s) => s.opened);
  const online = useFeed((s) => s.online);
  const [wd, setWd] = useState(48211);
  useEffect(() => { const t = setInterval(() => setWd((x) => x + (Math.random() < 0.5 ? 1 : 0)), 2600); return () => clearInterval(t); }, []);
  return (
    <section className="board">
      <div className="board-h"><img src="brand/emblem.webp" alt="" /><b>Табло порта</b><span className="sp" /><span className="mu hud">обновляется в реальном времени</span></div>
      <div className="board-rows">
        <div className="board-r"><span>Кейсов вскрыто</span><Flap value={opened} pad={8} /></div>
        <div className="board-r"><span>Скинов выведено в Steam</span><Flap value={wd} pad={8} /></div>
        <div className="board-r"><span>Сейчас в порту</span><Flap value={online} pad={8} /></div>
      </div>
    </section>
  );
}

const SECTIONS: {cat: CaseCat; sub: string}[] = [
  {cat: 'free', sub: 'Каждый день и за пломбы'},
  {cat: 'cheap', sub: 'До 100 ₽ — дёшево и сердито'},
  {cat: 'popular', sub: 'То, что открывают чаще всего'},
  {cat: 'weapon', sub: 'Один ствол — один кейс'},
  {cat: 'color', sub: 'Подборки скинов по цвету'},
  {cat: 'black', sub: 'Ножи, перчатки, контрабанда'},
  {cat: 'official', sub: 'Настоящие кейсы CS2 с реальными шансами игры'},
];

export default function Home() {
  const hidden = useStore((s) => s.cfg.hidden);
  const opens = useStore((s) => s.caseOpens);
  const daily = useStore((s) => s.daily);
  const user = useStore((s) => s.user);
  const now = useNow(1000);
  const [allOff, setAllOff] = useState(false);
  const ev = useStore((s) => s.cfg.event);
  const evCases = eventOn(ev) ? ev.cases.map((id) => CASE[id]).filter((c) => c && !hidden[c.id]) : [];
  const evTheme = EVENT_THEMES.find((t) => t.v === ev.theme);
  const go = (cat: string) => { sfx.click(); document.getElementById('sec-' + cat)?.scrollIntoView({behavior: 'smooth', block: 'start'}); };
  return (
    <div className="wrap home">
      <Hero />
      <div className="modes">
        {MODES.map((m) => (
          <Link key={m.to} to={m.to} className="mode" style={{'--mc': m.c, '--bp': m.bp} as any} onMouseEnter={() => sfx.hover()}>
            <div className="mode-bg" style={{backgroundImage: `url(${m.bg})`}} />
            <div className="mode-c"><small>{m.s}</small><b>{m.t}</b><span>{m.d}</span></div>
            <I.arrow className="mode-ar" />
          </Link>
        ))}
      </div>
      {evCases.length > 0 && (
        <section id="sec-event" className={clsx('csec ev-sec', 'ev-' + ev.theme)}>
          <SecH title={<>{evTheme?.emoji} {ev.title || 'Ивент-кейсы'}</>} sub={ev.xpMul > 1 ? `Опыт ×${ev.xpMul} · значок «Праздничный» за первое открытие` : 'Значок «Праздничный» за первое открытие'} />
          <div className="cgrid">
            {evCases.map((c, i) => (
              <motion.div key={c.id} initial={{opacity: 0, y: 30}} whileInView={{opacity: 1, y: 0}} viewport={{once: true, margin: '-40px'}} transition={{delay: Math.min(i, 8) * 0.05, duration: 0.5}}>
                <CaseCard c={c} />
              </motion.div>
            ))}
          </div>
        </section>
      )}
      <nav className="cnav">
        {SECTIONS.map((x) => <button key={x.cat} onClick={() => go(x.cat)}>{CAT_LABEL[x.cat]}<i>{CASES.filter((c) => (c.cat === x.cat || (x.cat === 'free' && c.cat === 'special')) && !hidden[c.id]).length}</i></button>)}
      </nav>
      {SECTIONS.map(({cat, sub}) => {
        let list = CASES.filter((c) => (c.cat === cat || (cat === 'free' && c.cat === 'special')) && !hidden[c.id]);
        if (!list.length) return null;
        const total = list.length;
        if (cat === 'official' && !allOff) list = list.slice(0, 12);
        return (
          <React.Fragment key={cat}>
            {cat === 'black' && <Featured />}
            <section id={'sec-' + cat} className={clsx('csec', cat === 'black' && 'black', cat === 'official' && 'offsec')}>
              <SecH title={CAT_LABEL[cat]} sub={sub} />
              <div className={clsx('cgrid', cat === 'free' && 'cgrid-free')}>
                {list.map((c, i) => (
                  <motion.div key={c.id} initial={{opacity: 0, y: 30}} whileInView={{opacity: 1, y: 0}} viewport={{once: true, margin: '-40px'}} transition={{delay: Math.min(i, 8) * 0.05, duration: 0.5}}>
                    <CaseCard c={c} sub={c.id === 'daily' ? (user && now - daily < 864e5 ? <>через {hms(864e5 - (now - daily))}</> : 'Доступен сейчас') : c.id === 'gold' ? 'Только золотой пломбой' : opens[c.id] ? <>открыт {num(opens[c.id])} раз</> : undefined} />
                  </motion.div>
                ))}
                {cat === 'free' && <BonusTile />}
              </div>
              {cat === 'official' && total > 12 && (
                <div className="more"><button className="btn btn-line" onClick={() => setAllOff(!allOff)}>{allOff ? 'Свернуть' : `Показать все ${total} кейсов CS2`}</button></div>
              )}
            </section>
          </React.Fragment>
        );
      })}
      <Board />
    </div>
  );
}

function BonusTile() {
  return (
    <Link to="/bonus" className="btile">
      <div className="btile-in">
        <I.gift className="btile-i" />
        <b>Бонусы</b>
        <span>Промокоды, награды за уровень и задания недели</span>
        <span className="btile-go">Забрать <I.arrow className="ico" /></span>
      </div>
    </Link>
  );
}
