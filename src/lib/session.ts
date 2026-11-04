import {useStore, useUI} from '../store';
import {api} from './api';
import {reconnectLive} from './live';
import {apiUrl, getDevice, setDevice, setToken} from './net';

/** Режим входа через Steam: demo — аккаунт выдаётся сразу (без Steam), openid — настоящий Steam */
export const steamDemo = () => useStore.getState().cfg.steamMode !== 'openid';

/** Настоящий вход через Steam: уходим на steamcommunity.com, после входа Steam вернёт на ту же страницу */
export function steamLogin() {
  location.href = apiUrl('/auth/steam?r=' + encodeURIComponent(location.pathname + location.search));
}
export type SavedSteam = {name: string; avatar: string; steam: string; last: number};
/** Демо-аккаунт, который уже выдавали этому браузеру */
export async function savedSteam() {
  const d = getDevice();
  const r = await api<{saved: SavedSteam | null}>('/auth/steam/saved' + (d ? '?device=' + d : ''), undefined, {defer: true});
  return r.saved;
}
/** Демо-вход «через Steam»: тот же браузер получает тот же аккаунт, fresh — новый аккаунт */
export async function steamDemoLogin(code: string, fresh = false) {
  const r = await api<{created: boolean; device?: string}>('/auth/steam/demo', {code, fresh, device: getDevice()}, {defer: true});
  if (r.device) setDevice(r.device);
  reconnectLive();
  return r;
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
  setToken('');
  useStore.getState().applyMe(null, true);
  reconnectLive();
  useUI.getState().toast('Вы вышли из аккаунта', 'info');
}
