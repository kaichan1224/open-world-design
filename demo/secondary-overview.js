{
  const { clamp, lerp, random } = DemoKit;
  // 番号は本文の「4つの方法」と同じ
  const METHODS = [
    { name: '手付け', parts: '前髪、アホ毛、リボン', cost: '点は 0' },
    { name: '骨の鎖', parts: '後ろ髪、横髪', cost: '' },
    { name: '骨の格子の布', parts: 'スカート', cost: '' },
    { name: '頂点シェーダーの風', parts: '草、旗', cost: '点は 0（GPU）' },
  ];
  DemoKit.mount('secondary-overview', {
    label: '草原を歩く人物に、手付け、骨の鎖、骨の格子の布、頂点シェーダーの風を1つずつ足していく',
    height: (w) => (w < 560 ? w * 1.16 : Math.min(540, w * 0.62)),
    controls: [
      { id: 'stage', type: 'choice', label: 'どこまで足すか', options: [[0, 'なし'], [1, '1 手付け'], [2, '2 骨の鎖'], [3, '3 布'], [4, '4 風']], value: 4 },
      { id: 'wind', type: 'range', label: '風', min: 0, max: 12, step: 0.5, value: 4, unit: ' m/秒' },
      { id: 'pace', type: 'range', label: '歩く速さ', min: 0, max: 1.6, step: 0.1, value: 1, format: (v) => (v === 0 ? '立ち止まる' : `${v.toFixed(1)}倍`) },
      { id: 'names', type: 'toggle', label: '方法の名前を見せる', value: true },
    ],
    create(kit) {
      const toon = new Sway.Toon(), person = new Sway.Person(toon), noise = random(7);
      const hair = Sway.backHair(Sway.HAIR, { count: 9, bones: 5 }), sides = Sway.sideHair(), skirt = Sway.skirtOf(Sway.SKIRT, { lead: 0.8 });
      METHODS[1].cost = `点は ${hair.points.length + sides.points.length}`; METHODS[2].cost = `点は ${skirt.points.length}`;
      const pole = toon.upload(Sway.limb(1.86, [[0, 0.016], [1, 0.022]]));
      const blades = Array.from({ length: 420 }, () => ({ x: lerp(-3, 3, noise()), z: lerp(-3.2, 1.3, noise()), height: lerp(0.07, 0.2, noise()), lean: lerp(-0.04, 0.04, noise()) }));
      let phase = 0, travel = 0, base = { x: 0, z: -1.7 }, bones, capsules, yaw = 0.62, grabX = null, windTime = 0;

      // 草、旗、髪が、同じ「風のむら」を読む
      const gust = ([x, , z]) => clamp(0.5 + 0.34 * Math.sin(x * 1.3 + (z + travel) * 0.8 - windTime * 2.1) + 0.24 * Math.sin(x * 2.9 - (z + travel) * 1.7 - windTime * 1.3));
      const update = (dt) => {
        const pace = kit.values.pace, walk = clamp(pace / 0.4), swing = 0.55 * walk;
        phase += dt * 5.4 * pace; travel += dt * 1.35 * pace; windTime += dt;
        const s = Math.sin(phase), c = Math.cos(phase), breath = Math.sin(windTime * 1.7) * 0.012;
        bones = Sway.Person.pose({
          root: [0, 0.86 + Math.abs(c) * 0.024 * walk, 0], hips: [0, s * 0.12 * walk, c * 0.03 * walk], chest: [0.03 + breath, -s * 0.2 * walk, -c * 0.03 * walk],
          head: [-0.03, s * 0.08 * walk + Math.sin(windTime * 0.6) * 0.18 * (1 - walk), 0],
          legL: [-s * swing, 0, 0.02], legR: [s * swing, 0, -0.02], kneeL: Math.max(0.06, -c * swing * 1.2), kneeR: Math.max(0.06, c * swing * 1.2),
          armL: [s * swing * 0.7, 0, 0.2], armR: [-s * swing * 0.7, 0, -0.2], elbowL: -0.3 - 0.2 * walk, elbowR: -0.3 - 0.2 * walk,
        });
        capsules = Sway.Person.capsules(bones);
        const air = { wind: [kit.values.wind, 0, 0], gust: (p, i) => gust(p) * 1.4 + Math.sin(windTime * 7 + i * 2.4) * 0.35 * gust(p) };
        for (const piece of [hair, sides]) kit.values.stage >= 2 ? piece.update(dt, bones, capsules, air) : piece.hold(bones);
        kit.values.stage >= 3 ? skirt.update(dt, bones, capsules, air) : skirt.hold(bones);
        const stage = kit.values.stage;
        kit.status(stage === 0 ? '揺れるものが何もない状態です。体は動いているのに、人形に見えます。' : `${stage}. ${METHODS[stage - 1].name}（${METHODS[stage - 1].parts}）まで足しました。${METHODS[stage - 1].cost}。`);
      };
      for (let i = 0; i < 40; i++) update(1 / 60);

      const flagPoint = (u, v) => {
        const isOn = kit.values.stage >= 4, strength = isOn ? clamp(kit.values.wind / 9) : 0, droop = 1 - clamp(isOn ? kit.values.wind / 5 : 0);
        // 旗竿から離れるほど大きく、遅れて波打つ。骨も点もなく、頂点の位置と時刻だけで決まる
        const wave = Math.sin(windTime * 7 - u * 7 + v * 1.2) * 0.09 * u * strength, x = 0.9 * u * lerp(1, 0.25, droop);
        return [base.x + x, 1.86 - v * 0.5 - u * u * 0.46 * droop - Math.sin(windTime * 5 - u * 5) * 0.02 * u * strength, base.z + wave + Math.sin(u * 14) * 0.05 * droop];
      };
      const flag = () => Sway.surface(20, 28, (r, c) => {
        // 表と裏を1周でつないだ、薄い板
        const isBack = c >= 14, u = (isBack ? 27 - c : c) / 13, p = flagPoint(u, r / 19);
        return [p[0], p[1], p[2] + (isBack ? -0.008 : 0)];
      });
      const grass = (ctx, isFront) => {
        const isOn = kit.values.stage >= 4, strength = isOn ? kit.values.wind / 10 : 0;
        for (const blade of blades) {
          const z = ((blade.z - travel + 100 * 4.5 + 3.2) % 4.5) - 3.2;
          if ((z > 0.24) !== isFront) continue;
          const g = gust([blade.x, 0, z]), bend = (g - 0.3) * strength * 0.5 * (blade.height / 0.2) + blade.lean;
          const root = toon.project([blade.x, 0, z]), middle = toon.project([blade.x + bend * 0.3, blade.height * 0.6, z]), tip = toon.project([blade.x + bend, blade.height * (1 - Math.min(bend * bend * 3, 0.5)), z]), width = root.scale * 0.022;
          ctx.fillStyle = isOn && g > 0.66 && kit.values.wind > 0 ? kit.colors.groundFar : kit.colors.grass;
          ctx.beginPath(); ctx.moveTo(root.x - width, root.y); ctx.quadraticCurveTo(middle.x - width * 0.7, middle.y, tip.x, tip.y); ctx.quadraticCurveTo(middle.x + width * 0.7, middle.y, root.x + width, root.y); ctx.fill();
        }
      };
      const scenery = (ctx, w, h) => {
        const horizon = toon.project([0, 0.42, -14]).y, sky = ctx.createLinearGradient(0, 0, 0, horizon), ground = ctx.createLinearGradient(0, horizon, 0, h);
        sky.addColorStop(0, kit.colors.skyTop); sky.addColorStop(1, kit.colors.skyLow);
        ground.addColorStop(0, kit.colors.groundFar); ground.addColorStop(1, kit.colors.groundNear);
        ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
        for (const [color, base, size, step] of [[kit.colors.hillFar, 0.1, 0.075, 0.9], [kit.colors.hillMid, 0.045, 0.05, 1.7]]) {
          ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
          for (let x = 0; x <= w + 12; x += 12) ctx.lineTo(x, horizon - h * (base + size * Math.sin(x / w * 5 * step + step * 3) * Math.cos(x / w * 2.3)));
          ctx.lineTo(w, h); ctx.fill();
        }
        ctx.fillStyle = ground; ctx.fillRect(0, horizon, w, h - horizon);
      };
      const badge = (ctx, number, at, side, w, isNarrow) => {
        const p = toon.project(at), { name } = METHODS[number - 1], size = isNarrow ? 12 : 14;
        ctx.font = `700 ${size}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
        const label = `${number} ${isNarrow && number === 4 ? '風' : name}`, width = ctx.measureText(label).width + 16, x = side < 0 ? Math.max(8, p.x - (isNarrow ? 40 : 90) - width) : Math.min(w - width - 8, p.x + (isNarrow ? 26 : 70)), y = p.y - size;
        ctx.strokeStyle = kit.colors.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(side < 0 ? x + width : x, y + size); ctx.lineTo(p.x, p.y); ctx.stroke();
        ctx.fillStyle = kit.colors.ink; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, 7); ctx.fill();
        ctx.fillStyle = kit.colors.panel; ctx.beginPath(); ctx.roundRect(x, y, width, size * 2, 5); ctx.fill(); ctx.stroke();
        kit.text(ctx, label, x + 8, y + size + 1, { size, weight: 700 });
      };
      return {
        step: update,
        draw(ctx, w, h) {
          const isNarrow = w < 560, colors = person.colors(kit), stage = kit.values.stage, walk = clamp(kit.values.pace / 0.4);
          base = isNarrow ? { x: -1.55, z: -0.9 } : { x: 0, z: -1.7 };
          toon.begin(w, h, { yaw, pitch: 0.07, distance: 4.4, target: [isNarrow ? -0.04 : 0.16, 0.9, 0], fov: 24 });
          scenery(ctx, w, h);
          grass(ctx, false);
          const foot = toon.project([0, 0, 0]);
          ctx.globalAlpha = 0.28; ctx.fillStyle = '#0b1424'; ctx.beginPath(); ctx.ellipse(foot.x, foot.y, foot.scale * 0.6, foot.scale * 0.1, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;

          toon.draw(pole, Sway.parseColor(kit.colors.wood), { p: [base.x, 1.88, base.z], q: [0, 0, 0, 1] });
          toon.draw(person.moving('flag', flag()), colors.ribbon, null);
          person.drawBody(bones, colors, { time: kit.time });
          person.drawSkirt(skirt, bones, colors);
          person.drawLocks(hair, bones, colors, { width: 0.05 });
          person.drawLocks(sides, bones, colors, { width: 0.032, name: 'side' });

          // 手付け: 歩きの拍に合わせて作った動き。遅れ（0.6、1.1）も、手で決めた値
          const beat = (delay) => (stage >= 1 ? Math.sin(phase * 2 - delay) * walk : 0), idle = stage >= 1 ? Math.sin(windTime * 1.9) * (1 - walk) : 0;
          person.drawHairCap(bones, colors, [0.004 * beat(0.6) + 0.004 * idle, 0.004 * beat(0.6), 0.003 * beat(1)], [0.012 * idle, 0.02 * beat(1.1), 0.02 * beat(0.4)]);
          for (const side of [-1, 1]) {
            const lift = 0.012 * beat(0.9) + 0.006 * idle, tail = [[side * 0.012, 0.1, 0.1], [side * 0.026, 0.06, 0.106 + lift * 0.4], [side * 0.036, 0.012, 0.104 + lift]].map((p) => Sway.join(bones.chest, p).p);
            toon.draw(person.moving(`tail${side}`, Sway.lock(tail, { width: 0.014, thickness: 0.004, facing: Sway.rotate(bones.chest.q, [0, 0, 1]), belly: 0.8, rows: 8 })), colors.ribbon, null);
          }
          toon.end(ctx);
          grass(ctx, true);

          if (kit.values.names) {
            if (stage >= 1) badge(ctx, 1, Sway.join(bones.head, [0.07, 0.29, 0.04]).p, isNarrow ? -1 : 1, w, isNarrow);
            if (stage >= 2) badge(ctx, 2, isNarrow ? hair.world(hair.starts[7] + 4) : hair.world(hair.starts[1] + 4), isNarrow ? 1 : -1, w, isNarrow);
            if (stage >= 3) badge(ctx, 3, skirt.world(skirt.starts[9] + 3), -1, w, isNarrow);
            if (stage >= 4) badge(ctx, 4, isNarrow ? [base.x, 1.05, base.z] : flagPoint(0.5, 0.95), 1, w, isNarrow);
          }
        },
        down(p) { grabX = p.x; },
        move(p) { if (grabX !== null) yaw = clamp(yaw - (p.x - grabX) * 0.008, -0.2, 1.3); grabX = p.x; },
        up() { grabX = null; },
      };
    },
  });
}
