/* Общие правила игры: используются и сервером (расчёт), и клиентом (отображение) */

// ---------- уровни ----------
export const lvlOf = (xp: number) => Math.floor(Math.sqrt(xp / 400)) + 1;
export const levelInfo = (xp: number) => {
  const l = lvlOf(xp), a = 400 * (l - 1) ** 2, b = 400 * l ** 2;
  return {level: l, cur: xp - a, need: b - a, p: (xp - a) / (b - a)};
};

// ---------- бонусы ----------
export const LEVELS = [{l: 2, r: 10}, {l: 3, r: 25}, {l: 5, r: 50}, {l: 8, r: 120}, {l: 10, r: 250}, {l: 15, r: 500}, {l: 20, r: 1000}, {l: 30, r: 2500}];
export type StatKey = 'opened' | 'spent' | 'won' | 'battles' | 'battlesWon' | 'upgrades' | 'upgradesWon' | 'contracts' | 'deposited' | 'withdrawn';
export const QUESTS: {k: string; t: string; stat: StatKey; need: number; r: number}[] = [
  {k: 'q-open10', t: 'Открыть 10 кейсов', stat: 'opened', need: 10, r: 25},
  {k: 'q-upg3', t: 'Выиграть 3 апгрейда', stat: 'upgradesWon', need: 3, r: 40},
  {k: 'q-bat5', t: 'Сыграть 5 батлов', stat: 'battles', need: 5, r: 50},
  {k: 'q-ctr2', t: 'Подписать 2 контракта', stat: 'contracts', need: 2, r: 30},
  {k: 'q-dep1000', t: 'Пополнить баланс на 1 000 ₽', stat: 'deposited', need: 1000, r: 75},
];
export const SOCIAL: Record<string, {r: number; note: string}> = {tg: {r: 10, note: 'Подписка на Telegram'}, vk: {r: 10, note: 'Подписка ВКонтакте'}};
/** Бонусы и промокоды нужно прокрутить ×3, прежде чем выводить скины */
export const WAGER_X = 3;

// ---------- пополнение ----------
export const DEP_METHODS: {id: string; name: string; min: number; bonus?: number}[] = [
  {id: 'sbp', name: 'СБП', min: 100}, {id: 'mir', name: 'Карта МИР', min: 100}, {id: 'visa', name: 'Visa / Mastercard', min: 500},
  {id: 'ym', name: 'ЮMoney', min: 100}, {id: 'usdt', name: 'USDT · TRC-20', min: 500, bonus: 5}, {id: 'btc', name: 'Bitcoin', min: 1000}, {id: 'skins', name: 'Скины CS2', min: 50},
];
export const DEP_MAX = 300000;
export const tierBonus = (a: number) => (a >= 5000 ? 10 : a >= 1000 ? 5 : 0);

// ---------- вывод ----------
export const TRADE_RE = /^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=(\d{5,12})&token=([\w-]{8})$/;
/** Причина, по которой вывод пока недоступен (антиабуз): нужен депозит от 100 ₽ и отыгрыш бонусов ×3 */
export const wdBlock = (s: {stats: {deposited: number}; wager?: number}) =>
  s.stats.deposited < 100 ? 'deposit' : (s.wager || 0) > 0.5 ? 'wager' : null;
/** Сколько ждать, пока пользователь примет обмен в Steam */
export const OFFER_TTL = 600_000;

// ---------- апгрейд ----------
/** Преимущество сайта 6% и потолок шанса 78% — иначе апгрейд «дешёвый скин → почти такой же» становится бесплатным арбитражем */
export const UPG_EDGE = 0.94, UPG_MAXC = 0.78, UPG_MAX_ITEMS = 6;
export const upgChance = (stake: number, target: number) => (stake > 0 && target > 0 ? Math.min(UPG_MAXC, (stake / target) * UPG_EDGE) : 0);

// ---------- контракты ----------
/** Множитель ×0,25…×4, в среднем ≈ ×0,91 от стоимости контракта */
export const contractMult = (r: number) => 0.25 + 3.75 * Math.pow(r, 4.7);
export const CTR_MIN = 3, CTR_MAX = 10;

// ---------- батлы ----------
export type BMode = '1v1' | '1v1v1' | '1v1v1v1' | '2v2';
export const SLOTS: Record<BMode, number> = {'1v1': 2, '1v1v1': 3, '1v1v1v1': 4, '2v2': 4};
export const MODE_LABEL: Record<BMode, string> = {'1v1': '1 × 1', '1v1v1': '1 × 1 × 1', '1v1v1v1': '1 × 1 × 1 × 1', '2v2': '2 × 2'};
/** Тайминг батла задаёт сервер: отсчёт, затем каждый раунд — прокрутка + пауза */
export const B_COUNTDOWN = 3200, B_ROUND = 5600, B_SPIN = 4200, B_LEAD = 900;
export const B_MAX_ROUNDS = 10;

