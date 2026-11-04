import express from 'express';
import {one, pool, q, tx} from './db';
import {bad, num, str} from './util';
import {need} from './auth';
import {cfg, charge, credit, grantItem, lockUser, snapshot} from './core';
import {pushMe} from './hub';
import {BY_PRICE, SKIN, fullName} from '../src/data/catalog';
import {levelInfo, unlockKey} from '../src/lib/rules';
import {seasonLevel, type Reward} from '../src/lib/season';

/* Сезонный пропуск (награды за опыт, премиум-трек) и лидерборды */

/** Случайный скин примерно указанной цены (±25%, из 12 ближайших) */
function skinNear(price: number) {
  const list = BY_PRICE.filter((s) => s.price > 0 && s.rarity !== 'contraband');
  if (!list.length) return null;
  const near = [...list].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, 12);
  const ok = near.filter((s) => s.price >= price * 0.75 && s.price <= price * 1.25);
  const pool2 = ok.length ? ok : near.slice(0, 3);
  return pool2[Math.floor(Math.random() * pool2.length)];
}
const KIND_L: Record<string, string> = {frame: 'Рамка', cover: 'Обложка', badge: 'Значок'};

async function grant(c: any, u: any, r: Reward, tier: number) {
  const note = `Сезонный пропуск · уровень ${tier}`;
  if (r.k === 'bal') { await credit(c, u, +r.v, 'bonus', note); return {label: `+${r.v} ₽ на баланс`}; }
  if (r.k === 'skin') {
    const s = skinNear(+r.v) || bad('Нет подходящего скина в каталоге');
    const it = await grantItem(c, u.id, s.id, 'bonus', 'season');
    return {label: fullName(s), skin: s.id, item: it.uid};
  }
  const key = unlockKey(r.k, String(r.v));
  const has = (await c.query('select $2 = any(unlocks) has from users where id = $1', [u.id, key])).rows[0]?.has;
  if (has) { await credit(c, u, 25, 'bonus', note + ' (уже открыто)'); return {label: `${KIND_L[r.k]} уже открыта — +25 ₽ на баланс`}; }
  await c.query('update users set unlocks = array_append(unlocks, $2) where id = $1', [u.id, key]);
  return {label: `${KIND_L[r.k]} открыта`};
}

/* ---------------- лидерборды ---------------- */
const PERIOD: Record<string, number> = {day: 864e5, week: 7 * 864e5, month: 30 * 864e5, all: 0};
const PRICE = 'coalesce(s.price_override, s.price)';
const DROP_SRC = "i.src_type not in ('market', 'bonus')";
/** Агрегаты по игрокам: (user_id, v[, skin_id]). $1 — начало периода */
const AGG: Record<string, string> = {
  won: `select i.user_id, sum(${PRICE})::float v from items i join skins s on s.id = i.skin_id where ${DROP_SRC} and i.created_at >= $1 group by 1`,
  best: `select user_id, v, skin_id from (select i.user_id, i.skin_id, ${PRICE}::float v, row_number() over (partition by i.user_id order by ${PRICE} desc, i.id) rn
    from items i join skins s on s.id = i.skin_id where ${DROP_SRC} and i.created_at >= $1) t where rn = 1`,
  upgrades: 'select user_id, (count(*) filter (where win))::float v from upgrades where created_at >= $1 group by 1 having count(*) filter (where win) > 0',
  opened: 'select user_id, count(*)::float v from case_opens where created_at >= $1 group by 1',
  xp: 'select id user_id, xp::float v from users where xp > 0 and $1::timestamptz is not null',
  season: 'select id user_id, season_xp::float v from users where season_id = $2 and season_xp > 0 and $1::timestamptz is not null',
};
const cache = new Map<string, {at: number; list: any[]}>();

