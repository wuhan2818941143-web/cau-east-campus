import {winterPlantGLSL,winterPlantDepthGLSL} from '../../grade/winterBotany.mjs';
import {decemberGLSL,winterSkyGLSL} from './winterLight.mjs';
import {westShade} from '../westShade.mjs';
import {cityGLSL} from '../../grade/city.mjs';
import {lookupIndirect} from './irradiance.mjs';
import {surfaceGLSL} from '../../grade/surface.mjs';
import {vestibuleGLSL} from './atrium.mjs';
import {skyGLSL} from './sky.mjs';
import {seasonalSky,snowSurface} from './weather.mjs';
export const skyVert=`
out vec3 direction;
void main(){
 direction=position;
 gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
 gl_Position.z=gl_Position.w*.9999999;
}`;
export const skyBake=`
in vec3 direction;
uniform float uMode;
out vec4 pixel;
uniform bool uWinter;
${skyGLSL}
${winterSkyGLSL}
uniform float uSeason;
${seasonalSky}
void main(){
 vec3 ray=normalize(direction);
 vec3 c=uSeason>=4.?seasonalRadiance(ray,uSeason):uWinter?(uMode==1.?mix(vec3(.003,.004,.008),vec3(.036,.041,.063),exp(-max(ray.y,0.)*6.))+campusSky(ray,uMode)*vec3(.008,.015,.023):decemberSky(ray)):campusSky(ray,uMode);
 pixel=vec4(max(vec3(.0001),c),1.);
}
`;
export const skyFrag=`
in vec3 direction;
uniform samplerCube uSky;
layout(location=0)out vec4 pixel;
layout(location=1)out vec4 gbuffer;
void main(){
 vec3 c=textureLod(uSky,normalize(direction),.3).rgb;
 pixel=vec4(c,log(.0001+dot(c,vec3(.2126,.7152,.0722))));
 gbuffer=vec4(0.);
}`;
export const objVert=`
in vec4 tint;
out vec4 vTint;
out vec3 p,vN;
out vec2 vUv;
out float eye;
void main(){
 p=position;vN=normal;vUv=uv;vTint=tint;vec4 pos=viewMatrix*vec4(position,1.);
 eye=-pos.z;gl_Position=projectionMatrix*pos;
}`;
export const depthFrag=`
uniform sampler2D uLeaves,uPetals;
uniform float uSeason;
in vec2 vUv;
in vec4 vTint;
in vec3 vN;
uniform vec3 uSun;
uniform float uMode;
out vec4 outf;
${winterPlantDepthGLSL}
void main(){
 winterPlantDepth(int(vTint.a+.5),vUv);
 int plant=int(vTint.a+.5);
 if((plant==9||plant==50||plant==65)&&(plant==50&&uSeason==5.?texture(uPetals,vUv).a:texture(uLeaves,vUv).a)<.282)discard;
 vec3 diffuse=pow(vTint.rgb/255.,vec3(2.18));
 float cosL=max(0.,dot(uSun,normalize(vN)));
 outf=vec4((uMode>1.5?vec3(.68):diffuse)*cosL,1.);
}`;
export const objFrag=`
in vec3 p,vN;in vec2 vUv;in vec4 vTint;
in float eye;
uniform mat4 uSunVP,uWideVP,uMirrorVP,uGlassVP;
uniform sampler2D uWideShadow;
uniform bool uFast;
uniform sampler2D uFacade;
uniform bool uScreenGlass,uDormMirror,uWinter;
uniform float uSeason;
uniform float uMode;
uniform vec3 uSun;
uniform samplerCube uSky,uCity;
uniform sampler2D uShadow,uGround,uMirror,uLeaves,uPetals;
uniform int uPass;
uniform vec3 uRibPhase;
layout(location=0)out vec4 pixel;
layout(location=1)out vec4 gbuffer;
${surfaceGLSL}
${snowSurface}
${winterPlantGLSL}
${decemberGLSL}
${lookupIndirect}
${cityGLSL}
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
${vestibuleGLSL}
float aa(float a,float x){float w=fwidth(x)*.69+.0005;return smoothstep(a-w,a+w,x);}
// Box filter of a periodic pulse train, with continuous phase and constant mean.
 // The footprint is differentiated BEFORE wrapping. Fade the residual before Nyquist.
 float integralRib(float x,float duty){
   return floor(x)*duty+min(fract(x),duty);
 }
 float pulseArea(float phase,float duty,float rate){
   float width=max(.001,min(1.5,rate*1.11));
   float v=(integralRib(phase+.5*width,duty)-integralRib(phase-.5*width,duty))/width;
   return mix(clamp(v,0.,1.),duty,smoothstep(.245,.645,rate));
 }
 // Resolve sub-pixel features on this building in their own material coordinates.
 // Geometry still sees the camera sample. When moving, lighting history is reset;
 // a repeated seam must not inherit the projection's changing sample offset.
 float venuePhase(float phase){
   vec2 grad=vec2(dFdx(phase),dFdy(phase));
   return phase-(uPass==0?dot(uRibPhase.xy,grad):0.);
 }
 float venueCoverage(float phase,float duty,float rate){
   if(uRibPhase.z<.5||uPass!=0)return pulseArea(phase,duty,rate);
   // For moving images integrate a broad centre and two shoulders. Keep fine
   // detail in the near field and the strip's energy at and beyond Nyquist.
   float t=clamp(rate,.001,1.);
   float inner=.428*t;
   float outer=1.04*t;
   float a=integralRib(phase+inner,duty)-integralRib(phase-inner,duty);
   float b=integralRib(phase+outer,duty)-integralRib(phase-outer,duty);
   float q=.622*a/(2.*inner)+.378*b/(2.*outer);
   return mix(clamp(q,0.,1.),duty,smoothstep(.238,.53,rate));
 }
 float localGymX(float p){
   // Invert the east grid continuously across each control line before taking derivatives.
   float t=p;
   t-=max(0.,p-15.)*(1.-34.4/38.55);
   t+=max(0.,p-53.55)*(9.6/13.35-34.4/38.55);
   t+=max(0.,p-66.90)*(3.1/3.75-9.6/13.35);
   t+=max(0.,p-70.65)*(6.9/7.45-3.1/3.75);
   t+=max(0.,p-78.1)*(6./4.8-6.9/7.45);
   t+=max(0.,p-82.9)*(19./18.84-6./4.8);
   return t;
 }
 vec3 displayLinear(vec3 col){return pow(max(col,vec3(0.)),vec3(2.18));}
float shadow(vec3 pos,vec3 n,float nl){
 vec3 q=(uSunVP*vec4(pos+n*(.018+.036*(1.-nl)),1.)).xyz*.5+.5;
 bool wide=max(abs(q.x-.5),abs(q.y-.5))>.493;
 if(wide){
  q=(uWideVP*vec4(pos+n*(.061+.064*(1.-nl)),1.)).xyz*.5+.5;
  if(max(abs(q.x-.5),abs(q.y-.5))>.497)return 1.;
 }
 float a=6.283*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec2 d=vec2(cos(a),sin(a));
 float s=0., bias=.000075+.00015*(1.-nl);
 int count=uPass==1||uPass==3?2:(uFast?5:16);
 for(int i=0;i<count;i++){
   vec2 base=q.xy+d*sqrt((float(i)+.22)/float(count))*(wide?.00032:(uWinter?.000299:.000384));
   float z=wide?textureLod(uWideShadow,base,0.).x:textureLod(uShadow,base,0.).x;
   s+=step(q.z-bias,z);
   d=mat2(-.73737,-.67549,.67549,-.73737)*d;
 }
 return wide?mix(s/float(count),1.,smoothstep(.47,.5,max(abs(q.x-.5),abs(q.y-.5)))):s/float(count);
}
vec3 skyIrr(vec3 n){
 vec3 dir=normalize(n+vec3(0.,max(.32,-n.y+.11),0.));
 return textureLod(uSky,dir,8.).rgb;
}
void main(){
 int k=int(vTint.a+.1);
 bool flowering=k==50&&uSeason==5.;
 if(k==50)k=9;
 bool evening=uMode>.5&&uMode<1.5,clay=uMode>1.5,foliage=k==9||k==65;
#ifndef CAMPUS_SOLID
 if(uPass==1&&p.y<.065)discard;
 if(uPass==3&&(uDormMirror?(p.x>100.52||k==32):(p.z<-45.38||k==25)))discard;
#endif
 vec3 ng=normalize(vN),n=ng,V=normalize(cameraPosition-p),a=vTint.rgb*(1./255.);
 if(!gl_FrontFacing&&!foliage)n=ng=-ng;
 float dist=length(cameraPosition-p);
 float rough=.77,wet=0.,ao=1.;
 bool pane=k==32||k==2||k==12||k==21||k==15||k==24||k==25,ground=k==4||k==5||k==14||k==23||k==26||(k>=27&&k<=29);
#ifndef CAMPUS_SOLID
 if(foliage){
  vec4 f=flowering?texture(uPetals,vUv):texture(uLeaves,vUv);
  vec2 dx=dFdx(vUv),dy=dFdy(vUv);
  float spread=2.*abs(dx.x*dy.y-dx.y*dy.x)/max(1.e-9,dot(dx,dx)+dot(dy,dy));
  if(f.a<1.009-(flowering?.784:.718)*smoothstep(.044,.511,spread))discard;
  f.rgb=clamp(f.rgb/max(f.a,.115),.02,1.);
  a*=.492+f.r*.651;
   // Individual canopies at the entry to the lane. Crown colours change with the light rig.
   if(flowering){
     float onBranch=smoothstep(.16,.42,f.r);
     vec3 flower=mix(vec3(.732,.361,.473),vec3(1.,.749,.801),min(1.,f.r));
     a=mix(vec3(.342,.224,.179),flower*(.594+.79*f.r),onBranch);
   }
   if(uSeason==0.||uSeason==5.)a*=vec3(1.02,1.033,.922);
   if(uSeason==4.)a*=vec3(1.038,.956,.801);
   if(uSeason==7.&&k!=65){
     float leafAge=smoothstep(.295,.915,.52+.18*sin(p.x*.363)+.16*sin(p.z*.418)+.12*f.r);
     a=mix(a*vec3(.85,.82,.65),vec3(.758,.389,.093)*(.632+.71*f.r),leafAge);
   }
  n=normalize(ng+vec3(.82*(f.g-.5),1.12*(f.r-.61),.88*(f.b-.5)));
 }
#endif
 if(k>=34&&k<=39&&k!=38)winterPlantSurface(k,p,vUv,dist,a,n);
 if(clay){
  a=vec3(.856,.849,.83);
  if(k==3||k==15||k==16||k==18)a*=.73;
  if(k==4||k==5||k==23)a*=.62+.3*vTint.r/255.0;
  if(k==8||k==7||k==14||k==28)a*=.7;
  if(k==27)a*=.58;
  if(k==9)a*=.8+.18*texture(uLeaves,vUv).r;
  if(pane)a=vec3(.555,.597,.619);
 }
 if(k==26){
  // Inlaid stone shares the field joints, with the date and title cut from dark granite.
  vec2 uv=(p.xz-vec2(.625,-1.75))/vec2(7.58,-9.4745)+.5;
  bool name=uv.y>.751&&uv.y<.950&&abs(uv.x-.5)<.463&&uv.y<.974-.195*pow(abs(uv.x-.5),1.57);
  bool date=uv.y>.325&&uv.y<.408&&abs(uv.x-.5)<.143;
  a=clay?vec3(.594):date?vec3(.209,.193,.165):name?vec3(.302,.305,.306):vec3(.632,.617,.586);
 }
 if(uPass==0 && (dist<(uFast?56.:105.)||ground) || (uPass==2&&(k==1||k==6||k==20)))
  campusSurface(p,ng,k,uMode,a,n,rough,wet);
 if(!clay&&uPass!=2&&(!uFast||uPass==0)&&(dist<(uFast?64.:140.)||k==7||k==8||k==31||k==33))
  finishCampus(k,p,ng,vUv,dist,a,n,rough);
 float powder=0.;
 if(uSeason==6.){
   powder=snowDepth(k,p,ng,ground);
   a=mix(a,vec3(.914,.941,.993),powder);
   n=normalize(mix(n,vec3(0.,1.,0.),min(.89,powder*(k==36?.83:.407))));
   rough=mix(rough,.861,powder);
   wet*=.63*(1.-powder);
 }
 if((uSeason==5.||uSeason==7.||(uWinter&&uSeason==1.))&&k!=13)wet=0.;
 vec2 flatP=abs(ng.x)>.7?p.zy:p.xy;
 vec3 emit=vec3(0.);
 if(k==17)urban(p,ng,uMode,a,emit);
 if(k==18||k==48){
   float phase=k==18?p.y*4.45-.41:(p.y-17.971)/.071;
   float plate=k==18?pulseArea(phase,.18,fwidth(phase)):venueCoverage(venuePhase(phase),.619718,fwidth(phase));
   a*=k==18?sqrt(1.-.5775*plate):sqrt(.312+.688*plate);
 }
 if(k==57){
   float phi=(abs(ng.z)>.72?p.x:p.z)/.181;
   float duty=.314;
   float pos=venuePhase(phi);
   float fluted=venueCoverage(pos,duty,fwidth(phi)),edge=venueCoverage(pos-.326,.137,fwidth(phi));
   a*=sqrt(.883-.535*fluted+.483*edge);
 }
 if(k==47||k==49){
   bool north=k==47;
   float phase=(localGymX(p.x)-(north?8.21:8.2895))/(north?.33:.672);
   float rate=fwidth(phase);
   phase=venuePhase(phase);
   float fill=north?.730303:.257441;
   float front=venueCoverage(phase,fill,rate);
   // At an oblique view each opening is progressively occupied by a reveal.
   float ratio=abs(V.x)/max(.023,abs(dot(ng,V)));
   float side=min(1.-fill,ratio*(north?1.45:.597));
   float occ=venueCoverage(phase+(V.x>0.?side:0.),fill+side,rate);
   float reveal=max(0.,occ-front);
   float gap=max(0.,1.-front-reveal);
   float sideLight=(north?.522:.507)+.09*sign(V.x)*uSun.x;
   float value=front+reveal*sideLight+gap*(north?.148:.272);
   a*=sqrt(max(value,.035));
 }
 vec2 uvG=(p.xz+vec2(192.,296.))/vec2(448.,752.);
 vec3 bMap=texture(uGround,uvG).rgb;
 if(any(greaterThan(abs(uvG-.5),vec2(.499))))bMap=vec3(1.,0.,0.);
 ao*=mix(1.,bMap.r,(1.-smoothstep(.13,1.65,p.y))*(ng.y>.5?.92:.6));
 if(!ground&&p.y<1.)ao*=.67+.33*smoothstep(-.1,.72,p.y);
 vec3 lin=displayLinear(a);
 float nl=clamp(dot(n,uSun),0.,1.);
 float vis=(nl>.001||foliage)?shadow(p,ng,nl):0.;
 vec3 key=clay?vec3(.96,.94,.89):evening?vec3(.37,.154,.067):vec3(1.21,1.064,.868);
 if(uWinter)key=uSeason==1.?vec3(.022,.026,.036):vec3(1.72,1.485,1.232);
 if(uSeason==4.)key=vec3(1.33,.48,.085);
 if(uSeason==6.)key=vec3(.086,.095,.121);
 if(uSeason==5.||uSeason==7.)key*=.164;
 vec3 sky=skyIrr(n);
 // Hemispherical light and the first bounce from the stone forecourt.
 vec3 ambient=clay?vec3(.366,.403,.456):evening?mix(vec3(.066,.089,.181),sky*.64,.27):mix(vec3(.219,.302,.439),sky*.93,.3);
 if(uWinter)ambient=uSeason==1.?vec3(.045,.056,.081):mix(vec3(.224,.261,.334),sky*.688,.26);
 if(uSeason==4.)ambient=mix(vec3(.267,.212,.239),min(sky,vec3(.83,.518,.426)),.171);
 if(uSeason==5.)ambient=mix(vec3(.267,.191,.297),sky*.753,.214);
 if(uSeason==6.)ambient=mix(vec3(.331,.384,.531),sky*.871,.213);
 if(uSeason==7.)ambient=mix(vec3(.162,.133,.221),sky*.698,.176);
 vec3 groundBounce=(evening?vec3(.024,.021,.035):vec3(.121,.111,.094))*(1.-max(0.,n.y));
 if(uSeason==6.)groundBounce+=vec3(.186,.206,.301);
 if(uSeason==5.||uSeason==7.)groundBounce+=vec3(.063,.044,.057);
 vec3 incoming=field(p+n*(evening?.48:1.25));
 if(uSeason==5.||(uWinter&&uSeason==1.))incoming*=.08;
 vec3 indirect=ambient*clamp(.66+.44*n.y,.16,1.)+groundBounce*.54+incoming*(evening?.89:1.06);
 if(evening){
   float pool=bMap.g;
   float glow=pool*exp(-max(0.,p.y-.04)*.58);
   indirect+=vec3(1.27,.67,.213)*glow*(uSeason==5.?.045:uSeason==6.?2.392:1.831);
   indirect+=vec3(.257,.267,.245)*exp(-abs(p.z+45.12)*.63-max(0.,abs(p.x-1.22)-3.58)*.96-max(0.,p.y-1.59)*.91);
 }
 if(evening&&p.x>80.&&p.z>41.&&p.y<15.){
   // Diffuse falloff of the four cross-field banks, warmer lights on the path.
   vec2 d=abs(p.xz-vec2(153.2,153.64))-vec2(43.,49.);
   float l2=dot(d,d);
   indirect+=vec3(.471,.539,.647)*(.072+1./(1.+.00134*l2))*(.4+.6*max(n.y,0.))*smoothstep(42.,58.,p.z);
 }
 if(foliage){
  nl=.33+.62*abs(dot(n,uSun));
  indirect*=.86+ng.y*.22;
  lin*=.91+.16*ng.y;
 }
 vec3 c=lin*(indirect*ao+key*nl*vis*sqrt(ao));
 if(powder>.02)c+=powder*vec3(.021,.025,.039);
 vec3 r=reflect(-V,n);
 float nv=abs(dot(n,V));
 if(!clay&&uPass==0&&nl>0.&&(ground||k==1||k==6||k==16||k==20)){
  float nh=max(0.,dot(n,normalize(uSun+V)));
  c+=sfSheen(rough,nv,nl,nh)*key*vis*sqrt(ao);
 }
 float grazing=pow(clamp(1.-nv,0.,1.),4.);
 if(pane&&!clay){
  float wobble=(hs(floor(flatP/vec2(1.17,1.54)))-.5)*.012;
  r.xz+=wobble;
  vec3 env=uPass==2?textureLod(uSky,r,1.9).rgb:textureLod(uCity,r,.87+.75*smoothstep(21.,96.,dist)).rgb;
  float dark=k==15?.38:k==12?.49:1.;
  if(k==2&&ng.y<-.25&&p.z< -39.88&&p.z> -45.91){
    env=min(env,vec3(.285,.365,.398));
    env=mix(env,vec3(.129,.158,.154),.29);
  }
  float div=hs(floor(flatP/vec2(3.76,3.75)));
  float factor=evening?.42:uWinter?.35:.465;
   if(k==32&&uPass==0&&uScreenGlass&&uDormMirror&&abs(p.x-100.60)<.11){
     vec4 proj=uGlassVP*vec4(100.60,p.yz,1.);
     vec2 lens=proj.xy/proj.w*.5+.5;
     lens+=vec2(wobble,wobble*.37)*.314;
     float edge=max(abs(lens.x-.5),abs(lens.y-.5));
     env=mix(env,textureLod(uFacade,lens,.354+smoothstep(18.,55.,dist)*.45).rgb,1.-smoothstep(.455,.5,edge));
   }
  c=c*.31+max(env,vec3(.006))*dark*vec3(.67,.784,.891)*(.64+.34*div)*(factor+.44*grazing);
  if(!evening&&(k==12||k==2||k==21)&&abs(ng.y)<.07){
     vec2 dir=abs(ng.x)>.5?V.zy:V.xy;
     vec2 q=(flatP-.34*dir/(.37+nv));
     float panel=hs(floor(q*vec2(.74,.323)));
     float slats=1.-smoothstep(.024,.081,length(fwidth(q)));
     float d=pow(.5+.5*cos(q.y*91.2),6.)*slats;
     float cur=.48+.52*sin(q.x*23.13+.417*sin(q.y*3.872));
     float open=step(.62,panel);
     c*=.714+.325*panel;
     c+=mix(vec3(.018,.024,.027),vec3(.106,.109,.099),open)*(.67+.33*cur+.34*d)*(.58+.42*abs(V.y));
     if(k!=12&&p.y<6.&&p.z< -39.8)c+=vec3(.019,.025,.027)*d;
   }
   if(!evening&&p.x < -66.&&k==12)c*=vec3(.764,.893,.98);
   if(!evening&&p.x < -66.&&k==2)c*=vec3(.394,.47,.53);
   if(k==32)c=mix(c,.55*env*vec3(.61,.79,.684)+vec3(.012,.027,.023),.79);
   float blind=.79+.21*smoothstep(.0,.15,fract(p.y*3.));
  if(evening){
    bool on=(k==21)||(k==12&&vTint.r>83.);
    if(on){
     vec3 hue=k==12?(div>.51?vec3(1.,.78,.49):vec3(.86,.86,.84)):mix(vec3(1.,.74,.46),vec3(.66,.87,1.),smoothstep(5.,17.,p.y));
     float strength=k==12?.465+div*.81:.72;
     strength*=.94+.11*cos(dot(p,vec3(.335,.91,.255)));
     vec2 offset=(abs(n.x)>.7?V.zy:V.xy)*.51/(.33+nv);
     vec2 interior=flatP-offset;
     float curtains=hs(vec2(floor(interior.x*1.81),floor(interior.y*.33)));
     float floorY=fract(interior.y*.26);
     float rail=1.-.27*smoothstep(.83,.97,fract(interior.x*1.2));
     float ceiling=1.+.53*smoothstep(.86,.98,floorY)*step(.28,fract(interior.x*.53));
     emit+=hue*strength*blind*(.21+.88*smoothstep(.11,.74,fract(p.y*.265+.37)))*rail*ceiling*(.72+.41*curtains);
     if(k==21&&p.y<3.12&&abs(p.z+45.)<1.4)emit*=.41;
    }
  }
 }
 // The gym has a two-storey foyer, no opaque curtains. Rays refract to
 // a second grid behind the doors. Everything is in metres. Filter the
 // lights and louvres using their actual projected screen footprint.
 if(pane&&!clay&&p.x>9.14&&p.x<9.89&&p.z>150.96&&p.z<227.04&&ng.x<-.84&&p.y<9.22){
   vec2 dir=-V.zy/max(.224,-V.x);
   vec2 inner=flatP+dir*vec2(3.48,3.78),farSide=flatP+dir*vec2(8.42,7.8);
   float portal=pulseArea((inner.x-151.)/4.,.061,fwidth(inner.x*.25));
   float fins=pulseArea((farSide.x-151.)/1.46,.097,fwidth(farSide.x/1.46));
   float desk=1.-smoothstep(1.07,1.18,inner.y);
   float balcony=1.-smoothstep(.14,.23,abs(inner.y-4.172));
   float soffit=smoothstep(6.68,7.62,inner.y);
   float groundReturn=smoothstep(-.136,.13,farSide.y);
   float skyDoor=smoothstep(.25,.51,farSide.y)*(1.-smoothstep(4.52,4.79,farSide.y));
   float tile=floor((p.z-139.)/4.);
   float bias=.826+.206*hs(vec2(tile,floor(p.y/3.)));
   float t=clamp(.53+.54*cos(farSide.x*.766),.0,1.);
   float reflection=.078+.254*grazing;
   vec3 vista=uPass==2?textureLod(uSky,r,2.6).rgb:textureLod(uCity,r,1.115+.729*smoothstep(39.,129.,dist)).rgb;
   vec3 hall=vec3(.013,.022,.024)*(.87+.21*t+.18*desk-.316*soffit);
   hall+=vec3(.039,.033,.026)*(portal+.743*balcony+.26*fins);
   hall+=(1.-groundReturn)*(.027+.033*t)*vec3(.75,.813,.866);
   hall+=vec3(.052,.066,.08)*skyDoor*(1.-.78*fins)*(.23+.73*t);
   c=(hall+reflection*min(vec3(.984),vista))*bias;
   c*=1.-.19*smoothstep(7.,8.84,p.y);
   emit=vec3(0.);
   if(evening){
     float ceilingLine=pulseArea((inner.y-.137)/3.854,.047,fwidth(inner.y/3.854));
     float gap=pulseArea((inner.x-151.)/4.,.38,fwidth(inner.x*.25));
     float level=1.-smoothstep(7.5,9.12,p.y);
     float rails=.45+.55*smoothstep(.59,2.083,inner.y);
     float room=(.084+.503*t+.197*skyDoor+.139*soffit)*(.46+.54*level)*rails;
     float down=1.-smoothstep(.055,.169,abs(inner.y-3.32));
     float lampRow=ceilingLine*.95*(1.-.941*gap)+down*gap*.73;
     emit=vec3(1.,.845,.546)*bias*((1.-.7*portal)*(1.-.78*balcony)*(1.-.624*fins)*room+.045)+vec3(1.31,1.04,.744)*lampRow;
   }
 }
 if(!clay&&p.x>5.32&&p.x<11.2&&p.z>139.&&p.z<235.&&p.y<9.22&&k==10){
   // Brushed anodised aluminium with contact darkening under the overhang.
   float lintel=p.z<151.||p.z>227.?0.:(p.z<187.?7.46:9.11);
   float above=exp(-abs(p.y-lintel)*.91);
   c*=.783-.216*above;
   if(evening)c+=vec3(.095,.081,.061)*above;
 }
 if(!clay&&k==3&&p.x>5.93&&p.x<10.&&p.z>150.98&&p.z<227.12&&ng.x<-.67&&p.y>3.11&&p.y<3.796)
   c*=vec3(.294,.331,.343);
 if(!clay&&k==7&&p.x>5.19&&p.x<6.17&&p.y<.857&&p.z>139.&&p.z<235.){
    vec3 a1=texture(uSurface,vec3((ng.y>.5?p.xz:p.zy)*2.237,1.)).rgb;
    vec3 a2=texture(uSurface,vec3((ng.y>.5?p.xz:p.zy)*.593,1.)).rgb;
    c*=mix(vec3(.534,.87,.387),vec3(1.489,1.897,.957),smoothstep(.237,.653,.68*a1.r+.32*a2.g));
 }
 // Recessed entrance and inner lobby beyond the shaded east glazing.
 if(!clay&&pane&&ng.x>.8&&p.x>94.61&&p.x<95.04&&p.y<3.36&&p.z>139.&&p.z<235.){
   vec2 entry=p.zy-V.zy/max(.183,V.x)*3.16;
   vec2 backGate=p.zy-V.zy/max(.177,V.x)*7.95;
   float frame=pulseArea((entry.x-139.)/4.,.071,fwidth(entry.x/4.));
   float rail=pulseArea((backGate.x-139.)/1.53,.075,fwidth(backGate.x/1.53));
   float t=.5+.5*cos(.597*backGate.x);
   float opening=smoothstep(-.1,.32,backGate.y)*(1.-smoothstep(2.74,3.14,backGate.y));
   float ceiling=smoothstep(2.95,3.28,entry.y);
   float sill=1.-smoothstep(.02,.158,abs(entry.y-1.006));
   vec3 vista=uPass==2?textureLod(uSky,r,2.).rgb:textureLod(uCity,r,1.415).rgb;
   vec3 counter=vec3(.018,.024,.029)*(.6+.375*t+.217*sill-.384*ceiling);
   counter+=vec3(.052,.044,.035)*frame+vec3(.042,.053,.061)*(1.-smoothstep(-.23,.02,backGate.y));
   counter+=vec3(.047,.067,.084)*opening*(.11+.632*t)*(1.-.815*rail);
   float bias=.893+.18*hs(vec2(floor((p.z-139.)/1.137),3.56));
   c=mix(c,bias*(counter+(.074+.19*grazing)*min(vista,vec3(.722))),.895);
   c*=1.-.296*smoothstep(2.47,3.31,p.y);
 }
 if(!clay&&k==10&&p.x>94.56&&p.x<96.04&&p.z>139.&&p.z<235.&&p.y<3.52)c*=.72;
 if((k==24||k==25)&&!clay){
   vec3 rr=reflect(-V,ng);
   vec3 ray=normalize(p+rr*clamp((71.-p.z)/max(.01,rr.z),38.,132.)-vec3(1.,7.,-37.));
   vec3 env=uPass==2?textureLod(uSky,rr,1.7).rgb:textureLod(uCity,ray,1.28+.57*smoothstep(16.,70.,dist)).rgb;
   if(uPass==0&&uScreenGlass&&!uDormMirror&&ng.z>.97&&abs(p.z+45.59)<.09){
     vec4 g=uGlassVP*vec4(p.xy,-45.59,1.);
     vec2 w=g.xy/g.w*.5+.5;
     vec2 cell=floor((p.xy+vec2(10.78,0.))/vec2(.666,1.33));
     w+=vec2(hs(cell)-.5,hs(cell.yx)-.5)*.00149;
     vec3 actual=textureLod(uFacade,w,.6+smoothstep(29.,76.,dist)*.6).rgb;
     env=mix(env,actual,.89*(1.-smoothstep(.455,.5,max(abs(w.x-.5),abs(w.y-.5)))));
   }
   c=vestibule(p,V,ng,env,k==25,evening);
   emit=vec3(0.);
 }
 if((ground||k==13)&&wet>.001&&uPass==0&&!clay){
   vec4 q=uMirrorVP*vec4(p.x,.04,p.z,1.);
   vec2 uv=q.xy/q.w*.5+.5;
   uv+=clamp(n.xz,vec2(-.13),vec2(.13))*(.026+rough*.13);
   vec3 ref=textureLod(uMirror,clamp(uv,vec2(.002),vec2(.998)),clamp(rough*5.6,.04,5.)).rgb;
   if(uFast){
     float edge=max(abs(uv.x-.5),abs(uv.y-.5));
     ref=mix(ref,textureLod(uCity,reflect(-V,n),2.2).rgb,smoothstep(.45,.5,edge));
   }
   float f=k==13?.78:mix(.12,.86,grazing)*wet;
   c=mix(c,ref,min(.88,f));
   c+=ref*wet*(evening?.075:.02);
 }

 // Translucent daylight strips between the folds do not have office blinds.
 // Filter the reflection lobe, then integrate the mullion across the sensor.
 if(k==51&&!clay){
   vec3 ref=uPass==2?textureLod(uSky,r,4.).rgb:textureLod(uCity,r,3.7+1.44*smoothstep(26.,131.,dist)).rgb;
   float phase=(p.x-7.60)*18./82.4;
   float seam=venueCoverage(venuePhase(phase),.0239,fwidth(phase));
   c=mix(c*.738+min(ref,vec3(.96))*vec3(.139,.171,.192)*(.82+.34*grazing),c*.92+.053,seam);
   if(evening){
     float corner=step(235.11,p.z);
     float scale=.17+.83*smoothstep(18.8,23.1,p.y);
     c+=mix(vec3(.586,.719,.737)*scale,vec3(.396,.446,.493)*(.33+.67*smoothstep(12.,17.,p.y)),corner)*(1.-.44*seam);
   }
 }
 // When a projecting roof lip is smaller than a pixel, converge its return
 // to the mean outgoing radiance of the adjacent skylight. Keep the lit top.
 if(k==52&&!clay){
   float side=smoothstep(.26,.81,abs(ng.z));
   float small=smoothstep(.063,.261,fwidth(p.x)+fwidth(p.y));
   vec3 r2=reflect(-V,vec3(0.,0.,1.));
   vec3 glint=uPass==2?textureLod(uSky,r2,4.).rgb:textureLod(uCity,r2,4.79).rgb;
   vec3 band=vec3(.113,.149,.157)*(indirect*ao+key*nl*vis*sqrt(ao))+
     min(glint,vec3(.96))*vec3(.139,.171,.192)*(.82+.34*grazing);
   c=mix(c,band,.83*side*small);
 }
 // Continuous integral of one sheet profile over the pixel footprint.
 // Polar ties and panel edges remain geometry; the mill finish cannot alias.
 if(k==53||k==54){
   float pearl=k==53?1.:0.;
   float phase=p.y/(k==53?.56:.306);
   float rate=fwidth(phase);
   phase=venuePhase(phase);
   float rib=venueCoverage(phase,k==53?.138:.06,rate);
   float bead=venueCoverage(phase-.145,k==53?.109:.052,rate);
   float folded=.5+.5*cos(6.283185*(phase-.32));
   float nearDetail=1.-smoothstep(.124,.418,rate);
   a*=sqrt(max(.24,1.-mix(.25,.595,pearl)*rib+.214*bead+(.111*folded-.054)*nearDetail));
   float refl=textureLod(uSky,vec3(r.x,abs(r.y),r.z),5.52).g;
   float tint=(.024+.042*grazing)*(1.-smoothstep(.20,.76,abs(ng.y)));
   c=displayLinear(a)*(indirect*ao+key*nl*vis*sqrt(ao));
   if(!clay){
    c+=vec3(.83,.93,1.)*tint*min(.665,refl);
    if(k==53&&ng.x<-.81&&p.z>138.97&&p.z<235.08){
     float d=fract((p.z-139.)/4.);
     float falloff=min(d,1.-d)*4.;
     float occlusion=.27*exp(-falloff*6.3);
     c*=1.-occlusion;
      vec2 weathering=vec2(p.z*.173+.008*sin(p.y*.417),p.y*.048);
      float patina=sfField(weathering).r;
      float edge=1.-smoothstep(.05,.37,falloff);
      c*=1.+.032*(patina-.5)-edge*(.063+.032*patina);
      c+=vec3(.023,.022,.019)*bead*nl;
      float cut=(p.z<151.||p.z>=227.?0.:(p.z<187.?7.46:9.11));
      c*=1.-.21*exp(-2.95*abs(p.y-cut));
     if(evening){
      float h=p.z<151.||p.z>=227.?0.:(p.z<187.?7.46:9.11);
      float y=max(0.,p.y-h);
      float beam=exp(-1.7*falloff/(.275+.091*y))*exp(-.089*y);
      float wash=(.067+.67*beam+.24*exp(-.19*y))*(.96+.042*sin(p.z*1.29));
      emit+=mix(vec3(1.,.799,.412),vec3(.872,.926,1.),uSeason==1.?.054:.88)*wash*a;
     }
    }
    if(k==54&&ng.x>.7&&p.z>=139.&&p.z<=235.){
      float wear=sfField(p.zy*vec2(.137,.244)).r;
      float lift=(p.y-4.46)/23.;
      c*=1.045+.19*lift+.121*(wear-.5);
      float pos=fract((p.z-139.)/4.);
      float shade=exp(-min(pos,1.-pos)*12.36)*.382;
      float dripShade=exp(-abs(p.y-(10.004-.026*abs((p.z-141.)/4.-12.)))*3.71)*.555;
      c*=(1.-shade)*(1.-dripShade);
      if(evening)emit+=vec3(.028,.032,.034)*exp(-.193*abs(p.y-4.55));
    }
   }
 }
 if(k==55&&!clay)emit+=(evening?(ng.x<-.86&&p.y>7.01?vec3(1.02,.889,.633):vec3(4.886,4.16,3.239)):vec3(.089));
 if(k==56&&!clay){
   vec3 metalSky=textureLod(uSky,vec3(r.x,r.y,r.z),2.5).rgb;
   vec3 edge=mix(vec3(.119,.098,.065),metalSky,smoothstep(-.34,.11,r.y));
   c=mix(c*.276,edge,.473)+.023;
   if(evening)emit+=vec3(.41,.411,.389)*(.396+.604*smoothstep(-.877,.54,r.y));
 }
 if(k==52&&p.z>138.8&&p.z<235.15&&ng.y>.7&&!clay){
    float phase=p.z/.67;
    float rate=fwidth(phase);
   phase=venuePhase(phase);
    c*=sqrt(1.-.344*venueCoverage(phase,.086,rate)+.19*venueCoverage(phase-.086,.064,rate));
 }
 if(k==58&&!clay){
    float wave=(p.x-7.6)/.515;
    float bead=venueCoverage(venuePhase(wave),.184,fwidth(wave));
    c=c*(1.-.241*bead)+vec3(.011,.016,.021)*(.66+.34*bead);
   }
  if(k==46)c*=1.12;
 if((k==10||k==47||k==49||k==52)&&!clay)c+=textureLod(uSky,vec3(r.x,abs(r.y),r.z),4.).rgb*.088;
 if(k==30&&!clay)emit+=evening?vec3(10.4,11.8,13.):vec3(.12);
 if((k==11||k==22||k==19)&&!clay){
  emit+=(evening?vec3(1.,.54,.21):vec3(.43,.38,.31))*(evening?(k==22?10.:5.):.23);
 }
 if(evening&&k==1&&abs(p.z+40.)<.92&&abs(ng.x)>.57){
    vec2 slot=vec2(floor(p.x*.21),floor(p.y/4.59));
    float tint=hs(slot);
    c+=vec3(1.,.78,.48)*smoothstep(.33,.97,tint)*(.018+.23*pow(max(0.,cos((p.y-2.8)*1.362)),5.));
 }
 // The long windows above the plaza read as a stack of reading rooms.
 // Pale ceiling strips repeat through the folded glazing and die off at the spandrels.
 if(evening&&p.x>-29.41&&p.x<53.55&&p.z< -39.88&&p.z> -45.91){
   float band=fract((p.y+.23)/4.78);
   float body=smoothstep(.08,.32,band)*(1.-smoothstep(.87,.985,band));
   float ceiling=smoothstep(.76,.84,band)*(1.-smoothstep(.943,.979,band));
   float room=hs(vec2(floor(p.x/5.4),floor(p.y/4.78)));
   vec3 cool=uSeason==6.?vec3(1.,.874,.522):uSeason==7.?vec3(.932,.774,.544):vec3(.6,.903,1.);
   if((k==2||k==21)&&abs(ng.z)>.95&&abs(p.z+40.99)<.2){
     float occupancy=(.35+.65*step(.34,room))*(1.-smoothstep(24.,33.,p.y));
     vec3 roomLight=cool*occupancy*body*(.23+.24*room+ceiling*1.47);
     emit=mix(emit,roomLight,.73);
   }
   if(k==2&&ng.y<-.25){
     float z=abs(p.z+40.)/5.7;
     float dark=(1.-smoothstep(.044,.073,abs(z-.364)));
     float strip=.77+.22*hs(floor(p.xx*1.2));
     c=mix(c*.28+cool*.105,(.692+.92*ceiling)*(uSeason==5.?vec3(.066,.063,.083):uSeason>=6.?vec3(1.626,1.078,.462):vec3(.825,.956,1.))*strip,1.-dark);
   }
   if(k==24&&p.y>7.5&&abs(ng.z)>.9&&p.x<3.18&&p.x> -10.77){
     float q=min(min(abs(p.x+8.52)-.84,abs(p.x+4.99)-.89),min(abs(p.x+1.264)-.312,abs(p.x-.316)-.407));
     c+=cool*(1.-smoothstep(-.13,.02,q))*smoothstep(7.5,8.13,p.y)*(.054+.101*room);
   }
   if(k==1||k==0){
     float gate=exp(-max(abs(p.x+1.3)-9.4,0.)*.256-max(p.y-10.42,0.)*.235);
     float under=pow(clamp((-ng.y+.52)*.78,.0,1.),2.);
     c+=lin*vec3(.21,.207,.202)*gate*(.42+.63*under);
     if(abs(ng.z)>.9)c+=lin*vec3(.033,.035,.027)*(.62+.38*gate);
   }

 }
 if(uSeason==5.)emit*=pane?.231:.002;
 if(uSeason>=6.&&k==1&&p.z<-39.88&&p.z>-45.91&&p.x>-29.41&&p.x<53.55)
   c+=lin*vec3(.144,.112,.057)*(.41+.59*max(0.,ng.z));
 if(uSeason==6.&&pane)emit*=vec3(1.723,1.632,1.322);
 if(uSeason==4.&&k==12&&vTint.r>85.)emit+=vec3(.034,.023,.015);
 if(uWinter&&uSeason==1.){
   c*=vec3(.488,.502,.559);
   if(ground&&p.y<2.&&p.x>-10.&&p.x<187.&&p.z>44.&&p.z<69.){
     vec2 distToLamp=vec2(mod(p.x-42.3+12.,24.)-12.,p.z-57.7);
     float pool=exp(-.042*dot(distToLamp,distToLamp));
     c+=lin*vec3(.57,.53,.41)*pool;
   }
   if(p.x>77.&&p.x<172.&&p.z> -45.9&&p.z<41.){
     if(k==21)emit*=p.y>41.?vec3(1.9,1.63,1.1):vec3(.82,1.11,1.09);
     if(k==12)emit*=.85;
     if(p.x<79.82&&p.y>5.3&&(abs(p.z-36.38)<2.99||abs(p.z+32.13)<2.99)&&k==21&&abs(n.x)>.5&&abs(n.y)<.65)emit*=.215;
     float d=min(abs(p.z-36.3),abs(p.z+32.1));
     if(d<3.21&&p.x<79.84&&p.y>5.4&&k!=21) c+=vec3(.069,.082,.081)*(1.-smoothstep(1.06,3.21,d))*smoothstep(.14,1.,fract((p.y-5.3)/3.075));
   }
 }
  // ICB north lobby. The glazed drum is continuous over two levels.
  // Replace random office lights here with a single recessed space: one
  // projected back wall, a luminous ceiling and chairs inside the doors.
  if(evening&&!clay&&p.x>164.&&p.x<242.&&p.z>246.&&p.z<291.){
   float across=p.x-206.62;
   float zFace=p.z-263.;
   float h=p.y+.54;
   if(k==21&&abs(across)<7.92&&zFace>-.34&&zFace<2.16&&h<7.79){
    float recede=1.74/max(.43,-V.z);
    float u=across-V.x*recede;
    float v=h-V.y*recede;
    float gridX=abs(fract((u+.64)/1.28)-.5)*1.28;
    float outer=abs(across);
    float inner=abs(u);
    float panel=1.-smoothstep(.033,.065,gridX);
    float edge=smoothstep(6.9,9.6,inner);
    float door=1.-smoothstep(.05,.097,abs(inner-2.75));
    float frame=max(door,panel*.42);
    float stripe=1.-smoothstep(.068,.114,abs(v-3.47));
    float flanks=smoothstep(2.13,2.22,inner);
    float notice=flanks*(1.-smoothstep(5.25,5.33,inner))*(1.-smoothstep(.651,.726,abs(v-2.58)));
    float woodwork=smoothstep(.06,.113,abs(fract((u-.27)/1.73)-.5));
    float floorLight=.92+.26*smoothstep(1.6,3.94,v);
    // Noticeboards and the recessed central doors lie behind the mullions.
    float board=abs(fract((u+.527)/1.47)-.5);
    float margin=1.-smoothstep(.41,.424,board);
    float imageTop=1.-smoothstep(.34,.39,abs(v-2.669));
    float flood=exp(-.157*u*u-.58*(v-2.076)*(v-2.076));
    float edgeLight=.12+.68*step(.31,fract(u*.48));
    vec3 lobby=vec3(.49,.441,.332)*floorLight*(1.-frame*.64)*(1.-stripe*.69);
    lobby+=vec3(.148,.129,.076)*woodwork+vec3(.882,.7,.154)*flood;
    vec3 noticeTint=vec3(.112,.219,.363)*(.55+.67*edgeLight);
    float strokes=step(.5,fract(v*12.41))*step(.027,board)*step(board,.33);
    lobby=mix(lobby,vec3(.824,.728,.548)*(1.-strokes*.41),notice*margin);
    lobby=mix(lobby,noticeTint,notice*margin*imageTop);
    float yellow=(1.-smoothstep(.838,.91,abs(u-.489)))*step(v,2.81)*step(1.43,v);
    lobby=mix(lobby,vec3(1.44,.989,.256),yellow*.79);
    float frameSide=step(inner,5.86)*step(3.67,inner);
    float upright=1.-smoothstep(.086,.118,abs(inner-5.7));
    float casing=1.-smoothstep(.128,.156,abs(inner-1.491));
    float jamb=max(max(frameSide*panel,upright),max(casing,door));
    lobby=mix(lobby,vec3(.114,.108,.089),jamb*.75);
    float floorZone=1.-smoothstep(.968,1.01,v);
    lobby=mix(lobby,vec3(.476,.426,.311)*(.74+.26*flood),floorZone);
    float band=smoothstep(4.09,4.19,h)*(1.-smoothstep(5.63,5.67,h));
    float piers=1.-smoothstep(.112,.212,abs(inner-6.15));
    lobby=mix(lobby,vec3(.412,.363,.258)*(1.-piers*.67),band);
    float soffit=smoothstep(5.74,6.01,h);
    float louvre=.88+.112*cos(u*32.)*(1.-smoothstep(.015,.102,(dist*.0011)));
    float downlight=abs(fract(u*.476)-.5)*2.1;
    float spot=1.-smoothstep(.046,.124,length(vec2(downlight,2.*(v-7.76))));
    lobby=mix(lobby,vec3(.334,.281,.183)*louvre+vec3(2.6,2.49,1.94)*spot,soffit);
    // A second, nearer projection gives the seats and desk parallax.
    float nearU=across-.63*recede*V.x;
    float nearV=h-.63*recede*V.y;
    float chair=abs(fract((nearU-.25)/1.11)-.5)*1.11;
    float seat=1.-smoothstep(.037,.061,abs(nearV-1.46));
    float back=1.-smoothstep(.119,.156,abs(nearV-1.782));
    float leg=1.-smoothstep(.016,.033,abs(chair-.236));
    float uprightSeat=leg*step(nearV,1.881);
    float legs=uprightSeat;
    float solid=max(seat,back*.961)*(1.-smoothstep(.241,.276,chair));
    float rail=max(legs,seat*(1.-smoothstep(.243,.315,chair)));
    float ink=max(solid,rail);
    float row=smoothstep(1.32,1.45,abs(nearU))*(1.-smoothstep(5.62,5.78,abs(nearU)))*step(.982,nearV);
    float desk=(1.-smoothstep(.028,.051,abs(nearV-1.721)))*step(abs(nearU+3.04),1.56);
    float post=(1.-smoothstep(.032,.064,abs(abs(nearU+3.04)-1.308)))*step(nearV,1.72)*step(1.,nearV);
    float screen=(1.-smoothstep(.26,.291,abs(nearV-1.986)))*step(abs(nearU+3.24),.401);
    float furniture=max(row*ink,max(max(desk,post),screen*.77));
    lobby=mix(lobby,vec3(.036,.031,.029),furniture*.97);
    float twoEnds=smoothstep(4.52,4.57,outer)*(1.-smoothstep(6.71,6.88,outer));
    float tile=fract(across*.77);
    float banner=band*twoEnds*step(.1,tile)*step(tile,.921);
    float sceneTone=.37+.4*step(4.93+.195*cos(6.12*across),h)+.236*smoothstep(.19,.28,tile);
    lobby=mix(lobby,vec3(.221,.298,.462)*sceneTone,banner*.97);
    float edgeFall=1.-.48*smoothstep(5.3,8.4,outer);
    float dim=1.-.39*smoothstep(.614,1.,1.-abs(V.z));
    emit=lobby*(1.-.58*edge)*edgeFall*dim*.74;
   }
   float entry=exp(-.0051*across*across-.038*(zFace+1.8)*(zFace+1.8));
   float steps=exp(-.58*abs(h-1.03))*entry;
   float wall=exp(-.029*(p.x-175.4)*(p.x-175.4)-.0075*(p.z-270.2)*(p.z-270.2));
   float garden=exp(-.882*abs(zFace+3.91));
   c+=lin*(vec3(.272,.228,.155)*steps+vec3(.14,.138,.123)*wall+vec3(.052,.048,.037)*garden);
  }
  // The west side of the arena has recessed glazing below the light fins.
  if(evening&&!clay&&p.x> -70.&&p.x<18.&&p.z>122.&&p.z<363.){
   if(k==56){
    vec3 enamel=pow((vTint/255.).rgb,vec3(2.2));
    float rim=1.-smoothstep(.21,.74,abs(dot(n,V)));
    emit=enamel*(3.13+rim*.935)+vec3(.018);
    if((vTint/255.).r<.21&&(vTint/255.).g<.21){emit=vec3(.035,.053,.117)+vec3(1.28,1.47,2.018)*rim;}
   }
   if(p.x>5.06&&p.x<11.11&&p.z>139.&&p.z<235.){
    float d=fract((p.z-139.)/4.);
    float bay=1.-smoothstep(.025,.974,d);
    if(k==53&&ng.x<-.57){
     float h=p.y-7.46-1.65*step(187.,p.z);
     float fall=1.-.51*smoothstep(.0,24.,h);
     float fluting=1.+.073*cos(p.y*11.22);
     float arch=exp(-.18*abs(h-.58))*bay;
     float wash=(.044+.794*bay+.27*arch)*fall*fluting;
     c+=lin*vec3(1.,.92,.768)*wash;
    }
    if(p.y<9.19){
     float distZ=4.*min(d,1.-d);
     float beam=exp(-distZ*distZ/(.255+.17*max(.0,p.y))-.175*abs(p.y-1.3));
     float spread=.37*exp(-.46*abs(p.y-6.59));
     if(k==21||k==15||k==2){
      emit*=.041;
      c*=.269;
     }
     c+=lin*vec3(.98,.879,.661)*(1.34*beam+spread+.035);
    }
   }
   if(abs(p.z-187.31)<4.28&&abs(p.x-1.36)<2.91&&p.y<6.1){
    float beam=max(0.,dot(n,normalize(vec3(-.72,.508,.399))));
    float side=max(0.,dot(n,normalize(vec3(.98,.07,-.83))));
    c+=lin*(vec3(1.16,.915,.598)*(.049+.554*beam)+vec3(.412,.501,.617)*side);
   }
   if(p.y<12.5){
    float south=exp(-.013*(p.z-243.21)*(p.z-243.21));
    float aisle=abs(p.x+20.81);
    float cols=6.54*abs(fract((aisle+3.27)/6.54+.5)-.5);
    float stop=(1.-smoothstep(10.8,19.,aisle))*south;
    float canopy=exp(-.24*abs(p.y-2.4)-.053*cols*cols)*stop;
    float porch=exp(-.025*(p.z-230.32)*(p.z-230.32)-.006*(p.x+25.31)*(p.x+25.31));
    float road=exp(-.0058*(p.x+54.91)*(p.x+54.91))*(.46+.367*cos((p.z-216.13)*.3533));
    float promenade=exp(-.013*(p.x+1.11)*(p.x+1.11))*smoothstep(251.,262.,p.z)*(.425+.283*cos((p.z-268.22)*.728));
    float site=1.-smoothstep(5.,12.,p.y);
    c+=lin*(vec3(.606,.407,.198)*canopy+vec3(.134,.124,.113)*(porch+road+promenade)*site);
   }
  }
  // Reflected street lighting on the parked cars, bike shelter and lower storeys.
  if(evening&&!clay&&p.x>198.&&p.x<245.&&p.z>152.&&p.z<249.&&p.y<18.){
   float aisle=exp(-.0075*(p.x-216.22)*(p.x-216.22));
   float gap=abs(fract((p.z-175.26)/18.82+.5)-.5)*18.82;
   float arc=exp(-.024*gap*gap);
   float lamps=(.046+.192*arc)*(1.-smoothstep(2.3,10.1,p.y));
   float redWall=exp(-.014*(p.z-169.26)*(p.z-169.26)-.01*abs(p.x-229.12));
   float rise=exp(-.004*(p.x-225.31)*(p.x-225.31));
   c+=lin*(vec3(.862,.91,.962)*lamps*aisle+vec3(.21,.168,.129)*redWall*rise);
  }
  // West lane. The lamp texture ends before the cross street. Continue the
  // measured row analytically and fade the pools out at the street corners.
  if(evening&&!clay&&p.x < -59. && p.x > -518. && p.z>77. && p.z<151. && p.y<19.){
    float poolX=abs(fract((p.x+75.25)/17.65+.5)-.5)*17.65;
    float poolZ=p.z-125.83;
    float span=smoothstep(-503.,-481.,p.x)*(1.-smoothstep(-75.,-59.,p.x));
    float beam=exp(-.0129*poolZ*poolZ)*(.089+.99*exp(-.027*poolX*poolX))*(1.-smoothstep(2.2,10.7,p.y));
    float broad=exp(-.006*(p.z-122.15)*(p.z-122.15));
    float down=clamp(dot(n,normalize(vec3(.14,1.,-poolZ*.137))),0.,1.);
    float strip=exp(-.012*(p.x+140.2)*(p.x+140.2)-.008*(p.z-96.)*(p.z-96.));
    float entry=exp(-.021*(p.x+391.54)*(p.x+391.54)-.018*(p.z-136.)*(p.z-136.));
    float hut=exp(-.118*(p.x+428.)*(p.x+428.)-.035*(p.z-122.)*(p.z-122.));
    float portal=exp(-.031*(p.x+496.8)*(p.x+496.8)-.018*(p.z-122.)*(p.z-122.));
    c+=lin*vec3(1.,.859,.599)*((.208+.792*down)*beam+.084*broad)*span;
    c+=lin*vec3(.876,.93,1.)*(.53*strip+.63*entry+.83*hut+.71*portal)*(1.-smoothstep(3.5,10.,p.y));
    if(k==17){
      float nearby=span*smoothstep(96.,115.,p.z)*(1.-smoothstep(137.,151.,p.z))*(1.-smoothstep(13.,19.,p.y));
      emit*=1.-.74*nearby;
      c*=1.-.78*nearby;
    }
    if(k==22 && a.g>a.r*1.42){emit=vec3(.127,3.86,1.19);}
    if(k==21){
      emit=mix(emit,vec3(.57,.703,.827),.554);
      if(evening&&!clay&&p.x > -158. && p.x < -123. && p.z<106.){emit*=vec3(.48,.61,.82)*(.85+.13*cos(p.x*6.8));}
    }
    if(k==14 || k==4 || k==1){
      float r=abs(fract((p.x+73.1)/7.35+.5)-.5)*7.35;
      float dapple=pow(max(0.,.49+.51*sin((p.x-.26*p.z)*3.14+sin(p.z*4.7+p.x)*.82)),2.);
      float shade=exp(-2.3*r*r)*(.18+.117*dapple);
      c*=1.-shade*broad*span;
    }
  }
  if(evening&&!clay&&p.x > -67. && p.x< -42. && p.z>62. && p.z<155. && p.y<5.){
    float verge=smoothstep(-67.,-62.,p.x)*(1.-smoothstep(-48.,-42.,p.x))*smoothstep(62.,76.,p.z)*(1.-smoothstep(101.,151.,p.z));
    c+=lin*vec3(.514,.476,.365)*(.35+.27*cos((p.z-81.7)*.312))*verge*(1.-smoothstep(2.,5.,p.y));
  }
  // BLD-01. Local facade washers and pedestal spots west of the lamp atlas.
  if(evening&&!clay&&p.x > -290. && p.x < -169. && p.z>364.7 && p.z<386.){
   float dx=abs(p.x+223.31);
   float y=p.y+.407;
   if(dx<3.6&&abs(p.z-381.15)<2.8&&y>-.22){
    float spread=abs(fract(dx/1.33+.5)-.5)*1.33;
    float beams=exp(-spread*spread*5.5/(.19+y*.37));
    float sculpt=.055+.633*max(0.,dot(n,normalize(vec3(1.03,.596,.69))));
    c+=lin*vec3(1.,.94,.808)*(sculpt+beams*.34)*(.42+.49*smoothstep(.7,4.,y));
   }
   if(k==21&&p.z<370.58){emit*=vec3(.29,.74,1.45);}
   if(p.z>374.&&p.z<381.&&p.x< -234. && p.x> -246.){
    c+=lin*vec3(.083,.071,.061);
   }
   if(p.z<370.58&&!pane&&k!=7&&k!=16){
    float tower=1.-smoothstep(8.34,8.92,dx);
    float band=abs(y-mix(15.8,19.97,tower));
    float ledge=exp(-band*1.97)+tower*exp(-abs(y-15.79)*2.49);
    float spacing=mix(3.281,3.322,smoothstep(.1,2.,p.x+223.31));
    float side=spacing*abs(fract((dx-8.25)/spacing+.5)-.5);
    float pillar=3.06*abs(fract(dx/3.06)-.5);
    float down=exp(-.59*abs(y-7.41)-pillar*pillar*2.62);
    float up=exp(-.38*abs(y-.49)-side*side*1.83);
    float faceLight=.021+ledge*.49+mix(.74*up,.079+down*.71,tower);
    float canopy=tower*exp(-abs(y-8.13)*1.86);
    c+=lin*vec3(1.,.795,.498)*(faceLight+canopy*.34)*(.45+.55*max(0.,n.z));
   }
  }
 ${westShade(false)}
 if(evening && abs(p.x)<3.3 && abs(p.z-346.71)<4. && p.y<1.6){
  if(k==22)emit=vec3(11.3,.087,.034);
  float ring=abs(p.x-2.27*round(p.x/2.27)),delta=p.z-346.71;
  if(ng.y>.5)c+=vec3(.31,.006,.003)*exp(-8.*ring*ring-.344*delta*delta);
 }
 c+=emit;
 float fog=1.-exp(-pow(dist*(evening?.00172:clay?.0023:uWinter?.00113:.00148),1.45));
 vec3 haze=textureLod(uSky,normalize(vec3(-V.x,.048,-V.z)),5.).rgb;
 if(uSeason==6.){
   fog=1.-exp(-pow(dist*.00253,1.834));
   haze=mix(haze,vec3(.516,.596,.828),.472);
 }
 if(uSeason==4.){haze=vec3(.447,.315,.329);fog=1.-exp(-pow(dist*.001379,1.384));}
 if(uSeason==5.)haze=mix(haze,vec3(.413,.349,.494),.593);
 if(uSeason!=6.&&p.x< -485.&&p.x> -647.)fog*=.814;
 if(uSeason==7.){haze=vec3(.379,.297,.493);fog*=.707;}
 c=mix(c,haze*.63,min(.96,fog));
 pixel=vec4(max(c,vec3(0.)),log(.0001+dot(c,vec3(.2126,.7152,.0722))));
 gbuffer=vec4(mat3(viewMatrix)*n,eye);
}
`;

