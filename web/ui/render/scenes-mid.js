// Acts 2–3: dark ages to dark energy (chapters 08–14).
const WEBVOL = `
// dim volumetric cosmic web: returns emission along the ray
vec3 webVol(vec3 ro,vec3 rd,float bright,vec3 tint,float steps_,float sc){vec3 col=vec3(0);
 for(int i=0;i<44;i++){float t=.3+float(i)*.15;vec3 p=ro+rd*t;
  float w=web3(p*sc);float f=fbm3l(p*1.6*sc);
  col+=tint*pow(w,4.)*(.35+f)*exp(-t*.14);}
 return col*bright*.05;}`;

export const GALAXY = `
// barred four-armed spiral; disc radius ~1 (about 15 kpc). wind 0..1 tightens the arms, settle 0..1 thins the disc.
void galaxyAt(vec3 p,float wind,float settle,float spin,out vec3 em,out float ab){
 float r=length(p.xz);float th=atan(p.z,p.x)+spin;
 float pitch=mix(.55,.24,wind);
 float sp=th-log(max(r,.03))/tan(pitch);
 float nz=fbm3l(p*7.);
 float arm=pow(.5+.5*cos(2.*sp+nz*1.4),5.);          // two major arms
 arm=max(arm,.55*pow(.5+.5*cos(2.*sp+PI*.5+nz*1.6),7.)); // two minor arms
 float hz=mix(.12,.018+.02*r,settle);
 float disc=exp(-r/.32)*exp(-abs(p.y)/hz)*smoothstep(1.35,.9,r);
 vec2 bp=p.xz*rot(spin+.4);float bar=exp(-length(vec3(bp.x/1.,p.y*3.,bp.y/.38))/.075);
 float bulge=exp(-length(p*vec3(1.,1.7,1.))/.06)*1.4+bar;
 float knots=pow(n3(p*45.),10.)*arm;
 em=disc*(arm*vec3(.55,.7,1.)*1.6+vec3(1.,.82,.62)*.38)+bulge*vec3(1.,.78,.5)*2.2+disc*knots*vec3(1.,.3,.55)*22.*settle;
 float lane=pow(.5+.5*cos(2.*sp+.55+nz*1.4),8.);
 ab=disc*(lane*14.+2.)*settle*smoothstep(.06,.25,r);}
vec3 galaxyRay(vec3 ro,vec3 rd,float wind,float settle,float spin,float scale,out float trans){
 vec3 col=vec3(0);trans=1.;
 ro/=scale;
 float hz=.4;float ty0=(-hz-ro.y)/rd.y,ty1=(hz-ro.y)/rd.y;float t0=max(min(ty0,ty1),0.),t1=max(ty0,ty1);
 vec2 hs=sph(ro,rd,vec3(0),1.4);t0=max(t0,hs.x);t1=min(t1,hs.y);
 if(hs.y<0.||t1<=t0)return col;
 float n=72.;float dt=(t1-t0)/n;float jit=h21(gl_FragCoord.xy+uSub)*dt;
 for(int i=0;i<72;i++){vec3 p=ro+rd*(t0+jit+dt*float(i));vec3 em;float ab;galaxyAt(p,wind,settle,spin,em,ab);
  col+=trans*em*dt*2.2;trans*=exp(-ab*dt);if(trans<.01)break;}
 return col;}`;

