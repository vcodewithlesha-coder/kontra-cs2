import type {NextFunction, Request, Response, Router} from 'express';
import express from 'express';
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {one, pool, q, tx} from './db';
import {HttpError, bad, cookies, ms, origin, rateLimit, str, token} from './util';
import {LOGIN_RE} from '../src/lib/rules';
import type pg from 'pg';
import {cfg, newSeed, snapshot} from './core';
import {AVATARS} from '../src/data/bots';
import {genSteam, randomNick} from '../src/lib/steam';

/* Вход через Steam (OpenID 2.0, как на всех CS2-сайтах): пароль вводится только на steamcommunity.com,
   сайт получает лишь SteamID64; ник и аватар — из публичного профиля. */
const COOKIE = 'kontra_sid';
const TTL = 30 * 864e5;
const OPENID = 'https://steamcommunity.com/openid/login';

declare global {
  namespace Express { interface Request { uid?: number; role?: string } }
}

/** Токен сессии: cookie (свой домен) или заголовок Authorization: Bearer (фронтенд на другом домене, например GitHub Pages) */
export const sidOf = (req: {headers: Record<string, any>}) => {
  const h = String(req.headers.authorization || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim().slice(0, 128) : cookies(req.headers.cookie)[COOKIE];
};
/** Клиент на другом домене просит вернуть токен в JSON (cookie между доменами не работают) */
const wantsToken = (req: Request) => req.get('x-kontra-bearer') === '1';

export async function uidFromCookie(header?: string) { return uidFromToken(cookies(header)[COOKIE]); }
export async function uidFromToken(t?: string) {
  if (!t) return undefined;
  const r = await one(pool, 'select s.user_id, u.role from sessions s join users u on u.id = s.user_id where s.token = $1 and s.expires_at > now()', [t]);
  return r ? {uid: r.user_id as number, role: r.role as string} : undefined;
}

export async function session(req: Request, _res: Response, next: NextFunction) {
  try {
    const s = await uidFromToken(sidOf(req));
    if (s) { req.uid = s.uid; req.role = s.role; }
    next();
  } catch (e) { next(e); }
}
export const need = (req: Request) => req.uid ?? bad('Войдите через Steam', 401);
export const needAdmin = (req: Request) => (req.uid && req.role === 'admin' ? req.uid : bad('Нет доступа', 403));

async function login(req: Request, res: Response, uid: number) {
  const t = token(32);
  await q('insert into sessions(token, user_id, expires_at, ip, ua) values ($1, $2, $3, $4, $5)', [t, uid, new Date(Date.now() + TTL), req.ip, str(req.get('user-agent'), 300)]);
  await q('update users set last_seen = now() where id = $1', [uid]);
  res.cookie(COOKIE, t, {httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: TTL, path: '/'});
  return t;
}
/** Ответ после входа: снимок аккаунта (+ токен для фронтенда на другом домене) */
const authOut = async (req: Request, uid: number, t: string, extra: Record<string, unknown> = {}) => ({me: await snapshot(uid), ...extra, ...(wantsToken(req) ? {token: t} : {})});

/* ---------- демо-вход «через Steam»: без Steam, аккаунт со SteamID/ником/аватаром выдаётся сразу ---------- */
const DEV = 'kontra_dev';
const DEV_TTL = 365 * 864e5;
const devOf = (req: Request) => cookies(req.headers.cookie)[DEV] || (wantsToken(req) ? str(req.body?.device ?? req.query.device, 80) : '');
async function deviceUser(t: string) {
  if (!t || !/^[a-f0-9]{48}$/.test(t)) return null;
  return one(pool, 'select u.id, u.name, u.avatar, u.steam_id, u.banned, d.last_at from demo_devices d join users u on u.id = d.user_id where d.token = $1', [t]);
}

const genRef = () => 'K' + token(4).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
const CODE_COOKIE = 'kontra_ref';

/** Код приглашения: реферальный код игрока или пригласительный из админки */
async function resolveCode(c: pg.PoolClient, code: string) {
  code = code.trim();
  if (!code) return null;
  const ref = await one(c, 'select id from users where upper(ref_code) = upper($1) and not banned', [code]);
  if (ref) return {referrer: ref.id as number, invite: null as string | null};
  const inv = await one(c, 'select code from invites where upper(code) = upper($1) and uses < max_uses for update', [code]);
  if (inv) return {referrer: null as number | null, invite: inv.code as string};
  return null;
}

/** Найти или создать пользователя. Первый зарегистрированный — администратор (плюс ADMIN_STEAM_IDS) */
async function upsertUser(steamId: string, name: string, avatar: string | null, guest: boolean, extra: {code?: string; login?: string; pass?: string; trade?: string} = {}) {
  return tx(async (c) => {
    const ex = await one(c, 'select id from users where steam_id = $1', [steamId]);
    if (ex) {
      if (avatar) await c.query('update users set steam_avatar = $2 where id = $1', [ex.id, avatar]);
      return {id: ex.id as number, created: false};
    }
    await c.query('lock table users in share row exclusive mode');
    const admins = (await c.query("select count(*)::int n from users where role = 'admin'")).rows[0].n;
    const code = await resolveCode(c, extra.code || '');
    if (extra.code && !code) bad('Код приглашения не найден или закончился', 400);
    if (cfg.inviteOnly && !code && admins > 0) bad('Регистрация только по приглашениям — введите код приглашения', 403);
    const envAdmin = (process.env.ADMIN_STEAM_IDS || '').split(/[,\s]+/).includes(steamId);
    const role = envAdmin || (!admins && !guest) || (!admins && process.env.NODE_ENV !== 'production') ? 'admin' : 'user';
    let ref = genRef();
    while (await one(c, 'select 1 from users where upper(ref_code) = $1', [ref])) ref = genRef();
    const u = (await c.query(`insert into users(steam_id, name, avatar, steam_avatar, role, is_guest, login, pass_hash, ref_code, referrer_id, invite_code, trade_url)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [steamId, name.slice(0, 24) || 'Игрок', avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)], avatar, role, guest,
        extra.login ?? null, extra.pass ? await hashPass(extra.pass) : null, ref, code?.referrer ?? null, code?.invite ?? null, extra.trade || ''])).rows[0];
    if (code?.invite) await c.query('update invites set uses = uses + 1 where code = $1', [code.invite]);
    await newSeed(c, u.id);
    return {id: u.id as number, created: true, referred: !!code?.referrer};
  });
}

async function steamProfile(id: string) {
  const key = process.env.STEAM_API_KEY;
  try {
    if (key) {
      const r: any = await (await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${id}`, {signal: AbortSignal.timeout(7000)})).json();
      const p = r?.response?.players?.[0];
      if (p) return {name: String(p.personaname || ''), avatar: String(p.avatarfull || '') || null};
    }
    const x = await (await fetch(`https://steamcommunity.com/profiles/${id}/?xml=1`, {signal: AbortSignal.timeout(7000)})).text();
    const tag = (t: string) => x.match(new RegExp(`<${t}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${t}>`))?.[1] || x.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] || '';
    return {name: tag('steamID').trim(), avatar: tag('avatarFull').trim() || null};
  } catch {
    return {name: '', avatar: null};
  }
}

