
export type Rarity = 'consumer' | 'industrial' | 'milspec' | 'restricted' | 'classified' | 'covert' | 'gold' | 'contraband';
export type WearK = 'FN' | 'MW' | 'FT' | 'WW' | 'BS' | 'VN';
/** Вариант скина: конкретный износ (+ StatTrak™) со своей ценой. id = `${base}.${wear}${st ? 's' : ''}` */
export type Skin = {id: string; base: string; weapon: string; name: string; rarity: Rarity; price: number; cat: string; img: string; minF: number; maxF: number; st: boolean; wear: WearK; hue?: string};
export type Base = {id: string; weapon: string; name: string; rarity: Rarity; cat: string; img: string; minF: number; maxF: number; hue?: string; vars: string[]; custom?: boolean};
export type CaseCat = 'free' | 'cheap' | 'popular' | 'weapon' | 'color' | 'black' | 'official' | 'special';
export type Risk = 'low' | 'mid' | 'high' | 'fifty';
export type OffGroups = Partial<Record<'milspec' | 'restricted' | 'classified' | 'covert' | 'rare', string[]>>;
export type CaseDef = {id: string; name: string; price: number; cat: CaseCat; accent: string; badge: string | null; desc: string; items: string[]; art: string;
  ev?: number; limit?: number; rtp?: number; risk?: Risk; off?: OffGroups; year?: number; custom?: boolean};

export const WEARS: {k: WearK; label: string; short: string; min: number; max: number}[] = [
  {k: 'FN', label: 'Прямо с завода', short: 'FN', min: 0, max: 0.07},
  {k: 'MW', label: 'Немного поношенное', short: 'MW', min: 0.07, max: 0.15},
  {k: 'FT', label: 'После полевых испытаний', short: 'FT', min: 0.15, max: 0.38},
  {k: 'WW', label: 'Поношенное', short: 'WW', min: 0.38, max: 0.45},
  {k: 'BS', label: 'Закалённое в боях', short: 'BS', min: 0.45, max: 1},
  {k: 'VN', label: 'Без износа', short: '★', min: 0, max: 1},
];
export const WEAR: Record<WearK, (typeof WEARS)[number]> = Object.fromEntries(WEARS.map((w) => [w.k, w])) as any;
const WK = WEARS.map((w) => w.k);

/* Каталог приходит с сервера (GET /api/catalog → PostgreSQL) и кладётся в globalThis до импорта приложения:
   в браузере это делает main.tsx, на сервере — server/index.ts. Когда админ добавляет кейс или скин,
   applyCatalog() пересобирает те же самые массивы и словари «на месте» — все импорты видят новые данные без перезагрузки. */
type RawSkin = {i: string; w: string; n: string; r: Rarity; c: string; f: [number, number]; v: [number, number, number][]; h?: string; m?: string; x?: 1};
export let CATALOG_DATE = '';
export const BASES: Base[] = [];
export const BASE: Record<string, Base> = {};
export const SKINS: Skin[] = [];
export const SKIN: Record<string, Skin> = {};
/** Все варианты по возрастанию цены — для контрактов, апгрейда, маркета */
export const BY_PRICE: Skin[] = [];
export const CASES: CaseDef[] = [];
export const CASE: Record<string, CaseDef> = {};
/** В каких кейсах встречается базовый скин */
export const CASES_OF: Record<string, string[]> = {};
const clear = (o: Record<string, unknown>) => { for (const k in o) delete o[k]; };