// ---------- профиль: значки (достижения), рамки аватара, обложки ----------
/** Статистика для значков — считается на сервере, показывается в профиле */
export type BadgeStats = {opened: number; battlesWon: number; upgradesWon: number; contracts: number; deposited: number; withdrawn: number; level: number; days: number;
  friends: number; refs: number; seals: number; knives: number; sniper: number; partner: boolean; admin: boolean;
  seasonTier: number; unique: number; lucky: number; pass: boolean; festive: boolean; patron: boolean};
export type BadgeDef = {id: string; name: string; desc: string; icon: string; hue: string; stat?: keyof BadgeStats; steps?: [number, number, number]; flag?: keyof BadgeStats};
/** steps — пороги бронзы / серебра / золота. flag — особый значок (есть или нет) */
export const BADGES: BadgeDef[] = [
  {id: 'opener', name: 'Вскрыватель', desc: 'Открыть кейсы', icon: 'crate', hue: '#ff7a1a', stat: 'opened', steps: [10, 250, 2500]},
  {id: 'gladiator', name: 'Гладиатор', desc: 'Победить в батлах', icon: 'swords', hue: '#ff4651', stat: 'battlesWon', steps: [1, 25, 250]},
  {id: 'engineer', name: 'Инженер', desc: 'Выиграть апгрейды', icon: 'dial', hue: '#ffc233', stat: 'upgradesWon', steps: [1, 20, 200]},
  {id: 'notary', name: 'Нотариус', desc: 'Подписать контракты', icon: 'contract', hue: '#9a6bff', stat: 'contracts', steps: [1, 15, 150]},
  {id: 'veteran', name: 'Ветеран', desc: 'Достичь уровня', icon: 'star', hue: '#3be38b', stat: 'level', steps: [5, 15, 30]},
  {id: 'docker', name: 'Грузчик', desc: 'Вывести в Steam (₽)', icon: 'steamTrade', hue: '#66c0f4', stat: 'withdrawn', steps: [100, 25000, 500000]},
  {id: 'roller', name: 'Хайроллер', desc: 'Пополнить баланс (₽)', icon: 'wallet', hue: '#ffd25a', stat: 'deposited', steps: [1000, 25000, 250000]},
  {id: 'oldtimer', name: 'Старожил', desc: 'Дней на KONTRA', icon: 'clock', hue: '#b0c3d9', stat: 'days', steps: [7, 90, 365]},
  {id: 'buddy', name: 'Душа компании', desc: 'Друзей', icon: 'users', hue: '#2aabee', stat: 'friends', steps: [1, 10, 50]},
  {id: 'recruiter', name: 'Вербовщик', desc: 'Приглашённых игроков', icon: 'ticket', hue: '#ff8a00', stat: 'refs', steps: [1, 10, 100]},
  {id: 'blade', name: 'Холодное оружие', desc: 'Выбить ★ нож или перчатки', icon: 'bolt', hue: '#ffc233', stat: 'knives', steps: [1, 10, 50]},
  {id: 'seal', name: 'Золотая пломба', desc: 'Сорвать Золотую пломбу', icon: 'shield', hue: '#ffc233', flag: 'seals'},
  {id: 'sniper', name: 'Снайпер', desc: 'Выиграть апгрейд с шансом ниже 10%', icon: 'fire', hue: '#ff4651', flag: 'sniper'},
  {id: 'seasoned', name: 'Сезонник', desc: 'Пройти уровни сезонного пропуска', icon: 'trophy', hue: '#ff5a1f', stat: 'seasonTier', steps: [5, 15, 30]},
  {id: 'collector', name: 'Коллекционер', desc: 'Выбить разных скинов', icon: 'box', hue: '#2aabee', stat: 'unique', steps: [10, 60, 250]},
  {id: 'lucky', name: 'Везунчик', desc: 'Выбить скин в 10 раз дороже кейса', icon: 'star', hue: '#3be38b', flag: 'lucky'},
  {id: 'pass', name: 'Пропуск сезона', desc: 'Награда сезонного пропуска', icon: 'medal', hue: '#ff8a00', flag: 'pass'},
  {id: 'patron', name: 'Премиум-пропуск', desc: 'Купить премиум-трек сезона', icon: 'stamp', hue: '#ffc233', flag: 'patron'},
  {id: 'festive', name: 'Праздничный', desc: 'Открыть ивент-кейс во время ивента', icon: 'gift', hue: '#7fd8ff', flag: 'festive'},
  {id: 'media', name: 'Медиа-партнёр', desc: 'Официальный партнёр KONTRA', icon: 'film', hue: '#d32ce6', flag: 'partner'},
  {id: 'staff', name: 'Команда KONTRA', desc: 'Администрация сайта', icon: 'gear', hue: '#ff5a1f', flag: 'admin'},
];
export const TIER_NAME = ['', 'Бронза', 'Серебро', 'Золото', 'Особый'];
/** Уровень значка: 0 — не получен, 1–3 — бронза/серебро/золото, 4 — особый */
export function badgeTier(b: BadgeDef, s: BadgeStats) {
  if (b.flag) return s[b.flag] ? 4 : 0;
  const v = Number(s[b.stat!] || 0);
  return b.steps!.filter((x) => v >= x).length;
}
export const earnedBadges = (s: BadgeStats) => BADGES.map((b) => ({id: b.id, tier: badgeTier(b, s)})).filter((x) => x.tier > 0);
export const MAX_SHOW_BADGES = 4, MAX_SHOWCASE = 3;

