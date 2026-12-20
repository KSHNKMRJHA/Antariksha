// Shared GLSL: noise, cameras, stars, blackbody colour, planets. Units are scene units unless noted.
export const ACCUM_VS = `#version 300 es
layout(location=0) in vec2 aPos;void main(){gl_Position=vec4(aPos,0.,1.);}`;

export const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform vec2 uRes;uniform float uT,uP,uDur,uW,uSub;
uniform sampler2D tCMB,tEarth,tNight,tClouds,tMoon,tSky;
#define PI 3.14159265
#define TAU 6.2831853
// keep the subject a little left of centre: the app's era list covers the right edge
#define COMP_SHIFT 0.06

float sat(float x){return clamp(x,0.,1.);}
float ease(float x){x=sat(x);return x*x*(3.-2.*x);}
float ease2(float x){x=sat(x);return x*x*x*(x*(x*6.-15.)+10.);}
float win(float a,float b,float c,float d,float x){return smoothstep(a,b,x)*(1.-smoothstep(c,d,x));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}

float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}

float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float fbm3l(vec3 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s*1.14;}
float fbm2(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n2(p);p=p*2.02+vec2(3.1,1.7);a*=.5;}return s;}
float ridge3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*(1.-abs(2.*n3(p)-1.));p=p*2.1+vec3(4.1,2.3,7.7);a*=.5;}return s;}
// cellular noise: x=F1, y=F2 distances
vec2 vor3(vec3 p){vec3 i=floor(p),f=fract(p);float d1=8.,d2=8.;
 for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z);vec3 r=g+h33(i+g)-f;float d=dot(r,r);
  if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
 return sqrt(vec2(d1,d2));}
// filament / wall field of a cosmic web: 1 on the walls between voids
float web3(vec3 p){vec2 v=vor3(p);return 1.-smoothstep(0.,.22,v.y-v.x);}

// blackbody colour for temperature in kelvin, unit luminance-ish
vec3 bbK(float T){T=clamp(T,800.,40000.)/100.;vec3 c;
 c.r=T<=66.?1.:clamp(1.292936*pow(T-60.,-.1332047),0.,1.);
 c.g=T<=66.?clamp(.3900816*log(T)-.6318414,0.,1.):clamp(1.129891*pow(T-60.,-.0755148),0.,1.);
 c.b=T>=66.?1.:(T<=19.?0.:clamp(.5432068*log(T-10.)-1.1962541,0.,1.));
 return c*c;}

// artistic fire ramp for hot plasma: 0 deep red .. 1 white
vec3 fire(float x){x=sat(x);
 vec3 a=mix(vec3(.18,.01,0.),vec3(1.,.22,.02),smoothstep(0.,.3,x));
 a=mix(a,vec3(1.,.42,.07),smoothstep(.3,.55,x));
 a=mix(a,vec3(1.,.68,.3),smoothstep(.55,.8,x));
 return mix(a,vec3(1.,.97,.92),smoothstep(.8,1.,x));}
mat3 camLook(vec3 ro,vec3 ta,float roll){vec3 f=normalize(ta-ro);vec3 r=normalize(cross(vec3(sin(roll),cos(roll),0.),f));vec3 u=cross(f,r);return mat3(r,u,f);}
vec3 camRay(vec2 uv,vec3 ro,vec3 ta,float fl){return camLook(ro,ta,0.)*normalize(vec3(uv,fl));}

vec2 equirect(vec3 d){return vec2(.5+atan(d.x,-d.z)/TAU,.5+asin(clamp(d.y,-1.,1.))/PI);}
// real Milky Way sky (Mellinger), gently graded
vec3 skyMW(vec3 d,float k){vec3 c=texture(tSky,equirect(d)).rgb;c=c*c*1.2;return c*k;}

// procedural point stars on the sphere of directions; dens 0..1, returns HDR colour
vec3 starsDir(vec3 d,float dens,float bright){vec3 c=vec3(0);
 for(int k=0;k<3;k++){float sc=260.+float(k)*330.;vec3 q=d*sc;vec3 id=floor(q);float r=h31(id+float(k)*17.);
  float th=1.-.02*dens;if(r>th){vec3 f=fract(q)-.5-(h33(id)-.5)*.6;float b=exp(-dot(f,f)*90.)*pow((r-th)/(1.-th),3.)*6.;
   float tk=mix(3200.,12000.,pow(h31(id*1.7),2.));c+=b*bbK(tk);}}
 return c*bright;}