export const quadVert=`
out vec2 coord;
void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
// Screen-space diffuse gather. Reconstruct metric view positions from eye depth.
// The output holds bounced HDR radiance (rgb) and hemisphere visibility (a).
export const giFrag=`
in vec2 coord;
uniform bool uFast;
uniform sampler2D hdr,gbuf;
uniform vec2 toView,lensShift;
out vec4 gi;
vec3 pos(vec2 uv,float z){return vec3((uv*2.-1.+lensShift)*toView,-1.)*z;}
void main(){
 vec4 s=texture(gbuf,coord);if(s.w<.05||s.w>164.){gi=vec4(0.,0.,0.,1.);return;}
 vec3 p=pos(coord,s.w);
 float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec2 axis=vec2(cos(angle),sin(angle));
 float radius=clamp(1.4+s.w*.048,.4,5.46);
 vec2 extent=vec2(min(.32,radius/(2.*s.w)))/toView;
 float occ=0.;vec3 bounce=vec3(0.);
 int count=uFast?10:24;
 for(int i=0;i<count;i++){
  float f=(float(i)+.7)/float(count);
  vec2 uv=coord+axis*extent*f*f;
  axis=mat2(-.73737,-.67549,.67549,-.73737)*axis;
  vec4 v=textureLod(gbuf,uv,0.);
  vec3 d=pos(uv,v.w)-p;
  float l=length(d)+.00001;
  vec3 u=d/l;
  float w=max(0.,dot(s.xyz,u)-.065)*(1.-smoothstep(radius*.21,radius,l))*smoothstep(.012,.07,l);
  w*=float(v.w>.01);
  occ+=w;
  bounce+=min(textureLod(hdr,uv,0.).rgb,vec3(3.))*w*max(0.,dot(-u,v.xyz));
 }
 gi=vec4(bounce*(3.5/float(count)),clamp(1.-occ*3.408/float(count),.23,1.));
}`;
export const exposure=`
in vec2 coord;
uniform sampler2D hdr,previous;
uniform float uMix,uMode;
out vec4 state;
// 63-zone, centre-weighted incident estimate on pre-exposure HDR values.
// Alpha in each mip contains average log luminance. Small in-ground lamps
// should not darken the whole plaza. Exposures change in stops, not linearly.
void main(){
 float sum=0.,total=0.,high=0.;
 float lod=max(1.,log2(float(textureSize(hdr,0).y)/6.5));
 for(int j=-3;j<=3;j++)for(int i=-4;i<=4;i++){
  vec2 uv=vec2(.5,.48)+vec2(float(i)/9.6,float(j)/7.8);
  vec2 d=uv-vec2(.5,.48);
  float w=.15+exp(-13.*dot(d,d));
  vec4 t=textureLod(hdr,uv,lod);
  float lum=dot(t.rgb,vec3(.2126,.7152,.0722));
  sum+=w*clamp(t.a,-5.55,.53);
  high+=w*smoothstep(.47,1.6,lum);total+=w;
 }
 float key=exp(sum/total);
 bool night=uMode>.5&&uMode<1.5;
 float target=uMode>1.5?.89:night?
  clamp(.173*pow(key,-.608),.72,2.78):
  clamp(.324*pow(key,-.61),.59,1.56);
 if(uMode<1.5)target*=1.-.25*high/total;
 float a=log2(max(.01,texture(previous,coord).r)),b=log2(target);
 float gain=1.-exp(-uMix*(b<a?4.57:2.04));
 float result=uMix>.98?target:exp2(mix(a,b,gain));
 state=vec4(result,key,target,high/total);
}`;
export const compose=`
in vec2 coord;
uniform sampler2D hdr,gbuf,occlusion;
uniform vec2 px,toView;
uniform float tick,walk,uMode,shutter;
uniform mat4 trial;
uniform bool uFast,hasGI;uniform sampler2D still;uniform float history;
out vec4 pixel;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 glow(vec2 uv,float level){
 vec3 c=textureLod(hdr,uv,level).rgb;return c*smoothstep(.26,1.34,luma(c));
}
vec3 sampleCamera(vec2 uv,float depth){
 vec3 base=textureLod(hdr,uv,0.).rgb;
 // Keep buildings, road markings and trees at street distances in focus.
 if(!uFast||depth<135.)return base;
 float horizon=smoothstep(135.,310.,depth);
 return mix(base,textureLod(hdr,uv,1.05).rgb,.18*horizon);
}
void main(){
 vec2 t=coord-.5;
 vec2 axis=vec2(px.y/px.x,1.);
 float rr=4.*dot(t*axis,t*axis)/dot(axis,axis);
 vec2 uv=coord;
 vec4 s=texture(gbuf,uv);
 vec3 c=sampleCamera(uv,s.w);
 if(hasGI&&s.w>.03){
  vec4 sum=vec4(0.);float total=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   if(uFast&&i*j!=0)continue;
   vec2 q=uv+vec2(float(i),float(j))*px*2.;
   vec4 a=texture(gbuf,q);
   float w=(1./(1.+abs(a.w-s.w)*21./max(.3,s.w*.14)))*max(.0,dot(a.xyz,s.xyz))+.01;
   sum+=w*texture(occlusion,q);total+=w;
  }
  sum/=total;
  c*=sum.a;
  c+=sum.rgb*(.086+.38*min(sqrt(max(c,vec3(.0))),vec3(.85)));
 }
 bool dusk=uMode>.5&&uMode<1.5;
 vec3 bloom=glow(uv,2.)*.32+glow(uv,3.6)*.34+glow(uv,5.2)*.29+glow(uv,6.9)*.21;
 c+=bloom*(dusk?.376:.024)*vec3(1.05,.985,.93);
 c*=1.-rr*(walk*.173+.065);
 // Reproject only for edge stability. The camera never gathers along its motion vector.
 float depth=s.w>.025?s.w:780.;
 vec3 accum=mix(c,texture(still,coord).rgb,history);
 if(shutter>.0){
   vec4 proj=trial*vec4(vec3((uv*2.-1.)*toView,-1.)*depth,1.);
   vec2 old=proj.xy/max(proj.w,.001)*.5;
   if(proj.w>0.&&max(abs(old.x),abs(old.y))<.4999){
     vec4 prev=texture(still,old+.5);
     float rel=abs(prev.w-proj.w)/max(.22,proj.w);
     float matchZ=1.-smoothstep(.013,.072,rel);
     // The history limit tracks both local contrast and exposure-independent
     // luma variation, including at the edge of a lamp or a disoccluded tree.
     vec3 lo=c,hi=c;
     for(int i=0;i<4;i++){
       vec2 dir=i==0?vec2(1,0):i==1?vec2(0,1):i==2?vec2(-1,0):vec2(0,-1);
       vec3 nearColor=textureLod(hdr,uv+dir*px,0.).rgb;
       lo=min(lo,nearColor); hi=max(hi,nearColor);
     }
     vec3 margin=.007+.06*hi;
     vec3 past=clamp(prev.rgb,lo-margin,hi+margin);
     float vel=length((old-t)/px);
     float diff=abs(luma(c-past))/max(.018,luma(c+past));
   float confidence=matchZ*(.54-.38*smoothstep(1.,16.,vel))*(1.-.86*smoothstep(.08,.6,diff));
     accum=mix(c,past,confidence);
   }
 }
 pixel=vec4(accum,depth);
}`;
export const resolveFrag=`
in vec2 coord;uniform sampler2D still,expTex;
uniform float tick,walk,uMode,exposureEV,isoGrain;
uniform bool uFast;
uniform vec2 px;
out vec4 pixel;
vec3 aces(vec3 c){return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);}
vec3 noise3(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yxz+33.33);
 return fract((a.xxy+a.yxx)*a.zyx);
}
void main(){
 bool dusk=uMode>.5&&uMode<1.5;
 vec3 c=texture(still,coord).rgb;
 // Constrain sharpening to the local colour range to avoid halos near mullions.
 vec3 a=texture(still,coord+vec2(px.x,0)).rgb,b=texture(still,coord-vec2(px.x,0)).rgb;
 vec3 d=texture(still,coord+vec2(0,px.y)).rgb,f=texture(still,coord-vec2(0,px.y)).rgb;
 vec3 mn=min(min(a,b),min(d,f)),mx=max(max(a,b),max(d,f));
 vec3 lim=.12*c+.001;
 vec3 high=c-.25*(a+b+d+f);
 vec3 delta=clamp(high*(uFast?.54:.32),-lim,lim);
 c=clamp(c+delta,max(vec3(0.),min(c,mn)-.003),max(c,mx)+.003);
 float e=texture(expTex,vec2(.5)).r*exp2(exposureEV);
 c*=e;
 c=pow(aces(c),vec3(.45455));
 float lum=dot(c,vec3(.2126,.7152,.0722));
 // Fine luminance grain plus weaker, independent chroma noise, downstream
 // of supersampling. Lighter in highlights and in the white study model.
 vec2 uv=gl_FragCoord.xy+vec2(.717,1.165)*mod(tick,2048.);
 vec3 noise=noise3(uv)+noise3(uv.yx+143.5)-1.;
 float gain=(dusk?.027:.017)*(.18+walk*.82)*isoGrain;
 gain*=.63+.53*(1.-smoothstep(.12,.89,lum));
 c=c*.986+.010+gain*(.86*noise.g+.14*noise);
 pixel=vec4(c,1.);
}`;
export const auraV=`
in float radius;
out vec2 uv0;out float zDepth;
void main(){
 vec4 center=viewMatrix*vec4(position,1.);
 zDepth=-center.z;
 center.xy+=(uv-.5)*radius*3.;
 center.z+=.19;
 gl_Position=projectionMatrix*center;
 uv0=uv*2.-1.;
}`;
export const auraF=`
in vec2 uv0;in float zDepth;
layout(location=0)out vec4 c;layout(location=1)out vec4 d;
void main(){
 float r=length(uv0);if(r>1.)discard;
 float halo=exp(-6.8*r)*.88+exp(-32.*r)*3.25;
 halo+=.133*exp(-76.*abs(uv0.y)-5.*abs(uv0.x))+.058*exp(-75.*abs(uv0.x)-4.*abs(uv0.y));
 c=vec4(vec3(1.,.56,.214)*halo,0.);
 d=vec4(0.);
}`;
