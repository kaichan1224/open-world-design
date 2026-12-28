import * as T from 'three';

// A continuous 3D set around the actor. The lens pass is separate, so fine
// transparent hairs never sample the distant sky's depth on their edges.
const vertex=`
  varying vec3 world;
  void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    world=p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;
  }`;
const air=`
  varying vec3 world;
  uniform float time;
  uniform vec3 sun;
  uniform float dusk;
  float hash21(vec2 v){
    vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float field(vec2 v){
    vec2 k=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    return mix(mix(hash21(k),hash21(k+vec2(1,0)),f.x),
               mix(hash21(k+vec2(0,1)),hash21(k+vec2(1,1)),f.x),f.y);
  }
  float cloud(vec2 v){
    float f=0., gain=.58;
    mat2 turn=mat2(1.85,1.04,-1.04,1.85);
    for(int i=0;i<5;i++){
      f+=gain*field(v); v=turn*v+8.7;gain*=.48;
    }
    return f;
  }
  vec3 sky(vec3 dir){
    float height=max(dir.y,0.);
    float dotSun=clamp(dot(dir,sun),0.,1.);
    vec3 warm=mix(vec3(1.45,.59,.231),vec3(.447,.24,.315),dusk);
    vec3 zenith=mix(vec3(.055,.137,.25),vec3(.011,.027,.087),dusk);
    vec3 horizon=mix(vec3(.431,.431,.491),vec3(.081,.149,.255),dusk);
    vec3 col=mix(zenith,horizon,exp(-5.25*height));
    col+=warm*(.17*pow(dotSun,7.)+.37*pow(dotSun,16.)+.71*pow(dotSun,140.)+2.*pow(dotSun,1400.));
    col+=warm*7.*smoothstep(.99971,.9998,dotSun);
    return col;
  }`;
const skyShader=air+`
  void main(){
    vec3 v=normalize(world-cameraPosition);
    vec3 colour=sky(v);
    if(v.y>.006) {
      vec2 at=v.xz/max(.05,v.y+.06);
      at*=vec2(.88,1.51);at.x+=time*.005;
      float n=cloud(at+vec2(.63,-.41)*cloud(at*2.8));
      float sunward=pow(max(0.,dot(v,sun)),4.);
      vec3 shade=mix(vec3(.105,.119,.154),vec3(.034,.06,.113),dusk);
      vec3 silver=mix(vec3(.7,.6,.54),vec3(.14,.17,.26),dusk);
      vec3 edge=mix(silver,vec3(1.5,.415,.157),sunward*(1.-.77*dusk));
      float opacity=smoothstep(.49,.89,n)*smoothstep(.02,.17,v.y);
      colour=mix(colour,mix(edge,shade,smoothstep(.56,.88,n)),opacity*.71);
      // A high bank of fine cirrus catches the last of the sun.
      float wisps=cloud(at*vec2(2.21,5.86)+vec2(1.63,-.014*time));
      colour+=mix(vec3(.139,.077,.057),vec3(.02,.032,.039),dusk)*smoothstep(.54,.95,wisps);
      float moon=dot(v,normalize(vec3(.856,.395,1.)));
      colour+=vec3(1.2,1.6,1.8)*smoothstep(.99976,.99981,moon)*(.41+dusk)*(.95-.69*opacity);
      colour+=vec3(.082,.117,.141)*exp((moon-1.)*178.);
    }
    gl_FragColor=vec4(colour,1.);
  }`;
