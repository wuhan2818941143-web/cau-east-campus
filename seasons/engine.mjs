// Native WebGPU forward renderer. An HDR scene, two cached solar projections
// and the post chain all stay on one GPUDevice.
import * as T from 'three/webgpu';
import * as N from 'three/tsl';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {snowPack} from './snowpack.mjs';
import {curbSnow} from './drifts.mjs';
import {canopy,sway} from './canopy.mjs';
import {undergrowth,boxwood} from './planting.mjs';
import {presets,skyRig} from './daylight.mjs';
import {resources} from './resources.ts';
import {build,K} from '../grade/site.mjs';
import {batchGround,campusMeshes,viewFilter} from '../grade/visibility.mjs';
import {winterPlantTexture} from '../grade/winterBotany.mjs';
import {leafTexture} from '../grade/trees.mjs';
import {makeSurfaceTexture} from '../grade/surface.mjs';
import {occlusionMap,textSigns} from './maps.mjs';
import radiance from './lighting.wgsl';
import skySource from './atmosphere.wgsl';
import weathering from './wear.wgsl';
import cutouts from './cutouts.wgsl';
import {useFields,fallenLeaves,roadInlets} from './wear.mjs';
import {westShade} from './westShade.mjs';
const lightingSource=radiance.replace('// @wear',weathering).replace('// @westShade',westShade(true));
import {postChain} from './post.mjs';
import {CampusCamera,reverseDepth,drawPerspective} from './depth.mjs';
const {Fn,vec3,vec4,uniform,attribute,texture,uv,cameraPosition,positionWorld,normalLocal,select,mix,If,float,normalize,sampler,wgslFn}=N;
const v=(...a)=>new T.Vector3(...a);
const label=document.getElementById('status');
const progress=async s=>{label.textContent=s;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))};
function hdr(bytes){
 const {width,height,data}=new HDRLoader().setDataType(T.HalfFloatType).parse(bytes.buffer);
 const src=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
 src.wrapS=T.RepeatWrapping;src.magFilter=T.LinearFilter;src.minFilter=T.LinearMipmapLinearFilter;src.generateMipmaps=true;src.needsUpdate=true;return src
}
function nodeMaterial(fragment){
 const m=new T.NodeMaterial();m.fragmentNode=fragment;m.side=T.DoubleSide;m.toneMapped=false;return m
}
function patchGeometry(b){
 const p=b.position;
 const n=new Float32Array(p.length);
 for(let i=0;i<n.length;i++)n[i]=b.normal[i]/127;
 const coords=Uint16Array.from(b.uv,x=>x*257);
 return {...b,normal:n,uv:coords}
}
const palettes=[
 // sun direction, RGB sunlight, diffuse skylight, environment, sunset mix, haze, exposure
 [[-.57,.79,.62],[2.54,2.32,2.02],[.47,.60,.81],2.04,0,.0034,.98],
 [[-.8,.076,.43],[.14,.11,.17],[.096,.136,.23],.18,1,.0046,1.23],
 [[-.62,.76,.5],[1.51,1.44,1.36],[.59,.71,.82],1.3,0,.0027,.97],
 [[-.59,.547,.834],[2.33,2.06,1.72],[.38,.51,.70],1.63,0,.0034,1.03],
 [[-.82,.258,.52],[3.29,1.69,.765],[.41,.47,.61],.85,1,.0046,1.03],
 [[-.92,.109,.26],[.52,.234,.193],[.31,.275,.46],.52,1,.0048,1.10],
 [[-.82,.46,.21],[.13,.17,.257],[.34,.43,.65],.77,0,.0045,1.03],
 [[-1,.095,.12],[.72,.21,.17],[.26,.205,.374],.525,1,.0049,1.16],
 [[-.38,.55,-.73],[.032,.044,.067],[.048,.061,.105],.031,0,.0038,1.32]
];
export function recommendedQuality(){
 // Base the initial choice on actual supersampled pixels. Do not override
 // manual choices on resize or during a tour.
 return innerWidth*innerHeight*Math.max(devicePixelRatio,1.26)**2>3400000?'auto':'fine'
}
export async function init(canvas,quality='fine'){
 if(!navigator.gpu)throw Error('这里没有可用的 WebGPU。请用开启图形加速的 Edge 或 Chrome 打开，或切换至 WebGL 流畅版。');
 const {grassColor,grassNormal,crackedFile,dayFile,duskFile}=await resources();
 const renderer=new T.WebGPURenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance',trackTimestamp:false});
 await renderer.init();
 if(!renderer.backend.isWebGPUBackend)throw Error('浏览器没有提供原生 WebGPU，请开启硬件加速或打开流畅版。');
 const device=renderer.backend.device;
 let error=null;
 device.addEventListener('uncapturederror',e=>{error??=e.error;console.error(e.error.message)});
 renderer.onDeviceLost=()=>canvas.dispatchEvent(new Event('gpucontextlost'));
 const gpu='WebGPU · '+[device.adapterInfo?.vendor,device.adapterInfo?.architecture,'TSL'].filter(Boolean).join(' · ');
 await progress('正在建立地形与建筑');
 const scene=new T.Scene(),cam=new CampusCamera(56,1,.14,1290);
 renderer.setClearColor(0xffffff,1);renderer.outputColorSpace=T.SRGBColorSpace;
 const lens={lock:false,ev:0,grain:1},shared={px:uniform(new T.Vector2())};
 const sun=uniform(v()),key=uniform(v()),sky=uniform(v()),look=uniform(new T.Vector4()),season=uniform(0),climate=uniform(new T.Vector4()),exposure=uniform(1);
 const day=texture(hdr(dayFile)),dusk=texture(hdr(duskFile));
 await progress('正在载入 4K 草坪与绿篱');
 const [lawn,lawnN]=await Promise.all([grassColor,grassNormal].map(async payload=>{
  const t=new T.Texture(await createImageBitmap(new Blob([payload],{type:'image/jpeg'})));
  t.flipY=false;t.anisotropy=8;t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;
  return texture(t)
 }));
 const shrub=texture(boxwood());
 const leaf=texture(leafTexture(T,false,2)),winter=texture(winterPlantTexture(T));
 const scan=new T.Texture(await createImageBitmap(new Blob([crackedFile],{type:'image/jpeg'})));
 scan.flipY=false;scan.wrapS=scan.wrapT=T.RepeatWrapping;scan.anisotropy=8;scan.needsUpdate=true;
 const asphalt=texture(scan);
 const surface=makeSurfaceTexture(T);
 const tile=i=>{
  const {data,width:w}=surface.image;
  const a=new T.DataTexture(data.subarray(i*4*w*w,(i+1)*4*w*w),w,w);
  a.minFilter=T.LinearMipmapLinearFilter;a.magFilter=T.LinearFilter;a.generateMipmaps=true;
  a.wrapS=a.wrapT=T.RepeatWrapping;a.anisotropy=8;a.needsUpdate=true;return texture(a)
 };
 const noise=tile(0),granite=tile(1),wood=tile(2),bark=tile(3);
 // Only the lookup and its mip chain are sampled by the three main passes.
 const solar=uniform(new T.Vector3());
 const atlasSky=new T.RenderTarget(3072,832,{type:T.HalfFloatType,depthBuffer:false});
 atlasSky.texture.wrapS=T.RepeatWrapping;
 atlasSky.texture.generateMipmaps=true;
 atlasSky.texture.minFilter=T.LinearMipmapLinearFilter;
 const environment=texture(atlasSky.texture);
 const skyPass=new T.QuadMesh(nodeMaterial(wgslFn(skySource)(N.screenUV,solar,season,day,dusk,sampler(day),noise,sampler(noise))));
 skyPass.material.depthTest=skyPass.material.depthWrite=false;
 const shadowCams=[194,976].map((span,i)=>{
  const size=i?4096:4096,rt=new T.RenderTarget(size,size,{type:T.UnsignedByteType,depthBuffer:true});
  rt.texture.magFilter=rt.texture.minFilter=T.NearestFilter;
  const camera=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,1,2200);
  // Anchor the solar grid to the polar axis. A vertical up vector rotates
  // the shadow texels rapidly when the sun passes overhead.
  camera.up.set(0,.642788,-.766044);
  camera.coordinateSystem=T.WebGPUCoordinateSystem;
  return {span,rt,camera,matrix:uniform(new T.Matrix4()),tex:texture(rt.texture),center:v(1e4,0,1e4)}
 });
 const primary=new T.NodeMaterial();primary.side=T.DoubleSide;primary.toneMapped=false;
 const {parts,emit}=campusMeshes(scene,primary);
 const use=useFields(),patina=uniform(1),planting=undergrowth(),crowns=canopy();
 const wind=uniform(new T.Vector4(0,.82,0,0));
 const terrainBatch=batchGround(b=>emit(patchGeometry(b)));
 const data=build({emit:b=>{
  use.collect(b);crowns.collect(b);
  if(planting.collect(b))terrainBatch.add(b)
 },webLOD:true,filteredJoints:true});
 terrainBatch.flush();
 use.inlets.push(...roadInlets(data,use.markings,b=>emit(patchGeometry(b))));
 curbSnow(data,use.edges,use.inlets,b=>emit(patchGeometry(b)));
 snowPack(data,b=>emit(patchGeometry(b)));
 fallenLeaves(data,use.edges,b=>emit(patchGeometry(b)));
 for(const m of parts){
  const attrs=m.geometry.attributes;
  attrs.normal.normalized=false;attrs.tint.normalized=true;
  if(m.userData.proxy){m.userData.proxy.attributes.tint.normalized=true;m.userData.proxy.attributes.normal.normalized=false}
 }
 const occ=texture(occlusionMap(data,use));const {geometry,atlas}=textSigns(data);
 await progress('正在准备天空、玻璃与树木');
 const tint=attribute('tint','vec4'),id=tint.a.mul(255).round();
 const foliage=(near=false)=>Fn(()=>{
  const a=uv(),cover=vec4(1).toVar();
  const gx=N.dFdx(a).toVar(),gy=N.dFdy(a).toVar();
  If(id.equal(K.leaf).or(id.equal(K.needles)).or(id.equal(K.ginkgo)),()=>{
   cover.assign(leaf.sample(a).grad(gx,gy));
   const alpha=cover.a.toVar();
   if(near){
    // Strong alpha alone would leave solid cards amongst individual leaves.
    // Thin the masked shoot by its leaf pigment during the handoff.
    const f=N.smoothstep(wind.z.mul(.53),N.max(.01,wind.z),positionWorld.distance(cameraPosition));
    const base=cover.r.div(N.max(cover.a,.04));
    const amount=N.smoothstep(.13,.92,f.add(base.sub(.56).mul(.88)));
    alpha.assign(cover.a.mul(select(id.equal(K.needles).or(wind.z.lessThan(.1)),1,amount)));
   }
   // Preserve fine leaf edges as the alpha mask collapses into its mips.
   // Foreshortened cards can collapse to solid strips even at high
   // resolution. Measure projected anisotropy from the UV Jacobian and
   // thin only those fringes, leaving distant canopy coverage intact.
   const span=N.max(gx.length(),gy.length()).toVar();
   const area=N.abs(gx.x.mul(gy.y).sub(gx.y.mul(gy.x)));
   const ratio=area.div(N.max(.0000000001,span.mul(span)));
   const edge=float(1).sub(N.smoothstep(.045,.255,ratio));
   const threshold=mix(.334,.257,N.smoothstep(.001,.025,span));
   alpha.lessThan(threshold.add(edge.mul(mix(.46,.15,N.smoothstep(.05,.16,span))))).discard();
  });
  If(id.equal(36).or(id.equal(37)).or(id.equal(39)),()=>{
   cover.assign(winter.sample(a).grad(gx,gy));cover.a.lessThan(select(id.equal(36),.146,.368)).discard()
  });
  return cover
 })();
 const shadow=nodeMaterial(Fn(()=>{
  const cover=foliage();
  const z=float(.5).sub(positionWorld.dot(sun).div(2400)),d=z.mul(255);
  return vec4(d.floor().div(255),d.fract(),0,cover.a)
 })());
 // Even a conditional discard can prevent early depth writes. The main
 // opaque pass never clips leaves, drains or the far side of a mirror.
 const solid=wgslFn(lightingSource);
 const clipped=wgslFn(lightingSource.replace('// @cutouts',cutouts));
 const capturePlane=uniform(new T.Vector4()),surfacePlane=uniform(new T.Vector4());
 const mirrorTarget=()=>new T.RenderTarget(4,4,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(4,4,T.FloatType)});
 const liquid=mirrorTarget(),facade=mirrorTarget();
 const waterVP=uniform(new T.Matrix4()),wallVP=uniform(new T.Matrix4());
 const fake=texture(granite.value),waterMap=texture(liquid.texture),wallMap=texture(facade.texture);
 const shade=(point,normal,base,mask,st,secondary=false)=>(mask===null&&!secondary?solid:clipped)(
  point,normal,base,mask??vec4(1),st,cameraPosition,sun,key,sky,look,season,climate,
  shadowCams[0].matrix,shadowCams[1].matrix,shadowCams[0].tex,shadowCams[1].tex,
  environment,sampler(environment),noise,granite,wood,bark,lawn,lawnN,shrub,sampler(lawn),occ,sampler(occ),asphalt,
  secondary?fake:waterMap,secondary?fake:wallMap,waterVP,wallVP,secondary?capturePlane:surfacePlane,patina
 );
 primary.fragmentNode=Fn(()=>shade(positionWorld,normalLocal,tint,null,uv()))();
 const masked=nodeMaterial(Fn(()=>shade(positionWorld,normalLocal,tint,foliage(),uv()))());
 const foliageMaterial=nodeMaterial(Fn(()=>shade(positionWorld,normalLocal,tint,foliage(true),uv()))());
 foliageMaterial.positionNode=sway(N.positionLocal,id,uv(),wind,cameraPosition);
 for(const m of parts){
  const d=m.userData;
  m.material=d.zone===14?foliageMaterial:d.masked?masked:primary
 }
 const reflected=nodeMaterial(Fn(()=>shade(positionWorld,normalLocal,tint,foliage(),uv(),true))());
 const visibility=viewFilter(parts,reflected);
 const signs=new T.Mesh(geometry,nodeMaterial(Fn(()=>{
  const a=texture(atlas);a.a.lessThan(.32).discard();
  const lit=N.max(sky.y.mul(1.5),attribute('shine','float').mul(2.13).add(.26));
  return vec4(a.rgb.pow(2.15).mul(lit),positionWorld.distance(cameraPosition))
 })()));
 signs.material.polygonOffset=true;signs.material.polygonOffsetFactor=-1;signs.material.polygonOffsetUnits=-1;
 signs.renderOrder=1;scene.add(signs);
 const dome=new T.Mesh(new T.SphereGeometry(1120,36,24),nodeMaterial(shade(positionWorld,vec3(0,1,0),vec4(1,1,1,1),vec4(1),vec2zero(),true)));
 function vec2zero(){return N.vec2(0)}
 dome.material.side=T.BackSide;dome.material.depthWrite=false;dome.renderOrder=5;dome.frustumCulled=false;
 scene.add(dome);
 const sunlight=[sun,key,sky,look,climate,shadowCams[0].matrix,shadowCams[1].matrix,shadowCams[0].tex,shadowCams[1].tex];
 const hashSource=lightingSource.slice(lightingSource.indexOf('fn hash2('),lightingSource.indexOf('fn coverage('));
 const shadowFunctions=hashSource+lightingSource.slice(lightingSource.indexOf('fn filterSun('));
 const branches=crowns.attach(scene,wind,sunlight,hashSource,lightingSource.slice(lightingSource.indexOf('fn leafShadow(')));
 const garden=planting.attach(scene,sunlight,shadowFunctions,data.surface.sample,patina,occ.value.image.data,wind);
 // Include instanced vegetation, the dome and signed polygon offsets, but
 // leave the shadow override and screen-space passes outside this set.
 const materials=new Set([reflected]);
 scene.traverse(o=>{if(o.isMesh)materials.add(o.material)});
 materials.forEach(reverseDepth);
 // Keep the four MSAA samples accessible to the contact pass. Resolving
 // half-float radial distance before differentiating it creates visible rings.
 const depthTexture=new T.DepthTexture(4,4,T.FloatType);
 const hdrTarget=new T.RenderTarget(4,4,{type:T.HalfFloatType,depthTexture,samples:4});
 const post=postChain(renderer,hdrTarget,cam,{lens,shared,exposure,look,sun,key,solar,shadow:shadowCams[0]});
 let mode=-1,cut=true,dirty=true,frames=0;
 let fullDetail=false,frozen=false;
 function resize(output4k=false){
  const ultra=quality==='ultra',fine=quality==='fine'||ultra;
  const maxPixels=fine?3840*2160:quality==='auto'?2560000:1450000;
  const s=Math.min(ultra?Infinity:fine?Math.max(devicePixelRatio,1.26):Math.max(1,devicePixelRatio),Math.sqrt(maxPixels/(innerWidth*innerHeight)),device.limits.maxTextureDimension2D/Math.max(innerWidth,innerHeight));
  const w=output4k?3840:Math.max(4,Math.round(innerWidth*s)),h=output4k?2160:Math.max(4,Math.round(innerHeight*s));
  cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setSize(w,h,false);
  hdrTarget.setSize(w,h);
  frozen=output4k;fullDetail=output4k||ultra;
  const scale=fullDetail?.87:fine?.64:quality==='auto'?.52:.41;
  // Both maps are bound even when only one reflection is visible. When
  // switching to 4K or resizing on a dry road, the unused target would
  // otherwise still reference the texture disposed by setSize().
  const current=renderer.getRenderTarget();
  try{
   for(const rt of [liquid,facade]){
    rt.setSize(Math.round(w*scale),Math.round(h*scale));
    renderer.setRenderTarget(rt);renderer.clear(true,true,false)
   }
  }finally{renderer.setRenderTarget(current)}
  shared.px.value.set(1/w,1/h);post.resize(w,h);cut=true
 }
 let envExposure=1,calendar=[1,690,0];
 function setMode(m,controls){
  if(!controls&&mode===m)return;
  mode=m;cut=dirty=true;
  calendar=controls||presets[m];
  if(calendar[2]===3)calendar=[3,calendar[1],3];
  const [year,time,weather]=calendar;
  const rig=skyRig(year,time,weather);
  const [dir,rgb,amb,power,sunset,haze,e]=controls?
    [rig.dir,rig.key,rig.sky,rig.power,rig.sunset,rig.haze,rig.exposure]:palettes[m];
  sun.value.set(...dir).normalize();sky.value.set(...amb);key.value.set(...rgb);
  season.value=m;climate.value.fromArray(rig.climate);
  // Preset shots use the artistic key above. Keep the visible sun aligned
  // with it while allowing twilight and night to cross the horizon.
  const twilight={1:-.08,5:-.019,6:-.047,7:-.04,8:-.4};
  const alt=controls?rig.altitude:(twilight[m]??sun.value.y);
  solar.value.set(alt,controls?rig.overcast:m===6?.82:m===1?.43:0,Math.atan2(dir[2],dir[0]));
  look.value.set(power,sunset,haze,controls?rig.lamp:[1,5,6,7,8].includes(m)?1:0);
  envExposure=e;if(!lens.lock||!frames)exposure.value=e
 }
 function bake(){
  if(dirty){renderer.setRenderTarget(atlasSky);skyPass.render(renderer)}
  const cold=calendar[0]===3,snow=calendar[2]===3;
  const active=o=>{
   const d=o.userData;
   if(d.snow)return snow;
   if(d.cover)return cold?d.zone===23:d.zone===8;
   if(d.zone===30&&cold)return false;
   if(o.name.includes('水渠休眠期'))return cold;
   return d.season!==(cold?-1:1)
  };
  visibility.restore(active);
  dome.visible=signs.visible=false;
  scene.overrideMaterial=shadow;
  for(let i=0;i<shadowCams.length;i++){
   const {span,rt,camera,matrix,center}=shadowCams[i];
   if(i&&!dirty)continue;
   if(i)center.set(-89,8,-38);
   else if(center.distanceToSquared(cam.position)>24**2){
    // Keep the same pivot on consecutive time-of-day updates and head turns.
    center.copy(cam.position).round()
   }
   camera.position.copy(sun.value).multiplyScalar(1024).add(center);camera.lookAt(center);camera.updateMatrixWorld();camera.updateProjectionMatrix();
   matrix.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   for(const m of parts)m.visible=m.userData.active&&m.castShadow&&!m.userData.land;
   renderer.setRenderTarget(rt);renderer.render(scene,camera)
  }
  scene.overrideMaterial=null;dome.visible=signs.visible=true;dirty=false;visibility.restore(active)
 }
 const mirror=new CampusCamera();
 let cached=false;
 function mirrorScene(axis,offset,side,dst,mat){
  mirror.copy(cam);mirror.position[axis]=offset*2-cam.position[axis];
  const forward=cam.getWorldDirection(v());forward[axis]*=-1;
  mirror.up.set(0,1,0).applyQuaternion(cam.quaternion);mirror.up[axis]*=-1;
  mirror.lookAt(forward.add(mirror.position));mirror.updateMatrixWorld(true);
  mat.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
  capturePlane.value.set(axis==='x'?side:0,axis==='y'?side:0,axis==='z'?side:0,-offset*side);
  dome.position.copy(mirror.position);
  visibility.select(mirror,cam.position,!fullDetail,axis==='y'?1:axis==='x'?3:2,capturePlane.value);
  drawPerspective(renderer,dst,scene,mirror)
 }
 // Tight receiver extents in the surveyed coordinates, including the 17.43 m
 // channel. Wet paving uses a separate reference height on rainy days.
 const box=(...b)=>new T.Box3(v(...b.slice(0,3)),v(...b.slice(3)));
 const mirrors=[
  {id:1,b:box(100.48,.6,-18.8,100.7,4.9,12.8),axis:'x',at:100.5,side:-1},
  {id:3,b:box(77,-.2,38.5,171,46,41.1),axis:'z',at:40.88,side:1},
  {id:2,b:box(-32,0,-46.4,54,35.9,-43.6),axis:'z',at:-45.34,side:1}
 ];
 const channel=box(23.48,.15,28.4,41.05,.2,31.8);
 const ground=box(-750,-4,-850,720,8,730);
 const frustum=new T.Frustum(),vp=new T.Matrix4();
 const history=()=>({stamp:-10,tag:0,eye:v(),rot:new T.Quaternion(),fov:0});
 const water=history(),wall=history();
 function refresh(cache,tag,moving){
  // Project from the last *actual* mirror matrix between updates. Pure head
  // turns preserve the geometry, translations invalidate much sooner.
  if(moving&&!cut&&!fullDetail&&tag===cache.tag&&frames-cache.stamp<5&&
     Math.abs(cam.fov-cache.fov)<.6&&cache.eye.distanceToSquared(cam.position)<.115**2&&
     1-Math.abs(cache.rot.dot(cam.quaternion))<.00045)return false;
  cache.tag=tag;cache.stamp=frames;cache.rot.copy(cam.quaternion);
  cache.eye.copy(cam.position);cache.fov=cam.fov;return true
 }
 function reflectViews(moving){
  const {x,y,z}=cam.position;
  frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),cam.coordinateSystem,cam.reversedDepth);
  const visible=b=>frustum.intersectsBox(b);
  const wet=calendar[2]===2&&visible(ground);
  const pool=calendar[0]!==3&&y>.17&&channel.distanceToPoint(cam.position)<108&&visible(channel);
  const wallHit=mirrors.find(({b,id})=>visible(b)&&(id===1?x>42&&x<100.5&&z>-45&&z<42:
    id===3?z>42&&z<96&&x>0:x>-78&&x<85&&z> -45.34&&z<79));
  // Keep the ground projection stable if the channel enters or leaves a wet view.
  const groundReflection=wet||!pool;
  const planeY=groundReflection ? .035 : .171;
  if(cut){water.tag=wall.tag=0}
  const doWater=(wet||pool)&&refresh(water,groundReflection?1:2,moving);
  const doWall=wallHit&&refresh(wall,wallHit.id,moving);
  surfacePlane.value.set(pool||wet?1:0,wallHit?.id||0,planeY,0);
  if(!doWater&&!doWall)return;
  signs.visible=false;
  if(doWater)mirrorScene('y',planeY,1,liquid,waterVP);
  if(doWall)mirrorScene(wallHit.axis,wallHit.at,wallHit.side,facade,wallVP);
  capturePlane.value.set(0,0,0,0);
  signs.visible=true
 }
 function inBreeze(){return wind.value.y>0&&calendar[0]!==3&&calendar[2]!==3&&mode!==2}
 function render(dt,walk,moving=false,capture=false,airStep=dt){
  const activeWind=inBreeze();
  if(activeWind&&!capture&&!frozen)wind.value.x+=Math.min(.15,airStep);
  wind.value.w=activeWind?1:0;
  garden.hide();branches.hide();cam.updateMatrixWorld();cam.updateProjectionMatrix();
  const q=shadowCams[0].center;
  if(dirty||q.distanceToSquared(cam.position)>24**2)bake();
  if(cut||moving||!cached||capture)reflectViews(moving&&!capture);
  cached=!moving;
  post.prepare(cut,moving,activeWind&&!capture&&!frozen);
  dome.position.copy(cam.position);
  visibility.select(cam,cam.position,!fullDetail,0);
  const cold=calendar[0]===3||calendar[2]===3;
  garden.prepare(cam,mode===2||calendar[2]===3,cold);
  branches.prepare(cam,cold||mode===2?0:fullDetail?11:quality==='smooth'?6.5:quality==='auto'?8.2:9.5,fullDetail?1050:quality==='smooth'?330:quality==='auto'?590:800);
  drawPerspective(renderer,hdrTarget,scene,cam);
  post.render(dt,cut,moving,capture);frames++;cut=false
 }
 resize();
 label.textContent='正在计算日照与电影色彩';
 return {data,renderer,gpu,T,cam,scene,lens,shared,render,resize,setMode,
  inBreeze,setWind(v){wind.value.y=Math.min(1.6,Math.max(0,v));cut=true},
  get windState(){return wind.value.toArray()},
  setWear(v){patina.value=Math.min(1.4,Math.max(0,v));cut=true},
  resetExposure(){exposure.value=envExposure},
  get exposure(){return exposure.value},set exposure(value){exposure.value=value},
  discontinuity(){cut=true},setQuality(q){quality=q;resize()},
  async ready(){await device.queue.onSubmittedWorkDone();if(error)throw Error(error.message.slice(0,320))}
 }
}
