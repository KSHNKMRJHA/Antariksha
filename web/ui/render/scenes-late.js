// Acts 4–5: Sun and Earth to heat death (chapters 15–23).
import { GALAXY } from "./scenes-mid.js";

const DISC = `
vec3 discGal(vec3 ro,vec3 rd,vec3 c,vec3 n,float R,float tw,float spin,out float a){
 a=0.;float dn=dot(rd,n);if(abs(dn)<1e-4)return vec3(0);float t=dot(c-ro,n)/dn;if(t<0.)return vec3(0);
 vec3 p=ro+rd*t-c;vec3 u=normalize(cross(n,vec3(.3,1.,.1)));vec3 v=cross(n,u);
 vec2 q=vec2(dot(p,u),dot(p,v))/R;float r=length(q);float th=atan(q.y,q.x)+spin+tw*r*r*2.5;
 float arm=pow(.5+.5*cos(2.*(th-log(max(r,.03))/.32)+fbm2(q*6.)*1.5),4.);
 float d=exp(-r/.3)*smoothstep(1.5+tw*.8,.8,r);
 vec3 col=d*(arm*vec3(.55,.7,1.)*1.5+vec3(1.,.8,.6)*.45)+exp(-r/.06)*vec3(1.,.8,.55)*2.;
 col+=d*arm*pow(n2(q*30.),8.)*vec3(1.,.3,.5)*18.;
 a=sat(d*(arm+.3)*1.3);return col*1.3;}`;

const PLANET = `
// a lit sphere with an equirect texture (Moon) and simple Lambert + slight opposition surge
vec3 texSphere(vec3 n,vec3 l,vec3 v,sampler2D tx,float gain){vec2 tc=vec2(.5+atan(n.x,-n.z)/TAU,.5+asin(clamp(n.y,-1.,1.))/PI);
 vec3 a=pow(texture(tx,tc).rgb,vec3(2.2));float nl=max(dot(n,l),0.);return a*nl*gain*(1.+.2*pow(max(dot(l,v),0.),4.));}
vec3 earthAt(vec3 ro,vec3 rd,vec3 c,float R,vec3 l,float spin,float lights,float barren,out float hit){
 hit=0.;vec2 h=sph(ro,rd,c,R);vec3 col=vec3(0);
 if(h.x>0.){hit=1.;vec3 n=normalize(ro+rd*h.x-c);vec3 no=n;no.xz*=rot(spin);vec3 lo=l;lo.xz*=rot(spin);
  col=earthSurf(no,lo,-rd,lights,1.-barren*.7,barren);
  float mu=max(dot(n,-rd),0.);col+=vec3(.3,.55,1.)*pow(1.-mu,3.)*.6*smoothstep(-.2,.4,dot(n,l))*(1.-barren*.6);}
 col+=atmosRim(ro,rd,c,R,l,.035)*(1.-hit*.6)*(1.-barren*.7);
 return col;}`;

const BH = `
// Schwarzschild black hole (rs=1) with a thin accretion disc; diskK and skyK fade them out
vec3 blackHole(vec3 ro,vec3 rd,float diskK,float skyK,float hawk){
 vec3 p=ro,v=rd;vec3 col=vec3(0);float a=1.;float rs=1.;float capt=0.;
 for(int i=0;i<420;i++){float r=length(p);if(r<rs){a=0.;capt=1.;break;}
  float dt=.04*r;vec3 L=cross(p,v);float l2=dot(L,L);
  vec3 acc=-1.5*rs*l2*p/pow(r,5.);
  vec3 pn=p+v*dt;v+=acc*dt;v=normalize(v);
  if(p.y*pn.y<0.&&diskK>0.){float t=p.y/(p.y-pn.y);vec3 q=mix(p,pn,t);float rq=length(q.xz);
   if(rq>2.6&&rq<9.5){float phi=atan(q.z,q.x);
    float tex=fbm3(vec3(rq*2.2,phi*3.+uT*.6/rq,1.))*.8+fbm3(vec3(rq*9.,phi*12.-uT*2./rq,3.))*.4;
    float temp=pow(2.6/rq,.9);vec3 vel=normalize(vec3(-q.z,0,q.x))*sqrt(.5/rq);float dop=1.+2.2*dot(vel,-v);
    float I=tex*temp*smoothstep(9.5,5.,rq)*smoothstep(2.6,3.2,rq)*pow(max(dop,.05),3.)*diskK;
    vec3 e=fire(.45+.5*temp*dop)*I*.55;col+=a*e;a*=1.-clamp(I*.6,0.,.9);}}
  p=pn;if(r>40.)break;}
 col+=a*(starsDir(v,.8,.9)+skyMW(v,.35))*skyK;
 // a faint Hawking glow hugging the horizon
 float b=length(cross(ro,rd));col+=vec3(1.,.55,.3)*hawk*exp(-abs(b-2.6)*2.)*.05*(1.-capt*.5);
 return col;}`;

