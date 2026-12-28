// The approach is from the authored take. Keep the boots planted from
// 4.4 seconds on and borrow only the right arm, hand and fingers to wave.
import * as T from 'three';
const {clamp,lerp,degToRad:rad,smoothstep}=T.MathUtils;
const ease=(a,b,t)=>smoothstep(t,a,b);
const bell=(u,c,w)=>Math.exp(-(((u-c)/w)**2));

export function encounter(actor,clip){
  const get=n=>actor.getObjectByName(n);
  const head=get('Head'),neck=get('Neck'),chest=get('Chest'),spine=get('Spine');
  const arm=clip.tracks.filter(k=>/^Right(Clavicle|UpperArm|LowerArm|Hand|Prop|Thumb|Index|Middle|Ring|Little)\d?\.quaternion$/.test(k.name))
    .map(k=>({bone:get(k.name.split('.')[0]),curve:k.createInterpolant()}));
  const bones=[spine,chest,neck,head,...arm.map(k=>k.bone)];
  const rest=bones.map(()=>new T.Quaternion());
  const faces=['portrait','brows_0','lashes','iris_0','dentition','tongue'].map(get);
  const weights=faces.map(m=>new Float64Array(m.morphTargetInfluences.length));
  const keys=new Map();
  for(const m of faces){
    for(const [key,i] of Object.entries(m.morphTargetDictionary)){
      if(!keys.has(key))keys.set(key,[]);
      keys.get(key).push([m.morphTargetInfluences,i]);
    }
  }
  const shape=(key,v,w)=>{
    for(const [values,k] of keys.get(key))values[k]=lerp(values[k],clamp(v,0,1),w);
  };
  const q=new T.Quaternion(),orientation=new T.Quaternion(),euler=new T.Euler(0,0,0,'YXZ');
  const aim=new T.Vector3(),local=new T.Vector3();
  const offset=(bone,x,y,z)=>bone.quaternion.multiply(q.setFromEuler(euler.set(rad(x),rad(y),rad(z))));
  let live=false,applied=false,age=0,lastWave=0,tap=-20,until=0,x=0,y=0;
  let turn=0,lift=0,dx=0,dy=0,blink=-1,nextBlink=5.82;
  function clear(){
    if(!applied)return;
    // AnimationMixer caches its previous sample. Restore it before
    // re-sampling the same time so breathing and gestures never accumulate.
    for(let i=0;i<bones.length;i++)bones[i].quaternion.copy(rest[i]);
    for(let i=0;i<faces.length;i++){
      const a=faces[i].morphTargetInfluences;
      for(let j=0;j<a.length;j++)a[j]=weights[i][j];
    }
    applied=false;
  }
  function start(skip=false){
    clear();
    age=skip?4.4:0;
    live=true;lastWave=4.4;tap=-20;until=0;
    dx=dy=turn=lift=x=y=0;
    blink=-1;nextBlink=5.82;
  }
  function stop(){clear();live=false}
  function wave(){
    if(live && age>=lastWave+3.61){lastWave=age;tap=age;return true}
    return false;
  }
  function point(u,v,nod=false){
    if(!live)return;
    x=clamp(u,-1,1);y=clamp(v,-1,1);
    until=age+2.35;
    if(nod&&age>4&&age>tap+.67)tap=age;
  }
  function tick(dt){age+=clamp(dt,0,.1);return Math.min(4.4,age)}
  function apply(dt,yaw,pitch=rad(7)){
    if(!live || age<=2.9)return 0;
    for(let i=0;i<bones.length;i++)rest[i].copy(bones[i].quaternion);
    for(let i=0;i<faces.length;i++)weights[i].set(faces[i].morphTargetInfluences);
    applied=true;
    const follow=ease(2.92,4.39,age),s=age-lastWave;
    const wave=ease(0,.42,s)*(1-ease(3.08,3.61,s)),breath=Math.sin(age*3.31)+.31*Math.sin(age*6.37);
    const reply=age-tap,nod=7.1*bell(reply,.24,.127)-3.2*bell(reply,.5,.18);
    const attention=1-ease(until,until+1.21,age),lookX=x*attention,lookY=y*attention;
    // The WebGL camera faces -Z. Positive world X is the screen's right.
    const yawAim=T.MathUtils.radToDeg(Math.atan2(Math.sin(yaw),Math.cos(yaw)))+35*lookX;
    const pitchAim=T.MathUtils.radToDeg(pitch)+21*lookY;
    const focus=1-ease(68,102,Math.abs(yawAim));
    const alpha=f=>1-Math.exp(-dt*f);
    turn=lerp(turn,focus*clamp(yawAim*.77,-47,47),alpha(7.56));
    lift=lerp(lift,focus*clamp(pitchAim*.73,-17,22),alpha(7.07));
    const tilt=Math.sin(.98*age)*2.9+lookX*3.32+2*bell(reply,.59,.39);
    if(wave>0)for(const {bone,curve} of arm)
      bone.quaternion.slerp(q.fromArray(curve.evaluate(7.16+s)),wave);
    offset(spine,breath*.51*follow,turn*.16*follow,follow*Math.cos(1.61*age)*.8);
    offset(chest,follow*(.74*breath+nod*.21),turn*.19*follow,tilt*follow*.22);
    offset(neck,(nod-lift)*.33*follow,turn*.25*follow,tilt*follow*.32);
    neck.updateWorldMatrix(true,false);
    neck.getWorldQuaternion(q).invert();
    orientation.setFromEuler(euler.set(rad(-lift+nod-.46*breath),rad(turn+Math.sin(age*1.7)*.75),rad(tilt)));
    head.quaternion.slerp(q.multiply(orientation),follow);

    // Eyes lead the slower neck. Small secondary saccades come to rest
    // around the same target instead of following a common sine wave.
    const ty=rad(yawAim*focus),tp=rad(pitchAim*focus);
    aim.set(Math.sin(ty)*Math.cos(tp),Math.sin(tp),Math.cos(ty)*Math.cos(tp));
    local.copy(aim).applyQuaternion(orientation.invert());
    dx=lerp(dx,clamp(Math.atan2(local.x,local.z)/rad(17),-1,1),alpha(38));
    dy=lerp(dy,clamp(Math.atan2(local.y,Math.hypot(local.x,local.z))/rad(11),-1,1),alpha(33));
    const dart=.041*Math.tanh(4*Math.sin(2.12*age))+.012*Math.sin(33*age);
    shape('lookLeft',dx+dart,follow);shape('lookRight',-dx-dart,follow);
    shape('lookUp',dy,follow);shape('lookDown',-dy,follow);
    if(age>=nextBlink){
      blink=age;nextBlink=age+2.81+.82*Math.cos(3.73*age);
    }
    const smile=.24+.17*wave+.42*bell(reply,.67,.58)+.064*breath;
    for(const side of ['L','R']){
      const l=side==='L',v=age-blink-(l?0:.008);
      shape('lid'+side,ease(0,.059,v)*(1-ease(.088,.198,v)),follow);
      shape('cheek'+side,smile*.62,follow);
      shape('corner'+side,smile+(l?0:.09),follow);
      shape('squint'+side,smile*.18+.21*Math.max(-dy,0),follow);
      shape('browIn'+side,.1+.24*bell(reply,.14,.24),follow);
      shape('browOut'+side,.09+.08*wave+(l?.32:.22)*bell(reply,.24,.33),follow);
      shape('openEye'+side,.11*Math.max(dy,0),follow);
    }
    shape('jawOpen',.012+.07*wave+.057*bell(reply,.37,.27),follow);
    shape('part',.06+.131*wave+.15*bell(reply,.5,.33),follow);
    shape('swallow',bell((age%7.34),6.44,.22)*.63,follow);
    return Math.max(bell(s,1.16,.224),bell(s,1.54,.15),bell(reply,.35,.23));
  }
  function view(){
    const approach=ease(.79,4.52,age),close=ease(7.19,8.75,age);
    const back=ease(0,.63,age-lastWave)*(1-ease(2.85,3.7,age-lastWave));
    const w=close*(1-back);
    return {span:lerp(2.06,.97,approach)-.428*w,yaw:.16*(1-approach),pitch:.132,
      bias:lerp(-.481,-.147,approach)+.092*w,shift:-.113*approach*(1-w)};
  }
  return {start,stop,tick,point,clear,wave,apply,view,
    get active(){return live},get age(){return age},
    get state(){return age<4.4?'approach':age<lastWave+3.61?'wave':'look'}};
}