/** Куда вернуть после входа: только относительный путь нашего сайта (без открытого редиректа на чужие домены) */
const back = (r: unknown) => { const s = str(r, 200); return /^\/(?![\/\\])/.test(s) && !s.startsWith('/api') ? s : '/'; };
/** Фронтенд на другом домене (GitHub Pages): после Steam возвращаем туда, токен — во фрагменте адреса (#kt=…), он не уходит на сервер */
const FRONT = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
const withLogin = (to: string, v: string, t?: string) => {
  const u = new URL(to, 'http://x'); u.searchParams.set('login', v);
  const rel = u.pathname + u.search;
  return FRONT ? new URL(FRONT).origin + rel + (t ? '#kt=' + t : '') : rel + u.hash;
};

const scrypt = promisify(crypto.scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
async function hashPass(p: string) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scrypt(p, salt, 32)).toString('hex'); }
async function checkPass(p: string, h: string) {
  const [salt, key] = h.split(':');
  const got = await scrypt(p, Buffer.from(salt, 'hex'), 32);
  return crypto.timingSafeEqual(got, Buffer.from(key, 'hex'));
}

export function authRoutes(): Router {
  const r = express.Router();

  /** Сохранённый на этом устройстве демо-аккаунт: показываем карточку «С возвращением» */
  r.get('/auth/steam/saved', async (req, res) => {
    const u = cfg.steamMode === 'demo' ? await deviceUser(devOf(req)) : null;
    res.json({saved: u && !u.banned ? {name: u.name, avatar: u.avatar, steam: u.steam_id, last: ms(u.last_at)} : null});
  });

  /** Демо-вход: тот же браузер получает тот же аккаунт (cookie устройства на год), fresh — завести новый */
  r.post('/auth/steam/demo', async (req, res) => {
    if (cfg.steamMode !== 'demo') bad('Демо-вход выключен — используйте настоящий вход через Steam', 403);
    const dev = devOf(req);
    const saved = req.body?.fresh ? null : await deviceUser(dev);
    if (saved?.banned) bad('Аккаунт заблокирован. Напишите в поддержку', 403);
    let uid: number, created = false, newDev = '';
    if (saved) {
      uid = saved.id;
      await q('update demo_devices set last_at = now() where token = $1', [dev]);
    } else {
      rateLimit('demo:' + req.ip, 6, 10 * 60_000);
      let g = genSteam();
      while (await one(pool, 'select 1 from users where steam_id = $1', [g.id64])) g = genSteam();
      const u = await upsertUser(g.id64, randomNick(), null, false, {code: str(req.body?.code, 32), trade: g.trade});
      uid = u.id; created = u.created;
      newDev = token(24);
      await q('insert into demo_devices(token, user_id) values ($1, $2)', [newDev, uid]);
      if (dev) await q('delete from demo_devices where token = $1', [dev]);
      res.cookie(DEV, newDev, {httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: DEV_TTL, path: '/'});
      res.clearCookie(CODE_COOKIE, {path: '/'});
    }
    const t = await login(req, res, uid);
    res.json(await authOut(req, uid, t, {created, ...(newDev && wantsToken(req) ? {device: newDev} : {})}));
  });

  r.get('/auth/steam', (req, res) => {
    if (cfg.steamMode === 'demo') return res.redirect(withLogin(back(req.query.r), 'demo'));
    const o = origin(req);
    const ret = `${o}/api/auth/steam/return?r=${encodeURIComponent(back(req.query.r))}`;
    const p = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.return_to': ret, 'openid.realm': o,
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select', 'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    });
    res.redirect(`${OPENID}?${p}`);
  });

  r.get('/auth/steam/return', async (req, res) => {
    const to = back(req.query.r);
    try {
      const qs = req.query as Record<string, string>;
      if (qs['openid.mode'] !== 'id_res') throw new Error('cancel');
      const ret = String(qs['openid.return_to'] || '');
      if (!ret.startsWith(origin(req) + '/api/auth/steam/return')) throw new Error('return_to');
      // проверяем подпись у самого Steam
      const body = new URLSearchParams();
      for (const [k, v] of Object.entries(qs)) if (k.startsWith('openid.')) body.set(k, String(v));
      body.set('openid.mode', 'check_authentication');
      const txt = await (await fetch(OPENID, {method: 'POST', body, headers: {'content-type': 'application/x-www-form-urlencoded'}, signal: AbortSignal.timeout(10000)})).text();
      if (!/is_valid\s*:\s*true/.test(txt)) throw new Error('invalid');
      const m = String(qs['openid.claimed_id'] || '').match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
      if (!m) throw new Error('claimed_id');
      const prof = await steamProfile(m[1]);
      const code = decodeURIComponent(cookies(req.headers.cookie)[CODE_COOKIE] || '');
      const u = await upsertUser(m[1], prof.name || 'Игрок ' + m[1].slice(-4), prof.avatar, false, {code: /^[\w-]{3,32}$/.test(code) ? code : ''}).catch(async (e) => {
        // неверный код из cookie не должен мешать входу (кроме режима «только по приглашениям»)
        if (e instanceof HttpError && e.status === 400) return upsertUser(m[1], prof.name || 'Игрок ' + m[1].slice(-4), prof.avatar, false);
        throw e;
      });
      res.clearCookie(CODE_COOKIE, {path: '/'});
      const t = await login(req, res, u.id);
      res.redirect(withLogin(to, u.created ? 'new' : 'ok', t));
    } catch (e: any) {
      if (e?.message !== 'cancel') console.warn('[auth] steam:', e?.message || e);
      res.redirect(withLogin(to, e?.message === 'cancel' ? 'cancel' : e instanceof HttpError && e.status === 403 ? 'invite' : 'fail'));
    }
  });

  /** Регистрация без Steam: логин + пароль (+ код приглашения / реферальный код). Отключается в админке */
  r.post('/auth/register', async (req, res) => {
    if (!cfg.guestLogin) bad('Регистрация без Steam отключена администратором', 403);
    rateLimit('reg:' + req.ip, 5, 10 * 60_000);
    const lg = str(req.body?.login, 20).trim();
    const pass = str(req.body?.pass, 100);
    const name = str(req.body?.name, 24).replace(/[<>]/g, '').trim() || lg;
    if (!LOGIN_RE.test(lg)) bad('Логин — 3–20 символов: латиница, цифры, _ . -');
    if (pass.length < 6) bad('Пароль — минимум 6 символов');
    if (name.length < 2) bad('Ник — от 2 до 24 символов');
    if (await one(pool, 'select 1 from users where login = $1', [lg.toLowerCase()])) bad('Этот логин уже занят', 409);
    const u = await upsertUser('local:' + lg.toLowerCase(), name, null, true, {code: str(req.body?.code, 32), login: lg.toLowerCase(), pass});
    const t = await login(req, res, u.id);
    res.json(await authOut(req, u.id, t, {created: true}));
  });

  r.post('/auth/login', async (req, res) => {
    rateLimit('login:' + req.ip, 10, 60_000); // перебор паролей
    const lg = str(req.body?.login, 20).trim().toLowerCase();
    const pass = str(req.body?.pass, 100);
    const u = lg ? await one(pool, 'select id, pass_hash from users where login = $1', [lg]) : null;
    if (!u?.pass_hash || !(await checkPass(pass, u.pass_hash))) bad('Неверный логин или пароль', 403);
    const t = await login(req, res, u.id);
    res.json(await authOut(req, u.id, t, {created: false}));
  });

  /** Переход по реферальной ссылке: считаем клик, возвращаем, кто пригласил */
  r.get('/ref/hit/:code', async (req, res) => {
    rateLimit('hit:' + req.ip, 20, 60_000);
    const u = await one(pool, 'update users set ref_clicks = ref_clicks + 1 where upper(ref_code) = upper($1) and not banned returning name, partner', [str(req.params.code, 32)]);
    const inv = u ? null : await one(pool, 'select code from invites where upper(code) = upper($1) and uses < max_uses', [str(req.params.code, 32)]);
    res.json({ok: !!(u || inv), name: u?.name, partner: !!u?.partner, invite: !!inv, bonus: cfg.refBonus});
  });

  r.post('/auth/logout', async (req, res) => {
    const t = sidOf(req);
    if (t) await q('delete from sessions where token = $1', [t]);
    res.clearCookie(COOKIE, {path: '/'});
    res.json({me: null});
  });

  return r;
}

/** Мутации только из нашего фронтенда: кастомный заголовок нельзя отправить с чужого сайта без CORS */
export function csrf(req: Request, _res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.get('x-kontra') !== '1') return next(new HttpError(403, 'CSRF'));
  // не больше 25 действий в секунду с одного аккаунта/IP — защита от скриптов-кликеров
  try { rateLimit('m:' + (req.uid ?? req.ip), 25, 1000); } catch (e) { return next(e); }
  next();
}
