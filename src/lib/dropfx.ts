import {RARITY, SKIN} from '../data/catalog';
import {burst} from './fx';
import {useStore} from '../store';

/* Анимации редкого дропа по уровням: вспышка, лучи, ударные волны, частицы, штамп с редкостью.
   pink — Засекреченное, red — Тайное, gold — ★ Особый / Контрабанда, win — победа (апгрейд/батл) */
export type FxTier = 'pink' | 'red' | 'gold' | 'win';
const LOOK: Record<FxTier, {c: string[]; label: string; rings: number; n: number; shake: boolean; dur: number}> = {
  pink: {c: ['#ff7af0', '#d32ce6', '#ffffff', '#9a6bff'], label: 'Засекреченное', rings: 2, n: 90, shake: false, dur: 1900},
  red: {c: ['#ff4651', '#ff8a8f', '#ffffff', '#ffb27a'], label: 'Тайное', rings: 3, n: 140, shake: true, dur: 2300},
  gold: {c: ['#ffc233', '#fff4cf', '#ff8a00', '#ffffff'], label: '★ Особый', rings: 4, n: 200, shake: true, dur: 2800},
  win: {c: ['#3be38b', '#c9ffe0', '#ffffff', '#ffc233'], label: 'Победа', rings: 2, n: 110, shake: false, dur: 2000},
};
/** Уровень эффекта по редкости скина (ниже Засекреченного — без эффекта) */
export function fxTier(skin?: string | null): FxTier | null {
  const s = skin ? SKIN[skin] : null;
  if (!s) return null;
  const t = RARITY[s.rarity].tier;
  return t >= 6 ? 'gold' : t === 5 ? 'red' : t === 4 ? 'pink' : null;
}

export function dropFx(tier: FxTier | null, o: {x?: number; y?: number; el?: Element | null; label?: string} = {}) {
  if (!tier || typeof document === 'undefined') return;
  if (!useStore.getState().settings.anim || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const L = LOOK[tier];
  const r = o.el?.getBoundingClientRect();
  const x = o.x ?? (r ? r.left + r.width / 2 : innerWidth / 2), y = o.y ?? (r ? r.top + r.height / 2 : innerHeight * 0.45);
  const root = document.createElement('div');
  root.className = 'dfx dfx-' + tier;
  root.style.setProperty('--x', x + 'px');
  root.style.setProperty('--y', y + 'px');
  root.style.setProperty('--c', L.c[0]);
  root.style.setProperty('--c2', L.c[1]);
  root.innerHTML = '<i class="dfx-flash"></i><i class="dfx-rays"></i><i class="dfx-rays r2"></i>' +
    Array.from({length: L.rings}, (_, i) => `<i class="dfx-ring" style="--d:${i * 0.16}s"></i>`).join('') +
    `<b class="dfx-stamp"><span>${(o.label ?? L.label).replace(/[<>&]/g, '')}</span></b>`;
  document.body.appendChild(root);
  if (L.shake) { document.body.classList.remove('dfx-shake'); void document.body.offsetWidth; document.body.classList.add('dfx-shake'); }
  // частицы: кольцо искр, затем фонтан; у золота — ещё «золотой дождь»
  burst({x, y, colors: L.c, n: L.n, speed: tier === 'gold' ? 17 : 13, life: 70, size: 2.4});
  setTimeout(() => burst({x, y, colors: L.c, n: Math.round(L.n * 0.5), speed: 9, shape: 'dot', g: 0.08, life: 90, size: 2.2}), 160);
  if (tier === 'gold' || tier === 'red') setTimeout(() => burst({x, y: y - 40, colors: L.c, n: tier === 'gold' ? 120 : 60, speed: 15, shape: 'rect', g: 0.3, life: 120, size: 4.5, spread: 1.6}), 320);
  setTimeout(() => { root.remove(); document.body.classList.remove('dfx-shake'); }, L.dur + 200);
}
