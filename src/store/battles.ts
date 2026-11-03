import {create} from 'zustand';
import {CASES, SKIN} from '../data/catalog';
import {priceOf, useStore} from './index';
import type {BMode} from '../lib/rules';
export {SLOTS, MODE_LABEL, type BMode} from '../lib/rules';

/* Батлы целиком живут на сервере: список приходит в hello по WebSocket, дальше — точечные обновления `battle` / `battle-del` */
export type BPlayer = {id: string; name: string; avatar: string; level: number; bot: boolean};
export type Battle = {id: string; mode: BMode; crazy: boolean; cases: string[]; cost: number; status: 'waiting' | 'running' | 'done' | 'cancelled'; created: number;
  startAt?: number; doneAt?: number; players: (BPlayer | null)[]; drops: string[][]; round: number; winners?: number[]; creator?: string; now: number};

type BS = {list: Battle[]; ready: boolean; setAll: (l: Battle[]) => void; upsert: (b: Battle) => void; remove: (id: string) => void};
const sort = (l: Battle[]) => l.sort((a, b) => b.created - a.created);
export const useBattles = create<BS>((set) => ({
  list: [], ready: false,
  setAll: (l) => set({list: sort([...l]), ready: true}),
  upsert: (b) => set((s) => {
    const i = s.list.findIndex((x) => x.id === b.id);
    if (i < 0) return {list: sort([b, ...s.list])};
    const list = [...s.list];
    list[i] = b;
    return {list};
  }),
  remove: (id) => set((s) => ({list: s.list.filter((b) => b.id !== id)})),
}));

export const costOf = (b: {cases: string[]; cost?: number}) => b.cost ?? b.cases.reduce((a, c) => a + priceOf(c), 0);
export const totals = (b: Battle) => b.players.map((_, i) => b.drops.reduce((a, r) => a + (r[i] ? SKIN[r[i]].price : 0), 0));
export const battleCases = (hidden: Record<string, boolean>) =>
  CASES.filter((c) => c.price > 0 && c.limit === undefined && c.id !== 'enot' && !hidden[c.id]).sort((a, b) => a.price - b.price);
export const meIn = (b: Battle) => {
  const id = useStore.getState().user?.id;
  return id ? b.players.findIndex((p) => p?.id === id) : -1;
};
