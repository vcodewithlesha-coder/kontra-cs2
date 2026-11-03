import crypto from 'node:crypto';
import type {Request} from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const bad = (msg: string, status = 400): never => { throw new HttpError(status, msg); };
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const token = (n = 32) => crypto.randomBytes(n).toString('hex');
export const rnd = (a: number, b: number) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
export const ms = (d: Date | string | null | undefined) => (d ? +new Date(d) : 0);

export function cookies(h?: string) {
  const o: Record<string, string> = {};
  for (const p of (h || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  }
  return o;
}
export const origin = (req: Request) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
export const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && isFinite(+v) ? +v : d);
export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
export const strs = (v: unknown, max = 50) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' || typeof x === 'number').map(String).slice(0, max) : []);

/* Простой ограничитель частоты запросов в памяти (на один сервер этого достаточно; для кластера — Redis) */
const hits = new Map<string, {n: number; reset: number}>();
setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.reset < t) hits.delete(k); }, 60_000).unref();
export function rateLimit(key: string, max: number, windowMs: number) {
  const t = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < t) { hits.set(key, {n: 1, reset: t + windowMs}); return; }
  if (++h.n > max) throw new HttpError(429, 'Слишком много запросов — подождите немного');
}
