import fs from 'node:fs';
import {one, pool, q, tx} from './db';
import {loadCatalog} from './catalog';
import {refreshCatalog} from './catalogLive';
import {cfg, priceOf} from './core';
import {applyCatalog, CASES, SKIN, fullName} from '../src/data/catalog';
import {caseOdds, effRtp, officialOdds, resetOdds, SEAL_SHARE} from '../src/lib/chances';

/* ============================================================================
   Автообновление цен скинов (Skinport, рубли)
   • Каждые PRICE_SYNC_HOURS часов (по умолчанию 6; 0 — выключено) сервер скачивает цены Skinport
     и обновляет skins.price. Ручные цены из админки (price_override) не трогаются.
   • Защита от мусора: если Skinport ответил пустотой/ошибкой или совпало слишком мало скинов — ничего не меняем;
     скачок цены больше чем в PRICE_MAX_JUMP раз (по умолчанию 4) — пропускаем как выброс (можно принять вручную из админки).
   • После обновления: цены официальных кейсов CS2 пересчитываются (= матожидание / RTP, как в build_catalog.py),
     шансы тематических кейсов подстраиваются сами (держат RTP), проверка экономики — в отчёте, клиенты получают новый каталог.
   ========================================================================== */

const SKINPORT = 'https://api.skinport.com/v1/items?app_id=730&currency=RUB&tradable=0';
const WK = ['FN', 'MW', 'FT', 'WW', 'BS', 'VN'];
const WEAR_EN: Record<string, string> = {FN: 'Factory New', MW: 'Minimal Wear', FT: 'Field-Tested', WW: 'Well-Worn', BS: 'Battle-Scarred'};
const PHASE_EN: Record<string, string> = {'Фаза 1': 'Phase 1', 'Фаза 2': 'Phase 2', 'Фаза 3': 'Phase 3', 'Фаза 4': 'Phase 4', Ruby: 'Ruby', Sapphire: 'Sapphire', 'Black Pearl': 'Black Pearl', Emerald: 'Emerald'};
const LOCK = 730_001; // pg_advisory_lock: одновременно обновляет цены только один процесс

export const syncHours = () => { const h = Number(process.env.PRICE_SYNC_HOURS ?? 6); return Number.isFinite(h) && h > 0 ? h : 0; };
const maxJump = () => Math.max(1.5, Number(process.env.PRICE_MAX_JUMP) || 4);

/** Имя предмета на маркете (market_hash_name) и фаза Doppler — так же, как их собирает scripts/build_catalog.py */
export function marketKey(weapon: string, name: string, wear: string, st: boolean) {
  const star = weapon.startsWith('★ ');
  const parts = name.split(' · ');
  let phase = '';
  if (parts.length > 1 && PHASE_EN[parts[parts.length - 1]]) phase = PHASE_EN[parts.pop()!];
  let full = wear === 'VN' ? weapon : `${weapon} | ${parts.join(' · ')}`;
  if (st) full = star ? full.replace('★ ', '★ StatTrak™ ') : 'StatTrak™ ' + full;
  if (wear !== 'VN') full += ` (${WEAR_EN[wear]})`;
  return full + '|' + phase;
}

/** Цена как в сборке каталога: рекомендованная → минимальная → медиана */
const pickPrice = (x: any) => { const v = Number(x?.suggested_price || x?.min_price || x?.median_price); return v > 0 ? v : 0; };

