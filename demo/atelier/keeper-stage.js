import * as T from 'three';
import {GLTFLoader} from './vendor/examples/jsm/loaders/GLTFLoader.js';
import {softBoxes,contactShadow} from './stage.js';
import {loadPhysics,simulation} from './physics.js';
import {dressMaterial} from './surfaces.js?v=3';
import {quay} from './quay.js';
import {encounter} from './encounter.js';

const {lerp,smoothstep,clamp}=T.MathUtils;
const ease=(a,b,t)=>smoothstep(t,a,b);
const pulse=(t,m,w)=>Math.exp(-((t-m)**2)/(w*w));

function shot(t){
  // First see the turn and footsteps. Cut along the eyeline to the harbour
  // when she points, then return to her face as the beacon answers.
  const l=(a,b,x,y)=>lerp(x,y,ease(a,b,t));
  if(t<2.04)return {yaw:l(0,2.03,.81,.093),pitch:.119,span:l(0,1.86,.684,.425),bias:-.07,shift:-.105};
  if(t<3.89)return {yaw:l(2.,3.95,-.62,.126),pitch:l(2.,3.95,.174,.103),span:l(2.04,3.9,2.12,1.805),body:true,shift:l(2.,3.89,-.085,.015)};
  if(t<5.16)return {yaw:l(3.81,5.4,.32,.132),pitch:.222,span:l(3.87,5.17,.659,.554),bias:-.08,shift:-.108};
  if(t<6.02 || (t>=7.42 && t<8.095)){
    const k=t<6.02?ease(5.16,6.02,t):ease(7.42,8.095,t);
    return {yaw:-Math.PI+.44-.106*k,pitch:-.19,span:.867+.115*k,bias:.079,shift:.154,reverse:true};
  }
  if(t<7.42)return {yaw:l(6.02,7.42,.156,.028),pitch:.249,span:l(6.,7.42,.449,.355),bias:-.025,shift:-.042};
  if(t<10.23)return {yaw:l(8.095,10.23,.813,.464),pitch:.15,span:l(8.,10.34,.875,.67),bias:-.016,shift:-.11};
  return {yaw:l(10.21,11.8,.214,.067),pitch:.208,span:l(10.23,11.8,.486,.368),bias:-.03,shift:.032};
}

export const coats=['#ef9b2a','#d75043','#3696b3','#95b89e','#e8dccc'];
export const hairColors=['#754531','#3c2925','#201c22','#a26342','#653829'];

function palette(source) {
  const initial=source.map,texture=new Map([[0,initial]]);
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const image=initial.image;
  canvas.width=image.width;canvas.height=image.height;
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,image.width,image.height).data;
  const output=ctx.createImageData(image.width,image.height);
  const channels=i=>[1,3,5].map(k=>parseInt(coats[i].slice(k,k+2),16));
  const base=channels(0);
  return {
    set(index){
      if(!texture.has(index)){
        const rgb=channels(index),d=output.data;
        for(let i=0;i<d.length;i+=4){
          const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
          const mask=ease(18,84,r-b)*ease(6,69,g-b)*ease(84,142,r);
          const light=(.35*r+.58*g+.07*b)/(.35*base[0]+.58*base[1]+.07*base[2]);
          for(let j=0;j<3;j++)d[i+j]=lerp(pixels[i+j],rgb[j]*light,mask);
          d[i+3]=255;
        }
        const copy=document.createElement('canvas');
        copy.width=canvas.width;copy.height=canvas.height;
        copy.getContext('2d').putImageData(output,0,0);
        const map=new T.CanvasTexture(copy);
        map.colorSpace=T.SRGBColorSpace; map.flipY=false;map.anisotropy=4;
        texture.set(index,map);
      }
      source.map=texture.get(index);
      return source.map;
    }
  };
}

