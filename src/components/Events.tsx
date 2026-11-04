import React, {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {useStore} from '../store';
import {I} from './Icons';
import {useNow} from './ui';
import {EVENT_THEMES, eventOn, xpMul, type EventTheme} from '../lib/season';

/* Ивенты: частицы поверх фона (снег, угли и летучие мыши, солнечные блики, лепестки), украшения шапки и полоса ивента */

type P = {x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; o: number; k: number};

function spawn(t: EventTheme, w: number, h: number, init: boolean): P {
  const R = Math.random;
  const p: P = {x: R() * w, y: init ? R() * h : -20, vx: 0, vy: 0, r: 0, a: R() * 6.28, va: (R() - 0.5) * 0.04, o: 0.4 + R() * 0.6, k: 0};
  if (t === 'winter') { p.r = 1 + R() * 2.6; p.vy = 0.35 + p.r * 0.28; p.vx = (R() - 0.5) * 0.3; }
  else if (t === 'halloween') {
    if (R() < 0.06) { p.k = 1; p.r = 9 + R() * 8; p.x = init ? R() * w : -40; p.y = h * (0.1 + R() * 0.5); p.vx = 1.2 + R() * 1.4; p.vy = 0; p.o = 0.55; }
    else { p.r = 0.8 + R() * 1.8; p.y = init ? R() * h : h + 10; p.vy = -(0.3 + R() * 0.8); p.vx = (R() - 0.5) * 0.4; }
  } else if (t === 'summer') { p.r = 3 + R() * 10; p.y = init ? R() * h : h + 20; p.vy = -(0.12 + R() * 0.3); p.vx = (R() - 0.5) * 0.2; p.o = 0.12 + R() * 0.25; }
  else { p.r = 3 + R() * 3.5; p.vy = 0.5 + R() * 0.7; p.vx = 0.3 + R() * 0.6; p.va = (R() - 0.5) * 0.08; }
  return p;
}

function draw(c: CanvasRenderingContext2D, t: EventTheme, p: P, tm: number) {
  c.globalAlpha = p.o;
  if (t === 'winter') {
    c.fillStyle = '#e9f7ff';
    c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
  } else if (t === 'halloween') {
    if (p.k) { // летучая мышь: два крыла с взмахом
      const f = Math.sin(tm * 0.012 + p.a * 10) * 0.6;
      c.fillStyle = '#0b0608';
      c.save(); c.translate(p.x, p.y + Math.sin(tm * 0.003 + p.a) * 8);
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(-p.r * 0.6, -p.r * (0.7 + f), -p.r * 1.6, -p.r * f * 0.6);
      c.quadraticCurveTo(-p.r, p.r * 0.1, -p.r * 0.9, p.r * 0.35); c.quadraticCurveTo(-p.r * 0.4, 0, 0, p.r * 0.35);
      c.quadraticCurveTo(p.r * 0.4, 0, p.r * 0.9, p.r * 0.35); c.quadraticCurveTo(p.r, p.r * 0.1, p.r * 1.6, -p.r * f * 0.6);
      c.quadraticCurveTo(p.r * 0.6, -p.r * (0.7 + f), 0, 0); c.fill();
      c.restore();
    } else {
      c.fillStyle = p.r > 1.8 ? '#ffb347' : '#ff6a1a';
      c.shadowColor = '#ff6a1a'; c.shadowBlur = 6;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
      c.shadowBlur = 0;
    }
  } else if (t === 'summer') {
    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, 'rgba(255,226,140,1)'); g.addColorStop(1, 'rgba(255,170,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
  } else {
    c.fillStyle = p.o > 0.7 ? '#ffc4e6' : '#ff8ad8';
    c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.scale(1, Math.abs(Math.sin(p.a * 1.7)) * 0.6 + 0.4);
    c.beginPath(); c.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); c.fill();
    c.restore();
  }
}

export function EventFx() {
  const ev = useStore((s) => s.cfg.event);
  const anim = useStore((s) => s.settings.anim);
  const ref = useRef<HTMLCanvasElement>(null);
  const on = eventOn(ev);
  const theme = on ? ev.theme : 'none';
  useEffect(() => {
    const el = document.documentElement;
    if (theme !== 'none' && ev.deco) el.dataset.event = theme; else delete el.dataset.event;
    return () => { delete el.dataset.event; };
  }, [theme, ev.deco]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || theme === 'none' || !anim || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = cv.getContext('2d')!;
    let w = 0, h = 0, dpr = 1;
    const resize = () => { dpr = Math.min(1.5, devicePixelRatio || 1); w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize(); addEventListener('resize', resize);
    const N = Math.round(Math.min(90, (w * h) / (theme === 'summer' ? 38000 : 22000)));
    const ps = Array.from({length: N}, () => spawn(theme, w, h, true));
    let raf = 0, last = 0;
    const loop = (tm: number) => {
      raf = requestAnimationFrame(loop);
      if (tm - last < 33 || document.hidden) return; last = tm;
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        p.a += p.va;
        p.x += p.vx + (theme === 'winter' || theme === 'spring' ? Math.sin(tm * 0.001 + p.a) * 0.35 : 0);
        p.y += p.vy;
        if (p.y > h + 30 || p.y < -40 || p.x > w + 60 || p.x < -60) ps[i] = spawn(theme, w, h, false);
        draw(c, theme, ps[i], tm);
      }
      c.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); c.clearRect(0, 0, w, h); };
  }, [theme, anim]);
  if (theme === 'none') return null;
  return <canvas ref={ref} className="evfx" aria-hidden />;
}

const left = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (d ? d + ' д ' : '') + [hh, m, x].map((v) => String(v).padStart(2, '0')).join(':');
};

/** Полоса ивента под шапкой: название, множитель опыта, обратный отсчёт. Скрывается крестиком до конца сессии */
export function EventStrip() {
  const ev = useStore((s) => s.cfg.event);
  const now = useNow(1000);
  const key = 'kontra-ev-hide:' + ev.theme + ev.ends;
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(key) === '1'; } catch { return false; } });
  if (!eventOn(ev, now) || hidden) return null;
  const th = EVENT_THEMES.find((t) => t.v === ev.theme)!;
  const mul = xpMul(ev, now);
  const hide = () => { setHidden(true); try { sessionStorage.setItem(key, '1'); } catch {} };
  return (
    <div className={'evs ev-' + ev.theme} style={{'--eh': th.hue} as any}>
      <div className="wrap evs-in">
        <span className="evs-e" aria-hidden>{th.emoji}</span>
        <b className="evs-t">{ev.title || th.l}</b>
        {ev.sub && <span className="evs-s mu">{ev.sub}</span>}
        {mul > 1 && <span className="evs-x">XP ×{mul}</span>}
        {ev.ends && <span className="evs-c"><I.clock />{left(Date.parse(ev.ends) - now)}</span>}
        <Link to={ev.cases.length ? '/#sec-event' : '/season'} className="evs-go">{ev.cases.length ? 'Кейсы ивента' : 'Сезон'}<I.arrow /></Link>
        <button className="evs-x0" onClick={hide} aria-label="Скрыть"><I.x /></button>
      </div>
    </div>
  );
}
