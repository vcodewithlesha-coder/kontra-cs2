import type pg from 'pg';
import {one, pool, q, type Q} from './db';
import {HttpError, bad, ms, r2} from './util';
import {CASE, SKIN} from '../src/data/catalog';
import {randSeed, rollOf, sha256} from '../src/lib/rng';
import {WAGER_X, type StatKey} from '../src/lib/rules';
import {NO_EVENT, cleanEvent, cleanSeason, defaultSeason, eventOn, xpMul, type EventCfg, type Season} from '../src/lib/season';

/* ---------------- настройки сайта (кэш в памяти, источник — таблицы settings и cases) ---------------- */
export type Banner = {id: number; title: string; sub: string; img: string; link: string; btn: string; color: string; sort: number; active: boolean; starts: number; ends: number};
export type Cfg = {rtp: number; seal: number; manualWd: boolean; notice: string; fake: boolean; guestLogin: boolean; inviteOnly: boolean; refBonus: number; catalog: string;
  prices: Record<string, number>; hidden: Record<string, boolean>; limitLeft: Record<string, number>;
  /** demo — вход «через Steam» без Steam (аккаунт выдаётся сразу), openid — настоящий Steam OpenID */
  steamMode: 'demo' | 'openid'; event: EventCfg; season: Season; banners: Banner[]};
export const cfg: Cfg = {rtp: 0.9, seal: 0.04, manualWd: false, notice: '', fake: true, guestLogin: true, inviteOnly: false, refBonus: 10, catalog: '', prices: {}, hidden: {}, limitLeft: {},
  steamMode: 'demo', event: {...NO_EVENT}, season: defaultSeason(), banners: []};

export async function loadCfg() {
  const s: Record<string, any> = Object.fromEntries((await q('select key, value from settings')).rows.map((r) => [r.key, r.value]));
  cfg.rtp = s.rtp ?? 0.9; cfg.seal = s.seal ?? 0.04; cfg.manualWd = !!s.manual_wd; cfg.notice = s.notice || '';
  cfg.fake = s.fake_activity !== false; cfg.guestLogin = s.guest_login !== false; cfg.catalog = s.catalog_updated || '';
  cfg.inviteOnly = !!s.invite_only; cfg.refBonus = s.ref_bonus ?? 10;
  cfg.steamMode = (s.steam_mode ?? process.env.STEAM_MODE) === 'openid' ? 'openid' : 'demo';
  cfg.event = cleanEvent(s.event);
  const season = cleanSeason(s.season);
  if (season?.tiers.length) cfg.season = season;
  else { // первый запуск: сохраняем сезон по умолчанию, чтобы дата окончания не «уезжала» при перезапуске
    cfg.season = defaultSeason();
    await q('insert into settings(key, value) values ($1, $2) on conflict (key) do nothing', ['season', JSON.stringify(cfg.season)]);
  }
  cfg.banners = (await q('select * from banners order by sort, id')).rows.map((b) => ({id: b.id, title: b.title, sub: b.sub, img: b.img, link: b.link, btn: b.btn, color: b.color, sort: b.sort,
    active: b.active, starts: b.starts_at ? ms(b.starts_at) : 0, ends: b.ends_at ? ms(b.ends_at) : 0}));
  const cs = (await q('select id, price_override, hidden, limit_left from cases')).rows;
  cfg.prices = {}; cfg.hidden = {}; cfg.limitLeft = {};
  for (const c of cs) {
    if (c.price_override != null) cfg.prices[c.id] = c.price_override;
    if (c.hidden) cfg.hidden[c.id] = true;
    if (c.limit_left != null) cfg.limitLeft[c.id] = c.limit_left;
  }
}
export const SETTING_KEYS: Record<string, string> = {rtp: 'rtp', seal: 'seal', manualWd: 'manual_wd', notice: 'notice', fake: 'fake_activity', guestLogin: 'guest_login', inviteOnly: 'invite_only', refBonus: 'ref_bonus',
  steamMode: 'steam_mode', event: 'event', season: 'season'};
/** Настройки для всех игроков: только активные баннеры, ивент — если он идёт */
export const publicCfg = () => {
  const now = Date.now();
  return {...cfg, steamLogin: true, event: eventOn(cfg.event, now) ? cfg.event : {...NO_EVENT},
    banners: cfg.banners.filter((b) => b.active && (!b.starts || b.starts <= now) && (!b.ends || b.ends > now))};
};
export const priceOf = (id: string) => cfg.prices[id] ?? CASE[id]?.price ?? 0;

