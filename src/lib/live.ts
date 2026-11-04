import {useFeed, useStore, type Drop} from '../store';
import {useBattles} from '../store/battles';
import {api} from './api';
import {applyCatalog} from '../data/catalog';
import {resetOdds} from './chances';
import {apiUrl, creds, fixUploads, headers, wsUrl} from './net';

/* Живое соединение с сервером: онлайн, лента дропов, батлы, обновления аккаунта и настроек сайта.
   Переподключается само (с нарастающей паузой) — например, после перезапуска сервера. */
let ws: WebSocket | null = null;
let retry = 0, timer: ReturnType<typeof setTimeout> | undefined, ping: ReturnType<typeof setInterval> | undefined;
let offset = 0;
/** Время сервера: таймлайны батлов считаются от него, а не от часов компьютера */
export const now = () => Date.now() + offset;

const mark = (d: Drop): Drop => ({...d, me: d.user.id === useStore.getState().user?.id});

function handle(m: any) {
  const feed = useFeed.getState();
  switch (m.t) {
    case 'hello':
      offset = m.now - Date.now();
      feed.set({online: m.online, opened: m.opened, drops: (m.drops as Drop[]).map(mark), live: 'online'});
      useBattles.getState().setAll(m.battles);
      useStore.getState().setCfg(m.cfg);
      if (catV && m.cv && m.cv !== catV) reloadCatalog(m.cv);
      else catV = m.cv;
      if (retry > 0 || reconnecting) syncState();
      reconnecting = false;
      retry = 0;
      break;
    case 'online': feed.set({online: m.n}); break;
    case 'drop': feed.push(mark(m.d), m.opened); break;
    case 'battle': useBattles.getState().upsert(m.b); break;
    case 'battle-del': useBattles.getState().remove(m.id); break;
    case 'me': useStore.getState().applyMe(m.me); break;
    case 'cfg': useStore.getState().setCfg(m.cfg); break;
    case 'catalog': if (m.v !== catV) reloadCatalog(m.v); break;
  }
}
/* Админ изменил кейсы/скины — подтягиваем свежий каталог без перезагрузки страницы */
let catV = 0;
async function reloadCatalog(v: number) {
  catV = v;
  try {
    const r = await fetch(apiUrl('/catalog'), {cache: 'no-store', credentials: creds, headers: headers(false)});
    if (!r.ok) return;
    applyCatalog(fixUploads(await r.json()));
    resetOdds();
    useStore.getState().bumpCatalog();
  } catch {}
}
let reconnecting = false;
async function syncState() {
  try {
    const r = await api<{me: any; cfg: any}>('/state', undefined, {defer: true});
    useStore.getState().setCfg(r.cfg);
    useStore.getState().applyMe(r.me);
  } catch {}
}

function connect() {
  clearTimeout(timer);
  const w = new WebSocket(wsUrl());
  ws = w;
  w.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (err) { console.warn('[live]', err); } };
  w.onclose = () => {
    if (ws !== w) return;
    ws = null;
    useFeed.getState().set({live: 'offline'});
    retry++;
    timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** Math.min(retry, 5)));
  };
}

export function startLive() {
  if (ws) return;
  connect();
  clearInterval(ping);
  ping = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 25_000);
  // вкладка снова активна после сна ноутбука — сразу переподключаемся
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !ws) { retry = 0; connect(); } });
}
/** После входа/выхода: сокет должен узнать новую сессию (cookie) */
export function reconnectLive() {
  const w = ws;
  ws = null;
  reconnecting = false;
  w?.close();
  connect();
}
