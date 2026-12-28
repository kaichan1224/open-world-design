// Buffer ownership is per actor and part. Reserve once, before handing out
// typed views. A memory.grow during a frame would detach Three's GPU sources.
const CELLS = 32768;
export function parsePhysics(buffer) {
  const data = new Int32Array(buffer), records = new Map();
  if (data[0] !== 0x33544f4d || data[1]<1 || data[1]>16) throw new Error('物理データの形式が違います');
  let offset = 2;
  for (let i=0; i<data[1]; ++i) {
    const [size,id,vertices,count,segments,stretch,links,borders] = data.subarray(offset,offset+8);
    offset += 8;
    const want = id<8 ? count*(10*segments+1) : vertices+2*count+3*segments+2*(links+borders);
    if (size !== want || vertices<=0 || count<=0 || segments<=1 || borders<0 || borders>3*segments ||
        offset+size>data.length || records.has(id))
      throw new Error('物理データが破損しています');
    const index = data.subarray(offset,offset+size);
    records.set(id,{id,index,vertices,count,segments,stretch,links,borders});
    offset += size;
  }
  if (offset !== data.length) throw new Error('物理データの長さが一致しません');
  return records;
}

function buffers(module, layout) {
  const api = new WebAssembly.Instance(module).exports;
  let end = Number(api.__heap_base);
  const ptr = {}, view = {};
  for (const [name,count] of Object.entries(layout)) {
    ptr[name] = end;
    end += Math.ceil(count/4)*16;
  }
  const extra = end-api.memory.buffer.byteLength;
  if (extra>0) api.memory.grow(Math.ceil(extra/65536));
  for (const [name,count] of Object.entries(layout)) {
    const Type = name === 'index' || name === 'grid' ? Int32Array : Float32Array;
    view[name] = new Type(api.memory.buffer,ptr[name],count);
  }
  return {api,ptr,view};
}

export class Strands {
  constructor(module, record, count, headOffset=0) {
    this.headOffset=headOffset;
    if (record.id>=8 || count<1 || count>100000 || !Number.isInteger(count))
      throw new RangeError('毛髪の設定が範囲外です');
    this.count = count;
    this.record = record;
    this.nodes = record.segments;
    // Even 100,000 braids with 23 nodes fit in a 2048² WebGL 2 texture.
    this.width = 2048;
    this.height = Math.ceil(count*this.nodes/this.width);
    const n = count*this.nodes*3;
    Object.assign(this,buffers(module,{index:record.index.length,mesh:3*record.vertices,
      rest:n,p:n,prev:n,mode:n,seed:3*count,output:this.width*this.height*4}));
    this.view.index.set(record.index);
  }

  reset() {
    const a = this.ptr;
    this.api.SeedStrands(0,this.count,this.nodes,this.record.count,a.index,a.mesh,
                         a.rest,a.p,a.prev,a.mode,a.seed,a.output);
    this.step(0,0,0,0,0,0,0);
  }

  step(dt,time,sx,sz,wx,wy,wz,cx=0,cy=1.349,cz=.004) {
    const a = this.ptr;
    this.api.Strands(0,this.count,this.nodes,a.rest,a.p,a.prev,a.mode,a.seed,
                     a.output,dt,time,sx,sz,wx,wy,wz,cx,cy,cz,this.headOffset);
  }
}

export class Fabric {
  constructor(module,record) {
    if (record.id<8) throw new RangeError('衣装の設定が範囲外です');
    this.record = record;
    const n = record.count, v = 3*record.vertices;
    Object.assign(this,buffers(module,{index:record.index.length,mesh:v,rest:3*n,p:3*n,prev:3*n,
      normal:3*n,limit:n,mass:n,heat:n,length:record.links,grid:Math.max(n+CELLS,6*(record.borders||0)),
      output:v,shading:v,contact:record.vertices}));
    this.view.index.set(record.index);
    this.contacts = 0;
  }

  fit(reset = false) {
    const a = this.ptr, r = this.record;
    this.api.FitFabric(r.vertices,r.count,r.segments,r.links,a.index,a.mesh,a.rest,
                       a.p,a.prev,a.limit,a.mass,a.length,a.heat,reset?1:0);
    if (reset) { this.contacts = 0; this.finish() }
  }

  step(dt,time,wx,wy,wz,self=true) {
    const a = this.ptr, r = this.record;
    this.contacts = this.api.Drape(r.vertices,r.count,r.segments,r.stretch,r.links,a.index,
       a.rest,a.p,a.prev,a.limit,a.mass,a.length,a.heat,a.grid,CELLS,dt,time,wx,wy,wz,
       self?1:0,r.id,r.borders||0);
    return this.contacts;
  }

  finish() {
    const a = this.ptr, r = this.record;
    this.api.Sew(r.vertices,r.count,r.segments,a.index,a.p,a.normal,a.heat,
                 a.output,a.shading,a.contact);
  }
}