async function fetchSkinport(file?: string): Promise<any[]> {
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 60_000);
  try {
    // Skinport отдаёт этот список только со сжатием brotli
    const r = await fetch(SKINPORT, {headers: {'accept-encoding': 'br', 'user-agent': 'kontra-price-sync/1.0'}, signal: ctl.signal});
    if (!r.ok) throw new Error(`Skinport ответил ${r.status}${r.status === 429 ? ' (слишком часто — лимит 8 запросов за 5 минут)' : ''}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Красивая цена кейса — как nice() в build_catalog.py */
export function nicePrice(x: number) {
  if (x < 20) return Math.max(1, Math.round(x));
  if (x < 100) return Math.round(x / 5) * 5 - 1;
  if (x < 1000) return Math.round(x / 10) * 10 - 1;
  return Math.round(x / 100) * 100 - 10;
}

export type Mover = {id: string; name: string; from: number; to: number};
export type SyncReport = {up: Mover[]; down: Mover[]; outliers: Mover[]; official: {id: string; name: string; from: number; to: number}[];
  economy: {id: string; name: string; rtp: number; want: number}[]; missing: number; total: number};
export type SyncResult = {id: number; ok: boolean; fetched: number; matched: number; changed: number; skipped: number; official: number; ms: number; error?: string; report: SyncReport};

let running = false;
export const priceSyncRunning = () => running;

/** Одно обновление цен. force — принять и выбросы (скачки больше лимита). file — взять ответ Skinport из файла (тесты, офлайн) */
export async function syncPrices(source: 'auto' | 'admin' | 'cli', o: {force?: boolean; file?: string} = {}): Promise<SyncResult> {
  if (running) throw new Error('Обновление цен уже идёт');
  running = true;
  const lockC = await pool.connect();
  const t0 = Date.now();
  const run = (await q('insert into price_syncs(source) values ($1) returning id', [source])).rows[0].id as number;
  const res: SyncResult = {id: run, ok: false, fetched: 0, matched: 0, changed: 0, skipped: 0, official: 0, ms: 0,
    report: {up: [], down: [], outliers: [], official: [], economy: [], missing: 0, total: 0}};
  try {
    const got = (await lockC.query('select pg_try_advisory_lock($1) ok', [LOCK])).rows[0].ok;
    if (!got) throw new Error('Обновление цен уже идёт в другом процессе');
    const list = await fetchSkinport(o.file || process.env.PRICE_SOURCE_FILE || undefined);
    if (!Array.isArray(list)) throw new Error('Skinport вернул не список предметов');
    res.fetched = list.length;
    const market = new Map<string, number>();
    for (const x of list) { const p = pickPrice(x); if (p && x?.market_hash_name) market.set(x.market_hash_name + '|' + (x.version || ''), p); }

    const rows = (await q(`select s.id, s.wear, s.stattrak, s.price, b.weapon, b.name from skins s join skin_bases b on b.id = s.base_id where not b.custom`)).rows;
    res.report.total = rows.length;
    const ids: string[] = [], prices: number[] = [], movers: Mover[] = [];
    const lim = maxJump();
    for (const s of rows) {
      const np = market.get(marketKey(s.weapon, s.name, s.wear, s.stattrak));
      if (!np) { res.report.missing++; continue; }
      res.matched++;
      const to = Math.round(np * 100) / 100, from = +s.price;
      if (Math.abs(to - from) < Math.max(0.01, from * 0.002)) continue; // шум меньше 0,2% не пишем
      const m: Mover = {id: s.id, name: SKIN[s.id] ? `${fullName(SKIN[s.id])} (${s.wear})` : s.id, from, to};
      const ratio = to / Math.max(0.01, from);
      if (!o.force && (ratio > lim || ratio < 1 / lim)) { res.skipped++; if (res.report.outliers.length < 40) res.report.outliers.push(m); continue; }
      ids.push(s.id); prices.push(to); movers.push(m);
    }
    // ответ подозрительный (сломался API, вернулась заглушка) — лучше старые цены, чем мусор
    if (list.length < 3000 || res.matched < rows.length * 0.6) throw new Error(`Слишком мало совпадений: ${res.matched} из ${rows.length} (от Skinport пришло ${list.length}). Цены не тронуты`);

    if (ids.length) {
      await tx(async (c) => {
        await c.query(`update skins s set price = u.p, updated_at = now() from unnest($1::text[], $2::numeric[]) u(id, p) where s.id = u.id`, [ids, prices]);
        await c.query("insert into settings(key, value) values ('catalog_updated', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(new Date().toISOString().slice(0, 10))]);
      });
    }
    res.changed = ids.length;
    await q("delete from settings where key = 'prices_stale'");
    const big = movers.filter((m) => m.from >= 10);
    res.report.up = [...big].sort((a, b) => b.to / b.from - a.to / a.from).slice(0, 12).filter((m) => m.to > m.from);
    res.report.down = [...big].sort((a, b) => a.to / a.from - b.to / b.from).slice(0, 12).filter((m) => m.to < m.from);

    // новый каталог в память (без рассылки), затем цены официальных кейсов = матожидание / (RTP × (1 − доля пломбы))
    const R = await loadCatalog();
    (globalThis as any).__KONTRA_CAT__ = R;
    applyCatalog(R);
    resetOdds();
    const offIds: string[] = [], offPrices: number[] = [];
    for (const c of CASES) {
      if (!c.off) continue;
      const {ids: vs, ch} = officialOdds(c);
      const ev = vs.reduce((a, v, i) => a + (SKIN[v]?.price || 0) * ch[i], 0);
      if (!(ev > 0)) continue;
      const to = nicePrice(ev / ((c.rtp ?? 0.9) * (1 - SEAL_SHARE)));
      if (to !== c.price) { offIds.push(c.id); offPrices.push(to); res.report.official.push({id: c.id, name: c.name, from: c.price, to}); }
    }
    if (offIds.length) await q('update cases c set price = u.p from unnest($1::text[], $2::numeric[]) u(id, p) where c.id = u.id', [offIds, offPrices]);
    res.official = offIds.length;
    await refreshCatalog(); // всем клиентам — сигнал перезагрузить каталог

    // проверка экономики: фактический RTP каждого кейса после смены цен
    for (const c of CASES) {
      if (c.id === 'daily' || c.id === 'gold' || cfg.hidden[c.id]) continue;
      const price = priceOf(c.id);
      if (!price) continue;
      const od = caseOdds(c, price, cfg.rtp, cfg.seal);
      const want = effRtp(c, cfg.rtp);
      if (Math.abs(od.rtp / want - 1) > 0.03) res.report.economy.push({id: c.id, name: c.name, rtp: Math.round(od.rtp * 1000) / 1000, want: Math.round(want * 1000) / 1000});
    }
    res.ok = true;
  } catch (e: any) {
    res.error = String(e?.name === 'AbortError' ? 'Skinport не ответил за 60 секунд' : e?.message || e).slice(0, 500);
  } finally {
    res.ms = Date.now() - t0;
    await q(`update price_syncs set finished_at = now(), ok = $2, fetched = $3, matched = $4, changed = $5, skipped = $6, official = $7, error = $8, report = $9 where id = $1`,
      [run, res.ok, res.fetched, res.matched, res.changed, res.skipped, res.official, res.error ?? null, JSON.stringify(res.report)]).catch(() => {});
    await lockC.query('select pg_advisory_unlock($1)', [LOCK]).catch(() => {});
    lockC.release();
    running = false;
  }
  console.log(res.ok ? `[prices] обновлено ${res.changed} цен из ${res.matched} (выбросов ${res.skipped}, офиц. кейсов ${res.official}) за ${res.ms} мс` : `[prices] ошибка: ${res.error}`);
  return res;
}

/** Когда был последний удачный запуск и последняя попытка */
export async function priceSyncState() {
  const last = await one(pool, "select max(finished_at) filter (where ok) ok_at, max(started_at) tried_at, (select value from settings where key = 'prices_stale') stale from price_syncs");
  return {okAt: last?.ok_at ? new Date(last.ok_at).getTime() : 0, triedAt: last?.tried_at ? new Date(last.tried_at).getTime() : 0, stale: last?.stale === true};
}

/** Планировщик: раз в 10 минут проверяет, не пора ли обновить цены. Ошибка — следующая попытка через час */
export function startPriceSync() {
  const h = syncHours();
  if (!h) { console.log('[prices] автообновление цен выключено (PRICE_SYNC_HOURS=0)'); return; }
  const check = async () => {
    try {
      const s = await priceSyncState();
      const now = Date.now();
      // пора по расписанию или каталог только что перезалит из файла (цены в нём старые)
      if ((s.stale || now - s.okAt >= h * 3600_000) && now - s.triedAt >= (s.stale ? 10 * 60_000 : Math.min(h, 1) * 3600_000)) await syncPrices('auto');
    } catch (e: any) { console.error('[prices]', e.message); }
  };
  setTimeout(check, Number(process.env.PRICE_SYNC_DELAY_MS ?? 90_000)).unref();
  setInterval(check, 10 * 60_000).unref();
  console.log(`[prices] автообновление цен Skinport: каждые ${h} ч`);
}
