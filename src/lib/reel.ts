import {CASE, RARITY, SKIN} from '../data/catalog';
import {caseOdds, pickByRoll} from './chances';
import {priceOf, useStore} from '../store';

export const LEN_H = 62, WIN_H = 52, LEN_V = 44, WIN_V = 36;

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const oddsOf = (caseId: string) => {
  const a = useStore.getState().cfg;
  return caseOdds(CASE[caseId], priceOf(caseId), a.rtp, a.seal);
};

/** Наполнитель ленты: смесь реальных шансов и равномерного выбора по скинам, чтобы лента выглядела «живой».
 *  Для официальных кейсов редкие ★ в равномерную часть не попадают — как в игре. */
export function filler(caseId: string) {
  const o = oddsOf(caseId);
  const rare = new Set(CASE[caseId].off?.rare || []);
  const by = new Map<string, string[]>();
  for (const id of o.ids) {
    const b = SKIN[id].base;
    if (rare.has(b)) continue;
    if (!by.has(b)) by.set(b, []);
    by.get(b)!.push(id);
  }
  const groups = [...by.values()];
  return () => (groups.length && Math.random() < 0.42 ? pick(pick(groups)) : pickByRoll(o.ids, o.ch, Math.random()));
}

/** Самые дорогие предметы кейса (по одному на базовый скин) — для эффекта «почти выпало» */
const topsOf = (caseId: string, n: number) => {
  const o = oddsOf(caseId);
  const seen = new Set<string>(), out: string[] = [];
  for (const id of o.ids) {
    const b = SKIN[id].base;
    if (seen.has(b)) continue;
    seen.add(b);
    out.push(id);
    if (out.length >= n) break;
  }
  return out;
};

export function buildLane(caseId: string, win: string, len: number, winIdx: number, seal = true) {
  const f = filler(caseId);
  const lane = Array.from({length: len}, (_, i) => (i === winIdx ? win : f()));
  const tops = topsOf(caseId, 5);
  if (Math.random() < 0.5) lane[winIdx + (Math.random() < 0.5 ? 1 : -1)] = pick(tops.slice(0, 3));
  if (Math.random() < 0.25) lane[winIdx + (Math.random() < 0.5 ? 2 : -2)] = pick(tops);
  if (seal && caseId !== 'gold' && oddsOf(caseId).pSeal > 0) {
    const spots = [winIdx - 9, winIdx - 17, winIdx + 3 + Math.floor(Math.random() * 4), winIdx - 28].filter((x) => x > 2 && x < len && x !== winIdx);
    if (Math.random() < 0.7) lane[pick(spots)] = 'seal';
  }
  return lane;
}

export const idleLane = (caseId: string, len: number) => {
  const f = filler(caseId);
  return Array.from({length: len}, () => f());
};

export const tierOf = (skin: string) => (skin === 'seal' ? 7 : RARITY[SKIN[skin].rarity].tier);
