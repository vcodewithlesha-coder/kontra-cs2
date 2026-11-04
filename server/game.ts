import express from 'express';
import {one, pool, q, tx} from './db';
import {bad, ms, num, r2, rnd, str, strs} from './util';
import {bump, cfg, charge, credit, grantItem, lockItems, lockUser, newSeed, nextRoll, priceOf, publicCfg, setItems, snapshot} from './core';
import {need} from './auth';
import {feedDrop, pushMe} from './hub';
import {CASE, RARITY, SKIN, nearestByPrice} from '../src/data/catalog';
import {AVATARS} from '../src/data/bots';
import {caseOdds, pickByRoll} from '../src/lib/chances';
import {CTR_MAX, CTR_MIN, DEP_MAX, DEP_METHODS, LEVELS, OFFER_TTL, QUESTS, SOCIAL, TRADE_RE, UPG_MAX_ITEMS, contractMult, levelInfo, refPct, tierBonus, upgChance, wdBlock} from '../src/lib/rules';
import {eventOn} from '../src/lib/season';

const STEAM_BASE = 76561197960265728n;
const accountOf = (steam: string) => { try { return Number(BigInt(steam) - STEAM_BASE); } catch { return 0; } };
const name = (id: string) => { const s = SKIN[id]; return `${s.st ? 'StatTrak™ ' : ''}${s.weapon} | ${s.name}`; };

