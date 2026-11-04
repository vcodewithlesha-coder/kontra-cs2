import {BASE, CASE, CaseDef, Risk, SKIN, WEAR} from '../data/catalog';

/* ============================================================================
   Экономика кейсов (зеркало scripts/build_catalog.py)
   • Тематические кейсы: шансы подбираются так, чтобы матожидание = RTP × цена,
     а суммарный шанс «окупа» (предмет ≥ цены кейса) ≈ целевому для уровня риска.
     Внутри групп «минус» и «окуп» — степенной закон: дороже → реже.
   • Официальные кейсы CS2: реальные шансы игры (79,92 / 15,98 / 3,2 / 0,64 / 0,26 %),
     износ — по пересечению диапазона float, StatTrak™ — 10 %. Цена = EV / RTP.
   • Золотая пломба: доля бюджета RTP (по умолчанию 4 %) → шанс = доля × RTP × цена / EV контейнера.
   ========================================================================== */

export const PROFIT: Record<Risk, number> = {low: 0.4, mid: 0.28, high: 0.16, fifty: 0.48};
export const OFF_TP = {milspec: 0.7992, restricted: 0.1598, classified: 0.032, covert: 0.0064, rare: 0.0026};
export const SEAL_SHARE = 0.04;

const plaw = (prices: number[], k: number) => {
  const p0 = Math.min(...prices);
  const ws = prices.map((p) => Math.pow(p / p0, -k));
  const t = ws.reduce((a, b) => a + b, 0);
  return ws.map((w) => w / t);
};
const evOf = (prices: number[], ch: number[]) => prices.reduce((a, p, i) => a + p * ch[i], 0);
const bisect = (prices: number[], target: number, lo: number, hi: number) => {
  let ch = plaw(prices, 1);
  for (let i = 0; i < 80; i++) {
    const k = (lo + hi) / 2;
    ch = plaw(prices, k);
    if (evOf(prices, ch) > target) lo = k; else hi = k;
  }
  return ch;
};

/** Шансы для списка цен. С cp и P — двухгрупповой режим (минус/окуп), иначе один степенной закон. */
export function solve(prices: number[], target: number, cp?: number, P?: number): number[] {
  if (!cp || !P) return bisect(prices, target, -4, 16);
  const W: number[] = [], L: number[] = [];
  prices.forEach((p, i) => (p >= cp ? W : L).push(i));
  if (!W.length || !L.length) return bisect(prices, target, -4, 16);
  const pw = W.map((i) => prices[i]), pl = L.map((i) => prices[i]);
  const comb = (chL: number[], chW: number[], PP: number) => {
    const out = new Array(prices.length).fill(0);
    L.forEach((i, j) => (out[i] = (1 - PP) * chL[j]));
    W.forEach((i, j) => (out[i] = PP * chW[j]));
    return out;
  };
  const wMin = evOf(pw, plaw(pw, 16)), wMax = evOf(pw, plaw(pw, 0));
  for (const kL of [1.1, 0.7, 1.5, 0.3, 2, 0, 3]) {
    const chL = plaw(pl, kL);
    const need = (target - (1 - P) * evOf(pl, chL)) / P;
    if (need >= wMin && need <= wMax) return comb(chL, bisect(pw, need, 0, 16), P);
  }
  const chL = plaw(pl, 1.1), chW = plaw(pw, 1.3);
  const eL = evOf(pl, chL), eW = evOf(pw, chW);
  if (eW > eL) {
    const PP = (target - eL) / (eW - eL);
    if (PP >= 0.01 && PP <= 0.97) return comb(chL, chW, PP);
  }
  return bisect(prices, target, -4, 16);
}

/** Реальные шансы официального кейса CS2 по вариантам */
export function officialOdds(c: CaseDef) {
  const g = c.off!;
  const tiers = Object.keys(g) as (keyof typeof OFF_TP)[];
  const total = tiers.reduce((a, t) => a + (g[t]?.length ? OFF_TP[t] : 0), 0);
  const out: [string, number][] = [];
  for (const t of tiers) {
    const ids = (g[t] || []).filter((b) => BASE[b]);
    if (!ids.length) continue;
    const pb = OFF_TP[t] / total / ids.length;
    for (const b of ids) {
      const base = BASE[b];
      const hasSt = base.cat !== 'gloves' && base.vars.some((v) => SKIN[v].st);
      const parts = base.vars.map((v) => {
        const s = SKIN[v];
        const w = WEAR[s.wear];
        const wp = s.wear === 'VN' ? 1 : Math.max(0, Math.min(w.max, base.maxF) - Math.max(w.min, base.minF)) / Math.max(1e-6, base.maxF - base.minF);
        return [v, wp * (hasSt ? (s.st ? 0.1 : 0.9) : 1)] as [string, number];
      });
      const s = parts.reduce((a, x) => a + x[1], 0) || 1;
      for (const [v, q] of parts) if (q > 0) out.push([v, (pb * q) / s]);
    }
  }
  out.sort((a, b) => SKIN[b[0]].price - SKIN[a[0]].price);
  return {ids: out.map((x) => x[0]), ch: out.map((x) => x[1])};
}

