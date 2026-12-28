// 地面をなぞって形を変え、足のIKで浮きとめり込みが消えるのを見る図。式は FootPlacement.cs と同じ。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure;
  const LEG = 0.82, COUNT = 241;
  const SHAPES = {
    stairs: (x) => clamp(Math.floor((x - 0.3) / 0.36) + 1, 0, 4) * 0.15 - clamp(Math.floor((x - 2.75) / 0.36) + 1, 0, 4) * 0.15,
    slope: (x) => clamp((x - 0.2) * 0.42, 0, 0.75) - clamp((x - 2.9) * 0.42, 0, 0.75),
    rocks: (x) => Math.max(0, Math.sin(x * 4.1) * 0.12 + Math.sin(x * 9.3 + 1) * 0.07 + 0.06),
  };

  let isNearGround = () => true;
  DemoKit.mount('motion-ik', {
    label: '地面をなぞって変えると、足と地面のずれが変わる図',
    height: (w) => clamp(w * 0.5, 350, 470),
    controls: [
      { id: 'ik', type: 'toggle', label: '足のIK', value: true },
      { id: 'pelvis', type: 'toggle', label: '腰を下げる', value: true },
      { id: 'walk', type: 'toggle', label: '歩く', value: false },
      { id: 'shape', type: 'choice', label: '地面', options: [['stairs', '階段'], ['slope', '坂'], ['rocks', '岩場']], value: 'stairs' },
    ],
    // 地面の近くだけを操作の対象にし、空の部分ではページを送れるようにする
    grab: (x, y) => isNearGround(x, y),
    create(kit) {
      const ground = new Float32Array(COUNT);
      let span = 5, x = 1.04, base = 0, phase = 0.05, pointer = null, feet = [], shown = '', wait = 0;
      const memory = { pelvis: 0, near: 0, far: 0, nearSlope: 0, farSlope: 0 };
      const scale = () => (kit.height - 40) / 2.75;
      const load = () => { span = kit.width / scale(); for (let i = 0; i < COUNT; i++) ground[i] = SHAPES[kit.values.shape](i / (COUNT - 1) * span); };
      const height = (px) => { const f = clamp(px / span) * (COUNT - 1), i = Math.min(COUNT - 2, Math.floor(f)); return lerp(ground[i], ground[i + 1], f - i); };
      const approach = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

      const solve = (dt, snap) => {
        const v = kit.values;
        base = snap ? height(x) : approach(base, height(x), 14, dt);
        const g = v.walk ? F.gait(phase, { stride: 0.56, lift: 0.14, stance: 0.6 }) : { near: { x: -0.2, y: 0, angle: 0, isDown: true }, far: { x: 0.16, y: 0, angle: 0, isDown: true } };
        const offset = {}, result = [];
        for (const side of ['near', 'far']) {
          const q = g[side], foot = x + q.x, lift = clamp(q.y / (LEG * 0.15)), plant = 1 - lift * lift * (3 - 2 * lift);
          const probe = foot + (v.walk ? 0.85 * 0.08 * (1 - plant) : 0), heel = height(probe - 0.055), toe = height(probe + 0.135);
          const difference = lerp(heel, toe, 0.055 / 0.19) - base; // 足首の真下の高さ
          offset[side] = clamp(difference >= 0 ? difference : difference * plant, -LEG * 0.4, LEG * 0.5);
          const slope = clamp(Math.atan2(toe - heel, 0.19), -0.61, 0.61) * plant;
          memory[side] = snap ? offset[side] : approach(memory[side], offset[side], 25, dt);
          memory[`${side}Slope`] = snap ? slope : approach(memory[`${side}Slope`], slope, 25, dt);
          result.push({ side, q, foot, plant });
        }
        const drop = v.pelvis ? clamp(Math.min(memory.near, memory.far), -LEG * 0.4, 0) : 0;
        memory.pelvis = snap ? drop : approach(memory.pelvis, drop, 12, dt);
        const weight = v.ik ? 1 : 0, hipY = base + F.hipHeight - 0.035 + memory.pelvis * weight;
        for (const r of result) {
          const wanted = { x: r.foot, y: base + 0.08 + r.q.y + memory[r.side] * weight };
          // 脚が届く長さで止める。届かない分は、浮きとして残る
          const reach = F.BODY.thigh + F.BODY.shin - 0.004, dx = wanted.x - x, dy = wanted.y - (hipY - 0.02), length = Math.hypot(dx, dy);
          if (length > reach) { wanted.x = x + dx * reach / length; wanted.y = hipY - 0.02 + dy * reach / length; }
          const angle = r.q.angle - memory[`${r.side}Slope`] * weight;
          // 靴底の3点と地面の差。正なら浮き、負ならめり込み
          const sole = [-0.055, 0.04, 0.135].map((k) => ({ x: wanted.x + Math.cos(angle) * k - Math.sin(angle) * 0.08, y: wanted.y - Math.sin(angle) * k - Math.cos(angle) * 0.08 }));
          const gaps = sole.map((p) => p.y - height(p.x)), deepest = Math.min(...gaps);
          Object.assign(r, { ankle: wanted, angle, error: r.plant > 0.95 || deepest < -0.01 ? deepest : 0, at: sole[1] });
        }
        feet = result;
        return hipY;
      };
      let hipY = 0;
      isNearGround = (px, py) => py > kit.height - 30 - height(px / scale()) * scale() - 60;
      const report = () => {
        const word = (r) => { const cm = r.error * 100; return Math.abs(cm) < 1 ? 'ずれなし' : `${Math.abs(cm).toFixed(0)}cm ${cm > 0 ? '浮き' : 'めり込み'}`; };
        const text = `手前の足: ${word(feet[0])}、奥の足: ${word(feet[1])}。${kit.values.ik ? (kit.values.pelvis ? '低い方の足に合わせて、腰を下げています。' : '腰を下げないと、低い方の足が届きません。') : 'IKなしでは、体の中心の高さに両足がそろいます。'}`;
        if (text !== shown) { shown = text; kit.status(text); }
      };
      const refresh = () => { hipY = solve(0, true); report(); };
      load(); refresh();
      kit.on('shape', () => { load(); refresh(); }); kit.on('ik', refresh); kit.on('pelvis', refresh); kit.on('walk', () => { x = kit.values.walk ? x : clamp(x, 0.4, span - 0.4); refresh(); });

      const shape = (p) => {
        const s = scale(), px = p.x / s, py = clamp((kit.height - 30 - p.y) / s, 0, 1.1);
        for (let i = 0; i < COUNT; i++) { const d = Math.abs(i / (COUNT - 1) * span - px), k = Math.exp(-d * d / 0.022); ground[i] = lerp(ground[i], py, k); }
        if (!kit.values.walk) refresh();
      };
      return {
        resize() { load(); x = clamp(x, 0.4, span - 0.4); refresh(); },
        step(dt) {
          if (kit.values.walk) { x += 0.85 * dt; phase = (phase + dt * 0.85 * 0.6 / 0.56) % 1; if (x > span + 0.4) { x = -0.4; hipY = solve(dt, true); } }
          hipY = solve(dt, false); wait += dt; if (wait > 0.2) { wait = 0; report(); }
        },
        down(p) { pointer = p; shape(p); }, move(p) { pointer = p; shape(p); }, up() { pointer = null; },
        draw(ctx, w, h) {
          const c = kit.colors, s = scale(), floor = h - 30, X = (m) => m * s, Y = (m) => floor - m * s;
          const sky = ctx.createLinearGradient(0, 0, 0, floor); sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
          ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
          const surface = () => { ctx.beginPath(); for (let i = 0; i < COUNT; i++) { const px = i / (COUNT - 1) * span; i ? ctx.lineTo(X(px), Y(ground[i])) : ctx.moveTo(X(px), Y(ground[i])); } };
          surface(); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fillStyle = c.groundNear; ctx.fill();
          surface(); ctx.strokeStyle = c.grass; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.stroke();

          const by = Object.fromEntries(feet.map((r) => [r.side, r]));
          const pt = (r) => ({ x: X(r.ankle.x), y: Y(r.ankle.y), angle: r.angle });
          const swing = (r) => { const a = -r.q.x * (kit.values.walk ? 1 : 0.25); return { upper: a, lower: a + 0.3 }; };
          F.draw(ctx, c, { scale: s, hip: { x: X(x), y: Y(hipY) }, lean: 0.05 - memory.pelvis * (kit.values.ik ? 0.35 : 0), head: 0.02, hair: kit.values.walk ? 0.5 : 0.25, nearFoot: pt(by.near), farFoot: pt(by.far), nearArm: swing(by.near), farArm: swing(by.far) });

          // 地面を半分だけ重ね、めり込んだ足が見えるようにする
          ctx.save(); surface(); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.globalAlpha = 0.35; ctx.fillStyle = c.groundNear; ctx.fill(); ctx.restore();
          feet.forEach((r, i) => {
            const cm = r.error * 100; if (Math.abs(cm) < 1) return;
            const fx = X(r.at.x), color = '#a02612';
            ctx.strokeStyle = c.hot; ctx.lineWidth = 5; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(fx, Y(r.at.y)); ctx.lineTo(fx, Y(r.at.y - r.error)); ctx.stroke();
            const left = r.q.x < 0; kit.text(ctx, `${Math.abs(cm).toFixed(0)}cm ${cm > 0 ? '浮き' : 'めり込み'}`, left ? Math.max(fx - 22, 112) : Math.min(fx + 26, w - 112), Math.min(h - 14, Y(r.at.y) + (cm > 0 ? 16 : 20)), { size: 16, weight: 700, color: '#fff', align: left ? 'right' : 'left', halo: color });
          });
          if (pointer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 18, 0, 7); ctx.stroke(); }
          kit.text(ctx, '地面をなぞると形が変わる', 14, 28, { size: w > 640 ? 18 : 16, weight: 700, color: '#fff', halo: 'rgba(10,30,60,0.8)' });
        },
      };
    },
  });
}
