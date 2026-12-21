// All the small plant silhouettes share one mipmapped atlas. A tile occupies
// 63 steps of an 8-bit UV grid. The 1-step gaps keep the different families
// separate at oblique angles. Local (256,24) is the attachment of every stem.
const {sin,cos,abs,round,floor,max,min,hypot,PI}=Math;
const up=[0,1,0];
export function winterPlantTexture(T){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=2040;
 const g=canvas.getContext('2d');
 let seed=233427;
 const r=(a=0,b=1)=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return a+(b-a)*seed/4294967296
 };
 const pick=items=>items[floor(r(0,items.length))];
 const ink=(c,s=1)=>'rgb('+[c>>16,c>>8&255,c&255].map(x=>round(x*s)).join(',')+')';
 function stroke(x,y,x1,y1,w,col){
  g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);
  g.lineWidth=w;g.strokeStyle=col;g.stroke()
 }
 function pip(x,y,a,w,h,c){
  g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,a,0,2*PI);g.fill()
 }
 function leaf(x,y,a,s,t,c){
  // Five-lobed plane leaf. Folded sides catch the light differently.
  g.save();g.translate(x,y);g.rotate(a);g.scale(s,t);
  const outline=[[0,.04],[.29,-.101],[.352,-.03],[.62,-.085],[.55,.211],
    [1,.385],[.858,.488],[.923,.537],[.721,.604],[.406,.574],
    [.588,.763],[.44,.813],[.479,1.02],[.223,.98],[.19,1.07],[0,1.412]];
  stroke(.147,-.68,0,.09,.033,ink(c,.65));
  for(let d of [-1,1]){
   g.beginPath();
   for(const [u,v] of outline)g.lineTo(d*u+r(-.044,.044),v+r(-.038,.038));
   g.closePath();g.fillStyle=ink(c,r(.77,1.1));g.fill();
   for(const [u,v] of [[1,.385],[.412,1.01],[.551,.09]]){
    stroke(0,.052,d*u,v,.013,ink(c,1.29));
    for(let i=1;i<=5;i++){
     const f=i/6;
     stroke(d*u*f,v*f+.04,d*(u*f+.097),v*f+.19,.0063,ink(c,1.12))
    }
   }
  }
  stroke(0,-.024,0,1.35,.019,ink(c,1.32));
  for(let i=0;i<137;i++)pip(r(-.41,.41),r(.05,.94),r(0,5),r(.002,.028),r(.001,.017),ink(c,r(.46,1.22)));
  g.restore()
 }
 for(let tile=0;tile<16;tile++){
  g.save();g.setTransform(504/512,0,0,-504/512,tile%4*512,2040-floor(tile/4)*512);
  g.lineCap='round';g.lineJoin='round';
  g.beginPath();g.rect(3,3,506,506);g.clip();
  if(tile>=14){
   leaf(264,158,tile===14?-.136:.178,222,tile===14?225:206,tile===14?0xc58c4f:0xa27653);
   g.restore();continue
  }
  if(tile>=10&&tile<=12){
   // Fountain-shaped dry clumps with narrow glistening blades. Some older
   // blades fold back to the soil while the seed stems stay upright.
   const reed=tile===12;
   const count=reed?96:224;
   for(let j=0;j<count;j++){
    let wind=tile===11?57:18;
    const t=r(-1,1),x=256+t*61+r(-25,25),y=r(14,50);
    const tip=max(12,min(496,x+wind+r(-108,108)+t*(reed?47:177)));
    const height=r(165,reed?423:407)*(1-.24*abs(t));
    const curl=reed?r(.7,1.01):r(.025,.89);
    let c=pick([0xd9bd8d,0x9d7647,0xd8b879,0xb89262,0x966e44,0xe7ce9e,0xf7e2af]);
    const w=r(.83,reed?2.42:2.23),shift=r(-79,65);
    const x1=x+shift,y1=y+.73*height;
    const x2=max(6,min(501,tip+shift*.6)),y2=min(490,y+height*1.19);
    const z=y+height*curl;
    g.fillStyle=ink(c,r(.82,1.19));
    // Offset along each tangent, retaining the narrow horizontal portion
    // at the crest as well as the hanging ends of the mature blades.
    const step=tip>=x?1:-1;
    g.beginPath();g.moveTo(x-w*step,y);
    g.bezierCurveTo(x1-w*step,y1+w,x2+w*.58*step,y2+w,tip,z);
    g.bezierCurveTo(x2-w*.64*step,y2-w,x1+w*step,y1-w,x+w*step,y);g.fill();
    if(reed&&r()<.138){
     const a=.05+r(-.29,.37),len=r(24,62);
     for(let l=0;l<35;l++){
      let u=r(),b=tip+len*u*sin(a),q=z+len*u*cos(a),side=l%2?1:-1;
      const h=r(3.9,11.6)*(1-u*.69);
      stroke(b,q,b+h*side,q+r(2,23),r(.76,2.03),ink(0xeddbb4,r(.72,1.07)))
     }
    }
   }
   g.restore();continue
  }
  const brush=tile===13,plane=tile===8||tile===9,dense=tile===7;
  const sparse=tile<3;
  const grain=plane?0x6a5947:brush?0x644130:pick([0x625247,0x5b4c41,0x6d5f51,0x584d44]);
  function sprout(x,y,angle,length,w,order){
   const pieces=order>1?floor(r(7,12)):order===1?floor(r(4,8)):floor(r(2,6));
   const bend=r(-.23,.22);
   let dir=angle,side=r()<.5?-1:1;
   const tint=r(.77,1.23);
   for(let i=0;i<pieces;i++){
    const f=i/pieces;
    dir=dir*.72+.28*(angle+bend*f)+r(-.167,.167);
    const d=length*r(.77,1.23)/pieces;
    const u=x+d*sin(dir),v=y+d*cos(dir);
    if(u<13||u>499||v<11||v>499)return;
    const width=max(brush?.69:1.23,w*(1.-.83*f));
    stroke(x,y,u,v,width,ink(grain,tint*r(.8,1.1)));
    if(width>1.75)stroke(x+width*.223,y,u+width*.203,v,width*.24,ink(grain,tint*1.42));
    if(order>0&&i>=(order===1?1:0)&&r()<(sparse?.59:.91)){
     const off=dir+side*r(.25,brush?.89:1.16);
     const len=length*(order===1?r(.21,.52):r(.237,.514))*(1.-f*.57);
     sprout(u,v,off,len,max(1.,width*r(.39,.72)),order-1);
     side*=-1
    }else if(r()<.57){
     pip(u,v,-dir,1.23,r(1.26,3.29),ink(grain,.81))
    }
    if(plane&&order<2&&r()<(tile===8?.032:.044)){
     const b=u+r(-8,9),z=v-r(12,24);
     stroke(u,v,b,z,1.29,ink(0x634732));
     if(r()<.54){
      pip(b,z,0,4.77,5.46,ink(0x72452a));
      pip(b+1,z+1,0,2.21,2.36,ink(0x99683d))
     }
    }
    if(brush&&order<=1&&r()<.051){
     const c=pick([0x775634,0x7f6c54,0x6c6a3c,0x925638,0x826448]);
     for(let j=0;j<3;j++)pip(u+r(-8,8),v+r(-6,12),r(-1,1),r(3,6),r(5,11),ink(c,r(.84,1.19)))
    }
    x=u;y=v
   }
   if(brush&&r()<.22)pip(x,y,dir,2.53,4.21,ink(0x9b3522));
  }
  const count=brush?6:dense?6:sparse?2:tile%2?3:4;
  for(let i=0;i<count;i++){
   const t=count===1?0:i/(count-1)-.5;
   sprout(256+(brush?r(-28,28):0),22,t*(brush?.726:.857)+r(-.12,.12),
     r(361,463)*(1.-.29*abs(t)),brush?r(3.8,6.42):r(7.14,11.308),dense?3:2)
  }
  g.restore()
 }
 const texture=new T.CanvasTexture(canvas);
 texture.premultiplyAlpha=true;texture.anisotropy=2;
 return texture
}
export const winterPlantDepthGLSL=`
uniform sampler2D uWinterPlants;
void winterPlantDepth(int k,vec2 uv){
 if(k==36||k==37||k==39){
  vec4 f=texture(uWinterPlants,uv);
  if(f.a<(k==36?.134:.367)) discard;
 }
}`;
export const winterPlantGLSL=`
uniform sampler2D uWinterPlants;
void winterPlantSurface(int k,vec3 p,vec2 uv,float dist,inout vec3 a,inout vec3 n){
 if(k==34){
  // Each wrapped stem has a cylindrical UV seam. A turn advances about
  // 8.8 cm, with a puckered edge, loose fibres and a waxy highlight.
  vec2 w=vec2(uv.x,p.y);
  vec4 cloth=sfField(w*vec2(.83,1.83)+p.xz*.12);
  vec4 wrinkle=sfField(w*vec2(.39,2.64)+p.zx*.18);
  float turn=p.y*11.28+uv.x+.295*(cloth.r-.5)+.116*(wrinkle.r-.5);
  float t=fract(turn),f=max(.009,fwidth(turn));
  float seam=(1.-smoothstep(.016,.034+f,abs(t-.13)))*(1.-smoothstep(.13,.58,f));
  float lip=(1.-smoothstep(.007,.019+f*.55,abs(t-.194)))*(1.-smoothstep(.09,.53,f));
  float weave=.043*sin(turn*122.)*(1.-smoothstep(.012,.046,f));
  vec3 side=normalize(vec3(n.z,.007,-n.x));
  n=normalize(n+side*(.125*(cloth.b-.49)+.13*(cloth.r-.5))
          +vec3(0.,.32*seam-.28*lip+.34*(wrinkle.r-.5),0.));
  float glint=pow(max(0.,dot(normalize(uSun+normalize(cameraPosition-p)),n)),15.);
  a*=1.04-.29*seam+.29*lip+weave+.31*(cloth.r-.47)+.38*(wrinkle.r-.5)+.235*(cloth.g-.485);
  a+=vec3(.129,.141,.129)*glint;
  return;
 }
 if(k==35){
  // The peeling layers of plane bark are continuous across the seam of the
  // trunk. Two oblique projections also cover the undersides of the forks.
  vec2 q=vec2(p.x*.88+p.z*.67,p.y*.85-.23*p.z);
  vec2 v=vec2(p.x*.62-p.z*.81,p.y*.72+.53*p.x);
  vec4 skin=sfField(q*1.945);
  vec4 peel=sfField(v*1.143+.214*skin.r);
  vec4 large=sfField(q*.884+vec2(.121,.307)*(peel.r-.5));
  float patchy=.609*large.r+.373*peel.r+.246*(skin.r-.5)+.028*(skin.g-.5);
  float pale=1.-smoothstep(.438,.475,patchy);
  float old=smoothstep(.55,.592,patchy);
  float fissure=1.-smoothstep(.003,.022,abs(patchy-.557));
  float wash=1.-smoothstep(.875,1.14,p.y+.19*(peel.r-.5));
  vec3 shade=mix(vec3(.87,.856,.766),vec3(.563,.548,.49),old);
  shade=mix(shade,vec3(1.263,1.222,1.157),pale);
  shade=mix(shade,vec3(1.26,1.221,1.166),wash*.87);
  a*=mix(shade,vec3(.87,.83,.81),.17)*(1.+.223*(skin.g-.5)+.167*(peel.r-.51)-.174*fissure);
  n=normalize(n+vec3(.073*(peel.b-.48),.082*(skin.b-.51),.127*(skin.r-.53))*(1.+2.23*fissure));
  return;
 }
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 float m=max(dot(dx,dx),dot(dy,dy));
 float span=2040.*sqrt(m);
 float facing=abs(dx.x*dy.y-dx.y*dy.x)/max(1.e-12,m);
 vec4 f=textureGrad(uWinterPlants,uv,dx*.68,dy*.68);
 // Let the fine hairlines survive minification but avoid opaque blocks of
 // the last mip levels. The camera's subpixel offsets integrate contours.
 bool twig=k==36&&p.y>1.45;
 float cut=twig?.099+.244/(1.+span*.26)+.045*smoothstep(18.,76.,dist):k==37?.236:k==36?.266:.313;
 cut+=.41*(1.-smoothstep(.005,.069,facing));
 if(twig&&uSeason==6.)cut*=.59;
#ifndef CAMPUS_SOLID
 if(f.a<cut) discard;
#endif
 a*=min(vec3(1.),f.rgb/f.a);
 if(!gl_FrontFacing) n=-n;
 if(k==37){
  n=normalize(n+vec3(.036,.24,.046));
  float back=pow(max(0.,dot(uSun,normalize(p-cameraPosition))),3.);
  a*=1.046+.191*back;
 }
}`;

