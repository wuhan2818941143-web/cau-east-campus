fn radiance(p:vec3f,n0:vec3f,tint:vec4f,f:vec4f,st:vec2f,eye:vec3f,sun:vec3f,key:vec3f,sky:vec3f,look:vec4f,m:f32,climate:vec4f,
  nearMatrix:mat4x4f,wideMatrix:mat4x4f,nearMap:texture_2d<f32>,wideMap:texture_2d<f32>,
  environment:texture_2d<f32>,skyFilter:sampler,noise:texture_2d<f32>,rock:texture_2d<f32>,woodTex:texture_2d<f32>,barkTex:texture_2d<f32>,turf:texture_2d<f32>,turfN:texture_2d<f32>,shrub:texture_2d<f32>,linearS:sampler,ground:texture_2d<f32>,clampS:sampler,asphalt:texture_2d<f32>,waterMap:texture_2d<f32>,glassMap:texture_2d<f32>,waterVP:mat4x4f,glassVP:mat4x4f,plane:vec4f,age:f32)->vec4f{
 let zone=i32(round(tint.a*255.));
 let cladding=zone==67||zone==68;
 let k=select(zone,1,cladding);
 let ray=p-eye;let dist=max(.0001,length(ray));let view= -ray/dist;
 let spring=climate.x==0.;let autumn=climate.x==2.;
 let isDusk=look.w>.001;let frost=climate.y==3.;let cold=climate.x==3.;
 let sunlight=dot(-view,sun);
 var n=normalize(n0);
 n=select(n,-n,dot(n,view)< -.0001);
 let ng=n;
 let dir=abs(n);
 let top=dir.y>.61;
 // Keep continuous derivatives over snow shoulders. Changing projection at
 // the lip would select a coarse light-map mip and draw a dotted seam.
 let axes=select(select(select(p.xy,p.zy,dir.x>dir.z),p.xz,top),p.xz+p.y*vec2f(.32,.47),k==38);
 let dx=dpdx(axes);let dy=dpdy(axes);
 let footprint=max(length(dx),length(dy));
 let texWidth=max(vec2f(.0002),abs(dx)+abs(dy));
 let su=dpdx(st);let sv=dpdy(st);
 let uv=axes;
 if(k==255){
  return vec4f(skyRadiance(environment,skyFilter,-view,sun,0.),1120.);
 }
 let capture=abs(plane.w)>.0001;
 let deciduous=k==9||k==66;
 let golden=deciduous&&autumn;
 let plant=deciduous||k==65||k==36||k==39||k==37;
 let glazing=k==2||k==12||k==15||k==21||k==24||k==25||k==32||k==51;
 let street=k==14;
 let cement=k==1||k==31||k==42||k==44;
 let walk=k==4||k==5||k==23||k==26;
 let bed=k==7||k==8;
 let flatGround=top&&(walk||k==61||k==13||k==27||k==28||street||k==29||k==0||k==1||k==8);
 // @cutouts
 let lightUV=(p.xz+vec2f(192.,296.))/vec2f(448.,752.);
 let inMap=all(lightUV>=vec2f(0.))&&all(lightUV<=vec2f(1.));
 let lightLod=clamp(log2(footprint*8.),0.,6.);
 let map=select(vec2f(1.,0.),textureSampleLevel(ground,clampS,lightUV,lightLod).rg,inMap);
 // Premultiplied branch atlas. Decode colour and normal *after* mip
 // interpolation. The crown normal stays fixed when the camera walks past.
 if((deciduous||k==65)&&m!=2.){
   let fir=k==65;
   let crown=normalize(n0);
   let blade=clamp(f.rgb/max(.22,f.a),vec3f(.0),vec3f(1.));
   let paper=smoothstep(.145,.325,blade.r);
   let varN=(blade.gb-.5)*(.81-.48*smoothstep(12.,82.,dist));
   let leafN=normalize(crown+vec3f(varN.x,varN.y,-.63*varN.x+.56*varN.y));
   let clusterTone=textureSampleLevel(noise,linearS,(p.xz+vec2f(.63,-.42)*p.y)*.129,clamp(log2(1.+dist*.096),0.,5.)).r;
   let shoot=clamp((tint.g-.215)*2.175,.0,1.);
   let health=clamp(.43*clusterTone+.42*shoot+.15*blade.r,0.,1.);
   let shade=clamp(.493+.546*shoot+.77*(blade.r-.56)+.32*(clusterTone-.51),.29,1.37);
   let twig=vec3f(.082,.047,.026)*(.65+.415*shade);
   var pigment=mix(vec3f(.041,.089,.024),vec3f(.211,.32,.083),health*health);
   // Local tint variation from the tree seed, independent of screen position.
   pigment*=vec3f(clamp(tint.r/max(.1,tint.g),.68,1.02),1.,.83+tint.b);
   if(spring){pigment*=vec3f(1.19,1.115,1.02);}
   if(fir){pigment=mix(vec3f(.018,.053,.032),vec3f(.083,.159,.062),health);}
   if(golden){
    let ginkgo=select(.0,1.,k==66);
    pigment=mix(vec3f(.427,.133,.008),vec3f(.93,.567,.052),health);
    pigment*=vec3f(1.,.98+.143*ginkgo,.94+.37*ginkgo);
   }
   // The exposed shelves hold snow. Undersides and some tips stay green.
   let load=crown.y+1.44*(clusterTone-.5)+.87*(blade.r-.58);
   let powder=select(.0,.977*smoothstep(.014,.53,load),fir&&frost);
   var al=mix(twig,pigment*shade,paper);
   al=mix(al,vec3f(.701,.769,.893),powder);
   let facing=dot(sun,leafN);
   let lateral=smoothstep(-.69,.94,facing);
   let height=clamp(crown.y*.45+.55,.0,1.);
   let back=pow(max(.0,sunlight),4.);
   let thin=paper*(1.-powder)*select(1.,.39,fir);
   let through=thin*(.15+.20*max(.0,-facing)+back*(.44+.19*blade.r));
   let transColor=select(vec3f(1.53,1.14,.48),vec3f(1.17,1.08,.48),golden);
   // Match near geometry with a smaller footprint on distant leaf cards.
   var vis=0.;
   if(dist<55.){vis=leafShadow(p,crown,sun,nearMap,nearMatrix,2);}
   if(dist>42.){
     let distant=cineShadow(p,crown,sun,nearMap,wideMap,nearMatrix,wideMatrix,dist);
     vis=mix(vis,distant,smoothstep(42.,55.,dist));
   }
   let direct=key*vis*(vec3f(.037+.754*lateral)+through*transColor)*select(.91,.745,golden);
   let shadeLight=sky*(.538+.53*height+.19*shoot)*mix(.65,1.,height);
   let warm=key*vec3f(.114,.109,.069)*(.28+.72*health);
   let bulb=map.g*exp(-abs(p.y-3.65)*.39);
   let nightLight=vec3f(1.,.61,.243)*look.w*(.023+.778*bulb)*(.65+.54*(1.-height));
   let skyRim=(.042+.096*climate.w)*pow(1.-abs(dot(leafN,view)),3.);
   let ambient=shadeLight+warm+nightLight+sky*skyRim;
   let halfway=normalize(sun+view);
   let wax=pow(max(.0,dot(leafN,halfway)),22.)*vis*thin*(1.-back);
   let glint=key*wax*select(.026,.054,climate.y==2.)*(1.-smoothstep(8.,51.,dist));
   let lit=al*(direct+ambient)+glint;
   return vec4f(aerial(lit,dist,sunlight,key,sky,look,climate),dist);
 }
 let t0=textureSampleGrad(noise,linearS,axes*.0763,dx*.0763,dy*.0763);
 let t1=textureSampleGrad(noise,linearS,axes*.422+t0.gg*.066,dx*.422,dy*.422);
 let fine=textureSampleGrad(rock,linearS,axes*1.21+t1.ar*.032,dx*1.21,dy*1.21);
 let t2=textureSampleLevel(noise,linearS,p.xz*.00357+p.y*.002,0.);
 let zenith=clamp(.51+.49*ng.y,0.,1.);
 let ambient=sky*(.338+.451*zenith)*mix(vec3f(1.),vec3f(1.08,1.018,.994),look.y);
 let occlusion=mix(1.,map.r,exp(-max(0.,p.y-.3)*1.18));
 let contact=mix(.47,1.,smoothstep(-.28,1.63,p.y))*select(1.,1.12,top||k==38);
 let mortar=vec3f(.607,.538,.463);
 var albedo=pow(max(vec3f(.025),tint.rgb),vec3f(2.2));
 var rough=.78;
 var relief=vec2f(0.);
 var gloss=.03;
 var edge=1.;
 var fill=vec3f(0.);
 var wet=0.;
 let live=climate.y==2.;
 let region=p.x>77.&&p.x<171.&&p.z> -46.4&&p.z<41.;
 let panelColor=hash2(floor(axes/vec2f(1.8,3.16)));
 let hash=hash2(floor(axes/vec2f(3.22,3.11)));
 if(plant){
   albedo*=max(vec3f(.18),mix(vec3f(1.),f.rgb,.58));
   if(k==36||k==39){albedo*=.31;}
   relief=(f.gb-.5)*.34;
 }else if(bed){
   let soilMix=textureSampleLevel(noise,linearS,p.xz*.093,0.).r;
   let turn=mat2x2f(vec2f(.743,-.669),vec2f(.669,.743));
   let mask=smoothstep(.315,.69,soilMix*.53+.47*t1.r);
   let damp=climate.y==2.;
   if(k==8){
     // A measured-size photo sample and a rotated, offset sample. Blend by
     // slow soil variation instead of transparently repeating the same tile.
     let a=axes*.387;
     let b=turn*(axes*.452)+vec2f(.461,.347);
     let texA=textureSampleGrad(turf,linearS,a,dx*.387,dy*.387);
     let texB=textureSampleGrad(turf,linearS,b,turn*dx*.452,turn*dy*.452);
     let al=mix(texA.rgb,texB.rgb,mask);
     let micro=dot(al,vec3f(.242,.651,.107));
     let diversity=clamp(.55*soilMix+.36*t1.r+.09*t2.r,0.,1.);
     var base=mix(vec3f(.027,.068,.012),vec3f(.115,.182,.033),diversity);
     if(spring){base*=vec3f(1.08,1.21,1.06);}
     if(autumn){base=mix(base,vec3f(.26,.173,.052),.25+.49*diversity);}
     if(cold){base=mix(vec3f(.147,.095,.042),vec3f(.328,.242,.13),diversity);}
     let blade=clamp(pow(micro*2.14,2.38),.103,2.16);
     albedo=base*blade*(.635+.519*soilMix)*vec3f(.81,.86,1.);
     if(!cold){albedo=mix(albedo,vec3f(.142,.081,.029)*blade,.54*smoothstep(.135,.234,al.r-al.g+.024*t0.r));}
     let normalA=textureSampleGrad(turfN,linearS,a,dx*.387,dy*.387).rg;
     let normalB=textureSampleGrad(turfN,linearS,b,turn*dx*.452,turn*dy*.452).rg;
     let nm=mix((normalA-.5)*vec2f(1.,-1.),transpose(turn)*((normalB-.5)*vec2f(1.,-1.)),mask);
     // Carry the large patches and the darker, compressed thatch through
     // the transition to the mipmapped, mostly horizontal view of the lawn.
     let mid=smoothstep(4.6,16.,dist);
     let patches=clamp(.91+1.29*(t0.r-.5)+.72*(soilMix-.5)+.52*(t1.g-.5),.57,1.22);
     albedo*=mix(vec3f(1.),vec3f(.866,.923,.89)*patches,mid);
     relief=nm*.83;
     rough=.86;gloss=.012;
   }else{
     let m1=textureSampleGrad(shrub,linearS,axes*.613,dx*.613,dy*.613);
     let m2=textureSampleGrad(shrub,linearS,turn*axes*.73,turn*dx*.73,turn*dy*.73);
     let leaf=mix(m1.rgb,m2.rgb,mask);
     albedo=pow(max(vec3f(.044),leaf),vec3f(1.95))*(.68+.57*soilMix)*vec3f(.85,1.04,.88);
     if(spring){albedo*=vec3f(1.15,1.18,.931);}
     if(autumn){albedo*=vec3f(1.29,.934,.792);}
     if(cold){albedo*=vec3f(1.24,.723,.542);}
     // The little gaps between leaves reveal the dark heart of the shrub.
     albedo*=mix(.46,1.,smoothstep(3.6,10.5,dist));
     relief=(vec2f(leaf.r,leaf.g)-vec2f(.252,.347))*.46;
     rough=.684;gloss=.028;
   }
   if(damp){albedo*=.72;rough=.435;gloss*=1.31;}
 }else if(k==16||k==20||k==34||k==35||k==43){
   let trunk=k==16||k==35;
   let freq=select(vec2f(.74,1.43),vec2f(1.73,.72),trunk);
   var grain=vec4f(.5);
   if(trunk){grain=textureSampleGrad(barkTex,linearS,uv*freq,dx*freq,dy*freq);}
   else{grain=textureSampleGrad(woodTex,linearS,uv*freq,dx*freq,dy*freq);}
   albedo*=.52+.42*t1.r+.52*grain.r;
   if(k==35){
    albedo=mix(vec3f(.112,.092,.051),vec3f(.532,.497,.394),smoothstep(.39,.65,t0.r*.4+t1.r*.46+grain.r*.14));
    albedo=mix(albedo,vec3f(.71,.697,.63),.72*(1.-smoothstep(.83,1.18,p.y)));
   }
   if(trunk){
    albedo*=clamp(1.035+.62*(grain.r-.505)-.36*(grain.a-.42),.43,1.55);
    rough=.77+.15*grain.a;
   }
   relief=(grain.gb-.5)*select(.44,.684,trunk);
 }else if(street){
   let grit=textureSampleGrad(rock,linearS,uv*.69+t0.r*.08,dx*.69,dy*.69);
   albedo=mix(albedo,vec3f(.082,.089,.095),.42);
   albedo*=.34+.56*t0.r+.37*t1.b+.24*grit.r+.25*grit.a;
   albedo*=1.+.28*(fine.r-.501)+.31*(t2.g-.52);
   let slit=abs(.5-t0.r*.57-t1.g*.39-.04*fine.r);
   let fissure=(1.-smoothstep(.002,.013+.034*footprint,slit))*(1.-smoothstep(.006,.048,footprint))*smoothstep(.44,.68,t1.r);
   albedo*=1.-.4*fissure;
   let freq=vec2f(.127,.112);
   let band=uv*freq+t0.rg*.076;
   let tar1=textureSampleGrad(asphalt,linearS,band,dx*freq,dy*freq).g;
   let tar2=textureSampleGrad(asphalt,linearS,band.yx*1.34+vec2f(.452,.175),dx.yx*freq.yx*1.34,dy.yx*freq.yx*1.34).g;
   let tar=mix(tar1,tar2,smoothstep(.35,.63,t2.r*.48+t0.r*.52));
   albedo*=clamp(pow(max(.02,tar)*3.034,1.72),.238,1.641)*(1.026+.32*(fine.r-.5));
   rough=.599+.18*t0.b+.11*tar;relief=(grit.gb-.5)*.41+(fine.gb-.5)*.265;
 }else if(walk||cement||k==6||k==0){
   let grid=select(select(vec2f(1.135,.72),vec2f(.298,.083),k==6),select(vec2f(.594,.314),vec2f(.306,.305),k==23),walk);
   let row=uv.y/grid.y;
   let layer=select(.0,fract(floor(row)*.5),k==6||walk);
   let cells=uv/grid+vec2f(layer,0.);
   let index=floor(cells);
   let shift=hash2(index);
   let inner=fract(cells);
   let rim=min(inner,1.-inner)*grid;
   let span=select(.0028,.0047,k==6);
   var seam=1.-(1.-coverage(rim.x,span,texWidth.x))*(1.-coverage(rim.y,span,texWidth.y));
   if(cladding){
     // Panel UVs follow each staggered joint. Integrate narrow strips, even
     // at grazing angles, instead of sampling the illuminated tile returns.
     let ds=max(abs(su)+abs(sv),vec2f(.00001));
     let edgeUV=min(st,1.-st);
     let halfWidth=vec2f(.007,select(.008,.026,zone==68&&st.y<.5));
     let joint=halfWidth*ds/texWidth;
     let vx=coverage(edgeUV.x,joint.x,ds.x);
     let vy=coverage(edgeUV.y,joint.y,ds.y);
     seam=1.-(1.-vx)*(1.-vy);
   }
   let fade=1.-smoothstep(grid.y*.24,grid.y*.96,footprint);
   let detail=select(1.,.0,k==0||k==31||k==42||k==26);
   let cloudUV=vec2f(.171,.304);
   let grain=textureSampleGrad(rock,linearS,axes*cloudUV+t0.rr*.041,dx*cloudUV,dy*cloudUV);
   let weather=.128*(t0.r-.5)+.129*(t1.r-.5)+.21*(fine.r-.5)+.144*(grain.r-.5);
   albedo*=1.+weather+detail*fade*(shift-.5)*select(.072,.19,walk||k==6)*select(1.,0.,cladding);
   if(k==6){albedo=mix(albedo,mortar,.63*seam*fade);albedo*=vec3f(.839,.802,.76);}
   else{edge=1.-seam*fade*detail*.63;albedo*=edge;}
   if(k==26&&abs(p.x-.625)<1.23&&p.z> -1.11&&p.z< -.29){albedo*=.605;}
   relief=(fine.gb-.5)*.138+(grain.gb-.5)*.11;
   if(!cladding){relief+=sign(inner-.5)*detail*fade*.17*vec2f(coverage(rim.x,span*2.,texWidth.x),coverage(rim.y,span*2.,texWidth.y));}
   rough=.53+.164*t1.r+.112*(fine.a-.5);
   relief+=.088*(fine.bg-.5)*(1.-smoothstep(.004,.028,footprint));
   if(k==0){rough=.71;}
 }else if(k==59||k==60||k==61||k==62){
   // Fresh pigmented polyurethane and textured resin. No streaks, runoff
   // or bleaching. Fade only subpixel granules over distance.
   let granule=textureSampleGrad(rock,linearS,axes*2.85,dx*2.85,dy*2.85);
   let grip=k==60;
   let fresh=k==59;
   let intensity=select(.065,.119,grip)*(1.-smoothstep(.0036,.037,footprint));
   relief=(granule.gb-.5)*intensity;
   albedo*=select(.90,.756,fresh)*(1.+intensity*(granule.r-.5));
   gloss=select(.022,.044,grip);rough=select(.711,.547,grip);
   if(k==62){gloss=.092;rough=.39;}
   if(k==61){gloss=.048;rough=.64;}
   if(climate.y==2.){gloss*=1.39;rough*=.76;}
 }else if(k>=47&&k<=58&&k!=51&&k!=56){
   let axis=select(axes.y,p.x,top);
   let sw=select(texWidth.y,texWidth.x,top);
   let stepSize=select(.226,.115,k==48);
   let distRib=abs(fract(axis/stepSize+.5)-.5)*stepSize;
   let visible=1.-smoothstep(.025,stepSize*.83,sw);
   let seam=mix(.118,coverage(distRib,.0126,sw),visible);
   albedo*=.97-.441*seam+.07*t0.g;
   rough=.372;gloss=.135;
 }else if(k==10||k==18||k==40||k==56||k==3){
   gloss=select(.172,.36,k==56);rough=select(.412,.19,k==56);
   if(k==40){albedo*=.715;}
 }else if(k==17){
   let coord=axes/vec2f(3.3,3.14);
   let cell=floor(coord);let a=fract(coord);
   let d=abs(a-.5);
   let span=max(vec2f(.048,.037),texWidth/vec2f(3.3,3.14));
   let glass=coverage(d.x,.329,span.x)*coverage(d.y,.278,span.y);
   let val=hash2(cell);
   let tint2=mix(vec3f(.042,.073,.086),vec3f(.165,.237,.288),val);
   albedo=mix(albedo,tint2,glass*(1.-smoothstep(.79,2.8,footprint)));
   if(isDusk&&val>.70){fill+=glass*look.w*mix(vec3f(.673,.387,.131),vec3f(.332,.441,.627),fract(val*3.86));}
 }
 // @wear
 if(live&&flatGround&&!bed&&k!=13){
  wet=clamp(.22+weatherFilm+.91*smoothstep(.44,.63,t0.g*.73+t1.r*.27),0.,1.);
  albedo*=1.-.42*wet;rough=mix(rough,.148,wet);gloss+=wet*.17;
 }
 if(frost&&!glazing){
  // Cleared paving in Beijing, with meltwater and windrows at the edges.
  // All masks stay in site metres, including the narrow melt line.
  let clump=clamp(.49*t0.r+.39*t1.g+.12*fine.a,.0,1.);
  let dust=clamp(.48*t1.r+.27*t0.g+.25*fine.r,.0,1.);
  let lift=normalize(n0).y;
  var powder=0.;
  if(k==8){
   powder=clamp(.98+.063*(clump-.5)-.035*(1.-occlusion),.83,1.);
  }else if(k==7){
   powder=.95*smoothstep(.19,.78,ng.y+.72*(dust-.45));
  }else if(k==38){
   powder=.89+.11*smoothstep(.02,.113,localH);
  }else if(k==36||k==37){
   powder=.85*smoothstep(.26,.69,dust+.4*(clump-.44));
  }else if(k==16||k==35){
   powder=.931*smoothstep(.26,.763,lift+.65*(clump-.45));
  }else if(flatGround&&k!=13&&abs(localH)<.28){
   let windrow=byEdge*1.08-flow*.29+.93*(clump-.5)+.44*(dust-.51);
   let slush=smoothstep(.14,.46,windrow);
   powder=.975*smoothstep(.185,.56,windrow);
   let damp=clamp(.28+.33*slush+.41*clump+.43*(t0.g-.44),.12,.92);
   albedo*=vec3f(.8,.864,.92)*(1.-.41*damp);
   wet=(.048+.166*damp)*(1.-powder);
   rough=mix(rough,.435,damp);gloss+=.032*damp;
  }else if(ng.y>.38&&k!=13&&k!=63&&k!=64){
   powder=.951*smoothstep(.42,.89,ng.y+.68*(dust-.51))*smoothstep(.22,.485,clump);
  }
  let crust=vec3f(.776,.838,.929)*(.91+.159*clump+.097*(dust-.46));
  albedo=mix(albedo,crust,powder);
  relief=mix(relief,(t1.gb-.5)*.101+(fine.gb-.5)*.093,powder);
  rough=mix(rough,.894,powder);gloss=mix(gloss,.018,powder);
 }
 if(m==2.){albedo=select(vec3f(.73,.71,.67),vec3f(.354,.372,.39),plant||glazing||flatGround);rough=.91;gloss=.018;}
 n=normalize(n+select(select(vec3f(relief,0.),vec3f(0.,relief.yx),dir.x>dir.z),vec3f(relief.x,0.,relief.y),top));
 let nv=clamp(dot(n,view),0.,1.);
 let nl=max(0.,dot(sun,n));
 let vis=cineShadow(p,ng,sun,nearMap,wideMap,nearMatrix,wideMatrix,dist);
 let direct=key*nl*vis;
 let bounce=key*vec3f(.056,.046,.036)*(1.-.62*ng.y)*(.61+.39*occlusion);
 let indirect=(ambient+bounce)*(.33+.67*occlusion)*select(mix(.55,1.,contact),1.,flatGround);
 var col=albedo*(indirect+direct);
 if(plant){
  col+=albedo*key*(.06+.51*pow(max(.0,sunlight),3.))*(.19+.81*vis);
 }
 let halfDir=normalize(view+sun);
 let nh=max(.0,dot(n,halfDir));let rs=max(.008,rough*rough*rough*rough);
 let divisor=(1.+nh*nh*(rs-1.));
 let fres=gloss+(1.-gloss)*pow(1.-nv,5.);
 let spec=rs/(3.1416*divisor*divisor);
 let masking=(rough+1.)*(rough+1.)*.125;
 let specular=fres*spec*nl/(4.*mix(nv,1.,masking)*mix(nl,1.,masking)+.001);
 col+=key*vis*min(specular,1.95)*.48;
 // Broad, rough sky reflection on dry aggregate and honed stone.
 // Scale its grazing response by exposure to the sky and compression.
 if((street||walk||k==16||k==35)&&m!=2.){
   let sheen=pow(1.-nv,3.);
   let roughF=(.75-.48*rough)*(.82+.36*fine.a);
   let gate=occlusion*(1.-wet)*select(.41,1.,top);
   col+=sky*(.009+.052*sheen)*roughF*gate;
 }
 let r=reflect(-view,n);
 if((glazing||k==13||wet>.001||k==56)&&m!=2.){
   let env=skyRadiance(environment,skyFilter,r,sun,select(1.26,2.72,wet>.0));
   let around=atan2(r.z,r.x);
   let h=hash2(vec2f(floor(19.*around),1.));
   let skyline=.028+.17*h-min(.29,p.y*.008);
   let sil=smoothstep(skyline-.034,skyline+.014,r.y);
   let angularWidth=footprint/max(.1,dist);
   let strip=slats(around*56.-.945,.055,angularWidth*56.);
   let trans=slats((r.y+p.y*.009)*43.-.955,.045,(angularWidth+.009*texWidth.y)*43.);
   let city=vec3f(.27,.312,.369)*(.35+.329*h+.29*max(trans,strip));
   var reflectance=mix(city*(ambient+.21*key),min(vec3f(4.),env),sil);
   reflectance*=.618+.382*smoothstep(-.23,.014,r.y);
   if(frost&&wet>.0){reflectance=mix(.58*ambient,env,smoothstep(-.07,.39,r.y));}
   if(!capture){
    if((wet>.0||k==13)&&plane.x>.5){
      let q=waterVP*vec4f(p.x,plane.z,p.z,1.);
      let tc=q.xy/q.w*vec2f(.5,-.5)+.5;
      let ripple=(t1.gb-.5)*.0078+(fine.bg-.5)*.0051;
      let amount=smoothstep(.002,.099,min(min(tc.x,tc.y),min(1.-tc.x,1.-tc.y)));
      let crossUV=tc+ripple;
      let spec=textureSampleLevel(waterMap,clampS,crossUV,0.).rgb;
      let b=textureSampleLevel(waterMap,clampS,crossUV+vec2f(.0011,.0032),0.).rgb;
      reflectance=mix(reflectance,min(vec3f(8.),mix(spec,b,.365)),amount);
    }
    if(glazing&&((plane.y==1.&&k==32)||(plane.y==2.&&p.x> -32.&&p.x<54.&&abs(p.z+45.)<1.31)||(plane.y==3.&&region&&abs(p.z-40.3)<1.75))){
      var u=p;
      if(plane.y==1.){u.x=100.60;}else if(plane.y==2.){u.z= -45.59;}else{u.z=40.88;}
      let q=glassVP*vec4f(u,1.);
      let tc=q.xy/q.w*vec2f(.5,-.5)+.5;
      let amount=smoothstep(.0,.04,min(min(tc.x,tc.y),min(1.-tc.x,1.-tc.y)));
      let spec=textureSampleLevel(glassMap,clampS,tc+(t0.rg-.5)*.002,0.).rgb;
      reflectance=mix(reflectance,spec,amount*.917);
    }
   }
   if(glazing){
    let smoothGlass=k==2||k==15||k==25||k==32||k==51;
    let windowBand=select(3.08,3.62,p.x< -55.);
    let v=fract((axes.y-5.4)/windowBand);
    let u=fract(axes.x/3.39);
    let randwin=hash2(vec2f(floor(axes.x/3.39),floor((axes.y-5.4)/windowBand)));
    let hem=.96-randwin*.48;
    let drape=smoothstep(hem-texWidth.x*.15,hem+texWidth.x*.15,u)*(.68+.26*cos(axes.x*40.))*(1.-smoothstep(.03,.081,texWidth.x));
    let blind=1.-.31*slats(axes.y*5.-.5,.063,texWidth.y*5.);
    var interior=albedo*vec3f(.36,.41,.43)*(.42+.61*randwin)*(indirect+direct*.32);
    interior+=drape*indirect*.137;
    let angle=select(.13,.278,smoothGlass)+.55*pow(1.-nv,3.);
    col=interior*blind+reflectance*vec3f(.658,.838,.96)*angle*(.77+.26*panelColor);
    if(glassDust>0.){
      let shade=hash2(floor(axes/vec2f(3.39,3.08))+vec2f(6.734,2.61));
      let curtain=mix(vec3f(.793,.874,.962),vec3f(1.174,1.077,.969),shade);
      let mask=(1.-smoothstep(.21,1.75,footprint))*age;
      col*=mix(vec3f(1.),curtain*(.895+.2*randwin),mask*.8);
      col=mix(col,vec3f(.187,.179,.154)*(indirect+direct*.37),glassDust*mask);
    }
    if(k==15){col*=.55;}
    if(k==51){col+=vec3f(.091,.133,.145)*indirect;}
    if(isDusk||m==4.){
      let isOn=k==21||(k==12&&tint.r>.327&&randwin>.231)||(k==25&&v>.31);
      let lampTone=mix(vec3f(1.,.56,.248),vec3f(.55,.8,1.),smoothstep(.534,.85,randwin));
      let line=coverage(abs(v-.795),.035,max(.04,texWidth.y/windowBand))*coverage(abs(u-.5),.275,max(.08,texWidth.x/3.39));
      let dim=select(look.w,.219,m==4.);
      if(isOn){
       fill+=lampTone*dim*(.237+.52*randwin+.38*smoothstep(.35,.76,v)+1.06*line)*(.46+.54*blind)*(.97-.41*drape);
       if(region&&k==21&&p.y>5.4){fill=mix(fill,vec3f(.62,.83,.884),.55)*select(.4,1.1,abs(ng.y)>.5);}
      }
      if(region&&p.y<5.1&&abs(p.x-100.6)<2.){fill+=vec3f(.098,.189,.17)*(.16+.9*randwin);}
    }
   }else if(k==13){
    let distortion=t1.g-.5;
    col=mix(vec3f(.04,.12,.142)*indirect,reflectance,.38+.52*(1.-nv))*(1.+.26*distortion);
   }else if(k==56){col=reflectance*.66+vec3f(.11)*direct;}
   else{col+=reflectance*(.116+.526*pow(1.-nv,3.))*wet;}
 }
 if(isDusk&&m!=2.){
  let passiveLight=col;let constantFill=fill;
  // Pool from the path light beside the wall and the existing arcade.
  if(p.x>150.&&p.x<181.&&p.z>27.&&p.z<52.){
   let lamp=vec3f(173.44,5.66,41.29)-p;
   let r2=dot(lamp,lamp);
   let glow=select(.69,.21,lamp.y<-.15);
   let flank=vec3f(160.18,4.71,41.64)-p;
   let r3=dot(flank,flank);
   let strength=(.13+max(0.,dot(n,normalize(lamp))))*glow/(1.+r2*.067);
   let wash=(.17+max(0.,dot(n,normalize(flank))))/(1.+r3*.047);
   col+=albedo*(vec3f(1.08,.78,.425)*strength+vec3f(.354,.31,.247)*wash);
  }
  // ICB north lobby. The glazed drum is continuous over two levels.
  // Replace random office lights here with a single recessed space: one
  // projected back wall, a luminous ceiling and chairs inside the doors.
  if(p.x>164.&&p.x<242.&&p.z>246.&&p.z<291.){
   let across=p.x-206.62;
   let zFace=p.z-263.;
   let h=p.y+.54;
   if(k==21&&abs(across)<7.92&&zFace>-.34&&zFace<2.16&&h<7.79){
    let recede=1.74/max(.43,-view.z);
    let u=across-view.x*recede;
    let v=h-view.y*recede;
    let gridX=abs(fract((u+.64)/1.28)-.5)*1.28;
    let outer=abs(across);
    let inner=abs(u);
    let panel=1.-smoothstep(.033,.065,gridX);
    let edge=smoothstep(6.9,9.6,inner);
    let door=1.-smoothstep(.05,.097,abs(inner-2.75));
    let frame=max(door,panel*.42);
    let stripe=1.-smoothstep(.068,.114,abs(v-3.47));
    let flanks=smoothstep(2.13,2.22,inner);
    let notice=flanks*(1.-smoothstep(5.25,5.33,inner))*(1.-smoothstep(.651,.726,abs(v-2.58)));
    let woodwork=smoothstep(.06,.113,abs(fract((u-.27)/1.73)-.5));
    let floorLight=.92+.26*smoothstep(1.6,3.94,v);
    // Noticeboards and the recessed central doors lie behind the mullions.
    let board=abs(fract((u+.527)/1.47)-.5);
    let margin=1.-smoothstep(.41,.424,board);
    let imageTop=1.-smoothstep(.34,.39,abs(v-2.669));
    let flood=exp(-.157*u*u-.58*(v-2.076)*(v-2.076));
    let edgeLight=.12+.68*step(.31,fract(u*.48));
    var lobby=vec3f(.49,.441,.332)*floorLight*(1.-frame*.64)*(1.-stripe*.69);
    lobby+=vec3f(.148,.129,.076)*woodwork+vec3f(.882,.7,.154)*flood;
    let noticeTint=vec3f(.112,.219,.363)*(.55+.67*edgeLight);
    let strokes=step(.5,fract(v*12.41))*step(.027,board)*step(board,.33);
    lobby=mix(lobby,vec3f(.824,.728,.548)*(1.-strokes*.41),notice*margin);
    lobby=mix(lobby,noticeTint,notice*margin*imageTop);
    let yellow=(1.-smoothstep(.838,.91,abs(u-.489)))*step(v,2.81)*step(1.43,v);
    lobby=mix(lobby,vec3f(1.44,.989,.256),yellow*.79);
    let frameSide=step(inner,5.86)*step(3.67,inner);
    let upright=1.-smoothstep(.086,.118,abs(inner-5.7));
    let casing=1.-smoothstep(.128,.156,abs(inner-1.491));
    let jamb=max(max(frameSide*panel,upright),max(casing,door));
    lobby=mix(lobby,vec3f(.114,.108,.089),jamb*.75);
    let floorZone=1.-smoothstep(.968,1.01,v);
    lobby=mix(lobby,vec3f(.476,.426,.311)*(.74+.26*flood),floorZone);
    let band=smoothstep(4.09,4.19,h)*(1.-smoothstep(5.63,5.67,h));
    let piers=1.-smoothstep(.112,.212,abs(inner-6.15));
    lobby=mix(lobby,vec3f(.412,.363,.258)*(1.-piers*.67),band);
    let soffit=smoothstep(5.74,6.01,h);
    let louvre=.88+.112*cos(u*32.)*(1.-smoothstep(.015,.102,footprint));
    let downlight=abs(fract(u*.476)-.5)*2.1;
    let spot=1.-smoothstep(.046,.124,length(vec2f(downlight,2.*(v-7.76))));
    lobby=mix(lobby,vec3f(.334,.281,.183)*louvre+vec3f(2.6,2.49,1.94)*spot,soffit);
    // A second, nearer projection gives the seats and desk parallax.
    let nearU=across-.63*recede*view.x;
    let nearV=h-.63*recede*view.y;
    let chair=abs(fract((nearU-.25)/1.11)-.5)*1.11;
    let seat=1.-smoothstep(.037,.061,abs(nearV-1.46));
    let back=1.-smoothstep(.119,.156,abs(nearV-1.782));
    let leg=1.-smoothstep(.016,.033,abs(chair-.236));
    let uprightSeat=leg*step(nearV,1.881);
    let legs=uprightSeat;
    let solid=max(seat,back*.961)*(1.-smoothstep(.241,.276,chair));
    let rail=max(legs,seat*(1.-smoothstep(.243,.315,chair)));
    let ink=max(solid,rail);
    let row=smoothstep(1.32,1.45,abs(nearU))*(1.-smoothstep(5.62,5.78,abs(nearU)))*step(.982,nearV);
    let desk=(1.-smoothstep(.028,.051,abs(nearV-1.721)))*step(abs(nearU+3.04),1.56);
    let post=(1.-smoothstep(.032,.064,abs(abs(nearU+3.04)-1.308)))*step(nearV,1.72)*step(1.,nearV);
    let screen=(1.-smoothstep(.26,.291,abs(nearV-1.986)))*step(abs(nearU+3.24),.401);
    let furniture=max(row*ink,max(max(desk,post),screen*.77));
    lobby=mix(lobby,vec3f(.036,.031,.029),furniture*.97);
    let twoEnds=smoothstep(4.52,4.57,outer)*(1.-smoothstep(6.71,6.88,outer));
    let tile=fract(across*.77);
    let banner=band*twoEnds*step(.1,tile)*step(tile,.921);
    let sceneTone=.37+.4*step(4.93+.195*cos(6.12*across),h)+.236*smoothstep(.19,.28,tile);
    lobby=mix(lobby,vec3f(.221,.298,.462)*sceneTone,banner*.97);
    let edgeFall=1.-.48*smoothstep(5.3,8.4,outer);
    let dim=1.-.39*smoothstep(.614,1.,1.-abs(view.z));
    fill=lobby*(1.-.58*edge)*edgeFall*dim*.74;
   }
   let entry=exp(-.0051*across*across-.038*(zFace+1.8)*(zFace+1.8));
   let steps=exp(-.58*abs(h-1.03))*entry;
   let wall=exp(-.029*(p.x-175.4)*(p.x-175.4)-.0075*(p.z-270.2)*(p.z-270.2));
   let garden=exp(-.882*abs(zFace+3.91));
   col+=albedo*(vec3f(.272,.228,.155)*steps+vec3f(.14,.138,.123)*wall+vec3f(.052,.048,.037)*garden);
  }
  // The west side of the arena has recessed glazing below the light fins.
  if(p.x> -70.&&p.x<18.&&p.z>122.&&p.z<363.){
   if(k==56){
    let enamel=pow(tint.rgb,vec3f(2.2));
    let rim=1.-smoothstep(.21,.74,abs(dot(n,view)));
    fill=enamel*(3.13+rim*.935)+vec3f(.018);
    if(tint.r<.21&&tint.g<.21){fill=vec3f(.035,.053,.117)+vec3f(1.28,1.47,2.018)*rim;}
   }
   if(p.x>5.06&&p.x<11.11&&p.z>139.&&p.z<235.){
    let d=fract((p.z-139.)/4.);
    let bay=1.-smoothstep(.025,.974,d);
    if(k==53&&ng.x<-.57){
     let h=p.y-7.46-1.65*step(187.,p.z);
     let fall=1.-.51*smoothstep(.0,24.,h);
     let fluting=1.+.073*cos(p.y*11.22);
     let arch=exp(-.18*abs(h-.58))*bay;
     let wash=(.044+.794*bay+.27*arch)*fall*fluting;
     col+=albedo*vec3f(1.,.92,.768)*wash;
    }
    if(p.y<9.19){
     let distZ=4.*min(d,1.-d);
     let beam=exp(-distZ*distZ/(.255+.17*max(.0,p.y))-.175*abs(p.y-1.3));
     let spread=.37*exp(-.46*abs(p.y-6.59));
     if(k==21||k==15||k==2){
      fill*=.041;
      col*=.269;
     }
     col+=albedo*vec3f(.98,.879,.661)*(1.34*beam+spread+.035);
    }
   }
   if(abs(p.z-187.31)<4.28&&abs(p.x-1.36)<2.91&&p.y<6.1){
    let beam=max(0.,dot(n,normalize(vec3f(-.72,.508,.399))));
    let side=max(0.,dot(n,normalize(vec3f(.98,.07,-.83))));
    col+=albedo*(vec3f(1.16,.915,.598)*(.049+.554*beam)+vec3f(.412,.501,.617)*side);
   }
   if(p.y<12.5){
    let south=exp(-.013*(p.z-243.21)*(p.z-243.21));
    let aisle=abs(p.x+20.81);
    let cols=6.54*abs(fract((aisle+3.27)/6.54+.5)-.5);
    let stop=(1.-smoothstep(10.8,19.,aisle))*south;
    let canopy=exp(-.24*abs(p.y-2.4)-.053*cols*cols)*stop;
    let porch=exp(-.025*(p.z-230.32)*(p.z-230.32)-.006*(p.x+25.31)*(p.x+25.31));
    let road=exp(-.0058*(p.x+54.91)*(p.x+54.91))*(.46+.367*cos((p.z-216.13)*.3533));
    let promenade=exp(-.013*(p.x+1.11)*(p.x+1.11))*smoothstep(251.,262.,p.z)*(.425+.283*cos((p.z-268.22)*.728));
    let site=1.-smoothstep(5.,12.,p.y);
    col+=albedo*(vec3f(.606,.407,.198)*canopy+vec3f(.134,.124,.113)*(porch+road+promenade)*site);
   }
  }
  // Reflected street lighting on the parked cars, bike shelter and lower storeys.
  if(p.x>198.&&p.x<245.&&p.z>152.&&p.z<249.&&p.y<18.){
   let aisle=exp(-.0075*(p.x-216.22)*(p.x-216.22));
   let gap=abs(fract((p.z-175.26)/18.82+.5)-.5)*18.82;
   let arc=exp(-.024*gap*gap);
   let lamps=(.046+.192*arc)*(1.-smoothstep(2.3,10.1,p.y));
   let redWall=exp(-.014*(p.z-169.26)*(p.z-169.26)-.01*abs(p.x-229.12));
   let rise=exp(-.004*(p.x-225.31)*(p.x-225.31));
   col+=albedo*(vec3f(.862,.91,.962)*lamps*aisle+vec3f(.21,.168,.129)*redWall*rise);
  }
  // BLD-01. Local facade washers and pedestal spots west of the lamp atlas.
  if(p.x > -290. && p.x < -169. && p.z>364.7 && p.z<386.){
   let dx=abs(p.x+223.31);
   let y=p.y+.407;
   if(dx<3.6&&abs(p.z-381.15)<2.8&&y>-.22){
    let spread=abs(fract(dx/1.33+.5)-.5)*1.33;
    let beams=exp(-spread*spread*5.5/(.19+y*.37));
    let sculpt=.055+.633*max(0.,dot(n,normalize(vec3f(1.03,.596,.69))));
    col+=albedo*vec3f(1.,.94,.808)*(sculpt+beams*.34)*(.42+.49*smoothstep(.7,4.,y));
   }
   if(k==21&&p.z<370.58){fill*=vec3f(.29,.74,1.45);}
   if(p.z>374.&&p.z<381.&&p.x< -234. && p.x> -246.){
    col+=albedo*vec3f(.083,.071,.061);
   }
   if(p.z<370.58&&!glazing&&k!=7&&k!=16){
    let tower=1.-smoothstep(8.34,8.92,dx);
    let band=abs(y-mix(15.8,19.97,tower));
    let ledge=exp(-band*1.97)+tower*exp(-abs(y-15.79)*2.49);
    let spacing=mix(3.281,3.322,smoothstep(.1,2.,p.x+223.31));
    let side=spacing*abs(fract((dx-8.25)/spacing+.5)-.5);
    let pillar=3.06*abs(fract(dx/3.06)-.5);
    let down=exp(-.59*abs(y-7.41)-pillar*pillar*2.62);
    let up=exp(-.38*abs(y-.49)-side*side*1.83);
    let faceLight=.021+ledge*.49+mix(.74*up,.079+down*.71,tower);
    let canopy=tower*exp(-abs(y-8.13)*1.86);
    col+=albedo*vec3f(1.,.795,.498)*(faceLight+canopy*.34)*(.45+.55*max(0.,n.z));
   }
  }
  let groundLight=map.g*exp(-max(p.y-.42,.0)*.396)*select(1.,.62+.28*zenith,k==38);
  col+=vec3f(1.22,.738,.344)*albedo*groundLight*3.15;
  if(k==11||k==19||k==22||k==30||k==55){fill+=select(vec3f(6.9,4.45,2.25),vec3f(8.,9.,10.),k==30)*select(1.,4.,k==22||k==11);}
  if(flatGround&&p.x>=-30.&&p.z>47.&&p.z<70.){
   let off=vec2f(fract((p.x-30.3)/24.)*24.-12.,p.z-57.7);col+=albedo*vec3f(1.08,.853,.58)*exp(-.046*dot(off,off));
  }
  if(region){
   let depth=abs(p.z-36.4);let shaft=min(depth,abs(p.z+31.92));
   if(p.x<80.&&shaft<3.24&&p.y>5.38){col+=vec3f(.137,.169,.185)*smoothstep(.06,.96,fract((p.y-5.3)/3.075))*(1.-smoothstep(1.4,3.24,shaft));}
   if(p.y<4.9&&p.z< -18.&&p.x<99.&&tint.b>tint.r*1.38){fill+=vec3f(.016,.285,.71)*smoothstep(.23,.53,tint.b);}
  }
  if(abs(p.z+40.)<1.51&&p.x> -30.&&p.x<54.&&k==1&&abs(ng.x)>.58&&sizeST.x>.25){
   col+=vec3f(.56,.363,.137)*pow(max(.0,cos(p.y*1.54)),5.)*(.269+.731*abs(ng.x));
  }
  // West lane. The lamp texture ends before the cross street. Continue the
  // measured row analytically and fade the pools out at the street corners.
  if(p.x < -59. && p.x > -518. && p.z>77. && p.z<151. && p.y<19.){
    let poolX=abs(fract((p.x+75.25)/17.65+.5)-.5)*17.65;
    let poolZ=p.z-125.83;
    let span=smoothstep(-503.,-481.,p.x)*(1.-smoothstep(-75.,-59.,p.x));
    let beam=exp(-.0129*poolZ*poolZ)*(.089+.99*exp(-.027*poolX*poolX))*(1.-smoothstep(2.2,10.7,p.y));
    let broad=exp(-.006*(p.z-122.15)*(p.z-122.15));
    let down=clamp(dot(n,normalize(vec3f(.14,1.,-poolZ*.137))),0.,1.);
    let strip=exp(-.012*(p.x+140.2)*(p.x+140.2)-.008*(p.z-96.)*(p.z-96.));
    let entry=exp(-.021*(p.x+391.54)*(p.x+391.54)-.018*(p.z-136.)*(p.z-136.));
    let hut=exp(-.118*(p.x+428.)*(p.x+428.)-.035*(p.z-122.)*(p.z-122.));
    let portal=exp(-.031*(p.x+496.8)*(p.x+496.8)-.018*(p.z-122.)*(p.z-122.));
    col+=albedo*vec3f(1.,.859,.599)*((.208+.792*down)*beam+.084*broad)*span;
    col+=albedo*vec3f(.876,.93,1.)*(.53*strip+.63*entry+.83*hut+.71*portal)*(1.-smoothstep(3.5,10.,p.y));
    if(k==17){
      let nearby=span*smoothstep(96.,115.,p.z)*(1.-smoothstep(137.,151.,p.z))*(1.-smoothstep(13.,19.,p.y));
      fill*=1.-.74*nearby;
      col*=1.-.78*nearby;
    }
    if(k==22 && tint.g>tint.r*1.42){fill=vec3f(.127,3.86,1.19);}
    if(k==21){
      fill=mix(fill,vec3f(.57,.703,.827),.554);
      if(p.x > -158. && p.x < -123. && p.z<106.){fill*=vec3f(.48,.61,.82)*(.85+.13*cos(p.x*6.8));}
    }
    if(k==14 || k==4 || k==1){
      let r=abs(fract((p.x+73.1)/7.35+.5)-.5)*7.35;
      let dapple=pow(max(0.,.49+.51*sin((p.x-.26*p.z)*3.14+sin(p.z*4.7+p.x)*.82)),2.);
      let shade=exp(-2.3*r*r)*(.18+.117*dapple);
      col*=1.-shade*broad*span;
    }
  }
  if(p.x > -67. && p.x< -42. && p.z>62. && p.z<155. && p.y<5.){
    let verge=smoothstep(-67.,-62.,p.x)*(1.-smoothstep(-48.,-42.,p.x))*smoothstep(62.,76.,p.z)*(1.-smoothstep(101.,151.,p.z));
    col+=albedo*vec3f(.514,.476,.365)*(.35+.27*cos((p.z-81.7)*.312))*verge*(1.-smoothstep(2.,5.,p.y));
  }
  // The three retractable posts along the residential lane carry red rings.
  if(abs(p.x)<3.3 && abs(p.z-346.71)<4. && p.y<1.6){
   if(k==22){fill=vec3f(11.3,.087,.034);}
   let u=abs(p.x-2.27*round(p.x/2.27));
   let v=p.z-346.71;
   if(ng.y>.5){col+=vec3f(.31,.006,.003)*exp(-8.*u*u-.344*v*v);}
  }
  col=mix(passiveLight,col,look.w);
  fill=mix(constantFill,fill,look.w);
 }
 // @westShade
 return vec4f(aerial(col+fill,dist,sunlight,key,sky,look,climate),dist);
}
// A sun-facing layer of warm haze and a cooler, diffuse extinction colour
// on the opposite side. Derive both from the same rig as the surfaces.
fn aerial(light:vec3f,dist:f32,mu:f32,key:vec3f,sky:vec3f,look:vec4f,climate:vec4f)->vec3f{
 let depth=max(.0,dist*look.z);
 let toward=pow(max(.0,mu),7.);
 let warm=look.y*(1.-climate.z);
 let haze=1.-exp(-(.071*depth+.129*depth*depth));
 let ambient=mix(sky*vec3f(1.18,1.21,1.12),vec3f(.356,.284,.393),warm*.63);
 let air=ambient*(1.-.41*climate.z)+vec3f(.178,.088,.038)*toward*warm;
 let shaft=key*(.00075+.017*toward*min(depth,1.35));
 return max(vec3f(0.),mix(light+shaft,air,haze));
}
fn useUV(point:vec2f)->vec2f{
 let core=clamp(point,vec2f(-184.,-164.),vec2f(212.,254.));
 return (vec2f(566.,1070.)+(core+vec2f(184.,164.))*vec2f(7.,6.44)+(point-core)*vec2f(1.41,1.415))/vec2f(3584.,4096.);
}
fn hash2(u:vec2f)->f32{
 let a=fract(u.xyx*vec3f(.1031,.103,.0973));
 let b=a+dot(a,a.yzx+33.33);return fract((b.x+b.y)*b.z);
}
fn coverage(d:f32,w:f32,pix:f32)->f32{
 return clamp((min(d+.5*pix,w)-max(d-.5*pix,-w))/max(.00001,pix),0.,1.);
}
// The unresolved limit of repeated narrow slats is their duty cycle.
fn slats(phase:f32,halfWidth:f32,pix:f32)->f32{
 let d=abs(fract(phase+.5)-.5);
 return mix(coverage(d,halfWidth,pix),2.*halfWidth,smoothstep(.44,.96,pix));
}
fn skyRadiance(env:texture_2d<f32>,s:sampler,r:vec3f,sun:vec3f,lod:f32)->vec3f{
 let x=r.x*sun.x+r.z*sun.z;
 let y=r.z*sun.x-r.x*sun.z;
 let u=.5+atan2(y,x)/6.2831853;
 let v=(asin(clamp(r.y,-1.,1.))+.12)/1.7;
 return textureSampleLevel(env,s,vec2f(u,v),lod).rgb;
}
fn filterSun(tc:vec2f,z:f32,mapTex:texture_2d<f32>,radius:f32,spin:f32)->f32{
 let size=vec2f(textureDimensions(mapTex));var light=0.;
 var d=vec2f(cos(spin),sin(spin));
 // Four samples span the filter disk. Only refine the penumbra.
 for(var i=0;i<12;i++){
   d=vec2f(-.73737*d.x-.67549*d.y,.67549*d.x-.73737*d.y);
   let loc=vec2i(tc*size+radius*d*sqrt((f32((i*5)%12)+.58)/12.));
   let raw=textureLoad(mapTex,loc,0).rg;
   light+=step(z,raw.r+raw.g/255.);
   if(i==3&&(light==0.||light==4.)){return light*.25;}
 }
 return light/12.;
}
fn cineShadow(p:vec3f,n:vec3f,sun:vec3f,a:texture_2d<f32>,b:texture_2d<f32>,vp:mat4x4f,vw:mat4x4f,dist:f32)->f32{
 let slope=1.-max(.0,dot(n,sun));let spin=hash2(floor(p.xz*78.+p.y*43.))*6.283;
 let pa=p+n*(.027+.078*slope);
 let uv=(vp*vec4f(pa,1.)).xy*vec2f(.5,-.5)+.5;
 let fade=smoothstep(.425,.493,max(abs(uv.x-.5),abs(uv.y-.5)));
 var nearVal=1.;var farVal=1.;
 if(fade<1.){nearVal=filterSun(uv,.5-(dot(pa,sun)+.036+.026*slope)/2400.,a,1.86,spin);}
 if(fade>.0){
  let pb=p+n*(.11+.28*slope);
  let uvb=(vw*vec4f(pb,1.)).xy*vec2f(.5,-.5)+.5;
  if(all(uvb>vec2f(.001))&&all(uvb<vec2f(.999))){farVal=filterSun(uvb,.5-(dot(pb,sun)+.136)/2400.,b,1.38,spin);}
 }
 return mix(nearVal,farVal,fade);
}

// Integrate the continuous footprint of a leaf over the sun map. A rotating
// binary PCF pattern is unstable for gaps narrower than a shadow texel.
fn leafShadow(p:vec3f,n:vec3f,sun:vec3f,a:texture_2d<f32>,vp:mat4x4f,radius:i32)->f32{
 let pa=p+n*.040;
 let uv=(vp*vec4f(pa,1.)).xy*vec2f(.5,-.5)+.5;
 let xy=uv*vec2f(textureDimensions(a))-.5;
 let first=vec2i(floor(xy))-vec2i(radius-1);
 let z=.5-(dot(pa,sun)+.065)/2400.;
 let r=f32(radius);
 var light=0.;
 for(var j=0;j<2*radius;j++){
   for(var i=0;i<2*radius;i++){
     let pos=first+vec2i(i,j);
     let w=vec2f(r)-abs(vec2f(pos)-xy);
     let raw=textureLoad(a,pos,0).rg;
     light+=w.x*w.y*smoothstep(-.000048,.000048,raw.r+raw.g/255.-z);
   }
 }
 return light/(r*r*r*r);
}
