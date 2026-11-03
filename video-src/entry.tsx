import React from 'react';
import {registerRoot, Composition, AbsoluteFill, Img, staticFile, useCurrentFrame, interpolate, Easing, random} from 'remotion';

const C = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const fontCss = `@font-face{font-family:Dela;src:url(${staticFile('dela-cyr.woff2')}) format('woff2');unicode-range:U+0400-045F}
@font-face{font-family:Dela;src:url(${staticFile('dela-lat.woff2')}) format('woff2');unicode-range:U+0000-00FF,U+2605}`;

const Sparks: React.FC<{n: number; cx: number; cy: number; from: number; colors: string[]; seed: string; spread?: number}> = ({n, cx, cy, from, colors, seed, spread = 1}) => {
  const f = useCurrentFrame();
  return (
    <>
      {Array.from({length: n}).map((_, i) => {
        const st = from + Math.floor(random(seed + 's' + i) * 40);
        const t = f - st;
        if (t < 0 || t > 30) return null;
        const ang = random(seed + 'a' + i) * Math.PI * 2;
        const sp = (8 + random(seed + 'v' + i) * 26) * spread;
        const x = cx + Math.cos(ang) * sp * t;
        const y = cy + Math.sin(ang) * sp * t + 0.35 * t * t;
        const len = 10 + random(seed + 'l' + i) * 26;
        const o = interpolate(t, [0, 4, 30], [0, 1, 0], C);
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: len, height: 2.4, background: colors[i % colors.length], borderRadius: 2, opacity: o, transform: `rotate(${(Math.atan2(Math.sin(ang) * sp + 0.7 * t, Math.cos(ang) * sp) * 180) / Math.PI}deg)`, boxShadow: `0 0 8px ${colors[i % colors.length]}`}} />;
      })}
    </>
  );
};

const Glitch: React.FC<{text: string; size: number; color: string; f: number}> = ({text, size, color, f}) => {
  const j = random('g' + Math.floor(f / 2));
  const off = j > 0.7 ? (j - 0.7) * 30 : 0;
  const base: React.CSSProperties = {position: 'absolute', inset: 0, fontFamily: 'Dela', fontSize: size, lineHeight: 1, letterSpacing: -1, whiteSpace: 'nowrap', textAlign: 'center'};
  return (
    <div style={{position: 'relative', height: size * 1.05, width: '100%'}}>
      <div style={{...base, color: '#00E5FF', transform: `translateX(${-off}px)`, opacity: 0.7, mixBlendMode: 'screen'}}>{text}</div>
      <div style={{...base, color: '#FF1E1E', transform: `translateX(${off}px)`, opacity: 0.8, mixBlendMode: 'screen'}}>{text}</div>
      <div style={{...base, color, textShadow: '0 6px 0 rgba(0,0,0,.45)'}}>{text}</div>
    </div>
  );
};

const Bands: React.FC<{f: number; c1: string; c2: string}> = ({f, c1, c2}) => {
  const inn = interpolate(f, [2, 12], [-60, 0], {...C, easing: Easing.out(Easing.cubic)});
  const st = (top: boolean): React.CSSProperties => ({position: 'absolute', left: -40, right: -40, height: 40, [top ? 'top' : 'bottom']: inn + 26, background: `repeating-linear-gradient(-45deg, ${c1} 0 24px, ${c2} 24px 48px)`, backgroundPosition: `${(top ? 1 : -1) * f * 7}px 0`, transform: `rotate(${top ? -2 : -2}deg)`, boxShadow: '0 0 30px rgba(0,0,0,.6)'});
  return (<><div style={st(true)} /><div style={st(false)} /></>);
};

