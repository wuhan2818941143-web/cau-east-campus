import {SX,ZAt} from './survey.mjs';
import * as T from 'three';
import {K} from './site.mjs';

// The source positions are in world space. Split only the index stream.
// A triangle crossing a cell boundary contributes to that cell's full bounds.
function cells(b,box,step){
 const p=b.position,idx=b.index,origin=box.min;
 const nx=Math.ceil((box.max.x-origin.x)/step),nz=Math.ceil((box.max.z-origin.z)/step);
 if(!step||nx*nz<=1)return [{box,index:idx,lod:b.lodCount,far:b.farCount}];
 const buckets=new Map();
 for(let i=0;i<idx.length;i+=3){
  const u=idx[i]*3,v=idx[i+1]*3,w=idx[i+2]*3;
  const x=Math.floor(((p[u]+p[v]+p[w])/3-origin.x)/step);
  const z=Math.floor(((p[u+2]+p[v+2]+p[w+2])/3-origin.z)/step);
  const key=x+(nx+1)*z;
  let c=buckets.get(key);
  if(!c){c={box:new T.Box3(),index:[],lod:0,far:0};buckets.set(key,c)}
  c.index.push(idx[i],idx[i+1],idx[i+2]);
  if(i<b.lodCount)c.lod+=3;
  if(i<b.farCount)c.far+=3;
  const a=c.box.min,d=c.box.max;
  a.x=Math.min(a.x,p[u],p[v],p[w]);d.x=Math.max(d.x,p[u],p[v],p[w]);
  a.y=Math.min(a.y,p[u+1],p[v+1],p[w+1]);d.y=Math.max(d.y,p[u+1],p[v+1],p[w+1]);
  a.z=Math.min(a.z,p[u+2],p[v+2],p[w+2]);d.z=Math.max(d.z,p[u+2],p[v+2],p[w+2])
 }
 for(const c of buckets.values())c.index=idx.constructor.from(c.index);
 return buckets.values()
}

// Road markings, kerbs and paving share the same material and visibility
// rules. Keep the named sources intact for wear and walkability, then
// emit a single spatial grid instead of one grid per source layer.
function mergeGround(layers){
 const count=layers.reduce((n,b)=>n+b.position.length/3,0);
 const Index=count>65535?Uint32Array:Uint16Array;
 const index=new Index(layers.reduce((n,b)=>n+b.index.length,0));
 const merged={name:'29 地形/铺地与道路',shadow:false,index};
 for(const [key,size] of [['position',3],['normal',3],['color',4],['uv',2]]){
  const Attribute=layers[0][key].constructor;
  const data=new Attribute(count*size);
  let offset=0;
  for(const layer of layers){data.set(layer[key],offset);offset+=layer[key].length}
  merged[key]=data
 }
 let base=0,offset=0;
 for(const layer of layers){
  for(let i=0;i<layer.index.length;i++)index[offset++]=layer.index[i]+base;
  base+=layer.position.length/3
 }
 return merged
}

// WebGPU uses reversed, float depth. WebGL keeps its original, separate
// layers so distant coplanar road paint retains its draw order.
export function batchGround(emit){
 const layers=[];
 return {
  add(b){
   if(b.name.startsWith('29 地形/')&&!b.shadow&&!b.lodCount&&!b.farCount)layers.push(b);
   else emit(b)
  },
  flush(){
   if(!layers.length)return;
   emit(mergeGround(layers));
   layers.length=0
  }
 }
}

// The fourth tint byte is a material ID. Only these surfaces may cut
// holes in a primary pass. Mixed layers and both bike LODs stay conservative.
// 63 and 64 are the seasonal leaf litter and curb drains in wear.mjs.
const cutouts=new Uint8Array(256);
for(const id of [K.leaf,K.needles,K.ginkgo,K.blossom,K.twig,K.straw,K.dryleaf,63,64])cutouts[id]=1;
function hasCutout(colors){
 for(let i=3;i<colors.length;i+=4)if(cutouts[colors[i]])return true;
 return false
}

export function campusMeshes(scene,material){
 const parts=[],lots=new Map();
 function emit(b){
  const masked=hasCutout(b.color);
  const {name}=b,zone=parseInt(name),cover=name.includes('地被细节');
  const tree=zone===14||name.includes('冬季/乔木'),bike=zone===24,car=zone===15;
  const coat=name.includes('挡风被'),snow=name.includes('融雪');
  const season=zone===23?1:(zone===14&&!name.includes('常绿_')||zone===8&&(cover||name.includes('镜面水渠与石墩')))?-1:0;
  const attrs={position:new T.BufferAttribute(b.position,3),normal:new T.BufferAttribute(b.normal,3,true),
               tint:new T.BufferAttribute(b.color,4),uv:new T.BufferAttribute(b.uv,2,true)};
  const bounds=new T.Box3().setFromBufferAttribute(attrs.position);
  const size=b.index.length/3;
  const step=zone===30?29:zone===25?108:zone===29?142:bike||size<3500?0:cover?12:tree?21:snow||car||coat?26:size>7200?35:0;
  for(const c of cells(b,bounds,step)){
   const g=new T.BufferGeometry();
   for(const key in attrs)g.setAttribute(key,attrs[key]);
   g.setIndex(new T.BufferAttribute(c.index,1));
   g.boundingBox=c.box;g.boundingSphere=c.box.getBoundingSphere(new T.Sphere());
   if(bike&&name.endsWith('/远景')){
    const lot=lots.get(name.slice(0,-3));
    lot.proxy=g;lot.masked||=masked;lot.box.union(c.box);
    continue
   }
   const m=new T.Mesh(g,material);
   m.name=name;m.castShadow=b.shadow;m.matrixAutoUpdate=false;
   const lod=b.lodCount?c.lod:null,far=b.farCount?c.far:null;
   m.userData={season,zone,masked,tree,cover,car,bike,coat,snow,land:zone===7||zone===29,
     box:bike?c.box.clone():c.box,lod,far,full:g,proxy:null,simple:false};
   if(bike)lots.set(name,m.userData);
   scene.add(m);parts.push(m)
  }
 }
 return {parts,emit}
}

