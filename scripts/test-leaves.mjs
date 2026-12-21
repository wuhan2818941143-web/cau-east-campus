// Reproduce the summer close-up at 00:27.30 without changing the public app.
// Hold wind and the camera still while advancing the sun at the film's rate.
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,
  args:['--force-high-performance-gpu','--use-angle=d3d11','--disable-background-networking']});
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message.slice(0,300)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
 const url=server.resolvedUrls.local[0];
 await page.route(url,route=>route.fulfill({contentType:'text/html',
  body:'<!doctype html><canvas></canvas><span id="status"></span>'}));
 await page.goto(url);
 const stats=await page.evaluate(async()=>{
  const {init}=await import('/engine.mjs');
  const canvas=document.querySelector('canvas');
  const e=await init(canvas,'auto'),c=e.cam;
  e.setWind(0);e.lens.grain=0;e.lens.ev=.066;
  // A winter start must not prime the leaf shader. From well above the
  // canopy, the first summer pass registers one empty template, then none.
  const shoots=e.scene.children.filter(m=>m.geometry?.getAttribute('socket'));
  const warmup=[];
  c.position.set(0,150,0);c.lookAt(0,0,-1);
  for(const mode of [8,0,0]){
   e.setMode(mode);
   e.render(1/60,true,true);
   warmup.push(shoots.filter(m=>m.visible).map(m=>m.geometry.instanceCount))
  }
  e.discontinuity();e.resetExposure();
  const ease=i=>{const u=i/224;return u*.68+u*u*(3-2*u)*.32};
  const t=ease(54);
  c.near=.085;c.fov=49.9-3.3*t;
  c.position.set(22.86+.15*t,3.13+.11*t,35.59-.76*t);
  c.lookAt(21.85+.07*t,4.06+.36*t,32.36+.42*t);
  const probe=document.createElement('canvas');
  probe.width=120;probe.height=150;
  const ctx=probe.getContext('2d',{willReadFrequently:true});
  let prev,diff=0,flashes=0,green=0,total=0;
  for(let i=42;i<=58;i++){
   e.setMode(-1,[1,813+98*ease(i),0]);
   for(let j=0;j<3;j++)e.render(1/30,true,j===0,false,0);
   ctx.drawImage(canvas,265,48,240,300,0,0,120,150);
   const d=ctx.getImageData(0,0,120,150).data;
   const y=new Float32Array(120*150);
   for(let k=0;k<y.length;k++){
    const r=d[k*4],g=d[k*4+1],b=d[k*4+2];
    y[k]=.2126*r+.7152*g+.0722*b;
    if(!prev)continue;
    if(g>r&&g>b+12)green++;
    const delta=Math.abs(y[k]-prev[k]);
    diff+=delta;if(delta>10)flashes++;
    total++
   }
   prev=y
  }
  await e.ready();
  return {warmup,green:green/total,mean:diff/total,flashRate:flashes/total}
 });
 console.log('Summer canopy',stats);
 assert.deepEqual(errors,[]);
 assert.deepEqual(stats.warmup,[[],[0],[]],'Prime a single leaf pipeline without drawing any shoots');
 assert(stats.green>.5,'The crop missed the summer canopy');
 assert(stats.mean<2.5&&stats.flashRate<.025,'Unstable leaf shadows under a moving sun');
}finally{
 await browser?.close();
 await server.close()
}
