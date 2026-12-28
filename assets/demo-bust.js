// 図で使う、アニメ調の女性の胸像。外の素材を読まずに、コードだけで組み立てる（DemoKit の後に読む）。
//   形    … 粗い網（顔は21行×9列）を、なめらかな曲面に直す。髪と服は、曲線に沿って帯や管を伸ばす
//   描画  … WebGL2。影の画像、奥行きの画像、本体、輪郭線の4つの描き方
// 長さの単位は cm。顎の先が原点で、+x が本人の左、+y が上、+z が正面。
const DemoBust = (() => {
  const { clamp, lerp, random } = DemoKit;
  const RAD = Math.PI / 180;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const unit = (a, or = [0, 0, 1]) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-7 ? mul(a, 1 / l) : or; };
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const bell = (x, center, width) => Math.exp(-(((x - center) / width) ** 2));

  /** 点を通るなめらかな曲線。keys は [位置, 値] の並び */
  const curve = (keys) => (x) => {
    const last = keys.length - 1;
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[last][0]) return keys[last][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = (x - x0) / h;
    const slope = (k) => k <= 0 || k >= last ? 0 : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]);
    const m0 = i === 0 ? (y1 - y0) / h : slope(i), m1 = i + 1 === last ? (y1 - y0) / h : slope(i + 1);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * m1;
  };
  /** 空間の点を通る曲線。0〜1 で場所を指す */
  const path = (points) => (t) => {
    const n = points.length - 1, s = clamp(t) * n, i = Math.min(n - 1, Math.floor(s)), f = s - i;
    const p1 = points[i], p2 = points[i + 1];
    const p0 = points[i - 1] || sub(mul(p1, 2), p2), p3 = points[i + 2] || sub(mul(p2, 2), p1);
    return [0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f
      + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f * f * f));
  };

  // ---- 三角形を貯める入れ物 ----
  // 位置3、法線3、絵作り用の法線3、流れの向き3、座標2、材質1、明るさの下駄1、線の太さ1、頭への付き方1、揺れ1、位相1
  const FLOATS = 20;
  const SKIN = 0, HAIR = 1, COAT = 2, WHITE = 3, RIBBON = 4, GOLD = 5, GEM = 6, THREAD = 7;
  class Mesh {
    constructor() { this.vertices = []; this.indices = []; this.count = 0; }
    /** 縦横に並んだ点から面を張る。at(i, j) は { p, ... } を返す。loop なら横方向を閉じる */
    grid(rows, columns, at, { loop = false, flip = false } = {}) {
      const list = [], start = this.count, wide = columns + 1;
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) list.push(at(i, j));
      const place = (i, j) => list[clamp(i, 0, rows) * wide + (loop ? (j + columns) % columns : clamp(j, 0, columns))].p;
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
        const v = list[i * wide + j];
        let n = cross(sub(place(i, j + 1), place(i, j - 1)), sub(place(i + 1, j), place(i - 1, j)));
        if (Math.hypot(...n) < 1e-7) n = v.toon || [0, 1, 0];
        n = v.n || unit(flip ? mul(n, -1) : n);
        const toon = v.toon ? unit(v.toon) : n, tan = v.tan || [0, -1, 0], uv = v.uv || [j / columns, i / rows];
        this.vertices.push(...v.p, ...n, ...toon, ...tan, ...uv, v.mat ?? 0, v.ao ?? 0.5, v.line ?? 1, v.head ?? 0, v.sway ?? 0, v.phase ?? 0);
      }
      for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
        const a = start + i * wide + j, b = a + 1, c = a + wide, d = c + 1;
        this.indices.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
      }
      this.count += list.length;
    }
    get triangles() { return this.indices.length / 3; }
  }

  // ---- 顔と首 ----
  // 行は首の下から頭のてっぺんへ。列は顔の真ん中から後ろの真ん中へ。右半分だけを書き、左は写す
  const ANGLES = [0, 14, 28, 46, 66, 90, 116, 148, 180];
  const ringRow = (y, back, center, rx, rz) => ANGLES.map((a) => {
    const c = Math.cos(a * RAD), s = Math.sin(a * RAD);
    return [s * rx, lerp(y, back, (1 - c) / 2), center + c * rz];
  });
  const HEAD = [
    ringRow(-15, -13, -3.6, 5.6, 4.9),
    ringRow(-11, -9.5, -3.1, 4.6, 4.5),
    ringRow(-7.2, -6, -2.7, 3.75, 3.95),
    ringRow(-2.9, -2.0, -2.4, 3.5, 3.85),
    [[0, 0.75, 2.9], [1.0, 0.8, 2.8], [2.0, 1.15, 2.3], [2.9, 1.7, 1.3], [3.55, 2.2, 0.0], [3.85, 2.3, -1.5], [3.8, 1.5, -3.6], [2.7, 1.1, -5.6], [0, 0.9, -6.3]],
    [[0, 0.42, 5.4], [0.95, 0.5, 5.2], [1.95, 1.05, 4.4], [3.1, 1.95, 3.0], [4.05, 2.85, 1.3], [4.65, 3.5, -0.4], [4.5, 2.7, -3.3], [3.1, 2.2, -5.8], [0, 2.0, -6.8]],
    [[0, -0.1, 7.4], [1.0, 0.02, 7.05], [2.2, 0.75, 5.95], [3.6, 2.0, 4.2], [4.75, 3.25, 2.2], [5.35, 4.3, 0.0], [5.2, 3.8, -3.4], [3.6, 3.4, -6.4], [0, 3.2, -7.6]],
    [[0, 1.0, 7.9], [1.15, 1.1, 7.55], [2.55, 1.75, 6.45], [4.1, 2.95, 4.6], [5.2, 4.05, 2.5], [5.8, 5.1, 0.1], [5.8, 5.0, -3.7], [4.1, 4.8, -7.3], [0, 4.7, -8.7]],
    [[0, 2.35, 7.7], [1.4, 2.4, 7.4], [3.1, 2.9, 6.3], [4.7, 3.9, 4.5], [5.75, 4.9, 2.4], [6.25, 5.9, 0.1], [6.3, 6.2, -3.9], [4.6, 6.1, -7.9], [0, 6.1, -9.5]],
    [[0, 3.6, 7.95], [1.5, 3.6, 7.6], [3.3, 3.9, 6.5], [5.05, 4.7, 4.6], [6.15, 5.6, 2.4], [6.6, 6.6, 0.1], [6.7, 7.3, -4.0], [4.9, 7.4, -8.3], [0, 7.4, -10.1]],
    [[0, 5.0, 8.15], [1.6, 5.0, 7.8], [3.5, 5.15, 6.75], [5.35, 5.7, 4.75], [6.45, 6.5, 2.4], [6.85, 7.4, 0.1], [7.0, 8.5, -4.1], [5.1, 8.7, -8.6], [0, 8.7, -10.6]],
    [[0, 6.6, 8.2], [1.6, 6.6, 7.85], [3.55, 6.65, 6.85], [5.5, 6.9, 4.9], [6.65, 7.5, 2.5], [7.05, 8.3, 0.1], [7.2, 9.7, -4.1], [5.25, 10.0, -8.8], [0, 10.0, -10.9]],
    [[0, 8.2, 8.0], [1.55, 8.2, 7.7], [3.5, 8.2, 6.85], [5.45, 8.3, 5.0], [6.7, 8.6, 2.6], [7.2, 9.3, 0.1], [7.35, 10.9, -4.1], [5.35, 11.3, -8.9], [0, 11.3, -11.0]],
    [[0, 9.8, 7.9], [1.55, 9.8, 7.65], [3.45, 9.8, 6.9], [5.4, 9.8, 5.1], [6.75, 9.9, 2.7], [7.3, 10.4, 0.1], [7.45, 12.2, -4.0], [5.45, 12.7, -8.8], [0, 12.7, -10.9]],
    [[0, 11.7, 8.2], [1.6, 11.7, 7.95], [3.5, 11.7, 7.2], [5.45, 11.6, 5.3], [6.85, 11.6, 2.8], [7.45, 11.8, 0.1], [7.5, 13.7, -3.9], [5.5, 14.2, -8.5], [0, 14.2, -10.6]],
    [[0, 14.0, 8.25], [1.6, 14.0, 8.0], [3.5, 14.0, 7.2], [5.45, 13.9, 5.3], [6.9, 13.8, 2.8], [7.5, 13.8, 0.0], [7.45, 15.4, -3.8], [5.4, 15.9, -8.1], [0, 15.9, -10.0]],
    [[0, 16.6, 7.5], [1.55, 16.6, 7.25], [3.4, 16.6, 6.5], [5.2, 16.4, 4.7], [6.6, 16.2, 2.3], [7.2, 16.2, -0.3], [7.1, 17.2, -3.7], [5.1, 17.7, -7.3], [0, 17.8, -9.0]],
    [[0, 19.2, 5.7], [1.4, 19.2, 5.5], [3.0, 19.1, 4.8], [4.6, 18.9, 3.3], [5.8, 18.7, 1.3], [6.2, 18.7, -0.8], [6.1, 19.2, -3.5], [4.4, 19.6, -6.2], [0, 19.7, -7.4]],
    [[0, 21.4, 3.1], [1.1, 21.4, 2.9], [2.4, 21.3, 2.4], [3.6, 21.2, 1.4], [4.5, 21.1, 0.1], [4.7, 21.1, -1.4], [4.6, 21.3, -3.2], [3.3, 21.5, -5.0], [0, 21.6, -5.7]],
    [[0, 22.8, 0.6], [0.6, 22.8, 0.5], [1.2, 22.75, 0.2], [1.9, 22.7, -0.3], [2.3, 22.65, -1.0], [2.4, 22.6, -1.7], [2.3, 22.65, -2.6], [1.6, 22.7, -3.5], [0, 22.7, -3.9]],
    ANGLES.map(() => [0, 23.2, -1.7]),
  ];
  const LAST_ROW = HEAD.length - 1;
  const headPoint = (row, column) => {
    const r = HEAD[clamp(row, 0, LAST_ROW)], k = ((column % 16) + 16) % 16;
    if (k <= 8) return r[k];
    const p = r[16 - k]; return [-p[0], p[1], p[2]];
  };
  const weights = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  const noseHeight = curve([[4.75, 0], [5.05, 0.1], [5.4, 0.72], [5.75, 1.18], [6.1, 1.22], [6.6, 0.98], [7.4, 0.62], [8.6, 0.3], [10, 0.08], [11, 0]]);
  const noseWidth = curve([[5, 0.62], [5.8, 0.6], [6.6, 0.5], [8, 0.46], [10, 0.6]]);
  /** なめらかな頭の表面。u は横の番号（0 が正面、16 で1周）、v は縦の番号 */
  const headAt = (u, v, detail = 1) => {
    const j = Math.floor(u), i = Math.floor(v), wu = weights(u - j), wv = weights(v - i), p = [0, 0, 0];
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const q = headPoint(i - 1 + a, j - 1 + b), w = wv[a] * wu[b];
      p[0] += q[0] * w; p[1] += q[1] * w; p[2] += q[2] * w;
    }
    const front = smooth(2.5, 5, p[2]) * detail;
    if (front > 0 && p[1] > -0.5 && p[1] < 14) {
      const [x, y] = p, side = Math.abs(x);
      p[2] += front * (noseHeight(y) * bell(x, 0, noseWidth(y))
        + 0.17 * bell(y, 4.02, 0.3) * bell(x, 0, 1.05) + 0.2 * bell(y, 3.12, 0.36) * bell(x, 0, 0.95) - 0.14 * bell(y, 3.58, 0.17) * bell(x, 0, 1.5)
        - 0.16 * bell(y, 2.3, 0.45) * bell(x, 0, 1.0) - 0.06 * bell(y, 4.55, 0.3) * bell(x, 0, 0.3)
        - 0.42 * bell(side, 3.3, 1.9) * bell(y, 9.3, 1.35) + 0.22 * bell(side, 3.6, 2.2) * bell(y, 6.4, 1.5));
    }
    return p;
  };
  const headNormal = (u, v, detail = 1) => {
    const e = 0.02, du = sub(headAt(u + e, v, detail), headAt(u - e, v, detail)), dv = sub(headAt(u, v + e, detail), headAt(u, v - e, detail));
    return unit(cross(du, dv), [0, 1, 0]);
  };
  /** 正面から見た (x, y) の真下にある、顔の表面と向き */
  const onFace = (x, y, height = 0) => {
    const side = Math.abs(x); let u = side / 1.7, v = 7 + y / 1.5;
    for (let k = 0; k < 9; k++) {
      const p = headAt(u, v), e = 0.03, a = headAt(u + e, v), b = headAt(u, v + e);
      const xu = (a[0] - p[0]) / e, yu = (a[1] - p[1]) / e, xv = (b[0] - p[0]) / e, yv = (b[1] - p[1]) / e, det = xu * yv - xv * yu || 1e-6;
      const dx = side - p[0], dy = y - p[1];
      u = clamp(u + clamp((dx * yv - xv * dy) / det, -1, 1), 0, 8); v = clamp(v + clamp((xu * dy - yu * dx) / det, -1.5, 1.5), 4, 19);
    }
    const p = headAt(u, v), n = headNormal(u, v), flip = x < 0 ? -1 : 1;
    return { p: [flip * (p[0] + n[0] * height), p[1] + n[1] * height, p[2] + n[2] * height], n: [flip * n[0], n[1], n[2]] };
  };
  // 顔の陰を整える法線。鼻、唇、目のくぼみを拾わない、なめらかな卵の向き
  const eggNormal = (p) => unit([p[0] * 1.05, (p[1] - 8) * 0.42, Math.max(p[2] + 1.2, 0.5) * 0.95]);

  const steps = (counts) => { const list = [0]; counts.forEach((n, i) => { for (let k = 1; k <= n; k++) list.push(i + k / n); }); return list; };
  const neckTurn = (y) => smooth(-9, 0.5, y);
  function buildHead(mesh, isRough) {
    const vs = steps(HEAD.slice(1).map((_, i) => isRough ? 1 : i < 4 ? 3 : i < 7 ? 6 : i < 13 ? 8 : i < 15 ? 3 : 2));
    const half = steps(isRough ? [1, 1, 1, 1, 1, 1, 1, 1] : [7, 6, 6, 5, 4, 3, 2, 2]);
    const us = [...half, ...half.slice(0, -1).reverse().map((u) => 16 - u)];
    mesh.grid(vs.length - 1, us.length - 1, (i, j) => {
      const u = us[j] % 16, v = vs[i], top = i === vs.length - 1, p = top ? [0, 22.95, -1.65] : headAt(u, v, isRough ? 0.6 : 1), n = top ? [0, 1, 0] : headNormal(u, v), front = smooth(-0.5, 0.35, n[2]) * smooth(-0.8, 0.2, p[1]) * (v > 5.5 ? 1 : 0);
      const throat = smooth(0.8, -1.5, p[1]) * smooth(-9, -3, p[1]);
      const nose = bell(p[0], 0, 1.4) * bell(p[1], 5.8, 1.6) * smooth(5, 7, p[2]);
      return {
        p, toon: mix(n, eggNormal(p), front), mat: SKIN, uv: [p[0], p[1]], ao: 0.5 - 0.16 * throat * smooth(-6, 0, p[2]) - 0.3 * smooth(-0.35, -0.7, n[1]) * smooth(3, 1.5, p[1]),
        line: lerp(1, 0.35, nose) * (p[1] > 16 ? 0 : 1), head: neckTurn(p[1]), tan: [front, 0, 0],
      };
    }, { loop: true });
  }
  function buildEars(mesh, isRough) {
    const rings = isRough ? 3 : 12, around = isRough ? 8 : 26;
    const outline = curve([[0, 1.0], [45, 1.12], [90, 1.06], [135, 0.86], [180, 0.72], [225, 0.7], [270, 0.92], [315, 0.98], [360, 1.0]]);
    for (const side of [1, -1]) {
      const center = [7.25, 8.1, -0.9], up = unit([0.12, 1, -0.22]), out = unit([0.86, 0, -0.42]), back = unit(cross(up, out));
      const behind = isRough ? 1 : 3;
      mesh.grid(rings + behind, around, (i, j) => {
        const r = Math.min(1, i / rings), closing = Math.max(0, i - rings) / behind, a = j / around * 360, radius = outline(a) * r * lerp(1, 0.6, closing ** 1.6), c = Math.cos(a * RAD), s = Math.sin(a * RAD);
        const helix = bell(r, 0.86, 0.13) * (a > 200 && a < 330 ? 0.55 : 1), bowl = -0.55 * bell(r, 0.15, 0.36), fold = 0.28 * bell(r, 0.56, 0.12) * smooth(20, 80, a) * smooth(330, 200, a);
        const h = 0.55 + helix * 0.42 + bowl + fold - (r > 0.93 ? (r - 0.93) * 5 : 0) - closing * 1.1, x = -c * radius * 1.35, y = s * radius * 2.15 * (s < 0 ? 0.95 : 1);
        const p = add(add(add(center, mul(back, x)), mul(up, y)), mul(out, h));
        return { p: [side * p[0], p[1], p[2]], mat: SKIN, ao: 0.42 - 0.4 * bell(r, 0.2, 0.3) - 0.2 * bell(r, 0.7, 0.08) - closing * 0.25, line: 0.7, head: 1, uv: [99, 0] };
      }, { loop: true, flip: side < 0 });
    }
  }

  // ---- 髪 ----
  const CROWN = [0, 12.2, -1.4];
  /** 頭を包む髪の表面。方位は 0 が正面で + が本人の左、仰角は 90 で頭のてっぺん */
  const shell = (azimuth, elevation, lift = 0) => {
    const a = azimuth * RAD, e = elevation * RAD, c = Math.cos(e), x = Math.sin(a) * c, z = Math.cos(a) * c, y = Math.sin(e);
    const k = 2.2, r = (Math.abs(x / 8.45) ** k + Math.abs(y / 12.45) ** k + Math.abs(z / (z > 0 ? 9.9 : 10.4)) ** k) ** (-1 / k) + lift;
    return [CROWN[0] + x * r, CROWN[1] + y * r, CROWN[2] + z * r];
  };
  const hairOutward = (p) => p[1] > 4 ? unit(mix(sub(p, [0, 4, -2.5]), sub(p, CROWN), smooth(4, 13, p[1]))) : unit([p[0], 0, p[2] + 2.5]);
  const headShare = (y) => smooth(-13, 3, y);
  /** 線を切り直す。曲がる所ほど細かく切り、s には根元からの長さの割合を入れる */
  const even = (at, count) => {
    const fine = count * 4, points = [], length = [0], weight = [0];
    for (let i = 0; i <= fine; i++) {
      points.push(at(i / fine)); if (!i) continue;
      const step = sub(points[i], points[i - 1]), size = Math.hypot(...step), before = i > 1 ? sub(points[i - 1], points[i - 2]) : step;
      const bend = Math.acos(clamp(dot(unit(step), unit(before)), -1, 1));
      length.push(length[i - 1] + size); weight.push(weight[i - 1] + size + bend * 7);
    }
    const list = [];
    for (let i = 0, k = 0; i <= count; i++) {
      const want = weight[fine] * i / count; while (k < fine - 1 && weight[k + 1] < want) k++;
      const t = clamp((want - weight[k]) / (weight[k + 1] - weight[k] || 1));
      list.push({ p: mix(points[k], points[k + 1], t), s: lerp(length[k], length[k + 1], t) / length[fine] });
    }
    return list;
  };
  /**
   * 1束の髪。points を通り、root から太り、先で細くなる。
   * width と thick は一番太い所の半分の幅と厚み。belly はどこが一番太いか
   */
  function strand(mesh, { points, width, thick = width * 0.42, segments = 18, ring = 8, root = 0.3, belly = 0.35, tip = 0.85, phase = 0, ao = 0.5, twist = 0, line = 1, sway = 1, ridge = 0.25 }) {
    const cut = even(path(points), segments), list = cut.map((c) => c.p);
    let side = null;
    const frames = list.map((p, i) => {
      const t = unit(sub(list[Math.min(i + 1, segments)], list[Math.max(i - 1, 0)]));
      let n = hairOutward(p); n = unit(sub(n, mul(t, dot(n, t))), side ? unit(cross(side, t)) : [0, 0, 1]);
      side = unit(cross(t, n));
      const angle = twist * i / segments;
      return { t, n: unit(add(mul(n, Math.cos(angle)), mul(side, Math.sin(angle)))), b: unit(add(mul(side, Math.cos(angle)), mul(n, -Math.sin(angle)))) };
    });
    mesh.grid(segments, ring, (i, j) => {
      const s = cut[i].s, a = j / ring * Math.PI * 2, c = Math.cos(a), h = Math.sin(a), { t, n, b } = frames[i];
      const grow = s < belly ? lerp(root, 1, smooth(0, belly, s)) : (1 - ((s - belly) / (1 - belly)) ** 1.8) ** tip;
      const w = width * Math.max(grow, 0.012), k = thick * Math.max(grow, 0.012) * (h > 0 ? 1 + ridge * Math.cos(c * 9) * (1 - c * c) : 0.45);
      const p = add(add(list[i], mul(b, c * w)), mul(n, h * k));
      const round = unit(add(mul(b, c * 0.75), mul(n, h)));
      return { p, tan: t, toon: unit(mix(hairOutward(p), round, 0.5)), mat: HAIR, uv: [c, s], ao: ao - (h < -0.2 ? 0.22 : 0), line: line * lerp(1, 0.35, s), head: headShare(p[1]), sway: sway * s * s, phase };
    }, { loop: true, flip: true });
  }
  let chance = random(20);
  const jitter = (amount) => (chance() * 2 - 1) * amount;
  /**
   * 太い束と、その縁から分かれる細い束を重ねる。
   * splits は [横へのずれ, 太さの割合, 長さの割合, 先の開き] の並び
   */
  function lock(mesh, options, splits, isRough) {
    const { points, width, phase = chance() * 6 } = options, last = points.length - 1;
    if (isRough) return strand(mesh, { ...options, phase, segments: 5, ring: 4, ridge: 0 });
    strand(mesh, { ...options, phase });
    for (const [offset, share, reach, spread] of splits) {
      const moved = points.map((p, i) => {
        const t = unit(sub(points[Math.min(i + 1, last)], points[Math.max(i - 1, 0)])), n = hairOutward(p), b = unit(cross(t, n)), s = i / last;
        return add(add(p, mul(b, width * (offset + spread * s ** 2.2))), mul(n, 0.05 + width * 0.2 * (1 - offset * offset)));
      });
      moved[last] = mix(moved[last - 1], moved[last], reach);
      strand(mesh, { ...options, points: moved, width: width * share, thick: width * share * 0.42, phase: phase + jitter(0.4), segments: Math.round((options.segments || 16) * 0.8), ring: 6, ridge: 0.15, line: 0.8 });
    }
  }
  /** 生え際の高さ。u は頭の横の番号（0 が正面、8 が真後ろ） */
  const hairline = curve([[0, 17.4], [2, 17.1], [3.4, 15.2], [4.2, 12.6], [4.9, 11.2], [5.6, 10.6], [6.2, 7.2], [7, 4.2], [8, 3.6]]);
  function buildHair(mesh, isRough) {
    // 地肌を隠す、いちばん下の層。生え際の外では肌の下に沈める
    const vs = steps(Array(14).fill(1)), us = steps(Array(16).fill(isRough ? 1 : 3));
    mesh.grid(vs.length - 1, us.length - 1, (i, j) => {
      const u = us[j] % 16, v = 6 + vs[i], p = headAt(u, v, 0), n = headNormal(u, v, 0), inside = p[1] - hairline(u > 8 ? 16 - u : u);
      const h = lerp(-0.5, 0.6, smooth(-0.6, 1.6, inside)) + 0.85 * smooth(19, 23, p[1]);
      return { p: add(p, mul(n, h)), toon: hairOutward(p), tan: unit([p[0] * 0.3, -1, p[2] * 0.3]), mat: HAIR, ao: 0.3, uv: [Math.sin(j * 1.9), 0.1], line: 0, head: 1 };
    }, { loop: true });

    const face = (x, y, lift) => onFace(x, y, lift).p;
    // 前髪。分け目は本人の左寄り。[根元の方位, 先の x, 先の y, 太さ, 浮き, 先の曲がり, 分かれる束]
    const bangs = [
      [-47, -6.9, 7.6, 1.2, 1.1, 0.5, [[-0.5, 0.5, 0.84, -0.3]]],
      [-37, -5.5, 9.7, 1.5, 1.25, 0.9, [[0.6, 0.45, 0.9, 0.3], [-0.5, 0.42, 0.78, -0.25]]],
      [-23, -3.5, 10.7, 1.55, 1.4, 1.1, [[0.55, 0.5, 0.86, 0.35], [-0.6, 0.36, 0.8, -0.2]]],
      [-9, -0.7, 9.3, 1.45, 1.6, 0.9, [[0.55, 0.42, 0.8, 0.5], [-0.55, 0.45, 0.9, -0.45]]],
      [9, 1.0, 10.9, 0.95, 1.2, -0.3, [[0.5, 0.5, 0.84, 0.5]]],
      [25, 3.9, 11.4, 1.45, 1.3, -1.0, [[-0.6, 0.42, 0.84, -0.35], [0.5, 0.42, 0.9, 0.3]]],
      [40, 6.2, 10.0, 1.5, 1.2, -1.0, [[-0.6, 0.44, 0.84, -0.4], [0.5, 0.45, 0.92, 0.2]]],
      [-30, -4.6, 11.9, 0.95, 0.8, 0.5, []], [-15, -2.1, 11.9, 0.8, 0.85, 0.5, []], [33, 5.2, 11.9, 1.0, 0.8, -0.5, []],
    ];
    bangs.forEach(([azimuth, x, y, width, lift, bend, splits], k) => {
      const tip = face(x - bend * 0.35, y, lift - 0.25), high = Math.atan2(x, 9) / RAD, under = k > 6 ? -0.4 : 0;
      const before = face(x + bend * 0.55, Math.min(y + 2.5, 13.2), lift + 0.25);
      lock(mesh, {
        points: [shell(azimuth * 0.5 + 9, 86, under - 0.15), shell(azimuth * 0.95 + 5, 64, under + 0.25), shell(lerp(azimuth, high, 0.35) + bend * 5, 40, under + 0.45), before, tip],
        width, thick: width * 0.36, belly: 0.5, root: 0.35, tip: 1, sway: 0.45, ao: under ? 0.36 : 0.52, segments: 16,
      }, splits, isRough);
    });
    // 横の髪。右は頬に沿わせ、左は耳に掛けて後ろへ流す
    lock(mesh, { points: [shell(-30, 86, -0.9), shell(-52, 60, 0.3), shell(-60, 30, 0.6), [-7.5, 10.8, 4.4], [-7.7, 5.6, 4.7], [-7.0, 0.6, 4.6], [-6.1, -3.6, 4.4], [-6.4, -7.0, 5.0]], width: 1.5, thick: 0.62, segments: 24, belly: 0.5, sway: 0.7 }, [[0.55, 0.45, 0.8, 0.3], [-0.45, 0.5, 0.92, -0.35]], isRough);
    lock(mesh, { points: [shell(-46, 85, -0.9), shell(-68, 58, 0.3), shell(-76, 28, 0.6), [-8.7, 9.6, 2.2], [-9.1, 3.6, 2.2], [-8.7, -2.6, 2.3], [-7.9, -8.2, 3.8], [-8.3, -12, 5.2]], width: 1.8, thick: 0.72, segments: 26, belly: 0.5, sway: 0.7 }, [[0.5, 0.5, 0.88, 0.25], [-0.5, 0.45, 0.94, -0.35]], isRough);
    [[43, 62, 1.35, -0.25], [54, 60, 1.6, 0], [66, 56, 1.6, 0.25], [82, 52, 1.6, 0.5]].forEach(([azimuth, high, width, back], k) => lock(mesh, {
      points: [shell(azimuth * 0.6, 86, -0.9), shell(azimuth, high, 0.35), shell(azimuth + 14 - k * 4, 32 - k * 4, 0.55), [8.55, 13.0 - k * 0.6, -0.2 - back * 4], [8.75, 9.4 - k * 0.8, -3.1 - back], [8.9, 3.6, -3.6 - back], [9.1, -3.4, -2.8], [8.8, -9.0, 0.6]],
      width, thick: width * 0.4, segments: 24, belly: 0.45, sway: 0.6,
    }, [[0.4, 0.5, 0.94, 0.2]], isRough));
    lock(mesh, { points: [shell(48, 44, 0.3), [7.25, 11.6, 4.2], [7.5, 7.6, 4.4], [6.9, 3.2, 4.7], [6.5, -0.4, 5.0], [6.9, -3.2, 5.2]], width: 0.55, thick: 0.26, segments: 18, belly: 0.35, sway: 0.9 }, [[0.8, 0.5, 0.86, 0.5]], isRough);
    // 後ろの髪。3つの層に分け、内側ほど暗くする。隣どうしで少しずつ遅れるうねりを付ける
    const backs = [[106, 266, 11, 0.6, 2.4, 0.5], [104, 262, 10, 0.05, 2.5, 0.46], [98, 274, 8, -0.45, 2.7, 0.44]];
    backs.forEach(([from, to, count, lift, width, ao], layer) => {
      for (let k = 0; k < count; k++) {
        const azimuth = lerp(from, to, (k + 0.5) / count) + jitter(2), a = azimuth * RAD, low = jitter(1.4) - layer * 1.4, turnAt = azimuth * 0.04;
        const ring = (y, rx, rz, cz) => { const w = Math.sin(y * 0.36 + turnAt) * smooth(5, -10, y), b = a + w * 0.085, g = 1 + Math.cos(y * 0.36 + turnAt) * smooth(4, -10, y) * 0.075; return [Math.sin(b) * rx * g, y, cz + Math.cos(b) * rz * g]; };
        lock(mesh, {
          points: [shell(azimuth, 88, lift - 1.25), shell(azimuth, 55, lift + 0.1), shell(azimuth, 26, lift + 0.3), shell(azimuth, 0, lift + 0.2), ring(4.5, 9.0 + lift, 8.4 + lift, -1.9), ring(-1.5, 9.5 + lift, 7.6 + lift, -2.4), ring(-7.5, 10.5 + lift, 7.2 + lift, -3.6), ring(-13.5 + low, 11.8 + lift, 7.2 + lift, -5.3), ring(-20 + low * 1.4, 12.4, 6.8, -6)],
          width, thick: width * 0.36, segments: layer ? 20 : 28, ring: layer ? 6 : 8, belly: 0.5, tip: 0.85, ao, root: 0.25,
        }, layer === 0 ? [[0.55, 0.42, 0.95, 0.3], [-0.5, 0.45, 0.9, -0.3]] : [], isRough);
      }
    });
    // 肩から前へ流した束
    const drapes = [
      [96, [8.8, 4, -2.8], [9.3, -2.6, -2.2], [8.0, -8.6, 2.2], [8.5, -13.6, 7.4], [6.6, -18.6, 10.8], [7.7, -23.6, 12.2], [6.6, -28, 12.8], 1.65],
      [102, [9.4, 4, -4.4], [9.8, -3.4, -3.8], [10.3, -9.8, 0.6], [9.3, -14.6, 6.0], [10.0, -19.6, 9.4], [8.4, -24.6, 11.6], [9.2, -29, 12], 1.7],
      [-92, [-9.1, 4, -1.8], [-9.5, -3.2, -1.4], [-9.0, -9.2, 2.2], [-9.9, -14.2, 6.8], [-8.0, -19.2, 10.4], [-9.0, -24.4, 11.8], [-7.8, -28.6, 12.4], 1.7],
    ];
    drapes.forEach(([azimuth, a, b, c, d, e, f, g, width]) => lock(mesh, { points: [shell(azimuth, 88, -0.7), shell(azimuth, 56, 0.55), shell(azimuth, 26, 0.75), a, b, c, d, e, f, g], width, thick: width * 0.45, segments: 34, belly: 0.55, tip: 0.85, sway: 0.35, ao: 0.52 }, [[0.5, 0.5, 0.94, 0.3], [-0.5, 0.48, 0.9, -0.35], [0.05, 0.36, 0.97, 0.1]], isRough));
  }
  /** 細い毛、つむじの跳ね、生え際の産毛。最後の段階だけで足す */
  function buildFineHair(mesh) {
    const hair = (points, width, extra = {}) => strand(mesh, { points, width, thick: width * 0.7, segments: 14, ring: 5, ridge: 0, belly: 0.3, tip: 1, line: 0.35, phase: chance() * 6, ao: 0.6, ...extra });
    const s = (side, p) => [p[0] * side, p[1], p[2]];
    hair([[0.8, 24.3, -1.6], [1.0, 26.2, -0.8], [2.6, 27.4, 0.6], [4.4, 26.6, 1.4]], 0.22, { sway: 2.2 });
    hair([[0.4, 24.3, -1.8], [0.2, 25.4, -1.6], [-1.0, 26.4, -0.8], [-2.2, 26.2, -0.2]], 0.15, { sway: 2.2 });
    for (let k = 0; k < 10; k++) {
      const a = 118 + k * 15 + jitter(4), lift = 0.85 + chance() * 0.3;
      hair([shell(a, 74, lift - 0.5), shell(a + jitter(3), 50, lift), shell(a + jitter(5), 24, lift), shell(a + jitter(7), 0, lift + chance() * 0.6)], 0.09 + chance() * 0.05);
    }
    for (const side of [1, -1]) {
      if (side < 0) hair([shell(side * 55, 40, 0.8), s(side, [8.2, 11, 5.0]), s(side, [8.5, 5, 5.6]), s(side, [7.6, -1, 5.5]), s(side, [7.9, -5.2, 6.0])], 0.13, { sway: 2 });
      if (side < 0) hair([shell(side * 66, 34, 0.9), s(side, [9.4, 9, 2.6]), s(side, [9.9, 2, 2.6]), s(side, [9.3, -4, 3.2]), s(side, [9.9, -8.6, 4.2])], 0.13, { sway: 2 });
      hair([shell(side * 30, 60, 0.75), shell(side * 34, 34, 0.9), onFace(side * 4.6, 13.0, 1.9).p, onFace(side * 5.6, 11.2, 1.7).p], 0.09, { sway: 1.4 });
      hair([shell(side * 6, 62, 0.75), shell(side * 9, 36, 0.95), onFace(side * 0.9, 12.6, 1.9).p, onFace(side * 1.3, 10.6, 1.6).p], 0.08, { sway: 1.4 });
    }
  }

  // ---- 服 ----
  // 高さ、横の半分の幅、前の端、後ろの端、角ばり
  const TORSO = [
    [-3, 4.4, 2.2, -6.3, 2], [-6, 4.6, 1.9, -6.9, 2], [-8.4, 5.4, 2.0, -7.5, 2], [-10.2, 8.0, 2.7, -8.1, 2.05], [-11.8, 11.6, 3.8, -8.7, 2.15], [-13.6, 14.6, 5.2, -9.2, 2.25],
    [-16, 16.3, 6.8, -9.6, 2.3], [-19, 16.9, 8.5, -9.8, 2.3], [-22.5, 16.6, 9.9, -9.6, 2.25], [-26, 16, 10.4, -9.2, 2.2], [-31, 15, 9.8, -8.6, 2.2],
  ];
  const torsoRow = [0, 1, 2, 3, 4].map((k) => curve(TORSO.map((r, i) => [i, r[k]])));
  /** 上半身の表面。angle は度で、0 が正面 */
  const torsoAt = (angle, v, height = 0) => {
    const point = (a, w) => {
      const [y, rx, zf, zb, n] = torsoRow.map((f) => f(clamp(w, 0, TORSO.length - 1))), c = Math.cos(a * RAD), s = Math.sin(a * RAD), center = -3;
      const x = Math.sign(s) * Math.abs(s) ** (2 / n) * rx, z = Math.sign(c) * Math.abs(c) ** (2 / n) * (c > 0 ? zf - center : center - zb);
      const chest = c > 0 ? 1.1 * bell(Math.abs(x), 6.2, 4.2) * bell(y, -22.5, 4.6) - 0.5 * bell(x, 0, 2.2) * bell(y, -21, 5) : 0;
      return [x, y - (Math.abs(x) > 8 ? 0 : 0), center + z + chest];
    };
    const p = point(angle, v), e = 0.05;
    const n = unit(cross(sub(point(angle + 1, v), point(angle - 1, v)), sub(point(angle, v - e), point(angle, v + e))), [0, 1, 0]);
    return { p: add(p, mul(n, height)), n };
  };
  /** 表面に沿う帯。left と right は 0〜1 を [角度, 高さの番号] に直す線。thick だけ浮かせ、縁を丸める */
  function sheet(mesh, along, across, left, right, { height = 0.2, thick = 0.22, mat = COAT, ao = 0.5, line = 1, bulge = 0, lift = () => 0, head = 0 }) {
    const profile = (t) => Math.min(1, Math.min(t, 1 - t) * across * 0.9);
    mesh.grid(along, across, (i, j) => {
      const s = i / along, t = j / across, a = left(s), b = right(s);
      const { p } = torsoAt(lerp(a[0], b[0], t), lerp(a[1], b[1], t), height + thick * profile(t) + bulge * Math.sin(t * Math.PI) + lift(s, t) - (j === 0 || j === across ? 0.25 : 0));
      return { p, mat, ao, line, uv: [t * 4, s * 12], head };
    });
  }
  /** 線に沿う細い管。縁取りの金の線、縫い目、金具に使う */
  function tube(mesh, at, segments, radius, { mat = GOLD, ring = 6, ao = 0.5, line = 0.5, head = 0, closed = false, flat = 1 } = {}) {
    let normal = null;
    mesh.grid(segments, ring, (i, j) => {
      const s = i / segments, e = 0.5 / segments, wrap = (x) => closed ? (x + 1) % 1 : clamp(x);
      const p = at(s), t = unit(sub(at(wrap(s + e)), at(wrap(s - e))));
      if (j === 0) { const up = normal || (Math.abs(t[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0]); normal = unit(sub(up, mul(t, dot(up, t)))); }
      const b = cross(t, normal), a = j / ring * Math.PI * 2, r = typeof radius === 'function' ? radius(s) : radius;
      return { p: add(add(p, mul(normal, Math.cos(a) * r)), mul(b, Math.sin(a) * r * flat)), mat, ao, line, head, uv: [s * segments, a] };
    }, { loop: true });
  }
  function ball(mesh, center, radius, { mat = GOLD, rows = 7, columns = 12, stretch = [1, 1, 1], line = 0.7, head = 0 } = {}) {
    mesh.grid(rows, columns, (i, j) => {
      const a = i / rows * Math.PI, b = j / columns * Math.PI * 2, n = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)];
      return { p: add(center, [n[0] * radius * stretch[0], n[1] * radius * stretch[1], n[2] * radius * stretch[2]]), n, mat, line, head, uv: [b, a] };
    }, { loop: true, flip: true });
  }
  // 上着の襟ぐり。角度ごとの高さの番号。正面で深く開き、後ろで高い
  const neckline = curve([[0, 7.6], [10, 6.5], [24, 5.0], [42, 3.75], [70, 2.75], [110, 2.35], [180, 2.2]]);
  const FOLD = -4.5;
  const collarTop = (angle) => { const a = angle * RAD, c = Math.cos(a), s = Math.sin(a); return [s * 4.75, lerp(FOLD - 0.9, FOLD + 1.3, (1 - c) / 2), -2.35 + c * 4.55]; };
  function buildClothes(mesh, isRough) {
    const q = isRough ? 0.25 : 1, n = (count) => Math.max(2, Math.round(count * q));
    // ブラウスと上着
    mesh.grid(n(14), n(40), (i, j) => ({ p: torsoAt(j / n(40) * 360, lerp(1.2, 9.5, i / n(14)), 0.05).p, mat: WHITE, ao: 0.46, uv: [j / n(40) * 30, i] }), { loop: true, flip: true });
    mesh.grid(n(30), n(72), (i, j) => {
      const angle = j / n(72) * 360, half = angle > 180 ? 360 - angle : angle, edge = neckline(half), v = lerp(edge, 10, (i / n(30)) ** 1.3);
      const fold = 0.16 * Math.sin(half * 0.42 + v * 2.2) * bell(half, 62, 22) * bell(v, 7, 2.2) + 0.12 * Math.sin(v * 5 + half * 0.1) * bell(half, 86, 14) * bell(v, 6.4, 1.6);
      return { p: torsoAt(angle, v, i === 0 ? 0.05 : 0.42 + fold).p, mat: COAT, ao: 0.5 + fold * 0.6, uv: [angle * 0.3, v * 3] };
    }, { loop: true, flip: true });
    for (const side of [1, -1]) {
      const m = (at) => (s) => { const [a, v] = at(s); return [side * a, v]; }, flip = side < 0;
      // 袖。肩の付け根に少しふくらみを持たせる
      const arm = path([[11.6 * side, -15.6, -2.6], [14.9 * side, -17.0, -2.6], [16.7 * side, -20.4, -2.4], [17.5 * side, -26, -2.0], [17.9 * side, -33, -1.4]]);
      tube(mesh, arm, n(26), (s) => lerp(3.2, 4.95, smooth(0, 0.2, s)) + 0.3 * bell(s, 0.2, 0.09) - s * 0.7, { mat: COAT, ring: n(22), line: 1 });
      // 下襟。外へ折り返した幅のある布
      const inner = m((s) => { const a = lerp(4, 128, s ** 1.25); return [a, neckline(a) + 0.02]; });
      const outer = m((s) => { const a = lerp(4, 128, s ** 1.25); return [a + 13 * bell(s, 0.42, 0.24), neckline(a) + lerp(0.15, 1.05, smooth(0, 0.3, s)) + 0.75 * bell(s, 0.42, 0.12) - 0.35 * smooth(0.6, 1, s)]; });
      sheet(mesh, n(34), n(8), flip ? outer : inner, flip ? inner : outer, { height: 0.5, thick: 0.3, mat: COAT, ao: 0.62, bulge: 0.12 });
      if (!isRough) {
        tube(mesh, (s) => { const [a, v] = outer(s); return torsoAt(a, v, 0.72).p; }, 60, 0.13, { mat: GOLD });
        tube(mesh, (s) => { const [a, v] = inner(s); return torsoAt(a, v, 0.6).p; }, 40, 0.09, { mat: GOLD });
      }
      // ブラウスの襟。首の後ろから立ち、前で尖って折り返す
      const width = curve([[4, 4.4], [16, 5.9], [30, 4.3], [70, 3.2], [180, 3.0]]);
      const lean = curve([[4, 1.9], [22, 2.7], [40, 2.2], [90, 1.9], [180, 1.7]]);
      const flap = (a, t) => {
        const top = collarTop(a), out = unit([top[0], 0, top[2] + 2.35]), drop = width(a) * t, spread = 0.25 + lean(a) * t ** 0.8 + 0.35 * Math.sin(t * Math.PI);
        const slide = Math.max(0, 26 - a) * 0.125 * t;
        return add(add(top, mul(out, spread)), [slide, -drop, 0]);
      };
      for (const layer of [0, 1]) mesh.grid(n(30), n(8), (i, j) => {
        const a = lerp(5, 180, (i / n(30)) ** 1.4), t = j / n(8), p = flap(a, layer ? Math.min(t, 0.985) : t), out = unit([p[0], 0.2, p[2] + 2.4]);
        const q3 = add(p, mul(out, layer ? -0.24 : 0));
        return { p: [q3[0] * side, q3[1], q3[2]], mat: WHITE, ao: 0.6, line: 0.8, uv: [i, t * 4], head: 0.15 * (1 - t) };
      }, { flip: (side > 0) !== (layer === 0) });
      // リボン。輪が2つ、垂れが2本
      const bow = [0.25 * side, -9.7, 4.9];
      mesh.grid(n(28), n(10), (i, j) => {
        const s = i / n(28), w = j / n(10) * 2 - 1, open = Math.sin(s * Math.PI), front = s < 0.5 ? 1 : -1;
        const x = 5.6 * Math.sin(s * Math.PI) ** 0.85, size = lerp(0.62, 1.95, smooth(0, 0.75, open)) * (s < 0.5 ? 1 : 0.86);
        const z = front * 1.15 * Math.sin(Math.min(s, 1 - s) * 2 * Math.PI) ** 0.8 - open * 1.3, crease = 0.16 * Math.sin(w * 7) * (1 - open * 0.75);
        return { p: add(bow, [side * x, w * size + open * 0.75 - 0.1 * x * w * 0.4, z + crease]), mat: RIBBON, ao: front > 0 ? 0.52 : 0.2, uv: [w * 3, s * 8], sway: open * 0.25, phase: side };
      }, { flip: side > 0 });
      mesh.grid(n(18), n(8), (i, j) => {
        const s = i / n(18), w = j / n(8) * 2 - 1, wide = lerp(0.55, 1.55, s ** 0.8), notch = i === n(18) ? -1.0 * (1 - Math.abs(w)) : 0;
        const y = -9.9 - 9.2 * s - notch * -1, x = side * (0.5 + 2.9 * s ** 1.2 + w * wide * 0.96) , v = curve(TORSO.map((r, k) => [-r[0], k]))(-y), z = torsoAt(Math.atan2(x, 9) / RAD, v, 0).p[2];
        return { p: [x, y + w * side * 0.25 * s, Math.max(z, lerp(4.4, z, smooth(0, 0.35, s))) + 1.25 + 0.2 * Math.sin(w * 4 + s * 6) * (1 - s * 0.5)], mat: RIBBON, ao: 0.42 + 0.1 * w * side, uv: [w * 3, s * 12], sway: s * 0.35, phase: side + 2 };
      }, { flip: side > 0 });
    }
    ball(mesh, [0, -9.6, 5.7], 1.15, { mat: RIBBON, stretch: [1.05, 1.2, 0.9] , rows: n(8), columns: n(14) });
    if (isRough) return;
    // 留め具。丸い石を、金の輪と爪で留める
    ball(mesh, [0, -9.6, 6.55], 0.92, { mat: GEM, stretch: [1, 1.12, 0.55], rows: 8, columns: 16 });
    tube(mesh, (s) => [Math.sin(s * 2 * Math.PI) * 1.05, -9.6 + Math.cos(s * 2 * Math.PI) * 1.17, 6.55], 36, 0.17, { closed: true, ring: 8 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; ball(mesh, [Math.sin(a) * 1.28, -9.6 + Math.cos(a) * 1.42, 6.5], 0.15, { rows: 5, columns: 8 }); }
    // 耳飾り、髪留め
    for (const side of [1, -1]) {
      ball(mesh, [side * 7.85, 5.75, -0.6], 0.2, { head: 1 });
      ball(mesh, [side * 7.95, 4.85, -0.55], 0.36, { mat: GEM, head: 1, stretch: [0.8, 1.5, 0.8], rows: 8, columns: 10 });
    }
  }
  /** 縫い目、金具、ボタン。最後の段階だけで足す */
  function buildDetails(mesh) {
    for (const side of [1, -1]) {
      const edge = (s) => { const a = lerp(4, 128, s ** 1.25); return [side * (a + 13 * bell(s, 0.42, 0.24)), neckline(a) + lerp(0.15, 1.05, smooth(0, 0.3, s)) + 0.75 * bell(s, 0.42, 0.12) - 0.35 * smooth(0.6, 1, s)]; };
      const inset = (s) => { const [a, v] = edge(s), b = lerp(4, 128, s ** 1.25); return [lerp(a, side * b, 0.2), lerp(v, neckline(b), 0.22)]; };
      for (let k = 0; k < 46; k++) { const from = (k + 0.2) / 46, to = (k + 0.72) / 46; tube(mesh, (s) => { const [a, v] = inset(lerp(from, to, s)); return torsoAt(a, v, 0.93).p; }, 2, 0.045, { mat: THREAD, ring: 4, line: 0 }); }
      for (let k = 0; k < 40; k++) { const v0 = lerp(4.6, 10, (k + 0.2) / 40), v1 = lerp(4.6, 10, (k + 0.7) / 40); tube(mesh, (s) => torsoAt(side * 63, lerp(v0, v1, s), 0.62).p, 2, 0.05, { mat: THREAD, ring: 4, line: 0 }); }
      for (const v of [7.9, 9.1]) { const c = torsoAt(side * 15, v, 0.75); ball(mesh, c.p, 0.62, { stretch: [1, 1, 0.45], rows: 8, columns: 16 }); }
      const pin = torsoAt(side * 34, 6.6, 0.8);
      if (side > 0) { ball(mesh, pin.p, 0.55, { stretch: [1, 1, 0.5] }); tube(mesh, (s) => { const p = mix(pin.p, torsoAt(15, 7.9, 1.0).p, s); return [p[0], p[1] - 1.7 * Math.sin(s * Math.PI), p[2] + 0.35]; }, 26, (s) => 0.09 + 0.05 * Math.abs(Math.sin(s * 26 * Math.PI / 2)), { ring: 5 }); }
    }
  }
  /** 髪留め。最後の段階だけで足す */
  function buildPin(mesh) {
    const at = (s, h) => { const p = shell(lerp(44, 60, s), lerp(30, 19, s), 1.35 + h); return p; };
    tube(mesh, (s) => at(s, 0), 10, 0.3, { flat: 0.6, head: 1, ring: 8, line: 0.8 });
    tube(mesh, (s) => add(at(s, 0.05), [0, -1.0, 0.1]), 10, 0.2, { flat: 0.6, head: 1, ring: 8, line: 0.8 });
    ball(mesh, at(0.12, 0.25), 0.42, { mat: GEM, head: 1 });
  }

  // ---- 目、まつげ、眉、口 ----
  const EYE = { x: 3.4, y: 8.95, size: 1.12 };
  const upperLid = curve([[-1.82, -0.46], [-1.6, 0.08], [-1.15, 0.72], [-0.5, 1.12], [0.2, 1.24], [0.9, 1.13], [1.45, 0.82], [1.85, 0.34]]);
  const lowerLid = curve([[-1.82, -0.42], [-1.45, -0.86], [-0.8, -1.2], [0, -1.33], [0.8, -1.2], [1.4, -0.72], [1.85, 0.3]]);
  const lidAt = (x, open) => lerp(lowerLid(x) + 0.1 + 0.12 * (1 - (x / 1.85) ** 2), upperLid(x), open);
  const LIDS = 33, LID_FROM = -1.95, LID_TO = 1.95;
  const lidTable = (open) => { const list = []; for (let i = 0; i < LIDS; i++) { const x = clamp(lerp(LID_FROM, LID_TO, i / (LIDS - 1)), -1.82, 1.85); list.push(lidAt(x, open), lowerLid(x)); } return new Float32Array(list); };
  /** 目の面。白目と瞳は、この面の上に描く */
  function eyeMesh() {
    const vertices = [], indices = [], n = 20;
    for (const side of [1, -1]) {
      const start = vertices.length / 9;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
        const x = lerp(-2, 2, j / n), y = lerp(-1.6, 1.6, i / n), { p, n: normal } = onFace(side * (EYE.x + x * EYE.size), EYE.y + y * EYE.size, 0.05);
        vertices.push(...p, ...normal, x, y, side);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = start + i * (n + 1) + j; indices.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
  }
  // 顔の上の線は、毎回同じ場所を引くので、先に細かい升目で表面を調べておく
  const faceTable = (() => {
    let table = null; const STEP = 0.2, X = 34, Y0 = 1.5, Y = 66;
    return (x, y, height) => {
      if (!table) { table = []; for (let i = 0; i <= Y; i++) for (let j = 0; j <= X; j++) table.push(onFace(j * STEP, Y0 + i * STEP)); }
      const fx = clamp(Math.abs(x) / STEP, 0, X - 0.001), fy = clamp((y - Y0) / STEP, 0, Y - 0.001), j = Math.floor(fx), i = Math.floor(fy), a = i * (X + 1) + j, s = fx - j, t = fy - i;
      const pick = (key) => mix(mix(table[a][key], table[a + 1][key], s), mix(table[a + X + 1][key], table[a + X + 2][key], s), t);
      const p = pick('p'), n = unit(pick('n')), f = x < 0 ? -1 : 1;
      return [f * (p[0] + n[0] * height), p[1] + n[1] * height, p[2] + n[2] * height, f * n[0], n[1], n[2]];
    };
  })();
  const LASH = [0.16, 0.075, 0.085], LASH_TIP = [0.42, 0.17, 0.16], BROW = [0.32, 0.18, 0.16], LIP = [0.52, 0.18, 0.18], CREASE = [0.62, 0.33, 0.3], LIPSHADE = [0.93, 0.58, 0.53];
  const lashThick = curve([[-1.82, 0.05], [-1.3, 0.17], [-0.4, 0.27], [0.6, 0.33], [1.4, 0.4], [1.85, 0.34], [2.15, 0.16], [2.4, 0.0]]);
  /** 顔の上の線を全部並べる。まばたきのたびに作り直す（約1,200点） */
  function faceLines(open, detail) {
    const vertices = [], indices = [];
    const ribbon = (count, at) => {
      const start = vertices.length / 10;
      for (let i = 0; i <= count; i++) { const { a, b, color, alpha = 1 } = at(i / count); vertices.push(...a, ...color, alpha, ...b, ...color, alpha); }
      for (let i = 0; i < count; i++) { const k = start + i * 2; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    };
    for (const side of [1, -1]) {
      const on = (x, y, h) => faceTable(side * (EYE.x + x * EYE.size), EYE.y + y * EYE.size, h);
      const lid = (x) => x <= 1.85 ? lidAt(x, open) : lidAt(1.85, open) + (x - 1.85) * lerp(-0.1, 0.55, open);
      ribbon(30, (s) => { const x = lerp(-1.82, 2.4, s), y = lid(x), t = lashThick(x) * lerp(0.75, 1, open), out = smooth(0.2, 1.6, x); return { a: on(x, y - 0.05, 0.16 + 0.14 * out), b: on(x, y + t, 0.09), color: mix(LASH, LASH_TIP, smooth(1.9, 2.4, x) * 0.6 + smooth(-1.4, -1.8, x) * 0.5) }; });
      // 目尻の跳ねと、下まつげ
      if (detail > 0.5) {
        [[0.9, 0.26, 0.22], [1.35, 0.42, 0.3], [1.72, 0.62, 0.3]].forEach(([x, dx, dy]) => ribbon(4, (s) => { const w = 0.13 * (1 - s), px = x + dx * s, py = lid(x) + 0.2 + dy * s ** 0.8 * lerp(-0.3, 1, open); return { a: on(px - w, py + w * 0.4, 0.12 + s * 0.3), b: on(px + w, py - w * 0.4, 0.12 + s * 0.3), color: mix(LASH, LASH_TIP, s) }; }));
        [[0.95, 0.1, -0.24], [1.3, 0.16, -0.22], [1.58, 0.2, -0.16]].forEach(([x, dx, dy]) => ribbon(3, (s) => { const w = 0.045 * (1 - s), px = x + dx * s, py = lowerLid(x) + 0.02 + dy * s; return { a: on(px - w, py, 0.1), b: on(px + w, py, 0.1), color: LASH_TIP }; }));
      }
      ribbon(16, (s) => { const x = lerp(0.1, 1.86, s), t = 0.075 * Math.sin(Math.PI * Math.min(1, s * 0.62 + 0.02)) ** 0.8; return { a: on(x, lowerLid(x) - t, 0.07), b: on(x, lowerLid(x) + 0.015, 0.08), color: LASH_TIP, alpha: smooth(0, 0.35, s) * 0.9 }; });
      ribbon(18, (s) => { const x = lerp(-1.15, 1.95, s), y = upperLid(x) + 0.52 + 0.1 * s - (1 - open) * 0.28, t = 0.075 * Math.sin(Math.PI * clamp(s, 0.02, 0.98)); return { a: on(x, y - t, 0.05), b: on(x, y + t * 0.3, 0.05), color: CREASE, alpha: 0.75 }; });
      ribbon(22, (s) => { const x = lerp(-1.75, 2.35, s), y = 2.5 + 0.5 * Math.sin((s * 0.82 + 0.06) * Math.PI) + 0.05 * s - (1 - open) * 0.12, t = 0.2 * (1 - s ** 2.2) * smooth(-0.12, 0.16, s); return { a: on(x, y - t, 0.09), b: on(x, y + t * 0.75, 0.09), color: BROW }; });
    }
    ribbon(30, (s) => { const x = lerp(-1.08, 1.08, s), c = Math.abs(x) / 1.08, y = 3.55 + 0.17 * c ** 1.7 - 0.035 * bell(x, 0, 0.28) + 0.02 * bell(c, 0.4, 0.2), t = 0.042 + 0.03 * bell(c, 0.86, 0.14) - 0.045 * smooth(0.9, 1, c); return { a: faceTable(x, y - t, 0.05), b: faceTable(x, y + t, 0.05), color: LIP }; });
    ribbon(10, (s) => { const x = lerp(-0.55, 0.55, s), t = 0.055 * Math.sin(Math.PI * s); return { a: faceTable(x, 2.72 - t + 0.12 * x * x, 0.04), b: faceTable(x, 2.72 + 0.12 * x * x, 0.04), color: LIPSHADE, alpha: 0.6 }; });
    // 小鼻の下の、ごく短い影
    ribbon(6, (s) => { const x = lerp(-0.26, 0.26, s), t = 0.05 * Math.sin(Math.PI * s); return { a: faceTable(x, 5.02 - t, 0.03), b: faceTable(x, 5.02 + t, 0.03), color: LIPSHADE, alpha: 0.75 }; });
    return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
  }

  // ---- 描画 ----
  const POSE = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aToon; layout(location=3) in vec3 aTan;
  layout(location=4) in vec4 aSurface; layout(location=5) in vec4 aBody;
  uniform mat4 uCamera, uHead; uniform vec3 uSway; uniform float uTime;
  // 頭の傾きと、髪とリボンの揺れ。首から下へ行くほど、頭に付いて動く割合が減る
  vec3 pose(vec3 p) {
    float s = aBody.z, wave = sin(uTime * 1.15 + aBody.w) * 0.6 + sin(uTime * 0.53 + aBody.w * 1.7) * 0.4;
    p += s * (uSway + vec3(wave * 0.42, 0.0, sin(uTime * 0.8 + aBody.w) * 0.24));
    return mix(p, (uHead * vec4(p, 1.0)).xyz, aBody.y);
  }
  vec3 turn(vec3 v) { return mix(v, mat3(uHead) * v, aBody.y); }`;
  const DEPTH_V = `${POSE}
  uniform vec4 uForward; flat out int vHair; out float vDepth;
  void main() { vec3 p = pose(aPos); gl_Position = uCamera * vec4(p, 1.0); vDepth = dot(vec4(p, 1.0), uForward); vHair = int(aSurface.z + 0.5) == 1 ? 1 : 0; }`;
  // 奥行きを3つの色に分けて書く。4つ目の色は、髪かどうか
  const DEPTH_F = `#version 300 es
  precision highp float; flat in int vHair; in float vDepth; out vec4 color;
  void main() { vec3 e = fract(vDepth * vec3(1.0, 255.0, 65025.0)); e.xy -= e.yz / 255.0; color = vec4(e, vHair == 1 ? 1.0 : 0.5); }`;
  const LINE_V = `${POSE}
  uniform vec2 uPixel; uniform float uWidth; flat out int vMat;
  void main() {
    vec4 c = uCamera * vec4(pose(aPos), 1.0); vec2 n = (uCamera * vec4(turn(aNrm), 0.0)).xy / uPixel;
    c.xy += n / max(length(n), 1e-5) * uPixel * uWidth * aBody.x * c.w; c.z += (uWidth > 0.0 ? 0.00012 : -0.0003) * c.w; gl_Position = c; vMat = int(aSurface.z + 0.5);
  }`;
  const LINE_F = `#version 300 es
  precision highp float; flat in int vMat; uniform float uAlpha; uniform int uMode; uniform vec3 uInk; out vec4 color;
  const vec3 LINES[8] = vec3[8](vec3(.55,.24,.22), vec3(.185,.085,.11), vec3(.075,.06,.13), vec3(.36,.37,.5), vec3(.02,.15,.23), vec3(.36,.2,.09), vec3(.35,.12,.05), vec3(.4,.3,.2));
  void main() { color = vec4(uMode == 1 ? uInk : LINES[vMat], 1.0) * uAlpha; }`;
  const MAIN_V = `${POSE}
  uniform mat4 uSun; uniform vec4 uForward;
  out vec3 vPos, vRest, vNrm, vToon, vTan; out vec2 vUv; out float vAo, vDepth, vPhase, vHeadShare; out vec4 vSun; flat out int vMat;
  void main() {
    vec3 p = pose(aPos); gl_Position = uCamera * vec4(p, 1.0); vPos = p; vRest = aPos; vNrm = turn(aNrm); vToon = turn(aToon); vTan = turn(aTan);
    vUv = aSurface.xy; vMat = int(aSurface.z + 0.5); vAo = aSurface.w; vPhase = aBody.w; vHeadShare = aBody.y; vDepth = dot(vec4(p, 1.0), uForward);
    vSun = uSun * vec4(p + normalize(vNrm) * 0.35, 1.0);
  }`;
  const TOOLS = `
  float unpack(vec3 e) { return dot(e, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)); }
  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }`;
  const MAIN_F = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 vPos, vRest, vNrm, vToon, vTan; in vec2 vUv; in float vAo, vDepth, vPhase, vHeadShare; in vec4 vSun; flat in int vMat; out vec4 color;
  uniform vec3 uLight, uEye, uLightHead, uInk, uPaper; uniform vec2 uLightView, uTexel; uniform sampler2D uDepth; uniform sampler2DShadow uShadow; uniform mat3 uViewTurn;
  uniform float uFlat, uFaceFix, uRamp, uLine, uGloss, uDetail, uPerCm; uniform int uMode;
  ${TOOLS}
  const vec3 BASE[8] = vec3[8](vec3(1.,.9,.845), vec3(.60,.40,.335), vec3(.33,.315,.43), vec3(.985,.975,.965), vec3(.17,.58,.60), vec3(.93,.72,.34), vec3(1.,.62,.16), vec3(1.,.80,.50));
  const vec3 SHADE[8] = vec3[8](vec3(.94,.7,.675), vec3(.385,.225,.235), vec3(.18,.16,.27), vec3(.74,.755,.875), vec3(.07,.33,.43), vec3(.56,.33,.17), vec3(.72,.25,.05), vec3(.55,.42,.36));
  const vec3 EDGE[8] = vec3[8](vec3(1.,.62,.52), vec3(.60,.29,.24), vec3(.30,.20,.44), vec3(.86,.76,.88), vec3(.08,.47,.62), vec3(.8,.42,.16), vec3(1.,.45,.08), vec3(.7,.5,.4));
  const vec3 DEEP[8] = vec3[8](vec3(.82,.52,.52), vec3(.235,.13,.165), vec3(.11,.095,.175), vec3(.56,.58,.74), vec3(.045,.2,.3), vec3(.34,.18,.12), vec3(.42,.1,.03), vec3(.36,.28,.26));

  float triangle(vec2 p, vec2 a, vec2 b, vec2 c, float soft) {
    vec2 ab = normalize(b - a), bc = normalize(c - b), ca = normalize(a - c);
    float d = min(min(ab.x * (p.y - a.y) - ab.y * (p.x - a.x), bc.x * (p.y - b.y) - bc.y * (p.x - b.x)), ca.x * (p.y - c.y) - ca.y * (p.x - c.x));
    return smoothstep(-soft, soft, d);
  }
  // 顔の影の絵。光が何度まで回っても明るいままか、を場所ごとに決めてある
  float faceLit(vec3 p, vec3 light) {
    float turnAngle = degrees(atan(light.x, light.z)), flip = turnAngle < 0.0 ? -1.0 : 1.0, a = abs(turnAngle), x = p.x * flip, y = p.y;
    float keep = 90.0 + 9.0 * x - 0.55 * max(0.0, y - 11.0) * max(0.0, y - 11.0) * 0.35;
    float cheek = triangle(vec2(x, y), vec2(-2.6, 4.2), vec2(-1.35, 7.5), vec2(-5.6, 7.9), 0.45);
    keep += 30.0 * cheek;
    float nose = triangle(vec2(x, y), vec2(0.0, 5.15), vec2(-0.05, 7.3), vec2(-1.25, 5.3), 0.14);
    keep -= 46.0 * nose;
    keep -= 12.0 * smoothstep(-0.6, -2.2, x) * smoothstep(1.4, 0.4, abs(y - 9.3)) * (1.0 - cheek);
    keep -= 14.0 * smoothstep(0.9, -0.6, x) * exp(-pow((y - 2.45) / 0.4, 2.0)) * smoothstep(1.4, 0.6, abs(x));
    return smoothstep(-2.4, 2.4, keep - a);
  }
  vec4 seen(vec2 offset) { return texture(uDepth, gl_FragCoord.xy * uTexel + offset); }
  // すぐ奥に別の面がある縁か。裏返した面では線が出ない、1枚の布に使う
  float border(float size) {
    float far = 0.0; vec2 s = uTexel * size;
    far = max(max(unpack(seen(vec2(s.x, 0.0)).rgb), unpack(seen(vec2(-s.x, 0.0)).rgb)), max(unpack(seen(vec2(0.0, s.y)).rgb), unpack(seen(vec2(0.0, -s.y)).rgb)));
    return smoothstep(0.0025, 0.0045, far - vDepth);
  }
  float sunlight() {
    vec3 q = vSun.xyz / vSun.w * 0.5 + 0.5; float s = 0.0, e = 1.0 / 1024.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(uShadow, vec3(q.xy + vec2(i, j) * e, q.z - 0.0016));
    return smoothstep(0.3, 0.7, s / 9.0);
  }
  void main() {
    vec3 flatN = normalize(cross(dFdx(vPos), dFdy(vPos))), N = normalize(mix(normalize(vNrm), flatN, uFlat)), V = normalize(uEye - vPos);
    bool isSkin = vMat == 0, isHair = vMat == 1, isFace = isSkin && vUv.x < 50.0;
    vec3 base = BASE[vMat], shade = SHADE[vMat], edge = EDGE[vMat], deep = DEEP[vMat];
    float front = isFace ? clamp(vTan.x + vTan.y + vTan.z, 0.0, 1.0) : 0.0;
    if (isFace) front = length(vTan);

    // --- 段階1〜3: ふつうの立体の陰 ---
    vec3 plainN = normalize(mix(N, normalize(vToon), isFace ? uFaceFix * front : 0.0));
    float half_ = dot(plainN, uLight) * 0.5 + 0.5, gleam = pow(max(dot(plainN, normalize(uLight + V)), 0.0), 34.0);
    vec3 plain = base * mix(vec3(.4,.4,.46), vec3(1.03,1.02,1.0), pow(half_, 1.7)) + gleam * (isHair ? 0.16 : 0.12);

    // --- 段階4〜: 影の色を選ぶ ---
    vec3 T = normalize(mix(N, normalize(vToon), isHair ? 0.92 : front));
    float nl = dot(T, uLight), soft = isSkin ? 0.05 : isHair ? 0.05 : 0.035;
    float lit = smoothstep(-soft, soft, nl - 0.06 + (vAo - 0.5) * 1.1);
    float cast_ = sunlight();
    if (isFace) {
      float onMap = front * smoothstep(-0.62, -0.42, normalize(vNrm).y);
      lit = mix(lit * mix(1.0, cast_, smoothstep(5.6, 4.0, vRest.y)), faceLit(vRest, uLightHead), onMap);
      // 前髪の影。光の来る方へ少しずらした所に髪があれば、その下は影
      float hang = 0.0; vec2 step_ = uLightView * uPerCm * uTexel;
      for (int i = 0; i < 4; i++) { vec4 s = seen(step_ * (0.62 + 0.13 * float(i)) + vec2(float(i & 1) - .5, float(i >> 1) - .5) * uTexel); hang += s.a > 0.9 && unpack(s.rgb) < vDepth - 0.0035 ? 0.25 : 0.0; }
      lit *= 1.0 - smoothstep(0.2, 0.8, hang) * onMap * smoothstep(-0.25, 0.2, uLightHead.z);
      lit = smoothstep(0.32, 0.68, lit);
    } else if (isHair) {
      // 束の片側を影にして、1本ずつの丸みを見せる。上に重なる束の影も少しだけ受ける
      float over = 0.0; vec2 reach = uLightView * uPerCm * uTexel;
      for (int i = 1; i <= 4; i++) { float gap = vDepth - unpack(seen(reach * 0.19 * float(i)).rgb); over += gap > 0.0011 + 0.0006 * float(i) && gap < 0.03 ? 0.25 : 0.0; }
      lit *= smoothstep(-0.34, -0.1, dot(N, uLight)) * mix(1.0, cast_, 0.4 + 0.6 * smoothstep(9.0, 2.0, vRest.y)) * (1.0 - smoothstep(0.1, 0.6, over) * smoothstep(-0.5, 0.0, dot(uLight, V)));
    } else lit *= cast_;
    vec3 toon = mix(shade, base, lit);
    toon = mix(toon, edge, 4.0 * lit * (1.0 - lit) * (isSkin ? 0.6 : 0.4));
    // 髪は、内側を向いた面をいちばん暗くする。首の後ろに見える髪が奥へ引く
    float inner = isHair ? smoothstep(0.15, -0.35, dot(N, normalize(vec3(vRest.x, 0.0, vRest.z + 2.5)))) * smoothstep(9.0, 5.0, vRest.y) : 0.0;
    toon = mix(toon, deep, max(inner * 0.92, smoothstep(0.34, 0.12, vAo) * (isHair ? 0.85 : 0.7)));
    if (isHair) toon *= mix(vec3(1.0), vec3(1.02, .95, .95), smoothstep(6.0, -14.0, vRest.y));
    if (isFace) {
      vec2 cheek = (vec2(abs(vRest.x), vRest.y) - vec2(4.35, 6.35)) / vec2(1.75, 0.95);
      toon = mix(toon, toon * vec3(1.0, .8, .77), exp(-dot(cheek, cheek) * 1.3) * front * 0.75);
    }

    // --- 段階6〜: 髪の輪、縁の光 ---
    float side_ = dot(normalize(vNrm), uLight);
    if (isHair) {
      vec3 up = normalize(vec3(0.0, 1.0, 0.0) + V * vec3(.34, .0, .34));
      float height = degrees(asin(clamp(dot(normalize((vRest - vec3(0.0, 12.2, -1.4)) * vec3(1.35, 1.0, 1.12)), up), -1.0, 1.0)));
      float arc = 1.0 - vUv.x * vUv.x, comb = (noise(vUv.x * 5.0 + vPhase * 9.0) - 0.5) * 3.2 * uDetail, w = max(fwidth(height), 0.35);
      float low = 41.0 - 5.0 * arc + comb, high = 52.0 - 2.5 * arc + comb * 0.6;
      float ring = smoothstep(low - w, low + w, height) * smoothstep(high + w, high - w, height) * step(0.02, vUv.y);
      ring += 0.45 * smoothstep(33.5 - w, 33.5 + w, height + arc * 3.0 - comb) * smoothstep(36.0 + w, 36.0 - w, height + arc * 3.0 - comb);
      toon = mix(toon, mix(base * 1.35 + vec3(.09, .04, .02), vec3(1.0, .87, .74), 0.42), clamp(ring, 0.0, 1.0) * uGloss * mix(0.22, 0.92, lit) * smoothstep(0.25, 0.45, vAo));
    }
    if (isHair) {
      vec3 flow = normalize(vTan), H2 = normalize(uLight + V * 1.4); float th = dot(flow, H2) + (noise(vUv.x * 4.0 + vPhase * 5.0) - .5) * .16;
      toon = mix(toon, min(base * 1.12 + .05, vec3(1.)), smoothstep(.045, .02, abs(th - .06)) * smoothstep(8.0, 0.0, vRest.y) * lit * uGloss * .55 * (1.0 - vUv.x * vUv.x));
    }
    vec2 viewN = (uViewTurn * normalize(vNrm)).xy; float room = unpack(seen(viewN * uPerCm * 0.17 * uTexel).rgb) - vDepth;
    float rim = smoothstep(0.016, 0.024, room) * smoothstep(0.05, 0.45, side_ + 0.25) * smoothstep(0.35, 0.7, length(viewN));
    toon = mix(toon, min(base * 1.2 + vec3(.24, .19, .15), vec3(1.0)), rim * uGloss * (isSkin ? 0.7 : 0.8));

    // --- 材質の光り方 ---
    vec3 H = normalize(uLight + V); float nh = max(dot(N, H), 0.0);
    if (vMat == 5) {
      float up = reflect(-V, N).y; vec3 metal = mix(vec3(.38,.2,.1), vec3(.86,.6,.24), smoothstep(-.5, .05, up)); metal = mix(metal, vec3(1.,.92,.62), smoothstep(.28, .42, up)); metal = mix(metal, vec3(.78,.5,.2), smoothstep(.6, .72, up));
      toon = mix(toon, metal * mix(.72, 1.06, lit) + smoothstep(.93, .97, nh) * .5, mix(.55, 1.0, uDetail));
    } else if (vMat == 6) {
      float facet = noise(floor(vUv.x * 2.6) * 3.1 + floor(vUv.y * 3.4) * 7.7), low = 1.0 - max(dot(N, V), 0.0);
      toon = mix(vec3(.62,.17,.03), vec3(1.,.78,.27), smoothstep(.35, -.75, N.y) * .85 + low * .15) * (1.0 + (facet - .5) * .5 * uDetail) + smoothstep(.955, .975, nh) * .9;
    } else if (vMat == 4) {
      float sheen = pow(1.0 - abs(dot(normalize(N + vec3(0., .12, 0.)), H)), 2.0);
      toon += uDetail * lit * vec3(.1,.16,.15) * smoothstep(.8, .94, nh + .1 * sin(vUv.x * 5.0));
      toon *= 1.0 + uDetail * 0.05 * sin(vUv.y * 90.0) * smoothstep(.9, .3, fwidth(vUv.y * 90.0));
    } else if (vMat == 2) {
      // 綾織り。面の向きに合う平面から模様を当てる
      vec3 k = vRest * 12.0, w = pow(abs(normalize(vNrm)), vec3(6.0)); w /= w.x + w.y + w.z; float fade = smoothstep(1.2, 0.45, max(fwidth(k.x) + fwidth(k.y), fwidth(k.z)));
      toon *= 1.0 + uDetail * fade * 0.075 * (w.z * sin(k.x + k.y) + w.x * sin(k.z + k.y) + w.y * sin(k.x + k.z)); toon += uDetail * lit * vec3(.035,.045,.075) * smoothstep(.55, .95, nh);
    } else if (vMat == 3) {
      float pleat = abs(abs(vRest.x) - 2.3); toon *= 1.0 - uDetail * .16 * smoothstep(fwidth(vRest.x) * 1.4 + .03, .02, min(pleat, min(abs(pleat - .55), abs(pleat - 1.1)))) * step(vRest.y, -8.5) * step(5.0, vRest.z);
      toon -= uDetail * lit * .005 * sin(vRest.y * 26.0) * smoothstep(1.4, .6, fwidth(vRest.y * 26.0));
    }
    if (isHair) {
      float k = vUv.x * 4.5 + vPhase * 7.0, w = fwidth(k), l = noise(k), m = noise(k * 2.3 + 11.0), fade = smoothstep(1.1, 0.35, w) * smoothstep(0.02, 0.12, vUv.y);
      toon *= 1.0 - uDetail * fade * (0.1 * smoothstep(.55, .85, l) - 0.06 * smoothstep(.66, .86, m));
    }
    if (isFace && uDetail > 0.0) {
      vec2 p = vec2(abs(vRest.x), vRest.y);
      float hatch = smoothstep(.055, .02, abs(fract((p.x + p.y * .42) * 1.45) - .5) / 1.45) * smoothstep(.42, .3, abs(p.y - 6.42)) * smoothstep(1.0, .75, abs(p.x - 4.35));
      toon = mix(toon, vec3(.93,.47,.43), hatch * .5 * uDetail * front);
      float shine = smoothstep(.17, .09, length((vRest.xy - vec2(.12, 6.22)) / vec2(1., 1.5))) * .75 + smoothstep(.1, .04, abs(p.y - 3.06)) * smoothstep(.42, .2, abs(vRest.x - .12)) * .55;
      toon = mix(toon, vec3(1.0,.985,.96), shine * uDetail * front * mix(.3, 1., lit));
      float lips = smoothstep(.62, .3, length((vRest.xy - vec2(0., 3.42)) / vec2(1.45, .72)));
      toon = mix(toon, toon * vec3(1.0,.84,.83), lips * uDetail * front * .75);
    }
    float lineSize = clamp(uPerCm * 0.075, 0.9, 3.0);
    if (vMat == 4) toon = mix(toon, vec3(.02, .15, .23), border(lineSize) * uLine * 0.85);
    vec3 c = mix(plain, toon, uRamp);
    if (uMode == 1) c = mix(uPaper, uInk, border(lineSize));
    if (uMode == 2) c = mix(uPaper, base, 0.35) * mix(0.78, 1.06, half_);
    color = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;
  const EYE_V = `#version 300 es
  precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aEye; uniform mat4 uCamera, uHead; uniform vec3 uEye; uniform float uBias; out vec3 vEye, vView, vPos;
  void main() { vec3 p = (uHead * vec4(aPos, 1.0)).xyz; gl_Position = uCamera * vec4(p, 1.0); gl_Position.z -= uBias * gl_Position.w; vEye = aEye; vPos = p; vView = transpose(mat3(uHead)) * (uEye - p); }`;
  const EYE_F = `#version 300 es
  precision highp float; in vec3 vEye, vView, vPos; uniform vec2 uLids[${LIDS}], uGaze; uniform vec3 uLightHead, uInk, uPaper; uniform float uRamp, uGloss, uDetail; uniform int uMode; out vec4 color;
  ${TOOLS}
  void main() {
    vec2 e = vEye.xy; float side = vEye.z, k = clamp((e.x + 1.95) / 3.9, 0.0, 0.9999) * ${LIDS - 1}.0; int i = int(k); vec2 lid = mix(uLids[i], uLids[i + 1], fract(k));
    float w = fwidth(e.y) * 0.8, open = smoothstep(-w, w, lid.x - e.y) * smoothstep(-w, w, e.y - lid.y) * step(-1.85, e.x) * step(e.x, 1.87);
    if (open < 0.004) discard;
    vec3 v = normalize(vView); vec2 deep = -vec2(v.x * side, v.y) / max(v.z + 0.25, 0.35);   // 瞳は、目の面より奥にある
    float under = lid.x - e.y;
    vec3 white = mix(vec3(.975,.97,.98), vec3(.83,.81,.88), smoothstep(.55, 1.7, abs(e.x + .1)) * .8); white = mix(white, vec3(.66,.62,.74), smoothstep(.62, .12, under) * uRamp);
    vec2 center = vec2(uGaze.x * side - .04, uGaze.y - .02) + deep * .14, q = (e - center) / vec2(1.2, 1.47); float r = length(q), aa = fwidth(r) * .9;
    float ang = atan(q.x, q.y), h = q.y * .5 + .5;
    vec3 iris = mix(vec3(.35,.82,.78), vec3(.05,.37,.5), smoothstep(.12, .62, h)); iris = mix(iris, vec3(.02,.13,.25), smoothstep(.55, .98, h));
    vec3 simple = vec3(.1,.45,.55);
    float ray = noise(ang * 9.0 + 40.0) * .6 + noise(ang * 21.0 + 90.0) * .4; iris *= 1.0 + uDetail * (ray - .5) * .5 * smoothstep(.3, .55, r);
    iris = mix(iris, vec3(.6,.97,.88), smoothstep(.2, .0, abs(length((q - vec2(0., .18)) * vec2(1.0, .92)) - .68)) * smoothstep(.0, -.55, q.y) * .7 * uDetail);
    iris = mix(iris, vec3(.015,.07,.16), smoothstep(.82, .96, r) * .85);
    vec2 pq = (e - center - deep * .1) / vec2(1.2, 1.47); float pupil = smoothstep(aa, -aa, length(pq * vec2(1.05, .95)) - .33);
    iris = mix(iris, vec3(.01,.045,.12), pupil * .94);
    iris = mix(iris, mix(iris, vec3(.01,.06,.15), .75), smoothstep(.75, .1, under));
    iris = mix(simple * mix(.6, 1.1, 1. - h), iris, uRamp);
    vec3 c = mix(white, iris, smoothstep(aa, -aa, r - 1.0));
    // 目に映る光。奥の瞳より手前にあるので、視線を動かしてもほとんど動かない
    float s = uLightHead.x * side >= 0. ? 1. : -1.; vec2 g = e - vec2(uGaze.x * side, uGaze.y) * .7 - deep * .02;
    float big = smoothstep(.05, -.03, length((g - vec2(.4 * s, .5)) / vec2(1., 1.18)) - .3), small = smoothstep(.04, -.03, length(g - vec2(-.42 * s, -.5)) - .135), dotty = smoothstep(.03, -.03, length(g - vec2(-.1 * s, .82)) - .08) * uDetail;
    c = mix(c, vec3(1.), max(big, max(small * .92, dotty)) * uRamp);
    c = mix(c, c * vec3(1.,.82,.8), smoothstep(-1.45, -1.8, e.x) * .8);
    if (uMode == 1) c = mix(uPaper, uInk, smoothstep(aa * 2., .0, abs(r - 1.)) + pupil * .8);
    if (uMode == 2) c = mix(uPaper, c, .5);
    color = vec4(c, open);
  }`;
  const MARK_V = `#version 300 es
  precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aColor; uniform mat4 uCamera, uHead; uniform vec4 uForward; uniform vec3 uEye; uniform float uBias; out vec4 vColor; out float vDepth, vFacing;
  void main() { vec3 p = (uHead * vec4(aPos, 1.0)).xyz; gl_Position = uCamera * vec4(p, 1.0); gl_Position.z -= uBias * gl_Position.w; vColor = aColor; vDepth = dot(vec4(p, 1.0), uForward); vFacing = dot(normalize(uEye - p), mat3(uHead) * aNrm); }`;
  const MARK_F = `#version 300 es
  precision highp float; in vec4 vColor; in float vDepth, vFacing; uniform sampler2D uDepth; uniform vec2 uTexel; uniform float uThrough; uniform int uMode; uniform vec3 uInk; out vec4 color;
  ${TOOLS}
  void main() {
    float a = vColor.a;
    if (uThrough > 0.0) { vec4 s = texture(uDepth, gl_FragCoord.xy * uTexel); float gap = vDepth - unpack(s.rgb); if (s.a < 0.9 || gap < 0.0 || gap > 0.05 || vFacing < 0.25) discard; a *= uThrough; }
    color = vec4(uMode == 1 ? uInk : vColor.rgb, a);
  }`;

  const multiply = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const lookAt = (eye, target, up = [0, 1, 0]) => { const f = unit(sub(target, eye)), s = unit(cross(f, up)), u = cross(s, f); return { m: new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]), s, u, f }; };
  const perspective = (tan, aspect, near, far) => new Float32Array([1 / (tan * aspect), 0, 0, 0, 0, 1 / tan, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
  const orthographic = (size, near, far) => new Float32Array([1 / size, 0, 0, 0, 0, 1 / size, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
  const euler = ([x, y, z], pivot) => {
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const m = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, 0, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, 0, sy * cx, -sx, cy * cx, 0, 0, 0, 0, 1];
    for (let k = 0; k < 3; k++) m[12 + k] = pivot[k] - (m[k] * pivot[0] + m[4 + k] * pivot[1] + m[8 + k] * pivot[2]);
    return new Float32Array(m);
  };
  const HEAD_PIVOT = [0, -2, -3], NEAR = 60, FAR = 220, SHADOW = 1024;

  class Renderer {
    /** hair を false にすると、髪と髪留めを作らない。別の作りの髪を passes で足すときに使う */
    constructor({ hair = true } = {}) {
      this.canvas = document.createElement('canvas');
      const gl = this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
      if (!gl) throw new Error('WebGL2 が使えません');
      this.programs = Object.fromEntries(Object.entries({ depth: [DEPTH_V, DEPTH_F], main: [MAIN_V, MAIN_F], line: [LINE_V, LINE_F], eye: [EYE_V, EYE_F], mark: [MARK_V, MARK_F] }).map(([key, [v, f]]) => [key, this.#program(v, f)]));
      chance = random(20);
      const make = (...parts) => { const mesh = new Mesh(); parts.forEach((part) => part(mesh)); return mesh; };
      const rough = make((m) => buildHead(m, true), (m) => buildEars(m, true), (m) => hair && buildHair(m, true), (m) => buildClothes(m, true));
      const full = make((m) => buildHead(m, false), (m) => buildEars(m, false), (m) => hair && buildHair(m, false), (m) => buildClothes(m, false));
      const extra = hair ? make(buildFineHair, buildDetails, buildPin) : make(buildDetails);
      const eyes = eyeMesh(), lines = faceLines(1, 1);
      const flatParts = eyes.indices.length / 3 + lines.indices.length / 3;
      this.counts = { rough: Math.round(rough.triangles + flatParts), full: Math.round(full.triangles + flatParts), extra: extra.triangles };
      const layout = [[0, 3], [1, 3], [2, 3], [3, 3], [4, 4], [5, 4]];
      this.meshes = { rough: this.#upload(rough, layout, FLOATS), full: this.#upload(full, layout, FLOATS), extra: this.#upload(extra, layout, FLOATS) };
      this.eyes = this.#upload(eyes, [[0, 3], [1, 3], [2, 3]], 9);
      this.marks = this.#upload(lines, [[0, 3], [1, 3], [2, 4]], 10);
      this.markKey = '1,1';
      this.shadow = this.#target(SHADOW, SHADOW, true);
    }
    #program(vertex, fragment) {
      const gl = this.gl, program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const places = {}, count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) { const { name } = gl.getActiveUniform(program, i), key = name.replace('[0]', ''); places[key] = gl.getUniformLocation(program, name); }
      return { program, places };
    }
    #upload(mesh, layout, stride) {
      const gl = this.gl, array = gl.createVertexArray(), vertices = gl.createBuffer(), indices = gl.createBuffer();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.STATIC_DRAW);
      let offset = 0;
      for (const [place, size] of layout) { gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride * 4, offset * 4); offset += size; }
      gl.bindVertexArray(null);
      return { array, vertices, count: mesh.indices.length, source: mesh.indices };
    }
    #target(width, height, isShadow) {
      const gl = this.gl, texture = gl.createTexture(), depth = isShadow ? texture : gl.createRenderbuffer(), frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (isShadow) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, width, height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const filter = isShadow ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (isShadow) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      if (isShadow) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); } else {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { texture, depth, frame, width, height, isShadow };
    }
    resize(width, height, ratio) {
      const w = Math.round(width * ratio), h = Math.round(height * ratio), gl = this.gl;
      if (this.canvas.width === w && this.canvas.height === h && this.depth) return;
      this.canvas.width = w; this.canvas.height = h;
      if (this.depth) { gl.deleteTexture(this.depth.texture); gl.deleteRenderbuffer(this.depth.depth); gl.deleteFramebuffer(this.depth.frame); }
      this.depth = this.#target(w, h, false);
    }
    #use(key, values) {
      const gl = this.gl, { program, places } = this.programs[key];
      gl.useProgram(program);
      for (const [name, value] of Object.entries(values)) {
        const place = places[name]; if (place === undefined) continue;
        if (name === 'uDepth' || name === 'uShadow' || name === 'uMode') gl.uniform1i(place, value);
        else if (typeof value === 'number') gl.uniform1f(place, value);
        else if (name === 'uLids') gl.uniform2fv(place, value);
        else if (value.length === 2) gl.uniform2fv(place, value);
        else if (value.length === 3) gl.uniform3fv(place, value);
        else if (value.length === 4) gl.uniform4fv(place, value);
        else if (value.length === 9) gl.uniformMatrix3fv(place, false, value);
        else gl.uniformMatrix4fv(place, false, value);
      }
    }
    #draw(mesh) { const gl = this.gl; gl.bindVertexArray(mesh.array); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0); }
    #wire(mesh) {
      const gl = this.gl;
      if (!mesh.wire) {
        const s = mesh.source, lines = new Uint32Array(s.length * 2);
        for (let i = 0, k = 0; i < s.length; i += 3) for (let e = 0; e < 3; e++) { lines[k++] = s[i + e]; lines[k++] = s[i + (e + 1) % 3]; }
        mesh.wire = gl.createBuffer(); mesh.wireCount = lines.length;
        gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.wire); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW);
      }
      gl.bindVertexArray(mesh.array); const held = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.wire); gl.drawElements(gl.LINES, mesh.wireCount, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, held);
    }
    /** 差し込み口を1つ呼び、変えられた設定を元へ戻す */
    #insert(pass, info, frame) {
      if (!pass) return;
      const gl = this.gl, { width, height } = frame || this.canvas;
      gl.bindVertexArray(null); pass(gl, info);
      gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, frame ? frame.frame : null); gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    #bindMaps() { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.depth.texture); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadow.texture); }
    /**
     * passes: { shadow, depth, main }。それぞれの絵に部品を描き終えた直後に (gl, info) で呼ぶ。設定は戻さなくてよい
     * yaw, pitch: 見る向き / light, elevation: 光の向き（度） / stage: 1〜7 / open: 目の開き
     * blend: 段階が切り替わる途中の濃さ { face, ramp, line, gloss, detail }。省くと stage から決める
     */
    render({ yaw = 0, pitch = 0, light = 30, elevation = 25, stage = 7, open = 1, wire = 0, time = 0, nod = [0, 0, 0], gaze = [0, 0], zoom = 1, focus = 0, shiftX = 0, sway = [0, 0, 0], ink = [0.06, 0.14, 0.25], paper = [1, 1, 1], blend, passes }) {
      const gl = this.gl, w = this.canvas.width, h = this.canvas.height, distance = 135;
      const on = (n) => stage >= n ? 1 : 0, b = blend || { face: on(3), ramp: on(4), line: on(5), gloss: on(6), detail: on(7) };
      const parts = stage < 2 ? [this.meshes.rough] : stage < 7 ? [this.meshes.full] : [this.meshes.full, this.meshes.extra];
      const cy = Math.cos(pitch * RAD), direction = [Math.sin(yaw * RAD) * cy, Math.sin(pitch * RAD), Math.cos(yaw * RAD) * cy];
      const target = [0, 5.4 + focus, -1], eye = add(target, mul(direction, distance)), view = lookAt(eye, target), span = 22.6 / zoom;
      const projection = perspective(span / distance, w / h, NEAR, FAR); projection[8] = -shiftX;
      const camera = multiply(projection, view.m), head = euler(nod.map((v) => v * RAD), HEAD_PIVOT);
      const ce = Math.cos(elevation * RAD), L = [Math.sin(light * RAD) * ce, Math.sin(elevation * RAD), Math.cos(light * RAD) * ce];
      const LH = [0, 1, 2].map((k) => head[k * 4] * L[0] + head[k * 4 + 1] * L[1] + head[k * 4 + 2] * L[2]);
      const sunView = lookAt(add([0, 2, 0], mul(L, 60)), [0, 2, 0], Math.abs(L[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]), sun = multiply(orthographic(31, 5, 120), sunView.m);
      const forward = [...mul(view.f, 1 / (FAR - NEAR)), (-dot(view.f, eye) - NEAR) / (FAR - NEAR)], perCm = h / 2 / span;
      const shared = { uCamera: camera, uHead: head, uTime: time, uSway: sway, uForward: forward, uEye: eye, uTexel: [1 / w, 1 / h], uDepth: 0, uShadow: 1, uMode: wire, uInk: ink, uPaper: paper,
        uFaceFix: b.face, uRamp: b.ramp, uLine: b.line, uGloss: b.gloss, uDetail: b.detail, uLightHead: LH, uBias: stage < 2 ? 0.009 : 0 };

      const info = { camera, head, eye, sun, light: L, forward, width: w, height: h, perCm, shadow: this.shadow.texture };
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
      // 1. 光から見た奥行き
      const shadowKey = `${light},${elevation},${stage < 2 ? 0 : parts.length}`; this.turn = (this.turn || 0) + 1;
      if (passes || shadowKey !== this.shadowKey || this.turn % 2 === 0) {
        this.shadowKey = shadowKey; gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.frame); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
        this.#use('depth', { ...shared, uCamera: sun }); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); parts.forEach((m) => this.#draw(m)); gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE);
        this.#insert(passes?.shadow, info, this.shadow);
      }
      // 2. 目から見た奥行き。前髪の影と、縁の光に使う
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.depth.frame); gl.viewport(0, 0, w, h); gl.clearColor(1, 1, 1, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.#use('depth', shared); parts.forEach((m) => this.#draw(m));
      this.#insert(passes?.depth, info, this.depth);
      // 3. 本体
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.#bindMaps();
      const viewTurn = new Float32Array([view.s[0], view.u[0], -view.f[0], view.s[1], view.u[1], -view.f[1], view.s[2], view.u[2], -view.f[2]]);
      this.#use('main', { ...shared, uSun: sun, uLight: L, uLightView: [dot(L, view.s), dot(L, view.u)], uViewTurn: viewTurn, uFlat: stage < 2 ? 1 : 0, uPerCm: perCm });
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(wire === 2 ? 1 : 0, wire === 2 ? 1 : 0); parts.forEach((m) => this.#draw(m)); gl.disable(gl.POLYGON_OFFSET_FILL);
      if (passes?.main) { this.#insert(passes.main, { ...info, depth: this.depth.texture }); this.#bindMaps(); }
      // 4. 輪郭線。少し広げた形の、裏側だけを描く
      const lineAlpha = wire === 1 ? 1 : wire === 2 ? 0 : b.line;
      if (lineAlpha > 0.02) {
        gl.cullFace(gl.FRONT); this.#use('line', { ...shared, uPixel: [2 / w, 2 / h], uWidth: clamp(perCm * 0.085, 0.9, 3.4) * lineAlpha * (wire === 1 ? 1.5 : 1), uAlpha: 1 });
        parts.forEach((m) => this.#draw(m)); gl.cullFace(gl.BACK);
      }
      if (wire === 2) { this.#use('line', { ...shared, uPixel: [2 / w, 2 / h], uWidth: 0, uAlpha: clamp(perCm * 0.022, 0.16, 0.45), uMode: 1 }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); parts.forEach((m) => this.#wire(m)); }
      // 5. 目と、顔の上の線
      gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      this.#use('eye', { ...shared, uLids: lidTable(open), uGaze: gaze }); this.#draw(this.eyes);
      const key = `${open.toFixed(3)},${stage > 1 ? 1 : 0}`;
      if (key !== this.markKey) { this.markKey = key; const lines = faceLines(open, stage > 1 ? 1 : 0); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.marks.vertices); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lines.vertices); this.marks.used = lines.indices.length; if (lines.indices.length !== this.marks.count) { gl.bindVertexArray(this.marks.array); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, lines.indices); } }
      gl.bindVertexArray(this.marks.array); const used = this.marks.used ?? this.marks.count;
      this.#use('mark', { ...shared, uThrough: 0 }); gl.drawElements(gl.TRIANGLES, used, gl.UNSIGNED_INT, 0);
      if (b.ramp > 0.5 && wire === 0) { gl.disable(gl.DEPTH_TEST); this.#use('mark', { ...shared, uThrough: 0.42 }); gl.drawElements(gl.TRIANGLES, used, gl.UNSIGNED_INT, 0); gl.enable(gl.DEPTH_TEST); }
      gl.depthMask(true); gl.bindVertexArray(null);
    }
  }
  return { Renderer, headAt, headNormal, onFace, shell, hairOutward, hairline, torsoAt, euler, CROWN, HEAD_PIVOT };
})();
