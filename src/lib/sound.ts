/* Звуки KONTRA: настоящие сэмплы (Kenney, CC0 — см. public/sfx/CREDITS.txt), а не синтез.
   Файлы маленькие (~150 КБ все вместе), грузятся один раз в фоне и играются через WebAudio. */
type Name = 'tick' | 'click' | 'hover' | 'open' | 'whoosh' | 'coin' | 'win1' | 'win2' | 'win3' | 'lose' | 'alarm' | 'stamp' | 'gold';
const FILES: Record<Name, string> = {
  tick: 'tick.wav', click: 'click.wav', hover: 'hover.wav', open: 'open.mp3', whoosh: 'whoosh.mp3', coin: 'coin.wav',
  win1: 'win1.mp3', win2: 'win2.mp3', win3: 'win3.mp3', lose: 'lose.mp3', alarm: 'alarm.mp3', stamp: 'stamp.mp3', gold: 'gold.mp3',
};
/** Громкость каждого звука относительно общей (файлы нормализованы по пику) */
const GAIN: Record<Name, number> = {
  tick: 0.3, click: 0.4, hover: 0.12, open: 0.8, whoosh: 0.55, coin: 0.55,
  win1: 0.45, win2: 0.55, win3: 0.7, lose: 0.5, alarm: 0.7, stamp: 0.7, gold: 0.8,
};
const BASE = (import.meta as any).env?.BASE_URL || '/';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let enabled = true;
let loading: Promise<void> | null = null;
const bufs = new Map<Name, AudioBuffer>();
const last = new Map<Name, number>();

function decode(c: BaseAudioContext, ab: ArrayBuffer) {
  return new Promise<AudioBuffer>((res, rej) => {
    const p = c.decodeAudioData(ab, res, rej) as any; // старый Safari — только колбэки
    if (p && p.then) p.then(res, rej);
  });
}
/** Фоновая загрузка всех сэмплов. Декодируем в OfflineAudioContext — он не требует клика пользователя. */
function load() {
  if (loading || typeof window === 'undefined') return loading;
  const Off = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  loading = Promise.all((Object.keys(FILES) as Name[]).map(async (n) => {
    try {
      const r = await fetch(BASE + 'sfx/' + FILES[n]);
      if (!r.ok) return;
      const ab = await r.arrayBuffer();
      const c: BaseAudioContext | null = Off ? new Off(1, 1, 44100) : ctx;
      if (c) bufs.set(n, await decode(c, ab));
    } catch {}
  })).then(() => {});
  return loading;
}
const ac = () => {
  if (!ctx) {
    // не создаём AudioContext до первого действия пользователя — иначе браузер ругается в консоль
    const ua = (navigator as any).userActivation;
    if (ua && !ua.hasBeenActive) return null;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4;
    out = ctx.createGain(); out.gain.value = 0.8;
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};
function play(n: Name, rate = 1, vol = 1, delay = 0) {
  if (!enabled) return;
  try {
    const c = ac();
    if (!c || !out) return;
    const b = bufs.get(n);
    if (!b) { load(); return; }
    const now = c.currentTime;
    if (!delay && now - (last.get(n) ?? -1) < 0.03) return; // один и тот же звук не чаще раза в 30 мс
    last.set(n, now);
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate;
    g.gain.value = GAIN[n] * vol;
    s.connect(g).connect(out); s.start(now + delay);
  } catch {}
}
/** Небольшой разброс высоты, чтобы повторяющиеся звуки не звучали «как робот» */
const jit = (k = 0.04) => 1 + (Math.random() * 2 - 1) * k;

export const setSoundEnabled = (v: boolean) => {
  enabled = v;
  if (v && typeof window !== 'undefined') setTimeout(load, 800);
};
export const sfx = {
  tick: (p = 1) => play('tick', p * jit(0.03)),
  click: () => play('click', jit()),
  hover: () => play('hover', jit(0.05)),
  open: () => play('open'),
  whoosh: () => play('whoosh', jit(0.05)),
  coin: () => play('coin', jit(0.05)),
  win: (tier = 0) => play(tier >= 5 ? 'win3' : tier >= 3 ? 'win2' : 'win1', 1 + Math.min(tier, 6) * 0.015),
  lose: () => play('lose'),
  alarm: () => play('alarm'),
  stamp: () => play('stamp', jit(0.03)),
  gold: () => play('gold'),
};