export function applyCatalog(R: any) {
  if (!R) throw new Error('Каталог не загружен: globalThis.__KONTRA_CAT__ пуст');
  CATALOG_DATE = R.updated || '';
  BASES.length = 0; SKINS.length = 0; BY_PRICE.length = 0; CASES.length = 0;
  clear(BASE); clear(SKIN); clear(CASE); clear(CASES_OF);
  for (const s of R.skins as RawSkin[]) {
    const b: Base = {id: s.i, weapon: s.w, name: s.n, rarity: s.r, cat: s.c, img: s.m || `skins/${s.i}.webp`, minF: s.f[0], maxF: s.f[1], hue: s.h, vars: [], custom: !!s.x};
    for (const [w, st, p] of s.v) {
      const k = WK[w], wr = WEARS[w];
      const id = `${s.i}.${k}${st ? 's' : ''}`;
      const sk: Skin = {id, base: s.i, weapon: s.w, name: s.n, rarity: s.r, price: p, cat: s.c, img: b.img, hue: s.h, st: !!st, wear: k,
        minF: k === 'VN' ? b.minF : Math.max(b.minF, wr.min), maxF: k === 'VN' ? b.maxF : Math.min(b.maxF, wr.max)};
      SKINS.push(sk);
      SKIN[id] = sk;
      b.vars.push(id);
    }
    BASES.push(b);
    BASE[b.id] = b;
  }
  BY_PRICE.push(...[...SKINS].sort((a, b) => a.price - b.price));
  for (const c0 of R.cases as CaseDef[]) {
    const c = c0.off ? {...c0, items: Object.values(c0.off).flat().flatMap((b) => BASE[b]?.vars || [])} : {...c0, items: (c0.items || []).filter((v) => SKIN[v])};
    CASES.push(c);
    CASE[c.id] = c;
  }
  for (const c of CASES) {
    const seen = new Set<string>();
    for (const v of c.items) { const b = SKIN[v]?.base; if (b && !seen.has(b)) { seen.add(b); (CASES_OF[b] ||= []).push(c.id); } }
  }
}
applyCatalog((globalThis as any).__KONTRA_CAT__);

export const RARITY: Record<Rarity, {label: string; color: string; tier: number}> = {
  consumer: {label: 'Ширпотреб', color: '#B0C3D9', tier: 0},
  industrial: {label: 'Промышленное', color: '#5E98D9', tier: 1},
  milspec: {label: 'Армейское', color: '#4B69FF', tier: 2},
  restricted: {label: 'Запрещённое', color: '#8847FF', tier: 3},
  classified: {label: 'Засекреченное', color: '#D32CE6', tier: 4},
  covert: {label: 'Тайное', color: '#EB4B4B', tier: 5},
  contraband: {label: 'Контрабанда', color: '#FF8A00', tier: 6},
  gold: {label: '★ Особый', color: '#FFC233', tier: 7},
};

export const CAT_LABEL: Record<CaseCat, string> = {free: 'Бесплатно', cheap: 'Дёшево', popular: 'Хиты', weapon: 'По оружию', color: 'По цвету', black: 'Чёрный рынок', official: 'Кейсы CS2', special: 'Особые'};
export const SKIN_CAT: Record<string, string> = {knife: 'Ножи', gloves: 'Перчатки', rifle: 'Винтовки', sniper: 'Снайперские', pistol: 'Пистолеты', smg: 'ПП', heavy: 'Тяжёлое', equip: 'Снаряжение'};
export const RISK_LABEL: Record<Risk, string> = {low: 'Низкий', mid: 'Средний', high: 'Высокий', fifty: 'Низкий'};

export const wearOf = (f: number) => WEARS.find((w) => w.k !== 'VN' && f < w.max) || WEARS[4];
export const isTop = (r: Rarity) => r === 'covert' || r === 'gold' || r === 'contraband';
export const fullName = (s: Skin) => `${s.st ? 'StatTrak™ ' : ''}${s.weapon} | ${s.name}`;
export const wearName = (s: Skin) => (s.wear === 'VN' ? 'Без износа' : WEAR[s.wear].label);
export const variantOf = (base: string, wear: WearK, st = false) => SKIN[`${base}.${wear}${st ? 's' : ''}`];
export const caseImg = (id: string) => CASE[id]?.art ?? `cases/${id}.webp`;
export const asset = (p: string) => p;

/** Ближайшие по цене варианты (бинарный поиск по BY_PRICE) */
export function nearestByPrice(price: number, n = 3, filter?: (s: Skin) => boolean) {
  let lo = 0, hi = BY_PRICE.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (BY_PRICE[m].price < price) lo = m + 1; else hi = m; }
  const out: Skin[] = [];
  let a = lo - 1, b = lo;
  while (out.length < n && (a >= 0 || b < BY_PRICE.length)) {
    const da = a >= 0 ? price - BY_PRICE[a].price : Infinity, db = b < BY_PRICE.length ? BY_PRICE[b].price - price : Infinity;
    const s = da <= db ? BY_PRICE[a--] : BY_PRICE[b++];
    if (!filter || filter(s)) out.push(s);
  }
  return out;
}