/* ---------------- пользователь, деньги, статистика ---------------- */
export type URow = {id: number; name: string; avatar: string; balance: number; wager: number; xp: number; role: string; banned: boolean; is_guest: boolean; steam_id: string; trade_url: string; daily_at: Date | null; dep_promo: string | null; force_mode: string | null; st_deposited: number; [k: string]: any};

/** Блокирует строку пользователя до конца транзакции: все операции с балансом одного игрока идут строго по очереди */
export async function lockUser(c: pg.PoolClient, uid: number) {
  const u = await one<URow>(c, 'select * from users where id = $1 for update', [uid]);
  if (!u) throw new HttpError(401, 'Войдите через Steam');
  if (u.banned) throw new HttpError(403, 'Аккаунт заблокирован. Напишите в поддержку');
  return u;
}

const WAGER_KINDS = new Set(['open', 'upgrade', 'battle']);
const BONUS_KINDS = new Set(['bonus', 'promo']);

export async function charge(c: pg.PoolClient, u: URow, amount: number, kind: string, note: string) {
  amount = r2(amount);
  if (amount <= 0) return;
  if (u.balance + 1e-9 < amount) throw new HttpError(402, 'Недостаточно средств на балансе');
  const r = (await c.query('update users set balance = balance - $2, wager = case when $3 then greatest(0, wager - $2) else wager end where id = $1 returning balance, wager',
    [u.id, amount, WAGER_KINDS.has(kind)])).rows[0];
  u.balance = r.balance; u.wager = r.wager;
  await c.query('insert into transactions(user_id, kind, amount, balance_after, note) values ($1, $2, $3, $4, $5)', [u.id, kind, -amount, r.balance, note]);
}

export async function credit(c: pg.PoolClient, u: URow, amount: number, kind: string, note: string, method?: string) {
  amount = r2(amount);
  if (amount <= 0) return;
  const r = (await c.query('update users set balance = balance + $2, wager = wager + $3 where id = $1 returning balance, wager',
    [u.id, amount, BONUS_KINDS.has(kind) ? r2(amount * WAGER_X) : 0])).rows[0];
  u.balance = r.balance; u.wager = r.wager;
  await c.query('insert into transactions(user_id, kind, amount, balance_after, note, method) values ($1, $2, $3, $4, $5, $6)', [u.id, kind, amount, r.balance, note, method ?? null]);
}

const COL: Record<StatKey | 'xp', string> = {opened: 'st_opened', spent: 'st_spent', won: 'st_won', battles: 'st_battles', battlesWon: 'st_battles_won', upgrades: 'st_upgrades',
  upgradesWon: 'st_upgrades_won', contracts: 'st_contracts', deposited: 'st_deposited', withdrawn: 'st_withdrawn', xp: 'xp'};
/** Прибавить к счётчикам игрока: bump(c, id, {opened: 1, spent: 99, xp: 99}) */
export async function bump(c: Q, uid: number, p: Partial<Record<StatKey | 'xp', number>>) {
  if (p.xp) p = {...p, xp: p.xp * xpMul(cfg.event)}; // ивент: множитель опыта
  const keys = Object.keys(p).filter((k) => COL[k as StatKey] && (p as any)[k]) as (StatKey | 'xp')[];
  if (!keys.length) return;
  const vals: (number | string)[] = keys.map((k) => (k === 'xp' ? Math.round(p[k]!) : p[k]!));
  let set = keys.map((k, i) => `${COL[k]} = ${COL[k]} + $${i + 2}`).join(', ');
  // опыт идёт и в сезонный пропуск (пока сезон не закончился); новый сезон — счёт с нуля
  const sx = Math.round(p.xp || 0), live = !cfg.season.ends || Date.parse(cfg.season.ends) > Date.now();
  if (sx > 0 && live) {
    const a = vals.length + 2, b = vals.length + 3;
    set += `, season_xp = case when season_id = $${a} then season_xp + $${b} else $${b} end, season_id = $${a}`;
    vals.push(cfg.season.id, sx);
  }
  await c.query(`update users set ${set} where id = $1`, [uid, ...vals]);
}