export function seasonRoutes() {
  const r = express.Router();

  /** Купить премиум-трек текущего сезона */
  r.post('/season/premium', async (req, res) => {
    const uid = need(req);
    const s = cfg.season;
    if (s.ends && Date.parse(s.ends) < Date.now()) bad('Сезон уже закончился');
    await tx(async (c) => {
      const u = await lockUser(c, uid);
      if (u.season_prem === s.id) bad('Премиум уже куплен');
      await charge(c, u, s.price, 'buy', `Премиум-пропуск «${s.name}»`);
      await c.query('update users set season_prem = $2 where id = $1', [uid, s.id]);
    });
    res.json({ok: true, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  /** Забрать награду уровня (или все доступные: all) */
  r.post('/season/claim', async (req, res) => {
    const uid = need(req);
    const s = cfg.season;
    const out = await tx(async (c) => {
      const u = await lockUser(c, uid);
      const xp = u.season_id === s.id ? Number(u.season_xp) || 0 : 0;
      const lvl = seasonLevel(s, xp).tier;
      const prem = u.season_prem === s.id;
      const claimed = new Set((await c.query('select tier, track from season_claims where user_id = $1 and season_id = $2', [uid, s.id])).rows.map((x) => x.tier + x.track));
      const want: {tier: number; track: 'free' | 'prem'}[] = [];
      if (req.body?.all) {
        for (let t = 1; t <= lvl; t++) for (const tr of ['free', 'prem'] as const) if ((tr === 'free' || prem) && s.tiers[t - 1]?.[tr] && !claimed.has(t + tr)) want.push({tier: t, track: tr});
        if (!want.length) bad('Нет наград, которые можно забрать');
      } else {
        const tier = Math.round(num(req.body?.tier, 0)), track = req.body?.track === 'prem' ? 'prem' : 'free';
        if (!s.tiers[tier - 1]?.[track]) bad('Нет такой награды');
        if (tier > lvl) bad('Этот уровень сезона ещё не открыт');
        if (track === 'prem' && !prem) bad('Награда премиум-трека — купите премиум-пропуск', 402);
        if (claimed.has(tier + track)) bad('Награда уже получена');
        want.push({tier, track});
      }
      const got = [];
      for (const w of want.slice(0, 60)) {
        await c.query('insert into season_claims(user_id, season_id, tier, track) values ($1, $2, $3, $4)', [uid, s.id, w.tier, w.track]);
        got.push({...w, reward: s.tiers[w.tier - 1][w.track]!, ...(await grant(c, u, s.tiers[w.tier - 1][w.track]!, w.tier))});
      }
      return got;
    });
    res.json({got: out, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  /** Лидерборд: by = won | best | upgrades | opened | xp | season, period = day | week | month | all */
  r.get('/top', async (req, res) => {
    const by = AGG[str(req.query.by, 12)] ? str(req.query.by, 12) : 'won';
    const period = PERIOD[str(req.query.period, 8)] !== undefined ? str(req.query.period, 8) : 'week';
    const since = new Date(PERIOD[period] ? Date.now() - PERIOD[period] : 0);
    const key = by + ':' + period;
    let hit = cache.get(key);
    if (!hit || Date.now() - hit.at > 30_000) {
      const rows = (await q(`select t.*, u.name, u.avatar, u.frame, u.xp, u.season_xp, u.season_id from (${AGG[by]}) t join users u on u.id = t.user_id
        where not u.banned and $2::text is not null order by t.v desc, u.id limit 50`, [since, cfg.season.id])).rows;
      hit = {at: Date.now(), list: rows.map((x, i) => ({rank: i + 1, v: x.v, skin: x.skin_id || undefined,
        user: {id: 'u' + x.user_id, name: x.name, avatar: x.avatar, frame: x.frame || 'steel', level: levelInfo(x.xp).level, tier: x.season_id === cfg.season.id ? seasonLevel(cfg.season, +x.season_xp).tier : 0}}))};
      cache.set(key, hit);
    }
    let me: {rank: number; v: number} | null = null;
    if (req.uid) {
      const inTop = hit.list.find((x) => x.user.id === 'u' + req.uid);
      if (inTop) me = {rank: inTop.rank, v: inTop.v};
      else {
        const m = await one(pool, `with t as (${AGG[by]}) select v, (select count(*)::int from t t2 where t2.v > t.v) + 1 rank from t where user_id = $3 and $2::text is not null`, [since, cfg.season.id, req.uid]);
        me = m ? {rank: m.rank, v: m.v} : null;
      }
    }
    // не «me»: так в ответах называется снимок аккаунта, и клиент принял бы место в топе за аккаунт (и «разлогинил» игрока)
    res.json({by, period, list: hit.list, mine: me, season: {id: cfg.season.id, name: cfg.season.name}});
  });

  return r;
}
