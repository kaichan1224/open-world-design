// tools/atelier/export.py の GLB から、選んだ部品だけを持つ編集可能な一体を作る。
// 骨格と基準姿勢を合わせて作り直し、画像、疎な形状差分、法線を保つ。
import { expressions, heightDelta, jointPosition, encode } from './motion.js';
import { joints as actingJoints, jointRotation } from './performance.js';
const GLB = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const align = n => Math.ceil(n / 4) * 4;

function linearTint(hex) {
  // カタログは sRGB。glTF の baseColorFactor はリニア値。
  const rgb = [1, 3, 5].map(offset => {
    const x = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  });
  return [...rgb, 1];
}

// In this asset every rest joint has translation only. Bake the weighted offset
// into POSITION too, so importers restoring the bind pose keep the new stature.
function bindStature(doc, buffer, bin, delta) {
  const changed = new Map();
  if (!delta) return changed;
  function array(index, write = false) {
    const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
    const Type = a.componentType === 5121 ? Uint8Array : Float32Array;
    const data = new Type(buffer,bin+v.byteOffset,v.byteLength / Type.BYTES_PER_ELEMENT);
    if (!write) return data;
    const copy = data.slice();
    changed.set(a.bufferView,new Uint8Array(copy.buffer));
    return copy;
  }
  const skin = doc.skins[0], shifts = [];
  const inverse = array(skin.inverseBindMatrices,true);
  function visit(i,parent) {
    const node = doc.nodes[i];
    const t = jointPosition(node.name,node.translation,delta);
    shifts[i] = t.map((x,k) => parent[k] + x - node.translation[k]);
    node.translation = t;
    for (const child of node.children ?? []) visit(child,shifts[i]);
  }
  visit(skin.skeleton,[0,0,0]);
  const offsets = skin.joints.map((j,i) => {
    for (let k=0;k<3;k++) inverse[i*16+12+k] -= shifts[j][k];
    return shifts[j];
  });
  for (const mesh of doc.meshes) {
    const attr = mesh.primitives[0].attributes;
    const acc = doc.accessors[attr.POSITION];
    const p = array(attr.POSITION,true), joints = array(attr.JOINTS_0), weights = array(attr.WEIGHTS_0);
    acc.min = [Infinity,Infinity,Infinity];
    acc.max = [-Infinity,-Infinity,-Infinity];
    for (let i=0; i<acc.count; i++) {
      for (let k=0; k<3; k++) {
        let x = p[3*i+k];
        for (let j=i*4; j<i*4+4; j++) x += weights[j]*offsets[joints[j]][k];
        p[3*i+k] = x;
        acc.min[k] = Math.min(acc.min[k],p[3*i+k]);
        acc.max[k] = Math.max(acc.max[k],p[3*i+k]);
      }
    }
  }
  return changed;
}