export const MID = {
// 08 · Dark ages: no stars yet, only cooling hydrogen and dark-matter filaments, barely lit
"dark-ages": { exposure: 1.0, bloom: 0.05, glsl: WEBVOL + `
vec3 scene(vec2 uv){
 vec3 ro=vec3(.2,0.,uT*.045);vec3 rd=normalize(vec3(uv,1.5));rd.xz*=rot(uT*.004);
 vec3 col=webVol(ro,rd,.22,fire(.2),44.,.5);
 col+=vec3(.05,.03,.08)*.25*fbm3(rd*2.+vec3(0,0,uT*.01));
 return col*mix(1.,.8,uP)*ease(uT/1.5);}`},

// 09 · Cosmic dawn: the first giant blue stars ignite in the densest knots; push toward one
"cosmic-dawn": { exposure: 1.0, bloom: 0.2, glsl: WEBVOL + `
vec3 scene(vec2 uv){
 float push=ease2(uP);
 vec3 ro=vec3(0,0,push*.9);vec3 rd=normalize(vec3(uv,1.5));
 vec3 col=webVol(ro,rd,.3+.25*smoothstep(4.,12.,uT),fire(.24),44.,.5);
 float idh;
 for(int L=0;L<4;L++){float fl=float(L);float z=1.+fl*1.3-push*.6;z=max(z,.35);
  vec2 q=uv*(6.+fl*3.)*z+vec2(fl*17.,fl*5.);
  vec2 i=floor(q),f=fract(q);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 id=i+g;float r=h21(id+fl*9.);
   if(r>.12)continue;vec2 pp=g+h22(id+fl)-f;float t0=2.+h21(id*3.7+fl)*(uDur-4.);
   float on=smoothstep(t0,t0+.6,uT);float fl2=exp(-pow((uT-t0)*3.,2.))*3.;
   float d2=dot(pp,pp);col+=bbK(26000.)*(on+fl2)*(exp(-d2*600./z)*3.+exp(-sqrt(d2)*18.)*.15)/(1.+fl*.6);}}
 // the hero first star, lit as the narration says "ignite"
 float ig=smoothstep(4.6,6.,uT);
 vec2 s=vec2(-.06,.04);
 col+=heroStar(uv,s,ig*(1.2+push*2.5)+exp(-pow((uT-5.2)*2.,2.))*4.,bbK(30000.));
 col+=vec3(.35,.55,1.)*ig*exp(-length(uv-s)*(5.-push*2.))*.35;
 return col*ease(uT/1.);}`},

// 10 · Reionization: bubbles of glowing ionised gas grow and merge across the web
reionization: { exposure: 1.0, bloom: 0.14, glsl: `
vec3 scene(vec2 uv){
 float back=ease(uP);
 vec3 ro=vec3(0,0,-back*2.2+uT*.02);vec3 rd=normalize(vec3(uv,1.45));rd.xz*=rot(.1+uT*.006);
 vec3 col=vec3(0);float grow=mix(.05,.62,ease2((uT-1.)/(uDur*.85)));
 for(int i=0;i<56;i++){float t=.4+float(i)*.13;vec3 p=ro+rd*t;vec3 q=p*.7;
  vec3 ci=floor(q);float dmin=9.,R=0.;
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=ci+vec3(x,y,z);vec3 hp=h33(g);
   float rr=grow*(.35+.9*hp.y);float d=length(q-(g+hp))-rr;if(d<dmin){dmin=d;R=rr;}}
  float shell=exp(-abs(dmin)*34.)*step(.01,R);
  float inside=step(dmin,0.);
  float w=web3(p*.5);
  vec3 e=vec3(.35,.55,1.)*shell*1.2+vec3(.5,.4,1.)*inside*.06*(.5+w)+fire(.22)*pow(w,4.)*(1.-inside)*.18;
  col+=e*.09*exp(-t*.12);}
 return col*ease(uT/1.);}`},

// 11 · Quasars & young galaxies: galaxies merge; a feeding black hole drives a blazing jet
quasars: { exposure: 1.0, bloom: 0.22, glsl: `
vec3 disc(vec3 ro,vec3 rd,vec3 c,vec3 n,float R,float tw,float spin,out float a){
 a=0.;float dn=dot(rd,n);if(abs(dn)<1e-4)return vec3(0);float t=dot(c-ro,n)/dn;if(t<0.)return vec3(0);
 vec3 p=ro+rd*t-c;vec3 u=normalize(cross(n,vec3(.3,1.,.1)));vec3 v=cross(n,u);
 vec2 q=vec2(dot(p,u),dot(p,v))/R;float r=length(q);float th=atan(q.y,q.x)+spin+tw*r*r*2.;
 float arm=pow(.5+.5*cos(2.*(th-log(max(r,.03))/.35)+fbm2(q*6.)*1.5),4.);
 float d=exp(-r/.28)*smoothstep(1.4,.8,r);
 vec3 col=d*(arm*vec3(.55,.7,1.)*1.6+vec3(1.,.8,.6)*.4)+exp(-r/.05)*vec3(1.,.8,.5)*2.;
 col+=d*arm*pow(n2(q*30.),8.)*vec3(1.,.3,.5)*30.;
 a=sat(d*arm*1.5);return col*1.4;}
float segDist(vec3 ro,vec3 rd,vec3 a,vec3 b,out float s){vec3 ba=b-a,oa=ro-a;float d=dot(rd,ba);float e=dot(ba,ba);
 float t1=(dot(oa,ba)*1.-d*dot(oa,rd))/(e-d*d+1e-5);s=sat(t1);vec3 pb=a+ba*s;vec3 w=pb-ro;float tr=max(dot(w,rd),0.);return length(w-rd*tr);}
vec3 scene(vec2 uv){
 float a=.6+uT*.035;vec3 ro=vec3(sin(a)*5.5,3.2,-cos(a)*5.5);
 vec3 rd=camRay(uv,ro,vec3(-.2,0,0),1.7);
 vec3 col=starsDir(rd,.3,.35);
 float m=ease(uP);
 vec3 c1=vec3(-.3,0,0)+vec3(0,0,0)*m;vec3 c2=mix(vec3(2.6,.6,1.2),vec3(.25,.1,.15),m);
 float a1,a2;
 vec3 g2=disc(ro,rd,c2,normalize(vec3(.4,1.,.6)),1.,m*1.4,uT*.05,a2);
 vec3 g1=disc(ro,rd,c1,normalize(vec3(-.15,1.,.25)),1.3,m*1.,uT*.04,a1);
 col=col*(1.-a1)*(1.-a2)+g1+g2*(1.-a1*.5);
 // the quasar: a feeding black hole and its twin jets
 float q=smoothstep(.3,.7,uP);vec3 jn=normalize(vec3(-.15,1.,.25));float s;
 for(int k=0;k<2;k++){vec3 dir=k==0?jn:-jn;float d=segDist(ro,rd,c1,c1+dir*3.2,s);
  float w=.02+s*.12;col+=vec3(.55,.7,1.)*exp(-d*d/(w*w))*(1.-s)*q*2.2;}
 float dc=length(cross(c1-ro,rd));col+=vec3(.8,.9,1.)*q*(exp(-dc*dc*2500.)*10.+exp(-dc*9.)*.5);
 return col*ease(uT/1.);}`},

// 12 · Cosmic noon: peak star birth; fly along a filament glowing with pink star-forming knots
"cosmic-noon": { exposure: 1.0, bloom: 0.16, glsl: `
vec3 scene(vec2 uv){
 vec3 ro=vec3(.3,.1,uT*.11);vec3 rd=normalize(vec3(uv,1.4));rd.xy*=rot(.2);rd.xz*=rot(.12);
 vec3 col=vec3(0);
 for(int i=0;i<52;i++){float t=.25+float(i)*.12;vec3 p=ro+rd*t;
  float w=web3(p*.6);float f=fbm3l(p*2.2);
  float gal=pow(sat((n3(p*9.)-.62)*3.),3.)*pow(w,2.);
  float hii=pow(sat((n3(p*5.+7.)-.66)*3.),4.)*pow(w,2.);
  col+=(vec3(.55,.65,1.)*pow(w,4.)*(.3+f)*.5+vec3(1.,.9,.8)*gal*4.+vec3(1.,.3,.55)*hii*5.)*exp(-t*.18)*.06;}
 float idh;col+=dotLayer(uv*24.+vec2(uT*.05,0),3.,.25,.06,4000.,12000.,idh)*.6;
 return col*ease(uT/1.);}`},

// 13 · The Milky Way's disc: gas settles into a thin spinning disc and the arms wind up
"milky-way-disc": { exposure: 1.0, bloom: 0.14, glsl: GALAXY + `
vec3 scene(vec2 uv){
 float e=ease2(uP);
 float el=mix(1.52,.52,e),az=-.6+uT*.02;float dist=mix(2.8,2.35,e);
 vec3 ro=vec3(cos(el)*sin(az),sin(el),-cos(el)*cos(az))*dist;
 vec3 rd=camRay(uv,ro,vec3(0,0,0),1.45);
 vec3 col=starsDir(rd,.6,.5)+skyMW(rd,.0);
 float tr;vec3 g=galaxyRay(ro,rd,ease(uP*1.3),ease(uP*1.6),-uT*.03,1.,tr);
 col=col*tr+g;
 return col*ease(uT/1.2);}`},

// 14 · Dark energy wins: galaxies drift apart ever faster while the camera holds still
"dark-energy": { exposure: 1.0, bloom: 0.12, glsl: `
vec3 scene(vec2 uv){
 // scale factor: slowing at first, then accelerating
 float x=uP;float a=1.+.12*x+1.6*x*x*x;
 vec2 q=uv/a;
 vec3 col=vec3(0);float idh;
 vec2 v=vor3(vec3(q*3.,1.3)).xy;float web=1.-smoothstep(0.,.18,v.y-v.x);
 col+=vec3(.45,.5,.9)*pow(web,2.)*.035*(.3+fbm2(q*8.)*1.2);
 for(int L=0;L<3;L++){float fl=float(L);float sc=18.+fl*14.;
  vec3 g=dotLayer(q*sc+vec2(fl*11.,fl*3.),fl*7.,.38*(.5+web),.09,3800.,9000.,idh);
  col+=g*(1.2-fl*.25)/a*.9;}
 col+=starsDir(normalize(vec3(uv,1.5)),.15,.2);
 return col*ease(uT/1.);}`},
};
