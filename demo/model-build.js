// 関節を曲げたときの潰れ方を、補助骨のあり・なしで見比べる図。
// 計算はゲームと同じ「骨の重みで頂点を混ぜる」方式。左右の違いは、骨と重みと形だけにある。
// 手足は x の向きへ伸びる管として作り、関節で z 軸の周りに曲げる。単位は m。
(() => {
  const { clamp, lerp } = DemoKit;
  const { add, sub, mul, unit, rotate, parseColor } = Sway;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const bell = (x, width) => Math.exp(-((x / width) ** 2));
  const turnZ = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
  const turnX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
  const ROWS = 60, COLUMNS = 32;

  /** [位置, 値] を滑らかにつなぐ */
  const curve = (keys) => (x) => {
    for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], smooth(keys[i - 1][0], keys[i][0], x));
    return keys.at(-1)[1];
  };

  // sign は曲がる向き。1 なら上（+y）へ、-1 なら下へ折れる。内側は曲がる向きの側
  const PARTS = {
    forearm: {
      label: '前腕をひねる', max: 150, twist: true, start: 0, joint: 0.24, end: 0.24, sign: 1, tilt: -0.12,
      radius: curve([[0, 0.041], [0.06, 0.044], [0.24, 0.027]]), color: 'cloth', stripe: true, tip: 'hand',
      camera: { yaw: 0.2, pitch: 0.18, distance: 1.02, target: [0.2, -0.02, 0] }, measure: 'いちばん細い所の太さ',
    },
    elbow: {
      label: '肘を曲げる', max: 145, start: -0.02, joint: 0.26, end: 0.49, sign: 1, tilt: -0.55, blend: 0.05, push: 0.005,
      radius: curve([[-0.02, 0.05], [0.13, 0.049], [0.26, 0.04], [0.32, 0.044], [0.49, 0.027]]), color: 'skin', tip: 'hand',
      camera: { yaw: 0.3, pitch: 0.1, distance: 0.84, target: [0.185, -0.085, 0] }, measure: '肘の先の出っ張り',
    },
    knee: {
      label: '膝を曲げる', max: 140, start: -0.06, joint: 0.34, end: 0.7, sign: -1, tilt: 0.42, blend: 0.07, push: 0.008,
      radius: curve([[-0.06, 0.088], [0.12, 0.08], [0.34, 0.055], [0.45, 0.06], [0.7, 0.036]]), color: 'skin', tip: 'shoe',
      camera: { yaw: 0.34, pitch: 0.08, distance: 1.36, target: [0.24, 0.045, 0] }, measure: '膝の皿の出っ張り',
    },
    shoulder: {
      label: '腕を下ろす', max: 82, start: -0.07, joint: 0, end: 0.26, sign: -1, tilt: -0.02, blend: 0.06, push: 0.006,
      radius: curve([[-0.07, 0.05], [0, 0.056], [0.1, 0.048], [0.26, 0.039]]), color: 'skin', tip: 'forearm', body: true,
      camera: { yaw: 0.16, pitch: 0.06, distance: 1.02, target: [0.105, -0.055, 0] }, measure: '肩の丸み',
    },
  };

  /** 骨は { p: 位置, q: 向き, rest: 元の位置 }。元の向きは全部そろえてある */
  const move = (bone, point) => add(bone.p, rotate(bone.q, sub(point, bone.rest)));

  function twistBones(part, angle, helpers) {
    const count = helpers ? 2 : 0;
    return Array.from({ length: count + 2 }, (_, i) => {
      const share = i / (count + 1), at = [part.joint * share, 0, 0];
      return { p: at, rest: at, q: turnX(angle * share), isHelper: i > 0 && i <= count };
    });
  }

  function skinTwist(part, bones, point) {
    const place = clamp(point[0] / part.joint) * (bones.length - 1), first = Math.min(bones.length - 2, Math.floor(place));
    return add(mul(move(bones[first], point), 1 - place + first), mul(move(bones[first + 1], point), place - first));
  }

  function bendBones(part, angle, helpers) {
    const joint = [part.joint, 0, 0], bend = angle * part.sign;
    const bones = [{ p: [part.start, 0, 0], rest: [part.start, 0, 0], q: turnZ(0) }, { p: joint, rest: joint, q: turnZ(bend) }];
    if (!helpers) return bones;
    // 半分だけ曲がる骨と、その外側の先を押し出す骨
    const half = turnZ(bend / 2), outward = rotate(half, [0, -part.sign, 0]);
    const push = part.push * smooth(0.6, 2.4, angle);
    const tip = [part.joint, -part.sign * part.radius(part.joint) * 0.7, 0];
    bones.push({ p: joint, rest: joint, q: half, isHelper: true });
    bones.push({ p: add(add(joint, rotate(half, sub(tip, joint))), mul(outward, push)), rest: tip, q: half, isHelper: true });
    return bones;
  }

  function skinBend(part, bones, point, side) {
    const t = (point[0] - part.joint) / part.blend;
    const w = smooth(-1, 1, t), plain = add(mul(move(bones[0], point), 1 - w), mul(move(bones[1], point), w));
    if (bones.length === 2) return plain;
    const middle = smooth(1.35, 0, Math.abs(t)), limb = move(bones[t < 0 ? 0 : 1], point);
    const outer = middle * smooth(-0.1, 0.9, -side * part.sign);
    const kept = add(add(mul(limb, 1 - middle), mul(move(bones[2], point), middle - outer)), mul(move(bones[3], point), outer));
    // 折れる内側は体の骨だけに任せる。補助骨で支えると、しわになるはずの所が四角くへこむ
    return Sway.mix(plain, kept, smooth(-0.95, 0.2, -side * part.sign));
  }

  /** しわの形。向かい合う肉が触れる面で止め、潰れた分を横へ逃がす */
  function crease(part, point, isUpper, angle) {
    const amount = smooth(0.9, 2.1, angle);
    if (!amount) return point;
    const half = angle * part.sign / 2, local = rotate(turnZ(-half), sub(point, [part.joint, 0, 0]));
    // local.x の正負で、上の骨側と下の骨側に分かれる。触れる面は local.x = 0
    const over = isUpper ? local[0] : -local[0];
    if (local[1] * part.sign <= 0) return point;
    // 触れる面に近づくほど、なめらかに詰まる。角を付けて止めると、しわの線がぎざぎざになる
    const softness = 0.007, kept = -softness * Math.log1p(Math.exp(-over / softness));
    local[0] = (isUpper ? 1 : -1) * lerp(over, kept, amount);
    local[2] *= 1 + 0.16 * amount * smooth(-0.03, 0.02, over);
    return add([part.joint, 0, 0], rotate(turnZ(half), local));
  }

  function buildLimb(part, angle, helpers, folds) {
    const bones = part.twist ? twistBones(part, angle, helpers) : bendBones(part, angle, helpers);
    let thin = 1, tip = 0;
    const grid = Array.from({ length: ROWS }, (_, r) => {
      const x = lerp(part.start, part.end, r / (ROWS - 1)), radius = part.radius(x);
      return Array.from({ length: COLUMNS }, (_, c) => {
        const a = c / COLUMNS * Math.PI * 2, side = Math.sin(a), depth = Math.cos(a);
        const muscle = folds && !part.twist ? 0.006 * smooth(0.6, 2.2, angle) * bell(x - part.joint + 0.12, 0.05) * Math.max(0, side * part.sign) : 0;
        const point = [x, side * (radius + muscle), depth * radius * (part.twist ? 0.94 : 0.97)];
        if (part.twist) {
          const out = skinTwist(part, bones, point);
          thin = Math.min(thin, Math.hypot(out[1], out[2]) / Math.hypot(point[1], point[2]));
          return out;
        }
        const out = skinBend(part, bones, point, side);
        return folds ? crease(part, out, x < part.joint, angle) : out;
      });
    });
    if (!part.twist) {
      const half = turnZ(angle * part.sign / 2), outward = rotate(half, [0, -part.sign, 0]);
      for (const row of grid) for (const p of row) tip = Math.max(tip, (p[0] - part.joint) * outward[0] + p[1] * outward[1]);
      thin = tip / part.radius(part.joint);
    }
    const mesh = Sway.surface(ROWS, COLUMNS, (r, c) => grid[r][c], { uv: (_, __, c) => [-1, Math.abs(2 * c / COLUMNS - 1)] });
    // 曲がる向きと反対側の輪郭。左の図に、補助骨があるときの線を点線で重ねる
    const outer = part.sign > 0 ? COLUMNS * 3 / 4 : COLUMNS / 4;
    const lines = part.twist
      ? [1, -1].map((side) => grid.map((_, r) => { const x = lerp(part.start, part.end, r / (ROWS - 1)); return [x, side * part.radius(x), 0]; }))
      : [grid.map((row) => row[outer])];
    return { mesh, bones, ratio: thin, lines };
  }

  // ---- 先に付く部品（手、靴、前腕、胴） ----
  const round = (rx, ry, rz, shape = (p) => p) => Sway.surface(16, 22, (r, c) => {
    const a = r / 15 * Math.PI, b = c / 22 * Math.PI * 2;
    return shape([-Math.cos(a) * rx, Math.sin(a) * Math.sin(b) * ry, Math.sin(a) * Math.cos(b) * rz]);
  });
  const finger = (length, radius) => Sway.surface(14, 12, (r, c) => {
    const a = c / 12 * Math.PI * 2, t = r / 13, x = t * length;
    const size = radius * (1 - 0.18 * t) * Math.sqrt(Math.max(1e-4, 1 - Math.max(0, (x - length + radius) / radius) ** 2)) * (r === 0 ? 0.01 : 1);
    return [x, Math.sin(a) * size - 0.10 * length * t * t, Math.cos(a) * size];
  });
  const TIPS = {
    // 手のひらは -y を向く
    hand: () => [
      [round(0.05, 0.0155, 0.036, ([x, y, z]) => [x + 0.04, y, z * (0.82 + 2.6 * Math.max(0, x) )]), [0, 0, 0], 0, 0],
      ...[[0.066, 0.028, 0.11], [0.074, 0.0095, 0.04], [0.07, -0.0085, -0.03], [0.056, -0.0255, -0.1]].map(([l, z, a]) => [finger(l, 0.0083), [0.078, 0.001, z], -a, 0.16]),
      [finger(0.058, 0.0095), [0.022, -0.004, 0.026], -0.75, 0.2],
    ],
    shoe: () => [
      [round(0.05, 0.047, 0.045, ([x, y, z]) => [x + 0.03, y, z]), [0, 0, 0], 0, 0],
      [round(0.043, 0.115, 0.043, ([x, y, z]) => [x * (y > 0 ? 1 - y * 3.2 : 1) + 0.052 + Math.max(0, y) * 0.16, y + 0.055, z * (1 + 0.1 * Math.sin(y * 20))]), [0, 0, 0], 0, 0],
    ],
    forearm: () => [
      [Sway.surface(20, 24, (r, c) => {
        const x = r / 19 * 0.235, a = c / 24 * Math.PI * 2, size = lerp(0.04, 0.026, smooth(0.03, 0.235, x)) + 0.003 * bell(x - 0.06, 0.05);
        return [x, Math.sin(a) * size, Math.cos(a) * size];
      }), [-0.004, 0, 0], 0, 0],
      ...TIPS.hand().map(([mesh, at, spread, curl]) => [mesh, add(at, [0.225, 0, 0]), spread, curl]),
    ],
  };
  const torso = () => {
    // 高さ、横幅、奥行き。肩の付け根まで広がり、首で細くなる
    const rows = [[-0.34, 0.118, 0.085], [-0.24, 0.112, 0.08], [-0.13, 0.13, 0.092], [-0.06, 0.142, 0.092], [-0.01, 0.146, 0.08], [0.028, 0.136, 0.064], [0.048, 0.1, 0.054], [0.064, 0.062, 0.047], [0.085, 0.043, 0.042], [0.13, 0.038, 0.039], [0.2, 0.038, 0.039]];
    const shape = (from, to, grow) => Sway.surface(28, 36, (r, c) => {
      const s = lerp(from, to, r / 27), i = Math.min(rows.length - 2, Math.floor(s)), k = s - i, a = -c / 36 * Math.PI * 2;
      const [y, w, d] = [0, 1, 2].map((n) => lerp(rows[i][n], rows[i + 1][n], k));
      return [Math.sin(a) * (w + grow), y, Math.cos(a) * (d + grow)];
    });
    return { shirt: shape(0, 6.6, 0.004), skin: shape(5, 10, 0) };
  };

  DemoKit.mount('model-build', {
    label: '腕や脚の関節を曲げ、補助骨がないときとあるときの形を並べて見比べる図',
    height: (w) => (w < 560 ? 500 : Math.min(400, w * 0.52)),
    controls: [
      { id: 'part', type: 'choice', label: '場所', value: 'forearm', options: Object.entries(PARTS).map(([key, part]) => [key, part.label]) },
      { id: 'bend', type: 'range', label: '曲げる量', min: 0, max: 100, step: 1, value: 100, unit: '%' },
      { id: 'folds', type: 'toggle', label: 'しわの形も足す', value: true },
      { id: 'bones', type: 'toggle', label: '骨を見る', value: true },
    ],
    create(kit) {
      const toon = new Sway.Toon();
      const tips = Object.fromEntries(Object.entries(TIPS).map(([key, make]) => [key, make().map(([mesh, ...rest]) => [toon.upload(mesh), ...rest])]));
      const body = Object.fromEntries(Object.entries(torso()).map(([key, mesh]) => [key, toon.upload(mesh)]));
      const meshes = [null, null];
      let colors;
      const recolor = () => { colors = Object.fromEntries(['skin', 'cloth', 'wood'].map((key) => [key, parseColor(kit.colors[key])])); };
      recolor();

      const join = (a, b) => ({ p: add(a.p, rotate(a.q, b.p)), q: quat(a.q, b.q) });
      const quat = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
        aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];

      const drawTip = (part, last, base) => {
        const end = { p: move(last, [part.end, 0, 0]), q: last.q };
        for (const [mesh, at, spread, curl] of tips[part.tip]) {
          const pose = join(base, join(end, { p: at, q: quat([0, Math.sin(spread / 2), 0, Math.cos(spread / 2)], turnZ(-curl)) }));
          toon.draw(mesh, part.tip === 'shoe' ? colors.wood : colors.skin, pose, { outline: 0.0045 });
        }
      };

      const dot = (ctx, p, radius, fill) => {
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = kit.colors.page; ctx.stroke();
      };
      const drawBones = (ctx, part, limb, base) => {
        const at = (p) => toon.project(add(base.p, rotate(base.q, p)));
        const last = limb.bones[part.twist ? limb.bones.length - 1 : 1];
        const line = [at([part.start, 0, 0]), at(last.p), at(move(last, [part.end + 0.06, 0, 0]))];
        for (const [width, color] of [[6, kit.colors.page], [3, kit.colors.ink]]) {
          ctx.beginPath(); line.forEach((p) => ctx.lineTo(p.x, p.y));
          ctx.lineWidth = width; ctx.strokeStyle = color; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke();
        }
        limb.bones.filter((bone) => !bone.isHelper).forEach((bone) => dot(ctx, at(bone.p), 5, kit.colors.ink));
        limb.bones.filter((bone) => bone.isHelper).forEach((bone) => dot(ctx, at(bone.p), 7, kit.colors.hot));
      };

      const drawContour = (ctx, points, base) => {
        ctx.beginPath();
        points.forEach((p) => { const at = toon.project(add(base.p, rotate(base.q, p))); ctx.lineTo(at.x, at.y); });
        ctx.setLineDash([7, 5]); ctx.lineWidth = 2.5; ctx.lineCap = 'butt'; ctx.strokeStyle = kit.colors.hot; ctx.stroke(); ctx.setLineDash([]);
      };

      const view = (ctx, box, index, part, angle, limbs) => {
        const hasHelpers = index === 1, limb = limbs[index];
        meshes[index] = toon.upload(Object.assign(limb.mesh, { vertexBuffer: meshes[index]?.vertexBuffer, indexBuffer: meshes[index]?.indexBuffer }));
        const base = { p: part.body ? [0.158, -0.012, 0] : [0, 0, 0], q: turnZ(part.tilt) };
        ctx.save();
        ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
        ctx.translate(0, box.y);
        // 横に広い枠では、前腕を大きく映す
        const isWide = part.twist && box.w > box.h * 1.2;
        toon.begin(box.w, box.h, isWide ? { ...part.camera, distance: part.camera.distance * 0.74 } : part.camera, box.x);
        if (part.body) { toon.draw(body.skin, colors.skin, null, { outline: 0.0045 }); toon.draw(body.shirt, colors.cloth, null, { outline: 0.0045 }); }
        toon.draw(meshes[index], colors[part.color], base, { outline: 0.0045, stripe: part.stripe ? 0.46 : 0 });
        drawTip(part, limb.bones[part.twist ? limb.bones.length - 1 : 1], base);
        toon.end(ctx);
        if (!hasHelpers) for (const line of limbs[1].lines) drawContour(ctx, line, base);
        if (kit.values.bones) drawBones(ctx, part, limb, base);
        ctx.restore();
        const percent = Math.round(limb.ratio * 100);
        const color = hasHelpers ? kit.colors.accent : kit.colors.ink;
        ctx.beginPath(); ctx.roundRect(box.x + 10, box.y + 10, 158, 36, 8); ctx.fillStyle = kit.colors.page; ctx.fill();
        kit.text(ctx, hasHelpers ? '補助骨あり' : '体の骨だけ', box.x + 22, box.y + 29, { size: 15, weight: 700 });
        kit.text(ctx, `${percent}%`, box.x + 158, box.y + 29, { size: 20, weight: 700, align: 'right', color });
        return percent;
      };

      return {
        recolor,
        draw(ctx, w, h) {
          const part = PARTS[kit.values.part], angle = part.max * kit.values.bend / 100 * Math.PI / 180, isTall = w < 560;
          const boxes = isTall ? [{ x: 0, y: 0, w, h: h / 2 }, { x: 0, y: h / 2, w, h: h / 2 }] : [{ x: 0, y: 0, w: w / 2, h }, { x: w / 2, y: 0, w: w / 2, h }];
          const limbs = [buildLimb(part, angle, false, false), buildLimb(part, angle, true, kit.values.folds)];
          const [without, withHelpers] = boxes.map((box, i) => view(ctx, box, i, part, angle, limbs));
          ctx.beginPath();
          if (isTall) { ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); } else { ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); }
          ctx.lineWidth = 1; ctx.strokeStyle = kit.colors.line; ctx.stroke();
          kit.status(`${Math.round(part.max * kit.values.bend / 100)}度。${part.measure}は、体の骨だけだと元の${without}%、補助骨があると${withHelpers}%です。`);
        },
      };
    },
  });
})();