/** Выдать предмет: float внутри диапазона варианта (как в игре — чаще ближе к минимуму), паттерн 0–999 */
export async function grantItem(c: Q, uid: number, skin: string, src: string, srcId?: string | null) {
  const s = SKIN[skin];
  if (!s) bad('Неизвестный предмет: ' + skin);
  const f = Math.round(Math.min(s.maxF - 1e-6, s.minF + Math.random() ** 1.15 * (s.maxF - s.minF)) * 1e6) / 1e6;
  const pattern = Math.floor(Math.random() * 1000);
  const r = (await c.query('insert into items(user_id, skin_id, float, pattern, src_type, src_id) values ($1, $2, $3, $4, $5, $6) returning id, created_at', [uid, skin, f, pattern, src, srcId ?? null])).rows[0];
  return {uid: String(r.id), skin, float: f, st: s.st, seed: pattern, at: ms(r.created_at), src: {type: src, id: srcId ?? undefined}, status: 'owned'};
}

/** Предметы игрока для операции: только свои и только со статусом owned (с блокировкой) */
export async function lockItems(c: pg.PoolClient, uid: number, ids: string[]) {
  const nums = [...new Set(ids)].map((x) => parseInt(x, 10)).filter((x) => x > 0);
  if (!nums.length) return [];
  const rows = (await c.query('select id, skin_id from items where user_id = $1 and id = any($2::bigint[]) and status = $3 for update', [uid, nums, 'owned'])).rows;
  if (rows.length !== nums.length) bad('Некоторые предметы уже недоступны — обновите страницу', 409);
  return rows.map((r) => ({id: r.id as number, skin: r.skin_id as string, price: SKIN[r.skin_id]?.price ?? 0}));
}
export const setItems = (c: Q, ids: number[], status: string) => (ids.length ? c.query('update items set status = $2, updated_at = now() where id = any($1::bigint[])', [ids, status]) : null);

/* ---------------- provably fair ---------------- */
export async function newSeed(c: Q, uid: number, client?: string) {
  const server = randSeed(32);
  return (await c.query('insert into fair_seeds(user_id, server_seed, hash, client_seed) values ($1, $2, $3, $4) returning *', [uid, server, sha256(server), client || randSeed(8)])).rows[0];
}
/** Следующий результат игрока: roll = HMAC-SHA256(server, `${client}:${nonce}`) ∈ [0, 1) */
export async function nextRoll(c: pg.PoolClient, uid: number, game: string) {
  let s = await one(c, 'select * from fair_seeds where user_id = $1 and active order by id desc limit 1 for update', [uid]);
  if (!s) s = await newSeed(c, uid);
  const roll = rollOf(s.server_seed, s.client_seed, s.nonce);
  await c.query('update fair_seeds set nonce = nonce + 1 where id = $1', [s.id]);
  await c.query('insert into rolls(user_id, seed_id, nonce, roll, game) values ($1, $2, $3, $4, $5)', [uid, s.id, s.nonce, roll, game]);
  return roll;
}

/* ---------------- снимок аккаунта для клиента ---------------- */
const itemOut = (r: any) => ({uid: String(r.id), skin: r.skin_id, float: r.float, st: !!SKIN[r.skin_id]?.st, seed: r.pattern, at: ms(r.created_at), src: {type: r.src_type, id: r.src_id ?? undefined}, status: r.status});
const STEAM_BASE = 76561197960265728n;

