import express from 'express';
import type pg from 'pg';
import {one, pool, q, tx} from './db';
import {bad, ms, num, pick, r2, rnd, str, strs, token} from './util';
import {bump, cfg, charge, credit, grantItem, lockUser, nextRoll, priceOf, type URow} from './core';
import {need} from './auth';
import {broadcast, feedDrop, pushMe} from './hub';
import {CASES, CASE, SKIN} from '../src/data/catalog';
import {BOT, BOTS} from '../src/data/bots';
import {caseOdds, pickByRoll} from '../src/lib/chances';
import {B_COUNTDOWN, B_LEAD, B_MAX_ROUNDS, B_ROUND, B_SPIN, MODE_LABEL, SLOTS, levelInfo, type BMode} from '../src/lib/rules';

/* Батлы: сервер — единственный источник правды. Результаты всех раундов считаются в момент старта
   (у живых игроков — из их provably-fair сидов), а клиентам раскрываются по таймлайну раундов.
   Фейковые батлы ботов живут только в памяти; как только в такой садится живой игрок — батл сохраняется в БД. */
type Seat = {uid?: number; bot?: string; name: string; avatar: string; level: number} | null;
type B = {id: string; mode: BMode; crazy: boolean; cases: string[]; cost: number; status: 'waiting' | 'running' | 'done' | 'cancelled'; created: number;
  startAt?: number; doneAt?: number; players: Seat[]; drops: string[][]; rolls?: (number | null)[][]; winners?: number[]; real: boolean; creator?: number; sent?: number; busy?: boolean};

const list = new Map<string, B>();
export const battleCases = () => CASES.filter((c) => c.price > 0 && c.limit === undefined && c.id !== 'enot' && !cfg.hidden[c.id]);
const costOf = (cases: string[]) => r2(cases.reduce((a, c) => a + priceOf(c), 0));
const endAt = (b: B) => (b.startAt || 0) + (b.cases.length - 1) * B_ROUND + B_SPIN + 900;
const revealed = (b: B, now: number) => {
  if (b.status === 'done') return b.cases.length;
  if (b.status !== 'running' || !b.startAt || now < b.startAt - B_LEAD) return 0;
  return Math.min(b.cases.length, Math.floor((now - b.startAt + B_LEAD) / B_ROUND) + 1);
};

function view(b: B, now = Date.now()) {
  const k = revealed(b, now);
  return {id: b.id, mode: b.mode, crazy: b.crazy, cases: b.cases, cost: b.cost, status: b.status, created: b.created, startAt: b.startAt, doneAt: b.doneAt,
    players: b.players.map((p) => p && {id: p.uid ? 'u' + p.uid : p.bot!, name: p.name, avatar: p.avatar, level: p.level, bot: !p.uid}),
    drops: b.drops.slice(0, k), round: k, winners: b.status === 'done' ? b.winners : undefined, creator: b.creator ? 'u' + b.creator : undefined, now};
}
export const views = () => [...list.values()].filter((b) => b.status !== 'cancelled').sort((a, b) => b.created - a.created).map((b) => view(b));
const emit = (b: B) => broadcast({t: 'battle', b: view(b)});

const totals = (b: B) => b.players.map((_, i) => b.drops.reduce((a, r) => a + (r[i] ? SKIN[r[i]].price : 0), 0));
function decide(b: B): number[] {
  const t = totals(b);
  if (b.mode === '2v2') {
    const A = t[0] + t[1], Bt = t[2] + t[3];
    if (A === Bt) return Math.random() < 0.5 ? [0, 1] : [2, 3];
    return (b.crazy ? A < Bt : A > Bt) ? [0, 1] : [2, 3];
  }
  const best = b.crazy ? Math.min(...t) : Math.max(...t);
  const c = t.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
  return [pick(c)];
}
const botSeat = (b: B): Seat => {
  const used = new Set(b.players.map((p) => p?.bot).filter(Boolean));
  const bot = pick(BOTS.filter((x) => !used.has(x.id)));
  return {bot: bot.id, name: bot.name, avatar: bot.avatar, level: bot.level};
};

/** Сохранить батл целиком (когда в фейковый батл садится живой игрок) */
async function persist(c: pg.PoolClient, b: B) {
  await c.query('insert into battles(id, mode, crazy, cases, cost, status, creator_id, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing',
    [b.id, b.mode, b.crazy, b.cases, b.cost, b.status, b.creator ?? null, new Date(b.created)]);
  for (let i = 0; i < b.players.length; i++) if (b.players[i]) await saveSeat(c, b, i);
}
const saveSeat = (c: pg.PoolClient, b: B, i: number) => {
  const p = b.players[i]!;
  return c.query('insert into battle_players(battle_id, slot, user_id, bot_id, name, avatar, level) values ($1, $2, $3, $4, $5, $6, $7) on conflict (battle_id, slot) do nothing',
    [b.id, i, p.uid ?? null, p.bot ?? null, p.name, p.avatar, p.level]);
};

