import * as T from 'three/webgpu';
import {attribute,uv,positionLocal,positionWorld,cameraPosition,normalLocal,varying,wgslFn} from 'three/tsl';
import {twigTemplate,shootIndex} from './leaf-template.mjs';
import windSource from './wind.wgsl';
import shoots from './shoots.wgsl';
import surface from './lamina.wgsl';

// Card vertices and the near geometry share world coordinates, gusts and time.
export const sway=wgslFn(`fn sway(p:vec3f,k:f32,st:vec2f,wind:vec4f,eye:vec3f)->vec3f{
 let d=distance(eye,p);
 if(d>83.||wind.w<.5){return p;}
 let blade=k==9.||k==66.;
 let tip=select(.0,smoothstep(.0,.462,select(st.y,st.y-.505882,st.y>.5)),blade||k==65.);
 let compliance=.058*smoothstep(.65,6.,p.y)+tip*.112;
 return p+air(p,wind)*compliance*(1.-smoothstep(39.,83.,d))*select(1.,.54,k==65.);
}\n`+windSource);

export function canopy(){
 const index=shootIndex();
 function attach(scene,wind,sunlight,hashSource,leafShadow){
  index.seal();
  const root=attribute('socket','vec4'),across=attribute('across','vec3'),axis=attribute('shoot','vec3');
  const bark=attribute('dye','vec3');
  const mat=new T.NodeMaterial();
  const bend=attribute('bend','vec4');
  mat.positionNode=wgslFn(shoots+'\n'+windSource)(positionLocal,bend,root,across,axis,cameraPosition,wind);
  const facing=varying(wgslFn(`fn leafN(n:vec3f,u:vec3f,v:vec3f,root:vec4f,seed:f32,wind:vec4f)->vec3f{
    let side=normalize(u);let tip=normalize(v);
    let normal=side*n.x+tip*n.y+normalize(cross(side,tip))*n.z+vec3f(0.,.21,0.);
    let phase=4.3*wind.x+seed+dot(root.xyz,vec3f(.67,1.8,.54));
    let rock=select(0.,wind.w*wind.y*.131*sin(phase),seed>.0);
    return normalize(normal+rock*cross(side+.47*tip,normal));
  }`)(normalLocal,across,axis,root,bend.w,wind));
  // Hash the socket before interpolation. A tiny reconstruction error in
  // world coordinates must not give the same leaf a new pigment each frame.
  const identity=varying(wgslFn(`fn leafIdentity(root:vec4f,seed:f32)->vec2f{
    return vec2f(seed,hash2(root.xz+root.y));
  }\n`+hashSource)(root,bend.w));
  mat.fragmentNode=wgslFn(surface+'\n'+leafShadow)(positionWorld,facing,uv(),bark,root,identity,cameraPosition,...sunlight,wind);
  mat.side=T.DoubleSide;mat.toneMapped=false;
  const capacity=1050;
  const layers=Array.from({length:4},(_,i)=>{
   const {position,normal,uv:coords,bend,index:ids,leaves}=twigTemplate(i>1,i%2);
   const g=new T.InstancedBufferGeometry();
   for(const [k,data,n] of [['position',position,3],['normal',normal,3],['uv',coords,2],['bend',bend,4]]){
    g.setAttribute(k,new T.Float32BufferAttribute(data,n))
   }
   g.setIndex(ids);g.instanceCount=0;
   const arrays=[['socket',4],['across',3],['shoot',3],['dye',3]].map(([key,n])=>{
    const att=new T.InstancedBufferAttribute(new Float32Array(capacity*n),n);
    att.setUsage(T.DynamicDrawUsage);g.setAttribute(key,att);return att
   });
   const mesh=new T.Mesh(g,mat);
   mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=1;
   mesh.name=i>1?'银杏 · 几何叶片':'阔叶 · 几何叶片';scene.add(mesh);
   return {mesh,g,arrays,leaves,size:0}
  });
  const frustum=new T.Frustum(),vp=new T.Matrix4(),sphere=new T.Sphere();
  const last=new T.Vector3(1e5,1e5,1e5),dir=new T.Quaternion();
  let lens=0,aspect=0,range=0,limit=0,primed=false;
  const hide=()=>{for(const layer of layers)layer.mesh.visible=false};
  function prepare(cam,radius,budget){
   hide();
   if(!radius){wind.value.z=0;range=0;return}
   const eye=cam.position;
   if(last.distanceToSquared(eye)>.14**2||Math.abs(dir.dot(cam.quaternion))<.99965||
     lens!==cam.fov||aspect!==cam.aspect||range!==radius||limit!==budget){
    lens=cam.fov;aspect=cam.aspect;range=radius;limit=budget;
    last.copy(eye);dir.copy(cam.quaternion);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),cam.coordinateSystem,cam.reversedDepth);
    // A conservative margin covers bowed leaves, view turns, wind and
    // short steps so a visible card cannot lose its replacement.
    const rows=[];
    index.visit(eye,radius+.29,(r,b,d,extent)=>{
     sphere.center.fromArray(r,b);sphere.radius=extent+1.1;
     if(frustum.intersectsSphere(sphere))rows.push({r,b,d})
    });
    if(rows.length>budget)rows.sort((a,b)=>a.d-b.d);
    // If the camera enters a dense crown, shorten *both* tiers together.
    const effective=rows.length<=budget?radius:Math.max(0,Math.min(radius,rows[budget].d-.23));
    for(const l of layers)l.size=0;
    for(let i=0;i<Math.min(rows.length,budget);i++){
     const {r,b}=rows[i],l=layers[r[b+7]],slot=l.size++;
     let j=b+4;
     for(const a of l.arrays){
      const n=a.itemSize;for(let k=0;k<n;k++)a.array[slot*n+k]=r[j++]
     }
    }
    for(const {arrays,g,size} of layers){
     g.instanceCount=size;
     if(size)for(const a of arrays){
      a.clearUpdateRanges();a.addUpdateRange(0,size*a.itemSize);a.needsUpdate=true
     }
    }
    wind.value.z=effective
   }
   for(const l of layers)l.mesh.visible=l.size>0&&wind.value.z>.05;
   // The four templates share one pipeline. On the first leafy frame,
   // let Three prepare it with zero instances if no shoots are nearby.
   // No triangles are drawn until a real branch enters the camera range.
   if(!primed){
    if(!layers.some(l=>l.mesh.visible)&&layers[0].g.instanceCount===0)layers[0].mesh.visible=true;
    primed=true
   }
  }
  return {prepare,hide}
 }
 return {collect:index.collect,attach}
}
