// 1本ずつの髪。章 hair-strand と hair-render の図が使う。
// 髪型を作る → 導く毛を JavaScript で解く → 全部の毛を GPU で沿わせて描く、の3段。式は code/Motion/Hair と同じ。
// 単位は cm。顎の先が原点、+x が本人の左、+z が正面。
const DemoStrands = (() => {
  const { clamp, lerp } = DemoKit;
  const { headAt, headNormal, hairline, torsoAt, CROWN, HEAD_PIVOT, euler } = DemoBust;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], length = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => mul(a, 1 / (length(a) || 1)), mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const POINTS = 14, ROWS = (POINTS - 1) * 2 + 1; // 計算する点と、描くときに曲線で割った点

  // ---- 当たり: 表面までの距離を格子に書いた表 ----
  class Field {
    constructor(min, max, cell, distance) {
      this.min = min; this.cell = cell; this.size = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / cell) + 1);
      const [nx, ny, nz] = this.size; this.values = new Float32Array(nx * ny * nz);
      for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) this.values[i] = distance([min[0] + l * cell, min[1] + j * cell, min[2] + k * cell]);
      this.normal = [0, 0, 0];
    }
    /** 距離を返し、外への向きを normal に書く。箱の外なら大きな値 */
    at(x, y, z) {
      const { min, cell, size: [nx, ny, nz], values: v, normal: n } = this, a = (x - min[0]) / cell, b = (y - min[1]) / cell, c = (z - min[2]) / cell;
      if (a < 0 || b < 0 || c < 0 || a >= nx - 1 || b >= ny - 1 || c >= nz - 1) return 99;
      const i = a | 0, j = b | 0, k = c | 0, u = a - i, w = b - j, t = c - k, o = i + nx * (j + ny * k), up = nx, deep = nx * ny;
      const p0 = lerp(v[o], v[o + deep], t), p1 = lerp(v[o + 1], v[o + 1 + deep], t), p2 = lerp(v[o + up], v[o + up + deep], t), p3 = lerp(v[o + up + 1], v[o + up + 1 + deep], t);
      const near = lerp(lerp(v[o], v[o + 1], u), lerp(v[o + up], v[o + up + 1], u), w), far = lerp(lerp(v[o + deep], v[o + deep + 1], u), lerp(v[o + up + deep], v[o + up + deep + 1], u), w);
      const gx = lerp(p1 - p0, p3 - p2, w), gy = lerp(p2 - p0, p3 - p1, u), gz = far - near, s = 1 / (Math.hypot(gx, gy, gz) || 1);
      n[0] = gx * s; n[1] = gy * s; n[2] = gz * s;
      return lerp(lerp(p0, p1, u), lerp(p2, p3, u), w);
    }
  }
  /** 表面の点と向きの並びから、いちばん近い面までの距離を出す */
  const nearest = (points, normals) => (p) => {
    let best = 1e9, at = 0;
    for (let i = 0; i < points.length; i++) { const q = points[i], d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2; if (d < best) { best = d; at = i; } }
    const gap = sub(p, points[at]), out = dot(gap, normals[at]);
    return Math.sqrt(best) < 1.2 ? out : Math.sqrt(best) * Math.sign(out);
  };
  const createFields = () => {
    const hp = [], hn = [], bp = [], bn = [];
    for (let v = 1; v <= 20; v += 0.5) for (let u = 0; u < 16; u += 0.5) { hp.push(headAt(u, v, 0.6)); hn.push(headNormal(u, v, 0.6)); }
    for (let v = 0; v <= 9.5; v += 0.35) for (let a = 0; a < 360; a += 7.5) {
      const p = torsoAt(a, v, 0.5).p, e = 0.2, pa = sub(torsoAt(a + 1, v, 0.5).p, torsoAt(a - 1, v, 0.5).p), pv = sub(torsoAt(a, v + e, 0.5).p, torsoAt(a, Math.max(0, v - e), 0.5).p);
      let n = unit([pa[1] * pv[2] - pa[2] * pv[1], pa[2] * pv[0] - pa[0] * pv[2], pa[0] * pv[1] - pa[1] * pv[0]]); if (dot(n, [p[0], 4, p[2] + 2]) < 0) n = mul(n, -1);
      bp.push(p); bn.push(n);
    }
    return { head: new Field([-10, -6, -14], [10, 26, 11], 1, nearest(hp, hn)), body: new Field([-22, -26, -15], [22, -4, 13], 1.2, nearest(bp, bn)) };
  };

  // ---- 髪型 ----
  const PART = 1.4; // 分け目の位置
  const REGION = { fringe: 0, side: 1, back: 2 };
  const regionOf = (p) => p[2] > 0.4 + 0.5 * Math.max(0, Math.abs(p[0] - PART * 0.5) - 1) && Math.abs(p[0]) < 5.6 ? REGION.fringe : Math.abs(p[0]) > 4.6 && p[2] > -1.2 && p[1] < 18 ? REGION.side : REGION.back;

  const createScalp = (random) => {
    const cells = [], step = 0.25; let total = 0;
    for (let v = 6; v < 20; v += step) for (let u = 0; u < 16; u += step) {
      const p = headAt(u, v, 0); if (p[1] < hairline(u > 8 ? 16 - u : u) + 0.15) continue;
      const a = sub(headAt(u + step, v, 0), p), b = sub(headAt(u, v + step, 0), p);
      total += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); cells.push([u, v, total]);
    }
    return () => {
      const wanted = random() * total; let low = 0, high = cells.length - 1;
      while (low < high) { const middle = low + high >> 1; if (cells[middle][2] < wanted) low = middle + 1; else high = middle; }
      const u = cells[low][0] + random() * step, v = cells[low][1] + random() * step; return { p: headAt(u, v, 0), n: headNormal(u, v, 0) };
    };
  };

  /** 房の真ん中を通る曲線。頭の丸みに沿って流し、離れたら垂らす */
  const growLock = (root, normal, region, fields, random) => {
    const side = root[0] < PART * 0.6 ? -1 : 1, away = Math.abs(root[0] - PART), jitter = () => random() * 2 - 1, top = smooth(15, 21, root[1]), x = root[0];
    let way, end, pull, lift, sweep = 0;
    if (region === REGION.fringe) { // 前髪。分け目から左右へ流し、目の上で毛先を細くまとめる
      way = [side * (0.1 + 0.07 * away) + jitter() * 0.1, 0.05, 1]; sweep = side * (0.10 + 0.035 * away) + jitter() * 0.07; pull = 0.2; lift = 0.85 + 0.75 * top + random() * 0.35;
      end = Math.abs(x) > 4.1 ? 3.6 + jitter() * 1.4 : 10.3 - 0.05 * away ** 2 + jitter() * 0.75;
    } else if (region === REGION.side) {
      way = [side * 0.4, -1, 0.16 + jitter() * 0.1]; end = -9.5 + jitter() * 3.4; pull = 0.2; lift = 0.6 + random() * 0.55;
    } else {
      const behind = smooth(-1.5, -9, root[2]), fall = smooth(19.5, 12, root[1]); // 上では分け目から横と後ろへ、下では真下へ
      way = [side * lerp(1, 0.25 * Math.min(1, Math.abs(x) / 2.5), behind) + jitter() * 0.12, -1.6 * fall, lerp(-0.12, -1, behind) * (1 - fall) + jitter() * 0.1];
      end = -19 + jitter() * 2.2 - 1.6 * smooth(6, 0, Math.abs(x)); pull = 0.2; lift = 0.75 + 0.85 * top + random() * 0.5;
    }
    way = unit(sub(way, mul(normal, dot(way, normal)))); // 生え際では、地肌に沿って寝かせる
    const points = [root], step = 0.35, phase = random() * 6.28, curl = 0.05 + 0.05 * random();
    let p = root, walked = 0;
    while (p[1] > end && walked < 64) {
      const free = smooth(9, 0, p[1]), tail = smooth(end + 9, end, p[1]);
      way = unit(mix(way, region === REGION.fringe ? [sweep + side * 0.12 * tail, -1, -0.16 * smooth(15, 10, p[1])] : [curl * Math.sin(walked * 0.24 + phase) * free - 0.1 * side * tail, -1, curl * Math.cos(walked * 0.21 + phase) * free + (region === REGION.side ? 0.04 : 0.09 * tail)], pull * step * 1.8));
      p = add(p, mul(way, step)); walked += step;
      const grown = lift * smooth(0, 2.4, walked) + 0.05, d = fields.head.at(...p);
      if (d < grown) { const n = [...fields.head.normal]; p = add(p, mul(n, grown - d)); way = unit(sub(way, mul(n, dot(way, n)))); }
      const b = fields.body.at(...p); if (b < 0.5) { const n = [...fields.body.normal]; p = add(p, mul(n, 0.5 - b)); way = unit(sub(way, mul(n, Math.min(0, dot(way, n))))); }
      points.push(p);
    }
    return resample(points, POINTS);
  };
  const resample = (source, count, share = 1) => {
    const passed = [0]; for (let i = 1; i < source.length; i++) passed.push(passed[i - 1] + length(sub(source[i], source[i - 1])));
    const total = passed[passed.length - 1] * share, result = []; let at = 0;
    for (let i = 0; i < count; i++) { const wanted = total * i / (count - 1); while (at < source.length - 2 && passed[at + 1] < wanted) at++; result.push(mix(source[at], source[at + 1], clamp((wanted - passed[at]) / (passed[at + 1] - passed[at] || 1)))); }
    return result;
  };

  /** 4点を通る曲線。t は 0〜1 */
  const spline = (points, t) => {
    const last = points.length - 1, x = clamp(t) * last, i = Math.min(last - 1, x | 0), f = x - i, b = points[i], c = points[i + 1], a = points[Math.max(0, i - 1)], d = points[Math.min(last, i + 2)], ka = i > 0 ? 0.5 : 1, kd = i + 2 <= last ? 0.5 : 1;
    return [0, 1, 2].map((k) => { const u = (c[k] - a[k]) * ka, v = (d[k] - b[k]) * kd, turn = 3 * (c[k] - b[k]) - 2 * u - v, twist = 2 * (b[k] - c[k]) + u + v; return b[k] + f * (u + f * (turn + f * twist)); });
  };

  /** 髪型。毛の並びは「先頭から何本取っても、頭全体に散らばる」順 */
  const createGroom = (count, guideCount, fields) => {
    const random = DemoKit.random(11), take = createScalp(random), locks = [];
    for (let gap = 1.7, miss = 0; locks.length < guideCount;) { // 房の根元を、頭にまんべんなく置く
      const s = take(); if (locks.every((l) => l.region !== regionOf(s.p) || length(sub(l.root, s.p)) > gap)) { locks.push({ root: s.p, normal: s.n, region: regionOf(s.p), strands: [] }); miss = 0; } else if (++miss > 60) { gap *= 0.93; miss = 0; }
    }
    locks.forEach((l) => { l.curve = growLock(l.root, l.normal, l.region, fields, random); l.random = random(); });
    // 細い房を3〜5本ずつ、毛先で寄せる。大きな束と細い束が混じる
    const leaders = locks.filter((_, i) => i % 4 === 0);
    locks.forEach((l) => { l.leader = leaders.filter((k) => k.region === l.region).sort((a, b) => length(sub(a.root, l.root)) - length(sub(b.root, l.root)))[0] || l; });
    const gathered = locks.map((l) => l.curve.map((p, i) => { const t = i / (POINTS - 1); return mix(p, l.leader.curve[i], 0.62 * smooth(0.25, 1, t)); }));
    locks.forEach((l, i) => { l.curve = gathered[i]; });

    const strands = [];
    for (let i = 0; i < count; i++) {
      const s = take(), region = regionOf(s.p), near = [];
      for (let k = 0; k < locks.length; k++) { const l = locks[k]; if (l.region !== region) continue; const d = (l.root[0] - s.p[0]) ** 2 + (l.root[1] - s.p[1]) ** 2 + (l.root[2] - s.p[2]) ** 2; let j = near.length; while (j > 0 && near[j - 1][1] > d) j--; if (j < 3) { near.splice(j, 0, [k, d]); near.length = Math.min(near.length, 3); } }
      const home = locks[near[0][0]], offset = sub(s.p, home.root), isLoose = random() < 0.05, wild = isLoose ? 0.8 : 0.13;
      const edge = clamp(length(offset) / 1.1), share = 1 - (home.region === REGION.fringe ? 0.2 : 0.3) * (0.35 * random() + 0.65 * edge * random()), line = Array.from({ length: ROWS }, (_, j) => spline(home.curve, share * j / (ROWS - 1))), pinch = isLoose ? 0.8 : 0.08 + 0.2 * random(), wave = [random() * 6.28, random() * 6.28, random() * 6.28], size = [random() - 0.5, random() - 0.5, random() - 0.5];
      const points = line.map((p, j) => {
        const t = j / (ROWS - 1), keep = lerp(1, pinch, smooth(0.12, 1, t)), q = add(p, mul(offset, keep));
        const loose = wild * smooth(0.08, 1, t); for (let k = 0; k < 3; k++) q[k] += loose * (Math.sin(t * 5 + wave[k]) * 0.75 + size[k] * 2.2 * t);
        if (j > 0) { const least = 0.12 + 0.3 * t, d = fields.head.at(...q); if (d < least) for (let k = 0; k < 3; k++) q[k] += fields.head.normal[k] * (least - d); }
        return q;
      });
      const weights = near.map(([, d]) => 1 / (d + 0.05)); weights[0] *= 2.5; const sum = weights.reduce((a, b) => a + b);
      const strand = { points, guides: [0, 1, 2].map((k) => near[Math.min(k, near.length - 1)][0]), weights: [0, 1, 2].map((k) => k < near.length ? weights[k] / sum : 0), random: random(), lock: near[0][0] };
      home.strands.push(strand); strands.push(strand);
    }
    const ranks = new Map(); locks.forEach((l) => l.strands.forEach((s, i) => ranks.set(s, (i + random()) / l.strands.length)));
    strands.sort((a, b) => ranks.get(a) - ranks.get(b));
    return { locks, strands };
  };

  // ---- 導く毛を解く ----
  const turnOf = (m) => { // 回転の行列（列が先）から四元数
    const [a, b, c, , d, e, f, , g, h, i] = m, t = a + e + i; let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(f - h) / s, (g - c) / s, (b - d) / s, s / 4]; } else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (g + c) / s, (f - h) / s]; } else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (g - c) / s]; } else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(g + c) / s, (f + h) / s, s / 4, (b - d) / s]; }
    return q;
  };
  const turnMix = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => lerp(v, b[i] * s, t)), l = 1 / Math.hypot(...q); return q.map((v) => v * l); };
  const GRAVITY = 981;
  const DRY = { hold: 5.5, holdFull: 0.12, holdEnd: 0.62, bend: 13, drag: 2.4, friction: 0.3, push: 300, align: 5 };

  class Solver {
    /** locks: 導く毛。shares: それぞれが毛の何本ぶんか */
    constructor(locks, fields, shares, points = POINTS) {
      const n = this.count = locks.length, N = this.points = points, total = n * N; this.fields = fields; this.locks = locks;
      this.rest = new Float32Array(total * 3); this.edges = new Float32Array(total); this.support = new Float32Array(total * 3); this.clear = new Float32Array(total); this.marks = new Float32Array(total);
      locks.forEach((l, g) => l.curve.forEach((p, i) => { this.rest.set(p, (g * N + i) * 3); if (i) this.edges[g * N + i] = length(sub(p, l.curve[i - 1])); }));
      for (let g = 0; g < n; g++) this.#support(g * N);
      for (let i = 0; i < total; i++) this.clear[i] = Math.min(0.15, fields.head.at(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2]));
      this.position = Float32Array.from(this.rest); this.velocity = new Float32Array(total * 3); this.turns = new Float32Array(total * 4); this.light = new Float32Array(total).fill(1);
      this.before = new Float32Array(N * 3); this.along = new Float32Array(N * 3); this.next = new Float32Array(N); this.amount = new Float32Array(N); this.shelter = new Float32Array(total).fill(1); this.holds = new Float32Array(N);
      this.shares = shares; this.turn = [0, 0, 0, 1]; this.pivot = HEAD_PIVOT; this.#createCrowd();
    }
    // 作った髪型が沈まないための下支え。毛先から根元へ1回たどる（StrandSolver.Support）
    #support(s) {
      const r = this.rest, h = [0, 0, 0];
      for (let i = this.points - 1; i > 0; i--) {
        const b = (s + i) * 3, a = b - 3, e = unit([r[b] - r[a], r[b + 1] - r[a + 1], r[b + 2] - r[a + 2]]), load = [h[0], h[1] - GRAVITY, h[2]], t = dot(load, e);
        for (let k = 0; k < 3; k++) { h[k] = e[k] * t; this.support[b + k] = h[k] - load[k]; }
      }
    }
    #createCrowd() {
      this.cell = 2.4; this.low = [-22, -28, -20]; this.dim = [19, 24, 17]; const count = this.dim[0] * this.dim[1] * this.dim[2];
      this.mass = new Float32Array(count); this.flow = new Float32Array(count * 3); this.crowdRest = new Float32Array(count); this.scale = 1;
      this.#fill(); let filled = 0, sum = 0; for (const m of this.mass) if (m > 0) { filled++; sum += m; }
      this.scale = filled / sum; this.crowdRest = this.mass.map((m) => m * this.scale);
    }
    #cellOf(x, y, z) {
      const { low, cell, dim } = this, a = (x - low[0]) / cell, b = (y - low[1]) / cell, c = (z - low[2]) / cell; if (a < 0 || b < 0 || c < 0 || a >= dim[0] - 1 || b >= dim[1] - 1 || c >= dim[2] - 1) return -1;
      const i = a | 0, j = b | 0, k = c | 0; this.fx = a - i; this.fy = b - j; this.fz = c - k; return i + dim[0] * (j + dim[1] * k);
    }
    #fill() {
      const { mass, flow, position: p, velocity: v, points: N, dim, shares, scale } = this, up = dim[0], deep = dim[0] * dim[1]; mass.fill(0); flow.fill(0);
      for (let i = 0; i < this.count * N; i++) {
        const o = this.#cellOf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); if (o < 0) continue; const s = shares[(i / N) | 0] * scale;
        for (let k = 0; k < 8; k++) { const w = s * (k & 1 ? this.fx : 1 - this.fx) * (k & 2 ? this.fy : 1 - this.fy) * (k & 4 ? this.fz : 1 - this.fz), c = o + (k & 1) + (k & 2 ? up : 0) + (k & 4 ? deep : 0); mass[c] += w; if (v) { flow[c * 3] += v[i * 3] * w; flow[c * 3 + 1] += v[i * 3 + 1] * w; flow[c * 3 + 2] += v[i * 3 + 2] * w; } }
      }
    }
    #massAt(x, y, z) {
      const o = this.#cellOf(x, y, z); if (o < 0) return 0; const { mass: m, dim } = this, up = dim[0], deep = dim[0] * dim[1], { fx, fy, fz } = this;
      return lerp(lerp(lerp(m[o], m[o + 1], fx), lerp(m[o + up], m[o + up + 1], fx), fy), lerp(lerp(m[o + deep], m[o + deep + 1], fx), lerp(m[o + up + deep], m[o + up + deep + 1], fx), fy), fz);
    }
    // 混んだ所から押し出し、速さは周りへ寄せる。混んだ所ほど風が弱い（SolveStrandsJob.MeetCrowd）
    #meet(dt, s, wind, time) {
      this.#fill(); const { mass, flow, crowdRest: rest, position: p, velocity: v, dim } = this, up = dim[0], deep = dim[0] * dim[1], align = 1 - Math.exp(-s.align * dt), push = s.push * dt, gust = Math.hypot(...wind) > 1;
      for (let i = 0; i < this.count * this.points; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], o = this.#cellOf(x, y, z); if (o < 0) { this.shelter[i] = 1; continue; } let m = 0, a = 0, b = 0, c = 0, gx = 0, gy = 0, gz = 0;
        for (let k = 0; k < 8; k++) {
          const q = o + (k & 1) + (k & 2 ? up : 0) + (k & 4 ? deep : 0), wx = k & 1 ? this.fx : 1 - this.fx, wy = k & 2 ? this.fy : 1 - this.fy, wz = k & 4 ? this.fz : 1 - this.fz, w = wx * wy * wz;
          m += mass[q] * w; a += flow[q * 3] * w; b += flow[q * 3 + 1] * w; c += flow[q * 3 + 2] * w;
          const over = Math.min(1, Math.max(0, mass[q] - Math.max(rest[q] * 1.5, 1.5))); if (over > 0) { gx -= (k & 1 ? 1 : -1) * wy * wz * over; gy -= (k & 2 ? 1 : -1) * wz * wx * over; gz -= (k & 4 ? 1 : -1) * wx * wy * over; }
        }
        if (m > 1e-4) { v[i * 3] += (a / m - v[i * 3]) * align + gx * push; v[i * 3 + 1] += (b / m - v[i * 3 + 1]) * align + gy * push; v[i * 3 + 2] += (c / m - v[i * 3 + 2]) * align + gz * push; }
        this.shelter[i] = 1 / (1 + 1.5 * m * m) * (gust ? 1 + 0.3 * (Math.sin(x * 0.17 + y * 0.09 - time * 6.1) + Math.sin(y * 0.13 - z * 0.21 - time * 4.3) + Math.sin(z * 0.11 + x * 0.07 + time * 2.7)) : 1);
      }
    }
    /** turn: 頭の向き（四元数）。gravity, wind: cm の世界の向き。carry: この間に頭ごと運ばれた速さの変化 */
    step(dt, turn, { settings = DRY, gravity = [0, -GRAVITY, 0], wind = [0, 0, 0], time = 0, steps = 4 }) {
      this.#meet(dt, settings, wind, time); const from = this.turn, h = dt / steps;
      for (let i = 0; i < this.points; i++) { const left = clamp((settings.holdEnd - i / (this.points - 1)) / (settings.holdEnd - settings.holdFull)); this.holds[i] = (2 * Math.PI * settings.hold * h * left) ** 2; }
      for (let s = 1; s <= steps; s++) { const q = turnMix(from, turn, s / steps), b = turnMix(from, turn, (s - 1) / steps); for (let g = 0; g < this.count; g++) this.#strand(g, h, q, b, settings, gravity, wind); }
      this.turn = turn; for (let g = 0; g < this.count; g++) this.#finish(g, turn);
    }
    #strand(g, h, q, qb, s, gravity, wind) {
      const { rest: r, position: p, velocity: v, edges, support: up, before, shelter, holds, points: N, pivot: c } = this, o = g * N, [X, Y, Z, W] = q, keep = Math.exp(-s.drag * h);
      const rot = (x, y, z, out, at) => { const tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); out[at] = x + W * tx + Y * tz - Z * ty; out[at + 1] = y + W * ty + Z * tx - X * tz; out[at + 2] = z + W * tz + X * ty - Y * tx; };
      const tmp = this.tmp || (this.tmp = new Float32Array(8));
      rot(r[o * 3] - c[0], r[o * 3 + 1] - c[1], r[o * 3 + 2] - c[2], tmp, 0); for (let k = 0; k < 3; k++) p[o * 3 + k] = tmp[k] + c[k];
      for (let i = 1; i < N; i++) { // 進める
        const a = (o + i) * 3; rot(up[a], up[a + 1], up[a + 2], tmp, 0); const w = shelter[o + i];
        for (let k = 0; k < 3; k++) { const u = v[a + k] + (gravity[k] + tmp[k]) * h; before[i * 3 + k] = p[a + k]; p[a + k] += (wind[k] * w + (u - wind[k] * w) * keep) * h; }
      }
      this.#lengths(o);
      let fx = X, fy = Y, fz = Z, fw = W; const stiff = (2 * Math.PI * s.bend * h) ** 2;
      for (let i = 1; i < N; i++) { // 隣の節との角度
        const b = (o + i) * 3, a = b - 3, x = r[b] - r[a], y = r[b + 1] - r[a + 1], z = r[b + 2] - r[a + 2], tx = 2 * (fy * z - fz * y), ty = 2 * (fz * x - fx * z), tz = 2 * (fx * y - fy * x);
        const gx = x + fw * tx + fy * tz - fz * ty, gy = y + fw * ty + fz * tx - fx * tz, gz = z + fw * tz + fx * ty - fy * tx, fixed = i === 1 ? 0 : 1, k = stiff * (1 + 2 * this.marks[o + i]), share = k / (1 + k * (1 + fixed));
        const ex = (p[b] - p[a] - gx) * share, ey = (p[b + 1] - p[a + 1] - gy) * share, ez = (p[b + 2] - p[a + 2] - gz) * share; p[b] -= ex; p[b + 1] -= ey; p[b + 2] -= ez; if (fixed) { p[a] += ex; p[a + 1] += ey; p[a + 2] += ez; }
        let ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2]; const l = 1 / (Math.hypot(ax, ay, az) * Math.hypot(gx, gy, gz) || 1), d = 1 + (gx * ax + gy * ay + gz * az) * l; if (d < 1e-3) continue;
        const cx = (gy * az - gz * ay) * l, cy = (gz * ax - gx * az) * l, cz = (gx * ay - gy * ax) * l, nx = d * fx + cx * fw + cy * fz - cz * fy, ny = d * fy - cx * fz + cy * fw + cz * fx, nz = d * fz + cx * fy - cy * fx + cz * fw, nw = d * fw - cx * fx - cy * fy - cz * fz, m = 1 / Math.hypot(nx, ny, nz, nw); fx = nx * m; fy = ny * m; fz = nz * m; fw = nw * m;
      }
      for (let i = 1; i < N && holds[i] > 0; i++) { const a = (o + i) * 3, k = holds[i] / (1 + holds[i]); rot(r[a] - c[0], r[a + 1] - c[1], r[a + 2] - c[2], tmp, 0); for (let j = 0; j < 3; j++) p[a + j] += (tmp[j] + c[j] - p[a + j]) * k; }
      this.#lengths(o); this.#contact(o, q, qb, s.friction);
      for (let i = 3; i < N * 3; i++) v[o * 3 + i] = (p[o * 3 + i] - before[i]) / h;
    }
    // 全部の節の長さを、1往復で同時に直す（StrandSolver.KeepLength）
    #lengths(o) {
      const { position: p, edges, along: e, next, amount, points: N } = this;
      for (let i = 0; i < N - 1; i++) {
        const a = (o + i) * 3, x = p[a + 3] - p[a], y = p[a + 4] - p[a + 1], z = p[a + 5] - p[a + 2], l = Math.hypot(x, y, z) || 1e-6, error = l - edges[o + i + 1]; e[i * 3] = x / l; e[i * 3 + 1] = y / l; e[i * 3 + 2] = z / l;
        if (!i) { next[0] = 1; amount[0] = error; continue; }
        const link = -(e[i * 3] * e[i * 3 - 3] + e[i * 3 + 1] * e[i * 3 - 2] + e[i * 3 + 2] * e[i * 3 - 1]), b = link / next[i - 1]; next[i] = 2 - b * link; amount[i] = error - b * amount[i - 1];
      }
      for (let i = N - 2, pull = 0; i >= 0; i--) {
        const link = i < N - 2 ? -(e[i * 3] * e[i * 3 + 3] + e[i * 3 + 1] * e[i * 3 + 4] + e[i * 3 + 2] * e[i * 3 + 5]) : 0; pull = (amount[i] - link * pull) / next[i];
        const a = (o + i) * 3; for (let k = 0; k < 3; k++) { const m = e[i * 3 + k] * pull; p[a + 3 + k] -= m; if (i) p[a + k] += m; }
      }
    }
    #contact(o, q, qb, friction) {
      const { position: p, before, clear, points: N, pivot: [cx, cy, cz], fields: { head, body } } = this, l = this.near || (this.near = new Float64Array(3)), old = this.old || (this.old = new Float64Array(3));
      const rot = (q, s, x, y, z, out) => { const X = q[0] * s, Y = q[1] * s, Z = q[2] * s, W = q[3], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); out[0] = x + W * tx + Y * tz - Z * ty; out[1] = y + W * ty + Z * tx - X * tz; out[2] = z + W * tz + X * ty - Y * tx; };
      for (let i = 1; i < N; i++) {
        const a = (o + i) * 3, b = i * 3;
        if (p[a + 1] > -8) {
          rot(q, -1, p[a] - cx, p[a + 1] - cy, p[a + 2] - cz, l); const d = clear[o + i] - head.at(l[0] + cx, l[1] + cy, l[2] + cz);
          if (d > 0) {
            const [nx, ny, nz] = head.normal; l[0] += nx * d; l[1] += ny * d; l[2] += nz * d;
            rot(qb, -1, before[b] - cx, before[b + 1] - cy, before[b + 2] - cz, old); const mx = l[0] - old[0], my = l[1] - old[1], mz = l[2] - old[2], t = mx * nx + my * ny + mz * nz; l[0] -= (mx - nx * t) * friction; l[1] -= (my - ny * t) * friction; l[2] -= (mz - nz * t) * friction;
            rot(q, 1, l[0], l[1], l[2], old); p[a] = old[0] + cx; p[a + 1] = old[1] + cy; p[a + 2] = old[2] + cz;
          }
        }
        if (p[a + 1] < -5) {
          const d = 0.35 - body.at(p[a], p[a + 1], p[a + 2]); if (d <= 0) continue;
          const [nx, ny, nz] = body.normal, mx = p[a] + nx * d - before[b], my = p[a + 1] + ny * d - before[b + 1], mz = p[a + 2] + nz * d - before[b + 2], t = mx * nx + my * ny + mz * nz;
          p[a] += nx * d - (mx - nx * t) * friction; p[a + 1] += ny * d - (my - ny * t) * friction; p[a + 2] += nz * d - (mz - nz * t) * friction;
        }
      }
    }
    #finish(g, turn) {
      const { rest: r, position: p, edges, turns, points: N } = this, o = g * N; let [fx, fy, fz, fw] = turn; turns.set(turn, o * 4); let bx = p[o * 3], by = p[o * 3 + 1], bz = p[o * 3 + 2];
      for (let i = 1; i < N; i++) {
        const b = (o + i) * 3, a = b - 3; let ax = p[b] - bx, ay = p[b + 1] - by, az = p[b + 2] - bz; const l = 1 / (Math.hypot(ax, ay, az) || 1), e = edges[o + i]; bx = p[b]; by = p[b + 1]; bz = p[b + 2]; ax *= l; ay *= l; az *= l; p[b] = p[a] + ax * e; p[b + 1] = p[a + 1] + ay * e; p[b + 2] = p[a + 2] + az * e;
        const x = (r[b] - r[a]) / e, y = (r[b + 1] - r[a + 1]) / e, z = (r[b + 2] - r[a + 2]) / e, tx = 2 * (fy * z - fz * y), ty = 2 * (fz * x - fx * z), tz = 2 * (fx * y - fy * x), gx = x + fw * tx + fy * tz - fz * ty, gy = y + fw * ty + fz * tx - fx * tz, gz = z + fw * tz + fx * ty - fy * tx, d = 1 + gx * ax + gy * ay + gz * az;
        if (d > 1e-3) { const cx = gy * az - gz * ay, cy = gz * ax - gx * az, cz = gx * ay - gy * ax, nx = d * fx + cx * fw + cy * fz - cz * fy, ny = d * fy - cx * fz + cy * fw + cz * fx, nz = d * fz + cx * fy - cy * fx + cz * fw, nw = d * fw - cx * fx - cy * fy - cz * fz, m = 1 / Math.hypot(nx, ny, nz, nw); fx = nx * m; fy = ny * m; fz = nz * m; fw = nw * m; }
        turns[(o + i) * 4] = fx; turns[(o + i) * 4 + 1] = fy; turns[(o + i) * 4 + 2] = fz; turns[(o + i) * 4 + 3] = fw;
      }
    }
    /** 光の方向へ格子をたどり、間にある毛の量から、届く光を決める（StrandHair.compute の LightStrands） */
    shade(light, density = 0.13) {
      this.#fill(); const p = this.position;
      for (let i = 0; i < this.light.length; i++) { let sum = 0, d = 1.1; for (let k = 0; k < 5; k++) { sum += this.#massAt(p[i * 3] + light[0] * d * this.cell, p[i * 3 + 1] + light[1] * d * this.cell, p[i * 3 + 2] + light[2] * d * this.cell) * Math.min(d, 1.5); d *= 1.5; } this.light[i] = Math.exp(-density * sum); }
    }
    reset(turn, input, frames = 30) { const c = this.pivot, [X, Y, Z, W] = turn, r = this.rest, p = this.position; for (let i = 0; i < r.length; i += 3) { const x = r[i] - c[0], y = r[i + 1] - c[1], z = r[i + 2] - c[2], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); p[i] = x + W * tx + Y * tz - Z * ty + c[0]; p[i + 1] = y + W * ty + Z * tx - X * tz + c[1]; p[i + 2] = z + W * tz + X * ty - Y * tx + c[2]; } this.velocity.fill(0); this.turn = turn; for (let i = 0; i < frames; i++) this.step(1 / 60, turn, input); }
  }

  const wet = (s, amount) => ({ ...s, hold: s.hold * lerp(1, 0.4, amount), bend: s.bend * lerp(1, 0.5, amount), drag: s.drag * lerp(1, 0.5, amount), push: s.push * (1 - amount), align: s.align * lerp(1, 4, amount), friction: lerp(s.friction, 0.9, amount) });

  // ---- GPU ----
  const PLACE_V = `#version 300 es
  precision highp float; precision highp sampler2D;
  layout(location=0) in vec3 aRest; layout(location=1) in vec4 aInfo; layout(location=2) in vec3 aGuides; layout(location=3) in vec3 aWeights;
  uniform sampler2D uGuides, uRest; uniform float uWet; out vec4 oPoint;
  vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
  void main() {
    int j = int(aInfo.x * ${ROWS - 1}.0 + 0.5); vec3 p = vec3(0.0); float light = 0.0;
    for (int k = 0; k < 3; k++) {
      if (aWeights[k] <= 0.0) continue; int g = int(aGuides[k] + 0.5); vec4 at = texelFetch(uGuides, ivec2(j * 2, g), 0), q = texelFetch(uGuides, ivec2(j * 2 + 1, g), 0);
      vec3 offset = aRest - texelFetch(uRest, ivec2(j, g), 0).xyz; if (k == 0) offset *= 1.0 - 0.62 * uWet * smoothstep(0.05, 0.5, aInfo.x);   // 濡れた毛は、水の力で房の真ん中へ集まる
      p += aWeights[k] * (at.xyz + turn(q, offset)); light += aWeights[k] * at.w;
    }
    oPoint = vec4(p, light); gl_Position = vec4(0.0);
  }`;
  const COMMON = `
  layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; layout(location=3) in vec4 aD; layout(location=4) in vec4 aInfo;
  uniform mat4 uCamera; uniform vec3 uEye; uniform float uWidth, uKeep, uThin, uGrow, uPush, uPixels, uScale; uniform vec2 uScreen;
  const float STEP = 1.0 / ${ROWS - 1}.0;
  // 境目の毛は、細くしながら消す（HairLod.Width）
  float lod(float order, float keep) { if (keep >= 1.0) return uScale; float band = keep * 0.1; return clamp((keep + band - order) / (2.0 * band), 0.0, 1.0) * uScale; }
  float along, cover, side; vec3 tangent, center;
  vec4 ribbon() {
    int id = gl_VertexID; bool isEnd = id > 1; side = (id & 1) == 0 ? -1.0 : 1.0; bool isFirst = aInfo.x < STEP * 0.5, isLast = aInfo.x > 1.0 - STEP * 1.5, isOver = aInfo.x > 1.0 - STEP * 0.5;
    center = isEnd ? aC.xyz : aB.xyz; along = aInfo.x + (isEnd ? STEP : 0.0);
    tangent = normalize(isEnd ? (isLast ? aC.xyz - aB.xyz : aD.xyz - aB.xyz) : (isFirst ? aC.xyz - aB.xyz : aC.xyz - aA.xyz));
    float width = uWidth * (0.75 + 0.5 * aInfo.z) * mix(1.0, 0.12, smoothstep(0.62, 1.0, along)) * smoothstep(-0.05, 0.08, along) * lod(aInfo.y, uKeep);
    vec4 clip = uCamera * vec4(center, 1.0); float pixels = width * uPixels / clip.w; bool isGone = width <= 0.0 || isOver;
    float drawn = uThin > 0.5 ? max(pixels, 1.0) : pixels; cover = isGone ? 0.0 : uThin > 0.5 && uThin < 1.5 ? clamp(pixels, 0.0, 1.0) : 1.0;   // 1画素より細い毛は、1画素で描いて濃さを下げる
    vec2 way = normalize((uCamera * vec4(center + tangent, 1.0)).xy / (uCamera * vec4(center + tangent, 1.0)).w * uScreen - clip.xy / clip.w * uScreen + 1e-5);
    if (!isGone) clip.xy += vec2(-way.y, way.x) * side * (drawn * 0.5 + uGrow * mix(1.0, 0.2, smoothstep(0.55, 0.95, along))) * 2.0 / uScreen * clip.w; else clip = vec4(2.0, 2.0, 2.0, 1.0);
    clip.z += uPush * clip.w; return clip;
  }`;
  // 1画素より細い毛は、毛ごとに違う点々で濃さを散らす。全部の毛が同じ所ばかり塗ると、何本重ねても透ける
  const SCATTER = `bool isMissing(float cover, float seed) { return cover < 0.995 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))) + seed * 7.0) >= cover; }`;
  const PACK = `vec4 pack(float d) { vec3 e = fract(d * vec3(1.0, 255.0, 65025.0)); e.xy -= e.yz / 255.0; return vec4(e, 1.0); }`;
  const DEPTH_V = `#version 300 es
  precision highp float; ${COMMON} uniform vec4 uForward; out float vDepth, vCover; flat out float vSeed; void main() { gl_Position = ribbon(); vDepth = dot(vec4(center, 1.0), uForward); vCover = cover; vSeed = aInfo.z; }`;
  const DEPTH_F = `#version 300 es
  precision highp float; in float vDepth, vCover; flat in float vSeed; out vec4 color; ${PACK} ${SCATTER} void main() { if (isMissing(vCover, vSeed)) discard; color = pack(vDepth); }`;
  const SHADOW_F = `#version 300 es
  precision highp float; in float vDepth, vCover; flat in float vSeed; uniform float uShadowKeep; out vec4 color; ${SCATTER} void main() { if (isMissing(vCover * uShadowKeep, vSeed)) discard; color = vec4(1.0); }`;
  const LINE_F = `#version 300 es
  precision highp float; in float vDepth, vCover; flat in float vSeed; uniform vec3 uInk; uniform float uLine; out vec4 color; void main() { if (vCover < 0.25) discard; color = vec4(uInk, uLine); }`;
  const MAIN_V = `#version 300 es
  precision highp float; precision highp sampler2DShadow; ${COMMON}
  uniform mat4 uSun, uHeadBack; uniform mat3 uHeadTurn; uniform vec3 uLight, uRoot, uTip, uShade, uDeep, uGlossColor; uniform float uReal, uRing, uSpread, uShadowMode, uWet, uRim, uGroup; uniform sampler2DShadow uShadow;
  out vec3 vColor; out float vCover; flat out float vSeed;
  float sq(float x) { return x * x; }
  // 光の側にある毛の厚み。深さをずらして3回比べ、浅い影と深い影を分ける
  float reach(vec3 p) { vec4 s = uSun * vec4(p, 1.0); vec3 q = s.xyz * 0.5 + 0.5; float a = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0; o /= 1024.0; a += texture(uShadow, vec3(q.xy + o, q.z - 0.0045)) * 0.09 + texture(uShadow, vec3(q.xy + o * 2.0, q.z - 0.012)) * 0.08 + texture(uShadow, vec3(q.xy + o * 3.0, q.z - 0.03)) * 0.08; } return a; }
  float hard(vec3 p) { vec4 s = uSun * vec4(p, 1.0); vec3 q = s.xyz * 0.5 + 0.5; return texture(uShadow, vec3(q.xy, q.z - 0.002)); }
  void main() {
    gl_Position = ribbon(); vCover = cover; vSeed = aInfo.z; if (cover <= 0.0) return;
    vec3 rest = (uHeadBack * vec4(center, 1.0)).xyz, V = normalize(uEye - center), T = tangent; float lock_ = aInfo.w, seed = aInfo.z, field = mix(aB.w, aC.w, along == aInfo.x ? 0.0 : 1.0);
    vec3 crown = vec3(${CROWN.join('.0, ').replace(/(\d)\.0,/g, '$1,')}); crown = vec3(0.0, 12.2, -1.4);
    vec3 round_ = normalize(mix(vec3(rest.x, 0.0, rest.z + 2.5), rest - crown, smoothstep(2.0, 13.0, rest.y))); vec3 N = normalize(uHeadTurn * round_);
    float tip = smoothstep(0.02, 0.85, along); vec3 base = mix(uRoot, uTip, tip) * (1.0 + (seed - 0.5) * uSpread + (lock_ - 0.5) * uSpread * 0.9);
    base *= mix(vec3(1.0), vec3(0.5, 0.47, 0.47), uWet);
    float map = uShadowMode > 1.5 ? reach(center) : uShadowMode > 0.5 ? hard(center) : 1.0, soft = uShadowMode > 1.5 ? field : uShadowMode > 0.5 ? map : 1.0;
    // --- アニメ調: 影は頭の丸みの向きで切り、毛の影は混んだ所だけ1段落とす ---
    float nl = dot(N, uLight) + (lock_ - 0.5) * 0.22, lit = smoothstep(-0.03, 0.05, nl + 0.04) * smoothstep(0.24, 0.42, map * 0.62 + soft * 0.38);
    float buried = 1.0 - smoothstep(0.10, 0.30, soft * 0.7 + map * 0.3), under = smoothstep(0.16, 0.02, along) * 0.55;
    vec3 toon = mix(base * uShade, base, lit); toon = mix(toon, base * uDeep, max(buried * 0.75, under) * (1.0 - 0.5 * lit));
    // 天使の輪: 頭の丸みで高さを決め、房ごとにずらして切る
    vec3 up = normalize(vec3(0.0, 1.0, 0.0) + (transpose(uHeadTurn) * V) * vec3(0.3, 0.0, 0.3)); float height = degrees(asin(clamp(dot(normalize((rest - crown) * vec3(1.35, 1.0, 1.12)), up), -1.0, 1.0)));
    float shift = mix((seed - 0.5) * 30.0 + (fract(seed * 17.0 + along * 9.0) - 0.5) * 9.0, (lock_ - 0.5) * 7.0 + (seed - 0.5) * 3.5, uGroup), ring = smoothstep(37.0, 39.0, height + shift) * smoothstep(51.0, 48.0, height + shift * 0.5) + 0.4 * smoothstep(30.5, 31.5, height + shift) * smoothstep(34.0, 33.0, height + shift);
    toon = mix(toon, mix(base * 1.25, uGlossColor, 0.72), clamp(ring, 0.0, 1.0) * uRing * mix(0.16, 0.95, lit));
    // 垂れた所のつや。毛の向きで決まる
    float gleam = dot(T, normalize(uLight + V * 1.3)); toon = mix(toon, mix(base * 1.15, uGlossColor, 0.3), smoothstep(0.10, 0.03, abs(gleam - 0.05 + (lock_ - 0.5) * 0.12)) * smoothstep(9.0, 0.0, rest.y) * lit * uRing * 0.6);
    float edge = smoothstep(0.66, 0.9, 1.0 - abs(dot(N, V))); toon = mix(toon, mix(base * 1.2, uGlossColor, 0.3), edge * uRim * mix(0.08, 0.42, lit));
    // --- 写実: 表面で跳ねた白い光と、中を通って色の付いた光の、2つの山 ---
    float sl = dot(T, uLight), sv = dot(T, V), a = asin(clamp(sl, -1.0, 1.0)) + asin(clamp(sv, -1.0, 1.0)), tilt = 0.07 + (seed - 0.5) * 0.08, sharp = mix(0.13, 0.07, uWet);
    float white = exp(-sq(a - 2.0 * tilt) / (2.0 * sq(sharp))), tinted = exp(-sq(a + 3.0 * tilt) / (2.0 * sq(sharp * 2.2))), through = exp(-sq(a) / (2.0 * sq(0.24))) * pow(clamp(-dot(uLight, V), 0.0, 1.0), 5.0);
    float round2 = sqrt(max(0.0, 1.0 - sl * sl)), reachReal = mix(0.12, 1.0, smoothstep(0.0, 1.0, map * 0.6 + soft * 0.4)) * smoothstep(-0.75, 0.35, dot(N, uLight));
    vec3 lin = base * base, real = (lin * round2 * 0.62 + white * uRing * mix(0.16, 0.55, uWet) + lin * tinted * 1.5 * uRing + lin * through * 3.0) * reachReal * 1.15 + lin * mix(vec3(0.12, 0.13, 0.17), vec3(0.30, 0.33, 0.40), soft) * mix(0.4, 1.0, tip); real = real / (1.0 + real * 0.45);
    vColor = mix(toon, sqrt(clamp(real, 0.0, 1.0)), uReal);
  }`;
  const MAIN_F = `#version 300 es
  precision highp float; in vec3 vColor; in float vCover; flat in float vSeed; out vec4 color;
  ${SCATTER} void main() { bool isTip = vCover > 0.35; if (!isTip && isMissing(vCover, vSeed)) discard; color = vec4(vColor, isTip ? vCover : 1.0); }`; // 毛先は重なりが少ないので、MSAA のサンプルでなめらかに薄める
  const EMPTY_F = `#version 300 es
  precision highp float; out vec4 color; void main() { color = vec4(0.0); }`;
  const BACK_V = `#version 300 es
  void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0.99999, 1.0); }`;
  const BACK_F = `#version 300 es
  precision highp float; uniform vec3 uPaper, uDisc; uniform vec3 uCircle; out vec4 color; void main() { color = vec4(mix(uDisc, uPaper, smoothstep(-0.7, 0.7, length(gl_FragCoord.xy - uCircle.xy) - uCircle.z)), 1.0); }`;
  const CAP_V = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uCamera, uHead; uniform mat3 uHeadTurn; uniform vec4 uForward; out vec3 vNormal; out float vDepth; void main() { vec4 p = uHead * vec4(aPos, 1.0); gl_Position = uCamera * p; vNormal = uHeadTurn * aNormal; vDepth = dot(p, uForward); }`;
  const CAP_F = `#version 300 es
  precision highp float; in vec3 vNormal; in float vDepth; uniform vec3 uRoot, uLight; uniform float uFlat; out vec4 color; ${PACK} void main() { color = uFlat > 0.5 ? pack(vDepth) : vec4(uRoot * mix(0.42, 0.62, smoothstep(-0.05, 0.05, dot(normalize(vNormal), uLight))), 1.0); }`;

  /** 1人ぶんの髪。胸像と同じ WebGL の画面に描く */
  class Hair {
    constructor(gl, { count = 10000, guides = 240 } = {}) {
      this.gl = gl; this.count = count; this.fields = createFields(); const { locks, strands } = createGroom(count, guides, this.fields); this.locks = locks; this.strands = strands;
      this.solver = new Solver(locks, this.fields, locks.map((l) => l.strands.length)); this.chain = this.#createChain();
      this.programs = { place: this.#program(PLACE_V, EMPTY_F, ['oPoint']), depth: this.#program(DEPTH_V, DEPTH_F), shadow: this.#program(DEPTH_V, SHADOW_F), line: this.#program(DEPTH_V, LINE_F), main: this.#program(MAIN_V, MAIN_F), back: this.#program(BACK_V, BACK_F), cap: this.#program(CAP_V, CAP_F) };
      this.all = this.#set(strands); this.only = this.#set(locks.map((l, i) => ({ points: Array.from({ length: ROWS }, (_, j) => spline(l.curve, j / (ROWS - 1))), guides: [i, i, i], weights: [1, 0, 0], random: 0.5, lock: i })));
      this.#createCap(); this.data = new Float32Array(guides * POINTS * 8); this.fine = new Float32Array(guides * ROWS * 8); this.guideMap = this.#texture(ROWS * 2, guides, null); const rest = new Float32Array(guides * ROWS * 4);
      locks.forEach((l, g) => { for (let j = 0; j < ROWS; j++) rest.set(spline(l.curve, j / (ROWS - 1)), (g * ROWS + j) * 4); }); this.restMap = this.#texture(ROWS, guides, rest); this.isPlaced = false;
    }
    #program(vertex, fragment, outputs) {
      const gl = this.gl, program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(program, s); }
      if (outputs) gl.transformFeedbackVaryings(program, outputs, gl.SEPARATE_ATTRIBS); gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const places = {}; for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name, type } = gl.getActiveUniform(program, i); places[name] = [gl.getUniformLocation(program, name), type]; } return { program, places };
    }
    #use(key, values) {
      const gl = this.gl, { program, places } = this.programs[key]; gl.useProgram(program);
      for (const [name, value] of Object.entries(values)) {
        const found = places[name]; if (!found) continue; const [place, type] = found;
        if (type === gl.FLOAT) gl.uniform1f(place, value); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(place, value); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(place, value); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(place, value); else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(place, false, value); else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(place, false, value); else gl.uniform1i(place, value);
      }
    }
    #texture(width, height, data) { const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, null); return t; }
    #buffer(data, usage) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; }
    /** 毛の束を GPU に載せる。点の位置は、毎フレーム GPU が書き直す */
    #set(strands) {
      const gl = this.gl, n = strands.length * ROWS, input = new Float32Array(n * 13), chain = this.chain;
      const chained = new Float32Array(n * 6);
      strands.forEach((s, i) => s.points.forEach((p, j) => { const o = (i * ROWS + j) * 13; input.set([...p, j / (ROWS - 1), (i + 0.5) / strands.length, s.random, this.locks[s.lock].random, ...s.guides, ...s.weights], o); chained.set([...chain.of[s.lock].guides, ...chain.of[s.lock].weights], (i * ROWS + j) * 6); }));
      const source = this.#buffer(input), links = this.#buffer(chained), points = this.#buffer(new Float32Array((n + 4) * 4), gl.DYNAMIC_COPY);
      const place = [source, links].map((from, which) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, source); [[0, 3, 0], [1, 4, 3]].forEach(([a, s, o]) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, s, gl.FLOAT, false, 52, o * 4); }); gl.bindBuffer(gl.ARRAY_BUFFER, from); [[2, 3], [3, 3]].forEach(([a, s], k) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, s, gl.FLOAT, false, which ? 24 : 52, (which ? k * 3 : 7 + k * 3) * 4); }); return v; });
      const draw = gl.createVertexArray(); gl.bindVertexArray(draw); gl.bindBuffer(gl.ARRAY_BUFFER, points); for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 16, k * 16); gl.vertexAttribDivisor(k, 1); }
      gl.bindBuffer(gl.ARRAY_BUFFER, source); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 52, 12); gl.vertexAttribDivisor(4, 1); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return { count: n, place, draw, points, feedback: gl.createTransformFeedback() };
    }
    /** 従来の鎖。12本×4関節の骨で、同じ髪を動かす */
    #createChain() {
      const picked = [], locks = this.locks, far = (l) => Math.min(...picked.map((k) => (k.region === l.region ? 1 : 3) * length(sub(k.root, l.root)))); picked.push(locks.find((l) => l.region === REGION.back)); while (picked.length < 12) picked.push(locks.reduce((a, b) => far(b) > far(a) ? b : a));
      const joints = [0, 3, 6, 9, POINTS - 1], bones = picked.map((l) => ({ ...l, curve: joints.map((j) => l.curve[j]) })), solver = new Solver(bones, this.fields, bones.map(() => 1), joints.length);
      const of = locks.map((l) => { const near = picked.map((k, i) => [i, length(sub(k.root, l.root)) + (k.region === l.region ? 0 : 30)]).sort((a, b) => a[1] - b[1]), w = near.slice(0, 2).map(([, d]) => 1 / (d * d + 0.4)), sum = w[0] + w[1]; return { guides: [near[0][0], near[1][0], near[0][0]].map((i) => locks.indexOf(picked[i])), weights: [w[0] / sum, w[1] / sum, 0] }; });
      return { solver, joints, picked: picked.map((l) => locks.indexOf(l)), of };
    }
    /** 地肌。毛のすき間から肌の色が見えないように、根元の色で塗る */
    #createCap() {
      const gl = this.gl, data = [], index = [], U = 96, V = 40; for (let i = 0; i <= V; i++) for (let j = 0; j <= U; j++) { const u = j / U * 16 % 16, least = hairline(u > 8 ? 16 - u : u); let v = lerp(6, 20, i / V); while (v < 20 && headAt(u, v, 0)[1] < least + 0.1) v += 0.05; const p = headAt(u, v, 0), n = headNormal(u, v, 0); data.push(...add(p, mul(n, 0.06)), ...n); if (i < V && j < U) { const a = i * (U + 1) + j, b = a + U + 1; index.push(a, a + 1, b, b, a + 1, b + 1); } }
      this.cap = gl.createVertexArray(); gl.bindVertexArray(this.cap); this.#buffer(new Float32Array(data)); [0, 1].forEach((a) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, a * 12); }); const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW); this.capCount = index.length; gl.bindVertexArray(null);
    }
    static turn(nod) { return turnOf(euler(nod.map((v) => v * Math.PI / 180), HEAD_PIVOT)); }
    step(dt, nod, input) { const turn = Hair.turn(nod), one = input.isChain ? this.chain.solver : this.solver; one.step(dt, turn, input); this.isPlaced = false; }
    reset(nod, input, frames) { const turn = Hair.turn(nod); (input.isChain ? this.chain.solver : this.solver).reset(turn, input, frames); this.isPlaced = false; }
    /** 導く毛の結果を GPU へ送り、全部の毛を沿わせる */
    #place(look) {
      const gl = this.gl, { data, solver: s } = this, L = look.info.light; this.isPlaced = true;
      if (look.isChain) this.#expandChain(L); else { s.shade(L); for (let i = 0; i < s.count * POINTS; i++) { const o = i * 8; data[o] = s.position[i * 3]; data[o + 1] = s.position[i * 3 + 1]; data[o + 2] = s.position[i * 3 + 2]; data[o + 3] = s.light[i]; data[o + 4] = s.turns[i * 4]; data[o + 5] = s.turns[i * 4 + 1]; data[o + 6] = s.turns[i * 4 + 2]; data[o + 7] = s.turns[i * 4 + 3]; } }
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.guideMap); this.#refine(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROWS * 2, s.count, gl.RGBA, gl.FLOAT, this.fine); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.restMap);
      this.#use('place', { uGuides: 2, uRest: 3, uWet: look.wet || 0 }); gl.enable(gl.RASTERIZER_DISCARD);
      for (const set of look.guidesOnly ? [this.only, this.all] : [this.all]) { gl.bindVertexArray(set.place[look.isChain ? 1 : 0]); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, set.feedback); const n = this.#used(set, set === this.only ? 1 : look.keep); gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, set.points, 16, n * 16); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, n); gl.endTransformFeedback(); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); }
      gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(null);
    }
    /** 計算した点の間を、前後の4点を通る曲線で埋める（StrandHair.hlsl の ReadCurve）。導く毛だけなので、CPU で足りる */
    #refine() {
      const { data, fine } = this, last = POINTS - 1;
      for (let g = 0; g < this.solver.count; g++) for (let i = 0; i < POINTS; i++) {
        const o = (g * POINTS + i) * 8, to = (g * ROWS + i * 2) * 8; for (let k = 0; k < 8; k++) fine[to + k] = data[o + k]; if (i === last) continue;
        const a = i ? o - 8 : o, c = o + 8, d = i + 2 <= last ? o + 16 : c, ka = i ? 0.0625 : 0.125, kd = i + 2 <= last ? 0.0625 : 0.125, m = to + 8;
        for (let k = 0; k < 3; k++) fine[m + k] = (data[o + k] + data[c + k]) / 2 + (data[c + k] - data[a + k]) * ka - (data[d + k] - data[o + k]) * kd;
        fine[m + 3] = (data[o + 3] + data[c + 3]) / 2; let l = 0; for (let k = 4; k < 8; k++) { fine[m + k] = data[o + k] + data[c + k]; l += fine[m + k] ** 2; } l = 1 / Math.sqrt(l || 1); for (let k = 4; k < 8; k++) fine[m + k] *= l;
      }
    }
    #expandChain(L) {
      const { data, chain: { solver: s, joints, picked } } = this, r = this.solver.rest; s.shade(L, 0.05);
      picked.forEach((g, b) => { for (let i = 0; i < POINTS; i++) { let k = 1; while (joints[k] < i) k++; const from = b * 5 + k - 1, q = s.turns.subarray((from + 1) * 4, (from + 1) * 4 + 4), a = (g * POINTS + joints[k - 1]) * 3, c = (g * POINTS + i) * 3, x = r[c] - r[a], y = r[c + 1] - r[a + 1], z = r[c + 2] - r[a + 2], tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x), o = (g * POINTS + i) * 8; data[o] = s.position[from * 3] + x + q[3] * tx + q[1] * tz - q[2] * ty; data[o + 1] = s.position[from * 3 + 1] + y + q[3] * ty + q[2] * tx - q[0] * tz; data[o + 2] = s.position[from * 3 + 2] + z + q[3] * tz + q[0] * ty - q[1] * tx; data[o + 3] = 0.75; data.set(q, o + 4); } });
    }
    /** 残す割合から、扱う点の数を出す。境目で細くする1割も含める */
    #used(set, keep) { return keep >= 1 ? set.count : Math.min(set.count, Math.ceil(set.count / ROWS * keep * 1.1) * ROWS); }
    #draw(set, keep) { const gl = this.gl, n = this.#used(set, keep); gl.bindVertexArray(set.draw); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.bindVertexArray(null); }
    /** look: { keep, width, thin, compensate, real, ring, shadow, wet, guidesOnly, isChain, root, tip, ... } を、胸像の3つの差し込み口に合わせる */
    passes(look) {
      const o = { keep: 1, width: 850 / this.count, thin: 1, compensate: 1, real: 0, ring: 1, shadow: 2, wet: 0, line: 1, rim: 1, group: 1, root: [0.63, 0.42, 0.33], tip: [0.90, 0.69, 0.55], shade: [0.77, 0.65, 0.71], deep: [0.55, 0.42, 0.49], gloss: [1, 0.95, 0.88], ink: [0.36, 0.19, 0.17], accent: [0.9, 0.3, 0.2], ...look };
      const scale = o.compensate ? 1 / Math.min(1, o.keep) : 1; // 減らした分だけ太くする
      const turnPart = (m) => [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], common = (info, w, h, camera) => ({ uCamera: camera, uEye: info.eye, uWidth: o.width, uKeep: o.keep, uThin: o.thin, uScale: scale, uGrow: 0, uPush: 0, uPixels: info.perCm * 135, uScreen: [w, h], uForward: info.forward, uShadow: 1 });
      const cap = (gl, info, flat, camera) => { this.#use('cap', { uCamera: camera, uHead: info.head, uHeadTurn: turnPart(info.head), uForward: info.forward, uRoot: o.root, uLight: info.light, uFlat: flat }); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.cap); gl.drawElements(gl.TRIANGLES, this.capCount, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null); };
      const isHidden = o.guidesOnly;
      return {
        shadow: (gl, info) => { if (!this.isPlaced) this.#place({ ...o, info }); if (isHidden || o.shadow === 0) return; gl.disable(gl.CULL_FACE); this.#use('shadow', { ...common(info, 1024, 1024, info.sun), uPixels: 1024 / 62, uShadowKeep: o.shadow === 1 ? 1 : 0.8, uThin: 1, uKeep: o.keep * 0.3, uScale: scale / 0.3 }); this.#draw(this.all, o.keep * 0.3); },
        depth: (gl, info) => { if (isHidden) return; gl.disable(gl.CULL_FACE); cap(gl, info, 1, info.camera); this.#use('depth', { ...common(info, info.width, info.height, info.camera), uThin: 1, uKeep: o.keep * 0.5, uScale: scale / 0.5 }); this.#draw(this.all, o.keep * 0.5); },
        main: (gl, info) => {
          const { width: w, height: h } = info, back = new Float32Array(16), m = info.head; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) back[c * 4 + r] = m[r * 4 + c]; for (let r = 0; r < 3; r++) back[12 + r] = -(back[r] * m[12] + back[4 + r] * m[13] + back[8 + r] * m[14]); back[15] = 1;
          gl.disable(gl.CULL_FACE); this.#use('back', { uPaper: o.paper, uDisc: o.disc, uCircle: o.circle }); gl.drawArrays(gl.TRIANGLES, 0, 3);
          cap(gl, info, 0, info.camera); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, false); const base = common(info, w, h, info.camera), px = Math.max(1, w / o.cssWidth);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, info.shadow);
          const main = { ...base, uSun: info.sun, uHeadBack: back, uHeadTurn: turnPart(m), uLight: info.light, uRoot: o.root, uTip: o.tip, uShade: o.shade, uDeep: o.deep, uGlossColor: o.gloss, uReal: o.real, uRing: o.ring, uSpread: 0.17, uShadowMode: o.shadow, uWet: o.wet, uRim: o.rim, uGroup: o.group };
          if (isHidden) { this.#use('main', { ...main, uKeep: 1, uScale: 1, uWidth: 0.17, uRoot: o.accent, uTip: o.accent, uRing: 0, uShadowMode: 0, uShade: [0.7, 0.7, 0.7], uDeep: [0.7, 0.7, 0.7] }); this.#draw(this.only, 1); gl.colorMask(true, true, true, true); return; }
          if (o.line * (1 - o.real) > 0.05) { this.#use('line', { ...base, uGrow: 0.8 * px, uPush: 0.006, uInk: o.ink, uLine: 1 }); this.#draw(this.all, o.keep); }
          gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); this.#use('main', main); this.#draw(this.all, o.keep); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, true);
        },
      };
    }
  }
  /** 図に共通の舞台。人物と髪を遅らせて作り、まばたき、頭の動き、端末に合わせた本数の調整を受け持つ */
  class Stage {
    constructor(kit, id, onReady) {
      const isSmall = innerWidth < 700; this.kit = kit; this.count = isSmall ? 7000 : 10000; this.guides = isSmall ? 160 : 240; this.steps = isSmall ? 3 : 4;
      this.ratio = clamp(devicePixelRatio || 1, 1.5, 2); this.keep = 1; this.slow = 0; this.cost = 0; this.problem = ''; this.nod = [0, 0, 0]; this.speed = [0, 0, 0]; this.blink = 1.6; this.open = 1; this.onReady = onReady; this.recolor();
      const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { near.disconnect(); setTimeout(() => this.#build(), 30); } }, { rootMargin: '500px' }); near.observe(document.getElementById(`demo-${id}`));
    }
    // 髪型を作るのに時間が要るので、図が近づくまで待つ
    #build() {
      try {
        const bust = new DemoBust.Renderer({ hair: false }); this.hair = new Hair(bust.gl, { count: this.count, guides: this.guides }); this.bust = bust; this.problem = '';
        bust.canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.bust = this.hair = null; this.problem = '描画が中断されました。ほかのページを閉じると戻ることがあります。'; this.kit.redraw(); });
        bust.canvas.addEventListener('webglcontextrestored', () => this.#build()); this.onReady?.();
      } catch (error) { console.warn(error); this.bust = this.hair = null; this.problem = 'この端末では立体を描けないため、図を動かせません。本文と表は、図がなくても読めます。'; }
      this.kit.redraw();
    }
    static rgb(color) { const probe = document.createElement('canvas').getContext('2d'); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255); }
    recolor() { const { colors } = this.kit; this.paper = Stage.rgb(colors.panel); this.disc = Stage.rgb(colors.soft); this.accent = Stage.rgb(colors.hot); }
    /** 頭を目標の向きへ動かし、髪を1フレーム進める */
    step(dt, goal, hard, input) {
      this.blink -= dt; if (this.blink < -0.2) this.blink = 2.4 + 2.6 * Math.abs(Math.sin(this.kit.time * 7.3)); const o = this.blink < 0 ? clamp(Math.abs(this.blink + 0.1) / 0.1) : 1; this.open = o * o * (3 - 2 * o);
      if (!this.hair || dt <= 0) return;
      for (let k = 0; k < 3; k++) { this.speed[k] += ((goal[k] - this.nod[k]) * hard * hard - this.speed[k] * 2 * hard) * dt; this.nod[k] += this.speed[k] * dt; }
      const began = performance.now(); this.hair.step(Math.min(dt, 1 / 30), this.nod, { ...input, steps: this.steps }); this.cost = lerp(this.cost || performance.now() - began, performance.now() - began, 0.05);
      // 60fps に届かない端末では、細かさ、本数、計算の回数の順に下げる
      this.slow = dt > 0.021 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow < 45) return; this.slow = 0;
      if (this.ratio > 1.5) this.ratio = 1.5; else if (this.keep > 0.4) this.keep = Math.max(0.35, this.keep * 0.7); else if (this.steps > 2) this.steps--; else this.ratio = 1;
    }
    /** 用意ができていなければ、理由を書いて false を返す */
    draw(ctx, w, h, view, look) {
      if (!this.hair) { this.kit.text(ctx, this.problem ? '図を表示できません' : '髪を生やしています', w / 2, h / 2, { align: 'center', color: this.kit.colors.muted }); this.kit.status(this.problem); return false; }
      const { bust, hair, paper, disc } = this; bust.resize(w, h, this.ratio); const big = bust.canvas.width / w; hair.isPlaced = false;
      bust.render({ stage: 7, elevation: 34, open: this.open, time: this.kit.time, nod: this.nod, gaze: [clamp(Math.sin((view.yaw - this.nod[1]) * Math.PI / 180) * 0.45, -0.26, 0.26), 0.02], ink: [0.06, 0.14, 0.25], paper, ...view,
        passes: hair.passes({ keep: this.keep, paper, disc, circle: [(view.shiftX || 0) * w * 0.5 * big + w * 0.5 * big, h * 0.5 * big, h * 0.46 * big], cssWidth: w, accent: this.accent, ...look }) });
      ctx.drawImage(bust.canvas, 0, 0, w, h); return true;
    }
  }
  return { Hair, Stage, POINTS, ROWS, DRY, wet, GRAVITY };
})();
