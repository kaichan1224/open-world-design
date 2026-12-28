// 図: 壊す → 離れる → 戻る。離れている間に残るのは、数十バイトの記録だけ。計算は destruction-core.js
{
  const { Shape, Structure, Scene, mix, backdrop, stageHeight } = Rubble;
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure, { rect } = Shape;
  const VIEW = 11.6; // 横に見える長さ（m）
  const BORDER = 13.4, NEAR = 8.4, FAR = 21; // セルの境界、壊すときに立つ所、離れた所（図のために縮めた距離）
  const REPAIR_DAYS = 3;
  const RULES = { never: '直さない', away: '離れたら直す', days: `${REPAIR_DAYS}日たったら直す` };

  const PARTS = (() => {
    const stone = { material: 'stone', style: 'brick', size: 0.66 }, parts = [];
    for (const z of [0, 2.05]) {
      const holes = z ? [] : [[0.9, 1, 1.7, 1.9], [2.3, 0, 3.1, 1.9]], xs = [0, ...holes.flatMap((o) => [o[0], o[2]]), 4.6];
      for (let i = 0; i < xs.length - 1; i++) {
        const hole = i % 2 ? holes[(i - 1) / 2] : null, base = { ...stone, z, depth: 0.35 };
        if (!hole) { parts.push({ poly: rect(xs[i], 0, xs[i + 1], 2.5), ...base }); continue; }
        if (hole[1] > 0) parts.push({ poly: rect(hole[0], 0, hole[2], hole[1]), ...base });
        parts.push({ poly: rect(hole[0], hole[3], hole[2], 2.5), ...base });
      }
    }
    for (const x of [0, 4.2]) parts.push({ poly: rect(x, 0, x + 0.4, 2.5), ...stone, z: 0.35, depth: 1.7, slices: 2 });
    for (let i = 0; i < 6; i++) parts.push({ poly: rect(-0.3 + i * 0.87, 2.5, -0.3 + (i + 1) * 0.87, 2.8), material: 'wood', tint: '#b8503a', style: 'whole', z: -0.2, depth: 2.8, slices: 3 });
    for (const i of [0, 2, 4]) parts.push({ poly: rect(0.1 + i * 0.95, 2.8, 0.75 + i * 0.95, 3.3), ...stone, style: 'whole', z: -0.2, depth: 0.45 });
    return parts;
  })();
  const newHouse = () => new Structure(PARTS, { seed: 4, isAnchor: (c) => c.box.y0 < 0.02 });

  // C# の BrokenCodec と StructureSnapshot と同じ決まり。番号の並びとビット列の短いほうを使う
  const encodedBytes = (flags) => {
    const broken = flags.filter(Boolean).length, bits = Math.ceil(flags.length / 8);
    if (!broken) return { size: 1, form: '印1つ' };
    return broken * 2 + 2 < bits ? { size: 3 + broken * 2, form: '番号の並び' } : { size: 1 + bits, form: 'ビット列' };
  };
  const capture = (s, day) => {
    const chunks = s.chunks.map((c) => c.health <= 0 || !!c.owner);
    const bonds = s.bonds.map((b) => b.health <= 0 && !chunks[b.a] && !chunks[b.b]);
    const a = encodedBytes(chunks), b = encodedBytes(bonds);
    return { day, chunks, bonds, bytes: 14 + a.size + b.size, chunkForm: a.form, bondForm: b.form };
  };
  const restore = (record) => {
    const s = newHouse();
    record.chunks.forEach((isGone, i) => { if (isGone) s.remove(i); });
    record.bonds.forEach((isCut, i) => { if (isCut) s.bonds[i].health = 0; });
    for (const island of s.label()) if (!island.isGrounded) island.chunks.forEach((i) => s.remove(i));
    s.isDirty = false; // 崩れる計算は始めない。壊れた後の形が、いきなりできあがる
    return s;
  };

  let area = null; // 建物の画面上の範囲。指で撃てる場所を調べるのに使う
  DemoKit.mount('destruction-world', {
    label: '人が石の家を壊し、離れ、戻ってくる図。離れている間、家は小さな記録だけになり、戻ると壊れた形で現れる',
    height: stageHeight,
    controls: [
      { id: 'shoot', type: 'button', label: '壊す' },
      { id: 'leave', type: 'button', label: '離れる・戻る' },
      { id: 'rule', type: 'choice', label: '直り方', value: 'never', options: Object.entries(RULES) },
      { id: 'days', type: 'range', label: '離れている日数', min: 1, max: 5, step: 1, value: 1, unit: '日' },
      { id: 'reset', type: 'button', label: '最初から' },
    ],
    grab: (x, y) => !!area && x > area.x0 && x < area.x1 && y > area.y0 && y < area.y1,
    create(kit) {
      let scene, record, walker, balls, plan, note, isAuto = true, clock, leftDay, phase = 0;
      const day = () => Math.floor(clock + 0.01); // clock は端数つきの日付
      const make = (structure) => { scene = structure && new Scene(structure, { popSize: 5, restSeconds: 5 }); if (scene) frame(kit.width, kit.height); };
      const reset = () => {
        record = null; walker = { x: NEAR, goal: NEAR, speed: 0, face: -1 }; balls = []; plan = { step: 0, time: 0 };
        note = '家のあるセルを読み込んでいる'; clock = leftDay = 1; make(newHouse());
      };
      const cameraX = () => { const t = clamp((walker.x - NEAR) / (FAR - NEAR)); return lerp(-0.9, FAR - VIEW * 0.62, t * t * (3 - 2 * t)); };
      const scaleOf = (w, h) => Math.min(w / VIEW, h / 6.3);
      const frame = (w, h) => { if (!w || !scene) return; const k = scaleOf(w, h); scene.view((w - VIEW * k) / 2 - cameraX() * k, h - floorSpace(h, k), k); };
      const floorSpace = (h, k) => Math.max(1.1 * k, 62);
      const isLoaded = () => scene !== null;
      const shoot = (target) => {
        if (!isLoaded() || walker.x > BORDER - 1) return;
        walker.face = -1;
        const from = [walker.x - 0.5, 1.4], d = Math.hypot(target[0] - from[0], target[1] - from[1]);
        balls.push({ from, target, time: 0, duration: 0.08 + d / 30 });
      };
      const cross = () => {
        const isOut = walker.x > BORDER;
        if (isOut && isLoaded()) {
          record = scene.structure.standing < scene.structure.chunks.length || scene.structure.cutBonds ? capture(scene.structure, day()) : null;
          scene = null; leftDay = day();
          note = record ? `セルを外した。残したのは記録 ${record.bytes} バイトだけ` : 'セルを外した。壊れていないので記録は 0 バイト';
        } else if (!isOut && !isLoaded()) {
          const { rule } = kit.values, isDue = record && (rule === 'away' || (rule === 'days' && day() - record.day >= REPAIR_DAYS));
          note = !record ? '読み込んだ。記録が無いので元の形' : isDue ? `読み込んだ。「${RULES[rule]}」なので記録を捨てて元の形` : '読み込んだ。記録を重ねて、壊れた形から始める';
          if (isDue) record = null;
          make(record ? restore(record) : newHouse());
        }
      };
      /** 触られるまでは、壊す → 離れる → 戻る を自分で見せる */
      const auto = (dt) => {
        if (!isAuto) return;
        plan.time -= dt;
        if (plan.time > 0) return;
        const shots = [[4.3, 0.8], [3.7, 0.7], [3.6, 1.5], [4.4, 1.5]];
        if (plan.step < shots.length) { shoot(shots[plan.step]); plan = { step: plan.step + 1, time: 0.75 }; }
        else if (plan.step === 4) { plan = { step: 5, time: 3.4 }; }
        else if (plan.step === 5) { walker.goal = FAR; plan = { step: 6, time: 6 }; }
        else if (plan.step === 6) { walker.goal = NEAR; plan = { step: 7, time: 8.5 }; }
        else reset();
      };
      const report = () => {
        if (!isLoaded()) { kit.status(`${day()}日目。家のセルは読み込んでいない: 部品 0、破片 0。記録 ${record ? record.bytes : 0} バイト${record ? `（無くなった部品は${record.chunkForm}、切れたつながりは${record.bondForm}）` : ''}`); return; }
        const s = scene.structure;
        kit.status(`${day()}日目。家のセルを読み込み中: 残った部品 ${s.standing} / ${s.chunks.length}、破片 ${scene.bodies.length}。いま記録すると ${capture(s, day()).bytes} バイト`);
      };
      reset();
      kit.on('shoot', () => { isAuto = false; const s = scene?.structure; if (!s) return; const left = s.chunks.filter((c) => c.health > 0 && !c.owner && c.z0 < 0.3 && c.y < 1.9); const c = left.sort((a, b) => b.x - a.x)[Math.min(6, left.length - 1)]; if (c) shoot([c.x, c.y]); });
      kit.on('leave', () => { isAuto = false; walker.goal = walker.goal === NEAR ? FAR : NEAR; });
      kit.on('reset', () => { isAuto = false; reset(); });
      let said = 0;
      return {
        resize: frame,
        step(dt) {
          auto(dt);
          const gap = walker.goal - walker.x, want = clamp(Math.abs(gap) * 3, 0, 5.2) * Math.sign(gap);
          walker.speed = lerp(walker.speed, want, 1 - Math.exp(-8 * dt)); walker.x += walker.speed * dt;
          if (Math.abs(walker.speed) > 0.2) walker.face = Math.sign(walker.speed);
          phase = (phase + Math.abs(walker.speed) * dt / 2.6) % 1;
          cross();
          if (!isLoaded() && walker.x > FAR - 1) clock = Math.min(leftDay + kit.values.days, clock + dt * kit.values.days * 0.8);
          for (const ball of balls) if ((ball.time += dt) >= ball.duration && scene) scene.hit(ball.target[0], ball.target[1], 0.2, 0.95, 3600, [-1, 0]);
          balls = balls.filter((ball) => ball.time < ball.duration);
          if (scene) { frame(kit.width, kit.height); scene.step(dt); }
          if ((said -= dt) <= 0) { said = 0.3; report(); }
        },
        down(p) {
          if (!scene) return;
          isAuto = false;
          const hit = scene.pick(p.x, p.y);
          if (hit) shoot([hit.x, hit.y]);
        },
        draw(ctx, w, h) {
          const c = kit.colors, k = scaleOf(w, h), floor = h - floorSpace(h, k), left = (w - VIEW * k) / 2 - cameraX() * k, at = (x) => left + x * k;
          const [sx, sy] = scene ? scene.shakeOffset() : [0, 0];
          ctx.save(); ctx.translate(sx, sy);
          backdrop(ctx, w, h, floor - 0.95 * k, c);
          drawCell(ctx, c, at, floor, k, w, isLoaded());
          drawTrees(ctx, c, at, floor, k);
          if (scene) { scene.draw(ctx, c); area = { x0: at(-0.4), x1: at(6.2), y0: floor - 4 * k, y1: floor }; } else area = null;
          drawWalker(ctx, c, at(walker.x), floor + 0.12 * k, k, walker, phase);
          for (const ball of balls) {
            const t = clamp(ball.time / ball.duration), x = at(lerp(ball.from[0], ball.target[0], t)), y = floor - lerp(ball.from[1], ball.target[1], t) * k - Math.sin(t * Math.PI) * 0.3 * k;
            ctx.fillStyle = '#2a2430'; ctx.beginPath(); ctx.arc(x, y, Math.max(4, k * 0.13), 0, 7); ctx.fill();
          }
          ctx.restore();
          drawMap(ctx, kit, w, h, walker, scene, record);
          drawRecord(ctx, kit, w, h, scene, record, note);
        },
      };
    },
  });

  function drawCell(ctx, c, at, floor, k, w, isLoaded) {
    const x = at(BORDER);
    if (x > -20 && x < w + 20) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]); ctx.beginPath(); ctx.moveTo(x, floor + 0.5 * k); ctx.lineTo(x + 1.3 * k, floor - 0.75 * k); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = c.wood; ctx.strokeStyle = '#2a2430'; ctx.lineWidth = 1.5; ctx.fillRect(x + 0.2 * k, floor - 1.15 * k, 0.09 * k, 1.1 * k); ctx.strokeRect(x + 0.2 * k, floor - 1.15 * k, 0.09 * k, 1.1 * k);
      const width = Math.max(1.5 * k, 74), height = Math.max(0.42 * k, 20);
      ctx.fillStyle = mix(c.wood, '#ffffff', 0.25); ctx.fillRect(x + 0.245 * k - width / 2, floor - 1.15 * k - height, width, height); ctx.strokeRect(x + 0.245 * k - width / 2, floor - 1.15 * k - height, width, height);
      ctx.fillStyle = '#2a1c12'; ctx.font = `700 ${Math.max(11, Math.min(0.2 * k, 14))}px "Noto Sans JP", "Hiragino Sans", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('セルの境界', x + 0.245 * k, floor - 1.15 * k - height / 2);
    }
  }

  function drawTrees(ctx, c, at, floor, k) {
    for (const [x, s] of [[7.4, 0.8], [15.6, 1.1], [17.4, 0.85], [19.6, 1.25], [22.4, 1]]) {
      const px = at(x), y = floor - 0.7 * k;
      ctx.fillStyle = mix(c.wood, '#1d2440', 0.25); ctx.fillRect(px - 0.08 * k * s, y - 0.9 * k * s, 0.16 * k * s, 0.9 * k * s);
      for (const [dx, dy, r, light] of [[-0.3, 1.2, 0.5, 0], [0.32, 1.25, 0.48, 0], [0, 1.6, 0.6, 0.1]]) { ctx.fillStyle = mix(c.grass, light ? '#ffffff' : '#0b2a2a', light || 0.22); ctx.beginPath(); ctx.arc(px + dx * k * s, y - dy * k * s, r * k * s, 0, 7); ctx.fill(); }
    }
  }

  function drawWalker(ctx, c, x, floor, k, walker, phase) {
    const s = k * 1.05, pace = clamp(Math.abs(walker.speed) / 5.2), face = walker.face;
    ctx.fillStyle = 'rgba(20,24,40,.25)'; ctx.beginPath(); ctx.ellipse(x, floor, 0.32 * s, 0.07 * s, 0, 0, 7); ctx.fill();
    const g = F.gait(phase, { stride: 1.1 * pace, lift: 0.26 * pace, stance: 0.42 });
    const foot = (q, stand) => ({ x: x + face * lerp(stand, q.x, clamp(pace * 3)) * s, y: floor - (0.08 + q.y * clamp(pace * 3)) * s, angle: q.angle * clamp(pace * 3) });
    const swing = (q) => { const a = -q.x * 1.1 * pace; return { upper: a, lower: a + lerp(0.15, 1.3, pace) }; };
    F.draw(ctx, c, { scale: s, facing: face, hip: { x, y: floor - (F.hipHeight - 0.08 * pace) * s }, lean: 0.16 * pace, hair: 0.2 + pace * 0.7, nearFoot: foot(g.near, 0.1), farFoot: foot(g.far, -0.12), nearArm: swing(g.near), farArm: swing(g.far) });
  }

  /** 下の帯: 上から見た位置。家のセルは、読み込んでいる間だけ明るい */
  function drawMap(ctx, kit, w, h, walker, scene, record) {
    const c = kit.colors, x0 = 14, x1 = w - 14, y = h - 26, at = (x) => lerp(x0, x1, clamp((x + 1) / (FAR + 2.5))), border = at(BORDER), size = w < 500 ? 11 : 12.5;
    ctx.fillStyle = c.panel; ctx.globalAlpha = 0.92; ctx.fillRect(x0, y - 11, x1 - x0, 30); ctx.globalAlpha = 1;
    ctx.fillStyle = scene ? '#ffd27a' : mix(c.muted, c.panel, 0.7); ctx.fillRect(x0, y - 11, border - x0, 30);
    ctx.strokeStyle = c.ink; ctx.lineWidth = 1.2; ctx.strokeRect(x0, y - 11, x1 - x0, 30); ctx.beginPath(); ctx.moveTo(border, y - 11); ctx.lineTo(border, y + 19); ctx.stroke();
    const dark = '#22304a';
    ctx.fillStyle = scene ? '#8a8f9c' : 'rgba(0,0,0,0)'; ctx.strokeStyle = scene ? dark : c.ink; ctx.setLineDash(scene ? [] : [3, 3]); ctx.beginPath(); ctx.rect(at(0.4), y - 5, at(4.4) - at(0.4), 18); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    if (w >= 420 || !scene) kit.text(ctx, scene ? '家のセル（読み込み中）' : '家のセル（外してある）', at(5), y + 4, { size, color: scene ? dark : c.ink });
    if (w >= 560) kit.text(ctx, 'となりのセル', border + 10, y + 4, { size, color: c.ink });
    ctx.fillStyle = c.hot; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(at(walker.x), y - 12, 6.5, 0, 7); ctx.fill(); ctx.stroke();
  }

  /** 右上: 記録の中身。1ますが部品1個で、赤いますが「無い」 */
  function drawRecord(ctx, kit, w, h, scene, record, note) {
    const isNarrow = w < 560, size = isNarrow ? 12.5 : 15, c = kit.colors;
    kit.text(ctx, note, 14, 22, { size: isNarrow ? 12 : size, weight: 700, color: '#fff', halo: 'rgba(24,28,44,.78)' });
    const flags = scene ? scene.structure.chunks.map((q) => q.health <= 0 || !!q.owner) : record?.chunks;
    if (!flags) return;
    const cell = isNarrow ? 3 : 6, columns = 32, x = w - columns * cell - 20, y = 62, rows = Math.ceil(flags.length / columns);
    ctx.fillStyle = c.panel; ctx.fillRect(x, y, columns * cell + 8, rows * cell + 8);
    flags.forEach((isGone, i) => { ctx.fillStyle = isGone ? c.hot : mix(c.muted, c.panel, 0.55); ctx.fillRect(x + 4 + (i % columns) * cell, y + 4 + Math.floor(i / columns) * cell, cell - 1, cell - 1); });
    kit.text(ctx, isNarrow ? '赤は無くなった部品' : '1ます = 部品1個、赤は無くなった部品', h < 330 && !isNarrow ? x - 8 : w - 13, h < 330 && !isNarrow ? y + rows * cell / 2 + 4 : y + rows * cell + 20, { size: isNarrow ? 11 : 12.5, align: 'right', color: '#fff', halo: 'rgba(24,28,44,.78)' });
  }
}