// Rectangles strictly INSIDE opaque masses from site, dorm and engineering.
// Test both extreme depths of a target box against one separating plane.
// The resulting projected interval contains all eight corners. Only reject
// the box when every ray goes through the same wall, never a doorway.
const cores=[
 [-24,48,-130,-50,34.7],[-125.1,-66.15,-34.04,-13.95,26.8],
 [-111.6,-67.63,-111.03,-90.8,26.8],[-97.76,-79.83,-90.49,-34.29,27.3],
 [-200.5,-92.3,11.48,28.6,22.21],
 [-82,-62.18,10.3,22.9,12.68],
 [-139.6,-119.1,28.95,48.77,11.31],
 [-196.25,-66.6,49.3,68.15,17.26],
 [9.55,79.2,126.4,221.4,15.86],
 [9,76,66.6,104.4,16.35],[16,74,104.9,125.2,14.62]
].map(([x,r,z,b,h])=>[SX(x),SX(r),ZAt(x,z),ZAt(x,b),h]);
cores.push([102.5,118.1,-45,39.2,47.8],[79.8,101.9,-45,-29,47.8],[79.8,101.9,22.9,39.2,47.8],[119,163,23,39.2,47.8]);
function inside(p,lo,hi,t,u,a,b){
 return p+Math.min((lo-p)*t,(lo-p)*u)>a&&p+Math.max((hi-p)*t,(hi-p)*u)<b
}
export function hiddenByBuilding(p,box){
 const a=box.min,b=box.max;
 for(const [x,X,z,Z,h] of cores){
  let plane=p.x<x&&a.x>x?x:p.x>X&&b.x<X?X:null;
  if(plane!==null){
   const t=(plane-p.x)/(a.x-p.x),u=(plane-p.x)/(b.x-p.x);
   if(inside(p.z,a.z,b.z,t,u,z,Z)&&inside(p.y,a.y,b.y,t,u,-.07,h))return true
  }
  plane=p.z<z&&a.z>z?z:p.z>Z&&b.z<Z?Z:null;
  if(plane!==null){
   const t=(plane-p.z)/(a.z-p.z),u=(plane-p.z)/(b.z-p.z);
   if(inside(p.x,a.x,b.x,t,u,x,X)&&inside(p.y,a.y,b.y,t,u,-.07,h))return true
  }
 }
 return false
}

export function viewFilter(parts,mirrorMaterial){
 // Reflection clipping is only needed by meshes in a visible reflected
 // cell. Remember their normal material before the first shadow bake.
 for(const m of parts)m.userData.main=m.material;
 const frustum=new T.Frustum(),vp=new T.Matrix4();
 // Keep shadows and environment probes independent of the player's position.
 function restore(active){
  for(const m of parts){
   const d=m.userData;
   m.visible=d.active=active(m);
   m.material=d.main;
   m.geometry=d.full;m.geometry.setDrawRange(0,Infinity);
   m.frustumCulled=true
  }
 }
 function select(camera,eye,fast,pass,clip=null){
  const reflection=pass!==0,facade=pass>=2;
  frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth);
  const zoom=Math.max(1,Math.min(1.75,.74/Math.tan(camera.fov*Math.PI/360)));
  for(const m of parts){
   const d=m.userData,box=d.box;
   m.visible=false;
   if(!d.active||!frustum.intersectsBox(box))continue;
   if(reflection){
    if(d.cover||(!facade&&d.land))continue;
    // Test the positive vertex of each cell against the actual mirror plane.
    // A crossing triangle stays in the batch and is clipped by the shader.
    if(clip){
     const a=box.min,b=box.max;
     if(clip.x*(clip.x>0?b.x:a.x)+clip.y*(clip.y>0?b.y:a.y)+clip.z*(clip.z>0?b.z:a.z)+clip.w<.033)continue
    }else if(facade?(pass===3?box.min.x>105.05:box.max.z< -45.38):box.max.y<.065)continue
   }else if(hiddenByBuilding(eye,box))continue;
   const range=box.distanceToPoint(eye)/zoom;
   if(d.zone===30&&(reflection||range>48))continue;
   if(d.cover&&range>(fast?(d.zone===8?54:27):58))continue;
   if((d.car||d.bike||d.coat)&&range>(reflection?(fast?46:65):fast?(d.coat?68:106):158))continue;
   if(fast){
    if(d.snow&&range>(reflection?26:74))continue;
    if(d.tree&&range>(reflection?135:315))continue
   }
   if(d.proxy){
    // Hysteresis keeps an entire row intact on both sides of the transition.
    if(!reflection)d.simple=fast&&range>(d.simple?43:51);
    m.geometry=(reflection?fast&&range>12:d.simple)?d.proxy:d.full
   }
   if(d.lod!==null){
    const coarse=d.far!==null&&fast&&range>(reflection?27:d.zone===14?84:69);
    const medium=(reflection&&range>15)||range>(fast?48:82);
    const count=coarse?d.far:medium?d.lod:Infinity;
    if(!count)continue;
    m.geometry.setDrawRange(0,count)
   }
   // The exact jittered camera was used above, including in reflected views.
   m.material=reflection&&mirrorMaterial?mirrorMaterial:d.main;
   m.frustumCulled=false;m.visible=true
  }
 }
 return {restore,select}
}
