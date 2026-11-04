/* Адрес сервера. По умолчанию фронтенд и API на одном домене (/api, /ws, cookie-сессия).
   Если фронтенд собран отдельно (GitHub Pages и т.п.) — VITE_API_URL=https://api.example.com:
   запросы идут туда, а сессия передаётся токеном в заголовке Authorization (cookie между доменами не работают). */
const RAW = (import.meta.env.VITE_API_URL as string | undefined) || '';
export const API_BASE = RAW.replace(/\/$/, '');
export const CROSS = !!API_BASE;

const TK = 'kontra-token', DV = 'kontra-device';
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k: string, v: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} },
};
export const getToken = () => (CROSS ? ls.get(TK) : '');
export const setToken = (t: string) => { if (CROSS) ls.set(TK, t); };
export const getDevice = () => (CROSS ? ls.get(DV) : '');
export const setDevice = (t: string) => { if (CROSS) ls.set(DV, t); };

export const apiUrl = (p: string) => API_BASE + '/api' + p;
export function wsUrl() {
  const base = API_BASE ? new URL(API_BASE) : location;
  const t = getToken();
  return `${base.protocol === 'https:' ? 'wss' : 'ws'}://${base.host}/ws${t ? '?t=' + encodeURIComponent(t) : ''}`;
}
/** Заголовки для fetch: CSRF-заголовок + токен (если API на другом домене) */
export function headers(json = true): Record<string, string> {
  const h: Record<string, string> = {'x-kontra': '1'};
  if (json) h['content-type'] = 'application/json';
  if (CROSS) { h['x-kontra-bearer'] = '1'; const t = getToken(); if (t) h.authorization = 'Bearer ' + t; }
  return h;
}
export const creds: RequestCredentials = CROSS ? 'omit' : 'same-origin';

/** Картинки, загруженные в админке, лежат на сервере API */
export const asset = (src: string) => (API_BASE && /^\/?uploads\//.test(src) ? API_BASE + '/' + src.replace(/^\//, '') : src);
/** Пройтись по каталогу и поправить пути uploads/… на адрес API */
export function fixUploads<T>(x: T): T {
  if (!API_BASE) return x;
  const walk = (v: any): any => (typeof v === 'string' ? asset(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, walk(w)])) : v);
  return walk(x);
}

/** Возврат со Steam на фронтенд другого домена: токен приходит во фрагменте #kt=… */
export function takeHashToken() {
  const m = location.hash.match(/(?:^#|&)kt=([a-f0-9]{32,128})/);
  if (!m) return;
  setToken(m[1]);
  history.replaceState(history.state, '', location.pathname + location.search);
}

/** Полный адрес страницы сайта (учитывает подпапку, например /kontra-cs2/ на GitHub Pages) */
export const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
export const siteUrl = (p: string) => location.origin + BASE_PATH + p;