export function gameRoutes(catalogGz: () => Buffer, catalogJson: () => string) {
  const r = express.Router();
  const done = async (res: express.Response, uid: number, extra: Record<string, unknown> = {}) => {
    const me = await snapshot(uid);
    res.json({...extra, me});
    pushMe(uid).catch(() => {}); // остальные вкладки игрока
  };

  r.get('/catalog', (req, res) => {
    res.set('cache-control', 'no-cache').type('application/json');
    if (/\bgzip\b/.test(req.get('accept-encoding') || '')) res.set('content-encoding', 'gzip').send(catalogGz());
    else res.send(catalogJson());
  });

  r.get('/state', async (req, res) => {
    res.json({me: req.uid ? await snapshot(req.uid) : null, cfg: publicCfg(), now: Date.now()});
  });

  /* ---------------- кейсы ---------------- */
  r.post('/cases/:id/open', async (req, res) => {
    const uid = need(req);
    const id = String(req.params.id);
    const c = CASE[id] || bad('Кейс не найден', 404);
    const isDaily = id === 'daily', isGold = id === 'gold';
    const n = isDaily || isGold ? 1 : Math.floor(num(req.body?.n, 1));
    if (n < 1 || n > 5) bad('Можно открыть от 1 до 5 кейсов');
    const fast = !!req.body?.fast;
    const out = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      if (cfg.hidden[id] && u.role !== 'admin') bad('Кейс недоступен', 404);
      const force = u.role === 'admin' ? u.force_mode : null;
      if (isGold && force !== 'seal' && force !== 'gold') bad('Золотой контейнер открывается только Золотой пломбой');
      if (isDaily && u.daily_at && Date.now() - ms(u.daily_at) < 864e5) bad('Ежедневный кейс уже открыт сегодня');
      if (c.limit != null) {
        const row = await one(cl, 'select limit_left from cases where id = $1 for update', [id]);
        if ((row?.limit_left ?? 0) < n) bad('Тираж закончился');
        await cl.query('update cases set limit_left = limit_left - $2 where id = $1', [id, n]);
      }
      const price = isDaily || isGold ? 0 : priceOf(id);
      const total = r2(price * n);
      if (total > 0) await charge(cl, u, total, 'open', `Кейс «${c.name}» ×${n}`);
      if (isDaily) await cl.query('update users set daily_at = now() where id = $1', [uid]);
      if (force) await cl.query('update users set force_mode = null where id = $1', [uid]);
      const odds = caseOdds(c, price, cfg.rtp, cfg.seal);
      const results: {skin: string; seal: boolean; uid: string}[] = [];
      for (let i = 0; i < n; i++) {
        const f = i === 0 ? force : null;
        const roll = await nextRoll(cl, uid, 'case:' + id);
        let skin: string, seal = false;
        if (f === 'seal' || (!f && roll < odds.pSeal)) {
          seal = true;
          const og = caseOdds(CASE.gold, 0, cfg.rtp);
          skin = pickByRoll(og.ids, og.ch, await nextRoll(cl, uid, 'gold'));
        } else if (f === 'covert') {
          const pool = c.items.filter((x) => SKIN[x].rarity === 'covert' && !SKIN[x].st);
          const p2 = pool.length ? pool : [...c.items].sort((a, b) => SKIN[b].price - SKIN[a].price).slice(0, 2);
          skin = p2[Math.floor(Math.random() * p2.length)];
        } else if (f === 'gold') {
          const pool = c.items.filter((x) => RARITY[SKIN[x].rarity].tier >= 6);
          const p2 = pool.length ? pool : CASE.gold.items;
          skin = p2[Math.floor(Math.random() * p2.length)];
        } else skin = pickByRoll(odds.ids, odds.ch, odds.pSeal ? (roll - odds.pSeal) / (1 - odds.pSeal) : roll);
        const it = await grantItem(cl, uid, skin, seal ? 'gold' : 'case', seal ? 'gold' : id);
        await cl.query('insert into case_opens(user_id, case_id, price, skin_id, item_id, seal, roll) values ($1, $2, $3, $4, $5, $6, $7)', [uid, id, price, skin, +it.uid, seal, roll]);
        results.push({skin, seal, uid: it.uid});
      }
      const won = results.reduce((a, x) => a + SKIN[x.skin].price, 0);
      await bump(cl, uid, {opened: n, spent: total, won, xp: isDaily ? 50 : total});
      // ивент-кейс во время ивента — значок «Праздничный»
      if (eventOn(cfg.event) && cfg.event.cases.includes(id)) await cl.query("update users set unlocks = array_append(unlocks, 'b:festive') where id = $1 and not ('b:festive' = any(unlocks))", [uid]);
      return {u, results};
    });
    if (c.limit != null) {
      cfg.limitLeft[id] = Math.max(0, (cfg.limitLeft[id] ?? 0) - n);
      (await import('./hub')).pushCfg();
    }
    const delay = (fast ? 260 : 720) + (n > 1 ? (fast ? 2000 : 5200) : fast ? 2200 : 6600) + 700;
    for (const x of out.results) feedDrop(out.u, x.skin, x.seal ? 'gold' : id, x.seal ? 'gold' : 'case', delay + (x.seal ? (fast ? 6000 : 10000) : 0)).catch(() => {});
    await done(res, uid, {results: out.results});
  });

  /* ---------------- предметы ---------------- */
  r.post('/items/sell', async (req, res) => {
    const uid = need(req);
    const ids = strs(req.body?.uids, 1000);
    const sum = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const items = await lockItems(cl, uid, ids);
      if (!items.length) bad('Нечего продавать');
      const s = r2(items.reduce((a, x) => a + x.price, 0));
      await setItems(cl, items.map((x) => x.id), 'sold');
      await credit(cl, u, s, 'sell', items.length === 1 ? 'Продажа · ' + name(items[0].skin) : `Продажа ${items.length} предметов`);
      return s;
    });
    await done(res, uid, {sum});
  });

  r.post('/market/buy', async (req, res) => {
    const uid = need(req);
    const id = str(req.body?.skin, 100);
    const s = SKIN[id] || bad('Предмет не найден', 404);
    const it = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      await charge(cl, u, s.price, 'buy', `Маркет · ${name(id)} (${s.wear})`);
      return grantItem(cl, uid, id, 'market');
    });
    await done(res, uid, {uid: it.uid});
  });

  /* ---------------- апгрейд ---------------- */
  r.post('/upgrade', async (req, res) => {
    const uid = need(req);
    const ids = strs(req.body?.items, UPG_MAX_ITEMS + 1);
    if (ids.length > UPG_MAX_ITEMS) bad(`Не больше ${UPG_MAX_ITEMS} скинов`);
    const bal = r2(Math.max(0, num(req.body?.balance)));
    const target = str(req.body?.target, 100);
    const t = SKIN[target] || bad('Выберите цель');
    const fast = !!req.body?.fast;
    const out = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const items = await lockItems(cl, uid, ids);
      const stake = r2(items.reduce((a, x) => a + x.price, 0) + bal);
      if (!stake) bad('Выберите скины или добавьте баланс');
      if (t.price <= stake) bad('Цель должна быть дороже ставки');
      const chance = upgChance(stake, t.price);
      if (chance < 0.01) bad('Шанс меньше 1% — выберите цель дешевле');
      if (bal > 0) await charge(cl, u, bal, 'upgrade', 'Апгрейд · ставка с баланса');
      const roll = await nextRoll(cl, uid, 'upgrade');
      const win = roll < chance;
      await setItems(cl, items.map((x) => x.id), win ? 'used' : 'burned');
      const it = win ? await grantItem(cl, uid, target, 'upgrade') : null;
      await cl.query('insert into upgrades(user_id, items, from_balance, stake, target, chance, roll, win, item_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [uid, items.map((x) => x.id), bal, stake, target, chance, roll, win, it ? +it.uid : null]);
      await bump(cl, uid, {upgrades: 1, upgradesWon: win ? 1 : 0, spent: stake, won: win ? t.price : 0, xp: stake});
      return {u, win, roll, chance, uid: it?.uid};
    });
    if (out.win) feedDrop(out.u, target, null, 'upgrade', fast ? 2400 : 5500).catch(() => {});
    await done(res, uid, {win: out.win, roll: out.roll, chance: out.chance, uid: out.uid});
  });

  /* ---------------- контракты ---------------- */
  r.post('/contract', async (req, res) => {
    const uid = need(req);
    const ids = strs(req.body?.items, CTR_MAX + 1);
    if (ids.length < CTR_MIN || ids.length > CTR_MAX) bad(`В контракте от ${CTR_MIN} до ${CTR_MAX} скинов`);
    const sig = str(req.body?.signature, 150_000);
    if (!/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]{200,}$/.test(sig)) bad('Поставьте подпись на контракте');
    const out = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const items = await lockItems(cl, uid, ids);
      const sum = r2(items.reduce((a, x) => a + x.price, 0));
      const roll = await nextRoll(cl, uid, 'contract');
      const f = contractMult(roll);
      const pick = nearestByPrice(sum * f, 3, (s) => s.cat !== 'equip');
      const skin = pick[Math.floor(Math.random() * pick.length)].id;
      await setItems(cl, items.map((x) => x.id), 'used');
      const it = await grantItem(cl, uid, skin, 'contract');
      await cl.query('insert into contracts(user_id, items, sum, mult, roll, out_skin, item_id, signature) values ($1, $2, $3, $4, $5, $6, $7, $8)',
        [uid, items.map((x) => x.id), sum, f, roll, skin, +it.uid, sig]);
      await bump(cl, uid, {contracts: 1, spent: sum, won: SKIN[skin].price, xp: sum * 0.5});
      const no = (await cl.query('select count(*)::int n from contracts')).rows[0].n;
      return {u, skin, uid: it.uid, roll, no};
    });
    feedDrop(out.u, out.skin, null, 'contract', 3200).catch(() => {});
    await done(res, uid, {skin: out.skin, uid: out.uid, roll: out.roll, no: out.no});
  });

  /* ---------------- деньги ---------------- */
  r.get('/promo/check', async (req, res) => {
    const code = str(req.query.code, 40).trim();
    const p = code ? await one(pool, 'select * from promo_codes where upper(code) = upper($1)', [code]) : null;
    if (!p || p.uses >= p.max_uses) return res.json({ok: false});
    const used = req.uid ? !!(await one(pool, 'select 1 from promo_uses where code = $1 and user_id = $2', [p.code, req.uid])) : false;
    res.json({ok: !used, used, code: p.code, kind: p.kind, pct: p.pct, amount: p.amount});
  });

  // Тестовый платёжный шлюз: счёт сразу «оплачен». Для боевого режима сюда подключается провайдер + webhook
  r.post('/deposit', async (req, res) => {
    const uid = need(req);
    const m = DEP_METHODS.find((x) => x.id === req.body?.method) || bad('Выберите способ оплаты');
    const amount = Math.floor(num(req.body?.amount));
    if (amount < m.min) bad(`Минимум для «${m.name}» — ${m.min} ₽`);
    if (amount > DEP_MAX) bad('Максимум 300 000 ₽ за раз');
    const promo = str(req.body?.promo, 40).trim();
    const got = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      let pb = 0, code: string | null = null;
      if (promo) {
        const p = await one(cl, 'select * from promo_codes where upper(code) = upper($1) for update', [promo]);
        if (p && p.kind === 'deposit' && p.uses < p.max_uses && !(await one(cl, 'select 1 from promo_uses where code = $1 and user_id = $2', [p.code, uid]))) {
          pb = p.pct; code = p.code;
          await cl.query('insert into promo_uses(code, user_id) values ($1, $2)', [p.code, uid]);
          await cl.query('update promo_codes set uses = uses + 1 where code = $1', [p.code]);
        }
      }
      const tb = tierBonus(amount) + (m.bonus || 0);
      // приглашённому — бонус к первому пополнению
      const rb = u.referrer_id && !u.ref_first_bonus ? cfg.refBonus : 0;
      const bonusP = Math.round((amount * pb) / 100), bonusT = Math.round((amount * tb) / 100), bonusR = Math.round((amount * rb) / 100);
      const dep = (await cl.query('insert into deposits(user_id, amount, method, promo, bonus, status, paid_at) values ($1, $2, $3, $4, $5, $6, now()) returning id',
        [uid, amount, m.id, code, bonusP + bonusT + bonusR, 'paid'])).rows[0];
      await credit(cl, u, amount, 'deposit', 'Пополнение · ' + m.name, m.name);
      if (bonusP) await credit(cl, u, bonusP, 'promo', `Бонус +${pb}% по промокоду ${code}`);
      if (bonusT) await credit(cl, u, bonusT, 'bonus', `Бонус +${tb}% к пополнению`);
      if (rb) {
        await cl.query('update users set ref_first_bonus = true where id = $1', [uid]);
        if (bonusR) await credit(cl, u, bonusR, 'bonus', `Бонус +${rb}% по приглашению`);
      }
      // партнёру — % с пополнения приглашённого
      if (u.referrer_id) {
        const p = await one(cl, 'select id, ref_pct, banned from users where id = $1 for update', [u.referrer_id]);
        if (p && !p.banned) {
          const active = (await one(cl, 'select count(*)::int n from users where referrer_id = $1 and st_deposited > 0', [p.id]))!.n + (u.st_deposited > 0 ? 0 : 1);
          const pct = refPct(active, p.ref_pct);
          const earn = r2((amount * pct) / 100);
          if (earn > 0) {
            await cl.query('update users set ref_balance = ref_balance + $2, ref_earned = ref_earned + $2 where id = $1', [p.id, earn]);
            await cl.query('insert into ref_earnings(user_id, from_id, deposit_id, amount, pct) values ($1, $2, $3, $4, $5)', [p.id, uid, dep.id, earn, pct]);
          }
        }
      }
      await bump(cl, uid, {deposited: amount});
      if (code || u.dep_promo) await cl.query('update users set dep_promo = null where id = $1 and (dep_promo = $2 or $2 is null)', [uid, code]);
      return amount + bonusP + bonusT + bonusR;
    });
    await done(res, uid, {got});
  });

  r.post('/promo/activate', async (req, res) => {
    const uid = need(req);
    const code = str(req.body?.code, 40).trim();
    const out = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const p = code ? await one(cl, 'select * from promo_codes where upper(code) = upper($1) for update', [code]) : null;
      if (!p || p.uses >= p.max_uses) return {ok: false, msg: 'Промокод не найден или закончился'};
      if (await one(cl, 'select 1 from promo_uses where code = $1 and user_id = $2', [p.code, uid])) return {ok: false, msg: 'Вы уже активировали этот промокод'};
      if (p.kind === 'deposit') {
        await cl.query('update users set dep_promo = $2 where id = $1', [uid, p.code]);
        return {ok: true, msg: `Промокод ${p.code} применится к следующему пополнению: +${p.pct}%`};
      }
      await cl.query('insert into promo_uses(code, user_id) values ($1, $2)', [p.code, uid]);
      await cl.query('update promo_codes set uses = uses + 1 where code = $1', [p.code]);
      await credit(cl, u, p.amount, 'promo', 'Промокод ' + p.code);
      return {ok: true, msg: `+${p.amount} ₽ на баланс`};
    });
    await done(res, uid, out);
  });

  r.post('/claim', async (req, res) => {
    const uid = need(req);
    const k = str(req.body?.k, 40);
    const amount = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      let rw = 0, note = '';
      const lv = LEVELS.find((x) => 'lv' + x.l === k), qs = QUESTS.find((x) => x.k === k), so = SOCIAL[k];
      if (lv) {
        if (levelInfo(u.xp).level < lv.l) bad(`Нужен ${lv.l} уровень`);
        rw = lv.r; note = `Награда за ${lv.l} уровень`;
      } else if (qs) {
        const col: Record<string, string> = {opened: 'st_opened', upgradesWon: 'st_upgrades_won', battles: 'st_battles', contracts: 'st_contracts', deposited: 'st_deposited'};
        if ((u[col[qs.stat]] || 0) < qs.need) bad('Задание ещё не выполнено');
        rw = qs.r; note = qs.t;
      } else if (so) { rw = so.r; note = so.note; } else bad('Неизвестная награда');
      const ins = await cl.query('insert into claims(user_id, key, amount) values ($1, $2, $3) on conflict do nothing', [uid, k, rw]);
      if (!ins.rowCount) bad('Награда уже получена');
      await credit(cl, u, rw, 'bonus', note);
      return {rw, note};
    });
    await done(res, uid, {amount: amount.rw, note: amount.note});
  });

  /* ---------------- вывод в Steam ---------------- */
  r.post('/withdraw', async (req, res) => {
    const uid = need(req);
    const trade = str(req.body?.trade, 200).trim();
    const m = TRADE_RE.exec(trade) || bad('Неверная трейд-ссылка');
    const wid = await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const acc = accountOf(u.steam_id);
      if (!u.is_guest && acc > 0 && +m[1] !== acc) bad('Эта трейд-ссылка от другого аккаунта Steam');
      const b = wdBlock({stats: {deposited: u.st_deposited}, wager: u.wager});
      if (b === 'deposit') bad('Вывод откроется после пополнения от 100 ₽');
      if (b === 'wager') bad(`Сначала отыграйте бонусы: осталось ${r2(u.wager)} ₽`);
      const [it] = await lockItems(cl, uid, [str(req.body?.uid, 20)]);
      if (!it) bad('Предмет недоступен');
      await setItems(cl, [it.id], 'withdrawing');
      await cl.query('update users set trade_url = $2 where id = $1', [uid, trade]);
      const w = await cl.query('insert into withdrawals(user_id, item_id, skin_id, price, status, offer, bot, code, trade_url) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id',
        [uid, it.id, it.skin, it.price, cfg.manualWd ? 'moderation' : 'searching', String(rnd(5e9, 59e8)), 'KONTRA Bot #' + String(rnd(1, 40)).padStart(2, '0'),
          Math.random().toString(36).slice(2, 7).toUpperCase(), trade]);
      return String(w.rows[0].id);
    });
    await done(res, uid, {id: wid});
  });

  r.post('/withdrawals/:id/accept', async (req, res) => {
    const uid = need(req);
    await tx(async (cl) => {
      await lockUser(cl, uid);
      const w = await one(cl, 'select * from withdrawals where id = $1 and user_id = $2 for update', [+req.params.id || 0, uid]);
      if (!w) bad('Заявка не найдена', 404);
      if (w.status !== 'sent') bad('Обмен ещё не отправлен');
      await cl.query("update withdrawals set status = 'done', updated_at = now() where id = $1", [w.id]);
      await setItems(cl, [w.item_id], 'withdrawn');
      await bump(cl, uid, {withdrawn: w.price});
    });
    await done(res, uid);
  });

  /* ---------------- provably fair ---------------- */
  const rotate = async (uid: number, client?: string) => tx(async (cl) => {
    await lockUser(cl, uid);
    const old = await one(cl, 'update fair_seeds set active = false, revealed_at = now() where user_id = $1 and active returning client_seed', [uid]);
    await newSeed(cl, uid, client || old?.client_seed);
  });
  r.post('/fair/rotate', async (req, res) => { const uid = need(req); await rotate(uid); await done(res, uid); });
  r.post('/fair/client', async (req, res) => {
    const uid = need(req);
    const c = str(req.body?.client, 64).replace(/[^\w-]/g, '');
    await rotate(uid, c || undefined);
    await done(res, uid);
  });

  /* ---------------- профиль ---------------- */
  r.patch('/me', async (req, res) => {
    const uid = need(req);
    await tx(async (cl) => {
      const u = await lockUser(cl, uid);
      const b = req.body || {};
      if (b.name !== undefined) {
        const n = str(b.name, 24).replace(/[<>]/g, '').trim();
        if (n.length < 2) bad('Ник — от 2 до 24 символов');
        await cl.query('update users set name = $2 where id = $1', [uid, n]);
      }
      if (b.avatar !== undefined) {
        const a = str(b.avatar, 300);
        if (!AVATARS.includes(a) && a !== u.steam_avatar) bad('Такой аватар выбрать нельзя');
        await cl.query('update users set avatar = $2 where id = $1', [uid, a]);
      }
      if (b.trade !== undefined) {
        const t = str(b.trade, 200).trim();
        const m = t ? TRADE_RE.exec(t) || bad('Неверная трейд-ссылка') : null;
        const acc = accountOf(u.steam_id);
        if (m && !u.is_guest && acc > 0 && +m[1] !== acc) bad('Эта трейд-ссылка от другого аккаунта Steam');
        await cl.query('update users set trade_url = $2 where id = $1', [uid, t]);
      }
    });
    await done(res, uid);
  });

  r.post('/tickets', async (req, res) => {
    const uid = need(req);
    const topic = str(req.body?.topic, 120).trim() || 'Вопрос';
    const body = str(req.body?.text, 4000).trim();
    let id = '';
    for (let i = 0; i < 5 && !id; i++) {
      const t = 'K-' + rnd(10000, 99999);
      const ins = await q('insert into tickets(id, user_id, topic, body) values ($1, $2, $3, $4) on conflict do nothing', [t, uid, topic, body]);
      if (ins.rowCount) id = t;
    }
    await done(res, uid, {id});
  });

  return r;
}

/** Очередь трейд-ботов: поиск бота → обмен отправлен → ждём, пока игрок примет (10 минут), иначе предмет возвращается */
export function startWithdrawWorker() {
  setInterval(async () => {
    try {
      const sent = await q("update withdrawals set status = 'sent', updated_at = now() where status = 'searching' and updated_at < now() - interval '3 seconds' returning user_id");
      const exp = await tx(async (cl) => {
        const r = await cl.query("update withdrawals set status = 'declined', updated_at = now() where status = 'sent' and updated_at < now() - ($1::int * interval '1 millisecond') returning user_id, item_id", [OFFER_TTL]);
        await setItems(cl, r.rows.map((x) => x.item_id), 'owned');
        return r.rows;
      });
      for (const uid of new Set([...sent.rows, ...exp].map((x) => x.user_id as number))) pushMe(uid).catch(() => {});
    } catch (e: any) { console.error('[wd]', e.message); }
  }, 2000);
}
