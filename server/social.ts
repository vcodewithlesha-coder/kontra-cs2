import express from 'express';
import {one, pool, q, tx} from './db';
import {bad, ms, r2, str, strs} from './util';
import {credit, lockUser, snapshot} from './core';
import {need} from './auth';
import {isOnline, pushMe} from './hub';
import {SKIN} from '../src/data/catalog';
import {ACCENTS, BADGES, COVERS, FRAMES, MAX_SHOW_BADGES, MAX_SHOWCASE, REF_CODE_RE, REF_TIERS, earnedBadges, levelInfo, refPct, unlocked, type BadgeStats} from '../src/lib/rules';
import {seasonLevel} from '../src/lib/season';
import {cfg} from './core';

/* Профили игроков, друзья, значки и партнёрская программа */
const pid = (v: unknown) => parseInt(String(v).replace(/^u/, ''), 10) || 0;
const STEAM_BASE = 76561197960265728n;

/** Всё, из чего считаются значки игрока */
async function badgeStats(u: any): Promise<BadgeStats> {
  const [fr, refs, seals, knives, sniper, uniq, lucky] = await Promise.all([
    one(pool, "select count(*)::int n from friends where user_id = $1 and status = 'accepted'", [u.id]),
    one(pool, 'select count(*)::int n from users where referrer_id = $1', [u.id]),
    one(pool, 'select count(*)::int n from case_opens where user_id = $1 and seal', [u.id]),
    one(pool, "select count(*)::int n from items i join skins s on s.id = i.skin_id join skin_bases b on b.id = s.base_id where i.user_id = $1 and b.rarity = 'gold' and i.src_type <> 'market'", [u.id]),
    one(pool, 'select count(*)::int n from upgrades where user_id = $1 and win and chance < 0.1', [u.id]),
    one(pool, "select count(distinct s.base_id)::int n from items i join skins s on s.id = i.skin_id where i.user_id = $1 and i.src_type not in ('market', 'bonus')", [u.id]),
    one(pool, 'select count(*)::int n from (select 1 from case_opens co join skins s on s.id = co.skin_id where co.user_id = $1 and co.price > 0 and s.price >= co.price * 10 limit 1) t', [u.id]),
  ]);
  const unl: string[] = u.unlocks || [];
  return {opened: u.st_opened, battlesWon: u.st_battles_won, upgradesWon: u.st_upgrades_won, contracts: u.st_contracts, deposited: u.st_deposited, withdrawn: u.st_withdrawn,
    level: levelInfo(u.xp).level, days: Math.floor((Date.now() - ms(u.created_at)) / 864e5), friends: fr!.n, refs: refs!.n, seals: seals!.n, knives: knives!.n, sniper: sniper!.n,
    partner: !!u.partner, admin: u.role === 'admin',
    seasonTier: u.season_id === cfg.season.id ? seasonLevel(cfg.season, Number(u.season_xp) || 0).tier : 0, unique: uniq!.n, lucky: lucky!.n,
    pass: unl.includes('b:pass'), festive: unl.includes('b:festive'), patron: !!u.season_prem};
}
const card = (u: any) => ({id: 'u' + u.id, name: u.name, avatar: u.avatar, level: levelInfo(u.xp).level, frame: u.frame || 'steel', online: isOnline(u.id), banned: !!u.banned});

async function relation(me: number | undefined, id: number) {
  if (!me) return 'none';
  if (me === id) return 'self';
  const [a, b] = await Promise.all([one(pool, 'select status from friends where user_id = $1 and friend_id = $2', [me, id]), one(pool, 'select status from friends where user_id = $1 and friend_id = $2', [id, me])]);
  if (a?.status === 'accepted') return 'friends';
  if (a) return 'out';
  if (b) return 'in';
  return 'none';
}
const canSeeInv = (u: any, me?: number, role?: string) => !u.private_inv || u.id === me || role === 'admin';

