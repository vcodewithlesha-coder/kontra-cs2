import express from 'express';
import {one, pool, q, tx} from './db';
import {bad, ms, num, str, strs} from './util';
import {SETTING_KEYS, cfg, charge, credit, loadCfg, lockUser} from './core';
import {needAdmin} from './auth';
import {pushCfg, pushMe, realOnline} from './hub';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {ROOT} from './db';
import {refreshCatalog} from './catalogLive';
import {BASE, CASE, SKIN, WEARS} from '../src/data/catalog';
import {REF_CODE_RE, levelInfo} from '../src/lib/rules';
import {token} from './util';
import {cleanEvent, cleanSeason} from '../src/lib/season';
import {priceSyncRunning, priceSyncState, syncHours, syncPrices} from './prices';
import {BACKUP_DIR, backupBusy, backupCfg, backupPath, createBackup, listBackups, restoreBackup, verifyBackup} from './backup';

/** Ссылка баннера: путь нашего сайта или https-адрес */
const cleanLink = (v: unknown) => { const s = str(v, 300).trim(); return /^\/(?![\/\\])/.test(s) || /^https:\/\/[\w.-]+/i.test(s) ? s : ''; };
/** Картинка: загруженная (uploads/…), из сборки (hero/, cases/, skins/, fx/) или https */
const cleanImg = (v: unknown) => { const s = str(v, 300).trim(); return /^(uploads|hero|cases|skins|fx|brand)\/[\w./-]+$/.test(s) && !s.includes('..') || /^https:\/\//i.test(s) ? s : ''; };
const cleanDate = (v: unknown) => (v && !isNaN(Date.parse(String(v))) ? new Date(String(v)) : null);

/** Журнал действий администраторов */
const audit = (req: express.Request, action: string, data: Record<string, unknown> = {}) =>
  q('insert into admin_log(admin_id, action, data) values ($1, $2, $3)', [req.uid, action, JSON.stringify(data)]).catch((e) => console.error('[audit]', e.message));

export function adminRoutes() {
  const r = express.Router();
  r.use('/admin', (req, _res, next) => { needAdmin(req); next(); });

  r.get('/admin/log', async (_req, res) => {
    const rows = (await q('select l.*, u.name from admin_log l join users u on u.id = l.admin_id order by l.id desc limit 300')).rows;
    res.json({list: rows.map((l) => ({id: l.id, admin: l.name, action: l.action, data: l.data, at: ms(l.created_at)}))});
  });

  r.get('/admin/stats', async (_req, res) => {
    const [dep, wd, users, opens, rtp, chart, chartDep, big] = await Promise.all([
      one(pool, "select coalesce(sum(amount), 0) s, count(*)::int n from deposits where status = 'paid' and paid_at >= date_trunc('day', now())"),
      one(pool, "select coalesce(sum(price), 0) s, count(*)::int n from withdrawals where status = 'done' and updated_at >= date_trunc('day', now())"),
      one(pool, "select count(*)::int n, count(*) filter (where created_at >= date_trunc('day', now()))::int today from users"),
      one(pool, 'select count(*)::int n from case_opens'),
      one(pool, 'select coalesce(sum(s.price), 0) won, coalesce(sum(co.price), 0) spent from case_opens co join skins s on s.id = co.skin_id where co.price > 0'),
      q("select date_trunc('day', created_at) d, sum(price) s from case_opens where created_at > now() - interval '14 days' group by 1 order by 1"),
      q("select date_trunc('day', paid_at) d, sum(amount) s from deposits where status = 'paid' and paid_at > now() - interval '14 days' group by 1 order by 1"),
      q('select d.id, d.skin_id, d.created_at, u.name, u.avatar, u.id uid from drops d join users u on u.id = d.user_id order by d.id desc limit 300'),
    ]);
    const days = Array.from({length: 14}, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return +d; });
    const by = (rows: any[]) => days.map((d) => rows.find((x) => +new Date(x.d) === d)?.s || 0);
    res.json({
      depToday: dep!.s, depCount: dep!.n, wdToday: wd!.s, wdCount: wd!.n, users: users!.n, usersToday: users!.today, opened: opens!.n,
      online: realOnline(), rtp: rtp!.spent ? rtp!.won / rtp!.spent : 0, spent: rtp!.spent, won: rtp!.won,
      days, turnover: by(chart.rows), deposits: by(chartDep.rows),
      big: big.rows.filter((d) => (SKIN[d.skin_id]?.price || 0) > 3000).slice(0, 8).map((d) => ({id: d.id, skin: d.skin_id, at: ms(d.created_at), user: {id: 'u' + d.uid, name: d.name, avatar: d.avatar}})),
    });
  });

  r.get('/admin/users', async (req, res) => {
    const s = '%' + str(req.query.q, 60).trim() + '%';
    const [rows, total] = await Promise.all([
      q(`select u.id, u.steam_id, u.login, u.name, u.avatar, u.balance, u.st_deposited, u.st_withdrawn, u.xp, u.banned, u.role, u.is_guest, u.created_at, u.last_seen,
           u.partner, u.ref_pct, u.ref_code, u.ref_earned, (select count(*)::int from users r where r.referrer_id = u.id) refs
         from users u where u.name ilike $1 or u.steam_id like $1 or u.login like lower($1) or upper(u.ref_code) like upper($1) order by u.id desc limit 200`, [s]),
      one(pool, 'select count(*)::int n from users'),
    ]);
    res.json({total: total!.n, users: rows.rows.map((u) => ({id: u.id, steam: u.steam_id, name: u.name, avatar: u.avatar, balance: u.balance, deposited: u.st_deposited, withdrawn: u.st_withdrawn,
      level: levelInfo(u.xp).level, banned: u.banned, role: u.role, guest: u.is_guest, login: u.login || '', joined: ms(u.created_at), seen: ms(u.last_seen),
      partner: u.partner, refPct: u.ref_pct, refCode: u.ref_code || '', refs: u.refs, refEarned: u.ref_earned}))});
  });

  r.post('/admin/users/:id', async (req, res) => {
    const me = needAdmin(req);
    const id = +req.params.id || 0;
    const b = req.body || {};
    await tx(async (c) => {
      const u = await one<any>(c, 'select * from users where id = $1 for update', [id]);
      if (!u) bad('Игрок не найден', 404);
      if (b.ban !== undefined) {
        if (id === me) bad('Нельзя заблокировать себя');
        await c.query('update users set banned = $2 where id = $1', [id, !!b.ban]);
      }
      if (b.role === 'admin' || b.role === 'user') {
        if (id === me && b.role === 'user') bad('Нельзя снять права с себя');
        await c.query('update users set role = $2 where id = $1', [id, b.role]);
      }
      if (b.partner !== undefined) await c.query('update users set partner = $2 where id = $1', [id, !!b.partner]);
      if (b.refPct !== undefined) await c.query('update users set ref_pct = $2 where id = $1', [id, b.refPct === null || b.refPct === '' ? null : Math.min(50, Math.max(0, num(b.refPct)))]);
      if (b.refCode !== undefined) {
        const code = str(b.refCode, 20).trim();
        if (!REF_CODE_RE.test(code)) bad('Код — 3–16 символов: латиница, цифры, _ и -');
        const t = await one(c, 'select id from users where upper(ref_code) = upper($1)', [code]);
        if (t && t.id !== id) bad('Этот код уже занят');
        await c.query('update users set ref_code = $2 where id = $1', [id, code]);
      }
      const amt = num(b.credit);
      if (amt > 0) await credit(c, u, Math.min(amt, 1e7), 'admin', str(b.note, 120) || 'Начисление администратором');
      if (amt < 0) await charge(c, u, Math.min(-amt, u.balance), 'admin', str(b.note, 120) || 'Списание администратором');
    });
    audit(req, 'user', {id, ...b});
    pushMe(id).catch(() => {});
    res.json({ok: true});
  });

  r.post('/admin/settings', async (req, res) => {
    const b = req.body || {};
    for (const [k, col] of Object.entries(SETTING_KEYS)) {
      if (b[k] === undefined) continue;
      let v: unknown = b[k];
      if (k === 'rtp') v = Math.min(1, Math.max(0.5, num(v, 0.9)));
      else if (k === 'seal') v = Math.min(0.2, Math.max(0, num(v, 0.04)));
      else if (k === 'notice') v = str(v, 300);
      else if (k === 'refBonus') v = Math.min(100, Math.max(0, Math.round(num(v, 10))));
      else if (k === 'steamMode') v = v === 'openid' ? 'openid' : 'demo';
      else if (k === 'event') v = cleanEvent(v);
      else if (k === 'season') { v = cleanSeason(v); if (!(v as any)?.tiers.length) bad('В сезоне должен быть хотя бы один уровень'); }
      else v = !!v;
      await q('insert into settings(key, value) values ($1, $2) on conflict (key) do update set value = excluded.value', [col, JSON.stringify(v)]);
    }
    await loadCfg();
    pushCfg();
    audit(req, 'settings', b);
    res.json({cfg});
  });

  /* ---------------- баннеры на главной ---------------- */
  r.get('/admin/banners', (_req, res) => { res.json({list: cfg.banners}); });
  r.post('/admin/banners', async (req, res) => {
    const b = req.body || {};
    const title = str(b.title, 80).trim();
    if (!title) bad('Введите заголовок баннера');
    const color = /^#[0-9a-f]{6}$/i.test(String(b.color)) ? String(b.color) : '#ff5a1f';
    const vals = [title, str(b.sub, 200).trim(), cleanImg(b.img), cleanLink(b.link), str(b.btn, 30).trim(), color, Math.round(num(b.sort, 0)), b.active !== false, cleanDate(b.starts), cleanDate(b.ends)];
    const id = Math.round(num(b.id, 0));
    if (id) {
      const u = await one(pool, `update banners set title = $2, sub = $3, img = $4, link = $5, btn = $6, color = $7, sort = $8, active = $9, starts_at = $10, ends_at = $11 where id = $1 returning id`, [id, ...vals]);
      if (!u) bad('Баннер не найден', 404);
    } else {
      if ((await one(pool, 'select count(*)::int n from banners'))!.n >= 20) bad('Не больше 20 баннеров');
      await q('insert into banners(title, sub, img, link, btn, color, sort, active, starts_at, ends_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', vals);
    }
    await loadCfg();
    pushCfg();
    audit(req, id ? 'banner~' : 'banner+', {id, title});
    res.json({list: cfg.banners});
  });
  r.delete('/admin/banners/:id', async (req, res) => {
    await q('delete from banners where id = $1', [Math.round(num(req.params.id, 0))]);
    await loadCfg();
    pushCfg();
    audit(req, 'banner-', {id: req.params.id});
    res.json({list: cfg.banners});
  });

  r.get('/admin/cases', async (_req, res) => {
    const rows = (await q('select co.case_id, count(*)::int n, sum(co.price) spent, sum(s.price) won from case_opens co join skins s on s.id = co.skin_id group by co.case_id')).rows;
    res.json({opens: Object.fromEntries(rows.map((r) => [r.case_id, r.n])), real: Object.fromEntries(rows.filter((r) => r.spent > 0).map((r) => [r.case_id, r.won / r.spent]))});
  });

  r.post('/admin/cases/:id', async (req, res) => {
    const id = String(req.params.id);
    if (!CASE[id]) bad('Кейс не найден', 404);
    const b = req.body || {};
    if (b.price !== undefined) {
      const p = b.price === null ? null : Math.max(1, Math.round(num(b.price, CASE[id].price)));
      await q('update cases set price_override = $2 where id = $1', [id, p === CASE[id].price ? null : p]);
    }
    if (b.hidden !== undefined) await q('update cases set hidden = $2 where id = $1', [id, !!b.hidden]);
    if (b.limitLeft !== undefined && CASE[id].limit !== undefined) await q('update cases set limit_left = $2 where id = $1', [id, Math.max(0, Math.min(CASE[id].limit!, Math.round(num(b.limitLeft))))]);
    await loadCfg();
    pushCfg();
    audit(req, 'case', {id, ...b});
    res.json({cfg});
  });

  r.get('/admin/withdrawals', async (_req, res) => {
    const rows = (await q('select w.*, u.name, u.avatar from withdrawals w join users u on u.id = w.user_id order by w.id desc limit 200')).rows;
    res.json({list: rows.map((w) => ({id: String(w.id), uid: String(w.item_id), skin: w.skin_id, price: w.price, status: w.status, bot: w.bot, offer: w.offer, at: ms(w.created_at), trade: w.trade_url, user: {id: 'u' + w.user_id, name: w.name, avatar: w.avatar}}))});
  });

  r.post('/admin/withdrawals/:id', async (req, res) => {
    const st = str(req.body?.status, 20);
    if (!['searching', 'declined', 'done'].includes(st)) bad('Неверный статус');
    const uid = await tx(async (c) => {
      const w = await one<any>(c, 'select * from withdrawals where id = $1 for update', [+req.params.id || 0]);
      if (!w) bad('Заявка не найдена', 404);
      if (w.status === 'done' || w.status === 'declined') bad('Заявка уже закрыта');
      await c.query('update withdrawals set status = $2, updated_at = now() where id = $1', [w.id, st]);
      if (st === 'declined') await c.query("update items set status = 'owned', updated_at = now() where id = $1", [w.item_id]);
      if (st === 'done') {
        await c.query("update items set status = 'withdrawn', updated_at = now() where id = $1", [w.item_id]);
        await c.query('update users set st_withdrawn = st_withdrawn + $2 where id = $1', [w.user_id, w.price]);
      }
      return w.user_id as number;
    });
    audit(req, 'withdrawal', {id: req.params.id, status: st});
    pushMe(uid).catch(() => {});
    res.json({ok: true});
  });

  r.get('/admin/promos', async (_req, res) => {
    const rows = (await q('select * from promo_codes order by created_at desc')).rows;
    res.json({list: rows.map((p) => ({code: p.code, kind: p.kind, pct: p.pct, amount: p.amount, uses: p.uses, max: p.max_uses}))});
  });
  r.post('/admin/promos', async (req, res) => {
    const b = req.body || {};
    const code = str(b.code, 32).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) bad('Код — от 3 символов (латиница, цифры)');
    const kind = b.kind === 'balance' ? 'balance' : 'deposit';
    const ins = await q('insert into promo_codes(code, kind, pct, amount, max_uses) values ($1, $2, $3, $4, $5) on conflict do nothing',
      [code, kind, Math.min(200, Math.max(0, Math.round(num(b.pct)))), Math.min(100000, Math.max(0, num(b.amount))), Math.max(1, Math.round(num(b.max, 100)))]);
    if (!ins.rowCount) bad('Такой промокод уже есть');
    audit(req, 'promo+', {code, kind});
    res.json({ok: true});
  });
  r.delete('/admin/promos/:code', async (req, res) => {
    // промокод с активациями не удаляем (на него ссылается история) — просто исчерпываем лимит
    await q('update promo_codes set max_uses = uses where code = $1', [req.params.code]);
    await q('delete from promo_codes where code = $1 and uses = 0', [req.params.code]);
    audit(req, 'promo-', {code: req.params.code});
    res.json({ok: true});
  });

  r.post('/admin/force', async (req, res) => {
    const uid = needAdmin(req);
    const m = str(req.body?.mode, 10);
    await q('update users set force_mode = $2 where id = $1', [uid, ['covert', 'gold', 'seal'].includes(m) ? m : null]);
    pushMe(uid).catch(() => {});
    res.json({ok: true});
  });


  /* ---------------- приглашения ---------------- */
  r.get('/admin/invites', async (_req, res) => {
    const rows = (await q('select i.*, u.name from invites i left join users u on u.id = i.created_by order by i.created_at desc limit 300')).rows;
    res.json({list: rows.map((x) => ({code: x.code, max: x.max_uses, uses: x.uses, note: x.note, by: x.name || '', at: ms(x.created_at)}))});
  });
  r.post('/admin/invites', async (req, res) => {
    const b = req.body || {};
    const n = Math.min(50, Math.max(1, Math.round(num(b.count, 1))));
    const made: string[] = [];
    for (let i = 0; i < n; i++) {
      const code = n === 1 && b.code ? str(b.code, 20).trim().toUpperCase() : 'INV-' + token(6).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
      if (!REF_CODE_RE.test(code.replace(/-/g, '_'))) bad('Код — 3–16 символов: латиница, цифры, _ и -');
      if (await one(pool, 'select 1 from users where upper(ref_code) = upper($1)', [code])) bad('Такой код уже есть у игрока');
      const ins = await q('insert into invites(code, created_by, max_uses, note) values ($1, $2, $3, $4) on conflict do nothing', [code, req.uid, Math.max(1, Math.round(num(b.max, 1))), str(b.note, 100)]);
      if (ins.rowCount) made.push(code); else if (n === 1) bad('Такой код уже есть');
    }
    audit(req, 'invite+', {codes: made});
    res.json({codes: made});
  });
  r.delete('/admin/invites/:code', async (req, res) => {
    await q('delete from invites where code = $1', [req.params.code]);
    audit(req, 'invite-', {code: req.params.code});
    res.json({ok: true});
  });

  /* ---------------- партнёры (топ по приглашённым) ---------------- */
  r.get('/admin/partners', async (_req, res) => {
    const rows = (await q(`select u.id, u.name, u.avatar, u.ref_code, u.ref_pct, u.partner, u.ref_earned, u.ref_balance, u.ref_clicks,
        count(r.id)::int refs, count(r.id) filter (where r.st_deposited > 0)::int active, coalesce(sum(r.st_deposited), 0) dep
      from users u left join users r on r.referrer_id = u.id group by u.id having count(r.id) > 0 or u.partner order by dep desc, refs desc limit 200`)).rows;
    res.json({list: rows.map((x) => ({id: x.id, name: x.name, avatar: x.avatar, code: x.ref_code, pct: x.ref_pct, partner: x.partner, earned: x.ref_earned, balance: x.ref_balance,
      clicks: x.ref_clicks, refs: x.refs, active: x.active, dep: x.dep}))});
  });

  /* ---------------- загрузка картинок (свои кейсы и скины) ---------------- */
  r.post('/admin/upload', async (req, res) => {
    const m = /^data:image\/(png|webp|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/.exec(str(req.body?.data, 4_000_000)) || bad('Нужна картинка PNG, WEBP, JPG или GIF');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 2.5e6) bad('Картинка больше 2,5 МБ');
    const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    const dir = path.join(ROOT, 'data', 'uploads');
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, name), buf);
    res.json({url: 'uploads/' + name});
  });

  /* ---------------- свои кейсы ---------------- */
  const CATS = ['free', 'cheap', 'popular', 'weapon', 'color', 'black', 'official', 'special'];
  const caseBody = (b: any) => {
    const name = str(b.name, 40).trim();
    if (name.length < 2) bad('Название кейса — от 2 символов');
    const price = Math.round(num(b.price) * 100) / 100;
    if (!(price >= 1 && price <= 1e6)) bad('Цена — от 1 до 1 000 000 ₽');
    const items = [...new Set(strs(b.items, 200))].filter((x) => SKIN[x]);
    if (items.length < 2) bad('Добавьте в кейс хотя бы 2 скина');
    const prices = items.map((x) => SKIN[x].price);
    if (Math.max(...prices) < price) bad('Хотя бы один скин должен быть дороже кейса — иначе его не окупить');
    if (Math.min(...prices) > price * 0.9) bad('Хотя бы один скин должен быть дешевле кейса — иначе кейс всегда в плюс игроку');
    return {
      name, price, items, cat: CATS.includes(b.cat) ? b.cat : 'special', accent: /^#[0-9a-f]{6}$/i.test(b.accent) ? b.accent : '#ff7a1a',
      badge: str(b.badge, 12).trim() || null, desc: str(b.desc, 300).trim(), art: /^(uploads|cases)\/[\w./-]+\.(webp|png|jpg|gif)$/.test(b.art) ? b.art : 'cases/kiosk.webp',
      risk: ['low', 'mid', 'high'].includes(b.risk) ? b.risk : 'mid', rtp: b.rtp != null && b.rtp !== '' ? Math.min(0.98, Math.max(0.6, num(b.rtp, 0.9))) : null,
    };
  };
  const saveItems = async (c: any, id: string, items: string[]) => {
    await c.query('delete from case_items where case_id = $1', [id]);
    await c.query('insert into case_items(case_id, pos, item_id) select $1, * from unnest($2::int[], $3::text[])', [id, items.map((_, i) => i), items]);
  };
  r.post('/admin/cases', async (req, res) => {
    const d = caseBody(req.body || {});
    const slug = d.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/[а-яё]/gi, '').replace(/^-+|-+$/g, '').slice(0, 20);
    const id = 'c-' + (slug || token(4).toLowerCase().replace(/[^a-z0-9]/g, 'x')) + '-' + token(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    await tx(async (c) => {
      const sort = (await c.query('select coalesce(max(sort), 0) + 1 n from cases')).rows[0].n;
      await c.query(`insert into cases(id, name, price, cat, accent, badge, descr, art, risk, rtp, custom, created_by, sort) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,$12)`,
        [id, d.name, d.price, d.cat, d.accent, d.badge, d.desc, d.art, d.risk, d.rtp, req.uid, sort]);
      await saveItems(c, id, d.items);
    });
    await loadCfg();
    await refreshCatalog();
    audit(req, 'case+', {id, name: d.name, price: d.price, items: d.items.length});
    res.json({id});
  });
  r.put('/admin/cases/:id', async (req, res) => {
    const id = String(req.params.id);
    const row = await one(pool, 'select custom from cases where id = $1', [id]);
    if (!row) bad('Кейс не найден', 404);
    if (!row.custom) bad('Кейсы из каталога меняются через цену и видимость; свои кейсы — полностью');
    const d = caseBody(req.body || {});
    await tx(async (c) => {
      await c.query('update cases set name = $2, price = $3, cat = $4, accent = $5, badge = $6, descr = $7, art = $8, risk = $9, rtp = $10, price_override = null where id = $1',
        [id, d.name, d.price, d.cat, d.accent, d.badge, d.desc, d.art, d.risk, d.rtp]);
      await saveItems(c, id, d.items);
    });
    await loadCfg();
    await refreshCatalog();
    audit(req, 'case~', {id, name: d.name, price: d.price, items: d.items.length});
    res.json({id});
  });
  r.delete('/admin/cases/:id', async (req, res) => {
    const id = String(req.params.id);
    const row = await one(pool, 'select custom from cases where id = $1', [id]);
    if (!row?.custom) bad('Удалять можно только свои кейсы (каталожные — скрыть)');
    const used = await one(pool, 'select 1 from case_opens where case_id = $1 limit 1', [id]);
    // кейс с историей открытий не удаляем — скрываем, чтобы не ломать историю игроков
    if (used) await q('update cases set hidden = true where id = $1', [id]);
    else await q('delete from cases where id = $1', [id]);
    await loadCfg();
    await refreshCatalog();
    audit(req, 'case-', {id, hidden: !!used});
    res.json({ok: true, hidden: !!used});
  });

  /* ---------------- скины: свои цены и свои скины ---------------- */
  r.post('/admin/skins/:id/price', async (req, res) => {
    const id = String(req.params.id);
    if (!SKIN[id]) bad('Скин не найден', 404);
    const p = req.body?.price === null ? null : Math.round(num(req.body?.price) * 100) / 100;
    if (p !== null && !(p > 0 && p <= 1e7)) bad('Цена — больше 0 ₽');
    await q('update skins set price_override = $2 where id = $1', [id, p]);
    await refreshCatalog();
    audit(req, 'skin$', {id, price: p});
    res.json({ok: true});
  });
  r.post('/admin/skins', async (req, res) => {
    const b = req.body || {};
    const weapon = str(b.weapon, 40).trim(), name = str(b.name, 40).trim();
    if (weapon.length < 2 || name.length < 2) bad('Укажите оружие и название скина');
    const rarity = ['consumer', 'industrial', 'milspec', 'restricted', 'classified', 'covert', 'contraband', 'gold'].includes(b.rarity) ? b.rarity : 'milspec';
    const cat = ['knife', 'gloves', 'rifle', 'sniper', 'pistol', 'smg', 'heavy', 'equip'].includes(b.cat) ? b.cat : 'rifle';
    const img = /^uploads\/[\w.-]+\.(webp|png|jpg|gif)$/.test(b.img) ? b.img : bad('Загрузите картинку скина');
    const vars = (Array.isArray(b.vars) ? b.vars : []).map((v: any) => ({wear: String(v.wear), st: !!v.st, price: Math.round(num(v.price) * 100) / 100}))
      .filter((v: any) => WEARS.some((w) => w.k === v.wear) && v.price > 0);
    if (!vars.length) bad('Добавьте хотя бы один износ с ценой');
    const base = 'x-' + (weapon + '-' + name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) + '-' + token(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    if (BASE[base]) bad('Такой скин уже есть');
    const wk = vars.map((v: any) => v.wear);
    const fmin = Math.min(...wk.map((k: string) => WEARS.find((w) => w.k === k)!.min)), fmax = Math.max(...wk.map((k: string) => WEARS.find((w) => w.k === k)!.max));
    await tx(async (c) => {
      await c.query('insert into skin_bases(id, weapon, name, rarity, cat, min_float, max_float, custom, img) values ($1,$2,$3,$4,$5,$6,$7,true,$8)', [base, weapon, name, rarity, cat, fmin, fmax, img]);
      for (const v of vars) await c.query('insert into skins(id, base_id, wear, stattrak, price) values ($1, $2, $3, $4, $5) on conflict do nothing', [`${base}.${v.wear}${v.st ? 's' : ''}`, base, v.wear, v.st, v.price]);
    });
    await refreshCatalog();
    audit(req, 'skin+', {base, weapon, name});
    res.json({base, vars: vars.map((v: any) => `${base}.${v.wear}${v.st ? 's' : ''}`)});
  });
  r.delete('/admin/skins/:base', async (req, res) => {
    const base = String(req.params.base);
    const b = await one(pool, 'select custom from skin_bases where id = $1', [base]);
    if (!b?.custom) bad('Удалять можно только свои скины');
    const used = await one(pool, "select 1 from items i join skins s on s.id = i.skin_id where s.base_id = $1 limit 1", [base]);
    if (used) bad('Скин уже есть у игроков — удалить нельзя (можно убрать из кейсов)');
    await tx(async (c) => {
      await c.query("delete from case_items where item_id like $1", [base + '.%']);
      await c.query('delete from skins where base_id = $1', [base]);
      await c.query('delete from skin_bases where id = $1', [base]);
    });
    await refreshCatalog();
    audit(req, 'skin-', {base});
    res.json({ok: true});
  });

  /* ---------------- цены скинов: автообновление со Skinport ---------------- */
  r.get('/admin/prices', async (_req, res) => {
    const runs = (await q('select id, started_at, finished_at, source, ok, fetched, matched, changed, skipped, official, error from price_syncs order by id desc limit 15')).rows;
    const last = await one(pool, 'select id, report from price_syncs where ok order by id desc limit 1');
    const st = await priceSyncState();
    const h = syncHours();
    res.json({hours: h, maxJump: Math.max(1.5, Number(process.env.PRICE_MAX_JUMP) || 4), running: priceSyncRunning(), okAt: st.okAt,
      next: h ? Math.max(Date.now(), st.okAt + h * 3600_000) : 0, report: last?.report || null, reportId: last?.id || 0,
      runs: runs.map((x) => ({id: x.id, at: ms(x.started_at), ms: x.finished_at ? ms(x.finished_at) - ms(x.started_at) : 0, source: x.source, ok: x.ok, fetched: x.fetched,
        matched: x.matched, changed: x.changed, skipped: x.skipped, official: x.official, error: x.error}))});
  });
  r.post('/admin/prices/sync', async (req, res) => {
    if (priceSyncRunning()) bad('Обновление цен уже идёт', 409);
    const force = req.body?.force === true;
    const x = await syncPrices('admin', {force});
    audit(req, 'prices', {ok: x.ok, changed: x.changed, skipped: x.skipped, official: x.official, force});
    if (!x.ok) bad(x.error || 'Не удалось обновить цены', 502);
    res.json(x);
  });

  /* ---------------- резервные копии базы ---------------- */
  const fileOf = (n: unknown) => { try { return backupPath(String(n)); } catch (e: any) { return bad(e.message); } };
  const wrap = async <T,>(fn: () => Promise<T>, status = 409) => { try { return await fn(); } catch (e: any) { return bad(String(e?.message || e), status); } };
  r.get('/admin/backups', async (_req, res) => {
    const log = (await q('select * from backup_log order by id desc limit 25')).rows;
    res.json({...backupCfg(), busy: backupBusy(), files: listBackups(),
      log: log.map((l) => ({id: l.id, at: ms(l.created_at), kind: l.kind, source: l.source, name: l.name, size: +l.size, rows: l.rows, files: l.files, ms: l.ms, ok: l.ok, error: l.error, offsite: l.offsite}))});
  });
  r.post('/admin/backups', async (req, res) => {
    const b = await wrap(() => createBackup('admin'));
    audit(req, 'backup+', {name: b.name, size: b.size});
    res.json(b);
  });
  r.get('/admin/backups/:name', (req, res) => {
    const p = fileOf(req.params.name);
    if (!fs.existsSync(p)) bad('Файл не найден', 404);
    audit(req, 'backup↓', {name: req.params.name});
    res.download(p, String(req.params.name));
  });
  r.delete('/admin/backups/:name', async (req, res) => {
    const p = fileOf(req.params.name);
    if (!fs.existsSync(p)) bad('Файл не найден', 404);
    fs.rmSync(p, {force: true});
    audit(req, 'backup-', {name: req.params.name});
    res.json({ok: true});
  });
  // загрузка файла копии (тело запроса — сам файл): сохраняем, полностью проверяем, потом его можно восстановить
  r.post('/admin/backups/upload', async (req, res) => {
    if (backupBusy()) bad('Копия уже создаётся или идёт восстановление', 409);
    const max = (Number(process.env.BACKUP_MAX_MB) || 300) * 1024 * 1024;
    fs.mkdirSync(BACKUP_DIR, {recursive: true});
    const tmp = path.join(BACKUP_DIR, `upload-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.part`);
    try {
      await new Promise<void>((ok, fail) => {
        let n = 0;
        const out = fs.createWriteStream(tmp);
        req.on('data', (ch: Buffer) => { n += ch.length; if (n > max) { req.destroy(); out.destroy(); fail(new Error(`Файл больше ${Math.round(max / 1048576)} МБ`)); } });
        req.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => ok());
        req.pipe(out);
      });
      const head = Buffer.alloc(4);
      const fd = fs.openSync(tmp, 'r'); fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
      const enc = head.toString('latin1') === 'KBK1';
      const chk = await verifyBackup(tmp, str(req.get('x-backup-password'), 200) || undefined);
      const name = `kontra-${new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+/, '')}-upload.json.gz${enc ? '.enc' : ''}`;
      fs.renameSync(tmp, path.join(BACKUP_DIR, name));
      audit(req, 'backup↑', {name, rows: chk.rows});
      res.json({name, check: chk});
    } catch (e: any) {
      fs.rmSync(tmp, {force: true});
      bad(String(e?.message || e));
    }
  });
  r.post('/admin/backups/:name/restore', async (req, res) => {
    if (str(req.body?.confirm, 40).trim().toUpperCase() !== 'ВОССТАНОВИТЬ') bad('Для подтверждения введите слово ВОССТАНОВИТЬ');
    const p = fileOf(req.params.name);
    if (!fs.existsSync(p)) bad('Файл не найден', 404);
    const admin = req.uid;
    const x = await wrap(() => restoreBackup(p, {pass: str(req.body?.password, 200) || undefined, source: 'admin'}));
    // настройки и каталог — из восстановленной базы; все сессии сброшены, войти нужно заново
    await loadCfg();
    await refreshCatalog();
    pushCfg();
    await q('insert into admin_log(admin_id, action, data) select $1, $2, $3 where exists (select 1 from users where id = $1)', [admin, 'restore', JSON.stringify({name: req.params.name, rows: x.rows, safety: x.safety})]).catch(() => {});
    res.json(x);
  });

  r.get('/admin/tickets', async (_req, res) => {
    const rows = (await q('select t.*, u.name, u.avatar from tickets t join users u on u.id = t.user_id order by (t.status = \'open\') desc, t.created_at desc limit 200')).rows;
    res.json({list: rows.map((t) => ({id: t.id, topic: t.topic, body: t.body, status: t.status, reply: t.reply || '', at: ms(t.created_at), user: {id: 'u' + t.user_id, name: t.name, avatar: t.avatar}}))});
  });
  r.post('/admin/tickets/:id', async (req, res) => {
    const reply = req.body?.reply !== undefined ? str(req.body.reply, 4000).trim() : null;
    const st = reply ? 'answered' : req.body?.status === 'open' ? 'open' : 'closed';
    const t = reply
      ? (await q('update tickets set status = $2, reply = $3, replied_at = now() where id = $1 returning user_id', [req.params.id, st, reply])).rows[0]
      : (await q('update tickets set status = $2 where id = $1 returning user_id', [req.params.id, st])).rows[0];
    if (!t) bad('Тикет не найден', 404);
    audit(req, 'ticket', {id: req.params.id, status: st});
    pushMe(t.user_id).catch(() => {});
    res.json({ok: true});
  });
  return r;
}
export {lockUser};