function retouch(actor) {
  const muscles=new Float32Array(4);
  actor.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const m=mesh.material;
    dressMaterial(m,muscles);
    if(m.map)m.map.anisotropy=4;
    if(m.name.startsWith('browInk')||m.name==='lashes'){
      Object.assign(m,{transparent:true,depthWrite:false,alphaTest:.037,forceSinglePass:true});
      if(m.name==='lashes')m.opacity=.765;
    }
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.castShadow=!m.transparent && m.name!=='pilot';
  });
  return muscles;
}

const V=new T.Vector3();
function lampFlare(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const c=canvas.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);
  [[0,'#fcffff'],[.11,'#b9fff9b1'],[.27,'#94ffeb68'],[.56,'#59ffdb16'],[1,'#49e6ef00']]
    .forEach(([i,col])=>g.addColorStop(i,col));
  c.fillStyle=g;c.fillRect(0,0,96,96);
  const glow=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),transparent:true,
    depthTest:true,depthWrite:false,blending:T.AdditiveBlending}));
  glow.scale.setScalar(.168);
  return glow;
}

async function modelData(onprogress){
  const r=await fetch('./akari.glb?v=3');
  if(!r.ok)throw new Error('モデル '+r.status);
  const total=Number(r.headers.get('content-length'));
  if(!r.body||!total)return r.arrayBuffer();
  const input=r.body.getReader(),chunks=[];
  let loaded=0;
  for(;;){
    const {done,value}=await input.read();
    if(done)break;
    chunks.push(value);loaded+=value.length;
    onprogress(Math.min(.91,loaded/total*.91));
  }
  return new Blob(chunks).arrayBuffer();
}

