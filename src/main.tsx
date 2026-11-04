import React from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource/dela-gothic-one/cyrillic-400.css';
import '@fontsource/tektur/latin-500.css';
import '@fontsource/tektur/cyrillic-500.css';
import '@fontsource/tektur/latin-700.css';
import '@fontsource/tektur/cyrillic-700.css';
import '@fontsource/onest/latin-400.css';
import '@fontsource/onest/cyrillic-400.css';
import '@fontsource/onest/latin-500.css';
import '@fontsource/onest/cyrillic-500.css';
import '@fontsource/onest/latin-600.css';
import '@fontsource/onest/cyrillic-600.css';
import '@fontsource/onest/latin-700.css';
import '@fontsource/onest/cyrillic-700.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/cards.css';
import './styles/pages.css';
import './styles/social.css';
import './styles/v5.css';
import './styles/v5b.css';
import './styles/v5c.css';
import {apiUrl, creds, fixUploads, headers, takeHashToken} from './lib/net';

/* Запуск: сначала каталог и состояние аккаунта с сервера, потом приложение (каталог нужен модулям при импорте) */
const splash = document.getElementById('splash')!;
const root = createRoot(document.getElementById('root')!);

async function getJson(url: string) {
  const r = await fetch(apiUrl(url), {credentials: creds, headers: headers(false)});
  if (!r.ok) throw new Error(url + ' → ' + r.status);
  return r.json();
}

let tries = 0;
async function boot() {
  try {
    takeHashToken();
    const [cat, st] = await Promise.all([getJson('/catalog'), getJson('/state')]);
    (globalThis as any).__KONTRA_CAT__ = fixUploads(cat);
    const [{default: App}, {useStore, useUI}, {startLive}] = await Promise.all([import('./App'), import('./store'), import('./lib/live')]);
    useStore.getState().setCfg(st.cfg);
    useStore.getState().applyMe(st.me, true);
    // возврат со Steam: /?login=new|ok|fail|cancel
    const u = new URL(location.href);
    const lg = u.searchParams.get('login');
    if (lg) {
      u.searchParams.delete('login');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      const ui = useUI.getState(), me = useStore.getState().user;
      if (lg === 'new' && me) setTimeout(() => ui.open('welcome'), 600);
      else if (lg === 'ok' && me) ui.toast(`С возвращением, ${me.name}!`, 'ok');
      else if (lg === 'fail') ui.toast('Не удалось войти через Steam. Попробуйте ещё раз', 'err');
      else if (lg === 'demo') setTimeout(() => ui.open('login'), 300);
      else if (lg === 'invite') { ui.toast('Регистрация сейчас только по приглашениям — введите код приглашения', 'err'); setTimeout(() => ui.open('login'), 400); }
    }
    startLive();
    root.render(<App />);
    splash.classList.add('off');
    setTimeout(() => splash.remove(), 600);
  } catch (e) {
    console.error('[boot]', e);
    tries++;
    splash.classList.add('err');
    splash.querySelector('.sp-msg')!.innerHTML = 'Сервер KONTRA не отвечает.<br><small>Запустите его командой <code>npm run dev</code> в папке проекта — страница подключится сама' + (tries > 1 ? ` (попытка ${tries})` : '') + '</small>';
    setTimeout(boot, Math.min(8000, 1500 * tries));
  }
}
boot();