export const goldEv = () => CASE.gold?.ev ?? 28000;
/** Эффективный RTP кейса: базовый RTP кейса + сдвиг из админки (ползунок «RTP» по умолчанию 90%) */
export const effRtp = (c: CaseDef, adminRtp: number) => Math.min(1, Math.max(0.5, (c.rtp ?? 0.9) + (adminRtp - 0.9)));
export const sealChance = (c: CaseDef, price: number, adminRtp: number, share = SEAL_SHARE) =>
  c.id === 'daily' || c.id === 'gold' || !price || share <= 0 ? 0 : Math.min(0.25, (share * effRtp(c, adminRtp) * price) / goldEv());

export type Odds = {ids: string[]; ch: number[]; pSeal: number; ev: number; rtp: number; profit: number; maxX: number; minX: number};
const cache = new Map<string, Odds>();
/** Сбросить кэш шансов (после изменения каталога или цен) */
export const resetOdds = () => { cache.clear(); };
/** Шансы предметов кейса (ch — при условии, что пломба не выпала) + статистика */
export function caseOdds(c: CaseDef, price: number, adminRtp: number, share = SEAL_SHARE): Odds {
  const key = c.id + ':' + price + ':' + adminRtp + ':' + share;
  const hit = cache.get(key);
  if (hit) return hit;
  const pSeal = sealChance(c, price, adminRtp, share);
  let ids: string[], ch: number[];
  if (c.off) ({ids, ch} = officialOdds(c));
  else {
    ids = [...c.items].sort((a, b) => SKIN[b].price - SKIN[a].price);
    const prices = ids.map((i) => SKIN[i].price);
    if (c.ev) ch = solve(prices, c.ev);
    else {
      const rtp = effRtp(c, adminRtp);
      const target = Math.max(Math.min(...prices) * 1.02, ((1 - share) * rtp * price) / (1 - pSeal));
      ch = solve(prices, target, price, PROFIT[c.risk || 'mid']);
    }
  }
  const ref = price || (c.id === 'daily' ? 10 : c.ev || 1);
  const itemsEv = ids.reduce((a, id, i) => a + ch[i] * SKIN[id].price, 0);
  const ev = itemsEv * (1 - pSeal) + pSeal * goldEv();
  const profit = ids.reduce((a, id, i) => a + (SKIN[id].price >= ref ? ch[i] : 0), 0) * (1 - pSeal) + pSeal;
  const prices = ids.map((i) => SKIN[i].price);
  const r: Odds = {ids, ch, pSeal, ev, rtp: price ? ev / price : 0, profit, maxX: Math.max(...prices) / ref, minX: Math.min(...prices) / ref};
  cache.set(key, r);
  return r;
}
export const pickByRoll = (ids: string[], ch: number[], roll: number) => {
  let acc = 0;
  for (let i = 0; i < ids.length; i++) {
    acc += ch[i];
    if (roll < acc) return ids[i];
  }
  return ids[ids.length - 1];
};
/** Случайный дроп без пломбы (батлы, лента): весь RTP уходит в предметы */
export const randomByOdds = (caseId: string, price: number, rtp: number, r = Math.random()) => {
  const o = caseOdds(CASE[caseId], price, rtp, 0);
  return pickByRoll(o.ids, o.ch, r);
};

/** Группы для витрины официального кейса: базовые скины с суммарным шансом + общий «★ Редкий особый предмет» */
export type OffTile = {base: string; rep: string; chance: number; min: number; max: number; rare?: boolean};
export function officialTiles(c: CaseDef, o: Odds) {
  const by = new Map<string, OffTile>();
  const rare = new Set(c.off?.rare || []);
  o.ids.forEach((id, i) => {
    const s = SKIN[id];
    const t = by.get(s.base) || {base: s.base, rep: id, chance: 0, min: Infinity, max: 0, rare: rare.has(s.base)};
    t.chance += o.ch[i];
    t.min = Math.min(t.min, s.price);
    t.max = Math.max(t.max, s.price);
    if (!s.st && (SKIN[t.rep].st || s.wear === 'FT' || s.wear === 'VN')) t.rep = id;
    by.set(s.base, t);
  });
  const tiles = [...by.values()];
  const reg = tiles.filter((t) => !t.rare).sort((a, b) => b.max - a.max);
  const rr = tiles.filter((t) => t.rare).sort((a, b) => b.max - a.max);
  return {reg, rare: rr, rareChance: rr.reduce((a, t) => a + t.chance, 0)};
}

/** «Значимость» дропа: множитель к цене кейса (для дейли — к условной цене 10 ₽) */
export const multOf = (skin: string, caseId: string, price: number) => SKIN[skin].price / (price || (caseId === 'daily' ? 10 : CASE[caseId]?.ev || 1));
