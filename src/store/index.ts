import {create} from 'zustand';
import {CASE, isTop} from '../data/catalog';
import {setSoundEnabled} from '../lib/sound';
import {uid} from '../lib/format';
import {NO_EVENT, defaultSeason, type EventCfg, type Season} from '../lib/season';
export {levelInfo, wdBlock} from '../lib/rules';

/* Состояние аккаунта целиком приходит с сервера (снимок `me`): клиент ничего не считает сам,
   а только показывает. Обновления — из ответов API и по WebSocket (другие вкладки, вывод, батлы). */

export type ItemStatus = 'owned' | 'sold' | 'withdrawn' | 'withdrawing' | 'burned' | 'used';
export type SrcType = 'case' | 'upgrade' | 'battle' | 'contract' | 'market' | 'bonus' | 'gold';
export type InvItem = {uid: string; skin: string; float: number; st: boolean; seed: number; at: number; src: {type: SrcType; id?: string}; status: ItemStatus};
export type TxKind = 'deposit' | 'sell' | 'buy' | 'open' | 'bonus' | 'promo' | 'upgrade' | 'battle' | 'contract' | 'withdraw' | 'admin' | 'ref';
export type Tx = {id: string; kind: TxKind; amount: number; at: number; note: string; status?: 'ok' | 'pending' | 'fail'; method?: string};
export type WdStatus = 'moderation' | 'searching' | 'sent' | 'done' | 'declined';
export type Wd = {id: string; uid: string; skin: string; price: number; at: number; upd: number; status: WdStatus; offer: string; bot: string; code: string};
export type User = {id: string; name: string; avatar: string; steamAvatar: string; steam: string; account: number; trade: string; joined: number; role: 'user' | 'admin'; guest: boolean};
export type ForceMode = null | 'covert' | 'gold' | 'seal';
export type Stats = {opened: number; spent: number; won: number; battles: number; battlesWon: number; upgrades: number; upgradesWon: number; contracts: number; deposited: number; withdrawn: number; best?: string};
export type Fair = {hash: string; client: string; nonce: number; prev?: {server: string; hash: string; client: string; nonce: number}; log: {n: number; roll: number; game: string; at: number}[]};
export type Ticket = {id: string; topic: string; body: string; reply: string; at: number; status: 'open' | 'answered' | 'closed'};
export type Me = {
  user: User; banned: boolean; balance: number; wager: number; xp: number; stats: Stats; inv: InvItem[]; txs: Tx[]; wds: Wd[];
  caseOpens: Record<string, number>; fair: Fair; daily: number; usedPromos: string[]; depPromo: string; claimed: Record<string, boolean>;
  tickets: Ticket[]; force: ForceMode; at: number; profile: Profile; social: Social; season: SeasonMe;
};
export type Profile = {bio: string; cover: string; frame: string; accent: string; badges: string[]; showcase: string[]; privateInv: boolean; unlocks: string[]};
export type Social = {friendReqs: number; refCode: string; refBalance: number; partner: boolean; login: string; referred: boolean; refBonusLeft: boolean};
export type Banner = {id: number; title: string; sub: string; img: string; link: string; btn: string; color: string; sort: number; active: boolean; starts: number; ends: number};
export type Cfg = {rtp: number; seal: number; manualWd: boolean; notice: string; fake: boolean; guestLogin: boolean; steamLogin: boolean; catalog: string; inviteOnly: boolean; refBonus: number;
  prices: Record<string, number>; hidden: Record<string, boolean>; limitLeft: Record<string, number>;
  steamMode: 'demo' | 'openid'; event: EventCfg; season: Season; banners: Banner[]};
export type SeasonMe = {id: string; xp: number; prem: boolean; claimed: string[]};
/** bg — живой фон сайта (варианты шейдера), off — статичный */
export type BgKind = 'ember' | 'aurora' | 'nebula' | 'grid' | 'storm' | 'off';
export type Settings = {sound: boolean; fast: boolean; anim: boolean; bg: BgKind};

const EMPTY_STATS: Stats = {opened: 0, spent: 0, won: 0, battles: 0, battlesWon: 0, upgrades: 0, upgradesWon: 0, contracts: 0, deposited: 0, withdrawn: 0};
const SKEY = 'kontra-settings';
const loadSettings = (): Settings => {
  try { return {sound: true, fast: false, anim: true, bg: 'ember', ...JSON.parse(localStorage.getItem(SKEY) || '{}')}; } catch { return {sound: true, fast: false, anim: true, bg: 'ember'}; }
};

type S = Omit<Me, 'user' | 'at'> & {
  user: User | null;
  /** время последнего применённого снимка — старые снимки из WebSocket не перетирают новые */
  at: number;
  cfg: Cfg;
  settings: Settings;
  /** счётчик «удержаний»: пока идёт анимация (рулетка, апгрейд), снимки из WebSocket откладываются, чтобы не спойлерить результат */
  holds: number;
  queued: Me | null;
  applyMe: (me: Me | null, force?: boolean) => void;
  /** Показать новый баланс сразу (списание за кейс), не раскрывая выпавший предмет */
  applyBalance: (balance: number) => void;
  hold: () => () => void;
  setCfg: (c: Partial<Cfg>) => void;
  setSettings: (p: Partial<Settings>) => void;
  /** версия каталога: растёт, когда админ меняет кейсы/скины — экраны перерисовываются */
  catV: number;
  bumpCatalog: () => void;
};

