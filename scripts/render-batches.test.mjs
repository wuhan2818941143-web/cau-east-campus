import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {K} from '../grade/site.mjs';
import {batchGround,campusMeshes,viewFilter} from '../grade/visibility.mjs';

function triangle(name,kind=K.stone){
 return {name,shadow:false,
  position:new Float32Array([-1,1,0,1,1,0,0,3,0]),
  normal:new Int8Array([0,0,127,0,0,127,0,0,127]),
  color:new Uint8Array([15,7,9,kind,17,8,10,kind,19,9,11,kind]),
  uv:new Uint8Array([0,0,255,0,127,255]),index:new Uint16Array([0,1,2])}
}

test('paving and paint share one grid, preserving vertices and order',()=>{
 const sources=[triangle('29 地形/车道',K.road),triangle('29 地形/行人过街带',K.paint)];
 const {parts,emit}=campusMeshes(new T.Scene(),new T.MeshBasicMaterial());
 const batch=batchGround(emit);
 for(const b of sources)batch.add(b);
 batch.flush();batch.flush();
 assert.equal(parts.length,1);
 const {geometry:g,userData:d}=parts[0];
 assert(d.land&&!d.masked);
 assert.deepEqual([...g.index.array],[0,1,2,3,4,5]);
 for(const [name,key] of [['position','position'],['normal','normal'],['tint','color'],['uv','uv']]){
  const a=g.attributes[name].array;
  assert.equal(a.constructor,sources[0][key].constructor);
  assert.deepEqual([...a],sources.flatMap(b=>[...b[key]]))
 }
 assert.deepEqual([...sources[1].index],[0,1,2])
});

test('combined ground indices do not wrap and non-ground passes through unchanged',()=>{
 const result=[],batch=batchGround(b=>result.push(b));
 const first=triangle('29 地形/草坪',K.grass);
 for(const [key,n] of [['position',3],['normal',3],['color',4],['uv',2]]){
  const Type=first[key].constructor;
  first[key]=new Type(65535*n)
 }
 const other=triangle('25 校园/墙体'),shadow={...triangle('29 地形/立面'),shadow:true};
 batch.add(first);batch.add(other);batch.add(shadow);batch.add(triangle('29 地形/步道'));
 batch.flush();
 assert.equal(result.length,3);
 assert.equal(result[0],other);
 assert.equal(result[1],shadow);
 assert(result[2].index instanceof Uint32Array);
 assert.deepEqual([...result[2].index],[0,1,2,65535,65536,65537])
});

test('mixed batches, leaf litter, winter plants and drain covers retain cutouts',()=>{
 const {parts,emit}=campusMeshes(new T.Scene(),new T.MeshBasicMaterial());
 for(const id of [K.leaf,K.needles,K.ginkgo,K.blossom,K.twig,K.straw,K.dryleaf,63,64]){
  const b=triangle('25 校园/混合地物');
  b.color[11]=id;
  emit(b);assert.equal(parts.at(-1).userData.masked,true,'material '+id)
 }
 emit(triangle('24 车行/停放区'));
 emit(triangle('24 车行/停放区/远景',K.leaf));
 assert(parts.at(-1).userData.masked);
 emit(triangle('25 校园/立面',K.glass));
 assert.equal(parts.at(-1).userData.masked,false)
});

test('mirrors, main camera and shadow resets select the correct material',()=>{
 const main=new T.MeshBasicMaterial(),masked=main.clone(),mirror=main.clone();
 const {parts,emit}=campusMeshes(new T.Scene(),main);
 emit(triangle('25 校园/石材'));emit(triangle('14 树木/常绿_针叶',K.needles));
 parts[1].material=masked;
 const visibility=viewFilter(parts,mirror);
 const cam=new T.PerspectiveCamera(55,1,.1,500);
 cam.position.set(0,2,10);cam.lookAt(0,2,0);cam.updateMatrixWorld();
 const show=pass=>visibility.select(cam,cam.position,true,pass,new T.Vector4(0,0,1,1));
 visibility.restore(()=>true);
 show(2);assert(parts.every(p=>p.visible&&p.material===mirror));
 show(0);assert.equal(parts[0].material,main);assert.equal(parts[1].material,masked);
 show(1);assert(parts.every(p=>p.visible&&p.material===mirror));
 visibility.restore(()=>true);
 assert.equal(parts[0].material,main);assert.equal(parts[1].material,masked)
});