export function socialRoutes() {
  const r = express.Router();

  /** Поиск игроков по нику */
  r.get('/users', async (req, res) => {
    const s = str(req.query.q, 40).trim();
    if (s.length < 2) return res.json({list: []});
    const rows = (await q("select * from users where name ilike $1 and not banned order by last_seen desc nulls last limit 20", ['%' + s.replace(/[%_]/g, '') + '%'])).rows;
    res.json({list: rows.map(card)});
  });

  /** Публичный профиль */
  r.get('/users/:id', async (req, res) => {
    const id = pid(req.params.id);
    const u = await one<any>(pool, 'select * from users where id = $1', [id]);
    if (!u) bad('Игрок не найден', 404);
    const [stats, best, showcase, rel, invCount, fCount] = await Promise.all([
      badgeStats(u),
      one(pool, `select i.skin_id from items i join skins s on s.id = i.skin_id where i.user_id = $1 and i.src_type <> 'market' order by coalesce(s.price_override, s.price) desc limit 1`, [id]),
      u.showcase?.length ? q("select id, skin_id from items where id = any($1::bigint[]) and user_id = $2 and status = 'owned'", [u.showcase, id]) : Promise.resolve({rows: [] as any[]}),
      relation(req.uid, id),
      one(pool, "select count(*)::int n, coalesce(sum(coalesce(s.price_override, s.price)), 0) v from items i join skins s on s.id = i.skin_id where i.user_id = $1 and i.status = 'owned'", [id]),
      one(pool, "select count(*)::int n from friends where user_id = $1 and status = 'accepted'", [id]),
    ]);
    const earned = earnedBadges(stats);
    const shown = (u.badges as string[] || []).filter((b) => earned.some((e) => e.id === b));
    let account = 0;
    try { account = Number(BigInt(u.steam_id) - STEAM_BASE); } catch {}
    const order = new Map((u.showcase as number[] || []).map((x: number, i: number) => [String(x), i]));
    res.json({
      ...card(u), steam: u.is_guest ? '' : u.steam_id, account: account > 0 ? account : 0, joined: ms(u.created_at), seen: ms(u.last_seen), role: u.role, partner: !!u.partner,
      bio: u.bio || '', cover: u.cover || 'port', accent: u.accent || '', xp: u.xp,
      badges: earned, shown: shown.length ? shown : earned.sort((a, b) => b.tier - a.tier).slice(0, MAX_SHOW_BADGES).map((b) => b.id),
      showcase: showcase.rows.sort((a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0)).map((x) => x.skin_id),
      best: best?.skin_id || null, stats: {...stats, battles: u.st_battles, upgrades: u.st_upgrades, spent: u.st_spent, won: u.st_won},
      relation: rel, privateInv: !canSeeInv(u, req.uid, req.role), inv: {count: invCount!.n, value: r2(invCount!.v)}, friends: fCount!.n,
    });
  });

  /** Инвентарь игрока (если не скрыт) */
  r.get('/users/:id/inventory', async (req, res) => {
    const id = pid(req.params.id);
    const u = await one<any>(pool, 'select id, private_inv from users where id = $1', [id]);
    if (!u) bad('Игрок не найден', 404);
    if (!canSeeInv(u, req.uid, req.role)) bad('Игрок скрыл инвентарь', 403);
    const rows = (await q(`select i.id, i.skin_id, i.float, i.created_at, i.src_type from items i join skins s on s.id = i.skin_id
      where i.user_id = $1 and i.status = 'owned' order by coalesce(s.price_override, s.price) desc limit 300`, [id])).rows;
    res.json({list: rows.map((x) => ({uid: String(x.id), skin: x.skin_id, float: x.float, at: ms(x.created_at), src: x.src_type}))});
  });

  /** История игр: кейсы, апгрейды, контракты, батлы */
  r.get('/users/:id/history', async (req, res) => {
    const id = pid(req.params.id);
    const [cs, ups, cts, bts] = await Promise.all([
      q('select case_id, skin_id, price, seal, created_at from case_opens where user_id = $1 order by id desc limit 40', [id]),
      q('select target, stake, chance, win, created_at from upgrades where user_id = $1 order by id desc limit 25', [id]),
      q('select out_skin, sum, created_at from contracts where user_id = $1 order by id desc limit 20', [id]),
      q(`select b.id, b.mode, b.cost, b.status, b.winners, b.done_at, b.created_at, p.slot from battle_players p join battles b on b.id = p.battle_id
         where p.user_id = $1 and b.status = 'done' order by b.created_at desc limit 20`, [id]),
    ]);
    const all: any[] = [
      ...cs.rows.map((x) => ({type: x.seal ? 'gold' : 'case', at: ms(x.created_at), skin: x.skin_id, caseId: x.case_id, cost: x.price})),
      ...ups.rows.map((x) => ({type: 'upgrade', at: ms(x.created_at), skin: x.target, cost: x.stake, chance: x.chance, win: x.win})),
      ...cts.rows.map((x) => ({type: 'contract', at: ms(x.created_at), skin: x.out_skin, cost: x.sum})),
      ...bts.rows.map((x) => ({type: 'battle', at: ms(x.done_at || x.created_at), battle: x.id, mode: x.mode, cost: x.cost, win: (x.winners || []).includes(x.slot)})),
    ];
    const list = all.filter((x) => !x.skin || SKIN[x.skin]).sort((a, b) => b.at - a.at).slice(0, 60);
    res.json({list});
  });

  r.get('/users/:id/friends', async (req, res) => {
    const id = pid(req.params.id);
    const rows = (await q("select u.* from friends f join users u on u.id = f.friend_id where f.user_id = $1 and f.status = 'accepted' order by u.last_seen desc nulls last limit 100", [id])).rows;
    res.json({list: rows.map(card)});
  });

  /* ---------------- друзья ---------------- */
  r.get('/friends', async (req, res) => {
    const uid = need(req);
    const [fr, inc, out] = await Promise.all([
      q("select u.* from friends f join users u on u.id = f.friend_id where f.user_id = $1 and f.status = 'accepted' order by u.last_seen desc nulls last", [uid]),
      q("select u.* from friends f join users u on u.id = f.user_id where f.friend_id = $1 and f.status = 'pending' order by f.created_at desc", [uid]),
      q("select u.* from friends f join users u on u.id = f.friend_id where f.user_id = $1 and f.status = 'pending' order by f.created_at desc", [uid]),
    ]);
    res.json({friends: fr.rows.map(card).sort((a, b) => Number(b.online) - Number(a.online)), incoming: inc.rows.map(card), outgoing: out.rows.map(card)});
  });

  r.post('/friends/:id', async (req, res) => {
    const uid = need(req);
    const id = pid(req.params.id);
    const act = str(req.body?.action, 10);
    if (id === uid) bad('Нельзя добавить себя');
    const result = await tx(async (c) => {
      if (!(await one(c, 'select 1 from users where id = $1', [id]))) bad('Игрок не найден', 404);
      const mine = await one(c, 'select status from friends where user_id = $1 and friend_id = $2 for update', [uid, id]);
      const theirs = await one(c, 'select status from friends where user_id = $1 and friend_id = $2 for update', [id, uid]);
      if (act === 'add' || act === 'accept') {
        if (mine?.status === 'accepted') return 'friends';
        if (theirs) {
          // встречная заявка — сразу дружба
          await c.query("insert into friends(user_id, friend_id, status) values ($1, $2, 'accepted') on conflict (user_id, friend_id) do update set status = 'accepted'", [uid, id]);
          await c.query("update friends set status = 'accepted' where user_id = $1 and friend_id = $2", [id, uid]);
          return 'friends';
        }
        if (act === 'accept') bad('Заявка не найдена');
        const n = (await one(c, 'select count(*)::int n from friends where user_id = $1', [uid]))!.n;
        if (n >= 300) bad('Слишком много друзей и заявок');
        await c.query("insert into friends(user_id, friend_id, status) values ($1, $2, 'pending') on conflict do nothing", [uid, id]);
        return 'out';
      }
      if (act === 'decline' || act === 'remove' || act === 'cancel') {
        await c.query('delete from friends where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)', [uid, id]);
        return 'none';
      }
      bad('Неизвестное действие');
    });
    pushMe(id).catch(() => {});
    res.json({relation: result, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  /* ---------------- кастомизация профиля ---------------- */
  r.patch('/me/profile', async (req, res) => {
    const uid = need(req);
    const b = req.body || {};
    await tx(async (c) => {
      const u = await lockUser(c, uid);
      const st = await badgeStats(u);
      const level = st.level, earned = earnedBadges(st);
      const set = (col: string, v: unknown) => c.query(`update users set ${col} = $2 where id = $1`, [uid, v]);
      if (b.bio !== undefined) await set('bio', str(b.bio, 160).replace(/[<>]/g, '').trim());
      if (b.cover !== undefined) {
        const x = COVERS.find((k) => k.id === b.cover) || bad('Нет такой обложки');
        if (!unlocked(x, level, earned, u.unlocks || [])) bad('Эта обложка ещё не открыта');
        await set('cover', x.id);
      }
      if (b.frame !== undefined) {
        const x = FRAMES.find((k) => k.id === b.frame) || bad('Нет такой рамки');
        if (!unlocked(x, level, earned, u.unlocks || [])) bad('Эта рамка ещё не открыта');
        await set('frame', x.id);
      }
      if (b.accent !== undefined) await set('accent', ACCENTS.includes(b.accent) ? b.accent : null);
      if (b.badges !== undefined) {
        const l = strs(b.badges, MAX_SHOW_BADGES + 1).filter((x) => earned.some((e) => e.id === x) && BADGES.some((d) => d.id === x));
        await set('badges', [...new Set(l)].slice(0, MAX_SHOW_BADGES));
      }
      if (b.showcase !== undefined) {
        const ids = strs(b.showcase, MAX_SHOWCASE + 1).map((x) => +x).filter(Boolean).slice(0, MAX_SHOWCASE);
        const own = ids.length ? (await c.query("select id from items where id = any($1::bigint[]) and user_id = $2 and status = 'owned'", [ids, uid])).rows.map((x) => +x.id) : [];
        await set('showcase', ids.filter((x) => own.includes(x)));
      }
      if (b.privateInv !== undefined) await set('private_inv', !!b.privateInv);
    });
    res.json({ok: true, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  /* ---------------- партнёрская программа ---------------- */
  r.get('/ref', async (req, res) => {
    const uid = need(req);
    const u = await one<any>(pool, 'select * from users where id = $1', [uid]);
    const [refs, earn, list, recent] = await Promise.all([
      one(pool, 'select count(*)::int n, count(*) filter (where st_deposited > 0)::int active, coalesce(sum(st_deposited), 0) dep from users where referrer_id = $1', [uid]),
      one(pool, "select coalesce(sum(amount) filter (where created_at > now() - interval '30 days'), 0) m from ref_earnings where user_id = $1", [uid]),
      q(`select u.id, u.name, u.avatar, u.xp, u.frame, u.created_at, u.st_deposited, coalesce(sum(e.amount), 0) brought from users u
         left join ref_earnings e on e.from_id = u.id and e.user_id = $1 where u.referrer_id = $1 group by u.id order by brought desc, u.id desc limit 100`, [uid]),
      q('select e.amount, e.pct, e.created_at, u.name from ref_earnings e join users u on u.id = e.from_id where e.user_id = $1 order by e.id desc limit 20', [uid]),
    ]);
    res.json({
      code: u.ref_code, clicks: u.ref_clicks, refs: refs!.n, active: refs!.active, deposits: refs!.dep, earned: u.ref_earned, month: earn!.m, balance: u.ref_balance,
      pct: refPct(refs!.active, u.ref_pct), custom: u.ref_pct != null, partner: !!u.partner, tiers: REF_TIERS,
      list: list.rows.map((x) => ({id: 'u' + x.id, name: x.name, avatar: x.avatar, level: levelInfo(x.xp).level, joined: ms(x.created_at), deposited: x.st_deposited, brought: x.brought})),
      recent: recent.rows.map((x) => ({amount: x.amount, pct: x.pct, at: ms(x.created_at), name: x.name})),
    });
  });

  r.post('/ref/claim', async (req, res) => {
    const uid = need(req);
    const got = await tx(async (c) => {
      const u = await lockUser(c, uid);
      const v = r2(u.ref_balance);
      if (v < 1) bad('Минимум для вывода партнёрских — 1 ₽');
      await c.query('update users set ref_balance = 0 where id = $1', [uid]);
      await credit(c, u, v, 'ref', 'Партнёрская программа');
      return v;
    });
    res.json({got, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  r.post('/ref/code', async (req, res) => {
    const uid = need(req);
    const code = str(req.body?.code, 20).trim();
    if (!REF_CODE_RE.test(code)) bad('Код — 3–16 символов: латиница, цифры, _ и -');
    if (await one(pool, 'select 1 from invites where upper(code) = upper($1)', [code])) bad('Этот код уже занят');
    const taken = await one(pool, 'select id from users where upper(ref_code) = upper($1)', [code]);
    if (taken && taken.id !== uid) bad('Этот код уже занят');
    await q('update users set ref_code = $2 where id = $1', [uid, code]);
    res.json({ok: true, me: await snapshot(uid)});
    pushMe(uid).catch(() => {});
  });

  return r;
}
