export const vert = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1., 0., 1.); }`;

export const frag = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec4 uRect; uniform float uT, uFocus, uStorm, uDawn, uDusk;
uniform vec4 uBeam;            // angle, half, reach, power
uniform vec2 uFlash;           // strength, where
uniform float uDark[24];
uniform vec4 uRock[24]; uniform vec4 uRockB[24]; uniform int uRocks;   // x y r visible | rise seed churn -
uniform vec4 uShip[12]; uniform int uShips;                            // x y glow r
uniform vec4 uRing;            // where, age, strength of the last blow to the water
uniform vec4 uDeep;            // x y out hurt
out vec4 o;
const vec3 WARM=vec3(1.,.74,.36), FOAM=vec3(.62,.79,.74), LIT=vec3(.028,.150,.160), INK=vec3(.0014,.0030,.0066), SEA=vec3(.0034,.0112,.0205);
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.7); }
vec4 T(vec2 p){ return texture(uTex,p)*2.-1.; }

float rockH(vec2 q,float s){
  float a=atan(q.y,q.x)+s*6.283;
  float R=.86+.15*sin(3.*a+s*20.)+.10*sin(5.*a+s*47.)+.06*sin(11.*a+s*91.);
  float e=length(q)/R, n=T(q*.13+s*7.31).a;
  return (1.-e)*1.05+n*.30*smoothstep(1.25,.55,e);
}
float rain(vec2 p,float s,float spd,float dens){
  vec2 q=mat2(.966,.259,-.259,.966)*p/(vec2(5.5,120.)*s);
  float c=floor(q.x), h=h1(c+s*31.); q.y-=uT*spd*(.8+.4*h)-h*17.;
  float k=h2(vec2(c+s*13.,floor(q.y))); vec2 f=fract(q)-.5;
  return step(1.-dens,k)*smoothstep(.22,.0,abs(f.x+(k-.8)*.9))*smoothstep(-.5,.42,f.y)*smoothstep(.5,.42,f.y);
}
float eel(float d,float a,float R,float sp,float ph,float L,float w){
  float sg=sign(sp), u=mod((uT*sp+ph-a)*sg,6.28318531)*R/L;      // 0 at the head, 1 at the tail
  if(u>1.||abs(d-R)>w+60.) return 0.;
  float c=R+(8.+34.*u)*sin(u*9.-uT*.9+ph)+14.*sin(uT*.13+ph*3.);
  float ww=w*smoothstep(0.,.06,u)*pow(1.-u,.7)*(1.+.25*smoothstep(.16,.03,u))+.01;
  float fin=w*.8*smoothstep(.035,.0,abs(u-.17-.02*sin(uT*.9)));
  return smoothstep(ww+fin+9.,(ww+fin)*.55,abs(d-c))*smoothstep(0.,.02,u);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; uv.y=1.-uv.y;
  vec2 p=mix(uRect.xy,uRect.zw,uv);
  float d=length(p)+1e-3, ang=atan(p.y,p.x); vec2 dir=p/d;

  // --- how neglected is this direction
  float si=mod(ang/.2617994+24.,24.), i0=floor(si), sf=smoothstep(0.,1.,si-i0);
  float dk=mix(uDark[int(i0)%24],uDark[(int(i0)+1)%24],sf);
  dk=smoothstep(.12,1.,dk)*smoothstep(80.,300.,d)*(1.-uDawn);
  float still=1.-.86*dk;

  // --- waves: four scales of the same sea, sliding over each other
  float st=uStorm, t=uT;
  vec4 w0=T(p/980.+t*vec2(.0100,.0062)), w1=T(mat2(.92,.39,-.39,.92)*p/520.+t*vec2(.021,.008)+.37),
       w2=T(mat2(.80,-.60,.60,.80)*p/235.+t*vec2(.030,-.034)+w0.xy*.03), w3=T(mat2(.64,.77,-.77,.64)*p/92.+t*vec2(-.055,.071));
  vec4 w4=T(mat2(.88,.47,-.47,.88)*p/57.+t*vec2(.10,-.05)+w2.xy*.04);
  vec2 g1=vec2(w1.x*.92+w1.y*.39, w1.x*-.39+w1.y*.92), g2=vec2(w2.x*.80+w2.y*-.60, w2.x*.60+w2.y*.80);
  vec2 g=w0.xy*(.30+.75*st)+g1*(.42+.55*st)+g2*(.36+.26*st)+w3.xy*(.36+.20*st)+vec2(w4.x*.88+w4.y*.47,w4.x*-.47+w4.y*.88)*(.13+.06*st);
  float hgt=(w0.b*(.5+.5*st)+w1.b*.55+w2.b*.34+w3.b*.14);
  g*=still; hgt*=mix(1.,.35,dk);
  // rings from the island
  float surfN=w2.b*.5+w1.b*.5, ring=sin(d*.115-t*1.15+surfN*1.6)*smoothstep(260.,70.,d);
  g+=dir*ring*.30;
  if(uRing.w>.01){ vec2 q=p-uRing.xy; float l=length(q)+.01, u=(l-uRing.z*150.)/(13.+uRing.z*10.); g+=q/l*u*exp(-u*u)*3.4*uRing.w; hgt+=exp(-u*u)*.9*uRing.w; }
  vec3 N=normalize(vec3(-g*.80,1.));

  // --- the beam
  float da=abs(mod(ang-uBeam.x+9.42477796,6.28318531)-3.14159265);
  float lat=da*d, wid=uBeam.y*d+7.;
  float cone=smoothstep(1.25,.60,lat/wid)*step(da,1.5);
  float far=smoothstep(uBeam.z,uBeam.z*.70,d);
  float beam=cone*far*uBeam.w;
  float skirt=exp(-pow(lat/(wid*1.5),2.))*step(da,1.5)*smoothstep(uBeam.z*1.12,uBeam.z*.4,d)*uBeam.w;
  float core=exp(-pow(lat/(wid*.42),2.))*step(da,1.5)*far*uBeam.w;

  // --- rocks: shadows down the beam, bodies, foam
  float shade=1., body=0., vis=0., foam=0., foamVis=0., churn=0., quiet=0.; vec3 RN=vec3(0,0,1); float rh=0.;
  for(int i=0;i<uRocks;i++){
    vec4 r=uRock[i], b=uRockB[i]; float rr=r.z*(.25+.75*b.x); vec2 q=p-r.xy; float dr=length(r.xy);
    float off=abs(dir.x*r.y-dir.y*r.x), along=dot(dir,r.xy);
    if(along>0.&&d>along-rr*.2&&off<rr*1.2){
      float len=rr*6.+dr*.30, s=smoothstep(rr*1.02,rr*.62,off)*smoothstep(along-rr*.2,along+rr*.5,d)*smoothstep(along+len,along+len*.45,d);
      shade*=1.-.93*s*b.x;
    }
    float l=length(q);
    if(l<rr*2.9){
      vec2 z=q/rr; float hh=rockH(z,b.y);
      float inl=smoothstep(.0,.07,hh);
      float n=w3.b*.55+w2.b*.6, br=.5+.5*sin(t*1.25+b.y*40.+dot(q,vec2(.03,.02)));
      float edge=1.-hh, reach=1.24+.34*br+.30*st+b.z*.6;
      float ringF=smoothstep(reach+.28,1.0,edge+n*.30)*(1.-inl);
      float lace=smoothstep(.15,.62,w3.a*.45+w2.b*.4+.42-(edge-1.)*.55);
      float lee=smoothstep(rr*2.7,rr*.9,l)*smoothstep(.2,1.,dot(normalize(q+1e-3),vec2(.88,.47)))*smoothstep(-.1,.7,w2.b+w3.b*.6);
      float f=max(ringF*(.35+.75*lace)+smoothstep(.20,.0,abs(edge-1.02))*.7*(1.-inl), lee*.5);
      f*=smoothstep(0.,.5,b.x);
      if(f*r.w>foam*foamVis||foam==0.){ foam=max(foam,f); foamVis=max(foamVis,r.w); }
      quiet=max(quiet,smoothstep(rr*2.7,rr*1.35,l)*b.x);
      churn=max(churn,b.z*smoothstep(rr*2.6,0.,l));
      if(inl>body){
        float e=.045; vec2 gr=vec2(rockH(z+vec2(e,0.),b.y)-hh,rockH(z+vec2(0.,e),b.y)-hh)/e;
        RN=normalize(vec3(-gr*1.15,1.)); body=inl; vis=r.w; rh=hh;
      }
    }
  }
  float lit=beam*shade, litW=lit*(1.-.62*quiet);

  // --- water light
  vec3 V=vec3(0,0,1), Ll=normalize(vec3(-dir,.40));
  float dif=max(dot(N,Ll),0.), spc=pow(max(dot(N,normalize(Ll+V)),0.),34.);
  float fall=mix(1.25,.62,smoothstep(80.,uBeam.z,d))*(1.+.55*uFocus);
  vec3 Lm=normalize(vec3(-.35,-.62,.62));
  float sky=max(dot(N,Lm),0.), crest=smoothstep(.15,1.35,hgt);
  vec3 col=mix(INK,SEA,.25+.75*sky*sky)*(1.05+.55*crest);
  col+=vec3(.010,.020,.034)*pow(max(dot(N,normalize(Lm+V)),0.),40.)*still;
  // dusk: a last violet light out of the west
  float west=smoothstep(500.,-900.,p.x);
  col+=uDusk*(vec3(.040,.016,.040)*west*(.35+.9*sky)+vec3(.10,.034,.030)*pow(west,2.)*pow(max(dot(N,normalize(vec3(-.8,-.1,.75))),0.),14.));

  // --- the neglected water: flat, oily, something under it
  vec2 qd=p/760.+vec2(t*.0042,-t*.0031); float a1=T(qd+w0.ba*.0).b, a2=T(qd*1.7+vec2(a1*.09,-a1*.07)+t*.004).b;
  float film=a1*.6+a2*.6;
  float shape=0.;                                      // long things that circle under it, slowly
  if(dk>.01) shape=max(max(eel(d,ang,300.,.085,0.,330.,17.),eel(d,ang,455.,-.055,2.3,520.,27.)),max(eel(d,ang,395.,.048,4.2,400.,21.),eel(d,ang,640.,.040,1.1,640.,34.)));
  vec3 oil=vec3(.0008,.0036,.0027)+vec3(.0022,.0105,.0068)*smoothstep(.085,.0,abs(fract(film*1.1+.5)-.5))*(.45+.55*a2)+vec3(.0016,.0068,.0044)*smoothstep(-.5,1.,film);
  oil+=vec3(.0010,.0052,.0036)*sky;
  oil=mix(oil,vec3(.0002,.0007,.0007),shape*.95);
  col=mix(col,oil,dk*.94);

  // --- beam on water
  float d2=dif*dif; vec3 lw=LIT*(.05+.50*dif+.62*d2)+WARM*(.05+.16*dif+.46*crest)*d2;
  lw+=WARM*spc*(1.55-.75*dk);
  lw=mix(lw,vec3(.030,.066,.036)*(.45+.9*film*.5+.2)*(1.-.75*shape)+WARM*spc*.8,dk*.85);
  col+=lw*litW*fall*2.1;
  col+=(LIT*dif*.5+WARM*spc*.25)*skirt*shade*.35;

  // --- whitecaps
  float cap=smoothstep(.98-.50*st,1.45-.42*st,hgt+w3.b*.28)*smoothstep(-.35,.5,w3.a+w2.b*.6)*still*smoothstep(.02,.5,st);
  float drift=smoothstep(.55,1.,w2.b*.7+w1.b*.6)*smoothstep(.1,.9,w3.b+.3)*.35*st*still;
  float fm=clamp(cap+drift,0.,1.);
  vec3 foamLight=vec3(.012,.018,.026)+WARM*lit*fall*.85+FOAM*lit*.12;
  col=mix(col,FOAM*foamLight*1.25,fm*.85);

  // --- foam and stone
  float glow=max(foamVis,uFlash.x);
  vec3 memory=vec3(.030,.078,.080)*foamVis;           // what you have seen stays a moment
  float fA=clamp(foam,0.,1.);
  col=mix(col,FOAM*(foamLight*2.3+memory*1.6),fA*max(clamp(lit*1.6,0.,1.),max(foamVis*.85,.05)));
  col+=vec3(.05,.19,.12)*churn*(.35+.65*smoothstep(-.2,.7,w3.b+w2.b))*.5;
  if(body>0.){
    float rd=max(dot(RN,normalize(vec3(-dir,.34))),0.), rs=pow(max(dot(RN,normalize(normalize(vec3(-dir,.5))+V)),0.),26.);
    float wet=smoothstep(.42,.05,rh);
    vec3 stone=mix(vec3(.105,.098,.092),vec3(.030,.040,.040),wet)*(.75+.35*w3.a);
    float rl=beam*mix(shade,1.,.8);
    vec3 rc=vec3(.0010,.0020,.0034)+stone*WARM*rd*rd*rl*fall*8.+WARM*rs*rl*(.5+.9*wet);
    rc+=vec3(.012,.036,.038)*vis*(.25+max(dot(RN,vec3(-.3,-.5,.6)),0.));
    float show=clamp(max(max(rl*1.8,vis),uFlash.x*1.4)+uDawn,0.,1.);
    col=mix(col,rc,body*show);
  }

  // --- ship lamps on the water, the light of the Deep
  for(int i=0;i<uShips;i++){ vec2 q=uShip[i].xy-p; float l=length(q); if(l<170.){ vec3 L=normalize(vec3(q/(l+1.),.55));
    float a=uShip[i].z*(1.-body)/(1.+l*l*.0011)*smoothstep(170.,60.,l);
    col+=vec3(1.,.42,.11)*a*(.030+.12*max(dot(N,L)-.35,0.)+.55*pow(max(dot(N,normalize(L+V)),0.),30.)); } }
  if(uDeep.z>.01){ vec2 q=uDeep.xy-p; float l=length(q); if(l<330.){
    float m=smoothstep(330.,20.,l), pul=.75+.25*sin(t*2.1);
    float ed=sin(l*.075-t*2.2+w1.b*2.)*.5+.5;
    col=mix(col,col*vec3(.25,.45,.40),m*uDeep.z*.8);
    col+=vec3(.10,.34,.22)*m*m*uDeep.z*pul*(.10+.16*ed*smoothstep(-.3,.8,w2.b+w3.b*.5))*(1.+uDeep.w*1.5); } }

  // --- the island
  float ia=ang, iR=58.+5.*sin(3.*ia+.7)+3.5*sin(5.*ia+2.1)+2.2*sin(9.*ia+.4)+w3.a*0.;
  if(d<150.){
    float wash=iR+7.+5.*sin(t*.9+ia*2.)+6.*st, nn=w3.b*6.+w2.b*5.;
    float sf1=smoothstep(wash+9.,iR,d+nn)*(.55+.5*smoothstep(-.4,.5,w3.a+w3.b));
    float sf2=smoothstep(5.,0.,abs(d+nn*.9-iR-22.-9.*sin(t*.75+ia)))*.5*smoothstep(-.2,.5,w2.b+w3.b*.5);
    vec3 nearL=vec3(.045,.050,.056)+WARM*(.10+.35*lit)*uBeam.w+uDusk*vec3(.04,.02,.03);
    col=mix(col,FOAM*nearL*1.5,clamp(max(sf1,sf2),0.,1.));
    float inI=smoothstep(iR+.8,iR-1.2,d);
    if(inI>0.){
      vec2 z=p/62.; float e=.035;
      #define IH(v) ((1.-length(v))*.9+T((v)*.075+.23).b*.20+T((v)*.21+.6).b*.085)
      float hh=IH(z); vec2 gr=vec2(IH(z+vec2(e,0.))-hh,IH(z+vec2(0.,e))-hh)/e; vec3 In=normalize(vec3(-gr*1.25,1.));
      float grass=smoothstep(.22,.42,hh+T(p/190.).b*.10)*smoothstep(.55,.9,In.z);
      vec3 alb=mix(mix(vec3(.030,.036,.038),vec3(.125,.115,.105),smoothstep(.02,.26,hh)),vec3(.040,.072,.030)*(.8+.6*T(p/40.).b),grass);
      vec3 li=vec3(.13,.20,.30)*(.25+.75*max(dot(In,Lm),0.))+WARM*uBeam.w*(.62*max(dot(In,normalize(vec3(-dir,.9))),0.)+.75*lit*smoothstep(8.,50.,d))+uDusk*vec3(.5,.24,.3)*max(dot(In,normalize(vec3(-.8,-.1,.5))),0.);
      li+=uFlash.x*vec3(.6,.8,1.1)*max(dot(In,normalize(vec3(uFlash.y*.002,-.8,.7))),0.)*2.;
      li+=uDawn*(vec3(.62,.46,.50)+vec3(1.9,1.15,.62)*max(dot(In,normalize(vec3(.8,-.25,.45))),0.));
      col=mix(col,alb*li,inI);
      body=max(body,inI);
    }
  }

  // --- lightning: everything, for a blink
  if(uFlash.x>.002){
    vec3 Lf=normalize(vec3(uFlash.y*.0018-p.x*.0008,-.75,.55)); vec3 n2=body>.5&&d>70.?RN:N;
    float fd=max(dot(n2,Lf),0.), fs=pow(max(dot(n2,normalize(Lf+V)),0.),22.);
    vec3 fl=vec3(.10,.165,.24)*(.18+fd)+vec3(.55,.75,1.)*fs*.55+FOAM*.45*max(fA,fm);
    if(d>64.) col+=fl*uFlash.x*mix(1.,.45,dk);
  }

  // --- dawn
  if(uDawn>.001){
    float east=smoothstep(-900.,900.,p.x-p.y*.25);
    vec3 Ls=normalize(vec3(.86,-.24,.42)); float sd=max(dot(N,Ls),0.), ss=pow(max(dot(N,normalize(Ls+V)),0.),30.);
    vec3 skyc=mix(vec3(.40,.33,.46),vec3(1.25,.68,.58),east); skyc=mix(skyc,vec3(1.75,1.10,.60),east*east*.8);
    vec3 dw=mix(vec3(.085,.115,.165),skyc,clamp(.22+.62*sd+.10*crest,0.,1.))+vec3(1.6,1.05,.60)*pow(ss,1.6)*(.12+1.1*east);
    dw=mix(dw,vec3(.95,.80,.72),clamp(max(fA,fm*.6),0.,1.)*.75);
    if(body>.5&&d>70.) dw=vec3(.10,.085,.095)*(.5+.6*RN.z)+vec3(.75,.44,.26)*max(dot(RN,Ls),0.)*.6;
    if(d>iR) col=mix(col,dw,uDawn*.94);
  }

  // --- the air: haze and rain, made of the same light
  float nz=T(p/900.+t*vec2(.020,.011)).b*.6+T(p/370.+t*vec2(.041,.018)).b*.4;
  float shafts=.82+.18*T(vec2((ang-uBeam.x)*1.3,t*.013+d*.00012)).b;
  float air=(.024+.030*st)*(1.+.85*nz)*shafts, near=1./(1.+d*.0085);
  float volS=mix(1.,shade,.80);
  vec3 vol=WARM*(air*(.75+1.5*near)*(beam*.8+skirt*.45)+core*(.022+.13*near*near)*(1.+.7*uFocus))*volS;
  vol+=WARM*uBeam.w*(.055*exp(-d*.034)+.030*exp(-d*.0095)*(1.+.5*nz));
  float rnA=.10+.62*st, r1=rain(p,1.,7.5,rnA*.55), r2=rain(p*1.0+71.,.62,10.,rnA*.5), r3=rain(p-133.,1.7,6.,rnA*.35);
  float rn=(r1*.8+r2*.5+r3)*smoothstep(.0,.25,st+.06);
  vol+=rn*(WARM*(beam*.30+skirt*.10+.10*exp(-d*.012)*uBeam.w)*volS*(1.+near)+vec3(.0065,.0100,.0150)*st+vec3(.10,.14,.2)*uFlash.x);
  // drops hitting the lit water
  vec2 dc=p/15.; vec2 di=floor(dc); float dh=h2(di+floor(t*2.6+h2(di)*7.)*3.7), dp=fract(t*2.6+h2(di)*7.);
  float dl=length(fract(dc)-.5-(vec2(h1(dh*91.),h1(dh*57.))-.5)*.5);
  float drop=step(1.-rnA*.5,dh)*smoothstep(.07,.0,abs(dl-dp*.26))*(1.-dp)*(1.-body);
  vol+=WARM*drop*lit*.20*st;
  col+=vol*(1.-.9*uDawn);

  // --- finish: vignette, soft shoulder, grain against banding
  vec2 c=(uv-.5)*vec2(1.,.86); col*=1.-(.95-.55*uDawn)*smoothstep(.22,.80,length(c)); 
  col=col*(1.+col*.10)/(1.+col*.72);
  col=pow(max(col,0.),vec3(.4545));
  float gr=h2(gl_FragCoord.xy+fract(t*7.13)*311.)-.5;
  col+=gr*(.016+.010*dk);
  o=vec4(col,1.);
}`;
