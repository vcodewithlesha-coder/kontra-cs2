let ctx: AudioContext | null = null;
let enabled = true;
export const setSoundEnabled = (v: boolean) => (enabled = v);
const ac = () => {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
};
function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.05, slide = 0, delay = 0) {
  if (!enabled) return;
  try {
    const c = ac(), t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch {}
}
function noise(dur: number, vol = 0.08, hp = 800, delay = 0) {
  if (!enabled) return;
  try {
    const c = ac(), t = c.currentTime + delay;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  } catch {}
}
export const sfx = {
  tick: (p = 1) => { tone(1800 * p, 0.03, 'square', 0.025); noise(0.015, 0.03, 3000); },
  click: () => tone(600, 0.05, 'triangle', 0.05, 0.7),
  hover: () => tone(1400, 0.02, 'sine', 0.015),
  open: () => { noise(0.35, 0.12, 300); tone(90, 0.4, 'sawtooth', 0.06, 0.5); },
  whoosh: () => noise(0.5, 0.09, 1200),
  coin: () => { tone(1320, 0.08, 'square', 0.04); tone(1760, 0.14, 'square', 0.04, 1, 0.07); },
  win: (tier = 0) => {
    const base = [523, 659, 784, 1046];
    base.forEach((f, i) => tone(f * (1 + tier * 0.04), 0.22, 'triangle', 0.06, 1, i * 0.07));
    if (tier >= 5) { noise(0.8, 0.1, 500, 0.1); tone(130, 0.9, 'sawtooth', 0.05, 0.5, 0.05); }
  },
  lose: () => { tone(300, 0.35, 'sawtooth', 0.06, 0.4); tone(200, 0.5, 'square', 0.04, 0.5, 0.15); },
  alarm: () => { for (let i = 0; i < 4; i++) { tone(880, 0.16, 'square', 0.04, 1, i * 0.32); tone(660, 0.16, 'square', 0.04, 1, i * 0.32 + 0.16); } },
  stamp: () => { noise(0.12, 0.2, 200); tone(70, 0.2, 'sine', 0.2, 0.6); },
  gold: () => { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.5, 'sine', 0.05, 1, i * 0.08)); noise(1.2, 0.05, 4000, 0.2); },
};
