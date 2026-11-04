import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {ROOT, one, pool, q, tx} from './db';

/* Каталог живёт в PostgreSQL (skin_bases / skins / cases / case_items).
   server/seed/catalog.json — источник от scripts/build_catalog.py: при изменении файла
   сервер сам обновляет таблицы (upsert), не трогая ручные цены, скрытие и остаток тиража. */
const WK = ['FN', 'MW', 'FT', 'WW', 'BS', 'VN'];
const SEED = path.join(ROOT, 'server', 'seed', 'catalog.json');

export async function seedCatalog() {
  const buf = fs.readFileSync(SEED);
  const hash = crypto.createHash('sha1').update(buf).digest('hex');
  const cur = await one(pool, "select value from settings where key = 'catalog_hash'").catch(() => undefined);
  const cnt = (await q('select count(*)::int n from skins')).rows[0].n;
  if (cur?.value === hash && cnt > 0) return;
  const R = JSON.parse(buf.toString('utf8'));
  const t0 = Date.now();
  await tx(async (c) => {
    // базовые скины и варианты — пачками через unnest
    const B = R.skins as any[];
    await c.query(
      `insert into skin_bases(id, weapon, name, rarity, cat, min_float, max_float, hue)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::float8[], $7::float8[], $8::text[])
       on conflict (id) do update set weapon = excluded.weapon, name = excluded.name, rarity = excluded.rarity, cat = excluded.cat,
         min_float = excluded.min_float, max_float = excluded.max_float, hue = excluded.hue`,
      [B.map((s) => s.i), B.map((s) => s.w), B.map((s) => s.n), B.map((s) => s.r), B.map((s) => s.c), B.map((s) => s.f[0]), B.map((s) => s.f[1]), B.map((s) => s.h ?? null)],
    );
    const ids: string[] = [], bases: string[] = [], wears: string[] = [], sts: boolean[] = [], prices: number[] = [];
    for (const s of B) for (const [w, st, p] of s.v) { ids.push(`${s.i}.${WK[w]}${st ? 's' : ''}`); bases.push(s.i); wears.push(WK[w]); sts.push(!!st); prices.push(p); }
    await c.query(
      `insert into skins(id, base_id, wear, stattrak, price)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::bool[], $5::numeric[])
       on conflict (id) do update set price = excluded.price, updated_at = now() where skins.price <> excluded.price`,
      [ids, bases, wears, sts, prices],
    );
    let sort = 0;
    for (const k of R.cases as any[]) {
      await c.query(
        `insert into cases(id, name, price, cat, accent, badge, descr, art, ev, rtp, risk, year, limit_total, limit_left, sort)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         on conflict (id) do update set name = excluded.name, price = excluded.price, cat = excluded.cat, accent = excluded.accent, badge = excluded.badge,
           descr = excluded.descr, art = excluded.art, ev = excluded.ev, rtp = excluded.rtp, risk = excluded.risk, year = excluded.year,
           limit_total = excluded.limit_total, limit_left = coalesce(cases.limit_left, excluded.limit_left), sort = excluded.sort`,
        [k.id, k.name, k.price, k.cat, k.accent ?? null, k.badge ?? null, k.desc ?? '', k.art ?? null, k.ev ?? null, k.rtp ?? null, k.risk ?? null, k.year ?? null,
          k.limit ?? null, k.limit != null ? Math.min(k.limit, 137) : null, sort++],
      );
      await c.query('delete from case_items where case_id = $1', [k.id]);
      const it: [string, string | null][] = k.off ? Object.entries(k.off as Record<string, string[]>).flatMap(([t, l]) => l.map((b) => [b, t] as [string, string])) : (k.items as string[]).map((v) => [v, null]);
      if (it.length) await c.query('insert into case_items(case_id, pos, item_id, tier) select $1, * from unnest($2::int[], $3::text[], $4::text[])', [k.id, it.map((_, i) => i), it.map((x) => x[0]), it.map((x) => x[1])]);
    }
    await c.query("insert into settings(key, value) values ('catalog_hash', $1), ('catalog_updated', $2) on conflict (key) do update set value = excluded.value",
      [JSON.stringify(hash), JSON.stringify(R.updated || new Date().toISOString().slice(0, 10))]);
    // цены из файла каталога старее рыночных — автообновление цен подтянет свежие при ближайшей проверке
    await c.query("insert into settings(key, value) values ('prices_stale', 'true') on conflict (key) do update set value = excluded.value");
  });
  console.log(`[db] каталог импортирован: ${R.skins.length} скинов, ${R.cases.length} кейсов (${Date.now() - t0} мс)`);
}

/** Каталог из БД в компактном формате клиента (тот же, что читает src/data/catalog.ts) */
export async function loadCatalog() {
  const [bases, skins, cases, items, upd] = await Promise.all([
    q('select * from skin_bases order by custom, id'),
    q('select id, base_id, wear, stattrak, coalesce(price_override, price) price from skins'),
    q('select * from cases order by sort, id'),
    q('select case_id, item_id, tier from case_items order by case_id, pos'),
    one(pool, "select value from settings where key = 'catalog_updated'"),
  ]);
  const vars = new Map<string, [number, number, number][]>();
  for (const s of skins.rows) {
    const l = vars.get(s.base_id) || [];
    l.push([WK.indexOf(s.wear), s.stattrak ? 1 : 0, s.price]);
    vars.set(s.base_id, l);
  }
  const ci = new Map<string, {items: string[]; off: Record<string, string[]>}>();
  for (const r of items.rows) {
    const e = ci.get(r.case_id) || {items: [], off: {}};
    if (r.tier) (e.off[r.tier] ||= []).push(r.item_id); else e.items.push(r.item_id);
    ci.set(r.case_id, e);
  }
  const strip = (o: any) => { for (const k in o) if (o[k] === null || o[k] === undefined) delete o[k]; return o; };
  return {
    updated: upd?.value || '',
    skins: bases.rows.filter((b) => vars.has(b.id)).map((b) => strip({i: b.id, w: b.weapon, n: b.name, r: b.rarity, c: b.cat, f: [b.min_float, b.max_float], v: vars.get(b.id)!.sort((a, b) => a[0] - b[0] || a[1] - b[1]), h: b.hue, m: b.img, x: b.custom ? 1 : null})),
    cases: cases.rows.map((c) => {
      const e = ci.get(c.id) || {items: [], off: {}};
      const off = Object.keys(e.off).length ? e.off : undefined;
      return strip({id: c.id, name: c.name, price: c.price, cat: c.cat, accent: c.accent, badge: c.badge, desc: c.descr, art: c.art, ev: c.ev, rtp: c.rtp, risk: c.risk, year: c.year, limit: c.limit_total, custom: c.custom || null,
        ...(off ? {off} : {items: e.items})});
    }),
  };
}
