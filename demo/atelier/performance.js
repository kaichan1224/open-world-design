// Timed, silent performances. Same little-endian samples as AtelierPerformance.cs.
// The appearance is independent of the shot. Stopping it clears only these tracks.
export function readTake(library, index) {
  const {fps,channels,takes} = library;
  const take = takes[index];
  const raw = atob(take.data);
  if (raw.length !== 2*take.frames*channels.length || take.frames < 2 || fps < 1)
    throw new Error('演技データの長さが一致しません');
  const bytes = new DataView(Uint8Array.from(raw,c => c.charCodeAt(0)).buffer);
  const data = new Float32Array(raw.length/2);
  for (let i=0; i<data.length; ++i) data[i] = bytes.getInt16(2*i,true)*.001;
  const duration = (take.frames-1)/fps;
  function sample(seconds, out = {}) {
    const t = Math.min(take.frames-1, Math.max(0,seconds*fps));
    const a = Math.min(take.frames-2,Math.floor(t)), f = t-a, n = channels.length;
    for (let j=0; j<n; ++j) {
      const k = a*n+j;
      out[channels[j]] = data[k]+(data[k+n]-data[k])*f;
    }
    return out;
  }
  function caption(seconds) {
    return take.cues.find(c => seconds >= c.start && seconds < c.end)?.text || '';
  }
  return {...take,channels,sample,caption,duration,index,fps};
}

export const joints = ['Head','Neck','UpperChest'];

// Intrinsic Y-X-Z, matching Unity Quaternion.Euler. Share this exact transform
// with the glTF writer to preserve the eyeline in an exported performance.
export function jointRotation(pose, joint, result = []) {
  const r = Math.PI / 360;
  const weight = joint === 'Head' ? .7 : .3;
  const chest = joint === 'UpperChest';
  const x = r*(chest ? pose.chest : pose.pitch*weight);
  const y = r*(chest ? pose.turn : pose.yaw*weight);
  const z = r*(chest ? pose.lean : pose.roll*weight);
  const a=Math.cos(x), b=Math.cos(y), c=Math.cos(z);
  const u=Math.sin(x), v=Math.sin(y), w=Math.sin(z);
  result[0] = u*b*c+a*v*w;
  result[1] = a*v*c-u*b*w;
  result[2] = a*b*w-u*v*c;
  result[3] = a*b*c+u*v*w;
  return result;
}

export function srt(take) {
  function time(t) {
    const ms = Math.round(t*1000);
    return new Date(ms).toISOString().slice(11,23).replace('.',',');
  }
  return take.cues.map(({start,end,text},i) =>
    [i+1,time(start)+' --> '+time(end),text,''].join('\r\n')).join('\r\n');
}

export class Player {
  take = null;
  time = 0;
  playing = false;
  rate = 1;
  loop = false;
  onchange = () => {};
  onended = () => {};
  started = 0;

  constructor(library, actor, look, update) {
    const pose = {}, q = [];
    const controls = new Map(library.channels.map(k => [k,[]]));
    actor.traverse(m => {
      if (!m.isMesh) return;
      for (const [name,i] of Object.entries(m.morphTargetDictionary ?? {}))
        controls.get(name)?.push(value => { m.morphTargetInfluences[i] = value });
    });
    const bones = joints.map(name => actor.getObjectByName(name));
    this.select = index => {
      this.playing = false;
      this.take = index < 0 ? null : readTake(library,index);
      if (this.take) {
        look.clearFace();
        this.seek(0);
      } else {
        for (const list of controls.values()) for (const set of list) set(0);
        for (const bone of bones) bone.quaternion.identity();
        look.face(1);
        this.time = 0;
        this.onchange(this);
        update(true);
      }
    };
    this.seek = time => {
      if (!this.take) return;
      this.time = Math.max(0,Math.min(time,this.take.duration));
      this.take.sample(this.time,pose);
      look.tension(pose);
      for (const [name,list] of controls) for (const set of list) set(pose[name]);
      for (const bone of bones) bone.quaternion.fromArray(jointRotation(pose,bone.name,q));
      this.onchange(this);
      update(true);
    };
    this.play = (value = true) => {
      if (!this.take) return;
      if (value) this.started = performance.now();
      this.playing = value;
      this.seek(value && this.time >= this.take.duration ? 0 : this.time);
    };
  }

  advance(dt) {
    if (!this.playing || !this.take) return;
    let next = this.time+dt*this.rate;
    if (next >= this.take.duration) {
      if (this.loop) next %= this.take.duration;
      else this.playing = false;
    }
    this.seek(next);
    if (!this.playing) this.onended(this);
  }
}
