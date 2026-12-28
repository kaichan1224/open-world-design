// モーションマッチング。式で作った歩きのデータから、今の足と行き先に近いコマを、0.2秒ごとに探して流す。
{
  const { clamp, lerp, random } = DemoKit, F = DemoFigure;
  const FPS = 30, AHEAD = [10, 20, 30], TAIL = 31, GROUPS = [4, 8, 10, 16, 22], WEIGHTS = [0.75, 1, 1, 1, 1.5];
  const fract = (x) => x - Math.floor(x);
  const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
  const right = (a) => ({ x: Math.cos(a), y: -Math.sin(a) }), forward = (a) => ({ x: Math.sin(a), y: Math.cos(a) });
  const toLocal = (a, x, y) => { const r = right(a), f = forward(a); return { x: x * r.x + y * r.y, y: x * f.x + y * f.y }; };
  const toWorld = (a, p) => { const r = right(a), f = forward(a); return { x: r.x * p.x + f.x * p.y, y: r.y * p.x + f.y * p.y }; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // --- 歩きのデータ。速さと曲がり方が少しずつ違う、15秒のひと続きを必要な本数だけ作る ---
  function makeClip(seed) {
    const next = random(seed), waves = Array.from({ length: 6 }, () => [0.05 + next() * 0.22, next() * 7]);
    const wave = (t, from) => (Math.sin(t * waves[from][0] * 6.28 + waves[from][1]) + Math.sin(t * waves[from + 1][0] * 9 + waves[from + 1][1])) / 2;
    const margin = 60, count = 15 * FPS, path = [];
    let x = 0, y = 0, heading = 0, phase = next();
    for (let i = 0; i < count + margin * 2; i++) {
      const t = i / FPS, speed = clamp(1.35 + wave(t, 0) * 2.1, 0, 2.9), turn = wave(t, 2) * 3.4 / (0.8 + speed * 0.5) * (speed > 0.1 ? 1 : 0);
      heading += turn / FPS;
      x += Math.sin(heading) * speed / FPS; y += Math.cos(heading) * speed / FPS;
      const both = fract(phase * 2) < 0.12;
      phase += (speed < 0.2 ? (both ? 0 : 0.9) : speed / (0.5 + 0.42 * speed)) / FPS;
      path.push({ x, y, heading, speed, phase });
    }
    const find = (from, value) => {
      while (from > 0 && path[from].phase > value) from--;
      while (from < path.length - 1 && path[from].phase < value) from++;
      return from;
    };
    const stance = (speed) => lerp(0.58, 0.34, clamp((speed - 1) / 1.8));
    const foot = (at, offset, side) => {
      const phaseNow = path[at].phase + offset, cycle = Math.floor(phaseNow), progress = phaseNow - cycle;
      const width = stance(path[find(at, cycle - offset)].speed);
      const hold = (c, w) => { const p = path[find(at, c + w / 2 - offset)], r = right(p.heading); return { x: p.x + r.x * side * 0.1, y: p.y + r.y * side * 0.1, a: p.heading }; };
      const here = hold(cycle, width);
      let spot = here, lift = 0;
      if (progress >= width) {
        const u = (progress - width) / (1 - width), there = hold(cycle + 1, stance(path[find(at, cycle + 1 - offset)].speed));
        spot = { x: lerp(here.x, there.x, smooth(u)), y: lerp(here.y, there.y, smooth(u)), a: lerp(here.a, there.a, smooth(u)) };
        lift = Math.sin(Math.PI * u) * (0.05 + 0.03 * path[at].speed);
      }
      const p = path[at], q = toLocal(p.heading, spot.x - p.x, spot.y - p.y);
      return { x: q.x, y: q.y, angle: spot.a - p.heading, lift, down: progress < width };
    };
    return Array.from({ length: count }, (_, i) => {
      const at = i + margin, p = path[at];
      return { ...p, left: foot(at, 0, -1), right: foot(at, 0.5, 1) };
    });
  }

  function makeData(clips) {
    const frames = [], rows = [], owner = [];
    for (let k = 0; k < clips; k++) {
      const clip = makeClip(k * 97 + 5), start = frames.length;
      frames.push(...clip);
      for (let i = 0; i < clip.length - TAIL - 1; i++) {
        const now = clip[i], after = clip[i + 1], row = [now.left.x, now.left.y, now.right.x, now.right.y];
        for (const side of ['left', 'right']) {
          const a = toWorld(now.heading, now[side]), b = toWorld(after.heading, after[side]);
          const v = toLocal(now.heading, after.x + b.x - now.x - a.x, after.y + b.y - now.y - a.y);
          row.push(v.x * FPS, v.y * FPS);
        }
        const v = toLocal(now.heading, after.x - now.x, after.y - now.y);
        row.push(v.x * FPS, v.y * FPS);
        for (const n of AHEAD) { const q = toLocal(now.heading, clip[i + n].x - now.x, clip[i + n].y - now.y); row.push(q.x, q.y); }
        for (const n of AHEAD) { const turn = clip[i + n].heading - now.heading; row.push(Math.sin(turn), Math.cos(turn)); }
        rows.push(row); owner.push(start + i);
      }
    }
    const rowOf = new Map(owner.map((frame, i) => [frame, i]));
    return { frames, rows, owner, rowOf };
  }

  function normalize(data) {
    const n = data.rows.length, mean = Array(22).fill(0), spread = Array(22).fill(0);
    for (const row of data.rows) row.forEach((v, i) => { mean[i] += v / n; });
    for (const row of data.rows) row.forEach((v, i) => { spread[i] += (v - mean[i]) ** 2 / n; });
    const scale = Array(22);
    let from = 0;
    GROUPS.forEach((to, g) => {
      const size = spread.slice(from, to).reduce((sum, v) => sum + Math.sqrt(v), 0) / (to - from);
      for (let i = from; i < to; i++) scale[i] = WEIGHTS[g] / Math.max(size, 1e-4);
      from = to;
    });
    data.mean = mean; data.scale = scale;
    data.table = new Float32Array(n * 22);
    data.rows.forEach((row, k) => row.forEach((v, i) => { data.table[k * 22 + i] = (v - mean[i]) * scale[i]; }));
    return data;
  }

  // いちばん近いコマを探す。best は「今の続き」。それより良いときだけ飛び移る
  function search(data, query, best) {
    const q = query.map((v, i) => (v - data.mean[i]) * data.scale[i]), t = data.table;
    for (let row = 0, at = 0; at < t.length; row++, at += 22) {
      let sum = 0;
      for (let i = 0; i < 22 && sum < best.cost; i++) { const d = q[i] - t[at + i]; sum += d * d; }
      if (sum < best.cost) best = { row, cost: sum };
    }
    return best;
  }
  const costOf = (data, query, row) => query.reduce((sum, v, i) => sum + ((v - data.mean[i]) * data.scale[i] - data.table[row * 22 + i]) ** 2, 0);

  const AMOUNTS = { few: 2, some: 8, many: 32 };
  const cache = {};
  const dataFor = (key) => cache[key] ||= normalize(makeData(AMOUNTS[key]));
  const NETWORK_MB = 0.39, PER_MINUTE = (21 * 8 + 12 + 28 * 4 + 4) * 3600 / 1048576;

  let field = { x: 0, y: 0, w: 1, h: 1 };
  DemoKit.mount('ml-motion', {
    label: '上から見た広場で、指した場所へ人が歩く図。たくさんの動きの候補から、行き先に合う続きが選ばれ続ける。',
    height: (w) => (w < 560 ? 560 : clamp(w * 0.62, 420, 480)),
    controls: [
      { id: 'amount', type: 'choice', label: '動きのデータ', options: [['few', '30秒'], ['some', '2分'], ['many', '8分']], value: 'some' },
      { id: 'every', type: 'range', label: '選び直す間隔', min: 0.1, max: 1, step: 0.1, value: 0.2, format: (v) => `${v.toFixed(1)} 秒` },
    ],
    grab: (x, y) => x > field.x && x < field.x + field.w && y > field.y && y < field.y + field.h,
    create(kit) {
      const me = { x: 0, y: 0, a: 0.6, vx: 0, vy: 0 };
      let data = dataFor('some'), frame = data.owner[120], clock = 0, wait = 0, goal = null, held = false, picked = { row: 120, cost: 0 }, jump = null, scale = 70;
      let near = [], wish = [], trail = [], blend = { x: 0, y: 0 };
      const locks = { left: null, right: null }, offsets = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }, shown = {};
      const dots = {};
      kit.on('amount', () => { data = dataFor(kit.values.amount); picked = { row: 120, cost: 1e9 }; frame = data.owner[120]; wait = 0; });

      // 行きたい場所。触られていない間は、8の字を描いて動く
      function carrot() {
        if (goal) return goal;
        const t = kit.time * 0.42, rx = field.w / scale * 0.33, ry = field.h / scale * 0.33;
        return { x: Math.sin(t) * rx, y: Math.sin(t * 2) * ry };
      }

      function wanted() {
        const c = carrot(), dx = c.x - me.x, dy = c.y - me.y, d = Math.hypot(dx, dy), speed = d < 0.35 ? 0 : clamp(d * 1.5, 0.6, 2.7);
        return { x: dx / (d || 1) * speed, y: dy / (d || 1) * speed, speed };
      }

      // この先1秒の通り道の予想（PathForecast と同じ式）
      function forecast() {
        const want = wanted(), y = 2 * 0.6931 / 0.22, turn = want.speed > 0.1 ? wrap(Math.atan2(want.x, want.y) - me.a) : 0;
        return AHEAD.map((n) => {
          const t = n / FPS, fade = Math.exp(-y * t);
          const along = (v, goalV) => { const j = v - goalV, k = j * y; return -fade * (k / (y * y) + (j + k * t) / y) + k / (y * y) + j / y + goalV * t; };
          return { x: along(me.vx, want.x), y: along(me.vy, want.y), turn: turn * (1 - fade * (1 + y * t)) };
        });
      }

      function choose() {
        wish = forecast();
        const row = data.rowOf.get(frame), base = data.rows[row ?? picked.row], query = base.slice(0, 10);
        for (const p of wish) { const q = toLocal(me.a, p.x, p.y); query.push(q.x, q.y); }
        for (const p of wish) query.push(Math.sin(p.turn), Math.cos(p.turn));
        const stay = row === undefined ? { row: -1, cost: 1e9 } : { row, cost: costOf(data, query, row) };
        const best = search(data, query, stay);
        // 近い候補を何本か、図のために拾う
        near = [];
        for (let i = 0; i < 26; i++) { const r = Math.floor(((i * 0.6180339) % 1) * data.rows.length); near.push([costOf(data, query, r), r]); }
        near.sort((a, b) => a[0] - b[0]);
        if (best.row !== row && best.row >= 0) {
          const old = feet(frame);
          jump = { from: picked.row, to: best.row, t: 0 };
          frame = data.owner[best.row];
          const now = feet(frame);
          // 足の飛びは、ずれとして覚えて、すぐに消していく
          for (const side of ['left', 'right']) if (!locks[side]) { offsets[side].x += old[side].x - now[side].x; offsets[side].y += old[side].y - now[side].y; }
        }
        picked = best;
        kit.status(`${data.rows.length.toLocaleString()} 個の候補から選んだ動き：近さ ${best.cost.toFixed(1)}（0 に近いほど良い）${best.cost > 9 ? '。合う動きが足りず、足や向きがずれやすい' : ''}`);
      }

      function feet(at) {
        const f = data.frames[at], out = {};
        for (const side of ['left', 'right']) { const p = toWorld(me.a, f[side]); out[side] = { x: me.x + p.x, y: me.y + p.y, a: me.a + f[side].angle, lift: f[side].lift, down: f[side].down }; }
        return out;
      }

      function advance(dt) {
        clock += dt * FPS;
        while (clock >= 1) {
          clock -= 1;
          const now = data.frames[frame], after = data.frames[frame + 1];
          if (!after || data.rowOf.get(frame + 1) === undefined) { wait = 0; if (!after) break; }
          const move = toLocal(now.heading, after.x - now.x, after.y - now.y), moved = toWorld(me.a, move);
          me.x += moved.x; me.y += moved.y; me.a = wrap(me.a + after.heading - now.heading);
          me.vx = moved.x * FPS; me.vy = moved.y * FPS;
          frame++;
          // 向きのずれを、進んでいる間だけ少しずつ直す
          const want = wanted(), speed = Math.hypot(me.vx, me.vy);
          if (want.speed > 0.1 && speed > 0.3) me.a += clamp(wrap(Math.atan2(want.x, want.y) - me.a) * 0.03, -0.02, 0.02);
          if (data.rowOf.get(frame) === undefined) { choose(); wait = kit.values.every; }
        }
        const now = feet(frame);
        for (const side of ['left', 'right']) {
          const o = offsets[side], f = now[side], keep = 2 ** (-dt / 0.07);
          if (locks[side] && (!f.down || Math.hypot(f.x - locks[side].x, f.y - locks[side].y) > 0.22)) { o.x = locks[side].x - f.x; o.y = locks[side].y - f.y; locks[side] = null; }
          else if (!locks[side] && f.down && Math.hypot(o.x, o.y) < 0.12) { locks[side] = { x: f.x + o.x, y: f.y + o.y, a: f.a }; o.x = o.y = 0; }
          if (!locks[side]) { o.x *= keep; o.y *= keep; }
          shown[side] = locks[side] ? { ...locks[side], lift: 0 } : { x: f.x + o.x, y: f.y + o.y, a: f.a, lift: f.lift };
        }
      }

      const X = (x) => field.x + field.w / 2 + x * scale, Y = (y) => field.y + field.h / 2 - y * scale;
      let layout = {};

      function drawField(ctx, c) {
        ctx.save();
        ctx.beginPath(); ctx.roundRect(field.x, field.y, field.w, field.h, 10); ctx.clip();
        ctx.fillStyle = c.groundNear; ctx.fillRect(field.x, field.y, field.w, field.h);
        ctx.strokeStyle = c.groundFar; ctx.lineWidth = 1.5;
        for (let i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(X(i), field.y); ctx.lineTo(X(i), field.y + field.h); ctx.moveTo(field.x, Y(i)); ctx.lineTo(field.x + field.w, Y(i)); ctx.stroke(); }

        for (const [t, x, y, a] of trail) {
          ctx.globalAlpha = clamp(1 - (kit.time - t) / 5) * 0.4; print(ctx, c.ink, x, y, a, 1);
        }
        ctx.globalAlpha = 1;
        const path = (row, color, wide, alpha) => {
          const r = data.rows[row];
          ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.moveTo(X(me.x), Y(me.y));
          const at = data.owner[row], base = data.frames[at];
          for (let k = 3; k <= 30; k += 3) { const f = data.frames[at + k], q = toLocal(base.heading, f.x - base.x, f.y - base.y), p = toWorld(me.a, q); ctx.lineTo(X(me.x + p.x), Y(me.y + p.y)); }
          ctx.stroke(); ctx.globalAlpha = 1;
          return r;
        };
        for (const [, row] of near) path(row, c.ink, 1.5, 0.22);
        const live = data.rowOf.get(frame);
        if (live !== undefined) { path(live, F.shade(c.cloth, -0.4), 9, 0.9); path(live, '#fff', 5, 1); }
        const plan = forecast();
        ctx.fillStyle = c.hot; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        for (const p of plan) { ctx.beginPath(); ctx.arc(X(me.x + p.x), Y(me.y + p.y), 5.5, 0, 7); ctx.fill(); ctx.stroke(); }
        const note = (y, draw, words) => { draw(field.x + 24, y); kit.text(ctx, words, field.x + 44, y, { size: 13, color: '#fff', weight: 700, halo: F.shade(c.groundNear, -0.55) }); };
        const low = field.y + field.h - 16;
        note(low - 44, (x, y) => { ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); ctx.stroke(); }, '行きたい道');
        note(low - 22, (x, y) => { ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.stroke(); }, '選んだ動きが進む道');
        note(low, (x, y) => { ctx.strokeStyle = c.ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.stroke(); ctx.globalAlpha = 1; }, 'ほかの候補');

        const target = carrot(), tx = X(target.x), ty = Y(target.y);
        ctx.strokeStyle = c.hot; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(tx, ty, 13, 0, 7); ctx.stroke();
        ctx.fillStyle = c.hot; ctx.beginPath(); ctx.arc(tx, ty, 4, 0, 7); ctx.fill();
        person(ctx, c);
        ctx.restore();
      }

      function print(ctx, color, x, y, a, size) {
        ctx.save(); ctx.translate(X(x), Y(y)); ctx.rotate(a); ctx.fillStyle = color;
        ctx.beginPath(); ctx.ellipse(0, -0.045 * scale * size, 0.055 * scale * size, 0.10 * scale * size, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0.075 * scale * size, 0.042 * scale * size, 0.05 * scale * size, 0, 0, 7); ctx.fill();
        ctx.restore();
      }

      // 真上から見た人
      function person(ctx, c) {
        const boot = F.shade(c.wood, -0.12), line = F.shade(c.cloth, -0.42);
        for (const side of ['left', 'right']) if (shown[side]) { const f = shown[side]; ctx.globalAlpha = 1; print(ctx, f.lift > 0.02 ? F.shade(c.wood, 0.15) : boot, f.x, f.y, f.a, 1.15 + f.lift * 1.5); }
        const swing = clamp((data.frames[frame].left.y - data.frames[frame].right.y) * 0.8, -0.35, 0.35);
        ctx.save(); ctx.translate(X(me.x), Y(me.y)); ctx.rotate(me.a);
        const s = scale; ctx.lineWidth = 1.5; ctx.strokeStyle = line;
        for (const side of [-1, 1]) {
          ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(side * 0.24 * s, side * swing * 0.8 * s * -1 - 0.06 * s, 0.05 * s, 0, 7); ctx.fill(); ctx.stroke();
          ctx.fillStyle = c.cloth; ctx.beginPath(); ctx.ellipse(side * 0.2 * s, side * swing * 0.4 * s * -1, 0.06 * s, 0.10 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = c.cloth; ctx.beginPath(); ctx.ellipse(0, 0, 0.2 * s, 0.11 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.hair; ctx.strokeStyle = F.shade(c.hair, -0.42);
        ctx.beginPath(); ctx.ellipse(0, 0.16 * s, 0.05 * s, 0.13 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, -0.02 * s, 0.125 * s, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.skin; ctx.beginPath(); ctx.ellipse(0, -0.135 * s, 0.065 * s, 0.022 * s, 0, 0, 7); ctx.fill();
        ctx.fillStyle = c.hot; ctx.beginPath(); ctx.arc(0, 0.08 * s, 0.032 * s, 0, 7); ctx.fill();
        ctx.restore();
      }

      function drawSide(ctx, c) {
        const b = layout.side, s = (b.h - 34) / 1.72, floor = b.y + b.h - 16, speed = Math.hypot(me.vx, me.vy);
        ctx.fillStyle = c.panel; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10); ctx.fill();
        ctx.strokeStyle = c.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x + 12, floor); ctx.lineTo(b.x + b.w - 12, floor); ctx.stroke();
        const x = b.x + b.w / 2, foot = (side) => { const f = shown[side], q = toLocal(me.a, f.x - me.x, f.y - me.y); return { x: x + q.y * s, y: floor - (f.lift + F.BODY.ankle) * s, angle: f.lift * 3 }; };
        if (!shown.left) return;
        const left = foot('left'), rightFoot = foot('right'), run = clamp((speed - 1.4) / 1.4), swing = (left.x - rightFoot.x) / s;
        const reach = Math.max(Math.abs(left.x - x), Math.abs(rightFoot.x - x)) / s;
        F.draw(ctx, c, {
          scale: s, facing: 1, hip: { x, y: floor - (F.BODY.ankle + Math.sqrt(Math.max(0.745 ** 2 - (reach * 0.8) ** 2, 0.3))) * s }, lean: 0.03 + run * 0.2, hair: 0.25 + speed * 0.3,
          nearFoot: rightFoot, farFoot: left, nearArm: { upper: swing * 0.9, lower: swing * 0.9 + 0.25 + run * 1.1 }, farArm: { upper: -swing * 0.9, lower: -swing * 0.9 + 0.25 + run * 1.1 },
        });
        kit.text(ctx, '選ばれた動き', b.x + 10, b.y + 15, { size: 12.5, color: c.muted });
      }

      // 候補を「曲がる向き × 速さ」に並べた地図
      function drawCloud(ctx, c) {
        const b = layout.cloud;
        ctx.fillStyle = c.panel; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10); ctx.fill();
        const place = (row) => { const r = data.rows[row], turn = clamp(Math.atan2(r[20], r[21]) / 2.2, -1, 1), speed = Math.hypot(r[14], r[15]) / 3; return { x: b.x + b.w / 2 + turn * (b.w / 2 - 14), y: b.y + b.h - 22 - clamp(speed) * (b.h - 54) }; };
        const step = Math.max(1, Math.floor(data.rows.length / 1400));
        ctx.fillStyle = c.ink; ctx.globalAlpha = 0.3;
        for (let row = 0; row < data.rows.length; row += step) { const p = place(row); ctx.fillRect(p.x - 1, p.y - 1, 2, 2); }
        ctx.globalAlpha = 1;
        const live = data.rowOf.get(frame) ?? picked.row, p = place(live);
        if (jump && jump.t < 0.5) {
          const from = place(jump.from), to = place(jump.to);
          ctx.globalAlpha = 1 - jump.t * 2; ctx.strokeStyle = c.hot; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.fillStyle = c.cloth; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.fill(); ctx.stroke();
        kit.text(ctx, '候補の地図', b.x + 10, b.y + 15, { size: 12.5, color: c.muted });
        kit.text(ctx, '速い ↑', b.x + b.w - 10, b.y + 15, { size: 12.5, color: c.muted, align: 'right' });
        kit.text(ctx, '← 左へ', b.x + 10, b.y + b.h - 10, { size: 12.5, color: c.muted });
        kit.text(ctx, '右へ →', b.x + b.w - 10, b.y + b.h - 10, { size: 12.5, color: c.muted, align: 'right' });
      }

      function drawBars(ctx, c) {
        const b = layout.bars, minutes = AMOUNTS[kit.values.amount] / 4, mb = minutes * PER_MINUTE, full = 8 * PER_MINUTE, x = b.x + 104, room = b.w - 104 - 74;
        [['元のデータ', mb, c.cloth], ['学習した網', NETWORK_MB, c.hot]].forEach(([name, value, color], i) => {
          const y = b.y + 12 + i * 25;
          kit.text(ctx, name, b.x + 4, y, { size: 13.5 });
          ctx.fillStyle = c.line; ctx.beginPath(); ctx.roundRect(x, y - 7, room, 14, 4); ctx.fill();
          ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y - 7, Math.max(room * value / full, 4), 14, 4); ctx.fill();
          kit.text(ctx, `${value.toFixed(value < 1 ? 2 : 1)} MB`, x + room + 8, y, { size: 13.5, weight: 700 });
        });
      }

      return {
        resize(w, h) {
          const gap = 10, bars = 56;
          if (w < 560) {
            const top = Math.round((h - bars) * 0.6), half = (w - gap) / 2;
            field = { x: 0, y: 0, w, h: top };
            layout = { side: { x: 0, y: top + gap, w: half, h: h - bars - top - gap * 2 }, cloud: { x: half + gap, y: top + gap, w: half, h: h - bars - top - gap * 2 }, bars: { x: 0, y: h - bars + 4, w } };
          } else {
            const column = Math.round(w * 0.3), inner = h - bars - gap, half = (inner - gap) / 2;
            field = { x: column + gap, y: 0, w: w - column - gap, h: inner }; // 右上は「止める」のボタンが重なるので、広場を右に置く
            layout = { side: { x: 0, y: 0, w: column, h: half }, cloud: { x: 0, y: half + gap, w: column, h: half }, bars: { x: 0, y: h - bars + 6, w } };
          }
          scale = Math.min(field.w / 4.4, field.h / 3.4);
        },
        step(dt) {
          wait -= dt;
          if (wait <= 0) { choose(); wait = kit.values.every; }
          advance(dt);
          if (jump) jump.t += dt;
          for (const side of ['left', 'right']) if (locks[side] && !locks[side].marked) { locks[side].marked = true; trail.push([kit.time, locks[side].x, locks[side].y, locks[side].a]); }
          trail = trail.filter(([t]) => kit.time - t < 5);
          if (goal && !held && Math.hypot(goal.x - me.x, goal.y - me.y) < 0.5) { goal.rest = (goal.rest || 0) + dt; if (goal.rest > 2.5) goal = null; }
        },
        draw(ctx) { drawField(ctx, kit.colors); drawSide(ctx, kit.colors); drawCloud(ctx, kit.colors); drawBars(ctx, kit.colors); },
        down(p) { held = true; this.move(p); },
        move(p) { goal = { x: clamp((p.x - field.x - field.w / 2) / scale, -field.w / scale / 2 + 0.3, field.w / scale / 2 - 0.3), y: clamp(-(p.y - field.y - field.h / 2) / scale, -field.h / scale / 2 + 0.3, field.h / scale / 2 - 0.3) }; },
        up() { held = false; },
      };
    },
  });
}