// 2D parallax layer of point sources (stars or galaxies). Returns colour; uv in layer space.
// tint picks temperature; size in cells; density = chance a cell is lit
vec3 dotLayer(vec2 uv,float seed,float dens,float size,float tLo,float tHi,out float idh){
 vec2 i=floor(uv),f=fract(uv);vec3 c=vec3(0);idh=0.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 id=i+g;float r=h21(id+seed);
  if(r<dens){vec2 pp=g+h22(id+seed*1.3)-f;float d2=dot(pp,pp);float m=h21(id*3.1+seed);
   float b=exp(-d2/(size*size*(.3+m)))*(.25+pow(m,4.)*3.);
   c+=b*bbK(mix(tLo,tHi,h21(id*7.7+seed)));idh=max(idh,r/dens*step(d2,size*size*4.));}}
 return c;}

// hero star with halo and soft diffraction spikes, centred at s (screen uv)
vec3 heroStar(vec2 uv,vec2 s,float I,vec3 col){vec2 d=uv-s;float r=length(d);
 float core=exp(-r*r*9000.)*4.;float halo=.035/(r*60.+.6);float wide=exp(-r*5.)*.12;
 vec2 a=abs(d*rot(.35));float sp=exp(-a.x*1800.)*exp(-a.y*9.)+exp(-a.y*1800.)*exp(-a.x*9.);
 return col*I*(core+halo+wide+sp*.35);}

// ray / sphere
vec2 sph(vec3 ro,vec3 rd,vec3 c,float r){vec3 oc=ro-c;float b=dot(oc,rd);float h=b*b-dot(oc,oc)+r*r;if(h<0.)return vec2(-1);h=sqrt(h);return vec2(-b-h,-b+h);}

// Earth: day map, clouds, night lights, ocean glint, atmosphere. n=surface normal (object space, y up), l=light dir (object space), v=view dir to camera
vec3 earthSurf(vec3 n,vec3 l,vec3 v,float lights,float clouds,float barren){
 vec2 tc=vec2(.5+atan(n.x,-n.z)/TAU,.5+asin(clamp(n.y,-1.,1.))/PI);
 vec3 day=texture(tEarth,tc).rgb;day=pow(day,vec3(2.2));
 float ocean=smoothstep(.12,.02,day.r+day.g*.5-day.b*.6)*step(day.b,day.r+day.b);
 vec3 dry=vec3(dot(day,vec3(.4,.4,.2)))*vec3(1.1,.85,.6)*1.2;
 day=mix(day,mix(dry,vec3(.04,.05,.07),ocean*.0),barren);
 float cl=texture(tClouds,tc+vec2(uT*.0006,0.)).r;cl=smoothstep(.15,.9,cl)*clouds;
 float nl=dot(n,l);float d=smoothstep(-.08,.25,nl);
 vec3 col=day*max(nl,0.)*1.6;
 vec3 hv=normalize(l+v);col+=vec3(1.,.9,.7)*pow(max(dot(n,hv),0.),80.)*ocean*(1.-cl)*1.5*step(0.,nl)*(1.-barren);
 col=mix(col,vec3(1.)*max(nl,0.)*1.7,cl);
 vec3 nt=texture(tNight,tc).rgb;col+=pow(nt,vec3(2.))*vec3(1.,.7,.4)*1.6*lights*(1.-d)*(1.-cl*.8);
 // twilight band
 col+=vec3(1.,.35,.1)*.012*exp(-pow(nl*14.,2.))*(1.-cl);
 return col;}
vec3 atmosRim(vec3 ro,vec3 rd,vec3 c,float R,vec3 l,float thick){
 vec3 oc=ro-c;float b=dot(oc,rd);float dmin=sqrt(max(dot(oc,oc)-b*b,0.));
 if(b>0.)return vec3(0);
 float x=(dmin-R)/(R*thick);float g=exp(-max(x,0.)*3.)*smoothstep(-.6,0.,x);
 vec3 pc=normalize(oc+rd*(-b));float lit=smoothstep(-.35,.3,dot(pc,l));
 float fw=pow(max(dot(rd,l),0.),8.);
 return (vec3(.25,.5,1.)*1.2+vec3(1.,.5,.2)*fw*2.)*g*lit;}
`;
