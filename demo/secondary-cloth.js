{
  const { clamp } = DemoKit, FOV = 24, TAN = Math.tan(FOV * Math.PI / 360);
  DemoKit.mount('secondary-cloth', {
    label: '脚を振る人物のスカート。横のつながりと脚の当たり判定を切り替えると、脚の突き抜け方が変わる',
    height: (w) => (w < 560 ? w * 1.16 : Math.min(520, w * 0.6)),
    controls: [
      { id: 'collide', type: 'toggle', label: '脚の当たり判定', value: true },
      { id: 'linked', type: 'toggle', label: '横のつながり', value: true },
      { id: 'lead', type: 'range', label: '付け根を先に開く', min: 0, max: 100, step: 5, value: 80, unit: '%' },
      { id: 'swing', type: 'range', label: '脚の振り', min: 0, max: 75, step: 1, value: 45, unit: '度' },
      { id: 'pace', type: 'range', label: '歩く速さ', min: 0.4, max: 1.8, step: 0.1, value: 1, format: (v) => `${v.toFixed(1)}倍` },
      { id: 'grid', type: 'toggle', label: '骨の格子を見せる', value: true },
      { id: 'kick', type: 'button', label: '蹴る' },
    ],
    create(kit) {
      const toon = new Sway.Toon(), person = new Sway.Person(toon);
      const hair = Sway.backHair(Sway.HAIR, { count: 7, bones: 4 }), sides = Sway.sideHair();
      let skirt, bones, capsules, phase = 0, kick = 9, yaw = 0.75, grabX = null, worst = 0, depth = { depth: 0 };
      const rebuild = () => {
        skirt = Sway.skirtOf(Sway.SKIRT, { linked: kit.values.linked, layers: kit.values.collide ? ['legs'] : [] });
        worst = 0;
      };
      const pose = (time) => {
        const swing = kit.values.swing * Math.PI / 180, s = Math.sin(phase), c = Math.cos(phase);
        const up = clamp(kick / 0.12) * (1 - clamp((kick - 0.3) / 0.25)) * 1.65;
        const left = -s * swing, right = up > 0.01 ? -up : s * swing;
        return Sway.Person.pose({
          root: [0, 0.86 + Math.abs(c) * 0.02 * kit.values.swing / 45, 0], hips: [0, s * 0.1, c * 0.03], chest: [0.05 + up * 0.08, -s * 0.16, -c * 0.03], head: [-0.03, s * 0.05, 0],
          legL: [left, 0, 0.02], legR: [right, 0, -0.02], kneeL: Math.max(0.08, -c * swing * 1.1), kneeR: up > 0.01 ? 0.1 : Math.max(0.08, c * swing * 1.1),
          armL: [s * swing * 0.7, 0, 0.2], armR: [-s * swing * 0.7, 0, -0.2], elbowL: -0.45, elbowR: -0.45,
        });
      };
      const update = (dt) => {
        phase += dt * 5.2 * kit.values.pace; kick += dt;
        bones = pose(); capsules = Sway.Person.capsules(bones);
        skirt.lead = kit.values.lead / 100;
        for (const piece of [skirt, hair, sides]) piece.update(dt, bones, capsules);
        depth = Sway.surfaceDepth(skirt, capsules);
        worst = Math.max(worst * Math.exp(-dt * 0.4), depth.depth);
        kit.status(worst < 0.002 ? '布は、脚の外側にあります。' : `脚が布に最大 ${Math.round(worst * 1000)} mm 入っています（直近の数秒）。`);
      };
      const settle = () => { rebuild(); for (let i = 0; i < 40; i++) update(1 / 60); };
      settle();
      kit.on('collide', settle); kit.on('linked', settle);
      kit.on('kick', () => { kick = 0; });
      // 布が見ているもの: 骨の格子と、太もものカプセル
      const lines = (ctx, showsBody) => {
        const at = (i) => toon.project(skirt.world(i));
        if (showsBody) {
          for (const capsule of capsules) {
            if (!capsule.thigh) continue;
            const a = toon.project(capsule.a), b = toon.project(capsule.b), angle = Math.atan2(b.y - a.y, b.x - a.x), ra = capsule.r * a.scale / (2 * TAN), rb = capsule.r * b.scale / (2 * TAN);
            ctx.beginPath(); ctx.arc(a.x, a.y, ra, angle + Math.PI / 2, angle - Math.PI / 2); ctx.arc(b.x, b.y, rb, angle - Math.PI / 2, angle + Math.PI / 2); ctx.closePath();
            ctx.globalAlpha = kit.values.collide ? 0.55 : 0.2; ctx.fillStyle = kit.colors.skin; ctx.fill(); ctx.globalAlpha = 1;
            ctx.setLineDash(kit.values.collide ? [] : [5, 5]); ctx.strokeStyle = kit.colors.muted; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
          }
        }
        ctx.lineWidth = 2; ctx.strokeStyle = kit.colors.accent; ctx.beginPath();
        for (const { a, b } of skirt.links) { const p = at(a), q = at(b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
        ctx.stroke();
        ctx.lineWidth = 3; ctx.strokeStyle = kit.colors.hot; ctx.beginPath();
        skirt.points.forEach((point, i) => { if (point.parent < 0) return; const p = at(point.parent), q = at(i); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); });
        ctx.stroke();
        ctx.fillStyle = kit.colors.hot;
        skirt.points.forEach((_, i) => { const p = at(i); ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 7); ctx.fill(); });
      };
      return {
        step: update,
        draw(ctx, w, h) {
          const isNarrow = w < 560, colors = person.colors(kit);
          toon.begin(w, h, { yaw, pitch: 0.07, distance: 4.35, target: [0, 0.86, 0], fov: FOV }, isNarrow || !kit.values.grid ? 0 : -w * 0.2);
          const foot = toon.project([0, 0, 0]);
          ctx.globalAlpha = 0.24; ctx.fillStyle = '#0b1424'; ctx.beginPath(); ctx.ellipse(foot.x, foot.y, foot.scale * 0.62, foot.scale * 0.09, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
          person.drawBody(bones, colors, { time: kit.time });
          person.drawSkirt(skirt, bones, colors);
          person.drawLocks(hair, bones, colors, { width: 0.056 });
          person.drawLocks(sides, bones, colors, { width: 0.03, name: 'side' });
          person.drawHairCap(bones, colors);
          toon.end(ctx);
          if (kit.values.grid && !isNarrow) {
            toon.begin(w, h, { yaw, pitch: 0.12, distance: 2.1, target: [0, 0.66, 0], fov: FOV }, w * 0.2);
            lines(ctx, true);
            kit.text(ctx, '布の計算が見ているもの', w * 0.7, h - 16, { size: 13, align: 'center', color: kit.colors.muted });
          } else if (kit.values.grid) lines(ctx, false);
          if (depth.depth > 0.004) {
            const p = toon.project(depth.at), r = 13 + depth.depth * 220;
            ctx.strokeStyle = kit.colors.hot; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
            kit.text(ctx, `${Math.round(depth.depth * 1000)} mm`, p.x + r + 8, p.y, { size: 14, weight: 700, color: kit.colors.hot, halo: kit.colors.panel });
          }
          kit.text(ctx, '左右になぞると回せます', 14, 22, { size: 13, color: kit.colors.muted, halo: kit.colors.panel });
        },
        down(p) { grabX = p.x; },
        move(p) { if (grabX !== null) yaw -= (p.x - grabX) * 0.01; grabX = p.x; },
        up() { grabX = null; },
      };
    },
  });
}
