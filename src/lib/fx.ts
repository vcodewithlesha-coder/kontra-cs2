// Глобальный слой частиц: искры, конфетти, монеты
type P = {x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; rot: number; vr: number; shape: 'spark' | 'rect' | 'dot'; g: number};
let cv: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null, parts: P[] = [], raf = 0;
const ensure = () => {
  if (cv) return;
  cv = document.createElement('canvas');
  Object.assign(cv.style, {position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '500'});
  document.body.appendChild(cv);
  ctx = cv.getContext('2d');
  const rs = () => { cv!.width = innerWidth * devicePixelRatio; cv!.height = innerHeight * devicePixelRatio; ctx!.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); };
  rs(); addEventListener('resize', rs);
};
const loop = () => {
  if (!ctx || !cv) return;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.life < p.max);
  for (const p of parts) {
    p.life++; p.vy += p.g; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    const a = 1 - p.life / p.max;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
    if (p.shape === 'spark') {
      ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5); ctx.stroke();
    } else if (p.shape === 'rect') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8); ctx.restore();
    } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  raf = parts.length ? requestAnimationFrame(loop) : 0;
};
export function burst(o: {x: number; y: number; colors?: string[]; n?: number; speed?: number; shape?: P['shape']; g?: number; life?: number; size?: number; spread?: number; dir?: number}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ensure();
  const {x, y, colors = ['#ff8a3d', '#ffd27a', '#fff'], n = 60, speed = 9, shape = 'spark', g = 0.18, life = 60, size = 2, spread = Math.PI * 2, dir = -Math.PI / 2} = o;
  for (let i = 0; i < n; i++) {
    const a = dir + (Math.random() - 0.5) * spread, s = speed * (0.35 + Math.random() * 0.9);
    parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: life * (0.6 + Math.random() * 0.7), size: size * (0.6 + Math.random()), color: colors[i % colors.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, shape, g});
  }
  if (!raf) raf = requestAnimationFrame(loop);
}
export const confetti = (colors = ['#ff5a1f', '#ffc233', '#efeae0', '#4b8bff', '#3be38b']) => {
  burst({x: innerWidth * 0.25, y: innerHeight * 0.75, colors, n: 90, speed: 16, shape: 'rect', g: 0.32, life: 120, size: 5, spread: 1.1, dir: -Math.PI / 2 + 0.35});
  burst({x: innerWidth * 0.75, y: innerHeight * 0.75, colors, n: 90, speed: 16, shape: 'rect', g: 0.32, life: 120, size: 5, spread: 1.1, dir: -Math.PI / 2 - 0.35});
};
export const burstAt = (el: Element | null, colors?: string[], n = 50) => {
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst({x: r.left + r.width / 2, y: r.top + r.height / 2, colors, n});
};
