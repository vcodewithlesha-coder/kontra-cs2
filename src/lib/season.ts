/* Сезонный пропуск и ивенты: общие правила для сервера (выдача наград) и клиента (отображение) */

export type RewardKind = 'bal' | 'frame' | 'cover' | 'badge' | 'skin';
/** bal — ₽ на бонусный баланс (отыгрыш ×3), skin — случайный скин примерно указанной цены, остальное — косметика */
export type Reward = {k: RewardKind; v: string | number};
export type Tier = {xp: number; free?: Reward | null; prem?: Reward | null};
export type Season = {id: string; name: string; ends: string; price: number; tiers: Tier[]};

export type EventTheme = 'none' | 'winter' | 'halloween' | 'summer' | 'spring';
export type EventCfg = {theme: EventTheme; title: string; sub: string; ends: string; xpMul: number; cases: string[]; deco: boolean};
export const EVENT_THEMES: {v: EventTheme; l: string; hue: string; emoji: string}[] = [
  {v: 'none', l: 'Без ивента', hue: '#ff5a1f', emoji: ''},
  {v: 'winter', l: 'Зима', hue: '#7fd8ff', emoji: '❄'},
  {v: 'halloween', l: 'Хэллоуин', hue: '#ff7a1a', emoji: '🎃'},
  {v: 'summer', l: 'Лето', hue: '#ffc233', emoji: '☀'},
  {v: 'spring', l: 'Весна', hue: '#ff8ad8', emoji: '✿'},
];
export const NO_EVENT: EventCfg = {theme: 'none', title: '', sub: '', ends: '', xpMul: 1, cases: [], deco: true};
/** Ивент идёт: тема выбрана и дата окончания не прошла (пустая дата — бессрочно) */
export const eventOn = (e: EventCfg | null | undefined, now = Date.now()) => !!e && e.theme !== 'none' && (!e.ends || Date.parse(e.ends) > now);
export const xpMul = (e: EventCfg | null | undefined, now = Date.now()) => (eventOn(e, now) ? Math.min(5, Math.max(1, e!.xpMul || 1)) : 1);

/** Порог опыта для уровня сезона n (накопительно): каждый следующий чуть дороже */
export const tierXp = (n: number) => n * 250 + 12.5 * n * (n + 1);

const R = (k: RewardKind, v: string | number): Reward => ({k, v});
/** Сезон по умолчанию: 30 уровней, бесплатный и премиум-трек */
export function defaultSeason(): Season {
  const end = new Date(Date.now() + 60 * 864e5);
  end.setUTCHours(21, 0, 0, 0);
  const free: Record<number, Reward> = {
    1: R('bal', 5), 2: R('bal', 10), 3: R('cover', 'lv-aurora'), 5: R('skin', 30), 6: R('bal', 15), 8: R('badge', 'pass'), 10: R('frame', 'frost'),
    12: R('bal', 25), 14: R('skin', 60), 15: R('cover', 'lv-nebula'), 18: R('bal', 40), 20: R('frame', 'prism'), 22: R('skin', 120), 25: R('bal', 75), 28: R('cover', 'lv-storm'), 30: R('skin', 300),
  };
  const prem: Record<number, Reward> = {
    1: R('bal', 25), 2: R('skin', 40), 3: R('frame', 'frost'), 4: R('bal', 40), 5: R('cover', 'lv-nebula'), 6: R('skin', 80), 7: R('bal', 60), 8: R('badge', 'pass'),
    9: R('skin', 120), 10: R('cover', 'lv-storm'), 11: R('bal', 90), 12: R('skin', 160), 13: R('frame', 'prism'), 14: R('bal', 120), 15: R('skin', 250),
    16: R('bal', 150), 17: R('skin', 300), 18: R('cover', 'lv-matrix'), 19: R('bal', 200), 20: R('skin', 450), 21: R('bal', 250), 22: R('skin', 600), 23: R('bal', 300),
    24: R('skin', 800), 25: R('frame', 'crown'), 26: R('bal', 400), 27: R('skin', 1200), 28: R('bal', 500), 29: R('skin', 2000), 30: R('skin', 5000),
  };
  return {
    id: 's1', name: 'Сезон 1 · Ржавый рассвет', ends: end.toISOString(), price: 499,
    tiers: Array.from({length: 30}, (_, i) => ({xp: tierXp(i + 1), free: free[i + 1] || null, prem: prem[i + 1] || null})),
  };
}

/** Уровень сезона по опыту: сколько порогов пройдено и прогресс до следующего */
export function seasonLevel(s: Season, xp: number) {
  let n = 0;
  while (n < s.tiers.length && xp >= s.tiers[n].xp) n++;
  const a = n ? s.tiers[n - 1].xp : 0, b = s.tiers[n]?.xp ?? a;
  return {tier: n, cur: xp - a, need: b - a, p: b > a ? (xp - a) / (b - a) : 1, max: n >= s.tiers.length};
}

/** Проверка и нормализация сезона из админки */
export function cleanSeason(x: any): Season | null {
  if (!x || typeof x !== 'object') return null;
  const kinds: RewardKind[] = ['bal', 'frame', 'cover', 'badge', 'skin'];
  const rw = (r: any): Reward | null => {
    if (!r || !kinds.includes(r.k)) return null;
    if (r.k === 'bal' || r.k === 'skin') { const n = Math.round(+r.v); return n > 0 ? {k: r.k, v: Math.min(r.k === 'bal' ? 50000 : 500000, n)} : null; }
    const v = String(r.v || '').slice(0, 32);
    return v ? {k: r.k, v} : null;
  };
  const tiers: Tier[] = (Array.isArray(x.tiers) ? x.tiers : []).slice(0, 60).map((t: any) => ({xp: Math.max(1, Math.round(+t?.xp || 0)), free: rw(t?.free), prem: rw(t?.prem)}));
  for (let i = 1; i < tiers.length; i++) if (tiers[i].xp <= tiers[i - 1].xp) tiers[i].xp = tiers[i - 1].xp + 1;
  const id = String(x.id || 's1').replace(/[^\w-]/g, '').slice(0, 24) || 's1';
  const ends = x.ends && !isNaN(Date.parse(x.ends)) ? new Date(x.ends).toISOString() : '';
  return {id, name: String(x.name || 'Сезон').slice(0, 60), ends, price: Math.max(0, Math.min(100000, Math.round(+x.price || 0))), tiers};
}
export function cleanEvent(x: any): EventCfg {
  if (!x || typeof x !== 'object') return {...NO_EVENT};
  const theme = EVENT_THEMES.some((t) => t.v === x.theme) ? x.theme : 'none';
  const ends = x.ends && !isNaN(Date.parse(x.ends)) ? new Date(x.ends).toISOString() : '';
  return {theme, title: String(x.title || '').slice(0, 60), sub: String(x.sub || '').slice(0, 140), ends, xpMul: Math.min(5, Math.max(1, Math.round((+x.xpMul || 1) * 10) / 10)),
    cases: (Array.isArray(x.cases) ? x.cases : []).map(String).filter((s: string) => /^[\w-]{1,40}$/.test(s)).slice(0, 12), deco: x.deco !== false};
}