const blank = {user: null, banned: false, balance: 0, wager: 0, xp: 0, stats: EMPTY_STATS, inv: [], txs: [], wds: [], caseOpens: {}, daily: 0, usedPromos: [], depPromo: '',
  claimed: {}, tickets: [], force: null as ForceMode, fair: {hash: '', client: '', nonce: 0, log: []} as Fair, at: 0,
  profile: {bio: '', cover: 'port', frame: 'steel', accent: '', badges: [], showcase: [], privateInv: false, unlocks: []} as Profile,
  social: {friendReqs: 0, refCode: '', refBalance: 0, partner: false, login: '', referred: false, refBonusLeft: false} as Social,
  season: {id: '', xp: 0, prem: false, claimed: []} as SeasonMe};

export const useStore = create<S>()((set, get) => ({
  ...blank,
  cfg: {rtp: 0.9, seal: 0.04, manualWd: false, notice: '', fake: true, guestLogin: true, steamLogin: true, catalog: '', inviteOnly: false, refBonus: 10, prices: {}, hidden: {}, limitLeft: {},
    steamMode: 'demo', event: NO_EVENT, season: defaultSeason(), banners: []},
  settings: loadSettings(),
  holds: 0,
  queued: null,
  catV: 0,
  bumpCatalog: () => set((s) => ({catV: s.catV + 1})),
  applyMe: (me, force) => {
    const s = get();
    if (!me) { set({...blank, queued: null}); return; }
    if (!force && s.holds > 0) { if (!s.queued || s.queued.at <= me.at) set({queued: me}); return; }
    if (!force && me.at < s.at && s.user?.id === me.user.id) return;
    set({...me, queued: s.queued && s.queued.at > me.at ? s.queued : null});
  },
  applyBalance: (balance) => set({balance}),
  hold: () => {
    set((s) => ({holds: s.holds + 1}));
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const s = get();
      set({holds: Math.max(0, s.holds - 1)});
      const q = get().queued;
      if (!get().holds && q) { set({queued: null}); if (q.at >= get().at) get().applyMe(q, true); }
    };
  },
  setCfg: (c) => set((s) => ({cfg: {...s.cfg, ...c}})),
  setSettings: (p) => set((s) => {
    if (p.sound !== undefined) setSoundEnabled(p.sound);
    const settings = {...s.settings, ...p};
    try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch {}
    return {settings};
  }),
}));
setSoundEnabled(useStore.getState().settings.sound);

export const priceOf = (caseId: string) => useStore.getState().cfg.prices[caseId] ?? CASE[caseId].price;
export const usePriceOf = (caseId: string) => useStore((s) => s.cfg.prices[caseId] ?? CASE[caseId].price);
export {isTop};

// ---------- UI (не сохраняется) ----------
export type Toast = {id: string; text: string; kind: 'ok' | 'err' | 'info' | 'gold'};
export type ModalKind = null | 'login' | 'deposit' | 'withdraw' | 'item' | 'welcome';
type UI = {
  modal: ModalKind;
  item: {uid?: string; skin?: string; chance?: number; caseId?: string; buy?: boolean} | null;
  wd: string | null;
  toasts: Toast[];
  depositAmount?: number;
  open: (m: ModalKind, extra?: Partial<UI>) => void;
  close: () => void;
  toast: (text: string, kind?: Toast['kind']) => void;
};
export const useUI = create<UI>((set) => ({
  modal: null, item: null, wd: null, toasts: [],
  open: (m, extra) => set({modal: m, ...(extra || {})}),
  close: () => set({modal: null}), // payload (item/wd) не обнуляем: модалка ещё доигрывает анимацию закрытия
  toast: (text, kind = 'info') => {
    const id = uid('n');
    set((s) => ({toasts: [...s.toasts, {id, text, kind}].slice(-4)}));
    setTimeout(() => set((s) => ({toasts: s.toasts.filter((t) => t.id !== id)})), 3800);
  },
}));

// ---------- Live-лента (с сервера по WebSocket) ----------
export type Drop = {id: string; skin: string; caseId: string; src: SrcType; user: {id: string; name: string; avatar: string}; at: number; me?: boolean};
type Feed = {drops: Drop[]; online: number; opened: number; live: 'connecting' | 'online' | 'offline'; push: (d: Drop, opened?: number) => void; set: (p: Partial<Omit<Feed, 'push' | 'set'>>) => void};
export const useFeed = create<Feed>((set) => ({
  drops: [], online: 0, opened: 0, live: 'connecting',
  push: (d, opened) => set((s) => (s.drops.some((x) => x.id === d.id) ? {} : {drops: [d, ...s.drops].slice(0, 40), opened: opened ?? s.opened})),
  set: (p) => set(p),
}));

export const requireAuth = () => {
  if (useStore.getState().user) return true;
  useUI.getState().open('login');
  return false;
};
