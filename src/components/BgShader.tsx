import {useEffect, useRef} from 'react';
import {useStore, type BgKind} from '../store';

/* Живой фон на WebGL: 5 вариантов (настройка «Фон» в профиле). Полразрешения, ~30 fps, пауза при прокрутке и в фоне */

const FS = `precision mediump float;
uniform vec2 r; uniform float t; uniform vec2 m; uniform float k;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
float stars(vec2 fc,float d){vec2 c=floor(fc/1.5);float s=h(c);return step(d,s)*(.4+.6*sin(t*1.6+h(c+3.)*60.));}
vec3 ember(vec2 uv,vec2 p){
  float T=t*.03;
  vec2 q=vec2(fbm(p*1.4+T),fbm(p*1.4-T+3.1));
  float s=fbm(p*2.0+q*1.9+vec2(T*2.,-T*.6));
  vec3 col=vec3(.032,.036,.045);
  col+=vec3(.045,.06,.07)*smoothstep(.38,.95,s);
  float g1=smoothstep(1.25,0.,length(p-vec2(.85,.62)));
  float g2=smoothstep(1.15,0.,length(p-vec2(-.95,-.55)));
  col+=vec3(.62,.2,.04)*g1*pow(s,1.6)*.6+vec3(.03,.16,.2)*g2*pow(s,1.4)*.55;
  col+=vec3(.9,.5,.25)*smoothstep(.06,0.,abs(p.x*.7+p.y*.35-sin(t*.05)*1.2))*.035*s;
  vec2 e=vec2(uv.x*r.x/r.y,uv.y)*vec2(16.,9.);e.y-=t*.22;e.x+=sin(e.y*.6+t*.2)*.2;
  vec2 id=floor(e);vec2 fp=fract(e)-.5;float rnd=h(id);
  float sp=step(.955,rnd)*smoothstep(.07,0.,length(fp+vec2(sin(t*.6+rnd*6.)*.28,cos(t*.4+rnd*3.)*.2)))*(.55+.45*sin(t*1.7+rnd*40.));
  col+=mix(vec3(1.,.42,.12),vec3(1.,.8,.4),rnd)*sp*.9*(1.-uv.y*.6);
  return col;
}
vec3 aurora(vec2 uv,vec2 p){
  float T=t*.05;
  vec3 col=mix(vec3(.012,.02,.035),vec3(.02,.035,.06),uv.y);
  for(int i=0;i<3;i++){
    float fi=float(i);float x=p.x*1.1+fi*.9;
    float wv=sin(x*1.8+T*2.5+fi*2.)*.16+fbm(vec2(x*1.3,T*.8+fi))*.4;
    float y=p.y-(.05+fi*.13)-wv;
    float band=exp(-y*y*(18.+fi*6.))*(.55+.45*fbm(vec2(x*7.,T*3.+fi)));
    float curtain=smoothstep(0.,.35,y+.25)*(.6+.4*sin(x*40.+T*8.+fbm(vec2(x*3.,T))*6.));
    vec3 c=mix(vec3(.12,.95,.55),vec3(.55,.3,1.),fi*.5);
    col+=c*band*(.45+.55*curtain)*.3;
  }
  col+=vec3(.75,.85,1.)*stars(gl_FragCoord.xy,.996)*.45*smoothstep(.2,1.,uv.y);
  return col;
}
vec3 nebula(vec2 uv,vec2 p){
  float T=t*.018;
  vec2 q=vec2(fbm(p*1.1+T),fbm(p*1.1-T+5.2));
  float s=fbm(p*1.6+q*2.2+T);float s2=fbm(p*3.2+q*1.4-T*1.5);
  vec3 col=vec3(.018,.016,.035);
  col+=mix(vec3(.32,.07,.5),vec3(.05,.22,.55),q.x)*pow(s,2.)*.8;
  col+=vec3(.9,.3,.6)*pow(s2,4.)*.4;
  col+=vec3(1.)*stars(gl_FragCoord.xy,.994)*.55;
  return col;
}
vec3 grid(vec2 uv,vec2 p){
  vec3 col=mix(vec3(.06,.02,.08),vec3(.015,.015,.035),uv.y);
  float hz=-.08;vec2 sp=p-vec2(0.,.2);
  float sun=smoothstep(.34,.32,length(sp));
  float stripe=mix(1.,step(.0,sin(sp.y*70.+t*1.2)),smoothstep(.0,-.25,sp.y));
  col+=mix(vec3(1.,.2,.5),vec3(1.,.72,.2),smoothstep(-.3,.3,sp.y))*sun*stripe*.32;
  col+=vec3(1.,.3,.6)*exp(-abs(p.y-hz)*16.)*.22;
  if(p.y<hz){
    float d=hz-p.y;float z=.32/d;
    vec2 gp=vec2(p.x*z*1.6,z+t*.5);
    vec2 f=.5-abs(fract(gp)-.5);
    float wx=z*1.6/r.y*1.6,wy=.32/(d*d)/r.y*1.6;
    float ln=max(1.-smoothstep(0.,wx,f.x),1.-smoothstep(0.,wy,f.y));
    col+=vec3(1.,.22,.68)*ln*.55*exp(-z*.09)*smoothstep(0.,.02,d);
  }else col+=vec3(.9,.8,1.)*stars(gl_FragCoord.xy,.997)*.35;
  return col;
}
vec3 storm(vec2 uv,vec2 p){
  float T=t*.04;
  vec2 q=vec2(fbm(p*1.3+vec2(T,0.)),fbm(p*1.3+vec2(-T,3.)));
  float s=fbm(p*2.2+q*1.6+vec2(T*1.5,0.));
  vec3 col=vec3(.022,.028,.042)+vec3(.05,.07,.1)*smoothstep(.35,.9,s);
  float cyc=fract(t*.12),id=floor(t*.12);
  float fl=(exp(-cyc*45.)+exp(-abs(cyc-.05)*70.)*.7)*step(.3,h(vec2(id,1.)));
  vec2 lp=vec2(h(vec2(id,2.))*1.8-.9,.45);
  col+=vec3(.5,.62,1.)*fl*smoothstep(1.3,0.,length(p-lp))*(s+.2)*1.3;
  float bx=lp.x+(fbm(vec2(p.y*5.,id))-.5)*.35;
  col+=vec3(.85,.9,1.)*smoothstep(.007,0.,abs(p.x-bx))*step(p.y,lp.y)*step(-.6,p.y)*fl*1.8;
  vec2 rp=gl_FragCoord.xy/r.y*vec2(70.,3.);rp.x+=rp.y*.35+t*.6;rp.y+=t*7.;
  col+=vec3(.35,.45,.65)*step(.92,h(floor(rp)))*smoothstep(.35,0.,abs(fract(rp.x)-.5))*.08;
  return col;
}
void main(){
  vec2 uv=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/r.y+m*.04;
  vec3 col=k<.5?ember(uv,p):k<1.5?aurora(uv,p):k<2.5?nebula(uv,p):k<3.5?grid(uv,p):storm(uv,p);
  col*=1.-.4*length(uv-vec2(.5,.45));
  col+=(h(gl_FragCoord.xy+fract(t*7.))-.5)*.02;
  gl_FragColor=vec4(col,1.);
}`;
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
export const BG_KINDS: {v: BgKind; l: string}[] = [
  {v: 'ember', l: 'Угли'}, {v: 'aurora', l: 'Сияние'}, {v: 'nebula', l: 'Туманность'}, {v: 'grid', l: 'Синтвейв'}, {v: 'storm', l: 'Гроза'}, {v: 'off', l: 'Статичный'},
];
const K: Record<string, number> = {ember: 0, aurora: 1, nebula: 2, grid: 3, storm: 4};

