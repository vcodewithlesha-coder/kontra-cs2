import {useStore, useUI, type Me} from '../store';
import {apiUrl, creds, headers, setToken} from './net';

/* Все запросы к серверу идут через api(): JSON, cookie-сессия и заголовок x-kontra (защита от CSRF).
   Если в ответе есть свежий снимок аккаунта `me` — он сразу применяется (кроме defer: тогда его применит сама страница после анимации). */
export class ApiError extends Error {
  constructor(msg: string, public status: number) { super(msg); }
}
type Opt = {method?: string; defer?: boolean};

export async function api<T = any>(path: string, body?: unknown, o: Opt = {}): Promise<T & {me?: Me}> {
  const method = o.method || (body === undefined ? 'GET' : 'POST');
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {method, credentials: creds, headers: headers(),
      body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body)});
  } catch {
    throw new ApiError('Нет связи с сервером. Проверьте, что он запущен', 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) useStore.getState().applyMe(null, true);
    throw new ApiError(json?.error || `Ошибка ${res.status}`, res.status);
  }
  if (json?.token) setToken(json.token); // API на другом домене: сессия — токеном
  // снимок аккаунта: {user, balance, …} или null (вышел). Другие «me» не трогаем — иначе игрока «выкинет» из профиля
  if (json && 'me' in json && !o.defer && (json.me === null || (typeof json.me === 'object' && 'user' in json.me))) useStore.getState().applyMe(json.me, true);
  return json;
}

/** Показать ошибку запроса тостом (401 → окно входа, 402 → пополнение) */
export function errToast(e: unknown, need?: number) {
  const ui = useUI.getState();
  const err = e instanceof ApiError ? e : new ApiError(String((e as any)?.message || e), 0);
  if (err.status === 401) { ui.open('login'); return; }
  if (err.status === 402) {
    const bal = useStore.getState().balance;
    ui.open('deposit', {depositAmount: need ? Math.max(100, Math.ceil(need - bal)) : undefined});
  }
  ui.toast(err.message, 'err');
}