// Winter tree and herb cells use the same interleaved material codes, normals
// and indexed draw ranges as the main scene. Keep near-only detail at the end.
export function winterBatch({blender,group,face,emit,tone,K},name,shadow=true){
 if(blender)group(name,shadow);
 const P=[],N=[],C=[],UV=[],base=[],middle=[],extra=[];
 function vertex(p,n,c,k,u=0,v=0){
  const i=P.length/3;
  P.push(p[0],p[1],p[2]);
  N.push(round(n[0]*127),round(n[1]*127),round(n[2]*127));
  C.push(c>>16,c>>8&255,c&255,k);UV.push(u,v);
  return i
 }
 function quad(a,b,c,d,detail=false){
  (detail===2?middle:detail?extra:base).push(a,b,c,a,c,d)
 }
 function copyVertex(i,c,k,n){
  const a=i*3;
  const normal=n||[N[a]/127,N[a+1]/127,N[a+2]/127];
  return vertex([P[a],P[a+1],P[a+2]],normal,c,k,UV[2*i],UV[2*i+1])
 }
 // axis and width are vectors in world units. A planar card keeps the
 // centre of the painted root exactly on the physical fork at every scale.
 function card(tile,p,axis,width,color,n=up,detail=false,flip=false){
  if(blender)return;
  const leaf=tile>=14,straw=tile>=10&&tile<=12;
  const k=leaf?K.dryleaf:straw?K.straw:K.twig;
  const u=(tile%4)*64,v=floor(tile/4)*64;
  const l=u+(flip?63:0),r=u+(flip?0:63);
  const anchor=leaf?.5:24/512;
  function point(i,j){
   return [p[0]+i*width[0]+j*axis[0],p[1]+i*width[1]+j*axis[1],p[2]+i*width[2]+j*axis[2]]
  }
  const c0=straw?tone(color,.73):color,c1=straw?tone(color,1.11):color;
  const a=vertex(point(-.5,-anchor),n,c0,k,l,v);
  vertex(point(.5,-anchor),n,c0,k,r,v);
  vertex(point(.5,1-anchor),n,c1,k,r,v+63);
  vertex(point(-.5,1-anchor),n,c1,k,l,v+63);
  quad(a,a+1,a+2,a+3,detail)
 }
 function close(){
  if(blender||!P.length)return;
  const Idx=P.length/3<65535?Uint16Array:Uint32Array;
  emit({name,shadow,position:Float32Array.from(P),normal:Int8Array.from(N),
    color:Uint8Array.from(C),uv:Uint8Array.from(UV),index:Idx.from(base.concat(middle,extra)),lodCount:base.length+middle.length,farCount:middle.length?base.length:0})
 }
 return {vertex,quad,copyVertex,card,close,base,extra}
}
