import React, {useEffect, useRef, useState} from 'react';
import {Link, NavLink, useLocation, useNavigate} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import {I, SteamLogo} from './Icons';
import {Counter} from './ui';
import {Avatar} from './Social';
import {levelInfo, useFeed, useStore, useUI} from '../store';
import {logout} from '../lib/session';
import {num, rub} from '../lib/format';
import {sfx} from '../lib/sound';

export const NAV = [
  {to: '/', label: 'Кейсы', icon: I.crate},
  {to: '/battles', label: 'Батлы', icon: I.swords, live: true},
  {to: '/upgrade', label: 'Апгрейд', icon: I.dial},
  {to: '/contracts', label: 'Контракты', icon: I.contract},
  {to: '/market', label: 'Маркет', icon: I.market},
  {to: '/season', label: 'Сезон', icon: I.medal, badge: 'NEW'},
  {to: '/top', label: 'Топ', icon: I.trophy},
  {to: '/bonus', label: 'Бонусы', icon: I.gift, bonus: true},
];

export default function Header() {
  const user = useStore((s) => s.user);
  const balance = useStore((s) => s.balance);
  const xp = useStore((s) => s.xp);
  const daily = useStore((s) => s.daily);
  const sound = useStore((s) => s.settings.sound);
  const setSettings = useStore((s) => s.setSettings);
  const online = useFeed((s) => s.online);
  const social = useStore((s) => s.social);
  const frame = useStore((s) => s.profile.frame);
  const open = useUI((s) => s.open);
  const loc = useLocation();
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);
  const mref = useRef<HTMLDivElement>(null);
  const lv = levelInfo(xp).level;
  const dailyReady = !!user && Date.now() - daily > 864e5;

  useEffect(() => setMenu(false), [loc.pathname]);
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => mref.current && !mref.current.contains(e.target as Node) && setMenu(false);
    addEventListener('mousedown', h);
    return () => removeEventListener('mousedown', h);
  }, [menu]);

  const isOn = (to: string) => (to === '/' ? loc.pathname === '/' || loc.pathname.startsWith('/case') : loc.pathname.startsWith(to));

  return (
    <header className="hdr">
      <div className="wrap hdr-in">
        <Link to="/" className="logo" aria-label="KONTRA"><img src="brand/logo-h.webp" alt="KONTRA" /></Link>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={isOn(n.to) ? 'on' : ''} onMouseEnter={() => sfx.hover()}>
              <n.icon /><span>{n.label}</span>
              {n.badge && <b className="hexn">{n.badge}</b>}
              {n.bonus && dailyReady && <b className="hexn gdb">1</b>}
              {n.live && <i className="nav-live" />}
            </NavLink>
          ))}
        </nav>
        <span className="sp" />
        <div className="online" title="Сейчас на сайте"><i className="dot" /><Counter value={online} money={false} dur={1500} /><span>онлайн</span></div>
        <button className="iconbtn sound" onClick={() => setSettings({sound: !sound})} aria-label="Звук">{sound ? <I.soundOn className="ico" /> : <I.soundOff className="ico" />}</button>
        {!user ? (
          <button className="btn btn-steam" onClick={() => { sfx.click(); open('login'); }}><SteamLogo className="ico" /><span>Войти<span className="hide-s">&nbsp;через Steam</span></span></button>
        ) : (
          <>
            <div className="bal">
              <button className="bal-v" onClick={() => open('deposit')}>
                <small>Баланс</small>
                <b><Counter value={balance} /></b>
              </button>
              <button className="bal-plus" onClick={() => { sfx.click(); open('deposit'); }} aria-label="Пополнить"><I.plus /></button>
            </div>
            <div className="me-w" ref={mref}>
              <button className="me" onClick={() => { sfx.click(); setMenu(!menu); }} aria-label="Меню профиля">
                <Avatar src={user.avatar} frame={frame} size={42} lv={lv} />
                {social.friendReqs > 0 && <b className="me-n" title="Заявки в друзья">{social.friendReqs}</b>}
              </button>
              <AnimatePresence>
                {menu && (
                  <motion.div className="menu" initial={{opacity: 0, y: -8, scale: 0.97}} animate={{opacity: 1, y: 0, scale: 1}} exit={{opacity: 0, y: -6}} transition={{duration: 0.18}}>
                    <div className="panel glass">
                      <div className="menu-h">
                        <Avatar src={user.avatar} frame={frame} size={44} />
                        <div><b>{user.name}</b><small>Уровень {lv} · {user.guest ? 'логин ' + social.login : 'SteamID ' + user.steam.slice(-6)}</small></div>
                      </div>
                      <Link to={'/user/' + user.id}><I.user />Мой профиль</Link>
                      <Link to="/profile/inventory"><I.box />Инвентарь</Link>
                      <Link to="/profile/friends"><I.users />Друзья{social.friendReqs > 0 && <b className="mi-n">{social.friendReqs}</b>}</Link>
                      <Link to="/profile/customize"><I.image />Оформление</Link>
                      <Link to="/season"><I.medal />Сезонный пропуск</Link>
                      <Link to="/top"><I.trophy />Топ игроков</Link>
                      <Link to="/partner"><I.ticket />Партнёрка{social.refBalance >= 1 && <b className="mi-n gn">{rub(social.refBalance)}</b>}</Link>
                      <Link to="/profile/deposits"><I.wallet />Пополнения</Link>
                      <Link to="/profile/withdrawals"><I.steamTrade />Выводы</Link>
                      <Link to="/fair"><I.shield />Честная игра</Link>
                      <Link to="/support"><I.help />Поддержка</Link>
                      {user.role === 'admin' && <Link to="/admin" className="mi-adm"><I.gear />Админ-панель</Link>}
                      <button className="mi" onClick={() => { logout(); setMenu(false); nav('/'); }}><I.logout />Выйти</button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </header>
  );
}

export function TabBar() {
  const loc = useLocation();
  const user = useStore((s) => s.user);
  const items = [
    {to: '/', l: 'Кейсы', i: I.crate},
    {to: '/battles', l: 'Батлы', i: I.swords},
    {to: '/upgrade', l: 'Апгрейд', i: I.dial},
    {to: '/bonus', l: 'Бонусы', i: I.gift},
    {to: '/profile', l: user ? 'Профиль' : 'Войти', i: I.user},
  ];
  const on = (to: string) => (to === '/' ? loc.pathname === '/' || loc.pathname.startsWith('/case') : loc.pathname.startsWith(to));
  return (
    <nav className="tabbar">
      {items.map((x) => (
        <Link key={x.to} to={x.to} className={on(x.to) ? 'on' : ''}><x.i />{x.l}</Link>
      ))}
    </nav>
  );
}

export function OnlineNum() {
  const online = useFeed((s) => s.online);
  return <>{num(online)}</>;
}
