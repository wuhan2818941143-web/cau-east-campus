 // Included after the derivatives in radiance, only for masked surfaces
 // and reflected views. Keep the full shadow and foliage paths unchanged.
 if(capture&&dot(vec4f(p,1.),plane)<.033){discard;}
 if(capture&&plane.y>.5&&flatGround&&p.y<.47){discard;}
 if(k==63){
   let coverageBySeason=select(select(.106,.148,spring),.85,autumn);
   let amount=select(coverageBySeason,.327,cold)*min(age,1.16);
   let keep=amount*select(1.,.14,frost)*(1.-smoothstep(18.,43.,dist));
   if(st.x>keep||m==2.){discard;}
 }
 if(k==64&&(age<=0.||m==2.||dist>=44.)){discard;}