export default function BgShader() {
  const bg = useStore((s) => s.settings.bg);
  const ref = useRef<HTMLCanvasElement>(null);
  const live = bg !== 'off' && K[bg] !== undefined;
  useEffect(() => {
    const c = ref.current!;
    if (!live) return;
    const gl = c.getContext('webgl', {antialias: false, alpha: false, powerPreference: 'low-power'});
    if (!gl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ur = gl.getUniformLocation(pr, 'r'), ut = gl.getUniformLocation(pr, 't'), um = gl.getUniformLocation(pr, 'm'), uk = gl.getUniformLocation(pr, 'k');
    gl.uniform1f(uk, K[bg]);
    const resize = () => { const k = innerWidth > 1600 ? 0.4 : 0.5; c.width = Math.floor(innerWidth * k); c.height = Math.floor(innerHeight * k); gl.viewport(0, 0, c.width, c.height); };
    resize(); addEventListener('resize', resize);
    let mx = 0, my = 0, tx = 0, ty = 0;
    const mm = (e: MouseEvent) => { tx = e.clientX / innerWidth - 0.5; ty = 0.5 - e.clientY / innerHeight; };
    addEventListener('mousemove', mm);
    let raf = 0, last = 0, scrollAt = 0, first = true; const t0 = performance.now() - 20000;
    const onScroll = () => { scrollAt = performance.now(); };
    addEventListener('scroll', onScroll, {passive: true});
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!first && (now - last < 33 || document.hidden || now - scrollAt < 220)) return; last = now; first = false;
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
      gl.uniform2f(ur, c.width, c.height); gl.uniform1f(ut, (now - t0) / 1000); gl.uniform2f(um, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('mousemove', mm); removeEventListener('scroll', onScroll);
      gl.deleteBuffer(b); gl.deleteProgram(pr);
    };
  }, [bg, live]);
  return (<><canvas ref={ref} key={live ? 'gl' : 'off'} className={'bgfx bg-' + bg} aria-hidden /><div className="bgfx-v" /></>);
}