/** Что открывает рамку/обложку: уровень (lv), значок (badge) или награда сезона/ивента (u — ключ в users.unlocks) */
export type Unlockable = {id: string; name: string; lv?: number; badge?: string; u?: string; live?: boolean};
/** Рамки аватара: открываются уровнем, значком или сезонным пропуском */
export const FRAMES: Unlockable[] = [
  {id: 'none', name: 'Без рамки'}, {id: 'steel', name: 'Сталь', lv: 1}, {id: 'bronze', name: 'Бронза', lv: 5}, {id: 'silver', name: 'Серебро', lv: 10},
  {id: 'gold', name: 'Золото', lv: 20}, {id: 'plasma', name: 'Плазма', lv: 30}, {id: 'seal', name: 'Пломба', badge: 'seal'}, {id: 'blade', name: 'Клинок', badge: 'blade'},
  {id: 'media', name: 'Медиа', badge: 'media'}, {id: 'staff', name: 'Команда', badge: 'staff'},
  {id: 'neon', name: 'Неон', lv: 15}, {id: 'inferno', name: 'Инферно', lv: 40}, {id: 'toxic', name: 'Токсик', badge: 'collector'}, {id: 'void', name: 'Бездна', badge: 'lucky'},
  {id: 'frost', name: 'Иней', u: 'f:frost'}, {id: 'prism', name: 'Призма', u: 'f:prism'}, {id: 'crown', name: 'Корона', u: 'f:crown'},
];
/** Обложки профиля: картинки, градиенты g-* и живые (анимированные) lv-* */
export const COVERS: Unlockable[] = [
  {id: 'port', name: 'Порт'}, {id: 'battles', name: 'Арена', lv: 3}, {id: 'upgrade', name: 'Мастерская', lv: 5}, {id: 'rare-red', name: 'Код красный', lv: 10},
  {id: 'rare-gold', name: 'Код золотой', lv: 20}, {id: 'seal', name: 'Пломба', badge: 'seal'},
  {id: 'g-ember', name: 'Угли', lv: 2}, {id: 'g-ice', name: 'Лёд', lv: 4}, {id: 'g-toxic', name: 'Токсик', lv: 8}, {id: 'g-void', name: 'Пустота', lv: 15},
  {id: 'lv-ember', name: 'Живые угли', lv: 6, live: true}, {id: 'lv-synth', name: 'Синтвейв', lv: 12, live: true}, {id: 'lv-lava', name: 'Лава', lv: 25, live: true},
  {id: 'lv-aurora', name: 'Северное сияние', u: 'c:lv-aurora', live: true}, {id: 'lv-nebula', name: 'Туманность', u: 'c:lv-nebula', live: true},
  {id: 'lv-storm', name: 'Гроза', u: 'c:lv-storm', live: true}, {id: 'lv-matrix', name: 'Код', u: 'c:lv-matrix', live: true},
];
export const ACCENTS = ['#ff7a1a', '#ff4651', '#ffc233', '#3be38b', '#2aabee', '#9a6bff', '#d32ce6', '#e8e9ec'];
export const unlocked = (x: {lv?: number; badge?: string; u?: string}, level: number, badges: {id: string}[], unlocks: string[] = []) =>
  (!x.lv || level >= x.lv) && (!x.badge || badges.some((b) => b.id === x.badge)) && (!x.u || unlocks.includes(x.u));
/** Ключ награды в users.unlocks: f:рамка, c:обложка, b:значок */
export const unlockKey = (k: 'frame' | 'cover' | 'badge', v: string) => ({frame: 'f:', cover: 'c:', badge: 'b:'})[k] + v;

// ---------- рефералка / партнёрка ----------
/** % с пополнений приглашённых — растёт с числом приглашённых, которые пополняли баланс. Медиа-партнёрам админ ставит свой % */
export const REF_TIERS = [{n: 0, pct: 3}, {n: 10, pct: 5}, {n: 50, pct: 7}, {n: 200, pct: 10}];
export const refPct = (active: number, custom?: number | null) => custom ?? [...REF_TIERS].reverse().find((t) => active >= t.n)!.pct;
export const REF_CODE_RE = /^[A-Za-z0-9_-]{3,16}$/;
export const LOGIN_RE = /^[A-Za-z0-9_.-]{3,20}$/;
