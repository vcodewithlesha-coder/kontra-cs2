const path=require('path');
const {bundle}=require('@remotion/bundler');
const {renderMedia,selectComposition}=require('@remotion/renderer');
(async()=>{
  const serveUrl=await bundle({entryPoint:path.join(__dirname,'entry.tsx'),publicDir:path.join(__dirname,'public'),webpackOverride:(c)=>{
    const walk=(rules)=>rules&&rules.forEach(r=>{ if(!r||typeof r!=='object')return;
      const uses=r.use?(Array.isArray(r.use)?r.use:[r.use]):[];
      uses.forEach(u=>{ if(u&&typeof u==='object'&&String(u.loader).includes('esbuild')){u.options={...u.options,tsconfigRaw:{}};} });
      if(r.loader&&String(r.loader).includes('esbuild')) r.options={...r.options,tsconfigRaw:{}};
      if(r.oneOf)walk(r.oneOf); if(r.rules)walk(r.rules);});
    walk(c.module.rules); return c;}});
  for(const [id,out] of [['Red','rare-red.mp4'],['Gold','rare-gold.mp4']]){
    const comp=await selectComposition({serveUrl,id,browserExecutable:process.env.CHROMIUM||undefined});
    await renderMedia({composition:comp,serveUrl,codec:'h264',crf:27,outputLocation:path.join(__dirname,'../public/video/',out),browserExecutable:process.env.CHROMIUM||undefined,concurrency:2});
    console.log('done',id);
  }
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