export async function snapshot(uid: number) {
  const u = await one<URow>(pool, 'select * from users where id = $1', [uid]);
  if (!u) return null;
  const [inv, best, txs, wds, opens, seed, prev, claims, promos, tickets, freq, sc] = await Promise.all([
    q(`(select * from items where user_id = $1 and status in ('owned', 'withdrawing'))
       union all (select * from items where user_id = $1 and status not in ('owned', 'withdrawing') order by id desc limit 300)`, [uid]),
    one(pool, `select i.* from items i join skins s on s.id = i.skin_id where i.user_id = $1 and i.src_type <> 'market' order by s.price desc, i.id limit 1`, [uid]),
    q('select * from transactions where user_id = $1 order by id desc limit 150', [uid]),
    q('select * from withdrawals where user_id = $1 order by id desc limit 60', [uid]),
    q('select case_id, count(*)::int n from case_opens where user_id = $1 group by case_id', [uid]),
    one(pool, 'select * from fair_seeds where user_id = $1 and active order by id desc limit 1', [uid]),
    one(pool, 'select * from fair_seeds where user_id = $1 and not active order by id desc limit 1', [uid]),
    q('select key from claims where user_id = $1', [uid]),
    q('select code from promo_uses where user_id = $1 order by created_at', [uid]),
    q('select * from tickets where user_id = $1 order by created_at desc limit 30', [uid]),
    one(pool, "select count(*)::int n from friends f where f.friend_id = $1 and f.status = 'pending'", [uid]),
    q('select tier, track from season_claims where user_id = $1 and season_id = $2', [uid, cfg.season.id]),
  ]);
  const log = seed ? (await q('select nonce, roll, game, created_at from rolls where seed_id = $1 order by nonce desc limit 60', [seed.id])).rows : [];
  const items = inv.rows.sort((a, b) => b.id - a.id);
  if (best && !items.some((x) => x.id === best.id)) items.push(best);
  let account = 0;
  try { account = Number(BigInt(u.steam_id) - STEAM_BASE); } catch {}
  return {
    user: {id: 'u' + u.id, name: u.name, avatar: u.avatar, steamAvatar: u.steam_avatar || '', steam: u.steam_id, account: account > 0 ? account : 0, trade: u.trade_url, joined: ms(u.created_at), role: u.role as 'user' | 'admin', guest: u.is_guest},
    banned: u.banned,
    balance: u.balance, wager: u.wager, xp: u.xp,
    stats: {opened: u.st_opened, spent: u.st_spent, won: u.st_won, battles: u.st_battles, battlesWon: u.st_battles_won, upgrades: u.st_upgrades, upgradesWon: u.st_upgrades_won,
      contracts: u.st_contracts, deposited: u.st_deposited, withdrawn: u.st_withdrawn, best: best ? String(best.id) : undefined},
    inv: items.map(itemOut),
    txs: txs.rows.map((t) => ({id: String(t.id), kind: t.kind, amount: t.amount, at: ms(t.created_at), note: t.note, status: 'ok', method: t.method ?? undefined})),
    wds: wds.rows.map((w) => ({id: String(w.id), uid: String(w.item_id), skin: w.skin_id, price: w.price, at: ms(w.created_at), upd: ms(w.updated_at), status: w.status, offer: w.offer, bot: w.bot, code: w.code})),
    caseOpens: Object.fromEntries(opens.rows.map((r) => [r.case_id, r.n])),
    fair: {
      hash: seed?.hash || '', client: seed?.client_seed || '', nonce: seed?.nonce || 0,
      prev: prev ? {server: prev.server_seed, hash: prev.hash, client: prev.client_seed, nonce: prev.nonce} : undefined,
      log: log.map((l) => ({n: l.nonce, roll: l.roll, game: l.game, at: ms(l.created_at)})),
    },
    daily: ms(u.daily_at),
    usedPromos: promos.rows.map((r) => r.code),
    depPromo: u.dep_promo || '',
    claimed: Object.fromEntries(claims.rows.map((r) => [r.key, true])),
    tickets: tickets.rows.map((t) => ({id: t.id, topic: t.topic, body: t.body, reply: t.reply || '', at: ms(t.created_at), status: t.status})),
    force: u.role === 'admin' ? u.force_mode || null : null,
    profile: {bio: u.bio || '', cover: u.cover || 'port', frame: u.frame || 'steel', accent: u.accent || '', badges: u.badges || [], showcase: (u.showcase || []).map(String), privateInv: !!u.private_inv,
      unlocks: (u.unlocks || []) as string[]},
    season: {id: cfg.season.id, xp: u.season_id === cfg.season.id ? Number(u.season_xp) || 0 : 0, prem: u.season_prem === cfg.season.id, claimed: sc.rows.map((r) => r.tier + (r.track === 'prem' ? 'p' : 'f'))},
    social: {friendReqs: freq?.n || 0, refCode: u.ref_code || '', refBalance: u.ref_balance || 0, partner: !!u.partner, login: u.login || '', referred: !!u.referrer_id, refBonusLeft: !!u.referrer_id && !u.ref_first_bonus},
    at: Date.now(),
  };
}
export type Snapshot = NonNullable<Awaited<ReturnType<typeof snapshot>>>;