/** Рассчитать все раунды. Для живых игроков — roll из их сидов (в транзакции), для ботов — случайно */
async function roll(c: pg.PoolClient | null, b: B) {
  const drops: string[][] = [], rolls: (number | null)[][] = [];
  for (const cid of b.cases) {
    const o = caseOdds(CASE[cid], priceOf(cid), cfg.rtp, 0);
    const row: string[] = [], rr: (number | null)[] = [];
    for (const p of b.players) {
      const x = p?.uid && c ? await nextRoll(c, p.uid, 'battle') : Math.random();
      row.push(pickByRoll(o.ids, o.ch, x));
      rr.push(p?.uid ? x : null);
    }
    drops.push(row);
    rolls.push(rr);
  }
  return {drops, rolls};
}
async function startTx(c: pg.PoolClient, b: B) {
  const r = await roll(c, b);
  const startAt = Date.now() + B_COUNTDOWN;
  await c.query("update battles set status = 'running', start_at = $2 where id = $1", [b.id, new Date(startAt)]);
  const R: number[] = [], S: number[] = [], K: string[] = [], X: (number | null)[] = [];
  r.drops.forEach((row, k) => row.forEach((s, i) => { R.push(k); S.push(i); K.push(s); X.push(r.rolls[k][i]); }));
  await c.query('insert into battle_drops(battle_id, round, slot, skin_id, roll) select $1, * from unnest($2::int[], $3::int[], $4::text[], $5::float8[])', [b.id, R, S, K, X]);
  return {...r, startAt};
}
const applyStart = (b: B, s: {drops: string[][]; startAt: number}) => { b.drops = s.drops; b.startAt = s.startAt; b.status = 'running'; b.sent = 0; };

async function finish(b: B) {
  if (b.busy || b.status !== 'running') return;
  b.busy = true;
  try {
    const winners = decide(b);
    const wins: {uid: number; take: string[]}[] = [];
    if (b.real) {
      await tx(async (c) => {
        for (let i = 0; i < b.players.length; i++) {
          const p = b.players[i];
          if (!p?.uid) continue;
          const won = winners.includes(i);
          const take = won ? (b.mode === '2v2' ? b.drops.flatMap((r) => [r[i], r[(i + 2) % 4]]) : b.drops.flat()) : [];
          for (const s of take) await grantItem(c, p.uid, s, 'battle', b.id);
          await bump(c, p.uid, {battles: 1, battlesWon: won ? 1 : 0, xp: b.cost, won: take.reduce((a, s) => a + SKIN[s].price, 0)});
          if (won) wins.push({uid: p.uid, take});
        }
        await c.query("update battles set status = 'done', winners = $2, done_at = now() where id = $1", [b.id, winners]);
      });
    }
    b.status = 'done'; b.winners = winners; b.doneAt = Date.now();
    emit(b);
    for (const w of wins) {
      const p = b.players.find((x) => x?.uid === w.uid)!;
      const best = w.take.reduce((a, s) => (SKIN[s].price > SKIN[a].price ? s : a), w.take[0]);
      if (best) feedDrop({id: w.uid, name: p.name, avatar: p.avatar}, best, b.cases[0], 'battle').catch(() => {});
    }
    for (const p of b.players) if (p?.uid) pushMe(p.uid).catch(() => {});
    setTimeout(() => list.delete(b.id), b.real ? 90_000 : 30_000);
  } catch (e: any) {
    console.error('[battle] finish', b.id, e.message);
  } finally { b.busy = false; }
}

async function cancel(b: B, why: string) {
  if (b.busy) bad('Подождите секунду');
  b.busy = true;
  try {
    if (b.real) {
      await tx(async (c) => {
        for (const p of b.players) if (p?.uid) {
          // без lockUser: возврат положен и заблокированным игрокам
          const u = await one<URow>(c, 'select * from users where id = $1 for update', [p.uid]);
          if (!u) continue;
          await credit(c, u, b.cost, 'battle', why);
          await bump(c, p.uid, {spent: -b.cost});
        }
        await c.query("update battles set status = 'cancelled', done_at = now() where id = $1", [b.id]);
      });
    }
    b.status = 'cancelled';
    list.delete(b.id);
    broadcast({t: 'battle-del', id: b.id});
    for (const p of b.players) if (p?.uid) pushMe(p.uid).catch(() => {});
  } finally { b.busy = false; }
}