const Red: React.FC = () => {
  const f = useCurrentFrame();
  const push = interpolate(f, [0, 96], [1.05, 1.42], {...C, easing: Easing.in(Easing.quad)});
  const amp = interpolate(f, [0, 40, 76, 90], [0.6, 2.5, 10, 2], C);
  const sx = Math.sin(f * 1.9) * amp, sy = Math.cos(f * 2.7) * amp;
  const pulse = 0.5 + 0.5 * Math.sin(f * 0.6);
  const gap = interpolate(f, [52, 84], [0.015, 1.3], {...C, easing: Easing.in(Easing.cubic)});
  const flash = interpolate(f, [80, 88, 96], [0, 1, 1], C);
  const tIn = interpolate(f, [14, 24], [0, 1], {...C, easing: Easing.out(Easing.back(2))});
  const tOut = interpolate(f, [70, 82], [1, 0], C);
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <style>{fontCss}</style>
      <AbsoluteFill style={{transform: `translate(${sx}px,${sy}px) scale(${push})`, transformOrigin: '50% 48%'}}>
        <Img src={staticFile('rare-red.jpg')} style={{width: '100%', height: '100%', objectFit: 'cover', filter: `brightness(${0.75 + pulse * 0.35}) saturate(1.2)`}} />
        <AbsoluteFill style={{background: `conic-gradient(from ${f * 11}deg at 50% 26%, transparent 0deg, rgba(255,30,20,.55) 18deg, transparent 40deg, transparent 180deg, rgba(255,30,20,.45) 198deg, transparent 222deg)`, mixBlendMode: 'screen', opacity: 0.85}} />
        <div style={{position: 'absolute', left: '50%', top: '30%', height: '44%', width: `${gap * 100}%`, transform: 'translateX(-50%)', background: 'linear-gradient(90deg, rgba(255,40,30,0), #ff3b2f 20%, #fff2ea 50%, #ff3b2f 80%, rgba(255,40,30,0))', filter: 'blur(6px)', mixBlendMode: 'screen'}} />
      </AbsoluteFill>
      <Sparks n={90} cx={640} cy={380} from={8} colors={['#ffb36b', '#ff4a2a', '#fff1d6']} seed="r" />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,.85) 100%)'}} />
      <Bands f={f} c1="#E3261B" c2="#0b0b0b" />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: tIn * tOut, transform: `scale(${1.6 - 0.6 * tIn + (1 - tOut) * 0.4})`}}>
        <div style={{fontFamily: 'Dela', color: '#ffd9cc', fontSize: 26, letterSpacing: 10, marginBottom: 18, textShadow: '0 0 18px #ff2a1a'}}>КОД КРАСНЫЙ</div>
        <Glitch text="ТАЙНЫЙ ГРУЗ" size={118} color="#fff" f={f} />
      </AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 50%, #fff 0%, #ff5a3a 60%, #8a0d06 100%)', opacity: flash}} />
    </AbsoluteFill>
  );
};