export function avatarGLB(buffer, fields, values, take = null) {
  if (fields.length !== values.length || fields.some((f, i) =>
    !Number.isInteger(values[i]) || values[i] < 0 || values[i] > f.max)) {
    throw new RangeError('容姿の項目が一致しません');
  }
  const parts = new Map(), weights = new Map(), colors = new Map();
  fields.forEach((field, i) => {
    const value = values[i];
    if (field.type === 'part') parts.set(field.id, value);
    if (field.type === 'morph') weights.set(field.id, value / 100);
    if (field.type === 'color') colors.set(field.id, linearTint(field.colors[value]));
  });

  const read = key => values[fields.findIndex(f => f.id === key)];
  const expression = expressions[read('expression')];
  weights.set('collar',read('outfit')===3?1:0);
  if (!take && expression !== 'neutral') weights.set(expression,read('intensity') / 100);
  const view = new DataView(buffer);
  const word = offset => view.getUint32(offset, true);
  const bin = 28 + word(12);
  if (word(0) !== GLB || word(4) !== 2 || word(8) !== buffer.byteLength ||
      word(16) !== JSON_CHUNK || bin > buffer.byteLength || word(bin - 4) !== BIN_CHUNK ||
      bin + word(bin - 8) !== buffer.byteLength) throw new Error('モデルの形式が違います');
  const source = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, word(12))));
  const changed = bindStature(source,buffer,bin,heightDelta(read('height')));
  const doc = { ...source, extras:{ appearance:encode(values), statureCm:150+read('height') } };
  delete doc.animations;

  // 参照された要素だけを順に格納し、同じ素材や画像への参照には同じ番号を返す。
  function compact(key, visit) {
    const kept = doc[key] = [];
    const ids = new Map();
    return old => {
      if (!ids.has(old)) {
        const item = source[key][old];
        ids.set(old, kept.length);
        kept.push(item);
        visit(item);
      }
      return ids.get(old);
    };
  }
  const chunks = [];
  let length = 0;
  const changedViews = new Map([...changed].map(([index,data]) => [source.bufferViews[index],data]));
  const bufferView = compact('bufferViews', item => {
    const size = item.byteLength;
    chunks.push(changedViews.get(item) ?? new Uint8Array(buffer, bin + (item.byteOffset ?? 0), size));
    if (size % 4) chunks.push(new Uint8Array(align(size) - size));
    item.byteOffset = length;
    length += align(size);
  });
  const accessor = compact('accessors', item => {
    if (item.bufferView !== undefined) item.bufferView = bufferView(item.bufferView);
    if (item.sparse) {
      const { indices, values } = item.sparse;
      indices.bufferView = bufferView(indices.bufferView);
      values.bufferView = bufferView(values.bufferView);
    }
  });
  const image = compact('images', item => { item.bufferView = bufferView(item.bufferView) });
  const texture = compact('textures', item => { item.source = image(item.source) });
  const material = compact('materials', item => {
    const pbr = item.pbrMetallicRoughness;
    const tint = colors.get(item.name.split('_')[0]);
    if (tint) pbr.baseColorFactor = tint;
    for (const map of [pbr.baseColorTexture, pbr.metallicRoughnessTexture, item.normalTexture,
                       item.occlusionTexture, item.emissiveTexture]) {
      if (map) map.index = texture(map.index);
    }
  });
  const mesh = compact('meshes', item => {
    item.extras?.targetNames?.forEach((name, i) => {
      if (weights.has(name)) item.weights[i] = weights.get(name);
    });
    for (const p of item.primitives) {
      p.material = material(p.material);
      p.indices = accessor(p.indices);
      for (const attrs of [p.attributes, ...(p.targets ?? [])]) {
        for (const key of Object.keys(attrs)) attrs[key] = accessor(attrs[key]);
      }
    }
  });

  // 例: outfit_1 と outfit_1_skin は一緒に残す。髪なしの場合は style_* を全て外す。
  const nodes = new Map();
  doc.nodes = source.nodes.filter((node, i) => {
    if (node.mesh !== undefined) {
      const [group, option] = node.name.split('_');
      if (parts.has(group) && Number(option) !== parts.get(group)) return false;
      node.mesh = mesh(node.mesh);
    }
    nodes.set(i, nodes.size);
    return true;
  });
  const retained = ids => ids.filter(i => nodes.has(i)).map(i => nodes.get(i));
  for (const scene of doc.scenes) scene.nodes = retained(scene.nodes);
  for (const node of doc.nodes) if (node.children) node.children = retained(node.children);
  for (const skin of doc.skins) {
    skin.joints = skin.joints.map(i => nodes.get(i));
    skin.skeleton = nodes.get(skin.skeleton);
    skin.inverseBindMatrices = accessor(skin.inverseBindMatrices);
  }

  if (take) {
    const animation = {name:take.name,channels:[],samplers:[],extras:{
      id:take.key,fps:take.fps,language:'ja',subtitles:take.cues,articulation:take.beats
    }};
    doc.animations = [animation];
    function floats(array,type,count,bounds = {}) {
      const bufferView = doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:array.byteLength})-1;
      chunks.push(array);
      length += array.byteLength;
      return doc.accessors.push({bufferView,componentType:5126,type,count,...bounds})-1;
    }
    const times = Float32Array.from({length:take.frames},(_,i) => i/take.fps);
    const samples = Array.from(times,(_,i) => take.sample(i/take.fps));
    const input = floats(times,'SCALAR',times.length,{min:[0],max:[times.at(-1)]});
    function track(node,path,output) {
      const sampler = animation.samplers.push({input,output,interpolation:'LINEAR'})-1;
      animation.channels.push({sampler,target:{node,path}});
    }
    doc.nodes.forEach((node,i) => {
      if (actingJoints.includes(node.name)) {
        const rotations = new Float32Array(times.length*4);
        const q = [];
        samples.forEach((pose,j) => rotations.set(jointRotation(pose,node.name,q),j*4));
        track(i,'rotation',floats(rotations,'VEC4',times.length));
      }
      const mesh = doc.meshes[node.mesh];
      const names = mesh?.extras?.targetNames;
      if (!names?.some(k => take.channels.includes(k))) return;
      // Morph animation replaces the entire weights array per glTF. Leave
      // the identity on every frame, including the brow and eyelash pieces.
      const values = new Float32Array(times.length*names.length);
      samples.forEach((pose,j) => names.forEach((name,k) => {
        values[j*names.length+k] = pose[name] ?? mesh.weights[k];
      }));
      track(i,'weights',floats(values,'SCALAR',values.length));
    });
  }
  doc.buffers = [{ byteLength: length }];
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const jsonLength = align(json.length);
  const header = new DataView(new ArrayBuffer(20));
  [GLB, 2, 28 + jsonLength + length, jsonLength, JSON_CHUNK].forEach((x, i) => header.setUint32(i * 4, x, true));
  const binary = new DataView(new ArrayBuffer(8));
  binary.setUint32(0, length, true);
  binary.setUint32(4, BIN_CHUNK, true);
  return new Blob([header, json, ' '.repeat(jsonLength - json.length), binary, ...chunks],
                  { type: 'model/gltf-binary' });
}
