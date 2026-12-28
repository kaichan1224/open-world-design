// The GLB is already animated. Repack the changed texture and material only.
// Retain the rig, sparse action keys and animation samples byte-for-byte.
export function captions(cues){
  function code(t){
    const ms=Math.round(t*1000);
    const two=n=>String(n).padStart(2,'0');
    return [two(Math.floor(ms/3600000)),two(Math.floor(ms/60000)%60),two(Math.floor(ms/1000)%60)].join(':')+
      ','+String(ms%1000).padStart(3,'0');
  }
  const s=cues.map(({start,end,text},i)=>[i+1,code(start)+' --> '+code(end),text,''].join('\r\n')).join('\r\n');
  return new Blob(['\ufeff',s],{type:'application/x-subrip;charset=utf-8'});
}

export function snapshot(canvas,type='image/png'){
  return new Promise((ok,fail)=>canvas.toBlob(file=>file?ok(file):fail(new Error('画像を保存できません')),type,.955));
}

export async function keeperGLB({data,hair,coat,options}){
  const jsonLength=new DataView(data).getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,jsonLength)));
  const tint=doc.materials.find(x=>x.name==='hair_1');
  tint.pbrMetallicRoughness.baseColorFactor=[...hair.material.color.toArray(),1];
  const image=doc.images.find(x=>x.name==='oilskin');
  const padding=n=>(4-n%4)%4;
  const parts=[];
  let size=0;
  for(const [i,v] of doc.bufferViews.entries()){
    const chunk=i===image.bufferView && options.coat ?
      await snapshot(coat.material.map.image,'image/jpeg') :
      new Uint8Array(data,28+jsonLength+(v.byteOffset||0),v.byteLength);
    v.byteOffset=size;
    v.byteLength=chunk.size??chunk.byteLength;
    const extra=padding(v.byteLength);
    parts.push(chunk,new Uint8Array(extra));
    size+=v.byteLength+extra;
  }
  doc.buffers[0].byteLength=size;
  const text=new TextEncoder().encode(JSON.stringify(doc));
  const n=text.length+padding(text.length);
  const head=new Uint32Array([0x46546c67,2,n+size+28,n,0x4e4f534a]);
  return new Blob([head,text,' '.repeat(n-text.length),new Uint32Array([size,0x004e4942]),...parts],{type:'model/gltf-binary'});
}

export function download(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