const seaShader=air+`
  float chop(vec2 p) {
    return field(p*vec2(1.6,8.2)+time*.6)*.46+field(p*vec2(2.,2.9)-time*.49)*.34+
           field(p*vec2(3.7,19.7)+time*1.33)*.16;
  }
  void main(){
    vec3 v=normalize(world-cameraPosition);
    vec2 p=world.xz;
    float d=length(world.xz-cameraPosition.xz);
    float f=chop(p);
    vec2 gradient=vec2(chop(p+vec2(.06,0))-f,chop(p+vec2(0,.039))-f);
    vec3 n=normalize(vec3(gradient.x,.88,gradient.y));
    vec3 h=reflect(v,n);
    float fresnel=.21+.78*pow(1.-abs(dot(v,n)),4.);
    vec3 water=mix(vec3(.013,.106,.131),vec3(.005,.022,.059),dusk);
    vec3 col=mix(water,sky(h)*vec3(.38,.57,.77),fresnel);
    float spark=pow(max(dot(h,sun),0.),286.);
    col+=vec3(2.,.98,.33)*spark*(1.-dusk);
    float lamps=pow(max(0.,sin(h.x*27.+h.z*41.+.68)),22.)*smoothstep(-.08,.25,h.y);
    col+=vec3(.97,.38,.12)*lamps*(.37+.55*dusk)*smoothstep(.35,.65,f);
    col=mix(col,vec3(.28,.28,.34)*(1.-.68*dusk),smoothstep(19.,83.,d));
    gl_FragColor=vec4(col,1.);
  }`;

const pierShader=air+`
  void main(){
    vec2 p=world.xz;
    vec3 v=normalize(world-cameraPosition);
    float grain=field(p*vec2(5.,176.))*.38+field(p*vec2(2.,63.))*.31+field(p*vec2(3.,33.))*.31;
    vec2 uv=p*vec2(.56,4.2);
    float tile=hash21(floor(uv));
    vec2 edge=.5-abs(fract(uv)-.5);
    float seam=smoothstep(.001,.003,edge.x)*smoothstep(.006,.019,edge.y);
    float nail=1.-smoothstep(.007,.011,length(vec2(abs(edge.x*1.79-.062),edge.y*.238-.043)));
    float wet=smoothstep(.33,.76,field(p*vec2(1.,2.8))+.34*grain-.19);
    vec3 base=mix(vec3(.035,.05,.066),vec3(.113,.126,.142),tile*.4+.69*grain);
    float stripe=1.-smoothstep(.021,.024,abs(abs(p.x)-1.37));
    stripe+=1.-smoothstep(.004,.007,abs(abs(p.x)-1.43));
    base=mix(base,vec3(.73,.369,.081),stripe*min(1.,grain*1.5));
    base=mix(base,vec3(.014,.023,.033),nail);
    vec3 h=reflect(v,normalize(vec3(.03*grain-.015,1.,.063*grain-.031)));
    float l=pow(max(0.,dot(h,sun)),13.);
    vec3 colour=base*(1.-.72*dusk);
    colour+=wet*(sky(h)*vec3(.13,.21,.28)+l*vec3(.27,.11,.04));
    colour=mix(colour,vec3(.01,.019,.027),.78*(1.-seam));
    gl_FragColor=vec4(colour,1.);
  }`;