const Gold: React.FC = () => {
  const f = useCurrentFrame();
  const push = interpolate(f, [0, 108], [1.02, 1.5], {...C, easing: Easing.in(Easing.quad)});
  const amp = interpolate(f, [0, 60, 92, 104], [0.3, 1.5, 7, 1], C);
  const sx = Math.sin(f * 1.6) * amp, sy = Math.cos(f * 2.2) * amp;
  const rays = interpolate(f, [0, 40, 100], [0.25, 0.7, 1], C);
  const flash = interpolate(f, [92, 100, 108], [0, 1, 1], C);
  const tIn = interpolate(f, [22, 36], [0, 1], {...C, easing: Easing.out(Easing.back(1.8))});
  const tOut = interpolate(f, [84, 96], [1, 0], C);
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <style>{fontCss}</style>
      <AbsoluteFill style={{transform: `translate(${sx}px,${sy}px) scale(${push})`, transformOrigin: '47% 50%'}}>
        <Img src={staticFile('rare-gold.jpg')} style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'saturate(1.15) contrast(1.05)'}} />
        <AbsoluteFill style={{background: `repeating-conic-gradient(from ${f * 1.4}deg at 47% 50%, rgba(255,214,110,.42) 0deg 4deg, transparent 4deg 14deg)`, mixBlendMode: 'screen', opacity: rays, maskImage: 'radial-gradient(circle at 47% 50%, #000 0%, transparent 70%)', WebkitMaskImage: 'radial-gradient(circle at 47% 50%, #000 0%, transparent 70%)'}} />
      </AbsoluteFill>
      {Array.from({length: 120}).map((_, i) => {
        const x = random('dx' + i) * 1280, y0 = random('dy' + i) * 760;
        const y = (y0 - f * (0.6 + random('ds' + i) * 2.2) + 760) % 760;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(f * 0.2 + i));
        const sz = 1.5 + random('dz' + i) * 3.5;
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: sz, height: sz, borderRadius: 9, background: '#ffe39a', opacity: tw * 0.9, boxShadow: '0 0 8px #ffcf5a'}} />;
      })}
      {Array.from({length: 9}).map((_, i) => {
        const st = 30 + i * 7;
        const t = interpolate(f, [st, st + 34], [0, 1], C);
        if (t <= 0) return null;
        const ang = random('ca' + i) * Math.PI * 2;
        const dist = 260 + random('cd' + i) * 420;
        const x = 600 + Math.cos(ang) * dist * t, y = 360 + Math.sin(ang) * dist * 0.6 * t;
        const s = 0.12 + t * (0.7 + random('cs' + i) * 0.9);
        return <Img key={i} src={staticFile('seal.webp')} style={{position: 'absolute', left: x - 110, top: y - 120, width: 220, transform: `scale(${s}) rotateY(${f * 14 + i * 40}deg) rotate(${i * 23}deg)`, opacity: interpolate(t, [0, 0.1, 0.85, 1], [0, 1, 1, 0]), filter: 'drop-shadow(0 0 18px rgba(255,200,80,.8))'}} />;
      })}
      <Sparks n={70} cx={600} cy={360} from={20} colors={['#fff4c7', '#ffd15c', '#ffb02e']} seed="g" spread={0.8} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,.8) 100%)'}} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: tIn * tOut, transform: `scale(${1.5 - 0.5 * tIn + (1 - tOut) * 0.5})`}}>
        <div style={{fontFamily: 'Dela', fontSize: 26, letterSpacing: 10, color: '#fff3cf', marginBottom: 14, textShadow: '0 0 20px #ffb300'}}>КОД ЗОЛОТОЙ</div>
        <div style={{position: 'relative', fontFamily: 'Dela', fontSize: 120, lineHeight: 1.1, whiteSpace: 'nowrap'}}>
          <div style={{position: 'absolute', inset: 0, color: '#3a2200', transform: 'translateY(7px)', textShadow: '0 0 40px rgba(255,180,40,.7)'}}>ОСОБЫЙ ГРУЗ</div>
          <div style={{position: 'relative', backgroundImage: `linear-gradient(100deg, #b07a10 0%, #ffd45c 30%, #fffbe6 ${30 + ((f * 3) % 50)}%, #ffc233 75%, #a06a00 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent'}}>ОСОБЫЙ ГРУЗ</div>
        </div>
        <div style={{fontFamily: 'Dela', fontSize: 22, letterSpacing: 8, color: '#ffe7a8', marginTop: 18}}>НОЖИ · ПЕРЧАТКИ · КОНТРАБАНДА</div>
      </AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 50%, #fffdf2 0%, #ffd66b 55%, #a86a00 100%)', opacity: flash}} />
    </AbsoluteFill>
  );
};

const Root: React.FC = () => (
  <>
    <Composition id="Red" component={Red} durationInFrames={96} fps={30} width={1280} height={720} />
    <Composition id="Gold" component={Gold} durationInFrames={108} fps={30} width={1280} height={720} />
  </>
);
registerRoot(Root);
