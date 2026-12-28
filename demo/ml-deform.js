// 袖を着た腕。正解の形をその場で解いて集め、基本の形と小さな網を、このページの中で本当に学習する。
{
  const { clamp, lerp, random } = DemoKit, F = DemoFigure;
  const RINGS = 60, AROUND = 20, COUNT = RINGS * AROUND, UPPER = 0.28, LENGTH = 0.54, STEP = LENGTH / (RINGS - 1);
  const MAX_BEND = 2.4, MAX_TWIST = 1.4, SHAPES = 16;
  const hill = (x, center, width) => Math.exp(-(((x - center) / width) ** 2) / 2);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const radius = (x) => (x < UPPER ? lerp(0.05, 0.041, x / UPPER) : lerp(0.041, 0.03, (x - UPPER) / (LENGTH - UPPER)) + 0.006 * hill(x, 0.35, 0.05));
  const along = (v) => Math.floor(v / AROUND) * STEP;
  const nextAround = (v) => Math.floor(v / AROUND) * AROUND + (v + 1) % AROUND;
  const COS = Array.from({ length: AROUND }, (_, i) => Math.cos(i * 2 * Math.PI / AROUND)), SIN = Array.from({ length: AROUND }, (_, i) => Math.sin(i * 2 * Math.PI / AROUND));
  const REST = new Float64Array(COUNT * 3);
  for (let v = 0; v < COUNT; v++) { const x = along(v), r = radius(x), i = v % AROUND; REST[v * 3] = x; REST[v * 3 + 1] = COS[i] * r; REST[v * 3 + 2] = SIN[i] * r; }
  const distance = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  const EDGE = new Float64Array(COUNT * 2);
  for (let v = 0; v < COUNT; v++) { EDGE[v * 2] = distance(REST, v, nextAround(v)); EDGE[v * 2 + 1] = v + AROUND < COUNT ? distance(REST, v, v + AROUND) : STEP; }

  // --- 正解の形（C# の ToyArm.Solve と同じ手順） ---
  function solve({ bend, twist }) {
    const p = new Float64Array(COUNT * 3), amount = bend / MAX_BEND;
    for (let ring = 0; ring < RINGS; ring++) {
      const x = ring * STEP, a = bend * smooth(UPPER - 0.05, UPPER + 0.05, x), t = twist * clamp((x - UPPER) / (LENGTH - UPPER));
      const w = smooth(UPPER - 0.05, UPPER + 0.05, x), cx = UPPER + (x - UPPER) * (1 - w + w * Math.cos(bend)), cy = (x - UPPER) * w * Math.sin(bend); // 中心は骨の上を通る
      for (let i = 0; i < AROUND; i++) {
        const front = clamp(COS[i]) ** 2, back = clamp(-COS[i]) ** 2;
        const muscle = front * hill(x, 0.165 - 0.025 * amount, 0.05) * (0.002 + amount * 0.0115) + hill(x, 0.35, 0.04) * 0.003 * (0.4 + 0.6 * amount)
          + back * (hill(x, UPPER, 0.022) * 0.009 * smooth(0.2, 1, amount) - hill(x, 0.15, 0.06) * 0.004 * amount);
        const r = radius(x) + muscle, y = (COS[i] * Math.cos(t) - SIN[i] * Math.sin(t)) * r, z = (COS[i] * Math.sin(t) + SIN[i] * Math.cos(t)) * r, v = (ring * AROUND + i) * 3;
        p[v] = cx - Math.sin(a) * y; p[v + 1] = cy + Math.cos(a) * y; p[v + 2] = z;
      }
    }
    const nx = Math.cos(bend / 2), ny = Math.sin(bend / 2);
    const pull = (a, b, low, high, k) => {
      const i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
      const move = (d - clamp(d, low, high)) / d * 0.5 * k;
      if (move === 0) return;
      p[i] += dx * move; p[i + 1] += dy * move; p[i + 2] += dz * move; p[j] -= dx * move; p[j + 1] -= dy * move; p[j + 2] -= dz * move;
    };
    for (let pass = 0; pass < 40; pass++) {
      for (let v = 0; v < COUNT; v++) {
        pull(v, nextAround(v), EDGE[v * 2], EDGE[v * 2], 0.35);
        if (v + AROUND < COUNT) pull(v, v + AROUND, EDGE[v * 2 + 1] * 0.6, EDGE[v * 2 + 1] * 1.15, 0.175);
        const x = along(v), side = x < UPPER ? -1 : 1, depth = 0.0015 - side * ((p[v * 3] - UPPER) * nx + p[v * 3 + 1] * ny);
        if (depth > 0 && Math.abs(x - UPPER) > STEP * 1.5) {
          p[v * 3] += nx * side * depth * 0.6; p[v * 3 + 1] += ny * side * depth * 0.6;
          p[v * 3 + 2] += Math.sign(p[v * 3 + 2]) * Math.min(depth, 0.01) * 0.03;
        }
      }
    }
    // 縮んだ割合だけ、布が波になって外へ逃げる
    const n = normals(p), WAVE = 0.034, high = new Float64Array(COUNT);
    for (let v = 0; v < COUNT; v++) {
      const ring = Math.floor(v / AROUND), i = v % AROUND;
      let sum = 0, weight = 0;
      for (let r = Math.max(ring - 3, 0); r < Math.min(ring + 3, RINGS - 1); r++) { const a = r * AROUND + i; sum += Math.max(1 - distance(p, a, a + AROUND) / EDGE[a * 2 + 1], 0); weight++; }
      const angle = i * 2 * Math.PI / AROUND, phase = 2 * Math.PI * along(v) / WAVE + 1.1 * Math.sin(angle) + twist * 1.2 * Math.cos(angle);
      high[v] = Math.min(WAVE / Math.PI * (Math.sqrt(sum / weight + 0.01) - 0.1), 0.006) * Math.cos(phase);
    }
    for (let v = 0; v < COUNT * 3; v++) p[v] += n[v] * high[Math.floor(v / 3)];
    return p;
  }

  function normals(p) {
    const n = new Float64Array(COUNT * 3);
    for (let v = 0; v < COUNT; v++) {
      const ring = Math.floor(v / AROUND), i = v % AROUND;
      const a = (Math.min(ring + 1, RINGS - 1) * AROUND + i) * 3, b = (Math.max(ring - 1, 0) * AROUND + i) * 3, c = (ring * AROUND + (i + 1) % AROUND) * 3, d = (ring * AROUND + (i + AROUND - 1) % AROUND) * 3;
      const ax = p[c] - p[d], ay = p[c + 1] - p[d + 1], az = p[c + 2] - p[d + 2], lx = p[a] - p[b], ly = p[a + 1] - p[b + 1], lz = p[a + 2] - p[b + 2];
      const x = ay * lz - az * ly, y = az * lx - ax * lz, z = ax * ly - ay * lx, l = Math.hypot(x, y, z) || 1;
      n[v * 3] = x / l; n[v * 3 + 1] = y / l; n[v * 3 + 2] = z / l;
    }
    return n;
  }

  // --- 骨で曲げる。頂点ごとに、3本の骨の行列を重みで混ぜる ---
  function matrices({ bend, twist }) {
    const cb = Math.cos(bend), sb = Math.sin(bend), ct = Math.cos(twist), st = Math.sin(twist);
    const fore = [cb, -sb, 0, sb, cb, 0, 0, 0, 1], hand = [cb, -sb * ct, sb * st, sb, cb * ct, -cb * st, 0, st, ct], one = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const all = new Float64Array(COUNT * 12);
    for (let v = 0; v < COUNT; v++) {
      const x = along(v), w = smooth(UPPER - 0.045, UPPER + 0.045, x), h = clamp((x - UPPER) / (LENGTH - UPPER)), a = 1 - w, b = w * (1 - h), c = w * h;
      for (let k = 0; k < 9; k++) all[v * 12 + k] = one[k] * a + fore[k] * b + hand[k] * c;
      for (let k = 0; k < 3; k++) all[v * 12 + 9 + k] = (k === 0 ? UPPER : 0) - all[v * 12 + k * 3] * UPPER;
    }
    return all;
  }
  function skin(all, delta) {
    const p = new Float64Array(COUNT * 3);
    for (let v = 0; v < COUNT; v++) {
      const m = v * 12, i = v * 3, x = REST[i] + (delta ? delta[i] : 0), y = REST[i + 1] + (delta ? delta[i + 1] : 0), z = REST[i + 2] + (delta ? delta[i + 2] : 0);
      for (let k = 0; k < 3; k++) p[i + k] = all[m + k * 3] * x + all[m + k * 3 + 1] * y + all[m + k * 3 + 2] * z + all[m + 9 + k];
    }
    return p;
  }
  // 正解と骨だけの形の差を、曲げる前の形に直す
  function deltaOf(pose, truth) {
    const all = matrices(pose), out = new Float64Array(COUNT * 3);
    for (let v = 0; v < COUNT; v++) {
      const m = all.subarray(v * 12, v * 12 + 12), i = v * 3, x = truth[i] - m[9], y = truth[i + 1] - m[10], z = truth[i + 2] - m[11];
      const [a, b, c, d, e, f, g, h, k] = m, A = e * k - f * h, B = f * g - d * k, C = d * h - e * g, det = a * A + b * B + c * C;
      out[i] = (A * x + (c * h - b * k) * y + (b * f - c * e) * z) / det - REST[i];
      out[i + 1] = (B * x + (a * k - c * g) * y + (c * d - a * f) * z) / det - REST[i + 1];
      out[i + 2] = (C * x + (b * g - a * h) * y + (a * e - b * d) * z) / det - REST[i + 2];
    }
    return out;
  }

  // --- 学習。画面を止めないよう、少しずつ進める ---
  const model = { progress: 0, note: '正解の形を集めています' };
  function* learn() {
    const next = random(3), poses = [], deltas = [], size = COUNT * 3, SAMPLES = 150;
    for (let i = 0; i < SAMPLES; i++) {
      // 端の角度も必ず入るよう、格子に少し揺らぎを足して選ぶ
      const pose = { bend: clamp((i % 15 + next()) / 14.5) * MAX_BEND, twist: (clamp((Math.floor(i / 15) + next()) / 9.8) * 2 - 1) * MAX_TWIST };
      poses.push(pose); deltas.push(deltaOf(pose, solve(pose)));
      model.progress = i / SAMPLES * 0.6; yield;
    }
    model.sculpted = [null, ...[1, 2, 3].map((k) => { const pose = { bend: k * Math.PI / 4, twist: 0 }; return deltaOf(pose, solve(pose)); })];
    model.note = '基本の形を取り出しています';
    let shapes = Array.from({ length: SHAPES }, () => Float64Array.from({ length: size }, () => next() - 0.5));
    const tidy = () => shapes.forEach((s, k) => {
      for (let j = 0; j < k; j++) { let dot = 0; for (let i = 0; i < size; i++) dot += s[i] * shapes[j][i]; for (let i = 0; i < size; i++) s[i] -= dot * shapes[j][i]; }
      const l = Math.sqrt(s.reduce((sum, v) => sum + v * v, 0)); for (let i = 0; i < size; i++) s[i] /= l;
    });
    tidy();
    const strength = (d, s) => { let sum = 0; for (let i = 0; i < size; i++) sum += d[i] * s[i]; return sum; };
    for (let pass = 0; pass < 6; pass++) {
      const sums = shapes.map(() => new Float64Array(size));
      for (let n = 0; n < SAMPLES; n++) {
        for (let k = 0; k < SHAPES; k++) { const w = strength(deltas[n], shapes[k]), s = sums[k], d = deltas[n]; for (let i = 0; i < size; i++) s[i] += d[i] * w; }
        if (n % 10 === 0) { model.progress = 0.6 + (pass + n / SAMPLES) / 6 * 0.2; yield; }
      }
      shapes = sums; tidy();
    }
    model.shapes = shapes;
    const targets = deltas.map((d) => shapes.map((s) => strength(d, s)));
    const mean = shapes.map((_, k) => targets.reduce((sum, t) => sum + t[k], 0) / SAMPLES), unit = Math.sqrt(targets.reduce((sum, t) => sum + (t[0] - mean[0]) ** 2, 0) / SAMPLES);
    model.note = '角度から強さを当てる網を学習しています';
    const sizes = [2, 32, 32, SHAPES], net = [];
    for (let l = 0; l < 3; l++) { const n = sizes[l] * sizes[l + 1], range = Math.sqrt(6 / (sizes[l] + sizes[l + 1])); net.push({ w: Float64Array.from({ length: n }, () => (next() * 2 - 1) * range), b: new Float64Array(sizes[l + 1]), mw: new Float64Array(n), vw: new Float64Array(n), mb: new Float64Array(sizes[l + 1]), vb: new Float64Array(sizes[l + 1]) }); }
    const forward = (pose) => {
      const values = [[clamp(pose.bend, 0, MAX_BEND) / MAX_BEND * 2 - 1, clamp(pose.twist / MAX_TWIST, -1, 1)]];
      net.forEach((layer, l) => { const out = Array.from(layer.b); values[l].forEach((x, i) => { for (let j = 0; j < out.length; j++) out[j] += x * layer.w[i * out.length + j]; }); values.push(l < 2 ? out.map((v) => v / (1 + Math.max(-v, 0))) : out); });
      return values;
    };
    model.ask = (pose) => forward(pose)[3].map((v, k) => v * unit + mean[k]);
    const STEPS = 5000;
    for (let step = 1; step <= STEPS; step++) {
      const grads = net.map((layer) => ({ w: new Float64Array(layer.w.length), b: new Float64Array(layer.b.length) }));
      for (let n = 0; n < 12; n++) {
        const at = Math.floor(next() * SAMPLES), values = forward(poses[at]);
        let blame = values[3].map((v, k) => v - (targets[at][k] - mean[k]) / unit);
        for (let l = 2; l >= 0; l--) {
          if (l < 2) blame = blame.map((v, j) => v * (1 + Math.min(values[l + 1][j], 0)) ** 2);
          const wide = blame.length, below = values[l].map((x, i) => { let sum = 0; for (let j = 0; j < wide; j++) { sum += net[l].w[i * wide + j] * blame[j]; grads[l].w[i * wide + j] += x * blame[j] / 12; } return sum; });
          for (let j = 0; j < wide; j++) grads[l].b[j] += blame[j] / 12;
          blame = below;
        }
      }
      const rate = 0.006 * (0.02 + 0.49 * (1 + Math.cos(Math.PI * step / STEPS))) * Math.sqrt(1 - 0.999 ** step) / (1 - 0.9 ** step);
      const move = (value, slope, spread, grad) => { for (let i = 0; i < value.length; i++) { slope[i] = slope[i] * 0.9 + grad[i] * 0.1; spread[i] = spread[i] * 0.999 + grad[i] * grad[i] * 0.001; value[i] -= rate * slope[i] / (Math.sqrt(spread[i]) + 1e-8); } };
      net.forEach((layer, l) => { move(layer.w, layer.mw, layer.vw, grads[l].w); move(layer.b, layer.mb, layer.vb, grads[l].b); });
      if (step % 10 === 0) { model.progress = 0.8 + step / STEPS * 0.2; yield; }
    }
    model.progress = 1;
  }

  const mix = (list, weights, count) => {
    const out = new Float64Array(COUNT * 3);
    for (let k = 0; k < count; k++) { const s = list[k], w = weights[k]; if (s && w) for (let i = 0; i < out.length; i++) out[i] += s[i] * w; }
    return out;
  };
  const errorOf = (p, truth) => {
    const each = new Float64Array(COUNT); let sum = 0;
    for (let v = 0; v < COUNT; v++) { each[v] = Math.hypot(p[v * 3] - truth[v * 3], p[v * 3 + 1] - truth[v * 3 + 1], p[v * 3 + 2] - truth[v * 3 + 2]) * 1000; sum += each[v]; }
    return { each, mean: sum / COUNT };
  };

  let panels = [], scale = 500;
  const handOf = (panel, bend, at = 0.13) => ({ x: panel.x + Math.sin(bend) * at * scale, y: panel.y + Math.cos(bend) * at * scale });

  DemoKit.mount('ml-deform', {
    label: '袖を着た腕を曲げて、骨だけの形、学習した形、時間をかけて解いた正解の形を並べて比べる図。',
    height: (w) => (w < 560 ? 400 : clamp(w * 0.58, 380, 440)),
    controls: [
      { id: 'bend', type: 'range', label: '肘を曲げる', min: 0, max: 137, step: 1, value: 110, unit: '度' },
      { id: 'twist', type: 'range', label: '手首をひねる', min: -80, max: 80, step: 1, value: 30, unit: '度' },
      { id: 'count', type: 'range', label: '基本の形の数', min: 1, max: 16, step: 1, value: 8, unit: '個' },
      { id: 'heat', type: 'toggle', label: 'ずれを色で見る', value: true },
    ],
    grab: (x, y) => panels.some((p) => { const h = handOf(p, p.bend); return Math.hypot(x - h.x, y - h.y) < 48; }),
    create(kit) {
      let arms = null, worker = null, isAuto = true, active = 0;
      const pose = () => ({ bend: kit.values.bend * Math.PI / 180, twist: kit.values.twist * Math.PI / 180 });

      function start() {
        const job = learn();
        const run = () => {
          const until = performance.now() + 12;
          let done = false;
          while (performance.now() < until && !done) done = job.next().done;
          if (done) refresh(); else worker = setTimeout(run, 4);
          kit.redraw();
        };
        worker = setTimeout(run, 30);
      }

      function refresh() {
        const p = pose(), all = matrices(p), truth = solve(p), bare = skin(all, null);
        arms = [{ name: '骨だけ', p: bare, ...errorOf(bare, truth) }, null, { name: '正解', p: truth, each: null, mean: 0 }];
        if (model.progress === 1) {
          const at = Math.min(p.bend / (Math.PI / 4), 2.9999), k = Math.floor(at), weights = [0, 0, 0, 0];
          weights[k] = 1 - (at - k); weights[k + 1] = at - k;
          const byHand = errorOf(skin(all, mix(model.sculpted, weights, 4)), truth), learned = skin(all, mix(model.shapes, model.ask(p), kit.values.count));
          arms[1] = { name: '学習した形', p: learned, ...errorOf(learned, truth) };
          arms.byHand = byHand.mean;
          kit.status(`正解とのずれの平均：骨だけ ${arms[0].mean.toFixed(1)} mm、学習した形 ${arms[1].mean.toFixed(1)} mm`);
        } else kit.status('このページの中で、150 個の正解から学習しています。数秒かかります。');
        for (const panel of panels) panel.bend = p.bend;
      }
      for (const id of ['bend', 'twist', 'count']) kit.on(id, () => { isAuto = false; refresh(); });

      function drawArm(ctx, c, panel, arm) {
        const n = normals(arm.p), quads = [], X = (v) => panel.x + arm.p[v * 3 + 1] * scale, Y = (v) => panel.y + (arm.p[v * 3] - UPPER) * scale;
        const channel = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), cloth = channel(c.cloth), calm = [96, 150, 210], warm = [250, 205, 70], hot = [225, 50, 30];
        for (let ring = 0; ring + 1 < RINGS; ring++) for (let i = 0; i < AROUND; i++) {
          const a = ring * AROUND + i, b = ring * AROUND + (i + 1) % AROUND, d = a + AROUND, e = b + AROUND;
          const nz = (n[a * 3 + 2] + n[b * 3 + 2] + n[d * 3 + 2] + n[e * 3 + 2]) / 4;
          if (nz < -0.12) continue;
          quads.push([(arm.p[a * 3 + 2] + arm.p[e * 3 + 2]) / 2, a, b, e, d, nz]);
        }
        quads.sort((p, q) => p[0] - q[0]);
        ctx.lineWidth = 0.8; ctx.lineJoin = 'round';
        const lit = (v) => n[v * 3] * -0.55 + n[v * 3 + 1] * -0.35 + n[v * 3 + 2] * 0.76;
        for (const [, a, b, e, d] of quads) {
          let base = cloth;
          if (kit.values.heat) { const t = arm.each ? clamp((arm.each[a] + arm.each[e]) / 2 / 12) : 0; base = calm.map((v, k) => (t < 0.45 ? lerp(v, warm[k], t / 0.45) : lerp(warm[k], hot[k], (t - 0.45) / 0.55))); }
          // 1枚を縦に3つに割って塗り、面の境目を目立たせない
          const one = (lit(a) + lit(d)) / 2, two = (lit(b) + lit(e)) / 2;
          for (let part = 0; part < 3; part++) {
            const u = part / 3, v = (part + 1) / 3, shade = 0.42 + 0.72 * clamp(lerp(one, two, (u + v) / 2)), color = `rgb(${base.map((x) => Math.round(clamp(x * shade, 0, 255))).join(',')})`;
            ctx.fillStyle = color; ctx.strokeStyle = color;
            ctx.beginPath(); ctx.moveTo(lerp(X(a), X(b), u), lerp(Y(a), Y(b), u)); ctx.lineTo(lerp(X(a), X(b), v), lerp(Y(a), Y(b), v)); ctx.lineTo(lerp(X(d), X(e), v), lerp(Y(d), Y(e), v)); ctx.lineTo(lerp(X(d), X(e), u), lerp(Y(d), Y(e), u)); ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
      }

      function drawHand(ctx, c, panel) {
        const bend = panel.bend, a = handOf(panel, bend, 0.25), r = 0.032 * scale;
        ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(-bend);
        ctx.fillStyle = c.skin; ctx.strokeStyle = F.shade(c.skin, -0.42); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(-r * 0.62, -r * 0.4, r * 1.24, r * 1.1, r * 0.3); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(-r, r * 0.35, r * 2, r * 2, r * 0.75); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(-r * 1.0, r * 1.05, r * 0.36, r * 0.72, 0.35, 0, 7); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      return {
        resize(w, h) {
          const gap = 8, wide = (w - gap * 2) / 3, top = h - 104;
          // 狭い画面では、手先を切って、肘のまわりを大きく見せる
          scale = Math.min(wide / (w < 560 ? 0.21 : 0.34), top / 0.47);
          panels = [0, 1, 2].map((i) => ({ left: i * (wide + gap), w: wide, h: top, x: i * (wide + gap) + Math.max(wide * 0.24, 0.062 * scale), y: Math.min(top * 0.6, UPPER * scale), bend: pose().bend }));
          refresh();
        },
        step(dt) {
          if (!isAuto || model.progress < 1) return;
          kit.values.bend = Math.round(68 + 66 * Math.sin(kit.time * 0.9 + 1)); kit.set('bend', kit.values.bend); refresh();
        },
        draw(ctx, w, h) {
          if (!worker) start();
          const c = kit.colors;
          panels.forEach((panel, i) => {
            ctx.save();
            ctx.beginPath(); ctx.roundRect(panel.left, 0, panel.w, panel.h, 10); ctx.clip();
            ctx.fillStyle = c.soft; ctx.fillRect(panel.left, 0, panel.w, panel.h);
            const arm = arms?.[i];
            if (arm) { drawHand(ctx, c, panel); drawArm(ctx, c, panel, arm); }
            else {
              kit.text(ctx, '学習中', panel.left + panel.w / 2, panel.h * 0.42, { size: 15, align: 'center', weight: 700 });
              ctx.fillStyle = c.line; ctx.beginPath(); ctx.roundRect(panel.left + 16, panel.h * 0.5, panel.w - 32, 10, 5); ctx.fill();
              ctx.fillStyle = c.hot; ctx.beginPath(); ctx.roundRect(panel.left + 16, panel.h * 0.5, Math.max((panel.w - 32) * model.progress, 10), 10, 5); ctx.fill();
            }
            if (arm && isAuto) {
              const grip = handOf(panel, panel.bend);
              ctx.strokeStyle = c.hot; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(grip.x, grip.y, 15, 0, 7); ctx.stroke();
            }
            kit.text(ctx, ['骨だけ', '学習した形', '正解'][i], panel.left + panel.w / 2, panel.h - 18, { size: 15, weight: 700, align: 'center', halo: c.soft });
            ctx.restore();
          });
          // 3つの方法のずれを、棒で比べる
          const top = h - 88, rows = [['骨だけ', arms?.[0]?.mean, c.muted], ['手で直した形 3つ', arms?.byHand, c.cloth], ['学習した形', arms?.[1]?.mean, c.hot]], x = 126, room = w - x - 68;
          rows.forEach(([name, value, color], i) => {
            const y = top + 12 + i * 26;
            kit.text(ctx, name, 4, y, { size: 13.5 });
            ctx.fillStyle = c.line; ctx.beginPath(); ctx.roundRect(x, y - 7, room, 14, 4); ctx.fill();
            if (value === undefined) return;
            ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y - 7, Math.max(room * clamp(value / 5), 3), 14, 4); ctx.fill();
            kit.text(ctx, `${value.toFixed(1)} mm`, x + room + 8, y, { size: 13.5, weight: 700 });
          });
        },
        down(p) { isAuto = false; active = panels.findIndex((q) => p.x < q.left + q.w); if (active < 0) active = 2; },
        move(p) {
          const q = panels[active], angle = Math.atan2(p.x - q.x, p.y - q.y);
          kit.set('bend', Math.round(clamp(angle < -1.2 ? Math.PI * 2 + angle : angle, 0, MAX_BEND) * 180 / Math.PI)); refresh();
        },
      };
    },
  });
}