// Render a lens aperture into the background only. The large near-white
// disks on out-of-focus harbour lights come from their actual HDR levels.
function optics(target) {
  const uniforms={plate:{value:target.texture},radius:{value:new T.Vector2()},beacon:{value:new T.Vector4()}};
  const mat=new T.ShaderMaterial({depthWrite:false,depthTest:false,uniforms,
    vertexShader:`varying vec2 at;
      void main(){at=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D plate;
      uniform vec2 radius;
      uniform vec4 beacon;
      void main() {
        float h=float(textureSize(plate,0).y);
        float kernel=max(0.,log2(max(1.,h*radius.y*.39)));
        vec3 col=textureLod(plate,at,kernel).rgb;
        float weight=1.;
        vec2 v=vec2(1.,0.);
        for(int i=0;i<18;i++){
          float r=sqrt((float(i)+.5)/18.);
          vec3 c=textureLod(plate,at+radius*v*r,kernel).rgb;
          float w=.95+.3*r+min(2.4,dot(c,vec3(.17,.41,.13)));
          col+=c*w;weight+=w;
          v=mat2(-.7374,.6755,-.6755,-.7374)*v;
        }
        col/=weight;
        // Accumulate radiance from a pair of successively wider cones.
        float spread=max(1.,log2(.022*h));
        vec3 glow=textureLod(plate,at,spread).rgb;
        vec3 veil=textureLod(plate,at,spread+1.38).rgb;
        col+=max(glow-.172,vec3(0.))*.23+max(veil-.102,vec3(0.))*.16;
        // A thin glancing reflection follows the real position of the lens.
        vec2 offset=(at-beacon.xy)*vec2(beacon.w,1.);
        vec2 flare=offset*vec2(4.9,74.);
        col+=vec3(.25,.73,.69)*beacon.z*(.61*exp(-dot(flare,flare))+.19*exp(-53.*dot(offset,offset)));
        vec2 d=at-.5;
        col*=1.-.68*dot(d,d);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  quad.frustumCulled=false; quad.renderOrder=-10;
  return quad;
}

export function quay(renderer,stage) {
  const scene=new T.Scene();
  const random=(()=>{let seed=123467;return ()=>(seed=Math.imul(seed,16807)>>>0)/4294967296})();
  const target=new T.WebGLRenderTarget(1,1,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const lens=optics(target);
  stage.add(lens);
  const uniforms={time:{value:0},sun:{value:new T.Vector3(-.68,.119,-1).normalize()},dusk:{value:.1}};
  const newMat=(fragmentShader,side=T.FrontSide)=>new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader,side});
  const sky=new T.Mesh(new T.SphereGeometry(138,36,20),newMat(skyShader,T.BackSide));
  scene.add(sky);
  for(const [w,h,y,shader] of [[158,158,-1.18,seaShader],[3.36,32,0,pierShader]]){
    const surface=new T.Mesh(new T.PlaneGeometry(w,h),newMat(shader));
    surface.rotation.x=-Math.PI/2;surface.position.y=y;
    scene.add(surface);
  }
  const fog=scene.fog=new T.FogExp2(0x968996,.031);
  const hemi=new T.HemisphereLight(0xa5d1ff,0x7d7182,.87);
  const sun=new T.DirectionalLight(0xffbd7c,1.35);
  sun.position.copy(uniforms.sun.value);
  scene.add(hemi,sun);
  const solids=[],beacons=[];
  const box=(x,y,z,w,h,d,c)=>solids.push([x,y,z,w,h,d,c]);
  const lamp=(x,y,z,w,h,d,c,power=3)=>beacons.push([x,y,z,w,h,d,c,null,power]);
  const colorA=0xffb452, colorB=0x69efff, signal=0xff6044;
  const steel=0x26394b, salt=0x76808c, amber=0xbc6a30;
  function beam(a,b,w,c=steel){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),v=end.clone().sub(start);
    const center=start.lerp(end,.5);
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());
    solids.push([...center.toArray(),w,v.length(),w,c,q]);
  }
  for (const side of [-1,1]){
    box(1.656*side,-.075,0,.097,.245,31.9,steel);
    for(let j=-5;j<=5;j++){
      const z=j*2.9+.3;
      box(1.61*side,.222,z,.166,.45,.192,steel);
      box(1.61*side,.42,z,.178,.087,.204,salt);
      lamp(1.61*side,.438,z,.18,.042,.213,side===1?colorA:colorB,1.54);
      if(j<5) for(let k=0;k<8;k++){
        const pt=u=>[1.61*side,.333-.118*Math.sin(u*Math.PI),z+u*2.9];
        beam(pt(k/8),pt((k+1)/8),.019);
      }
    }
    for(let j=-4;j<=4;j++) {
      if(Math.abs(j)<=1)continue;
      const z=3.3*j;
      box(1.63*side,1.,z,.063,2.,.063,steel);
      box(1.63*side,.22,z,.11,.44,.11,steel);
      box(1.63*side,1.925,z,.104,.13,.104,salt);
      box(1.63*side,2.104,z,.168,.046,.168,steel);
      lamp(1.63*side,2.027,z,.119,.108,.119,colorA,4.4);
    }
  }
  // Islands of habitation behind the ferry terminal.
  for(let i=0;i<159;i++){
    const angle=i*2.399963,dist=24+random()*34;
    const x=Math.cos(angle)*dist,z=Math.sin(angle)*dist;
    const w=1.6+random()*3.1;
    const h=1.55+random()**3*(Math.abs(angle%6.283-1.)<.31?3.:8.7);
    box(x,h*.5-1.13,z,w,h,3.3,random()>.5?0x405569:0x455368);
    if(random()>.39)box(x,h-1.01,z,w*.58,.37,2.,steel);
    if(i%3===0)box(x+w*.19,h-.86,z-.21,.48,.79,.67,0x425572);
    if(random()>.67){
      box(x,h-.22,z,.11,2.35,.11,steel);lamp(x,h+.95,z,.11,.19,.11,signal);
    }
    const sign=z>0?-1:1;
    const colour=random()<.75?colorA:colorB;
    const cols=Math.floor(w/.59);
    for(let row=0;row<Math.floor((h-.54)/.71);row++){
      for(let col=0;col<cols;col++){
        if(random()<.69)continue;
        lamp(x-.5*w+(col+.56)*w/cols,row*.71-.25,z+1.67*sign,.271,.132,.052,
          colour,.42+random()*1.94);
      }
      if(random()<.5)lamp(x-Math.sign(x)*(.5*w+.027),row*.71-.25,z-.2,.064,.097,1.37,
        colour,.45+random()*1.1);
    }
  }
  // Cable-stayed cargo crane. A line of ships crosses the outer harbour.
  for(const [x,z,s] of [[-11,-17,1.],[-15,-15,.76],[12,-23,.8],[20,4,1.1],[-14,16,.96]]){
    box(x,-.68,z,7*s,1.4,3.82,steel);
    for(const side of [-1,1]){
      beam([x+1.6*s*side,0,z],[x+.49*s*side,5.67*s,z],.33*s,steel);
      beam([x+1.6*s*side,0,z-1.44],[x+.49*s*side,5.67*s,z],.3*s,salt);
    }
    box(x,5.41*s,z,4.57*s,.61,1.96,steel);
    box(x,6.9*s,z,.298,3.64*s,.32,salt);
    box(x+.7,5.96*s,z,.94,.83,1.12,amber);
    lamp(x+.7,6.1*s,z+.59,.67,.18,.069,colorA,2.45);
    beam([x-3.4*s,6*s,z],[x+7.1*s,7.55*s,z],.27*s,amber);
    beam([x,8.75*s,z],[x+6.99*s,7.55*s,z],.05*s);
    beam([x,8.75*s,z],[x-3.4*s,6*s,z],.06*s);
    beam([x+5.82*s,3.8*s,z],[x+5.82*s,7.44*s,z],.048*s);
    for(const side of [-1,1]){
      beam([x+5.51*s,3.93*s,z+side*.39*s],[x+5.52*s,7.36*s,z],.028*s);
      beam([x-2.3*s,5.88*s,z+.91*s*side],[x-.2*s,8.32*s,z],.062*s);
    }
    for(let i=0;i<10;i++){
      const a=i*1.05-3.4,y=5.99+.15*(a+3.4);
      beam([x+a*s,y*s,z],[x+(a+.51)*s,(y+.43)*s,z],.06*s,amber);
      beam([x+(a+.51)*s,(y+.43)*s,z],[x+(a+1.05)*s,(y+.158)*s,z],.06*s,amber);
    }
    beam([x-3.4*s,6.33*s,z],[x+7.1*s,7.95*s,z],.064*s,amber);
    box(x+5.63*s,3.88*s,z,.72*s,.26*s,.84*s,steel);
    for(let i=0;i<9;i++){
      const u=i%3, v=Math.floor(i/3);
      box(x+(u*1.53-1.9)*s,(v*.58+.12)*s,z+1.83*s,1.49*s,.54*s,.76*s,
        [0x764830,0x795b36,0x364952,0x443539][i%4]);
    }
    lamp(x,8.74*s,z,.123,.183,.123,signal,6);
  }
  // Tapered lighthouse at the bearing which the observer indicates.
  const tower=new T.Group();
  tower.position.set(9.25,-1.,15.1);
  for(const [a,b,y,h,col] of [[1.72,1.96,.56,1.4,steel],[.73,1.11,2.46,2.64,0xf4e3bb],
    [.652,.735,4.08,.62,0xbe542e],[.54,.66,4.765,.78,0xe6dfc6],
    [.96,.62,5.15,.24,steel],[.99,.99,5.283,.079,salt],[.52,.52,5.684,.72,0x1b3752],
    [.71,.768,6.18,.08,steel],[.077,.71,6.402,.418,0x824734]]){
    const m=new T.Mesh(new T.CylinderGeometry(a,b,h,24),new T.MeshLambertMaterial({color:col}));
    m.position.y=y;tower.add(m);
  }
  const lensLight=new T.Mesh(new T.CylinderGeometry(.526,.526,.512,25),new T.MeshBasicMaterial({color:0x97fff5,fog:false}));
  lensLight.position.y=5.91;
  tower.add(lensLight);scene.add(tower);
  const post=(i,r,y)=>[9.25+r*Math.sin(i*Math.PI/10),y-1.,15.1+r*Math.cos(i*Math.PI/10)];
  for(let i=0;i<20;i++){
    if(!(i%2))beam(post(i,.547,5.59),post(i,.547,6.19),.046);
    beam(post(i,.914,5.3),post(i,.914,5.669),.026);
    beam(post(i,.924,5.655),post(i+1,.924,5.655),.036);
    beam(post(i,.924,5.452),post(i+1,.924,5.452),.023);
    if(i%4===0)beam(post(i,.562,4.84),post(i,.901,5.165),.073);
  }
  beam(post(0,0,6.5),post(0,0,7.24),.039);
  lamp(9.25,6.243,15.1,.089,.112,.089,signal,7.4);
  for(const [y,z] of [[3.65,14.545],[2.15,14.381],[1.06,14.132]]){
    box(8.895,y,z,.25,.413,.22,steel);
    lamp(8.889,y,z-.146,.141,.29,.028,colorA,1.54);
  }
  // Low guard rails along the breakwater give the lantern a base at low tide.
  for(let i=0;i<14;i++){
    box(6.98+i*.49,-.701,14.11+Math.sin(i)*.23,.78,1.11+.17*Math.sin(i*.49),.84,steel);
  }
  // Use two draws for the shoreline, cables and all lamps.
  for(const [list,material] of [[solids,new T.MeshLambertMaterial()],[beacons,new T.MeshBasicMaterial()]]){
    const layer=new T.InstancedMesh(new T.BoxGeometry(),material,list.length);
    const transform=new T.Object3D();
    list.forEach(([x,y,z,a,b,c,tint,q,energy=1],i)=>{
      transform.position.set(x,y,z); transform.scale.set(a,b,c);
      transform.quaternion.identity();if(q)transform.quaternion.copy(q);
      transform.updateMatrix();
      layer.setMatrixAt(i,transform.matrix);
      layer.setColorAt(i,new T.Color(tint).multiplyScalar(energy));
    });
    scene.add(layer);
  }
  const resolution=new T.Vector2();
  const dawn=new T.Color(0xc2a1a0),night=new T.Color(0x425e82),pulse=new T.Color(0x80eadc);
  const point=new T.Vector3();
  return (camera,time,span,level,flash) => {
    const size=renderer.getDrawingBufferSize(resolution);
    const w=Math.round(Math.min(1200,size.x*.7)),h=Math.round(w*size.y/size.x);
    if(w!==target.width || h!==target.height)target.setSize(Math.max(1,w),Math.max(1,h));
    uniforms.time.value=time; uniforms.dusk.value=level;
    hemi.intensity=.98-.51*level;
    sun.intensity=1.78-1.44*level;
    fog.color.copy(dawn).lerp(night,level);
    lensLight.material.color.copy(pulse).multiplyScalar(.57+8.2*flash);
    lensLight.getWorldPosition(point).project(camera);
    lens.material.uniforms.beacon.value.set(point.x*.5+.5,point.y*.5+.5,
      point.z<1.&&point.z>0.?.054+flash:0.,camera.aspect);
    const radius=.0011+.0102*(1.-T.MathUtils.smoothstep(span,.31,1.66));
    lens.material.uniforms.radius.value.set(radius/camera.aspect,radius);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
  };
}
