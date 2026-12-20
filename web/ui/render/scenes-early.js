// Act 1: the first instant to first light (chapters 00–07).
export const EARLY = {
// 00 · Planck epoch: boiling quantum foam, push into a single point of light
planck: { exposure: 1.0, bloom: 0.12, glsl: `
vec3 foam(vec2 uv,float z,float t){
 vec3 q=vec3(uv*3./z,t*.35);
 vec2 v=vor3(q*2.);float e1=1.-smoothstep(0.,.09,v.y-v.x);
 vec2 v2=vor3(q*5.3+vec3(0,0,t*.7));float e2=1.-smoothstep(0.,.07,v2.y-v2.x);
 vec2 v3=vor3(q*13.+vec3(0,0,t*1.3));float e3=1.-smoothstep(0.,.06,v3.y-v3.x);
 float fl=n3(vec3(uv*10./z,t*2.5));
 return vec3(e1,e2*fl,e3*n3(vec3(uv*25./z,t*4.)));}
vec3 scene(vec2 uv){
 float z=mix(1.,4.,ease2(uP));
 vec3 f=foam(uv,z,uT);
 float r=length(uv);
 float ck=smoothstep(.12,.7,uP);
 float core=exp(-r*r*(5.+z*6.)/max(ck,.05));
 float foamI=f.x*.55+f.y*.4+f.z*.3;foamI=pow(foamI,1.6);
 vec3 col=mix(vec3(.55,.45,1.),vec3(1.,.97,.92),core)*foamI*(.07+core*ck*2.);
 col+=vec3(.85,.9,1.)*core*ck*.8;
 col+=vec3(.5,.45,1.)*exp(-r*2.6)*.04;
 // the "same instant" flash as the narration names it
 float fl=exp(-pow((uT-3.6)*1.7,2.));
 col+=vec3(.9,.95,1.)*fl*(exp(-r*5.)*2.5+exp(-r*r*120.)*12.);
 col*=ease(uT/1.6);
 return col;}`},

// 01 · Inflation: the foam is stretched by ~e^7 in three seconds, leaving smooth space with frozen ripples
inflation: { exposure: 1.0, bloom: 0.1, glsl: `
vec3 scene(vec2 uv){
 float s=exp(7.*ease2((uT-.5)/3.4));
 vec2 q=uv/(4.*s);
 vec3 qq=vec3(q*3.,9.+uT*.35);
 vec2 v=vor3(qq*2.);float e1=1.-smoothstep(0.,.09,v.y-v.x);
 vec2 v2=vor3(qq*5.3);float e2=1.-smoothstep(0.,.07,v2.y-v2.x);
 float foamFade=1./(1.+(s-1.)*.6);
 float r=length(uv);
 float settle=smoothstep(2.5,7.,uT);
 // frozen quantum ripples: the seeds of every galaxy
 float rip=fbm3(vec3(uv*2.2*(1.+uP*.25),3.7))-.5;float rip2=fbm3(vec3(uv*7.,8.1))-.5;
 vec3 hot=mix(vec3(.55,.68,1.),fire(.8),.35*ease(uP));
 float rr=rip*1.8+rip2*.6;
 vec3 col=hot*(.05+.22*exp(-r*r*1.2));
 col*=pow(max(1.+rr*settle*(.8+.4*uP),0.),2.);
 col+=vec3(.8,.88,1.)*pow(sat(rr+.15),3.)*settle*.12;
 col+=vec3(.9,.95,1.)*(e1*.6+e2*.35)*foamFade*(1.-settle)*1.4;
 // stretching streaks during the expansion
 float a=atan(uv.y,uv.x);float burst=win(.5,1.2,3.2,4.6,uT);
 col+=vec3(.75,.85,1.)*burst*pow(n2(vec2(a*40.,r*2.-uT*6.)),8.)*exp(-r*.8)*1.6;
 col+=vec3(1.)*exp(-pow((uT-.9)*3.,2.))*exp(-r*2.)*6.;
 return col*.9;}`},

// 02 · Quark–gluon plasma: drifting through a white-gold soup of quark sparks and gluon threads
"quark-gluon-plasma": { exposure: 1.0, bloom: 0.16, glsl: `
float turb(vec2 q,float t){vec2 w=vec2(fbm2(q+vec2(0,t*.12)),fbm2(q+vec2(5.2,1.3)-t*.1));
 float f=fbm2(q+w*2.2+vec2(t*.05,0));return f;}
vec3 scene(vec2 uv){
 vec3 col=vec3(0);
 for(int L=0;L<3;L++){float fl=float(L);float z=1.+fl*.9;
  vec2 q=uv*(1.6+fl*.9)/(1.+uT*.012)+vec2(fl*7.3,fl*3.1);q*=rot(uT*.01*(fl+1.));
  float f=turb(q,uT+fl*10.);
  float rid=pow(1.-abs(2.*f-1.),9.);
  float body=pow(f,3.);
  col+=(fire(.95)*rid*1.2+fire(.78)*body*1.1+fire(.7)*.12)/(z*z)*.55;}
 // quark sparks carrying the three colour charges
 float idh;
 for(int L=0;L<3;L++){float fl=float(L);vec2 q=uv*(9.+fl*6.)+vec2(uT*(.3+fl*.15),fl*9.);
  vec3 c=dotLayer(q,fl*5.,.35,.08,1.,1.,idh);
  float ph=h11(floor(idh*3.)+fl);vec3 tint=ph<.33?vec3(1.,.25,.15):(ph<.66?vec3(.25,1.,.35):vec3(.3,.45,1.));
  col+=tint*length(c)*.22*(.5+.5*sin(uT*7.+fl*3.+idh*40.));}
 col+=fire(.72)*.1;
 return col*ease(uT/1.);}`},

// 03 · Protons & neutrons: quarks bind in threes; matter–antimatter flashes all around
hadrons: { exposure: 1.0, bloom: 0.16, glsl: `
float rayPt(vec3 ro,vec3 rd,vec3 p){vec3 w=p-ro;float t=max(dot(w,rd),0.);return length(w-rd*t);}
vec3 hadron(vec3 ro,vec3 rd,vec3 c,float sc,float ph,float bind,vec3 c1,vec3 c2,vec3 c3){
 vec3 q[3];
 for(int k=0;k<3;k++){float a=ph+float(k)*TAU/3.;vec3 o=vec3(cos(a),sin(a*1.3+float(k))*.45,sin(a));
  q[k]=c+o*sc*mix(2.2,.55,bind);}
 vec3 col=vec3(0);vec3 cc[3];cc[0]=c1;cc[1]=c2;cc[2]=c3;
 for(int k=0;k<3;k++){float d=rayPt(ro,rd,q[k])/sc;col+=cc[k]*(exp(-d*d*120.)*3.+exp(-d*14.)*.35);}
 // gluon flux tubes between the quarks
 for(int k=0;k<3;k++){vec3 A=q[k],B=q[(k+1)%3];
  for(int j=0;j<28;j++){float s=(float(j)+.5)/28.;vec3 P=mix(A,B,s)+vec3(0,sin(s*PI)*.06*sin(uT*3.+float(k)),0)*sc;
   float d=rayPt(ro,rd,P)/sc;col+=vec3(1.,.8,.55)*exp(-d*d*160.)*.05*bind*bind*(.7+.3*n3(vec3(s*8.,uT*4.,float(k))));}}
 float d0=rayPt(ro,rd,c)/sc;col+=vec3(1.,.75,.5)*exp(-d0*d0*3.)*.12*bind;
 return col;}
vec3 scene(vec2 uv){
 float a=uT*.06+.4;vec3 ro=vec3(sin(a)*3.4,.6+.3*sin(uT*.05),-cos(a)*3.4);
 vec3 rd=camRay(uv,ro,vec3(0),1.6);
 float bind=ease((uT-2.)/7.);
 vec3 col=hadron(ro,rd,vec3(0),1.,uT*.9,bind,vec3(1.,.3,.2),vec3(.3,1.,.4),vec3(.35,.5,1.));
 col+=hadron(ro,rd,vec3(2.6,.4,1.8),.7,uT*1.1+2.,ease((uT-4.)/8.),vec3(1.,.3,.2),vec3(.35,.5,1.),vec3(.3,1.,.4))*.8;
 col+=hadron(ro,rd,vec3(-2.9,-.6,2.6),.7,uT*.8+4.,ease((uT-6.)/8.),vec3(.3,1.,.4),vec3(1.,.3,.2),vec3(.35,.5,1.))*.7;
 // annihilation flashes: matter meets antimatter, leaving light
 for(int k=0;k<28;k++){float fk=float(k);vec3 hp=h33(vec3(fk,3.1,7.7));
  vec3 P=normalize(hp-.5)*(3.5+hp.x*6.);float t0=h11(fk*1.37)*uDur*.85;
  float e=exp(-pow((uT-t0)*3.,2.));if(e<.001)continue;
  float d=rayPt(ro,rd,P);col+=vec3(.9,.95,1.)*e*(exp(-d*d*30.)*6.+exp(-d*3.)*.4);}
 // the hot soup still glows behind, cooling
 col+=bbK(mix(1.2e4,7000.,uP))*.06*(.5+fbm3(rd*3.+vec3(0,0,uT*.05)));
 return col*ease(uT/1.);}`},

// 04 · Neutrinos decouple: ghost streaks fly straight out of the plasma, which turns transparent to them
neutrinos: { exposure: 1.0, bloom: 0.1, glsl: `
vec3 scene(vec2 uv){
 vec3 ro=vec3(0,0,uT*.6);vec3 rd=normalize(vec3(uv,1.3));
 vec3 col=vec3(0);vec3 base=fire(mix(.78,.62,uP));
 float clear=mix(1.,.45,ease(uP*1.2));
 for(int i=0;i<26;i++){float t=.2+float(i)*.16;vec3 p=ro+rd*t;
  float d=fbm3l(p*.9+vec3(0,0,uT*.02));col+=base*pow(d,3.)*.09*exp(-t*.18)*clear;}
 // neutrino streaks, radiating from the direction of travel
 float r=length(uv),a=atan(uv.y,uv.x);float N=220.;
 float id=floor((a+PI)/TAU*N);float fa=fract((a+PI)/TAU*N)-.5;
 for(int k=-1;k<=1;k++){float ii=mod(id+float(k),N);float hs=h11(ii*1.7);
  float on=step(.35,hs);float sp=.8+h11(ii*3.3)*1.6;
  float s=fract(log(r+.02)*.9-uT*sp*.35+hs*7.);
  float seg=smoothstep(0.,.06,s)*smoothstep(.45,.08,s);
  float w=abs(fa-float(k))*TAU/N*r;
  col+=vec3(.65,.75,1.)*on*seg*exp(-w*w*4.e5)*smoothstep(.02,.25,r)*(.6+uP*.8)*.9;}
 col+=vec3(.7,.8,1.)*exp(-r*r*40.)*.25;
 return col*ease(uT/1.);}`},

// 05 · First nuclei: protons and neutrons fuse into helium in a furnace cooling from gold to orange
nucleosynthesis: { exposure: 1.0, bloom: 0.14, glsl: `
vec3 nucLayer(vec2 uv,float seed,float t){vec2 i=floor(uv),f=fract(uv);vec3 c=vec3(0);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 id=i+g;float r=h21(id+seed);
  if(r>.2)continue;vec2 pp=g+.2+h22(id+seed)*.6-f;
  float t0=h21(id*1.9+seed)*uDur*1.3;
  float fused=smoothstep(t0,t0+.6,t)*step(r,.15);
  float flash=exp(-pow((t-t0)*4.,2.))*step(r,.15);
  // free nucleon (proton reddish, neutron cool grey) or a fused helium-4 cluster
  if(fused<.5){float d=dot(pp,pp);vec3 nc=h21(id*5.3)>.5?vec3(1.,.45,.3):vec3(.6,.7,.9);c+=nc*(exp(-d*420.)*1.3);}
  else{for(int k=0;k<4;k++){vec2 o=vec2(cos(float(k)*1.57+t),sin(float(k)*1.57+t))*.045;vec2 q=pp+o;
    c+=(k%2==0?vec3(1.,.45,.3):vec3(.6,.7,.9))*exp(-dot(q,q)*900.)*1.6;}
   c+=vec3(1.,.8,.5)*exp(-dot(pp,pp)*60.)*.25;}
  c+=vec3(1.,.95,.8)*flash*(exp(-dot(pp,pp)*30.)*5.);}
 return c;}
vec3 scene(vec2 uv){
 vec3 col=vec3(0);
 float pull=1.+ease(uP)*1.8;
 for(int L=0;L<3;L++){float fl=float(L);float z=mix(1.,6.,fract(fl/3.+uT*.012));
  float sc=1.5*z*pull;float fade=smoothstep(6.,4.5,z)*smoothstep(.9,1.6,z);
  col+=nucLayer(uv*sc+vec2(fl*13.1,fl*7.3),fl*11.,uT)*fade/(z*.6);}
 col+=fire(mix(.88,.6,ease(uP)))*(.16+.5*pow(fbm3(vec3(uv*1.6,uT*.04)),2.));
 return col*ease(uT/1.);}`},

// 06 · Matter takes over: an orange radiation fog in which dark-matter clumps start to show through
"matter-era": { exposure: 1.0, bloom: 0.08, glsl: `
vec3 scene(vec2 uv){
 vec3 ro=vec3(0,1.2-uT*.025,uT*.12);vec3 rd=normalize(vec3(uv,1.35));rd.yz*=rot(-.15);
 float dm=smoothstep(.15,.85,uP);
 vec3 col=vec3(0);float tr=1.;
 vec3 glow=fire(mix(.62,.45,uP));
 for(int i=0;i<46;i++){float t=.2+float(i)*.12;vec3 p=ro+rd*t;
  float fog=fbm3l(p*.7+vec3(0,0,uT*.01));
  float w=web3(p*.55);float clump=smoothstep(.4,1.,w)*(.6+.4*n3(p*3.));
  float emit=pow(fog,3.)*.2*mix(.55,.6,smoothstep(0.,.3,uP));
  float absb=clump*dm*.5;
  col+=tr*glow*emit;tr*=exp(-absb*1.4);}
 return col*ease(uT/1.);}`},

// 07 · First light: the fog lifts to reveal the real Planck map, which becomes the sphere around us
cmb: { exposure: 1.0, bloom: 0.06, glsl: `
vec3 cmbAt(vec3 n){vec3 c=texture(tCMB,equirect(n)).rgb;return pow(c,vec3(2.2))*1.25;}
vec3 scene(vec2 uv){
 float out_=ease2((uP-.5)/.48);
 float camR=mix(.15,3.3,out_);
 float a=uT*.04;vec3 ro=vec3(sin(a),.25,-cos(a))*camR;
 vec3 ta=mix(ro+vec3(sin(a+1.2),0.,-cos(a+1.2)),vec3(0),smoothstep(.0,.35,out_));
 vec3 rd=camRay(uv,ro,ta,mix(1.1,1.7,out_));
 vec2 h=sph(ro,rd,vec3(0),1.);
 vec3 col=vec3(0);
 if(h.y>0.){
  vec3 back=cmbAt(normalize(ro+rd*h.y));
  if(h.x>0.){vec3 n=normalize(ro+rd*h.x);vec3 front=cmbAt(n);
   float rim=pow(1.-abs(dot(n,rd)),3.);
   col=mix(back*.35,front,.88)+vec3(1.,.6,.3)*rim*.5;}
  else col=back;}
 else{float dmin=length(cross(ro,rd));col+=vec3(1.,.55,.3)*exp(-(dmin-1.)*14.)*.25*step(1.,dmin);}
 // the last-scattering fog, lifting
 float fog=1.-ease((uP-.06)/.3);
 float fbmF=fbm3(vec3(uv*2.5,uT*.05));
 col=mix(col,fire(.52)*(.08+.3*pow(fbmF,2.)),fog);
 return col*ease(uT/1.);}`},
};
