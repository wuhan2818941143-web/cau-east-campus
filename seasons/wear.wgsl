 // Contact and traffic are independent fields projected in metric site
 // space. Both passes, all camera positions and the 4K export share them.
 let groundUV=(vec2f(71.5,97.5)+p.xz*.125)/vec2f(3584.,4096.);
 let localH=p.y-(textureSampleLevel(ground,clampS,groundUV,0.).b*10.-3.);
 let plan=useUV(p.xz);
 let groundLOD=clamp(log2(max(.125,footprint)*6.8),0.,4.);
 let trace=textureSampleLevel(ground,clampS,plan,groundLOD).ba;
 let close=1.-smoothstep(.017,.14,footprint);
 let bedHeight=1.-smoothstep(.18,.67,abs(localH));
 let byEdge=trace.x*bedHeight;
 let flow=trace.y*bedHeight;
 // Convert UV distances back to metres per independent face, so planks
 // and glazing collect dust only at their own lips and joints.
 let areaUV=max(.0000000001,abs(su.x*sv.y-su.y*sv.x));
 let sizeST=min(vec2f(300.),vec2f(length(dx*sv.y-dy*su.y),length(dy*su.x-dx*sv.x))/areaUV);
 let rimST=max(vec2f(0.),min(st,1.-st)*sizeST);
 let sep=min(rimST.x,rimST.y);
 let buff=clamp(.59+.86*(t0.r-.5)+.48*(t1.r-.5)+.26*(fine.a-.5),.08,1.);
 let grain0=fine.r-.5;
 let tone0=t0.r-.5;
 let tone1=t1.r-.5;
 var weatherFilm=0.;
 var glassDust=0.;
 let brandNew=k>=59&&k<=62;
 if(k==63){
   if(autumn){
     // Still a little darker and drier than foliage on the tree.
     let pigment=clamp(.71*albedo.r+.23*st.x+.15,0.,1.);
     albedo=mix(albedo,vec3f(.835,.542,.014)*pigment,.77);
   }
   if(spring){albedo=mix(albedo,vec3f(.275,.214,.064),.42);}
   if(!spring&&!cold&&!autumn){albedo*=vec3f(.49,.911,.725);}
   if(cold){albedo*=vec3f(.637,.73,.842);}
   let vein=smoothstep(.907,.99,st.y);
   albedo*=(.86+.155*st.y+.27*vein+.51*grain0)*select(1.,.62,live);
   relief=.154*(fine.gb-.5);rough=.78;
 }
 if(k==64){
   let inset=min(rimST.x,rimST.y);
   let seam=coverage(abs(inset-.027),.0045,footprint);
   let groove=abs(fract(st.x*12.)-.5)*.06583;
   let slot=coverage(groove,.0155,max(.0006,abs(su.x)+abs(sv.x))*.79);
   let slotEnds=smoothstep(.033,.041+footprint,rimST.y)*smoothstep(.045,.056+footprint,rimST.x);
   let cutout=slot*slotEnds*smoothstep(.008,.012+footprint,abs(st.y-.5)*.23);
   let bolt=length(rimST-vec2f(.044,.037));
   let bevel=(1.-smoothstep(.0,.011+footprint,abs(inset-.033)))*.023/(.023+footprint);
   let metal=mix(vec3f(.064,.073,.074),vec3f(.139,.085,.045),smoothstep(.44,.723,t1.r+.167*grain0));
   let frame=metal*(.91+.47*grain0+.18*buff+.66*bevel)*(1.-.65*seam);
   let surface=frame*(1.-.933*cutout)*(1.-.62*(1.-smoothstep(.001,.013,inset)));
   albedo=surface+vec3f(.092)*(1.-smoothstep(.004,.009+footprint,bolt))*.012/(.012+footprint);
   rough=.572+.138*cutout;gloss=.117-.095*cutout;relief=.149*(fine.gb-.5);
 }
 // Below one projected pixel retain the filtered base material. The
 // broad traffic and edge masks fade continuously before this branch.
 let wearDetail=(1.-smoothstep(76.,135.,dist))*select(1.,1.-smoothstep(24.,56.,dist),capture);
 if(age>.0&&!brandNew&&m!=2.&&wearDetail>0.){
   let srcAlbedo=albedo;let srcRough=rough;let srcGloss=gloss;let srcRelief=relief;
   let mark=k==0&&top&&bedHeight>.15&&
      (all(abs(tint.rgb*255.-vec3f(229.,224.,204.))<vec3f(.55))||
       all(abs(tint.rgb*255.-vec3f(218.,157.,67.))<vec3f(.55))||
       all(abs(tint.rgb*255.-vec3f(227.,178.,104.))<vec3f(.55))||
       all(abs(tint.rgb*255.-vec3f(207.,203.,192.))<vec3f(.55))||
       all(abs(tint.rgb*255.-vec3f(225.,225.,213.))<vec3f(.55)));
   if(mark||street){
    let surface=textureSampleGrad(noise,linearS,axes*.182+t1.rr*.006,dx*.182,dy*.182);
    let binder=textureSampleGrad(noise,linearS,axes*.792+vec2f(.28,.61),dx*.792,dy*.792);
    let cut=surface.a*close*smoothstep(.335,.594,t0.r);
    let wheel=flow*(.68+.32*buff);
    let dust=byEdge*(.36+.64*buff);
    if(mark){
      // Broken paint exposes aggregate first on the paths of wheels.
      let grit=binder.g*.4+.33*binder.r+.27*fine.a;
      let dryFilm=smoothstep(.54,.762, surface.r+.38*tone1-.284*tone0);
      let wear=smoothstep(.544,.711,grit+.071*wheel+.046*byEdge+.066*dryFilm)*mix(.22,1.,close);
      let opening=clamp(wear*.93+cut*.68+.246*wheel+.138*dust,.0,.89);
      albedo=mix(albedo*vec3f(.851,.849,.838),vec3f(.094,.091,.087)*(1.+tone1*.3+grain0),opening);
      albedo*=1.+.23*tone1+.21*grain0+.19*tone0;
      relief+=.32*(fine.gb-.5);rough=.68-.102*wheel;
    }else{
      // Rectangular utility repairs and their narrow bitumen seams.
      // Age is independent per inset, including under grazing angles.
      let stride=vec2f(6.93,8.43);
      let cell=axes/stride+vec2f(.68,.347);let tile=floor(cell);
      let f=hash2(tile+vec2f(11.,18.));let j=hash2(tile+vec2f(33.,41.));
      let center=(fract(cell)-.5)*stride+vec2f(f-.5,j-.5)*1.32;
      let dirCell=select(center,center.yx,j>.56);
      let border=abs(dirCell)-vec2f(.367+.51*j,.56+f*1.51);
      let seam=max(border.x,border.y)+.046*(binder.r-.5)+.012*(surface.g-.5);
      let pix=.012+min(.4,footprint)*.55;
      let present=select(.0,1.,hash2(tile+vec2f(21.71,72.33))>.775)*(1.-smoothstep(.19,1.13,footprint));
      let recessed=(1.-smoothstep(-pix,pix,seam))*present;
      let seal=(1.-smoothstep(.008,pix+.019,abs(seam)))*.027/(.027+pix)*present;
      albedo=mix(albedo,vec3f(.063,.066,.069)*(.655+.76*f+.47*tone1+.68*grain0),recessed*.63);
      albedo*=1.-wheel*.284-seal*.56-.35*cut+.174*tone0+.16*grain0;
      albedo=mix(albedo,vec3f(.179,.159,.122)*(.98+tone1*.52+grain0),dust*.34);
      rough=clamp(rough-wheel*.135+tone1*.18+recessed*.048,.369,.93);
      relief+=.145*(binder.gb-.5);gloss+=.013*wheel;
    }
    weatherFilm=dust*.28-.098*wheel;
   }else if((walk||k==1||k==44)&&top&&k!=26){
    let grid=select(vec2f(1.135,.72),select(vec2f(.594,.314),vec2f(.306,.305),k==23),walk);
    let index=axes/grid+vec2f(select(.0,fract(floor(axes.y/grid.y)*.5),walk),0.);
    let slab=floor(index);
    let joint=min(fract(index),1.-fract(index))*grid;
    let edgeDist=min(joint.x,joint.y);
    let tile=hash2(slab+vec2f(12.,.52));
    let salt=hash2(slab+vec2f(62.853,2.36));
    let chip=textureSampleGrad(noise,linearS,axes*.93+vec2f(.263,.477),dx*.93,dy*.93);
    let cloud=textureSampleGrad(noise,linearS,axes*.195+vec2f(.415,.123),dx*.195,dy*.195);
    let silt=trace.x*bedHeight*(.26+.74*buff);
    let polish=flow*(.3+.7*buff);
    let mip=1.-smoothstep(grid.y*.23,grid.y*.89,footprint);
    let width=.0025+.002*salt+.006*byEdge+.015*smoothstep(.55,.79,chip.r+.3*grain0)*close;
    let hair=min(1.,coverage(edgeDist,width,max(.0008,min(texWidth.x,texWidth.y)))+.19*exp(-edgeDist*57.));
    let grit=(.325+.51*buff+.165*salt)*hair*mip;
    let seep=(1.-smoothstep(.0,.045+.064*buff,edgeDist))*mip;
    let flood=smoothstep(.58,.88,cloud.r+.33*tone1+.28*tone0);
    let replacement=step(.946,tile);
    // Small changes of quarry batch, a cleaner replaced paver, a
    // burnished walking line and fine soil sheltered in the bevels.
    let mixTone=.264*tone0+.232*(cloud.r-.5)+.165*tone1+.435*grain0;
    albedo*=1.+mixTone*(1.-.38*polish)+mip*((tile-.5)*.18+replacement*.041);
    albedo*=vec3f(1.)+vec3f(.065,.018,-.054)*mip*(salt-.5)*2.;
    albedo*=1.-.079*polish-.226*silt-.114*flood-.27*grit-(.058+.111*silt)*seep;
    let oxide=clamp(.114*flood+.217*silt+.08*grit,.0,.36);
    albedo*=mix(vec3f(1.),vec3f(.83,.591,.313),oxide);
    let pores=(1.-smoothstep(.265,.36,chip.g+.09*grain0))*close;
    albedo*=1.-.236*pores;
    rough=clamp(.68-.192*polish+.23*tone1+.095*silt+.09*(tile-.5)*mip,.33,.87);
    relief+=.214*(fine.gb-.5)+.091*(chip.gb-.5);
    relief+=sign(fract(index)-.5)*(.104+.065*salt)*mip*vec2f(coverage(joint.x,width*1.51,texWidth.x),coverage(joint.y,width*1.51,texWidth.y));
    gloss+=.018*polish;
    weatherFilm=.271*silt+.131*grit-.16*polish;
   }else if(k==20||k==43){
     // Read lengthwise fibre on either bench orientation. Streaks are
     // parallel to the slat. Exposed top fibres go grey before the sides.
     let turn=sizeST.x<sizeST.y;
     let q=select(axes,axes.yx,turn);
     let qx=select(dx,dx.yx,turn);let qy=select(dy,dy.yx,turn);
     let scale=vec2f(.688,1.644);
     let wood=textureSampleGrad(woodTex,linearS,q*scale,qx*scale,qy*scale);
     let stretch=vec2f(.226,2.36);
     let streak=textureSampleGrad(noise,linearS,q*stretch+vec2f(.295,.149),qx*stretch,qy*stretch);
     let fibres=(streak.r-.5)*.61+(wood.r-.5)*.39;
     let exposure=select(.32,1.,top)*select(1.,.55,k==43);
     let knot=wood.a;
     let nose=(1.-smoothstep(.002,.015+footprint,sep))*.027/(.027+footprint);
     let seat=select(.0,1.,localH>.295&&localH<.72);
     let rubbed=exposure*smoothstep(.403,.79,.48+fibres+.22*tone0+.165*tone1+.14*seat+.096*nose);
     let ash=clamp(.57*rubbed+.245*nose+.134*exposure,0.,.791);
     let lightWood=vec3f(.365,.316,.249)*(.9+grain0*.42+fibres*.65);
     let grain=wood.r-.5;
     albedo=mix(albedo*(1.+.843*grain+.48*fibres+.38*tone1),lightWood,ash);
     albedo*=1.+.305*grain0-.19*smoothstep(.616,.87,knot)-.152*(1.-abs(ng.y))*buff;
     albedo*=1.-.46*byEdge*(1.-smoothstep(.06,.27,localH));
     relief=mix(relief,select(wood.gb,wood.bg,turn)*.57-vec2f(.285),.79);
     rough=clamp(.636-.221*rubbed+.172*grain+.09*tone0,.345,.839);
     gloss=.044+.018*rubbed;
   }else if((cement||k==6)&&!top){
     // Smooth directional sun fading, capillary moisture near grade,
     // water falling below joints and remnants of pale binder on plinths.
     let r=vec2f(.86,.072);
     let stain=textureSampleGrad(noise,linearS,axes*r+vec2f(.135,.711),dx*r,dy*r);
     let mottle=textureSampleGrad(noise,linearS,axes*.205+vec2f(.386,.537),dx*.205,dy*.205);
     let base=1.-smoothstep(.02,.29+.63*buff,max(0.,localH));
     let foundation=1.-smoothstep(.0,.109+tone1*.096,max(0.,localH));
     let lower=(1.-smoothstep(.012,.65,rimST.y))*step(.5,st.y);
     let lip=1.-smoothstep(.008,.136+max(.0,tone1)*.413,rimST.x);
     let wick=smoothstep(.553,.813,stain.r+.174*tone1+.174*tone0+.135*lip);
     let washed=wick*(.116+.067*lower+.119*base);
     let sideLight=clamp(.38*ng.z-.46*ng.x+.22,0.,1.);
     let wetFoot=base*(.24+.76*buff);
     let soiling=.34*wetFoot+.18*foundation+.51*washed+.077*lip*buff;
     let panel=hash2(floor(axes/vec2f(1.135,.72)));
     albedo*=1.+.175*tone0+.133*(mottle.r-.5)+.13*tone1+.24*grain0+(panel-.5)*.044;
     albedo*=vec3f(1.)-vec3f(.795,.962,1.14)*soiling;
     albedo=mix(albedo,vec3f(dot(albedo,vec3f(.374,.414,.212)))+vec3f(.038,.028,.023),sideLight*(.15+.18*buff));
     if(k==42&&localH<.82){
       let uvDo=mat2x2f(vec2f(.972,.537),vec2f(-.375,1.6));
       let pock=textureSampleGrad(noise,linearS,uvDo*axes+vec2f(.264,.745)+.24*t1.rr,uvDo*dx,uvDo*dy);
       let chip=smoothstep(.73,.86,pock.r+.32*tone1+.39*grain0+.122*base+.12*(pock.g-.5)+.28*tone0);
       albedo=mix(albedo,vec3f(.525,.488,.397)*(.862+.62*grain0),chip*.47*close*(1.-smoothstep(.23,.61,localH)));
       albedo*=1.-.188*base*buff+.17*tone1;
       relief+=.249*(pock.gb-.5);
     }
     rough=clamp(rough+.139*wetFoot-.111*wick+.106*tone1,.378,.921);
     relief+=.131*(fine.gb-.5);
     // Narrow sill drip tracks on the white aprons. Break their
     // lengths rather than tinting entire floors.
     if(k==31&&localH>2.&&tint.r>.635&&sizeST.y<2.45&&sizeST.y>.35){
       let e=(1.-smoothstep(.0,.162+buff*.37,rimST.y))*smoothstep(.39,.73,st.y);
       let wet=smoothstep(.417,.72,stain.r+.345*tone1);
       albedo*=1.-.198*e*(.18+.82*wet)-.092*e*lip;
     }
   }else if(glazing&&!top){
     // Dust at the lower gasket and light vertical rinsing. Keep the
     // reflected scene and the lit interior legible through every pane.
     let freq=vec2f(.939,.089);
     let rinse=textureSampleGrad(noise,linearS,axes*freq,dx*freq,dy*freq);
     let sill=1.-smoothstep(.008,.114+.063*buff,sep);
     glassDust=clamp(.035*buff+.167*sill*buff+.096*smoothstep(.543,.851,rinse.r+.157*tone1),0.,.25);
   }else if(k==10||k==3||k==18||k==40){
     let foot=1.-smoothstep(.017,.27,abs(localH));
     let film=foot*(.247+.66*buff);
     let edgeWear=(1.-smoothstep(.002,.007,sep))*close*step(.098,min(sizeST.x,sizeST.y));
     albedo*=1.+.137*tone1+.191*grain0+.114*tone0-.27*film;
     albedo=mix(albedo,vec3f(.193,.146,.103)*(.6+.55*t1.r),.332*film);
     albedo+=vec3f(.064,.057,.047)*edgeWear*buff;
     rough=clamp(rough+.17*film+.134*tone1,.258,.89);
     gloss*=.806-.38*film;
   }else if(k==35||k==16){
     let barkUV=vec2f(.849,.221);
     let bark=textureSampleGrad(noise,linearS,axes*barkUV,dx*barkUV,dy*barkUV);
     let chalk=1.-smoothstep(.822,1.19,localH+.267*tone1+.097*grain0);
     let skip=smoothstep(.67,.797,bark.r+.195*tone1+.166*grain0+.214*bedHeight);
     albedo*=1.+tone0*.205+tone1*.158+.282*(bark.r-.5);
     if(k==35){albedo=mix(albedo,vec3f(.092,.065,.036)*(.981+.564*grain0),chalk*skip*.776);}
     albedo*=1.-.346*bedHeight*buff;
     relief+=.121*(fine.gb-.5);
   }else if(k==8){
     let bare=byEdge*smoothstep(.379,.676,t1.r+.3*tone0+.25*grain0);
     let loam=vec3f(.11,.071,.036)*(1.+.535*tone1+.836*grain0);
     albedo=mix(albedo,loam,.695*bare);
     albedo*=1.-.168*byEdge+.186*tone0;
   }
   albedo=clamp(mix(srcAlbedo,albedo,age*wearDetail),vec3f(.0002),vec3f(1.22));
   rough=mix(srcRough,rough,age*wearDetail);gloss=mix(srcGloss,gloss,age*wearDetail);
   relief=mix(srcRelief,relief,age*wearDetail);weatherFilm*=age*wearDetail;
 }
