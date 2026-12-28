// tools/atelier/export.py の GLB から、選んだ部品だけを持つ編集可能な一体を作る。
// 元の画像と頂点のバイト列を再利用し、スキン、疎な形状差分、法線を保つ。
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

export function avatarGLB(buffer, fields, values) {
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

  const view = new DataView(buffer);
  const word = offset => view.getUint32(offset, true);
  const bin = 28 + word(12);
  if (word(0) !== GLB || word(4) !== 2 || word(8) !== buffer.byteLength ||
      word(16) !== JSON_CHUNK || bin > buffer.byteLength || word(bin - 4) !== BIN_CHUNK ||
      bin + word(bin - 8) !== buffer.byteLength) throw new Error('モデルの形式が違います');
  const source = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, word(12))));
  const doc = { ...source };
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
  const bufferView = compact('bufferViews', item => {
    const size = item.byteLength;
    chunks.push(new Uint8Array(buffer, bin + (item.byteOffset ?? 0), size));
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