// ---------- фейковые батлы ботов ----------
function genBattle(): B {
  const modes: BMode[] = ['1v1', '1v1', '1v1v1', '1v1v1v1', '2v2'];
  const mode = pick(modes);
  const pool = battleCases().filter((c) => priceOf(c.id) <= (Math.random() < 0.3 ? 5000 : 1000) && (c.cat !== 'official' || Math.random() < 0.5));
  const n = rnd(1, 6);
  const cases = Array.from({length: n}, () => pick(pool).id).sort((a, b) => priceOf(b) - priceOf(a));
  const slots = SLOTS[mode], filled = rnd(1, slots);
  const b: B = {id: 'B' + token(5), mode, cases, crazy: Math.random() < 0.2, cost: costOf(cases), players: Array(slots).fill(null), status: 'waiting', drops: [], created: Date.now() - rnd(5, 200) * 1000, real: false};
  for (let i = 0; i < filled; i++) b.players[i] = botSeat(b);
  return b;
}
async function fakeTick() {
  const now = Date.now();
  for (const b of list.values()) {
    if (b.real || b.busy || b.status !== 'waiting' || Math.random() > 0.3) continue;
    const i = b.players.findIndex((p) => !p);
    b.players[i] = botSeat(b);
    if (b.players.every(Boolean)) applyStart(b, {...(await roll(null, b)), startAt: now + B_COUNTDOWN});
    emit(b);
  }
  if (!cfg.fake) return;
  let active = [...list.values()].filter((b) => !b.real && b.status !== 'done').length;
  while (active < 7) {
    const b = genBattle();
    if (Math.random() < 0.45) {
      // уже идущий батл: часть раундов позади
      while (b.players.some((p) => !p)) b.players[b.players.findIndex((p) => !p)] = botSeat(b);
      const r = await roll(null, b);
      applyStart(b, {drops: r.drops, startAt: now - rnd(0, b.cases.length - 1) * B_ROUND - rnd(0, 2500)});
      b.sent = revealed(b, now);
    }
    list.set(b.id, b);
    emit(b);
    active++;
  }
}

function tick() {
  const now = Date.now();
  for (const b of list.values()) {
    if (b.status !== 'running' || b.busy) continue;
    if (now >= endAt(b)) { finish(b); continue; }
    const k = revealed(b, now);
    if (k !== b.sent) { b.sent = k; emit(b); }
  }
}

/** После перезапуска сервера: подхватываем незавершённые батлы из БД */
async function restore() {
  const rows = (await q("select * from battles where status in ('waiting', 'running')")).rows;
  for (const r of rows) {
    const ps = (await q('select * from battle_players where battle_id = $1', [r.id])).rows;
    const ds = (await q('select * from battle_drops where battle_id = $1', [r.id])).rows;
    const b: B = {id: r.id, mode: r.mode, crazy: r.crazy, cases: r.cases, cost: r.cost, status: r.status, created: ms(r.created_at), startAt: r.start_at ? ms(r.start_at) : undefined,
      players: Array(SLOTS[r.mode as BMode]).fill(null), drops: r.cases.map(() => []), real: true, creator: r.creator_id ?? undefined};
    for (const p of ps) b.players[p.slot] = {uid: p.user_id ?? undefined, bot: p.bot_id ?? undefined, name: p.name, avatar: p.avatar, level: p.level};
    for (const d of ds) b.drops[d.round][d.slot] = d.skin_id;
    b.sent = revealed(b, Date.now());
    list.set(b.id, b);
  }
  if (rows.length) console.log(`[battle] восстановлено незавершённых батлов: ${rows.length}`);
}

async function fromDb(id: string) {
  const r = await one(pool, 'select * from battles where id = $1', [id]);
  if (!r) return null;
  const ps = (await q('select * from battle_players where battle_id = $1', [id])).rows;
  const ds = (await q('select * from battle_drops where battle_id = $1', [id])).rows;
  const b: B = {id, mode: r.mode, crazy: r.crazy, cases: r.cases, cost: r.cost, status: r.status, created: ms(r.created_at), startAt: r.start_at ? ms(r.start_at) : undefined, doneAt: r.done_at ? ms(r.done_at) : undefined,
    players: Array(SLOTS[r.mode as BMode]).fill(null), drops: r.cases.map(() => []), winners: r.winners ?? undefined, real: true, creator: r.creator_id ?? undefined};
  for (const p of ps) b.players[p.slot] = {uid: p.user_id ?? undefined, bot: p.bot_id ?? undefined, name: p.name, avatar: p.avatar, level: p.level};
  for (const d of ds) b.drops[d.round][d.slot] = d.skin_id;
  return b;
}

export async function startBattles() {
  await restore();
  setInterval(tick, 200);
  const loop = async () => { try { await fakeTick(); } catch (e: any) { console.error('[battle] fake', e.message); } setTimeout(loop, 2600); };
  loop();
  // зависшие ожидающие батлы (30 минут без соперников) — отмена с возвратом
  setInterval(() => {
    for (const b of list.values()) if (b.real && b.status === 'waiting' && Date.now() - b.created > 30 * 60_000) cancel(b, 'Возврат: батл не собрался за 30 минут').catch(() => {});
  }, 60_000);
}

