import * as T from 'three';
import * as S from './shaders.mjs';
import {makeSurfaceTexture} from '../../grade/surface.mjs';
import {winterPlantTexture} from '../../grade/winterBotany.mjs';
import {leafTexture} from '../../grade/trees.mjs';
import {build} from '../../grade/site.mjs';
import {campusMeshes,viewFilter,hiddenByBuilding} from '../../grade/visibility.mjs';
import {bakeIndirect,lampAtlas} from './irradiance.mjs';
const {sin,cos,PI,max,min,round,floor}=Math;
function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
function occlusionMap(data){
 const w=3584,h=4096,g=canvas(w,h),fx=w/448,fy=h/552;
 // Project a family of nested penumbrae to a ground-space atlas, then add the luminaires.
 g.fillStyle='red';g.fillRect(0,0,w,h);
 // R and G share the longer south projection. B/A keep the wear grid.
 g.save();g.scale(1,552/752);
 for(let [x,z,a,b,d,s] of data.ao){
  let X=(x+192)*fx,Y=(z+296)*fy;
  g.fillStyle='rgba(0,0,0,'+(1-Math.pow(1-s,.125))+')';
  for(let i=1;i<=8;i++){let pad=(i/8)**1.85*d;g.fillRect(X-(a*.5+pad)*fx,Y-(b*.5+pad)*fy,(a+2*pad)*fx,(b+2*pad)*fy)}
 }
 for(let [x,z,h,r] of data.plants){
  if(x<-192||x>256||z>456||z< -296)continue;
  let X=(x+192)*fx,Y=(z+296)*fy;
  let gg=g.createRadialGradient(X,Y,0,X,Y,r*fx*1.42);gg.addColorStop(0,'rgba(0,0,0,.39)');gg.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gg;
  g.fillRect(X-r*fx*1.45,Y-r*fx*1.45,2.9*r*fx,2.9*r*fx)
 }
 g.globalCompositeOperation='lighter';
 for(let [x,z,a,b,s] of data.lights){
  g.save();g.translate((x+192)*fx,(z+296)*fy);g.scale(a*fx,b*fy);
  let grad=g.createRadialGradient(0,0,0,0,0,.86);
  grad.addColorStop(0,'rgba(0,255,0,'+s+')');grad.addColorStop(.3,'rgba(0,255,0,'+s*.39+')');grad.addColorStop(1,'rgba(0,255,0,0)');
  g.fillStyle=grad;g.fillRect(-1,-1,2,2);g.restore()
 }
 g.restore();
 let t=new T.CanvasTexture(g.canvas);t.flipY=false;return t
}
const mat=(v,f,u,opt={})=>new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,glslVersion:T.GLSL3,...opt});
const wrap=o=>Object.fromEntries(Object.entries(o).map(([k,value])=>[k,{value}]));
const set=(u,o)=>{for(let k in o)u[k].value=o[k]};
function textSigns(data,scene,U){
 let g=canvas(2048,4096),geometry=new T.BufferGeometry(),pts=[],uv=[],ink=[],ind=[],row=0,col=0;
 for(let {text,x,y,z,w,h,dir,color,style} of data.signs){
  let dw=min(950,max(128,round(118*w))),dh=120;
  if(col+dw+12>2048){row+=dh+8;col=0}
  if(row+dh>4096)throw Error('标识图集空间不足');
  g.save();g.fillStyle=color;g.textBaseline='middle';g.textAlign='center';
  g.font=(style==='serif'?'bold 99px KaiTi,SimSun,serif':'400 92px "Microsoft YaHei",sans-serif');
  if(style==='strong'||style==='lit')g.font='bold 96px "Microsoft YaHei",sans-serif';
  g.translate(col+dw/2,row+dh/2+3);
  g.scale((dw*.95)/g.measureText(text).width,1);
  g.fillText(text,0,0);g.restore();
  let p=new T.Vector3(x,y,z),a=new T.Vector3(w/2,0,0),b=new T.Vector3(0,h/2,0);
  if(dir==='e')a.set(0,0,-w/2);
  if(dir==='n')a.set(-w/2,0,0);
  if(dir==='w')a.set(0,0,w/2);
  if(dir==='westDown'){a.set(0,-w/2,0);b.set(0,0,h/2)}
  if(dir==='vertical'){a.set(0,-w/2,0);b.set(0,0,-h/2)}
  if(dir==='ground')b.set(0,0,-h/2);
  if(dir==='floor'){a.set(0,0,w/2);b.set(h/2,0,0)}
  let k=pts.length/3;
  for(let [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
   pts.push(...p.clone().addScaledVector(a,i*2-1).addScaledVector(b,j*2-1).toArray());
   ink.push(style==='lit'?1:0);
   uv.push((col+i*dw)/2048,1-(row+(1-j)*dh)/4096);
  }
  ind.push(k,k+1,k+2,k,k+2,k+3);col+=dw+10;
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(pts,3));geometry.setIndex(ind);
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.setAttribute('shine',new T.Float32BufferAttribute(ink,1));
 let mesh=new T.Mesh(geometry,mat(`in float shine;out vec2 st;out float eye;out float floorInk;out float litInk;
 void main(){st=uv;litInk=shine;floorInk=1.-step(.1,position.y);vec4 p=viewMatrix*vec4(position,1.);eye=-p.z;gl_Position=projectionMatrix*p;}`,`
 in vec2 st;in float eye;in float floorInk;in float litInk;uniform sampler2D label;uniform float uMode;
 layout(location=0)out vec4 c;layout(location=1)out vec4 d;
 void main(){vec4 a=texture(label,st);if(a.a<.35)discard;a.rgb=clamp(a.rgb,0.,1.);
 vec3 col=uMode>1.5?vec3(.21):pow(a.rgb,vec3(2.2))*(uMode>.5?.91:1.21);
 if(uMode<1.5)col*=1.+litInk*1.33;
 if(uMode<1.5&&floorInk>.5)col*=uMode>.5?.126:.89;
 c=vec4(col,log(.02+col.g));d=vec4(0.,0.,1.,eye);}
 `,{label:{value:Object.assign(new T.CanvasTexture(g.canvas),{anisotropy:8})},uMode:U.uMode},{side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
 scene.add(mesh);return mesh
}
export function init(canvas){
 const gl=new T.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:false,alpha:false,stencil:false});
 if(!gl.extensions.has('EXT_color_buffer_float'))throw Error('此设备无法创建 HDR 缓冲区，请启用浏览器图形加速。');
 const ctx=gl.getContext(), ext=ctx.getExtension('WEBGL_debug_renderer_info');
 const gpu=ext?ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL):'WebGL 2';
 const dedicated=/NVIDIA|Radeon RX|Intel.*Arc/i.test(gpu);
 gl.setClearColor(0,0);gl.autoClear=true;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(56,1,.2,830);
 const rt=(w,h,opts={})=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false,...opts});
 const mips={type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter};
 const skyMap=new T.WebGLCubeRenderTarget(1024,{...mips,depthBuffer:false}),envMap=new T.WebGLCubeRenderTarget(1024,{...mips});
 const sunSize=dedicated?6144:4096;
 const sunRT=new T.WebGLRenderTarget(sunSize,sunSize,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(sunSize,sunSize,T.UnsignedIntType)});
 const wideRT=new T.WebGLRenderTarget(4096,4096,{type:T.UnsignedByteType,depthTexture:new T.DepthTexture(4096,4096,T.UnsignedIntType)});
 function buffers(){
  const mirrorRT=rt(4,4,{...mips,depthBuffer:true}),facadeRT=rt(4,4,{...mips,depthBuffer:true});
 const frame=rt(4,4,{depthBuffer:true,count:2,...mips});
 frame.textures[1].generateMipmaps=false;frame.textures[1].minFilter=T.NearestFilter;frame.textures[1].magFilter=T.NearestFilter;
  return {mirrorRT,facadeRT,frame,giRT:rt(4,4),last:rt(4,4),next:rt(4,4)}
 }
 // Separate buffers for stills and two travel resolutions. WebGL allocates
 // storage only on first use. Changing gears doesn't resize a live texture.
 const study=buffers(),motion=buffers(),economy=buffers();
 let {mirrorRT,facadeRT,frame,giRT,last,next}=study;
 let expA=rt(1,1),expB=rt(1,1);
 const U=wrap({uMode:0,uSeason:0,uWinter:false,uDormMirror:false,uWinterPlants:winterPlantTexture(T),uPass:0,uFast:false,uRibPhase:new T.Vector3(),uWideVP:new T.Matrix4(),uWideShadow:null,uSky:skyMap.texture,uCity:null,uShadow:null,uRadiance:null,uSurface:makeSurfaceTexture(T),uLeaves:leafTexture(T),uPetals:leafTexture(T,true),uGround:null,uSunVP:new T.Matrix4(),uMirrorVP:new T.Matrix4(),uGlassVP:new T.Matrix4(),uFacade:null,uScreenGlass:false,uSun:new T.Vector3(),uMirror:null});
 const primary=mat(S.objVert,S.objFrag,U,{side:T.DoubleSide}),depth=mat(S.objVert,S.depthFrag,U,{side:T.DoubleSide});
 const {parts,emit}=campusMeshes(scene,primary);
 const data=build({emit,webLOD:true});
 const solid=mat(S.objVert,S.objFrag,U,{side:T.DoubleSide,defines:{CAMPUS_SOLID:1}});
 for(const m of parts)if(!m.userData.masked)m.material=solid;
 const visibility=viewFilter(parts,primary);
 U.uGround.value=occlusionMap(data);
 const label=textSigns(data,scene,U);
 const auraG=new T.BufferGeometry(),points=[],size=[],uvs=[],ndx=[];
 for(let [x,y,z,w] of data.info){
  let i=points.length/3;
  for(let j=0;j<4;j++){points.push(x,y,z);size.push(w);uvs.push((j===1||j===2)?1:0,j>1?1:0)}
  ndx.push(i,i+1,i+2,i,i+2,i+3)
 }
 auraG.setAttribute('position',new T.Float32BufferAttribute(points,3));auraG.setAttribute('radius',new T.Float32BufferAttribute(size,1));
 auraG.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));auraG.setIndex(ndx);
 let aura=new T.Mesh(auraG,mat(S.auraV,S.auraF,{}, {transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.AddEquation,depthWrite:false}));aura.renderOrder=10;scene.add(aura);
 const skyBox=new T.BoxGeometry(2,2,2),sky=new T.Mesh(skyBox,mat(S.skyVert,S.skyFrag,U,{side:T.BackSide,depthWrite:false,depthFunc:T.LessEqualDepth}));
 sky.renderOrder=8;sky.frustumCulled=false;scene.add(sky);
 const bakeScene=new T.Scene(),baker=new T.Mesh(skyBox,mat(S.skyVert,S.skyBake,U,{side:T.BackSide,depthWrite:false,depthTest:false}));baker.frustumCulled=false;bakeScene.add(baker);
 const skyCam=new T.CubeCamera(.1,810,skyMap),cubeCam=new T.CubeCamera(.23,810,envMap);cubeCam.position.set(1,7,-37);
 const sunCam=new T.OrthographicCamera(-121,121,121,-121,1,524);
 const wideCam=new T.OrthographicCamera(-329,329,329,-329,1,1060);
 const screen=new T.Scene(),screenCam=new T.OrthographicCamera(-1,1,1,-1,0,1),panel=new T.Mesh(new T.PlaneGeometry(2,2));screen.add(panel);panel.frustumCulled=false;
 const shared=wrap({hdr:frame.textures[0],gbuf:frame.textures[1],toView:new T.Vector2(),lensShift:new T.Vector2(),previous:null,uMix:1,occlusion:giRT.texture,expTex:null,px:new T.Vector2(),tick:0,walk:0,hasGI:true,exposureEV:0,isoGrain:1,trial:new T.Matrix4(),shutter:0});shared.uMode=U.uMode;
 function full(f){return mat(S.quadVert,f,shared,{depthTest:false,depthWrite:false})}
 let stillFrames=0;shared.uFast=U.uFast;shared.still={value:null};shared.history={value:0};const resolveFull=full(S.resolveFrag);const ssGi=full(S.giFrag),autoExp=full(S.exposure),grade=full(S.compose);
 function pass(shader,target){gl.setRenderTarget(target);panel.material=shader;gl.render(screen,screenCam)}
 const irRT=rt(1120,1380);
 const probes=mat(S.quadVert,bakeIndirect,wrap({uMode:0,uWideVP:U.uWideVP.value,uWideInverse:new T.Matrix4(),uWideDepth:wideRT.depthTexture,uWideFlux:wideRT.texture,uFlux:sunRT.texture,uDepth:sunRT.depthTexture,uLamps:lampAtlas(T,data),uVP:U.uSunVP.value,uInverse:new T.Matrix4(),uSun:U.uSun.value}),{depthTest:false,depthWrite:false});
 function active(o){return o.userData.season!==(mode===3||mode===6||mode===8?-1:1)}
 let mode=-1,reset=true,ww,hh,scale=1;
 let fast=false,hold=0,slow=0,stable=0,reduced=false,ema=.0167,quality='smooth';
 let reflectionFrame=-100,glassFrame=-100,hasHistory=false;
 function fit(buf,w,h,low){
  buf.frame.setSize(w,h);
  buf.last.setSize(w,h);buf.next.setSize(w,h);
  const gi=low?.4:dedicated?.94:.76,water=low?.46:.74,facade=low?.38:dedicated?.94:.72;
  buf.giRT.setSize(round(w*gi),round(h*gi));
  buf.mirrorRT.setSize(round(w*water),round(h*water));
  buf.facadeRT.setSize(round(w*facade),round(h*facade))
 }
 function activate(low){
  fast=low;
  ({mirrorRT,facadeRT,frame,giRT,last,next}=low?(reduced?economy:motion):study);
  ww=frame.width;hh=frame.height;
  shared.px.value.set(1/ww,1/hh);
  set(shared,{hdr:frame.textures[0],gbuf:frame.textures[1],occlusion:giRT.texture,uFast:low});
  stillFrames=0;hasHistory=false;reflectionFrame=glassFrame=-100
 }
 function resize(q=scale){
  scale=q;
  const smooth=quality==='smooth',area=innerWidth*innerHeight;
  const bound=gl.capabilities.maxTextureSize/max(1,innerWidth,innerHeight);
  const pixels=smooth?(dedicated?4096000:2073600):quality==='auto'?(dedicated?4096000:2600000):dedicated?6998400:4160000;
  const density=smooth?max(1,devicePixelRatio):max(devicePixelRatio,dedicated?1.5:1.25);
  const s=min(density,Math.sqrt(pixels/area),bound)*q;
  const w=max(4,round(innerWidth*s)),h=max(4,round(innerHeight*s));
  cam.aspect=max(1,innerWidth)/max(1,innerHeight);cam.updateProjectionMatrix();
  gl.setSize(w,h,false);fit(study,w,h,false);
  const budget=smooth?(dedicated?4096000:1440000):dedicated?3686400:1840000;
  for(const [buf,factor] of [[motion,1],[economy,dedicated?.82:.80]]){
   const ratio=min(s,Math.sqrt(budget/area)*q)*factor;
   fit(buf,max(4,round(innerWidth*ratio)),max(4,round(innerHeight*ratio)),true)
  }
  activate(smooth);cut=true
 }
 function setQuality(q){
  if(!['auto','smooth','fine'].includes(q)||q===quality)return;
  quality=q;reduced=false;slow=stable=0;ema=.0167;resize()
 }
 function adapt(dt,moving,capture){
  // Keep the same render path when the mouse pauses between input packets.
  // The balanced preset alone switches to the still path after settling.
  if(cut||reset)hold=0;else if(moving)hold=.3;else hold=max(0,hold-dt);
  const low=!capture&&(quality==='smooth'||(quality==='auto'&&hold>0));
  if(fast!==low){activate(low);slow=stable=0;ema=.0167;return}
  if(low&&reduced&&!moving&&hold<=0){reduced=false;slow=stable=0;ema=.0167;activate(true);return}
  if(!low||!moving||cut||reset)return;
  ema+=(min(dt,.05)-ema)*.12;
  slow=ema>.0195?slow+1:max(0,slow-1);
  stable=ema<.0174?stable+1:0;
  if((!reduced&&slow>=12)||(reduced&&stable>=280)){
   reduced=!reduced;slow=stable=0;ema=.0167;activate(true)
  }
 }
 function setMode(m){
  if(m===mode)return;mode=m;
  const night=m===1||m===5||m===6||m===7||m===8;
  set(U,{uMode:night?1:m===2?2:0,uSeason:m===8?1:m,uWinter:m===3||m===6||m===8,uDormMirror:false,uCity:null,uMirror:null,uShadow:null,uWideShadow:null,uFacade:null,uScreenGlass:false});
  activate(false);hold=0;
  skyCam.update(gl,bakeScene);
  let sun=U.uSun.value;
  if(m===4)sun.set(-1,.063,.195);else if(m===5||m===7)sun.set(-1,.029,.13);
  else if(m===6)sun.set(-.96,.483,.123);else if(m===1||m===8)sun.set(-1,.05,.16);else if(m===3)sun.set(-.49,.525,.87);else sun.set(.57,.85,.68);
  sun.normalize();sunCam.position.copy(sun).multiplyScalar(245).add(new T.Vector3(0,0,-39));sunCam.lookAt(0,0,-39);sunCam.updateMatrixWorld(true);U.uSunVP.value.multiplyMatrices(sunCam.projectionMatrix,sunCam.matrixWorldInverse);
  wideCam.position.copy(sun).multiplyScalar(503).add(new T.Vector3(17,0,-24));
  wideCam.lookAt(17,0,-24);wideCam.updateMatrixWorld(true);
  U.uWideVP.value.multiplyMatrices(wideCam.projectionMatrix,wideCam.matrixWorldInverse);
  scene.overrideMaterial=depth;aura.visible=sky.visible=label.visible=false;
  visibility.restore(active);
  for(const o of parts)o.visible=o.userData.active&&(o.castShadow||o.userData.land);
  gl.setRenderTarget(sunRT);gl.render(scene,sunCam);
  gl.setRenderTarget(wideRT);gl.render(scene,wideCam);gl.setRenderTarget(null);
  probes.uniforms.uWideInverse.value.copy(U.uWideVP.value).invert();
  scene.overrideMaterial=null;sky.visible=label.visible=true;aura.visible=night&&m!==5;
  probes.uniforms.uInverse.value.copy(U.uSunVP.value).invert();probes.uniforms.uMode.value=U.uMode.value;
  pass(probes,irRT);gl.setRenderTarget(null);
  set(U,{uShadow:sunRT.depthTexture,uWideShadow:wideRT.depthTexture,uPass:2,uRadiance:irRT.texture});
  for(let o of parts)o.visible=active(o)&&parseInt(o.name)>6;
  cubeCam.update(gl,scene);
  for(let o of parts)o.visible=active(o);set(U,{uPass:0,uCity:envMap.texture});
  reset=true
 }
 const facadeCam=cam.clone(),facadeBounds=new T.Box3(new T.Vector3(-10.84,0,-45.63),new T.Vector3(9.06,10.42,-45.47));
 const dormBounds=new T.Box3(new T.Vector3(100.50,.2,-19.3),new T.Vector3(100.69,5.2,13.4));
 const frustum=new T.Frustum(),waterBounds=new T.Box3(new T.Vector3(21,.05,21),new T.Vector3(40,.4,26));
 const plazaBounds=new T.Box3(new T.Vector3(-225,-1,-350),new T.Vector3(270,.45,310));
 const mirrorCam=cam.clone(),oldVP=new T.Matrix4(),currentVP=new T.Matrix4();
 let counter=0,cut=true;
 const lens={lock:false,grain:1,ev:0};
 function discontinuity(){cut=true;stillFrames=0}
 function meter(){
  const u=new Uint16Array(4);gl.readRenderTargetPixels(expA,0,0,1,1,u);
  return Array.from(u,T.DataUtils.fromHalfFloat)
 }
 // Retain jitter on a still for accumulation. While orbiting the fine seams
 // and signs of the arena no history is accumulated, so sample at pixel centres.
 const hallBounds=new T.Box3(new T.Vector3(5.2,.03,75.2),new T.Vector3(97.2,28.2,237.1));
 const aimAtHall=new T.Ray();
 function render(dt,walk,moving=false,capture=false){
  adapt(dt,moving,capture);
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  if(moving||reset||cut)stillFrames=0;
  currentVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  // Static world reprojection uses linear eye depth. Never smear a cut or a preset change.
  shared.trial.value.multiplyMatrices(oldVP,cam.matrixWorld);
  shared.shutter.value=Number(hasHistory&&!cut&&!reset&&walk&&moving);
  shared.exposureEV.value=lens.ev;shared.isoGrain.value=lens.grain;
  oldVP.copy(currentVP);
  const halton=[[0,0],[-.25,.167],[.25,-.388],[-.375,-.057],[.125,.278],[-.125,-.278],[.375,.056],[-.4375,.39],[.0625,-.466],[.3125,.31],[-.3125,-.317],[.438,-.175]];
  const j=halton[(moving&&!cut&&!reset?counter:stillFrames)%halton.length], jitter=moving?.62:.91;
  const ribMotion=moving&&!capture;
  let sample=jitter;
  if(ribMotion){
   aimAtHall.origin.copy(cam.position);cam.getWorldDirection(aimAtHall.direction);
   if(aimAtHall.intersectsBox(hallBounds))sample=0
  }
  U.uRibPhase.value.set(ribMotion?j[0]*sample:0,ribMotion?j[1]*sample:0,Number(ribMotion));
  shared.lensShift.value.set(cam.projectionMatrix.elements[8],cam.projectionMatrix.elements[9]);
  cam.projectionMatrix.elements[8]+=j[0]*2*sample/ww;cam.projectionMatrix.elements[9]+=j[1]*2*sample/hh;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  shared.history.value=stillFrames/(stillFrames+1);shared.still.value=last.texture;
  if(mode!==2){
   frustum.setFromProjectionMatrix(currentVP);
   const water=mode===1||mode===6?frustum.intersectsBox(plazaBounds):(mode===0||mode===4||mode===5||mode===7)&&frustum.intersectsBox(waterBounds);
   const lobby=cam.position.x>46&&cam.position.x<100.56&&frustum.intersectsBox(dormBounds)&&!hiddenByBuilding(cam.position,dormBounds);
   const seen=lobby||(cam.position.z> -45.35&&frustum.intersectsBox(facadeBounds)&&
    (!fast||facadeBounds.distanceToPoint(cam.position)<68)&&!hiddenByBuilding(cam.position,facadeBounds));
   if(!water)reflectionFrame=-100;
   if(!seen)glassFrame=-100;
   if(lobby!==U.uDormMirror.value){glassFrame=-100;U.uDormMirror.value=lobby}
   // A saved reflection keeps its own projection. Reprojection on the actual
   // plane lets slower glass updates follow rotation without delayed panning.
   const first=cut||reset||!hasHistory,keep=stillFrames<4;
   if(water&&(first||reflectionFrame<0||(keep&&(!fast||counter-reflectionFrame>=3||stillFrames===1)))){
   reflectionFrame=counter;
   mirrorCam.copy(cam);
   let f=cam.getWorldDirection(new T.Vector3());f.y*=-1;
   mirrorCam.position.y=.08-cam.position.y;
   mirrorCam.up.set(0,1,0).applyQuaternion(cam.quaternion);
   mirrorCam.up.y*=-1;
   mirrorCam.lookAt(f.add(mirrorCam.position));mirrorCam.updateMatrixWorld(true);
   U.uMirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse);
   visibility.select(mirrorCam,cam.position,fast,1);
   set(U,{uMirror:null,uPass:1});
   gl.setRenderTarget(mirrorRT);gl.render(scene,mirrorCam);
   // Independent planar capture on the recessed entrance. The adjacent
   // plaza, tree canopies and undersides then track the viewer's translation.
   }
   if(seen&&(first||glassFrame<0||(keep&&(!fast||(counter!==reflectionFrame&&(counter-glassFrame>=4||stillFrames===2)))))){
    glassFrame=counter;
    facadeCam.copy(cam);
    let g=cam.getWorldDirection(new T.Vector3());
    facadeCam.up.set(0,1,0).applyQuaternion(cam.quaternion);
    if(lobby){
      g.x*=-1;facadeCam.up.x*=-1;facadeCam.position.x=201.20-cam.position.x
    }else{
      g.z*=-1;facadeCam.up.z*=-1;facadeCam.position.z=-91.18-cam.position.z
    }
    facadeCam.lookAt(g.add(facadeCam.position));facadeCam.updateMatrixWorld(true);
    U.uGlassVP.value.multiplyMatrices(facadeCam.projectionMatrix,facadeCam.matrixWorldInverse);
    visibility.select(facadeCam,cam.position,fast,lobby?3:2);
    set(U,{uFacade:null,uScreenGlass:false,uPass:3});
    gl.setRenderTarget(facadeRT);gl.render(scene,facadeCam)
   }
   set(U,{uMirror:mirrorRT.texture,uPass:0,uScreenGlass:seen,uFacade:seen?facadeRT.texture:null})
  }
  visibility.select(cam,cam.position,fast,0);gl.setRenderTarget(frame);gl.render(scene,cam);
  const t=Math.tan(cam.fov*PI/360);shared.toView.value.set(t*cam.aspect,t);
  if(shared.hasGI.value)pass(ssGi,giRT);
  set(shared,{uMix:(reset||(cut&&!lens.lock))?1:lens.lock?0:min(.2,dt),previous:expA.texture,walk:Number(walk),tick:counter++});
  pass(autoExp,expB);reset=cut=false;hasHistory=true;
  [expA,expB]=[expB,expA];shared.expTex.value=expA.texture;pass(grade,next);shared.still.value=next.texture;pass(resolveFull,null);[last,next]=[next,last];if(!moving)stillFrames=min(stillFrames+1,24)
 }
 resize();return {cam,gpu,dedicated,data,render,resize,setMode,setQuality,gl,scene,T,shared,lens,meter,discontinuity,resetExposure(){reset=true}}
}
