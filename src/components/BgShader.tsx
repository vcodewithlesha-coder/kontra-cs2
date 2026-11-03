import {useEffect, useRef} from 'react';

const FS = `precision mediump float;
uniform vec2 r; uniform float t; uniform vec2 m;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r; vec2 p=(gl_FragCoord.xy-.5*r)/r.y + m*.04;
  float T=t*.03;
  vec2 q=vec2(fbm(p*1.4+T),fbm(p*1.4-T+3.1));
  float s=fbm(p*2.0+q*1.9+vec2(T*2.,-T*.6));
  vec3 col=vec3(.032,.036,.045);
  col+=vec3(.045,.06,.07)*smoothstep(.38,.95,s);
  float g1=smoothstep(1.25,0.,length(p-vec2(.85,.62)));
  float g2=smoothstep(1.15,0.,length(p-vec2(-.95,-.55)));
  col+=vec3(.62,.2,.04)*g1*pow(s,1.6)*.6 + vec3(.03,.16,.2)*g2*pow(s,1.4)*.55;
  float beam=smoothstep(.06,0.,abs(p.x*.7+p.y*.35-sin(t*.05)*1.2))*.035;
  col+=vec3(.9,.5,.25)*beam*s;
  vec2 e=vec2(uv.x*r.x/r.y,uv.y)*vec2(16.,9.); e.y-=t*.22; e.x+=sin(e.y*.6+t*.2)*.2;
  vec2 id=floor(e); vec2 fp=fract(e)-.5; float rnd=h(id);
  float sp=step(.955,rnd)*smoothstep(.07,0.,length(fp+vec2(sin(t*.6+rnd*6.)*.28,cos(t*.4+rnd*3.)*.2)))*(.55+.45*sin(t*1.7+rnd*40.));
  col+=mix(vec3(1.,.42,.12),vec3(1.,.8,.4),rnd)*sp*.9*(1.-uv.y*.6);
  col*=1.-.4*length(uv-vec2(.5,.45));
  col+=(h(gl_FragCoord.xy+fract(t*7.))-.5)*.02;
  gl_FragColor=vec4(col,1.);
}`;
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

export default function BgShader() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const gl = c.getContext('webgl', {antialias: false, alpha: false, powerPreference: 'low-power'});
    if (!gl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ur = gl.getUniformLocation(pr, 'r'), ut = gl.getUniformLocation(pr, 't'), um = gl.getUniformLocation(pr, 'm');
    const scale = 0.5;
    const resize = () => { const k = innerWidth > 1600 ? 0.4 : scale; c.width = Math.floor(innerWidth * k); c.height = Math.floor(innerHeight * k); gl.viewport(0, 0, c.width, c.height); };
    resize(); addEventListener('resize', resize);
    let mx = 0, my = 0, tx = 0, ty = 0;
    const mm = (e: MouseEvent) => { tx = e.clientX / innerWidth - 0.5; ty = 0.5 - e.clientY / innerHeight; };
    addEventListener('mousemove', mm);
    // экономим GPU: ~30 fps, пауза во время прокрутки и в фоновой вкладке
    let raf = 0, last = 0, scrollAt = 0; const t0 = performance.now();
    const onScroll = () => { scrollAt = performance.now(); };
    addEventListener('scroll', onScroll, {passive: true});
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 33 || document.hidden || now - scrollAt < 220) return; last = now;
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
      gl.uniform2f(ur, c.width, c.height); gl.uniform1f(ut, (now - t0) / 1000); gl.uniform2f(um, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('mousemove', mm); removeEventListener('scroll', onScroll); };
  }, []);
  return (<><canvas ref={ref} className="bgfx" aria-hidden /><div className="bgfx-v" /></>);
}