export function battleRoutes() {
  const r = express.Router();
  r.get('/battles', (_req, res) => { res.json({battles: views(), now: Date.now()}); });
  r.get('/battles/:id', async (req, res) => {
    const b = list.get(req.params.id) || (await fromDb(req.params.id)) || bad('Батл не найден', 404);
    res.json({battle: view(b), now: Date.now()});
  });

  r.post('/battles', async (req, res) => {
    const uid = need(req);
    const mode = str(req.body?.mode, 10) as BMode;
    if (!SLOTS[mode]) bad('Неизвестный режим');
    const allowed = new Set(battleCases().map((c) => c.id));
    const cases = strs(req.body?.cases, B_MAX_ROUNDS + 1);
    if (!cases.length || cases.length > B_MAX_ROUNDS) bad(`От 1 до ${B_MAX_ROUNDS} раундов`);
    if (cases.some((c) => !allowed.has(c))) bad('Этот кейс нельзя добавить в батл');
    cases.sort((a, b) => priceOf(b) - priceOf(a));
    const b: B = {id: 'B' + token(5), mode, crazy: !!req.body?.crazy, cases, cost: costOf(cases), status: 'waiting', created: Date.now(), players: Array(SLOTS[mode]).fill(null), drops: [], real: true, creator: uid};
    await tx(async (c) => {
      const u = await lockUser(c, uid);
      await charge(c, u, b.cost, 'battle', `Создание батла ${MODE_LABEL[mode]}`);
      await bump(c, uid, {spent: b.cost});
      b.players[0] = {uid, name: u.name, avatar: u.avatar, level: levelInfo(u.xp).level};
      await persist(c, b);
    });
    list.set(b.id, b);
    emit(b);
    pushMe(uid).catch(() => {});
    res.json({battle: view(b)});
  });

  r.post('/battles/:id/join', async (req, res) => {
    const uid = need(req);
    const b = list.get(req.params.id) || bad('Батл не найден', 404);
    if (b.status !== 'waiting') bad('Батл уже начался');
    if (b.busy) bad('Место занимают — попробуйте ещё раз', 409);
    if (b.players.some((p) => p?.uid === uid)) bad('Вы уже в этом батле');
    const want = req.body?.slot;
    const i = typeof want === 'number' ? want : b.players.findIndex((p) => !p);
    if (i < 0 || i >= b.players.length || b.players[i]) bad('Место уже занято', 409);
    b.busy = true;
    const seat: Seat = {uid, name: '…', avatar: '', level: 1};
    b.players[i] = seat;
    try {
      const st = await tx(async (c) => {
        const u = await lockUser(c, uid);
        await charge(c, u, b.cost, 'battle', `Вход в батл ${MODE_LABEL[b.mode]}`);
        await bump(c, uid, {spent: b.cost});
        Object.assign(seat, {name: u.name, avatar: u.avatar, level: levelInfo(u.xp).level});
        if (!b.real) await persist(c, b); else await saveSeat(c, b, i);
        return b.players.every(Boolean) ? startTx(c, b) : null;
      });
      b.real = true;
      if (st) applyStart(b, st);
    } catch (e) {
      if (b.players[i] === seat) b.players[i] = null;
      throw e;
    } finally { b.busy = false; }
    emit(b);
    pushMe(uid).catch(() => {});
    res.json({battle: view(b)});
  });

  r.post('/battles/:id/bot', async (req, res) => {
    const uid = need(req);
    const b = list.get(req.params.id) || bad('Батл не найден', 404);
    if (b.status !== 'waiting') bad('Батл уже начался');
    if (!b.players.some((p) => p?.uid === uid)) bad('Звать ботов могут только участники', 403);
    if (b.busy) bad('Подождите секунду', 409);
    b.busy = true;
    try {
      const free = b.players.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
      const want = typeof req.body?.slot === 'number' ? [req.body.slot] : req.body?.all ? free : free.slice(0, 1);
      const st = await tx(async (c) => {
        for (const i of want) if (free.includes(i)) { b.players[i] = botSeat(b); await saveSeat(c, b, i); }
        return b.players.every(Boolean) ? startTx(c, b) : null;
      });
      if (st) applyStart(b, st);
    } finally { b.busy = false; }
    emit(b);
    res.json({battle: view(b)});
  });

  r.post('/battles/:id/cancel', async (req, res) => {
    const uid = need(req);
    const b = list.get(req.params.id) || bad('Батл не найден', 404);
    if (b.creator !== uid) bad('Отменить может только создатель', 403);
    if (b.status !== 'waiting') bad('Батл уже начался');
    await cancel(b, 'Возврат: батл отменён');
    res.json({ok: true});
  });
  return r;
}
export {BOT, num};
