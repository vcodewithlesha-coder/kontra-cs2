import {useStore, useUI} from '../store';
import {api} from './api';
import {reconnectLive} from './live';

/** Вход через Steam: уходим на steamcommunity.com, после входа Steam вернёт на ту же страницу */
export function steamLogin() {
  location.href = '/api/auth/steam?r=' + encodeURIComponent(location.pathname + location.search);
}
/** Аккаунт без Steam: логин + пароль (включается в админке) */
export async function register(login: string, pass: string, name: string, code: string) {
  const r = await api<{created: boolean}>('/auth/register', {login, pass, name, code});
  reconnectLive();
  return r;
}
export async function loginLocal(login: string, pass: string) {
  const r = await api('/auth/login', {login, pass});
  reconnectLive();
  return r;
}
export async function logout() {
  try { await api('/auth/logout', {}); } catch {}
  useStore.getState().applyMe(null, true);
  reconnectLive();
  useUI.getState().toast('Вы вышли из аккаунта', 'info');
}
