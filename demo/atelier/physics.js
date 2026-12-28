import * as T from 'three';
import { parsePhysics, Strands, Fabric } from './solver.js';
import { filaments } from './filaments.js';

export async function loadPhysics(file='physics.bytes') {
  async function resource(file) {
    const response = await fetch('./'+file+'?v=3');
    if (!response.ok) throw new Error(file+' '+response.status);
    return response.arrayBuffer();
  }
  const [bytes,module] = await Promise.all([resource(file),resource('solver.wasm').then(data => WebAssembly.compile(data))]);
  return {records:parsePhysics(bytes),module};
}

// All positions in this glTF have relative morph deltas and identity bind
// matrices. Exclude the old two sway modes from the rest state.
function morph(mesh,out) {
  const geometry = mesh.geometry;
  if (geometry.attributes.position.count*3!==out.length || !geometry.morphTargetsRelative)
    throw new Error('物理データとモデルの版が一致しません');
  out.set(geometry.attributes.position.array);
  for (const [key,i] of Object.entries(mesh.morphTargetDictionary)) {
    const w = mesh.morphTargetInfluences[i];
    if (!w || key==='swayX' || key==='swayZ') continue;
    const add = geometry.morphAttributes.position[i].array;
    for (let j=0; j<out.length; ++j) out[j] += w*add[j];
  }
}

function skin(mesh,base,out) {
  const index = mesh.geometry.attributes.skinIndex.array;
  const weights = mesh.geometry.attributes.skinWeight.array;
  mesh.skeleton.update();
  const matrix = mesh.skeleton.boneMatrices;
  for (let i=0,k=0; i<out.length; i+=3,k+=4) {
    const x=base[i],y=base[i+1],z=base[i+2];
    let u=0,v=0,w=0;
    for (let j=k; j<k+4 && weights[j]; ++j) {
      const m=16*index[j], a=weights[j];
      u += a*(matrix[m]*x+matrix[m+4]*y+matrix[m+8]*z+matrix[m+12]);
      v += a*(matrix[m+1]*x+matrix[m+5]*y+matrix[m+9]*z+matrix[m+13]);
      w += a*(matrix[m+2]*x+matrix[m+6]*y+matrix[m+10]*z+matrix[m+14]);
    }
    out[i]=u; out[i+1]=v; out[i+2]=w;
  }
}

function cloth(sim,source,dynamic) {
  const rest = new Float32Array(sim.view.mesh.length);
  const geometry = new T.BufferGeometry();
  geometry.setIndex(source.geometry.index.clone());
  geometry.setAttribute('uv',source.geometry.attributes.uv.clone());
  if(source.geometry.attributes.color) geometry.setAttribute('color',source.geometry.attributes.color.clone());
  for (const [name,array,stride] of [['position',sim.view.output,3],['normal',sim.view.shading,3],['contact',sim.view.contact,1]])
    geometry.setAttribute(name,new T.BufferAttribute(array,stride).setUsage(T.DynamicDrawUsage));
  const highlight = {value:0};
  const material = source.material.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.contactDisplay=highlight;
    shader.vertexShader = 'attribute float contact; varying float impact;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nimpact=contact;');
    shader.fragmentShader = 'varying float impact; uniform float contactDisplay;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        if (contactDisplay>.5) {
          float light=dot(outgoingLight,vec3(.2126,.7152,.0722));
          outgoingLight=mix(vec3(.11,.37,.55)*(.18+light),vec3(2.8,.53,.08),smoothstep(.02,.72,impact));
        }
        #include <opaque_fragment>`);
  };
  material.color=source.material.color;
  const draped = new T.Mesh(geometry,material);
  draped.name = 'Drape';
  draped.castShadow = draped.receiveShadow = true;
  draped.frustumCulled = false;
  source.parent.add(draped);
  source.layers.disable(0);
  const mark = () => {
    for (const name of ['position','normal','contact']) geometry.attributes[name].needsUpdate=true;
  };
  return {
    source,sim,highlight,
    fit(reset) {
      if (reset || dynamic) morph(source,rest);
      skin(source,rest,sim.view.mesh);
      sim.fit(reset);
      if (reset) mark();
    },
    commit() { sim.finish(); mark() },
    dispose() {
      source.layers.enable(0);
      draped.removeFromParent();
      geometry.dispose(); material.dispose();
    }
  };
}

