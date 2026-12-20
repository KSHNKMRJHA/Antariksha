// Bloom chain and film finish (ACES tonemap, grain, vignette, dither).
export const BLOOM_DOWN = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D uSrc;uniform vec2 uTexel;uniform float uFirst;
vec3 s(vec2 uv){return texture(uSrc,uv).rgb;}
void main(){vec2 uv=gl_FragCoord.xy/vec2(textureSize(uSrc,0))*0.;
 vec2 res=1./uTexel;vec2 q=(gl_FragCoord.xy*2.)/res;
 vec2 t=uTexel;
 vec3 a=s(q+t*vec2(-1,-1)),b=s(q+t*vec2(1,-1)),c=s(q+t*vec2(-1,1)),d=s(q+t*vec2(1,1));
 vec3 e=s(q+t*vec2(-2,0)),f=s(q+t*vec2(2,0)),g=s(q+t*vec2(0,-2)),h=s(q+t*vec2(0,2)),m=s(q);
 vec3 col=(a+b+c+d)*.125+(e+f+g+h)*.0625+m*.25;
 if(uFirst>.5){float l=max(col.r,max(col.g,col.b));col*=smoothstep(.6,1.6,l)/max(l,1e-4)*max(l-.6,0.);}
 col=min(col,vec3(64.));o=vec4(col,1.);}`;

export const BLOOM_UP = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D uSrc;uniform vec2 uTexel;
void main(){vec2 res=vec2(textureSize(uSrc,0))*2.;vec2 q=gl_FragCoord.xy/res;vec2 t=uTexel;
 vec3 c=texture(uSrc,q).rgb*4.;
 c+=(texture(uSrc,q+vec2(t.x,0)).rgb+texture(uSrc,q-vec2(t.x,0)).rgb+texture(uSrc,q+vec2(0,t.y)).rgb+texture(uSrc,q-vec2(0,t.y)).rgb)*2.;
 c+=texture(uSrc,q+t).rgb+texture(uSrc,q-t).rgb+texture(uSrc,q+vec2(t.x,-t.y)).rgb+texture(uSrc,q+vec2(-t.x,t.y)).rgb;
 o=vec4(c/16.,1.);}`;

export const POST = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D uHdr,uBloom;uniform vec2 uRes;uniform float uFrame,uExposure,uBloomK;
float hh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 aces(vec3 x){const mat3 i=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
 const mat3 oo=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 x=i*x;vec3 a=x*(x+.0245786)-.000090537;vec3 b=x*(.983729*x+.4329510)+.238081;return clamp(oo*(a/b),0.,1.);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){vec2 uv=gl_FragCoord.xy/uRes;
 vec3 c=texture(uHdr,uv).rgb;vec3 b=texture(uBloom,uv).rgb;
 c+=b*uBloomK;
 c*=uExposure;
 vec2 d=uv-.5;d.x*=uRes.x/uRes.y;c*=1.-.28*dot(d,d);
 c=aces(c);
 float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.14);
 c=srgb(clamp(c,0.,1.));
 float g=hh(vec3(gl_FragCoord.xy,uFrame))-.5;float g2=hh(vec3(gl_FragCoord.xy*1.7,uFrame+.5))-.5;
 c+=(g+g2)*(.018*(1.-l)+.006);
 c+=(hh(vec3(gl_FragCoord.yx,uFrame*1.3))-.5)/255.;
 o=vec4(c,1.);}`;
