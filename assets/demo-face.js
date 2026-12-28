// キャラクタークリエイトの図で共有する、顔の部品。
// 項目の表、共有コード、色の計算は code/Appearance の C# と同じ並び・同じ式にしてある（同じ文字列になることを C# のテストで確かめている）。
const DemoFace = (() => {
  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- 項目の表 ----------------------------------------------------------
  const FIELDS = [];
  const field = {};
  const VERSION = 2, SLIDER = 101, HUE = 72, TONE = 16, AMOUNT = 11, PART = 1024;
  let group = '', since = 1;
  const add = (key, steps, initial, isPart = false) => {
    let bits = 0;
    while (1 << bits < steps) bits++;
    FIELDS.push(field[key] = { key, group, steps, initial, isPart, since, bits });
  };
  const begin = (name, from = 1) => { group = name; since = from; };
  const sliders = (...keys) => keys.forEach((key) => add(key, SLIDER, 50));
  const color = (key, h, c, l) => { add(`${key}Hue`, HUE, h); add(`${key}Chroma`, TONE, c); add(`${key}Light`, TONE, l); };
  const shapes = (key) => { add(`${key}A`, 9, 0); add(`${key}B`, 9, 1); add(`${key}Blend`, SLIDER, 0); };
  const part = (key, initial = 0) => add(key, PART, initial, true);

  begin('Base');
  add('BodyBase', 4, 0); color('Skin', 38, 4, 14); add('SkinTexture', 6, 0); add('SkinTextureAmount', AMOUNT, 0);
  add('Wrinkle', 4, 0); add('WrinkleAmount', AMOUNT, 0);
  begin('Outline');
  shapes('Outline'); sliders('FaceLength', 'CheekWidth', 'JawWidth', 'ChinLength', 'ChinWidth');
  begin('Eyes');
  shapes('Eye'); sliders('EyeSize', 'EyeWidth', 'EyeHeight', 'EyeSpacing', 'EyeDepth', 'EyeRotation', 'EyeInner', 'EyeOuter', 'EyeUpperLid', 'EyeLowerLid');
  begin('IrisLeft');
  color('IrisLeft', 43, 7, 9); sliders('IrisLeftSize'); color('ScleraLeft', 48, 2, 14);
  begin('IrisRight');
  add('IsRightEyeSeparate', 2, 0); color('IrisRight', 43, 7, 9); sliders('IrisRightSize'); color('ScleraRight', 48, 2, 14);
  begin('BrowAndLash');
  part('Brow'); sliders('BrowHeight', 'BrowSpacing', 'BrowWidth', 'BrowAngle', 'BrowThickness'); add('BrowOpacity', SLIDER, 88);
  color('Brow', 11, 3, 5); sliders('LashLength', 'LashDensity'); color('Lash', 6, 3, 2);
  begin('Nose');
  shapes('Nose'); sliders('NoseHeight', 'NoseWidth', 'NoseDepth', 'NoseAngle', 'NostrilWidth');
  begin('Mouth');
  shapes('Mouth'); sliders('MouthHeight', 'MouthWidth', 'MouthDepth', 'LipThickness', 'MouthCorner');
  begin('Hair');
  part('Hair'); sliders('HairFrontLength', 'HairBackLength'); color('Hair', 11, 4, 6); color('HairAccent', 8, 9, 10);
  add('HairAccentRatio', SLIDER, 0); add('HairAccentSmooth', SLIDER, 60);
  begin('Beard');
  part('Beard'); part('Mustache'); color('Beard', 11, 3, 5);
  for (let i = 0; i < 3; i++) {
    begin(`Makeup${i}`);
    const k = (name) => `M${i}${name}`;
    part(`Makeup${i}`); color(`M${i}`, 4, 9, 11); add(k('Opacity'), SLIDER, 70); sliders(k('X'), k('Y'), k('Size'));
    add(k('Angle'), HUE, 0); add(k('Flip'), 4, 0); add(k('IsSymmetric'), 2, 1);
    for (const name of ['Gloss', 'Metal', 'Relief', 'Emission']) add(k(name), AMOUNT, 0);
  }
  begin('BodyAndVoice');
  add('BodyHeight', 20, 9); sliders('HeadSize', 'LegLength', 'BodyGirth'); add('Muscle', 10, 3); add('Voice', 6, 0); sliders('VoicePitch');
  begin('EyeLight', 2);
  add('EyeHighlight', 8, 0);

  const createRecipe = () => Object.fromEntries(FIELDS.map((f) => [f.key, f.initial]));
  const setValue = (recipe, key, value) => { recipe[key] = clamp(Math.round(value), 0, field[key].steps - 1); };

  // ---- 共有コード --------------------------------------------------------
  const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const crc10 = (symbols) => {
    let remainder = 0x3ff;
    for (const symbol of symbols) {
      for (let bit = 4; bit >= 0; bit--) {
        const isSet = ((remainder >> 9) ^ (symbol >> bit)) & 1;
        remainder = (remainder << 1) & 0x3ff;
        if (isSet) remainder ^= 0x233;
      }
    }
    return remainder;
  };
  const groupsOf = (version) => {
    const map = new Map();
    for (const f of FIELDS) if (f.since <= version) (map.get(f.group) || map.set(f.group, []).get(f.group)).push(f);
    return [...map.values()];
  };
  const encode = (recipe, version = VERSION) => {
    const symbols = [];
    let pending = 0, count = 0;
    const write = (value, bits) => {
      for (let bit = bits - 1; bit >= 0; bit--) {
        pending = (pending << 1) | ((value >> bit) & 1);
        if (++count === 5) { symbols.push(pending); pending = 0; count = 0; }
      }
    };
    write(version, 5);
    for (const fields of groupsOf(version)) {
      const isChanged = fields.some((f) => recipe[f.key] !== f.initial);
      write(isChanged ? 1 : 0, 1);
      if (isChanged) for (const f of fields) write(recipe[f.key], f.bits);
    }
    if (count) symbols.push(pending << (5 - count));
    const check = crc10(symbols);
    symbols.push(check >> 5, check & 31);
    return symbols.map((s) => ALPHABET[s]).join('');
  };
  const decode = (text) => {
    const symbols = [];
    for (const raw of text || '') {
      if (/[\s-]/.test(raw)) continue;
      const letter = raw.toUpperCase().replace('O', '0').replace(/[IL]/, '1');
      const symbol = ALPHABET.indexOf(letter);
      if (symbol < 0) return { error: `「${raw}」は、このコードでは使わない文字です。` };
      symbols.push(symbol);
    }
    if (symbols.length <= 2) return { error: 'コードが短すぎます。' };
    if (crc10(symbols)) return { error: 'どこかの文字が違っています。もう一度確かめてください。' };
    symbols.length -= 2;
    let position = 0, isOverrun = false;
    const read = (bits) => {
      let value = 0;
      for (let i = 0; i < bits; i++, position++) {
        const index = Math.floor(position / 5);
        if (index >= symbols.length) { isOverrun = true; return 0; }
        value = (value << 1) | ((symbols[index] >> (4 - position % 5)) & 1);
      }
      return value;
    };
    const version = read(5);
    if (version > VERSION) return { error: '新しい版で作られたコードです。アプリの更新が必要です。' };
    const recipe = createRecipe();
    for (const fields of groupsOf(version)) if (read(1)) for (const f of fields) setValue(recipe, f.key, read(f.bits));
    return isOverrun ? { error: 'コードが途中で切れています。' } : { recipe, version };
  };
  const formatCode = (code) => code.replace(/(.{5})(?=.)/g, '$1 ');

  // ---- 色（OKLCH） -------------------------------------------------------
  const RANGES = {
    Skin: { hue: 10, span: 90, chroma: 0.15, low: 0.32, high: 0.97 },
    Sclera: { hue: 0, span: 360, chroma: 0.08, low: 0.7, high: 1 },
    Free: { hue: 0, span: 360, chroma: 0.26, low: 0.12, high: 0.98 },
  };
  const toLinear = ({ l, c, h }) => {
    const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
  };
  const isInside = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);
  // 画面で出せない鮮やかさは、色相と明るさを変えずに鮮やかさだけを下げる
  const fit = (lch) => {
    if (isInside(toLinear(lch))) return lch;
    let low = 0, high = lch.c;
    for (let i = 0; i < 12; i++) { const middle = (low + high) / 2; if (isInside(toLinear({ ...lch, c: middle }))) low = middle; else high = middle; }
    return { ...lch, c: low };
  };
  const css = (lch, alpha = 1) => {
    const [r, g, b] = toLinear(fit(lch)).map((v) => { v = clamp(v); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
    return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
  };
  const pick = (range, h, c, l) => fit({
    h: (range.hue + range.span * h / HUE) % 360, c: range.chroma * c / (TONE - 1), l: lerp(range.low, range.high, l / (TONE - 1)),
  });
  const colorOf = (recipe, key) => pick(key === 'Skin' ? RANGES.Skin : key.startsWith('Sclera') ? RANGES.Sclera : RANGES.Free,
    recipe[`${key}Hue`], recipe[`${key}Chroma`], recipe[`${key}Light`]);
  const turn = (h, target, amount) => { const d = ((target - h + 540) % 360) - 180; return (h + clamp(d, -amount, amount) + 360) % 360; };
  // 影は暗くするだけでなく、肌は赤へ、ほかは青紫へ色相を寄せる
  const shadeOf = (lch, isSkin = false, steps = 1) => {
    let out = lch;
    for (let i = 0; i < steps; i++) {
      out = fit({ l: Math.max(0.03, out.l - Math.max(0.05, out.l * 0.115)), c: Math.min(isSkin ? 0.125 : 0.26, out.c * (isSkin ? 1.1 : 1.04) + (isSkin ? 0.012 : 0.003)), h: turn(out.h, isSkin ? 24 : 285, isSkin ? 12 : 9) });
    }
    return out;
  };
  const lineOf = (lch) => fit({ l: clamp(lch.l * 0.46, 0.14, 0.42), c: Math.min(0.12, lch.c * 0.9 + 0.03), h: lch.c < 0.02 ? 30 : turn(lch.h, 20, 20) });
  const lightOf = (lch, amount) => fit({ l: Math.min(0.99, lch.l + amount), c: lch.c * 0.9, h: lch.h });

  // ---- 形 ----------------------------------------------------------------
  // どの形も点の並びが同じ。だから2つの形の間は、点ごとに混ぜるだけで作れる
  const OUTLINES = [
    ['たまご', [[86, -40], [85, 3.5], [76, 37.5], [51, 70], [21, 94.5], [0, 103.5]]],
    ['しずく', [[86, -40], [84, 3.5], [71, 37.5], [43, 70], [15, 96.5], [0, 108.5]]],
    ['丸顔', [[87, -40], [88, 3.5], [83, 38], [61, 69], [29, 90], [0, 97.5]]],
    ['面長', [[83, -40], [81, 5.5], [74, 43], [52, 79], [23, 104.5], [0, 114]]],
    ['ベース', [[86, -40], [85, 3.5], [80, 38], [66, 69], [30, 95.5], [0, 103.5]]],
    ['ハート', [[90, -40], [89, 2], [76, 36.5], [46, 69], [17, 93], [0, 104.5]]],
    ['ひし形', [[80, -40], [87, 7.5], [74, 42], [45, 73], [18, 97.5], [0, 107.5]]],
    ['四角', [[85, -40], [84, 3.5], [81, 40], [70, 73], [38, 97.5], [0, 103]]],
    ['幼い', [[88, -40], [91, 5.5], [86, 38], [59, 66.5], [24, 85.5], [0, 93.5]]],
  ];
  // 目頭、上まぶた3点、目尻、下まぶた3点、はね先
  const EYES = [
    ['ぱっちり', [[-23.5, 7], [-15.5, -11.5], [1, -19.5], [17, -15], [26.5, 0], [18.5, 13.5], [2, 18.5], [-14, 16], [35, -8.5]]],
    ['つり目', [[-22.5, 11.5], [-14.5, -7], [2.5, -20], [18, -20], [29.5, -8], [21.5, 10.5], [4.5, 18.5], [-12.5, 18.5], [38.5, -20]]],
    ['たれ目', [[-22.5, 1], [-16, -15], [0, -21], [16, -13], [27, 8], [18, 20], [1, 21], [-14.5, 14], [35, 6]]],
    ['切れ長', [[-26, 8], [-14.5, -6], [2.5, -14], [19, -13], [31.5, -3.5], [21.5, 9.5], [3.5, 14], [-14.5, 14], [42, -13]]],
    ['半目', [[-23.5, 1], [-16, -8], [1, -10.5], [17, -9.5], [27, 0], [19, 15], [1, 21], [-14.5, 16.5], [35, -4.5]]],
    ['猫目', [[-21.5, 13], [-16, -9.5], [0, -23.5], [17, -23.5], [29.5, -9.5], [21.5, 11.5], [3.5, 21], [-11.5, 21], [37.5, -23.5]]],
    ['アーモンド', [[-26, 9.5], [-14.5, -10.5], [3.5, -18.5], [19, -14], [30.5, 0], [19, 14], [2.5, 18.5], [-14.5, 17.5], [39.5, -8]]],
    ['大きな瞳', [[-22, 8], [-17, -14.5], [0, -25], [17, -19.5], [25.5, -1], [18.5, 18], [1, 23], [-13.5, 20], [32.5, -10.5]]],
    ['細目', [[-25, 3.5], [-14.5, -4.5], [2.5, -9.5], [18, -7], [29.5, 3.5], [19, 9.5], [2.5, 11.5], [-14.5, 9.5], [37.5, 0]]],
  ];
  // 影の幅、影の高さ、鼻すじ、先の光、小鼻、先の丸み
  const NOSES = [
    ['小さめ', [5, 4, 4, 0.7, 0, 0.3]], ['すっきり', [5, 6, 20, 0.9, 1, 0.1]], ['丸い', [9, 5, 2, 1, 3, 1]],
    ['高い', [6, 8, 27, 1, 2, 0.1]], ['ひかえめ', [3, 2, 0, 0.3, 0, 0.5]], ['上向き', [7, 3, 7, 1, 4, 0.7]],
    ['しっかり', [11, 7, 17, 0.8, 6, 0.4]], ['とがった', [4, 8, 12, 0.8, 0, 0]], ['広い', [13, 5, 5, 0.6, 7, 0.8]],
  ];
  // 口角の幅、口角の上下、中央の上下、上唇の厚み、下唇の厚み、山の深さ
  const MOUTHS = [
    ['ほほえみ', [12.5, -2, 1.8, 2.4, 4, 1]], ['まっすぐ', [13, 0, 0, 2, 3.6, 0.6]], ['小さい口', [9, -1, 1, 3, 4.5, 1.2]],
    ['への字', [13, 3, -1.5, 2, 3.6, 0.6]], ['ふっくら', [14, -1, 1, 4.6, 7, 1.6]], ['うすい', [17, -1, 0.5, 1, 1.8, 0.3]],
    ['にやり', [18, -5, 2.5, 2, 3.6, 0.8]], ['猫の口', [13, -2.5, -1, 1.6, 3, 3.4]], ['大きな口', [22, -2, 2, 3, 5, 1]],
  ];
  const signed = (recipe, key) => { const x = (recipe[key] - 50) / 50; return Math.sign(x) * Math.abs(x) ** 1.35; };
  const mix = (list, recipe, key) => {
    const a = list[recipe[`${key}A`]][1], b = list[recipe[`${key}B`]][1], t = recipe[`${key}Blend`] / 100;
    return a.map((p, i) => (Array.isArray(p) ? [lerp(p[0], b[i][0], t), lerp(p[1], b[i][1], t)] : lerp(p, b[i], t)));
  };

  const outlineOf = (recipe) => {
    const s = (key) => signed(recipe, key);
    return mix(OUTLINES, recipe, 'Outline').map(([x, y], i) => [
      x * (1 + (i === 1 || i === 2 ? 0.07 * s('CheekWidth') : 0) + (i === 3 ? 0.17 * s('JawWidth') : 0) + (i === 4 ? 0.5 * s('ChinWidth') + 0.08 * s('JawWidth') : 0)),
      (y > 0 ? y * (1 + 0.09 * s('FaceLength')) : y) + (i >= 4 ? 8 * s('ChinLength') : 0),
    ]);
  };
  const eyeOf = (recipe) => {
    const s = (key) => signed(recipe, key);
    const width = (1 + 0.16 * s('EyeSize')) * (1 + 0.14 * s('EyeWidth')), height = (1 + 0.16 * s('EyeSize')) * (1 + 0.2 * s('EyeHeight'));
    const angle = -0.16 * s('EyeRotation'), cos = Math.cos(angle), sin = Math.sin(angle);
    return mix(EYES, recipe, 'Eye').map(([x, y], i) => {
      if (i === 0) y -= 6 * s('EyeInner');
      if (i === 4 || i === 8) y -= 6 * s('EyeOuter');
      if (i >= 1 && i <= 3) y -= 5 * s('EyeUpperLid');
      if (i >= 5 && i <= 7) y += 4 * s('EyeLowerLid');
      x *= width; y *= height;
      return [x * cos - y * sin, x * sin + y * cos];
    });
  };
  /** 部位の置き場所。C# の FaceConstraints と同じ順で、ぶつかる組だけを押し戻す */
  const layoutOf = (recipe) => {
    const s = (key) => signed(recipe, key);
    const eye = eyeOf(recipe), outline = outlineOf(recipe);
    const top = Math.min(...eye.map((p) => p[1])), bottom = Math.max(...eye.slice(0, 8).map((p) => p[1]));
    const inner = -Math.min(...eye.map((p) => p[0])), outer = Math.max(...eye.slice(0, 8).map((p) => p[0]));
    const at = { eye, outline, eyeY: 8, hits: [] };
    const hold = (value, low, high, name) => { const next = clamp(value, low, Math.max(low, high)); if (Math.abs(next - value) > 0.01) at.hits.push(name); return next; };
    const faceHalf = outline[1][0];
    at.eyeX = hold(42 + 9 * s('EyeSpacing'), inner + 9, faceHalf - outer - 5, '目の間隔');
    at.browY = hold(-32 - 10 * s('BrowHeight'), -70, at.eyeY + top - 7, '眉の高さ');
    at.browX = 42 + 7 * s('BrowSpacing');
    const chin = outline[5][1];
    at.mouthY = hold(73 - 6 * s('MouthHeight'), 48, chin - 16, '口の高さ');
    at.noseY = hold(50 - 7 * s('NoseHeight'), at.eyeY + bottom + 6, at.mouthY - 13, '鼻の高さ');
    at.chin = chin;
    return at;
  };

  return {
    FIELDS, field, VERSION, createRecipe, setValue, encode, decode, formatCode, RANGES, css, pick, colorOf, shadeOf, lineOf, lightOf, fit,
    OUTLINES, EYES, NOSES, MOUTHS, signed, mix, outlineOf, eyeOf, layoutOf, clamp, lerp, turn,
  };
})();

// ---- 顔を描く ------------------------------------------------------------
Object.assign(DemoFace, (() => {
  const { clamp, lerp, css, colorOf, shadeOf, lineOf, lightOf, signed, mix, layoutOf, NOSES, MOUTHS, fit } = DemoFace;
  const TAU = Math.PI * 2;

  // 点を滑らかに通る線。続きから描くので、上まぶたと下まぶたのように角を残してつなげられる
  const curve = (ctx, points, move = true, tension = 6) => {
    if (move) ctx.moveTo(...points[0]);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i - 1] || points[i], b = points[i], c = points[i + 1], d = points[i + 2] || c;
      ctx.bezierCurveTo(b[0] + (c[0] - a[0]) / tension, b[1] + (c[1] - a[1]) / tension, c[0] - (d[0] - b[0]) / tension, c[1] - (d[1] - b[1]) / tension, c[0], c[1]);
    }
  };
  const mirror = (points) => points.map(([x, y]) => [-x, y]).reverse();
  const smooth01 = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  // 太さの変わる線。まつげ、眉、髪のすじに使う
  const taper = (ctx, points, widths) => {
    const top = [], bottom = [];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / length * widths[i] / 2, ny = (b[0] - a[0]) / length * widths[i] / 2;
      top.push([p[0] + nx, p[1] + ny]); bottom.unshift([p[0] - nx, p[1] - ny]);
    });
    ctx.beginPath(); curve(ctx, top); ctx.lineTo(...bottom[0]); curve(ctx, bottom, false); ctx.closePath();
  };
  const between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

  // ---- 髪 ----------------------------------------------------------------
  // front: 前髪の [先, 谷, 先, 谷, … 先]（左から右）。part: 分け目。side: 横髪の先の高さ。back: 後ろ髪の種類
  const HAIRS = [
    null,
    { name: 'ミディアム', part: 20, side: 66, sideWidth: 20, back: 'medium', front: [[-80, 26], [-68, -34], [-63, 2], [-44, -46], [-22, 0], [-8, -44], [6, -16], [18, -58], [50, -22], [60, -46], [70, 4], [76, -28], [84, 28]] },
    { name: 'ショート', part: -14, side: 22, sideWidth: 15, back: 'short', front: [[-86, 10], [-72, -36], [-64, -8], [-46, -52], [-30, -18], [-16, -54], [2, -6], [18, -50], [34, -16], [48, -50], [64, -6], [74, -34], [86, 12]] },
    { name: 'ボブ', part: 0, side: 84, sideWidth: 25, back: 'bob', front: [[-76, -4], [-66, -30], [-54, -17], [-44, -34], [-32, -18], [-21, -36], [-10, -17], [0, -37], [10, -17], [21, -36], [32, -18], [44, -34], [54, -17], [66, -30], [76, -4]] },
    { name: 'ロング', part: 0, side: 128, sideWidth: 21, back: 'long', front: [[-82, 34], [-72, -26], [-66, 4], [-50, -52], [-27, -12], [-6, -92], [0, -100], [6, -92], [27, -12], [50, -52], [66, 4], [72, -26], [82, 34]] },
    { name: 'ツインテール', part: -10, side: 74, sideWidth: 16, back: 'twin', front: [[-82, 20], [-70, -32], [-60, -10], [-46, -44], [-24, -4], [-10, -46], [8, -14], [22, -48], [38, -14], [50, -44], [64, -4], [74, -30], [84, 22]] },
    { name: 'ポニーテール', part: 26, side: 88, sideWidth: 14, back: 'pony', front: [[-84, 32], [-72, -30], [-62, 2], [-42, -50], [-14, -8], [4, -56], [16, -34], [28, -72], [58, -26], [66, -44], [74, 0], [78, -22], [86, 30]] },
    { name: 'ウルフ', part: 8, side: 58, sideWidth: 19, back: 'wolf', front: [[-88, 24], [-74, -30], [-66, 0], [-52, -44], [-40, -14], [-28, -50], [-8, 4], [8, -46], [22, -14], [34, -52], [56, -10], [68, -38], [88, 26]] },
    { name: 'かきあげ', part: -52, side: 6, sideWidth: 12, back: 'swept', front: [[-88, -4], [-80, -52], [-74, -34], [-66, -92], [-20, -96], [10, -92], [30, -58], [44, -78], [60, -34], [70, -58], [88, 2]] },
  ];
  const stretch = (y, amount, anchor = -140) => anchor + (y - anchor) * amount;
  const cap = (style) => (style.back === 'swept'
    ? [[-94, -16], [-101, -66], [-90, -120], [-58, -158], [-10, -176], [44, -170], [88, -134], [105, -74], [96, -16]]
    : [[-95, -14], [-103, -64], [-87, -121], [-47, -154], [0, -164], [47, -154], [87, -121], [103, -64], [95, -14]]);
  const frontPath = (ctx, style, amount, dy = 0) => {
    const top = cap(style), points = style.front.map(([x, y]) => [x, stretch(y, amount) + dy]), last = points.at(-1);
    ctx.beginPath(); curve(ctx, top);
    ctx.quadraticCurveTo(top.at(-1)[0] - 2, lerp(top.at(-1)[1], last[1], 0.6), ...last);
    for (let i = points.length - 1; i > 0; i -= 2) {
      const tip = points[i], valley = points[i - 1], next = points[i - 2];
      // 先は細く、付け根はふくらむ。分け目から外へ流れる向きに曲げる
      const lean = Math.sign(tip[0] - style.part) * 3;
      ctx.quadraticCurveTo(lerp(tip[0], valley[0], 0.62) + lean, lerp(tip[1], valley[1], 0.45), ...valley);
      ctx.quadraticCurveTo(lerp(valley[0], next[0], 0.18) + lean, lerp(valley[1], next[1], 0.62), ...next);
    }
    ctx.quadraticCurveTo(top[0][0] + 2, lerp(top[0][1], points[0][1], 0.6), ...top[0]);
    ctx.closePath();
  };
  const lockPath = (ctx, side, x, top, bottom, width, bend = 0) => {
    ctx.beginPath();
    ctx.moveTo(side * (x - width * 0.35), top);
    ctx.bezierCurveTo(side * (x + width * 0.75), top + 10, side * (x + width * 0.75 + bend), lerp(top, bottom, 0.6), side * (x - width * 0.35 + bend), bottom);
    ctx.bezierCurveTo(side * (x - width * 0.3 + bend), lerp(top, bottom, 0.82), side * (x - width * 0.62), lerp(top, bottom, 0.5), side * (x - width * 0.35), top);
    ctx.closePath();
  };
  const backPath = (ctx, kind, amount) => {
    const y = (v) => stretch(v, amount, -20);
    ctx.beginPath();
    const both = (points, tips) => { curve(ctx, points); curve(ctx, tips, false); ctx.closePath(); };
    if (kind === 'short' || kind === 'swept') { curve(ctx, [[-92, -60], [-97, 0], [-86, y(36)], [-62, y(66)], [0, y(80)], [62, y(66)], [86, y(36)], [97, 0], [92, -60]]); ctx.closePath(); }
    else if (kind === 'bob') both([[-60, -140], [-104, -50], [-111, y(30)], [-106, y(78)], [-86, y(103)]], [[-86, y(103)], [-40, y(100)], [0, y(98)], [40, y(100)], [86, y(103)], [106, y(78)], [111, y(30)], [104, -50], [60, -140]]);
    else if (kind === 'medium' || kind === 'wolf') {
      const w = kind === 'wolf' ? 1.06 : 1;
      ctx.moveTo(-60, -140); ctx.bezierCurveTo(-112, -90, -106, y(20), -104 * w, y(70));
      const tips = kind === 'wolf' ? [[-126, 112], [-92, 98], [-96, 142], [-66, 118], [-52, 156], [-24, 128], [0, 150], [24, 128], [52, 156], [66, 118], [96, 142], [92, 98], [126, 112]]
        : [[-112, 104], [-88, 100], [-84, 130], [-62, 112], [-44, 134], [-20, 116], [0, 130], [20, 116], [44, 134], [62, 112], [84, 130], [88, 100], [112, 104]];
      let from = [-104 * w, 70];
      for (const [x, v] of tips) { ctx.quadraticCurveTo(lerp(from[0], x, 0.3), y(lerp(from[1], v, 0.75)), x, y(v)); from = [x, v]; }
      ctx.quadraticCurveTo(106 * w, y(90), 104 * w, y(70)); ctx.bezierCurveTo(106, y(20), 112, -90, 60, -140); ctx.closePath();
    } else { // long, twin, pony の頭まわり
      const low = 236;
      if (kind !== 'long') { curve(ctx, [[-60, -140], [-99, -60], [-96, 4], [-80, 40], [0, 60], [80, 40], [96, 4], [99, -60], [60, -140]]); ctx.closePath(); return; }
      both([[-60, -140], [-102, -50], [-105, y(lerp(0, low, 0.4))], [-108, y(low * 0.8)], [-94, y(low)]], [[-94, y(low)], [-60, y(low * 0.97)], [-30, y(low * 1.03)], [0, y(low * 0.98)], [30, y(low * 1.03)], [60, y(low * 0.97)], [94, y(low)], [108, y(low * 0.8)], [105, y(lerp(0, low, 0.4))], [102, -50], [60, -140]]);
    }
  };
  const tailPath = (ctx, side, x, y, length, swing, width) => {
    ctx.beginPath();
    ctx.moveTo(side * x, y);
    ctx.bezierCurveTo(side * (x + swing + width), y - 26, side * (x + swing + width * 1.15), y + length * 0.55, side * (x + swing * 0.8), y + length);
    ctx.bezierCurveTo(side * (x + swing * 0.72), y + length * 0.86, side * (x + swing * 0.62), y + length * 0.9, side * (x + swing * 0.42), y + length * 0.93);
    ctx.bezierCurveTo(side * (x + swing * 0.5 - width * 0.35), y + length * 0.55, side * (x + 2), y + length * 0.3, side * x, y + 8);
    ctx.closePath();
  };
  // 根元から先へ、2色を混ぜる。割合と境目のなめらかさは、テクスチャに焼くときも同じ式を使う
  const hairFill = (ctx, recipe, tone, top, bottom) => {
    const a = tone(colorOf(recipe, 'Hair')), ratio = recipe.HairAccentRatio / 100;
    if (!ratio) return css(a);
    const b = tone(colorOf(recipe, 'HairAccent')), gradient = ctx.createLinearGradient(0, top, 0, bottom);
    const start = 1 - ratio, soft = 0.02 + 0.5 * recipe.HairAccentSmooth / 100;
    for (let i = 0; i <= 10; i++) { const t = lerp(start - soft / 2, start + soft / 2, i / 10); if (t >= 0 && t <= 1) gradient.addColorStop(t, css(a, 1 - 0)); }
    const stops = ctx.createLinearGradient(0, top, 0, bottom);
    for (let i = 0; i <= 24; i++) {
      const v = i / 24, t = smooth01((v - (start - soft / 2)) / soft);
      stops.addColorStop(v, css(fit({ l: lerp(a.l, b.l, t), c: lerp(a.c, b.c, t), h: a.h + (((b.h - a.h + 540) % 360) - 180) * t })));
    }
    return stops;
  };

  // ---- 化粧の柄 -----------------------------------------------------------
  // どれも -1〜1 の正方形に描く。place は選んだときの置き場所（X, Y, 大きさ、対称）
  const circle = (ctx, x, y, r) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); };
  const STAMPS = [
    null,
    { name: 'ほくろ', place: [68, 47, 8, 0], draw(ctx) { circle(ctx, 0, 0, 0.8); } },
    { name: 'そばかす', place: [67, 57, 32, 1], draw(ctx) { [[-0.7, 0.1], [-0.35, -0.25], [-0.1, 0.25], [0.2, -0.1], [0.5, 0.2], [0.8, -0.2], [0.05, -0.45], [-0.5, 0.45]].forEach(([x, y], i) => circle(ctx, x, y, 0.055 + 0.022 * (i % 3))); } },
    { name: 'アイシャドウ', place: [74, 36, 42, 1], soft: 0.35, draw(ctx) { ctx.moveTo(-0.95, 0.3); ctx.bezierCurveTo(-0.7, -0.5, 0.5, -0.75, 1, -0.15); ctx.bezierCurveTo(0.8, 0.3, 0.55, 0.3, 0.4, 0.1); ctx.bezierCurveTo(0, -0.12, -0.5, -0.05, -0.95, 0.3); } },
    { name: 'はね線', place: [81, 42, 26, 1], draw(ctx) { ctx.moveTo(-1, 0.4); ctx.quadraticCurveTo(0.1, 0.35, 1, -0.55); ctx.quadraticCurveTo(0.2, 0.75, -1, 0.4); } },
    { name: 'チーク', place: [77, 58, 34, 1], soft: 0.9, draw(ctx) { ctx.ellipse(0, 0, 0.8, 0.45, 0, 0, TAU); } },
    { name: '頬の線', place: [81, 57, 34, 1], draw(ctx) { [-0.3, 0.4].forEach((y, i) => { const w = 1 - i * 0.25; ctx.moveTo(w, y - 0.32); ctx.quadraticCurveTo(0, y - 0.2, -w, y + 0.16); ctx.quadraticCurveTo(0, y + 0.06, w, y - 0.32); }); } },
    { name: 'しずく', place: [70, 54, 22, 1], draw(ctx) { ctx.moveTo(0, -1); ctx.bezierCurveTo(0.2, -0.3, 0.55, 0.1, 0.5, 0.45); ctx.bezierCurveTo(0.42, 1, -0.42, 1, -0.5, 0.45); ctx.bezierCurveTo(-0.55, 0.1, -0.2, -0.3, 0, -1); } },
    { name: '星', place: [77, 56, 22, 0], draw(ctx) { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 0.42 : 1; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); } },
    { name: '三日月', place: [50, 17, 26, 0], draw(ctx) { ctx.arc(0, 0, 0.9, 0.25 * Math.PI, 1.75 * Math.PI); ctx.bezierCurveTo(-0.15, -0.75, -0.15, 0.75, Math.cos(0.25 * Math.PI) * 0.9, Math.sin(0.25 * Math.PI) * 0.9); circle(ctx, 0.42, 0, 0.17); } },
    { name: '傷あと', place: [74, 47, 46, 0], draw(ctx) { ctx.moveTo(0.25, -1); ctx.quadraticCurveTo(0.12, 0, -0.2, 1); ctx.quadraticCurveTo(-0.05, 0, 0.25, -1); [-0.45, 0.1, 0.55].forEach((y) => { ctx.moveTo(-0.22, y - 0.05); ctx.quadraticCurveTo(0, y + 0.02, 0.26, y - 0.1); ctx.quadraticCurveTo(0, y + 0.1, -0.22, y - 0.05); }); } },
    { name: '花びら', place: [79, 59, 28, 0], draw(ctx) { for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2, x = Math.cos(a), y = Math.sin(a); ctx.moveTo(x * 0.12, y * 0.12); ctx.bezierCurveTo(x * 0.5 - y * 0.6, y * 0.5 + x * 0.6, x * 1.1 - y * 0.3, y * 1.1 + x * 0.3, x * 0.86, y * 0.86); ctx.bezierCurveTo(x * 1.1 + y * 0.3, y * 1.1 - x * 0.3, x * 0.5 + y * 0.6, y * 0.5 - x * 0.6, x * 0.12, y * 0.12); } } },
  ];
  const makeupAt = (recipe, slot) => {
    const get = (name) => recipe[`M${slot}${name}`];
    return { x: (get('X') - 50) * 1.8, y: -70 + get('Y') * 1.9, size: 3 + get('Size') * 0.62, angle: get('Angle') * TAU / 72, flipX: get('Flip') & 1 ? -1 : 1, flipY: get('Flip') & 2 ? -1 : 1 };
  };
  const drawMakeup = (ctx, recipe, slot, night) => {
    const stamp = STAMPS[recipe[`Makeup${slot}`]];
    if (!stamp) return;
    const get = (name) => recipe[`M${slot}${name}`], at = makeupAt(recipe, slot), base = colorOf(recipe, `M${slot}`), alpha = get('Opacity') / 100;
    for (const side of get('IsSymmetric') ? [1, -1] : [1]) {
      ctx.save();
      ctx.scale(side, 1); ctx.translate(at.x, at.y); ctx.rotate(at.angle); ctx.scale(at.size * at.flipX, at.size * at.flipY);
      ctx.globalAlpha = alpha;
      const relief = get('Relief') / 10, metal = get('Metal') / 10, gloss = get('Gloss') / 10, emission = get('Emission') / 10;
      const shape = (dx, dy, style) => { ctx.save(); ctx.translate(dx, dy); ctx.beginPath(); stamp.draw(ctx); ctx.fillStyle = style; ctx.fill(); ctx.restore(); };
      if (stamp.soft) { ctx.shadowColor = 'transparent'; ctx.filter = 'none'; }
      if (relief) { const d = 1.6 * relief / at.size; shape(d, d, css(shadeOf(colorOf(recipe, 'Skin'), true, 2), 0.8)); shape(-d * 0.7, -d * 0.7, css(lightOf(base, 0.22), 0.9)); }
      let fill = css(base);
      if (metal || gloss) {
        fill = ctx.createLinearGradient(-0.8, -1, 0.8, 1);
        const dark = shadeOf(base, false, 2), light = lightOf(base, 0.12 + 0.3 * Math.max(metal, gloss));
        fill.addColorStop(0, css(light)); fill.addColorStop(0.35, css(base)); fill.addColorStop(0.55, css(metal > 0.2 ? dark : base)); fill.addColorStop(0.68, css(light)); fill.addColorStop(1, css(metal > 0.2 ? dark : base));
      }
      if (stamp.soft) {
        // ぼかした柄は、少しずつ大きさを変えて重ねる
        const layers = 9;
        for (let i = 0; i < layers; i++) { ctx.save(); const k = 1 + stamp.soft * (0.5 - i / layers); ctx.scale(k, k); ctx.globalAlpha = alpha * 1.5 / layers; ctx.beginPath(); stamp.draw(ctx); ctx.fillStyle = fill; ctx.fill(); ctx.restore(); }
      } else shape(0, 0, fill);
      if (emission) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * emission * (night ? 0.55 : 0.3); ctx.shadowColor = css(base); ctx.shadowBlur = 14 * emission; shape(0, 0, css(base)); }
      ctx.restore();
    }
  };

  // ---- 眉・目・鼻・口 ------------------------------------------------------
  // 眉頭、中央、眉尻の位置と太さ
  const BROWS = [
    { name: '標準', points: [[-18, 3], [2, -3], [23, 3]], widths: [5, 5.4, 1] },
    { name: '細い弓', points: [[-18, 2], [3, -6], [24, 3]], widths: [2.4, 2.8, 0.6] },
    { name: 'まっすぐ', points: [[-19, 0], [2, -1], [23, 0]], widths: [5.4, 5.6, 2] },
    { name: 'りりしい', points: [[-18, 6], [4, -2], [25, -7]], widths: [4.2, 6.4, 1.2] },
    { name: 'さがり', points: [[-17, -4], [3, -3], [22, 6]], widths: [4.6, 5, 1.2] },
    { name: '太い', points: [[-20, 2], [1, -3], [22, 2]], widths: [8.4, 9, 3] },
    { name: '短い', points: [[-12, 1], [0, -2], [12, 1]], widths: [6.4, 7, 3.4] },
    { name: '角のある', points: [[-19, 5], [9, -7], [25, 3]], widths: [4.4, 6, 0.8] },
  ];
  const drawBrow = (ctx, recipe, at, side, mood, alpha = 1) => {
    const s = (key) => signed(recipe, key), brow = BROWS[clamp(recipe.Brow, 0, BROWS.length - 1)];
    const width = 1 + 0.22 * s('BrowWidth'), thick = 1 + 0.55 * s('BrowThickness');
    ctx.save(); ctx.translate(side * at.browX, at.browY + (mood.brow || 0)); ctx.scale(side, 1); ctx.rotate(-0.28 * s('BrowAngle') + (mood.browAngle || 0));
    taper(ctx, brow.points.map(([x, y]) => [x * width, y]), brow.widths.map((w) => w * thick));
    ctx.globalAlpha = alpha * recipe.BrowOpacity / 100; ctx.fillStyle = css(colorOf(recipe, 'Brow')); ctx.fill(); ctx.restore();
  };
  const HIGHLIGHTS = ['丸い光', 'たて長', '三日月', '窓', '星', '二つ', 'しずく', 'なし'];
  const drawHighlight = (ctx, kind, rx, ry) => {
    ctx.fillStyle = '#fff'; ctx.beginPath();
    const x = -rx * 0.36, y = -ry * 0.42;
    if (kind === 0) { ctx.ellipse(x, y, rx * 0.33, ry * 0.27, -0.3, 0, TAU); }
    else if (kind === 1) ctx.ellipse(x, y + 1, rx * 0.2, ry * 0.38, 0.12, 0, TAU);
    else if (kind === 2) { ctx.arc(0, -ry * 0.08, rx * 0.72, Math.PI * 1.02, Math.PI * 1.6); ctx.quadraticCurveTo(-rx * 0.3, -ry * 0.55, -rx * 0.72, -ry * 0.08); }
    else if (kind === 3) { ctx.save(); ctx.translate(x, y); ctx.rotate(-0.12); ctx.rect(-rx * 0.3, -ry * 0.25, rx * 0.27, ry * 0.46); ctx.rect(rx * 0.03, -ry * 0.25, rx * 0.27, ry * 0.46); ctx.restore(); }
    else if (kind === 4) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, r = i % 2 ? 0.14 : 0.46; ctx.lineTo(x + Math.cos(a) * r * rx, y + Math.sin(a) * r * rx); }
    else if (kind === 5) { circle(ctx, x, y, rx * 0.26); circle(ctx, x + rx * 0.62, y + ry * 0.12, rx * 0.15); }
    else if (kind === 6) { ctx.moveTo(x, y - ry * 0.36); ctx.quadraticCurveTo(x + rx * 0.42, y + ry * 0.12, x, y + ry * 0.2); ctx.quadraticCurveTo(x - rx * 0.42, y + ry * 0.12, x, y - ry * 0.36); }
    ctx.fill();
    if (kind < 7) { ctx.globalAlpha *= 0.85; ctx.beginPath(); ctx.ellipse(rx * 0.36, ry * 0.46, rx * 0.17, ry * 0.12, -0.4, 0, TAU); ctx.fill(); }
  };
  const drawEye = (ctx, recipe, at, side, mood, look) => {
    const s = (key) => signed(recipe, key);
    // 閉じる量は「今の目がどれだけ開いているか」で決める。形を変えても、ちょうど閉じる
    const open = clamp(mood.open ?? 1, 0, 1.25), smile = mood.lower || 0;
    const p = at.eye.map((q) => [...q]);
    const middle = (i) => p[[5, 6, 7][i]];
    [1, 2, 3].forEach((i) => { const under = middle(3 - i); const closed = between(p[i], [p[i][0], under[1] - 1], 1); p[i] = between(closed, p[i], open); });
    if (open < 1) { p[8] = between([p[8][0], p[4][1] + 3], p[8], open); p[4] = between([p[4][0], p[4][1] + 3], p[4], open); }
    [5, 6, 7].forEach((i) => { p[i][1] -= smile * 6; });
    const upper = [p[0], p[1], p[2], p[3], p[4]], lower = [p[4], p[5], p[6], p[7], p[0]];
    const isRight = side < 0, own = isRight && recipe.IsRightEyeSeparate ? 'Right' : 'Left';
    const skin = colorOf(recipe, 'Skin'), lash = colorOf(recipe, 'Lash');
    ctx.save(); ctx.translate(side * at.eyeX, at.eyeY); ctx.scale(side, 1);

    // くぼみの影
    const depth = 0.16 + 0.34 * clamp(0.5 - s('EyeDepth') * 0.5);
    ctx.save(); ctx.globalAlpha = depth; taper(ctx, [[p[0][0] + 1, p[0][1] - 6], [p[1][0], p[1][1] - 6], [p[2][0], p[2][1] - 6.5], [p[3][0], p[3][1] - 5], [p[4][0], p[4][1] - 3]], [0.4, 4, 5, 4.4, 0.6]); ctx.fillStyle = css(shadeOf(skin, true, 2)); ctx.fill(); ctx.restore();

    // 白目と虹彩
    ctx.save(); ctx.beginPath(); curve(ctx, upper); curve(ctx, lower, false); ctx.closePath(); ctx.clip();
    const sclera = colorOf(recipe, `Sclera${own}`);
    ctx.fillStyle = css(sclera); ctx.fillRect(-60, -60, 120, 120);
    const iris = colorOf(recipe, `Iris${own}`), size = 1 + 0.26 * s(`Iris${own}Size`);
    const bodySize = 1 + 0.16 * s('EyeSize');
    const tall = clamp((at.eye[6][1] - at.eye[2][1]) / 38, 0.72, 1.16), rx = 15.6 * lerp(1, tall, 0.45) * size * bodySize * (mood.iris || 1), ry = 19.6 * tall * size * bodySize * (mood.iris || 1);
    const base = [at.eye[2], at.eye[6]], cx = 0.5 + (look?.x || 0) * 5 * side, cy = (base[0][1] * 0.47 + base[1][1] * 0.53) - 0.5 + (look?.y || 0) * 4;
    ctx.save(); ctx.translate(cx, cy);
    const dark = shadeOf(iris, false, 3), glow = lightOf({ ...iris, h: (iris.h + 12) % 360 }, 0.17);
    let g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, css(shadeOf(iris, false, 4))); g.addColorStop(0.42, css(shadeOf(iris, false, 1))); g.addColorStop(0.72, css(iris)); g.addColorStop(1, css(glow));
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    // 下側の明るい三日月。瞳が濡れて見える
    ctx.beginPath(); ctx.ellipse(0, ry * 0.52, rx * 0.72, ry * 0.4, 0, 0, TAU); ctx.fillStyle = css(glow, 0.75); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, ry * 0.3, rx * 0.66, ry * 0.42, 0, 0, TAU); ctx.fillStyle = css(shadeOf(iris, false, 1), 0.7); ctx.fill();
    ctx.strokeStyle = css(lightOf(iris, 0.12), 0.35); ctx.lineWidth = 0.7; ctx.beginPath();
    for (let i = 0; i < 13; i++) { const a = lerp(0.1, Math.PI - 0.1, i / 12); ctx.moveTo(Math.cos(a) * rx * 0.5, Math.sin(a) * ry * 0.5); ctx.lineTo(Math.cos(a) * rx * 0.86, Math.sin(a) * ry * 0.86); }
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 1.5; ctx.strokeStyle = css(shadeOf(dark, false, 1)); ctx.beginPath(); ctx.ellipse(0, 0, rx - 0.7, ry - 0.7, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, ry * 0.02, rx * 0.4, ry * 0.42, 0, 0, TAU); ctx.fillStyle = css(shadeOf(dark, false, 2)); ctx.fill();
    ctx.restore();
    // まぶたが落とす影
    ctx.save(); ctx.globalAlpha = 0.34; ctx.beginPath(); curve(ctx, upper); ctx.lineTo(p[4][0], p[4][1] + 3); curve(ctx, [[p[4][0], p[4][1] + 3], [p[3][0], p[3][1] + 7], [p[2][0], p[2][1] + 7.5], [p[1][0], p[1][1] + 7], [p[0][0], p[0][1] + 2]], false); ctx.closePath(); ctx.fillStyle = css(fit({ l: 0.42, c: 0.07, h: 290 })); ctx.fill(); ctx.restore();
    // 左右の光は同じ側に入れる。反転したままにすると、目が別々の方を向いて見える
    ctx.save(); ctx.translate(cx, cy); ctx.scale(side, 1); if (open > 0.35) drawHighlight(ctx, recipe.EyeHighlight, rx, ry); ctx.restore();
    ctx.restore();

    // 二重の線
    if (open > 0.3) { taper(ctx, [[p[1][0] - 2, p[1][1] - 4.5], [p[2][0], p[2][1] - 6.2], [p[3][0] + 1, p[3][1] - 5], [p[4][0] + 1, p[4][1] - 4]], [0.3, 1.1, 1.2, 0.3]); ctx.fillStyle = css(shadeOf(skin, true, 4), 0.8); ctx.fill(); }
    // 上まつげ。目尻へ向かって太くし、最後にはねる
    const dense = 1 + 0.45 * s('LashDensity'), long = 1 + 0.7 * s('LashLength');
    ctx.fillStyle = css(lash);
    const wing = between(p[4], p[8], 0.9 * clamp(long, 0.3, 1.7));
    taper(ctx, [[p[0][0] - 1.5, p[0][1] + 1], p[1], p[2], p[3], [p[4][0] - 0.5, p[4][1] - 1], wing], [0.8, 3.1 * dense, 4 * dense, 4.6 * dense, 4.4 * dense, 0.3]); ctx.fill();
    const flick = (from, dx, dy, w) => { ctx.beginPath(); ctx.moveTo(from[0] - w, from[1] - 1); ctx.quadraticCurveTo(from[0] + dx * 0.3 * long, from[1] + dy * 0.7 * long, from[0] + dx * long, from[1] + dy * long); ctx.quadraticCurveTo(from[0] + dx * 0.6 * long, from[1] + dy * 0.2 * long, from[0] + w, from[1] + 1); ctx.fill(); };
    if (open > 0.4) { flick(p[3], 9, -7, 2.4); flick(between(p[3], p[4], 0.55), 9.5, -5.5, 2.4); if (dense > 1.1) flick(between(p[2], p[3], 0.5), 5, -7, 2); } else { flick(between(p[3], p[4], 0.5), 6, 4, 2); flick(p[3], 4, 5, 2); }
    // 下まつげは目尻側だけ
    taper(ctx, [[p[4][0] - 1, p[4][1] + 1], p[5], p[6], between(p[6], p[7], 0.8)], [1.2, 1.7 * dense, 1, 0.2]); ctx.globalAlpha = 0.8; ctx.fill();
    ctx.restore();
  };
  const drawNose = (ctx, recipe, at) => {
    const s = (key) => signed(recipe, key), [w, h, bridge, shine, nostril, round] = mix(NOSES, recipe, 'Nose');
    const skin = colorOf(recipe, 'Skin'), width = w * (1 + 0.35 * s('NoseWidth')), up = 2.5 * s('NoseAngle'), depth = 1 + 0.5 * s('NoseDepth');
    ctx.save(); ctx.translate(0, at.noseY);
    ctx.fillStyle = css(shadeOf(skin, true, 2), 0.9);
    ctx.beginPath(); ctx.moveTo(-width * 0.2, -h * 0.2 - up); ctx.quadraticCurveTo(width * 0.6, h * 0.1 - up, width, -h * 0.35); ctx.quadraticCurveTo(width * (0.5 + 0.3 * round), h * 0.8 * depth, -width * 0.35, h * 0.42); ctx.quadraticCurveTo(-width * 0.1, h * 0.1, -width * 0.2, -h * 0.2 - up); ctx.fill();
    if (bridge > 1) { taper(ctx, [[3.4, -h - 3], [4.4, -h - bridge * 0.55 - 3], [6, -h - bridge - 4]], [2 * depth, 1.6 * depth, 0.2]); ctx.fillStyle = css(shadeOf(skin, true, 1), 0.75); ctx.fill(); }
    if (nostril > 0.5) { const n = nostril * (1 + 0.5 * s('NostrilWidth')); ctx.strokeStyle = css(shadeOf(skin, true, 4), 0.75); ctx.lineWidth = 1; ctx.beginPath(); for (const side of [-1, 1]) { ctx.moveTo(side * (width * 0.55 + n * 0.5), 1); ctx.quadraticCurveTo(side * (width * 0.7 + n), 0, side * (width * 0.62 + n), -3); } ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(-1.6, -h * 0.75 - up - 1, 1.6, 1.3, -0.5, 0, TAU); ctx.fillStyle = `rgba(255,255,255,${0.75 * shine})`; ctx.fill();
    ctx.restore();
  };
  const drawMouth = (ctx, recipe, at, mood) => {
    const s = (key) => signed(recipe, key), skin = colorOf(recipe, 'Skin');
    let [w, corner, mid, upper, lower, peak] = mix(MOUTHS, recipe, 'Mouth');
    w *= 1 + 0.24 * s('MouthWidth'); corner -= 4 * s('MouthCorner') + (mood.mouth || 0) * 3; const thick = 1 + 0.7 * s('LipThickness'); upper *= thick; lower *= thick;
    const open = mood.mouthOpen || 0, line = css(lineOf(shadeOf(skin, true, 1))), y = at.mouthY;
    if (mood.mouthWide) w *= mood.mouthWide;
    const lip = fit({ l: skin.l * 0.8, c: Math.min(0.13, skin.c + 0.055), h: 18 });
    ctx.save(); ctx.translate(0, y);
    const seam = [[-w, corner], [-w * 0.45, mid * 0.75 - 0.4], [0, mid + peak * 0.35], [w * 0.45, mid * 0.75 - 0.4], [w, corner]];
    // 唇の色は薄く。線よりも先に置く
    ctx.globalAlpha = 0.5;
    ctx.beginPath(); curve(ctx, seam); curve(ctx, [[w, corner], [w * 0.35, mid - upper - peak * 0.35], [0, mid - upper + peak * 0.6], [-w * 0.35, mid - upper - peak * 0.35], [-w, corner]], false); ctx.fillStyle = css(lip); ctx.fill();
    ctx.beginPath(); curve(ctx, seam.map(([x, v]) => [x, v + open * (1 - (x / w) ** 2) * 13])); curve(ctx, [[w * 0.9, corner + 1], [w * 0.42, mid + lower + open * 12], [0, mid + lower * 1.15 + open * 14], [-w * 0.42, mid + lower + open * 12], [-w * 0.9, corner + 1]], false); ctx.fill();
    ctx.globalAlpha = 1;
    if (open > 0.05) {
      const bottom = [[w * 0.94, corner + 0.5], [w * 0.55, mid + open * 10.5], [0, mid + open * 14], [-w * 0.55, mid + open * 10.5], [-w * 0.94, corner + 0.5]];
      ctx.save(); ctx.beginPath(); curve(ctx, seam); curve(ctx, bottom, false); ctx.closePath(); ctx.fillStyle = '#7c2f3a'; ctx.fill(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(0, mid + open * 15, w * 0.6, open * 7, 0, 0, TAU); ctx.fillStyle = '#e5868a'; ctx.fill();
      ctx.beginPath(); curve(ctx, seam); ctx.lineTo(w, corner + 2); curve(ctx, [[w, corner + 1.5], [w * 0.45, mid + 2.6], [0, mid + 3], [-w * 0.45, mid + 2.6], [-w, corner + 1.5]], false); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
      ctx.strokeStyle = line; ctx.lineWidth = 1.2; ctx.beginPath(); curve(ctx, bottom); ctx.stroke();
    }
    taper(ctx, seam, [1.1, 1.5, 1.7, 1.5, 1.1]); ctx.fillStyle = line; ctx.fill();
    ctx.beginPath(); ctx.arc(-w, corner, 0.9, 0, TAU); ctx.arc(w, corner, 0.9, 0, TAU); ctx.fill();
    if (open < 0.05) { ctx.beginPath(); ctx.ellipse(-1, mid + lower * 0.62 + 1, w * 0.2, 0.9, 0, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill(); taper(ctx, [[-w * 0.3, mid + lower + 3.6], [0, mid + lower + 4.4], [w * 0.3, mid + lower + 3.6]], [0.2, 1.3, 0.2]); ctx.fillStyle = css(shadeOf(skin, true, 2), 0.7); ctx.fill(); }
    ctx.restore();
  };
  const BEARDS = [null, { name: 'あごひげ' }, { name: '輪郭ひげ' }, { name: '無精ひげ' }];
  const MUSTACHES = [null, { name: '口ひげ' }, { name: '細い口ひげ' }];
  const drawBeard = (ctx, recipe, at) => {
    const tone = colorOf(recipe, 'Beard'), o = at.outline;
    ctx.fillStyle = css(tone, 0.92);
    if (recipe.Beard === 1) { ctx.beginPath(); curve(ctx, [[-11, at.mouthY + 13], [0, at.mouthY + 11], [11, at.mouthY + 13], [13, at.chin - 6], [0, at.chin + 9], [-13, at.chin - 6], [-11, at.mouthY + 13]]); ctx.fill(); }
    if (recipe.Beard === 2 || recipe.Beard === 3) {
      ctx.save(); if (recipe.Beard === 3) ctx.globalAlpha = 0.22;
      ctx.beginPath(); curve(ctx, [...o, ...mirror(o).slice(1)]); const k = recipe.Beard === 3 ? 0.6 : 0.8;
      curve(ctx, [[-o[1][0], -10], [-o[2][0] * 0.93, 40], [-o[3][0] * k, at.mouthY - 4], [-20, at.mouthY + 13], [0, at.mouthY + 11], [20, at.mouthY + 13], [o[3][0] * k, at.mouthY - 4], [o[2][0] * 0.93, 40], [o[1][0], -10]], false); ctx.fill('evenodd'); ctx.restore();
    }
    if (recipe.Mustache) { const w = recipe.Mustache === 1 ? 4.6 : 2; for (const side of [-1, 1]) { taper(ctx, [[side * 1, at.mouthY - 8], [side * 10, at.mouthY - 7.4], [side * 20, at.mouthY - 2]], [w, w, 0.4]); ctx.fill(); } }
  };

  const MOODS = {
    calm: { name: '標準' },
    smile: { name: '笑顔', mouth: 0.9, mouthOpen: 0.85, mouthWide: 1.15, lower: 0.7, open: 0.86, brow: -2 },
    closed: { name: '目を閉じる', open: 0, mouth: 0.5 },
    surprise: { name: '驚き', open: 1.12, brow: -8, iris: 0.84, mouthOpen: 0.75, mouthWide: 0.55 },
    angry: { name: '怒り', open: 0.78, brow: 5, browAngle: 0.26, mouth: -1.4 },
  };
  const LIGHTS = {
    studio: { name: '標準', sky: ['#dfeaf4', '#f6f1ea'], tint: null, side: 0.25 },
    day: { name: '昼', sky: ['#7dbcf0', '#d9f0fb'], tint: ['#fffaf0', '#f0f4ff'], side: 0.5, rim: 'rgba(255,255,255,.55)' },
    dusk: { name: '夕方', sky: ['#5c4a86', '#f7a765'], tint: ['#ffe6cf', '#e2b9bd'], side: 0.9, rim: 'rgba(255,196,120,.8)' },
    night: { name: '夜', sky: ['#0c1530', '#2c4372'], tint: ['#b3c1ee', '#7d90cf'], side: 0.75, rim: 'rgba(150,190,255,.65)' },
  };

  // ---- 顔全体 --------------------------------------------------------------
  /** 顔の中心を原点、目の高さを 0 とする座標で描く。options: { mood, light, look, hideHair, onlyFace, mannequin } */
  const drawHead = (ctx, recipe, options = {}) => {
    const mood = MOODS[options.mood] || MOODS.calm, night = options.light === 'night', side = LIGHTS[options.light || 'studio'].side;
    const at = layoutOf(recipe), o = at.outline, skin = colorOf(recipe, 'Skin'), shade = shadeOf(skin, true), line = css(lineOf(skin));
    const style = options.hideHair ? null : HAIRS[recipe.Hair];
    const frontAmount = 1 + 0.2 * signed(recipe, 'HairFrontLength'), backAmount = 1 + 0.42 * signed(recipe, 'HairBackLength');
    const hair = colorOf(recipe, 'Hair'), hairLine = css(lineOf(hair), 0.9), same = (c) => c, darker = (c) => shadeOf(c), darkest = (c) => shadeOf(c, false, 2);
    const low = style ? { short: 70, swept: 40, bob: 104, medium: 134, wolf: 156, long: 236, twin: 220, pony: 190 }[style.back] : 0;
    const hairBottom = Math.max(30, stretch(low, backAmount, -20));
    const face = () => { ctx.beginPath(); ctx.moveTo(-o[0][0], -60); ctx.bezierCurveTo(-o[0][0], -150, o[0][0], -150, o[0][0], -60); ctx.lineTo(...o[0]); curve(ctx, [...o, ...mirror(o).slice(1)], false); ctx.closePath(); };
    ctx.lineJoin = ctx.lineCap = 'round';

    if (style) {
      if (style.back === 'pony') { tailPath(ctx, 1, 46, -112, 250 * backAmount, 78, 34); ctx.fillStyle = hairFill(ctx, recipe, darker, -120, -112 + 250 * backAmount); ctx.fill(); ctx.strokeStyle = hairLine; ctx.lineWidth = 1.4; ctx.stroke(); }
      if (style.back === 'twin') for (const k of [-1, 1]) { tailPath(ctx, k, 86, -76, 262 * backAmount, 46, 34); ctx.fillStyle = hairFill(ctx, recipe, same, -80, -76 + 262 * backAmount); ctx.fill(); ctx.strokeStyle = hairLine; ctx.lineWidth = 1.4; ctx.stroke(); ctx.strokeStyle = css(shadeOf(hair, false, 2), 0.5); ctx.beginPath(); ctx.moveTo(k * 96, -66); ctx.bezierCurveTo(k * 146, -40, k * 150, 50, k * 126, 130 * backAmount); ctx.stroke(); }
      backPath(ctx, style.back, backAmount); ctx.fillStyle = hairFill(ctx, recipe, darker, -140, hairBottom); ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = hairFill(ctx, recipe, darkest, -140, hairBottom);
      ctx.beginPath(); curve(ctx, [[-74, -20], [-78, 60], [-70, hairBottom], [70, hairBottom], [78, 60], [74, -20]], true, 9); ctx.fill();
      ctx.strokeStyle = css(lineOf(hair), 0.45); ctx.lineWidth = 1; ctx.beginPath(); for (const x of [-94, -84, -58, -44, 44, 58, 84, 94]) { ctx.moveTo(x, 10); ctx.quadraticCurveTo(x * 1.06, hairBottom * 0.5, x * 1.02, hairBottom * (0.86 + (Math.abs(x) % 5) * 0.03)); } ctx.stroke(); ctx.restore();
      backPath(ctx, style.back, backAmount); ctx.strokeStyle = hairLine; ctx.lineWidth = 1.4; ctx.stroke();
    }

    if (!options.onlyFace) {
      // 首と肩
      ctx.beginPath(); ctx.moveTo(-24, 80); ctx.bezierCurveTo(-24, 120, -26, 138, -40, 150); ctx.lineTo(40, 150); ctx.bezierCurveTo(26, 138, 24, 120, 24, 80); ctx.closePath(); ctx.fillStyle = css(skin); ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.save(); ctx.clip(); ctx.beginPath(); curve(ctx, [[-60, 60], [-30, at.chin + 6], [0, at.chin + 15], [30, at.chin + 6], [60, 60]]); ctx.fillStyle = css(shadeOf(skin, true, 2)); ctx.fill(); ctx.restore();
      drawClothes(ctx);
    }
    if (!style || ['short', 'swept', 'pony', 'twin'].includes(style.back)) for (const k of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(k * (o[0][0] - 4), -14); ctx.bezierCurveTo(k * (o[0][0] + 13), -24, k * (o[0][0] + 14), 6, k * (o[1][0] + 3), 24); ctx.quadraticCurveTo(k * (o[1][0] - 2), 28, k * (o[1][0] - 5), 22); ctx.closePath();
      ctx.fillStyle = css(shade); ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k * (o[0][0] + 6), -8); ctx.quadraticCurveTo(k * (o[0][0] + 7), 6, k * (o[0][0] + 1), 14); ctx.strokeStyle = css(shadeOf(skin, true, 4), 0.7); ctx.stroke();
    }

    face(); ctx.fillStyle = css(skin); ctx.fill();
    ctx.save(); ctx.clip();
    // 血色。色を1つに塗っただけの肌は、紙のように見える
    for (const k of [-1, 1]) { const g = ctx.createRadialGradient(k * 52, 44, 2, k * 52, 44, 27); g.addColorStop(0, css(fit({ l: skin.l * 0.93, c: skin.c + 0.055, h: 22 }), 0.42)); g.addColorStop(1, css(skin, 0)); ctx.fillStyle = g; ctx.fillRect(k * 52 - 30, 14, 60, 60); }
    // 質感としわ
    const texture = recipe.SkinTexture, amount = recipe.SkinTextureAmount / 10;
    if (texture && amount) { const random = DemoKit.random(texture * 91), dots = [0, 90, 46, 140, 60, 34][texture], radius = [0, 0.7, 1.3, 0.5, 1, 2.2][texture]; ctx.fillStyle = css(shadeOf(skin, true, 3), 0.5 * amount); for (let i = 0; i < dots; i++) { const x = (random() * 2 - 1) * 80, y = lerp(-70, 105, random()); ctx.beginPath(); ctx.arc(x, y, radius * (0.6 + random() * 0.8), 0, TAU); ctx.fill(); } }
    if (recipe.WrinkleAmount) { ctx.strokeStyle = css(shadeOf(skin, true, 4), 0.75 * recipe.WrinkleAmount / 10); ctx.lineWidth = 1.1; ctx.beginPath(); const kind = recipe.Wrinkle; for (const k of [-1, 1]) { if (kind !== 1) { ctx.moveTo(k * 17, at.noseY + 2); ctx.quadraticCurveTo(k * 27, at.noseY + 10, k * 26, at.mouthY - 1); } if (kind !== 0) { ctx.moveTo(k * (at.eyeX - 14), at.eyeY + 24); ctx.quadraticCurveTo(k * at.eyeX, at.eyeY + 30, k * (at.eyeX + 15), at.eyeY + 23); } if (kind === 3) { ctx.moveTo(k * 28, -58); ctx.quadraticCurveTo(k * 14, -61, 0, -58); } } ctx.stroke(); }
    // 横からの光が作る影の面
    ctx.beginPath(); curve(ctx, [...o.map(([x, y], i) => [x - [-2, 6, 10, 13, 10, -6][i] * (0.55 + side), y - [0, 0, 0, 2, 5, 3][i]])]); ctx.lineTo(0, 170); ctx.lineTo(140, 170); ctx.lineTo(140, -40); ctx.closePath(); ctx.fillStyle = css(shade, 0.85); ctx.fill();
    // 前髪の影
    if (style) { ctx.save(); ctx.translate(2.5, 0); frontPath(ctx, style, frontAmount, 7); ctx.fillStyle = css(shadeOf(skin, true, 1), 0.95); ctx.fill(); ctx.restore(); }
    for (const slot of [0, 1, 2]) drawMakeup(ctx, recipe, slot, night);
    ctx.restore();
    drawBeard(ctx, recipe, at);
    face(); ctx.strokeStyle = line; ctx.lineWidth = 1.5; ctx.stroke();
    drawNose(ctx, recipe, at); drawMouth(ctx, recipe, at, mood);
    for (const k of [1, -1]) drawEye(ctx, recipe, at, k, mood, options.look);
    if (!style) for (const k of [1, -1]) drawBrow(ctx, recipe, at, k, mood);

    const drawFront = (ctx) => {
      const amountSide = backAmount * 0.5 + 0.5, sideBottom = stretch(style.side, amountSide, -40);
      for (const k of [-1, 1]) {
        lockPath(ctx, k, 85, -46, sideBottom, style.sideWidth, -5); ctx.fillStyle = hairFill(ctx, recipe, k > 0 ? darker : same, -140, Math.max(hairBottom, sideBottom)); ctx.fill(); ctx.strokeStyle = hairLine; ctx.lineWidth = 1.2; ctx.stroke();
      }
      frontPath(ctx, style, frontAmount); ctx.fillStyle = hairFill(ctx, recipe, same, -156, Math.max(hairBottom, 60)); ctx.fill();
      ctx.save(); ctx.clip();
      const root = [style.part, -160], points = style.front.map(([x, y]) => [x, stretch(y, frontAmount)]);
      // 束の片側を1段暗くして、厚みを出す。毛は分け目から外へ出て、下へ落ちる
      const flow = (from, t) => { const up = between(from, root, t); return [up, [lerp(from[0], root[0], 0.04), lerp(from[1], root[1], t * 0.72)]]; };
      ctx.fillStyle = hairFill(ctx, recipe, darker, -164, Math.max(hairBottom, 60)); ctx.globalAlpha = 0.85;
      for (let i = 1; i < points.length; i += 2) {
        const valley = points[i], tip = points[i + 1], [up, c] = flow(valley, 0.5 + 0.12 * (i % 3));
        ctx.beginPath(); ctx.moveTo(...valley); ctx.quadraticCurveTo(...c, ...up);
        ctx.quadraticCurveTo(lerp(c[0], tip[0], 0.42), lerp(c[1], tip[1], 0.35), ...tip); ctx.quadraticCurveTo(lerp(valley[0], tip[0], 0.18), lerp(valley[1], tip[1], 0.62), ...valley); ctx.fill();
      }
      for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * 106, -104); ctx.quadraticCurveTo(k * 88, -50, k * 90, 40); ctx.lineTo(k * 120, 40); ctx.closePath(); ctx.fill(); }
      ctx.globalAlpha = 1;
      // 天使の輪
      const shine = lightOf(hair, clamp(0.3 - hair.l * 0.2, 0.05, 0.26)), ring = (x) => -104 + 30 * (x / 90) ** 2;
      ctx.fillStyle = css(shine, 0.85);
      for (const [from, to] of [[-80, -34], [-28, 30], [37, 82]]) {
        const steps = Math.max(3, Math.round((to - from) / 9));
        ctx.beginPath(); ctx.moveTo(from, ring(from)); ctx.quadraticCurveTo((from + to) / 2, ring((from + to) / 2) - 9, to, ring(to));
        for (let i = steps; i > 0; i--) { const x = lerp(from, to, (i - 0.5) / steps), x2 = lerp(from, to, (i - 1) / steps), k = Math.sin(Math.PI * (i - 0.5) / steps); ctx.lineTo(x, ring(x) + (6 + (i * 7 % 5) * 2.2) * k + 1); ctx.lineTo(x2, ring(x2) + 1.5 * k); }
        ctx.closePath(); ctx.fill();
      }
      // 束の線
      ctx.fillStyle = css(lineOf(hair), 0.7);
      for (let i = 1; i < points.length; i += 2) { const [up, c] = flow(points[i], 0.66 + 0.1 * (i % 3)); taper(ctx, [points[i], between(between(points[i], c, 0.5), between(c, up, 0.5), 0.5), up], [2.1, 1.3, 0.2]); ctx.fill(); }
      taper(ctx, [root, [root[0] + (root[0] > 0 ? -6 : 6), root[1] + 12], [root[0] + (root[0] > 0 ? -9 : 9), root[1] + 30]], [2.6, 1.6, 0.2]); ctx.fill();
      ctx.restore();
      frontPath(ctx, style, frontAmount); ctx.strokeStyle = hairLine; ctx.lineWidth = 1.5; ctx.stroke();
      if (style.back === 'twin') for (const k of [-1, 1]) { ctx.beginPath(); ctx.ellipse(k * 91, -72, 6, 11, k * 0.5, 0, TAU); ctx.fillStyle = '#e8573a'; ctx.fill(); ctx.strokeStyle = '#7c2618'; ctx.lineWidth = 1.2; ctx.stroke(); }
      // 眉は前髪の上に薄く重ねる。表情が読めなくなるのを防ぐ
      for (const k of [1, -1]) drawBrow(ctx, recipe, at, k, mood, 0.78);
    };
    if (style && options.frontAlpha === undefined) drawFront(ctx);
    else if (style) {
      // 化粧を選ぶ間は、前髪を透かして額と頬を見せる
      const layer = document.createElement('canvas'), c = layer.getContext('2d');
      layer.width = ctx.canvas.width; layer.height = ctx.canvas.height; c.setTransform(ctx.getTransform()); c.lineJoin = c.lineCap = 'round'; drawFront(c);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = options.frontAlpha; ctx.drawImage(layer, 0, 0); ctx.restore();
      for (const k of [1, -1]) drawBrow(ctx, recipe, at, k, mood);
    }
    return at;
  };
  const drawClothes = (ctx) => {
    ctx.beginPath(); ctx.moveTo(-210, 260); ctx.bezierCurveTo(-190, 190, -140, 172, -62, 152); ctx.lineTo(62, 152); ctx.bezierCurveTo(140, 172, 190, 190, 210, 260); ctx.closePath();
    ctx.fillStyle = '#34507d'; ctx.fill(); ctx.strokeStyle = '#1a2947'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-30, 146); ctx.lineTo(0, 206); ctx.lineTo(30, 146); ctx.lineTo(24, 260); ctx.lineTo(-24, 260); ctx.closePath(); ctx.fillStyle = '#f3efe6'; ctx.fill();
    for (const k of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(k * 27, 126); ctx.quadraticCurveTo(k * 50, 132, k * 66, 154); ctx.lineTo(k * 34, 214); ctx.quadraticCurveTo(k * 8, 186, k * 27, 126); ctx.closePath(); ctx.fillStyle = k > 0 ? '#2b4269' : '#3f5f93'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k * 61, 157); ctx.lineTo(k * 34, 206); ctx.strokeStyle = '#f0b95a'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.strokeStyle = '#1a2947'; ctx.lineWidth = 1.6;
    }
  };

  // 光の色は、描き終えた絵に掛ける。発光する化粧だけは、掛けた後にもう一度足す
  let buffer = null, tinted = null;
  /** 背景、顔、光をまとめて描く。view: { x, y, scale }（顔の中心の位置と倍率） */
  const drawPortrait = (ctx, recipe, view, options = {}) => {
    const light = LIGHTS[options.light || 'studio'], canvas = ctx.canvas, matrix = ctx.getTransform();
    buffer ||= document.createElement('canvas'); tinted ||= document.createElement('canvas');
    for (const c of [buffer, tinted]) { if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; } else c.getContext('2d').clearRect(0, 0, c.width, c.height); }
    const b = buffer.getContext('2d'); b.setTransform(matrix); b.translate(view.x, view.y); b.scale(view.scale, view.scale);
    const at = drawHead(b, recipe, options); b.setTransform(1, 0, 0, 1, 0, 0);
    let source = buffer;
    if (light.tint) {
      const t = tinted.getContext('2d'); t.globalCompositeOperation = 'source-over'; t.drawImage(buffer, 0, 0);
      const g = t.createLinearGradient(0, 0, tinted.width, tinted.height); g.addColorStop(0, light.tint[0]); g.addColorStop(1, light.tint[1]);
      t.globalCompositeOperation = 'multiply'; t.fillStyle = g; t.fillRect(0, 0, tinted.width, tinted.height);
      t.globalCompositeOperation = 'destination-in'; t.drawImage(buffer, 0, 0); t.globalCompositeOperation = 'source-over';
      if (options.light === 'night' && [0, 1, 2].some((i) => recipe[`Makeup${i}`] && recipe[`M${i}Emission`])) { t.setTransform(matrix); t.translate(view.x, view.y); t.scale(view.scale, view.scale); for (const i of [0, 1, 2]) if (recipe[`M${i}Emission`]) drawMakeup(t, recipe, i, true); t.setTransform(1, 0, 0, 1, 0, 0); }
      source = tinted;
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (light.rim) { ctx.save(); ctx.shadowColor = light.rim; ctx.shadowBlur = canvas.width * 0.012; ctx.shadowOffsetX = -canvas.width * 0.004; ctx.drawImage(source, 0, 0); ctx.restore(); }
    ctx.drawImage(source, 0, 0); ctx.restore();
    return at;
  };
  const drawSky = (ctx, w, h, light) => { const g = ctx.createLinearGradient(0, 0, 0, h); LIGHTS[light].sky.forEach((c, i) => g.addColorStop(i, c)); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };

  // ---- 全身 ----------------------------------------------------------------
  /** 体の寸法（cm）。C# の BodyShape と同じ式 */
  const bodyOf = (recipe) => {
    const height = 142 + 48 * recipe.BodyHeight / 19, muscle = recipe.Muscle / 9;
    const head = 25 * (height / 160) ** 0.45 * (1 + 0.14 * signed(recipe, 'HeadSize'));
    const leg = height * 0.51 * (1 + 0.07 * signed(recipe, 'LegLength'));
    return { height, head, leg, muscle, girth: 1 + 0.2 * signed(recipe, 'BodyGirth'), heads: height / head };
  };
  /** 足元を原点に、1cm = scale 画素で全身を描く */
  const drawBody = (ctx, recipe, view, options = {}) => {
    const b = bodyOf(recipe), g = b.girth, m = b.muscle, skin = colorOf(recipe, 'Skin'), up = (y) => -y;
    const neck = b.height - b.head, shoulder = neck - 5.5, hip = b.leg, sw = (15.2 + 3.6 * m) * (0.6 + 0.4 * g), waist = (10 + m) * g, hips = 13.4 * (0.35 + 0.65 * g), line = '#1a2947';
    ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.scale, view.scale); ctx.lineJoin = ctx.lineCap = 'round'; ctx.lineWidth = 0.7; ctx.strokeStyle = line;
    const limb = (points, widths, fill) => { taper(ctx, points.map(([x, y]) => [x, up(y)]), widths); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
    ctx.save(); ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.ellipse(0, 0, 30, 4, 0, 0, TAU); ctx.fillStyle = '#10233f'; ctx.fill(); ctx.restore();
    for (const k of [-1, 1]) {
      limb([[k * 6.8, hip + 3], [k * 7.6, hip * 0.72], [k * 7.4, hip * 0.5], [k * 8, hip * 0.33], [k * 8, 7]], [13.6 * g, (13 + 2 * m) * g, 9.4 * g, (9.6 + 2 * m) * g, 6.8 * g], '#5a6478');
      limb([[k * 8, hip * 0.36], [k * 8, 16], [k * 8.2, 4]], [11.4 * g, 9.6 * g, 8.4 * g], '#7a5138');
      ctx.beginPath(); ctx.moveTo(k * 3.8, 0); ctx.quadraticCurveTo(k * 3.4, up(9), k * 8, up(9)); ctx.quadraticCurveTo(k * 13, up(8), k * 14.5, 0); ctx.closePath(); ctx.fillStyle = '#5f3d2a'; ctx.fill(); ctx.stroke();
      const hand = [k * (sw + 9.5), hip - 3];
      limb([[k * (sw + 8.4), hip + 3], [hand[0], hand[1]], [hand[0] - k * 0.5, hip - 9]], [4.4, 5.4, 2.4], css(skin));
      limb([[k * (sw - 5), shoulder - 1], [k * (sw - 0.6), shoulder - 5], [k * (sw + 2.2), lerp(shoulder, hip, 0.3)], [k * (sw + 5), lerp(shoulder, hip, 0.55)], [k * (sw + 8.4), hip + 4]], [4, 10 * g + 3 * m, (8.8 + 3.6 * m) * g, (7 + 1.4 * m) * g, 6.6 * g], k > 0 ? '#2b4269' : '#34507d');
    }
    limb([[0, neck + 4], [0, shoulder - 2]], [7.4 + 2 * m, 9 + 3 * m], css(shadeOf(skin, true)));
    ctx.beginPath(); ctx.moveTo(-5, up(shoulder + 2)); ctx.quadraticCurveTo(-sw, up(shoulder + 1.5), -sw - 0.8, up(shoulder - 5)); ctx.bezierCurveTo(-sw + 1, up(shoulder - 16), -waist, up(lerp(hip, shoulder, 0.55)), -waist, up(lerp(hip, shoulder, 0.42))); ctx.bezierCurveTo(-waist, up(hip + 10), -hips - 1.5, up(hip + 6), -hips - 2.5, up(hip - 9)); ctx.lineTo(hips + 2.5, up(hip - 9)); ctx.bezierCurveTo(hips + 1.5, up(hip + 6), waist, up(hip + 10), waist, up(lerp(hip, shoulder, 0.42))); ctx.bezierCurveTo(waist, up(lerp(hip, shoulder, 0.55)), sw - 1, up(shoulder - 16), sw + 0.8, up(shoulder - 5)); ctx.quadraticCurveTo(sw, up(shoulder + 1.5), 5, up(shoulder + 2)); ctx.closePath(); ctx.fillStyle = '#34507d'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5, up(shoulder + 2)); ctx.lineTo(0, up(shoulder - 12)); ctx.lineTo(5, up(shoulder + 2)); ctx.closePath(); ctx.fillStyle = '#f3efe6'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, up(shoulder - 12)); ctx.lineTo(0, up(hip - 9)); ctx.strokeStyle = '#f0b95a'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#7a5138'; ctx.fillRect(-waist - 0.6, up(lerp(hip, shoulder, 0.34)), waist * 2 + 1.2, 3.2); ctx.fillStyle = '#f0b95a'; ctx.fillRect(-2, up(lerp(hip, shoulder, 0.34)) - 0.2, 4, 3.6);
    const k = b.head / 246; ctx.translate(0, up(neck) - 104 * k); ctx.scale(k, k); drawHead(ctx, recipe, { ...options, onlyFace: true });
    ctx.restore();
    return b;
  };

  return { bodyOf, drawBody, HAIRS, STAMPS, BROWS, BEARDS, MUSTACHES, HIGHLIGHTS, MOODS, LIGHTS, makeupAt, drawHead, drawMakeup, drawPortrait, drawSky, drawEye, curve, mirror, taper, TAU };
})());