export async function startKeeper(canvas,onprogress=()=>{}) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.toneMapping=T.NeutralToneMapping;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const [data,physics]=await Promise.all([modelData(onprogress),loadPhysics('akari-physics.bytes').catch(error=>{console.warn(error);return null})]);
  const gltf=await new GLTFLoader().parseAsync(data,'./');
  const actor=gltf.scene, clip=gltf.animations[0];
  const {cues,chapters,fps}=clip.userData;
  const muscles=retouch(actor);
  const visit=encounter(actor,clip);
  const mixer=new T.AnimationMixer(actor),action=mixer.clipAction(clip).play();
  action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;
  const camera=new T.PerspectiveCamera(27,1,.025,177);
  const scene=new T.Scene();
  scene.environment=softBoxes();scene.environmentIntensity=.28;
  const background=quay(renderer,scene);
  const small=matchMedia('(pointer: coarse)').matches;
  const key=new T.DirectionalLight(0xffdab9,2.12),fill=new T.DirectionalLight(0xb7deff,.67),rim=new T.DirectionalLight(0xffb975,4.6);
  const bounce=new T.HemisphereLight(0xc3dcff,0xf7aa90,.6);
  scene.add(actor,key,key.target,fill,fill.target,rim,rim.target,bounce);
  key.castShadow=true;
  key.shadow.normalBias=.00112;key.shadow.bias=-.00016;
  key.shadow.radius=small?1.85:3.6;
  key.shadow.mapSize.setScalar(small?1024:2048);
  Object.assign(key.shadow.camera,{near:1.,far:6.4});
  const floor=new T.Mesh(new T.PlaneGeometry(3.35,30),new T.ShadowMaterial({opacity:.44,color:0x070c1a}));
  floor.receiveShadow=true;floor.rotation.x=-Math.PI/2;
  scene.add(floor);
  const get=name=>actor.getObjectByName(name);
  const root=get('Root'),head=get('Head'),torso=get('UpperChest'),portrait=get('portrait');
  const hair=get('style_1'),coat=get('outfit_0'),signal=get('pilot');
  const controls=palette(coat.material);
  const glint=lampFlare();
  torso.add(glint);
  const feet=['LeftFoot','RightFoot'].map(name=>{
    const disc=contactShadow();
    disc.scale.set(.244,1,.493);scene.add(disc);
    return [get(name),disc];
  });
  const dynamics=simulation(physics,actor,[key,fill,rim],[{id:'style'},{id:'outfit'}],()=>{},{dynamic:true,renderer});
  const target=new T.Vector3(),eye=new T.Vector3(),right=new T.Vector3(),pivot=new T.Vector3();
  const lamp=new T.PointLight(0x50ffeb,0,.35,2);
  scene.add(lamp);
  const options={angle:'film',yaw:0,pitch:0,zoom:1,dusk:.28,coat:0,hair:0,wind:1,overlay:true};
  const here=new T.Vector3();
  const weight=(m,name)=>m.morphTargetInfluences[m.morphTargetDictionary[name]]||0;
  const hairKeys=hair.morphTargetDictionary,baseHair=hair.morphTargetInfluences;
  let sampleX=0,sampleZ=0;
  function pose(t,dt=0) {
    visit.clear();
    baseHair[hairKeys.swayX]=sampleX;
    baseHair[hairKeys.swayZ]=sampleZ;
    action.paused=false;action.time=clamp(t,0,clip.duration-.00001);
    mixer.update(0);
    sampleX=baseHair[hairKeys.swayX];
    sampleZ=baseHair[hairKeys.swayZ];
    let reply=0;
    if(visit.active){
      const sight=V.copy(camera.position).sub(eye);
      const bearing=Math.atan2(sight.x,sight.z),pitch=Math.atan2(sight.y,Math.hypot(sight.x,sight.z));
      reply=visit.apply(dt,bearing,pitch);
    }
    actor.updateMatrixWorld(true);
    muscles[0]=Math.max(weight(portrait,'browInL'),weight(portrait,'browInR'));
    muscles[1]=Math.max(weight(portrait,'browLowL'),weight(portrait,'browLowR'));
    muscles[2]=weight(portrait,'cornerR');
    muscles[3]=weight(portrait,'cornerL');
    for(const [foot,shadow] of feet){
      foot.getWorldPosition(V);
      shadow.position.set(V.x,.001,V.z+.046);
      shadow.material.opacity=clamp(1.08-5.4*(V.y-.079),.11,1.);
      shadow.rotation.z=foot.rotation.y;
    }
    const flash=Math.max(reply,pulse(t,5.64,.17),pulse(t,7.79,.194),pulse(t,8.13,.128),
                         pulse(t,9.36,.175),pulse(t,9.73,.16),pulse(t,10.94,.38));
    signal.material.emissiveIntensity=.65+flash*3.4;
    glint.position.set(.091,-.052,.136);
    glint.material.opacity=.39+.56*flash;
    glint.getWorldPosition(lamp.position);
    lamp.position.z+=.042;
    lamp.intensity=.00061+flash*.006;
    return flash;
  }
  pose(0);
  dynamics.sync([1,0]);
  const warm=new T.Color(0xffdfbb),blue=new T.Color(0xadcbff),haze=new T.Color(0xffae63),frost=new T.Color(0x68cfff);
  const duration=Math.round(clip.duration*fps)/fps;
  function optics(t,flash){
    const {angle,zoom,yaw,pitch,dusk}=options;
    const aspect=camera.aspect;
    const shotData=angle==='film'?(visit.active?visit.view():shot(t)):{
      face:{span:.364,bias:-.026,yaw:0,pitch:.105},
      bust:{span:.83,bias:-.174,yaw:0,pitch:.117},
      body:{span:1.78,body:true,yaw:0,pitch:.093}
    }[angle];
    const s=shotData;
    const wide=ease(.52,1.58,aspect);
    const bearing=s.reverse?lerp(-Math.PI+.544,s.yaw,wide):s.yaw;
    const direction=bearing+yaw,elevation=clamp(s.pitch+pitch,-.63,.81);
    const greeting=angle==='film'&&(visit.active||t>=8.095&&t<10.23);
    const portrait=s.body ? .62 : s.reverse ? .84 : greeting ? .78 : .72;
    const span=Math.max(s.span,s.span*portrait/aspect)*zoom;
    const distance=.5*span/Math.tan(camera.fov*Math.PI/360);
    root.getWorldPosition(here);
    eye.set(0,.058,.062).applyMatrix4(head.matrixWorld);
    if(s.body)target.set(here.x,.711,here.z+.036);
    else target.copy(eye).add(V.set(0,s.bias,0));
    if(options.overlay)target.y-=(.002+.037*wide)*span;
    right.set(Math.cos(direction),0,-Math.sin(direction));
    const shift=s.reverse ? lerp(.084,s.shift,wide) : lerp(greeting?-.043:0,s.shift||0,wide);
    target.addScaledVector(right,-shift*span);
    camera.position.set(Math.sin(direction)*Math.cos(elevation),Math.sin(elevation),
                       Math.cos(direction)*Math.cos(elevation)).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    const range=Math.min(1.12,Math.max(.42,span*.72));
    pivot.copy(s.body?target:eye);
    key.target.position.copy(pivot);fill.target.position.copy(pivot);rim.target.position.copy(pivot);
    key.position.copy(pivot).add(V.set(-1.77,1.88,2.43));
    fill.position.copy(pivot).add(V.set(1.67,.02,1.66));
    rim.position.copy(pivot).add(V.set(1.48,.62,-1.93));
    Object.assign(key.shadow.camera,{left:-range,right:range,top:range,bottom:-range});
    key.shadow.camera.updateProjectionMatrix();
    key.color.copy(warm).lerp(blue,dusk);key.intensity=2.44-.98*dusk;
    rim.color.copy(haze).lerp(frost,dusk*dusk);rim.intensity=4.94-.37*dusk;
    fill.intensity=.56+.24*dusk+flash*.32; bounce.intensity=.66-.25*dusk;
    background(camera,t,s.reverse?.94:span,dusk,flash);
  }
  let previous=-1,clock=0;
  function draw(t,dt=0,reset=false){
    t=clamp(t,0,duration);
    const discontinuous=reset||previous<0||t<previous||Math.abs(t-previous)>.147;
    const flash=pose(t,dt);
    const wind=options.wind;
    if(discontinuous)dynamics.reset();
    const force=Math.min(.05,Math.max(dt,0));
    clock+=force;
    const windTime=visit.active?visit.age:t;
    const wave=.17*Math.sin(4.1*windTime)+.124*Math.sin(7.04*windTime+.42);
    const sx=weight(hair,'swayX')+(wind-1.)*wave+(visit.active ? .34*wave : 0);
    const sz=weight(hair,'swayZ')+(wind-1.)*.16*Math.sin(3.4*windTime-.47);
    hair.morphTargetInfluences[hair.morphTargetDictionary.swayX]=sx;
    hair.morphTargetInfluences[hair.morphTargetDictionary.swayZ]=sz;
    dynamics.frame(force,[sx,sz],[wind*(.42+.37*Math.sin(2.1*t)+.24*Math.sin(clock*5.1)),wind*.21*Math.cos(2.*t)]);
    optics(windTime,flash);
    renderer.render(scene,camera);
    previous=t;
    return cues.find(c=>c.start<=t&&c.end>t)?.text||'';
  }
  function resize(w,h,scale=1){
    renderer.setPixelRatio(scale);
    renderer.setSize(w,h,false);
    camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();
  }
  function paletteIndex(coatIndex,hairIndex){
    options.coat=coatIndex;options.hair=hairIndex;
    const texture=controls.set(coatIndex);
    if(get('Drape'))get('Drape').material.map=texture;
    hair.material.color.set(hairColors[hairIndex]);
  }
  paletteIndex(0,0);
  return {draw,resize,options,dynamics,chapters,cues,fps,duration,paletteIndex,visit,
          canvas,data,actor,renderer,camera,coat,hair};
}