export const LATE = {
// 15 · Sun and Earth form: a collapsing cloud becomes a disc around a newborn Sun; a molten Earth appears
"sun-earth": { exposure: 1.0, bloom: 0.22, glsl: PLANET + `
vec3 scene(vec2 uv){
 float e=ease2(uP);
 float ea=1.2+uT*.08;vec3 ec=vec3(cos(ea),0.,sin(ea))*.75;float fly=ease2(smoothstep(.7,.95,uP));
 vec3 ro=mix(mix(vec3(0,.9,-4.2),vec3(.3,.42,-1.75),e),ec+normalize(vec3(-.35,.3,-1.))*.34,fly);
 vec3 rd=camRay(uv,ro,mix(vec3(0),ec,fly),1.5);
 vec3 col=starsDir(rd,.5,.4)+skyMW(rd,.25);
 // the collapsing cloud
 float R=mix(2.4,.35,ease(uP/.5));float cloudK=1.-smoothstep(.35,.6,uP);
 float tr=1.;vec3 neb=vec3(0);
 vec2 hs=sph(ro,rd,vec3(0),R*1.3);
 if(hs.y>0.&&cloudK>0.){float t0=max(hs.x,0.),t1=hs.y;float dt=(t1-t0)/40.;
  for(int i=0;i<40;i++){vec3 p=ro+rd*(t0+dt*(float(i)+.5));float r=length(p)/R;
   float d=sat(pow(fbm3(p/R*2.6+vec3(0,uT*.02,0)),2.)*3.-r*1.2)*cloudK;
   float lit=exp(-r*2.5)*(.3+uP*2.);
   neb+=tr*d*dt*(vec3(1.,.45,.35)*.6+vec3(.3,.6,.7)*.3)*lit*3.;tr*=exp(-d*dt*5./R);}}
 col=col*tr+neb;
 // protoplanetary disc in the plane y=0
 float dk=smoothstep(.3,.55,uP);
 if(rd.y*ro.y<0.&&dk>0.){float t=-ro.y/rd.y;vec3 q=ro+rd*t;float r=length(q.xz);float ph=atan(q.z,q.x);
  float gaps=1.-.75*exp(-pow((r-.75)*18.,2.))-.6*exp(-pow((r-1.25)*14.,2.));
  float d=exp(-r/.55)*smoothstep(.12,.22,r)*smoothstep(2.2,1.,r)*gaps*(.55+.6*fbm2(vec2(r*9.,ph*3.-uT*.3/r)));
  col+=vec3(1.,.72,.45)*d*dk*1.6/(r+.2);col*=1.-d*dk*.25;}
 // the newborn Sun
 float ds=length(cross(-ro,rd));float on=smoothstep(.25,.5,uP);
 col+=bbK(5200.)*on*(exp(-ds*ds*900.)*14.+exp(-ds*12.)*.6);
 // molten young Earth in the inner gap
 float ek=smoothstep(.62,.8,uP);
 if(ek>0.){vec3 c=ec;vec2 h=sph(ro,rd,c,.085);
  if(h.x>0.){vec3 n=normalize(ro+rd*h.x-c);vec3 l=normalize(-c);vec3 nr=n;nr.xz*=rot(uT*.15);
   float lava=fbm3(nr*6.+uT*.04);float crack=pow(1.-abs(2.*n3(nr*14.)-1.),12.);
   vec3 crust=vec3(.16,.1,.08)*(.3+max(dot(n,l),0.));
   vec3 s=mix(crust,fire(.45+.45*lava)*1.6,smoothstep(.45,.75,lava)+crack*.8);col=mix(col,s,ek);}
  else{float b=length(cross(c-ro,rd));col+=fire(.6)*exp(-max(b-.085,0.)*60.)*.25*ek;}}
 return col*ease(uT/1.);}`},

// 16 · Life on Earth: from orbit, the planet turns from barren to blue and green; city lights come last
life: { exposure: 1.0, bloom: 0.1, glsl: PLANET + `
vec3 scene(vec2 uv){
 float a=uT*.012;vec3 ro=vec3(sin(a)*4.6,.7,-cos(a)*4.6);vec3 rd=camRay(uv,ro,vec3(0,.05,0),1.6);
 vec3 l=normalize(vec3(-1.,.25,-.15));
 vec3 col=starsDir(rd,.5,.35)+skyMW(rd,.18);
 float hit;float barren=1.-ease((uP-.05)/.5);float lights=smoothstep(.78,.95,uP);
 vec3 e=earthAt(ro,rd,vec3(0),1.,l,uT*.035+1.2,lights,barren,hit);
 col=col*(1.-hit)+e;
 // sunrise glint over the limb
 float b=length(cross(-ro,rd));float sunUp=pow(max(dot(rd,l),0.),900.)*40.*smoothstep(1.,1.03,b);
 col+=vec3(1.,.85,.6)*sunUp;
 // opening: shallow Archean sea seen from just under the surface, stromatolite mats glowing on the bed
 float sea=1.-smoothstep(.22,.32,uP);
 if(sea>0.){vec2 q=uv*vec2(1.,1.)+vec2(uT*.02,0.);
  float bed=-.18+.06*fbm2(q*3.)-.1*uv.x*uv.x;float depth=uv.y-bed;
  vec3 w=mix(vec3(.005,.04,.05),vec3(.03,.17,.2),sat(uv.y*.8+.6));
  float ca=pow(1.-abs(2.*fbm2(q*6.+vec2(uT*.25,uT*.18))-1.),6.)+pow(1.-abs(2.*fbm2(q*11.-uT*.3)-1.),8.)*.6;
  w+=vec3(.5,.85,.8)*ca*.06*sat(uv.y+.7);
  // light shafts from the hazy orange sky
  w+=vec3(.9,.75,.5)*pow(sat(n2(vec2((uv.x-uv.y*.35)*9.,uT*.2))),5.)*sat(uv.y+.3)*.25;
  vec3 s2=w;
  if(depth<0.){vec2 v=vor3(vec3(q*vec2(5.,9.),1.)).xy;float dome=smoothstep(0.,1.,sat(1.-v.x*1.5));
   vec3 mat=mix(vec3(.02,.035,.02),vec3(.09,.2,.07),dome)*(.5+.5*fbm2(q*30.));
   mat+=vec3(.2,.9,.5)*pow(dome,6.)*(.05+.03*sin(uT*1.5+v.y*20.));
   s2=mix(mat,w,smoothstep(-.02,0.,depth)*.5);}
  // drifting specks: the first cells
  float idh;s2+=dotLayer(q*28.+vec2(0,uT*.3),3.,.12,.04,6000.,9000.,idh)*.25;
  col=mix(col,s2,sea);}
 return col*ease(uT/1.);}`},

// 17 · Today: Earth and Moon, then out through the Solar System to our place in the Milky Way
today: { exposure: 1.0, bloom: 0.14, glsl: PLANET + GALAXY + `
vec3 stageA(vec2 uv,float k){vec3 ro=vec3(sin(.6)*mix(3.6,9.,k),.6+k*1.5,-cos(.6)*mix(3.6,9.,k));
 vec3 rd=camRay(uv,ro,vec3(.6*k,0,0),1.6);vec3 l=normalize(vec3(-1.,.15,-.4));
 vec3 col=starsDir(rd,.5,.35)+skyMW(rd,.2);float hit;
 vec3 e=earthAt(ro,rd,vec3(0),1.,l,uT*.03+2.,.3,0.,hit);col=col*(1.-hit)+e;
 vec3 mc=vec3(4.2,.3,2.2);vec2 h=sph(ro,rd,mc,.27);
 if(h.x>0.){vec3 n=normalize(ro+rd*h.x-mc);col=texSphere(n,l,-rd,tMoon,1.5)+vec3(.02,.03,.05)*.03;}
 return col;}
vec3 stageB(vec2 uv,float k){float d=mix(5.,16.,k);vec3 ro=vec3(d*.35,d*mix(.55,.8,k),-d*.75);vec3 rd=camRay(uv,ro,vec3(0),1.6);
 vec3 col=starsDir(rd,.5,.35)+skyMW(rd,.2);
 float ds=length(cross(-ro,rd));col+=bbK(5772.)*(exp(-ds*ds*400.)*10.+exp(-ds*3.)*.25);
 float A[8]=float[8](.39,.72,1.,1.52,5.2,9.58,19.2,30.1);
 float L[8]=float[8](1.2,3.6,1.7,4.5,.9,5.6,.8,6.);
 if(rd.y*ro.y<0.){float t=-ro.y/rd.y;vec3 q=ro+rd*t;float r=length(q.xz);
  for(int i=0;i<8;i++){float rr=1.1*log(1.+A[i]*2.2)+.25;col+=vec3(.35,.5,.8)*exp(-abs(r-rr)*90.)*.05*(i==2?3.:1.);}}
 for(int i=0;i<8;i++){float rr=1.1*log(1.+A[i]*2.2)+.25;float an=L[i]+uT*.02/sqrt(A[i]);vec3 pp=vec3(cos(an),0,sin(an))*rr;
  float dp=length(cross(pp-ro,rd));vec3 pc=i==2?vec3(.4,.65,1.):(i==3?vec3(1.,.5,.3):(i>=4&&i<=5?vec3(1.,.85,.6):vec3(.8,.8,.85)));
  col+=pc*(exp(-dp*dp*8000.)*3.+exp(-dp*60.)*.15)*(i==2?1.8:1.);}
 return col;}
vec3 stageC(vec2 uv,float k){float el=mix(1.25,.85,k);float dist=mix(1.9,2.6,k);vec3 ro=vec3(sin(.4)*cos(el),sin(el),-cos(.4)*cos(el))*dist;
 vec3 rd=camRay(uv,ro,vec3(.05,0,0),1.45);vec3 col=starsDir(rd,.6,.45);float tr;
 vec3 g=galaxyRay(ro,rd,1.,1.,-uT*.01,1.,tr);col=col*tr+g;
 // you are here: a soft pulse at the Sun's distance in the Orion Spur
 vec3 sp=vec3(cos(2.2),0.,sin(2.2))*.55;float dp=length(cross(sp-ro,rd));float pul=.5+.5*sin(uT*3.);
 col+=vec3(.4,.85,1.)*(exp(-dp*dp*40000.)*3.+exp(-pow((dp-.02-.01*pul)*400.,2.))*.8)*smoothstep(.1,.4,k);
 return col;}
vec3 scene(vec2 uv){
 float p=uP;vec3 col;
 float ab=smoothstep(.3,.42,p),bc=smoothstep(.62,.74,p);
 if(ab<1.)col=stageA(uv,ease(p/.38))*(1.-ab);else col=vec3(0);
 if(ab>0.&&bc<1.)col+=stageB(uv,ease((p-.3)/.42))*ab*(1.-bc);
 if(bc>0.)col+=stageC(uv,ease((p-.62)/.38))*bc;
 return col*ease(uT/1.);}`},

// 18 · Milky Way meets Andromeda: our neighbour falls toward us; the two discs merge
milkomeda: { exposure: 1.0, bloom: 0.16, glsl: DISC + `
vec3 scene(vec2 uv){
 float m=ease2(uP);float a=.3+uT*.02;vec3 ro=vec3(sin(a)*7.,6.5,-cos(a)*7.);vec3 rd=camRay(uv,ro,vec3(0),1.6);
 vec3 col=starsDir(rd,.6,.45)+skyMW(rd,.1);
 vec3 c1=mix(vec3(-1.6,0,0),vec3(-.1,0,0),m),c2=mix(vec3(2.9,1.1,1.6),vec3(.15,.05,.1),m);
 float a1,a2;float tw=smoothstep(.45,1.,uP);
 vec3 g1=discGal(ro,rd,c1,normalize(vec3(-.2,1.,.3)),1.4,tw*1.2,uT*.03,a1);
 vec3 g2=discGal(ro,rd,c2,normalize(vec3(.35,1.,.45)),1.7,tw*1.5,-uT*.025,a2);
 float fadeD=1.-smoothstep(.82,1.,uP);
 col=col*(1.-a1*fadeD)*(1.-a2*fadeD)+(g1+g2*(1.-a1*.5))*fadeD;
 // the merged elliptical that remains
 float dc=length(cross(-ro,rd));col+=vec3(1.,.82,.6)*smoothstep(.75,1.,uP)*(exp(-dc*2.2)*.9+exp(-dc*dc*60.)*2.);
 return col*ease(uT/1.);}`},

// 19 · The Sun becomes a red giant: it swells, reddens and scorches Earth in the foreground
"red-giant": { exposure: 1.0, bloom: 0.2, glsl: PLANET + `
vec3 scene(vec2 uv){
 float g=smoothstep(0.,.6,uP);vec3 ro=vec3(0,.3,-9.);vec3 rd=camRay(uv,ro,vec3(.25,.0,0),1.6);
 vec3 col=starsDir(rd,.5,.35)+skyMW(rd,.15);
 float R=mix(.45,3.1,g);float Tk=mix(5772.,3300.,g);vec3 sc_=mix(bbK(5000.),vec3(1.,.3,.07),g);
 vec2 h=sph(ro,rd,vec3(0),R);
 float b=length(cross(-ro,rd));
 col+=sc_*exp(-max(b-R,0.)*mix(3.,2.2,g)/R)*mix(.6,.5,g)*.6*step(R,b);
 if(h.x>0.){vec3 n=normalize(ro+rd*h.x);float mu=max(dot(n,-rd),0.);
  float sc=mix(26.,5.,g);float f1=fbm3(n*sc+vec3(0,uT*.04,0));float gran=.35+.65*pow(f1,1.6)*1.6;gran*=1.-.35*pow(1.-abs(2.*n3(n*sc*1.3+uT*.03)-1.),10.);
  float spots=1.-.6*smoothstep(.72,.8,fbm3(n*4.+11.));
  vec3 s=sc_*gran*spots*pow(mu,mix(.6,.9,g))*mix(2.4,1.1,g);
  col=s;}
 // Earth in the foreground, backlit and scorched
 vec3 ec=vec3(-1.0,-.42,-6.4);vec3 l=normalize(-ec);
 vec2 he=sph(ro,rd,ec,.24);
 if(he.x>0.){vec3 n=normalize(ro+rd*he.x-ec);vec3 no=n;no.xz*=rot(uT*.05);vec3 lo=l;lo.xz*=rot(uT*.05);
  vec3 e=earthSurf(no,lo,-rd,0.,1.-g,g);e=mix(e,fire(.2+.25*fbm3(no*9.))*max(dot(n,l),0.)*.9,smoothstep(.6,1.,uP));col=e;}
 col+=atmosRim(ro,rd,ec,.24,l,.05)*(1.-g)*step(he.x,0.);
 return col*ease(uT/1.);}`},

// 20 · Alone in the dark: other galaxies redshift and slip away; one merged galaxy remains
alone: { exposure: 1.0, bloom: 0.14, glsl: `
vec3 scene(vec2 uv){
 float p=uP;float a=1.+p*p*4.;
 vec3 col=vec3(0);float idh;
 for(int L=0;L<3;L++){float fl=float(L);vec2 q=uv*a*(10.+fl*9.)+vec2(fl*13.,fl*5.);
  vec3 g=dotLayer(q,fl*3.,.3,.1,5000.,8000.,idh);
  float fade=1.-smoothstep(.1+fl*.15,.7+fl*.1,p);vec3 red=mix(vec3(1.),vec3(1.,.35,.15),smoothstep(0.,.6,p));
  col+=g*red*fade*.9;}
 float back=1.+p*.8;float r=length(uv*back);
 col+=vec3(1.,.82,.62)*(exp(-r*r*400.)*1.4+exp(-r*14.)*.3+exp(-r*4.)*.05);
 return col*ease(uT/1.);}`},

// 21 · The last stars: small red stars flicker and fade, one by one
"last-stars": { exposure: 1.0, bloom: 0.16, glsl: `
vec3 scene(vec2 uv){
 vec3 col=vec3(0);
 for(int L=0;L<4;L++){float fl=float(L);vec2 q=uv*(7.+fl*6.)+vec2(fl*7.,fl*3.)+vec2(uT*.004,0);
  vec2 i=floor(q),f=fract(q);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 id=i+g;float r=h21(id+fl*5.);if(r>.32)continue;
   vec2 pp=g+h22(id+fl)-f;float die=.05+h21(id*2.3+fl)*.9;
   float life=1.-smoothstep(die-.03,die,uP);float fl2=1.+.5*sin(uT*(6.+r*20.)+r*40.)*smoothstep(die-.12,die-.02,uP);
   float d2=dot(pp,pp);col+=bbK(mix(2600.,3400.,h21(id*4.1)))*life*fl2*(exp(-d2*500.*(1.+fl))*2.2+exp(-sqrt(d2)*25.)*.08)/(1.+fl*.5);}}
 return col*ease(uT/1.);}`},

// 22 · Black-hole era: the hero shot — lensing, disc and photon ring, orbiting down to edge-on
"black-hole-era": { exposure: 1.0, bloom: 0.2, glsl: BH + `
vec3 scene(vec2 uv){
 float e=ease2(uP);float az=-.4+uT*.035;float el=mix(.38,.07,e);float d=mix(18.,14.5,e);
 vec3 ro=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el))*d;
 vec3 rd=camRay(uv,ro,vec3(0),1.6);
 return blackHole(ro,rd,.28,1.,0.)*ease(uT/1.5);}`},

// 23 · Heat death: the disc fades, the last black hole glows faintly and evaporates into darkness
"heat-death": { exposure: 1.0, bloom: 0.18, glsl: BH + `
vec3 scene(vec2 uv){
 float az=.4+uT*.02;float el=.07;float d=mix(14.5,22.,ease(uP));
 vec3 ro=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el))*d;
 vec3 rd=camRay(uv,ro,vec3(0),1.6);
 float disk=.28*(1.-smoothstep(.05,.4,uP));float sky=1.-smoothstep(.15,.6,uP);float hawk=win(.3,.5,.75,.92,uP);
 vec3 col=blackHole(ro,rd,disk,sky,hawk);
 // the very last flicker, then nothing
 col+=vec3(.6,.5,.7)*.004*n3(vec3(uv*40.,uT*.5))*win(.85,.9,.95,.99,uP);
 return col*(1.-smoothstep(.93,1.,uP));}`},
};