export function simulation(asset,actor,lights,fields,update,{dynamic=false,renderer}={}) {
  let hair=null, jacket=null, clock=0, previous=[], dirty=true;
  let count=matchMedia('(pointer:coarse)').matches?2048:8192;
  let only=false, heat=false, self=true;
  const head=actor.getObjectByName('Head'), chest=actor.getObjectByName('UpperChest');
  const neck=actor.getObjectByName('Neck');
  const lastChest=new T.Quaternion(), lastNeck=new T.Quaternion();
  const inv = new T.Matrix4(), centre = new T.Vector3(), probe = new T.Vector3();
  const old = new T.Vector3(), velocity = new T.Vector3(), force = new T.Vector3();
  let initialized=false, hit=0, sx=0, sz=0;
  const style = fields.findIndex(f => f.id==='style');
  const outfit = fields.findIndex(f => f.id==='outfit');
  const disabled = !asset;
  function sync(values) {
    if (disabled) return;
    const fit=fields.some((f,i)=>(f.type==='morph'||f.type==='height') && values[i]!==previous[i]);
    const hairId=values[style], clothId=values[outfit];
    const changeHair = dirty || previous[style]!==hairId;
    const changeCloth = previous[outfit]!==clothId;
    previous=values.slice();
    if (!(fit||changeHair||changeCloth)) return;
    actor.updateMatrixWorld(true);
    if (changeHair) {
      hair?.dispose();
      hair=null;
      if (hairId!==5 && count) {
        const source = actor.getObjectByName('style_'+hairId);
        const eyeY=-source.skeleton.boneInverses[7].elements[13];
        const sim = new Strands(asset.module,asset.records.get(hairId),count,eyeY-1.611);
        hair=filaments(sim,source,lights,renderer);
        if (only) source.layers.disable(0);
      }
    }
    if (hair && (changeHair || changeCloth || fit)) {
      morph(hair.source,hair.sim.view.mesh);
      hair.sim.reset();
      hair.sim.step(0,clock,sx,sz,0,0,0);
      hair.gpu?.seed();
      hair.map.needsUpdate=true;
      initialized=false;
    }
    if (changeCloth) {
      jacket?.dispose();
      jacket=cloth(new Fabric(asset.module,asset.records.get(8+clothId)),actor.getObjectByName('outfit_'+clothId),dynamic);
      jacket.highlight.value=heat?1:0;
    }
    if (jacket && (changeCloth || fit)) {
      jacket.fit(true);
      lastChest.copy(chest.quaternion);
      lastNeck.copy(neck.quaternion);
      hit=0;
    }
    dirty=false;
  }

  // Even when a solver step is skipped, move the fabric's attachments
  // with the current skeleton before painting or taking a snapshot.
  function align(beforeStep=false) {
    if (!jacket || (!dynamic && chest.quaternion.equals(lastChest) && neck.quaternion.equals(lastNeck))) return false;
    if (!beforeStep) actor.updateMatrixWorld(true);
    jacket.fit(false);
    lastChest.copy(chest.quaternion);
    lastNeck.copy(neck.quaternion);
    if (!beforeStep) jacket.commit();
    return true;
  }
  function frame(dt,weights,wind) {
    if (!jacket) return;
    sx=weights[0]; sz=weights[1];
    actor.updateMatrixWorld(true);
    const moving = align(true);
    let wx=wind[0], wz=wind[1];
    if (hair) {
      inv.copy(head.matrixWorld).invert();
      centre.setFromMatrixPosition(chest.matrixWorld).applyMatrix4(inv).sub(hair.ribbon.position);
      probe.set(0,.025,-.15).applyMatrix4(head.matrixWorld);
      if (!initialized || dt<=0) {
        old.copy(probe);
        velocity.setScalar(0);
        initialized=true;
      } else {
        force.copy(probe).sub(old).multiplyScalar(1/dt);
        old.copy(probe);
        probe.copy(force).sub(velocity).multiplyScalar(Math.min(1,dt*17));
        velocity.add(probe);
        wx -= T.MathUtils.clamp(probe.x*.075/dt,-1.4,1.4);
        wz -= T.MathUtils.clamp(probe.z*.063/dt,-.95,.95);
      }
    }
    const steps=Math.max(1,Math.ceil(dt*60-1e-6));
    const h=dt/steps;
    hit=0;
    for(let n=0;n<steps;n++) {
      clock+=h;
      if (hair) hair.step(h,clock,weights[0],weights[1],wx,0,wz,centre.x,centre.y,centre.z);
      if (dt>0) hit+=jacket.sim.step(h,clock,wind[0],0,wind[1],self);
    }
    if (hair) hair.map.needsUpdate=true;
    if (dt>0 || moving) jacket.commit();
  }

  return {
    sync,frame,align,disabled,
    get hair() { return hair?.sim },
    get accelerated() { return !!hair?.gpu },
    get fabric() { return jacket?.sim },
    get hits() { return hit },
    get count() { return count },
    set count(n) {
      if (n===count || ![0,2048,8192,32768,100000].includes(n)) return;
      count=n; dirty=true; sync(previous); update(true);
    },
    get only() { return only },
    set only(solo) {
      only=solo;
      if (hair) hair.source.layers[only?'disable':'enable'](0);
      update(true);
    },
    get heat() { return heat },
    set heat(value) {
      heat=value;
      if (jacket) jacket.highlight.value=heat?1:0;
      update();
    },
    get self() { return self },
    set self(value) { self=value; jacket?.sim.view.heat.fill(0); jacket?.commit(); hit=0; update() },
    reset() {
      if (hair) {hair.sim.reset(); hair.gpu?.seed(); hair.map.needsUpdate=true}
      if (jacket) jacket.fit(true);
      hit=clock=0; initialized=false; update(true);
    }
  };
}
