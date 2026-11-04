import React, {useEffect} from 'react';
import {BrowserRouter, Navigate, Route, Routes, useLocation} from 'react-router-dom';
import {motion} from 'framer-motion';
import BgShader from './components/BgShader';
import Header, {TabBar} from './components/Header';
import LiveFeed from './components/LiveFeed';
import Footer from './components/Footer';
import SupportWidget from './components/SupportWidget';
import Toasts from './components/Toasts';
import Modals from './components/Modals';
import ErrorBoundary from './components/ErrorBoundary';
import Home from './pages/Home';
import CasePage from './pages/CasePage';
import Upgrade from './pages/Upgrade';
import Contracts from './pages/Contracts';
import Market from './pages/Market';
import Bonus from './pages/Bonus';
import Profile, {UserPage} from './pages/Profile';
import Fair from './pages/Fair';
import Support from './pages/Support';
import Admin from './pages/Admin';
import Partner, {RefLanding} from './pages/Partner';
import NotFound from './pages/NotFound';
import Top from './pages/Top';
import SeasonPage from './pages/Season';
import {EventFx, EventStrip} from './components/Events';
import {BASE_PATH} from './lib/net';
import {BattlesList, BattleCreate, Arena} from './pages/Battles';
import {useStore} from './store';

/** Вкладки внутри профиля и админки не перезапускают анимацию всей страницы */
const pageKey = (p: string) => (p.startsWith('/profile/') ? '/profile' : p.startsWith('/admin/') ? '/admin' : p.startsWith('/user/') ? p.split('/').slice(0, 3).join('/') : p);

function Shell() {
  const loc = useLocation();
  const notice = useStore((s) => s.cfg.notice);
  // версия каталога: админ поменял кейсы/скины — перерисовываем все экраны с новыми данными
  useStore((s) => s.catV);
  // новая страница — наверх; якорь (#terms) — плавно к блоку
  useEffect(() => {
    if (!loc.hash) { window.scrollTo({top: 0}); return; }
    const t = setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({behavior: 'smooth', block: 'start'}), 120);
    return () => clearTimeout(t);
  }, [loc.pathname, loc.hash]);
  const isAdmin = loc.pathname.startsWith('/admin');
  return (
    <>
      <BgShader />
      <EventFx />
      <Header />
      {!isAdmin && <EventStrip />}
      {notice && <div className="notice">{notice}</div>}
      {!isAdmin && <LiveFeed />}
      <motion.main className="page" key={pageKey(loc.pathname)} initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{duration: 0.35, ease: [0.2, 0.8, 0.2, 1]}}>
        <ErrorBoundary resetKey={pageKey(loc.pathname)}>
        <Routes location={loc}>
          <Route path="/" element={<Home />} />
          <Route path="/case/:id" element={<CasePage />} />
          <Route path="/battles" element={<BattlesList />} />
          <Route path="/battles/new" element={<BattleCreate />} />
          <Route path="/battles/:id" element={<Arena />} />
          <Route path="/upgrade" element={<Upgrade />} />
          <Route path="/contracts" element={<Contracts />} />
          <Route path="/market" element={<Market />} />
          <Route path="/bonus" element={<Bonus />} />
          <Route path="/profile" element={<Navigate to="/profile/inventory" replace />} />
          <Route path="/profile/:tab" element={<Profile />} />
          <Route path="/user/:id" element={<UserPage />} />
          <Route path="/user/:id/:tab" element={<UserPage />} />
          <Route path="/partner" element={<Partner />} />
          <Route path="/r/:code" element={<RefLanding />} />
          <Route path="/top" element={<Top />} />
          <Route path="/season" element={<SeasonPage />} />
          <Route path="/fair" element={<Fair />} />
          <Route path="/support" element={<Support />} />
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/:tab" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ErrorBoundary>
      </motion.main>
      {!isAdmin && <Footer />}
      <SupportWidget />
      <TabBar />
      <ErrorBoundary scope="modal"><Modals /></ErrorBoundary>
      <Toasts />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={BASE_PATH || undefined}>
      <Shell />
    </BrowserRouter>
  );
}
