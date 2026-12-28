// 図: つながりを指で切ると、島ができて落ちる。計算は destruction-core.js
{
  const { Shape, Structure, Scene, mix, backdrop, stageHeight } = Rubble;
  const { clamp, lerp } = DemoKit;
  const { rect } = Shape;
  const base = { material: 'stone', style: 'panel', z: 0, depth: 0.6 };
  const SHAPES = {
    gate: {
      parts: [
        { poly: rect(0, 0, 0.9, 2.7), ...base, size: 0.9 }, { poly: rect(5.1, 0, 6, 2.7), ...base, size: 0.9 },
        { poly: rect(0, 2.7, 6, 3.5), ...base, size: 0.8 }, { poly: rect(0.5, 3.5, 5.5, 5.3), ...base, size: 0.9 },
      ],
      cut: [[4.7, 1.9], [6.4, 1.7]],
    },
    tower: { parts: [{ poly: rect(2, 0, 4, 5), ...base, size: 0.66 }, { poly: rect(1.6, 5, 4.4, 5.7), ...base, size: 0.7 }], cut: [[4.4, 1.7], [2.55, 1.75]] },
    arm: {
      parts: [
        { poly: rect(0.2, 0, 1.4, 4.4), ...base, size: 0.66 }, { poly: rect(1.4, 3.6, 5.8, 4.4), ...base, size: 0.8 },
        { poly: rect(4.9, 0, 5.5, 3.6), ...base, size: 0.6 }, { poly: rect(4.2, 4.4, 5.8, 5.4), ...base, size: 0.8 },
      ],
      cut: [[4.4, 2.1], [6, 2.3]],
    },
  };
  const CALM = '#3f86c4'; // 余裕のあるつながりの色
  const VIEW = { left: -3.1, width: 12.2, height: 7.2 };

  let current = null; // いま図に出ている場面。指が建物の近くかを調べるのに使う

  DemoKit.mount('destruction-structure', {
    label: '建物の部品を点、つながりを線で描いた図。線をなぞって切ると、地面から離れた島が落ちる',
    height: stageHeight,
    controls: [
      { id: 'shape', type: 'choice', label: '形', value: 'gate', options: [['gate', '門'], ['tower', '塔'], ['arm', '張り出し']] },
      { id: 'load', type: 'toggle', label: '重さでも折れる', value: true },
      { id: 'graph', type: 'toggle', label: 'つながりを重ねて見る', value: true },
      { id: 'reset', type: 'button', label: '建て直す' },
    ],
    grab: (x, y) => { const c = current?.camera; return !!c && (x - c.x) / c.k > -0.9 && (x - c.x) / c.k < 7 && (c.y - y) / c.k > 0 && (c.y - y) / c.k < 6.4; },
    create(kit) {
      let scene, trail, cuts, isAuto = true, clock, islands;
      const frame = (w, h) => { const k = Math.min(w / VIEW.width, h / VIEW.height); scene.view((w - VIEW.width * k) / 2 - VIEW.left * k + (w < 500 ? 0.7 * k : 0), h - Math.max(0.62 * k, 22), k); };
      const build = () => {
        scene = current = new Scene(new Structure(SHAPES[kit.values.shape].parts, { seed: 3, isAnchor: (c) => c.box.y0 < 0.02 }), { hasLoad: kit.values.load, shake: 3 });
        scene.structure.solve();
        if (kit.width) frame(kit.width, kit.height);
        trail = []; cuts = []; clock = 0; islands = 0;
      };
      const node = (i) => { const c = scene.structure.chunks[i], p = c.owner ? scene.toWorld(c.owner, c.x, c.y) : [c.x, c.y]; return scene.screen(p[0], p[1], c.z0); };
      const crosses = (a, b, c, d) => {
        const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
      };
      /** 指が通った線分と交わるつながりを切る */
      const slice = (from, to) => {
        const s = scene.structure;
        for (const bond of s.bonds) {
          if (bond.health <= 0) continue;
          const a = node(bond.a), b = node(bond.b);
          if (!crosses(from, to, a, b)) continue;
          bond.health = 0; s.isDirty = true;
          scene.solveTimer = Math.max(scene.solveTimer, 0.22); // 切れた線を見せてから落とす
          cuts.push({ a, b, age: 0 });
          if (Math.abs(bond.ny) < 0.5) continue;
          const upper = s.chunks[bond.a].y > s.chunks[bond.b].y ? bond.a : bond.b; // 柱を切った所は、上の部品が砕けてすき間があく
          if (s.chunks[upper].owner || s.chunks[upper].health <= 0) continue;
          s.remove(upper); scene.crush(s.chunks[upper]);
        }
      };
      const add = (p) => { if (trail.length) slice(trail[trail.length - 1].p, p); trail.push({ p, age: 0 }); };
      /** 触られるまでは、図が自分で1か所を切って見せる */
      const auto = (dt) => {
        if (!isAuto) return;
        const before = clock, [from, to] = SHAPES[kit.values.shape].cut.map(([x, y]) => scene.screen(x, y));
        clock += dt;
        if (clock > 1.2 && before < 1.9) { const t = clamp((clock - 1.2) / 0.7); add([lerp(from[0], to[0], t), lerp(from[1], to[1], t)]); }
        if (clock > 9) build();
      };
      const report = () => {
        const s = scene.structure, moving = scene.bodies.length;
        islands = Math.max(islands, moving);
        const worst = s.bonds.reduce((m, b) => (b.health > 0 && !s.chunks[b.a].owner ? Math.max(m, b.stress) : m), 0);
        kit.status(`切れたつながり ${s.cutBonds} / ${s.bonds.length}、地面につながる部品 ${s.standing} / ${s.chunks.length}、落ちた島 ${islands}、${worst > 1 ? '限界を超えた所が、0.1秒ごとに傷んでいく' : `いちばん無理のかかる所は限界の ${Math.round(worst * 100)}%`}`);
      };
      build();
      for (const id of ['shape', 'load', 'reset']) kit.on(id, () => { build(); isAuto = id !== 'reset' && isAuto; report(); });
      let said = 0;
      return {
        resize: frame,
        step(dt) {
          auto(dt);
          for (const list of [trail, cuts]) for (const item of list) item.age += dt;
          trail = trail.filter((t) => t.age < 0.25); cuts = cuts.filter((c) => c.age < 0.6);
          scene.step(dt);
          if ((said -= dt) <= 0) { said = 0.3; report(); }
        },
        down(p) { isAuto = false; trail = []; add([p.x, p.y]); },
        move(p) { add([p.x, p.y]); },
        up() {},
        draw(ctx, w, h) {
          const colors = kit.colors, [sx, sy] = scene.shakeOffset(), k = scene.camera.k;
          ctx.save(); ctx.translate(sx, sy);
          backdrop(ctx, w, h, scene.camera.y - 0.5 * k, colors);
          scene.draw(ctx, colors);
          if (kit.values.graph) {
            ctx.globalAlpha = 0.5; ctx.fillStyle = colors.page; ctx.fillRect(-10, -10, w + 20, h + 20); ctx.globalAlpha = 1;
            drawGraph(ctx, colors, scene, node);
          }
          for (const c of cuts) {
            ctx.globalAlpha = 1 - c.age / 0.6; ctx.strokeStyle = colors.hot; ctx.lineWidth = 3; ctx.setLineDash([4, 5]);
            ctx.beginPath(); ctx.moveTo(...c.a); ctx.lineTo(...c.b); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
          }
          drawTrail(ctx, trail);
          ctx.restore();
          if (kit.values.graph) drawLegend(ctx, kit, w);
        },
      };
    },
  });

  function drawGraph(ctx, colors, scene, node) {
    const s = scene.structure, k = scene.camera.k;
    ctx.lineCap = 'round';
    for (const bond of s.bonds) {
      if (bond.health <= 0 || s.chunks[bond.a].health <= 0) continue;
      const a = node(bond.a), b = node(bond.b), isFree = !!s.chunks[bond.a].owner;
      ctx.strokeStyle = isFree ? colors.muted : mix(CALM, colors.hot, clamp(Math.round(bond.stress * 10) / 10));
      ctx.lineWidth = Math.max(1.5, Math.min(bond.area * k * 0.11, 6)) * (isFree ? 0.6 : 0.6 + clamp(bond.stress) * 0.8);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    }
    const size = Math.max(3, k * 0.09);
    s.chunks.forEach((chunk, i) => {
      if (chunk.health <= 0) return;
      const [x, y] = node(i);
      ctx.fillStyle = chunk.owner ? colors.hot : colors.panel; ctx.strokeStyle = colors.ink; ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (chunk.isAnchor && !chunk.owner) { ctx.fillStyle = colors.ink; ctx.rect(x - size * 1.3, y - size * 1.3, size * 2.6, size * 2.6); } else ctx.arc(x, y, size, 0, 7);
      ctx.fill(); ctx.stroke();
    });
  }

  function drawTrail(ctx, trail) {
    for (let i = 1; i < trail.length; i++) {
      ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = 7 * (1 - trail[i].age / 0.25); ctx.beginPath(); ctx.moveTo(...trail[i - 1].p); ctx.lineTo(...trail[i].p); ctx.stroke();
      ctx.strokeStyle = '#e2502f'; ctx.lineWidth *= 0.4; ctx.stroke();
    }
  }

  function drawLegend(ctx, kit, w) {
    const { colors } = kit, size = w < 500 ? 11 : 13, halo = colors.page, gap = size * 1.55;
    const rows = [
      (x, y) => { ctx.fillStyle = colors.ink; ctx.fillRect(x + 4, y - 5, 10, 10); return '地面につながる部品'; },
      (x, y) => {
        const bar = ctx.createLinearGradient(x, 0, x + 18, 0); bar.addColorStop(0, CALM); bar.addColorStop(1, colors.hot);
        ctx.fillStyle = bar; ctx.fillRect(x, y - 2.5, 18, 5); return '赤いほど折れかけ';
      },
      (x, y) => { ctx.beginPath(); ctx.arc(x + 9, y, 5, 0, 7); ctx.fillStyle = colors.hot; ctx.fill(); ctx.strokeStyle = colors.ink; ctx.lineWidth = 1.5; ctx.stroke(); return '支えを失った島'; },
    ];
    kit.text(ctx, '線をなぞると切れる', 14, 22, { size: size + 1, weight: 700, halo });
    rows.forEach((row, i) => { const y = 22 + gap * (i + 1) + 3; kit.text(ctx, row(14, y), 38, y, { size, halo }); });
  }
}
