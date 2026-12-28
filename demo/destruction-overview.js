// 図: 建物を撃つと、素材と支え方の設定どおりに壊れる。計算は destruction-core.js
{
  const { Shape, Structure, Scene, TABLE, mix, backdrop, stageHeight } = Rubble;
  const { clamp, lerp } = DemoKit;
  const { rect } = Shape;
  const STYLES = { stone: ['brick', 0.62], wood: ['plank', 0.52], glass: ['uniform', 0.62], metal: ['panel', 0.78] };
  const WEAPONS = { bow: { radius: 0.35, amount: 150, size: 3 }, stone: { radius: 0.6, amount: 800, size: 6 }, cannon: { radius: 0.95, amount: 3600, size: 9 } };
  const VIEW = { left: -3.4, width: 12.6, height: 8 }; // 図に入れる範囲（m）

  /** 穴のある壁を、四角い区画に分けて返す */
  const wall = (x0, y0, x1, y1, openings, rest) => {
    const xs = [x0, ...openings.flatMap((o) => [o[0], o[2]]), x1], parts = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const hole = i % 2 ? openings[(i - 1) / 2] : null;
      if (!hole) { parts.push({ poly: rect(xs[i], y0, xs[i + 1], y1), ...rest }); continue; }
      if (hole[1] > y0) parts.push({ poly: rect(hole[0], y0, hole[2], hole[1]), ...rest });
      if (hole[3] < y1) parts.push({ poly: rect(hole[0], hole[3], hole[2], y1), ...rest });
    }
    return parts;
  };

  const BUILDINGS = {
    house(material) {
      const [style, size] = STYLES[material], base = { material, style, size };
      const roof = material === 'stone' ? { material: 'wood', style: 'plank', size: 0.62, tint: '#b8503a' } : base;
      const parts = [
        ...wall(0, 0, 6, 2.8, [[0.9, 1.1, 1.8, 2.1], [2.6, 0, 3.5, 2.1], [4.3, 1.1, 5.2, 2.1]], { ...base, z: 0, depth: 0.35 }),
        ...wall(0, 0, 6, 2.8, [[2.4, 1.1, 3.6, 2.1]], { ...base, z: 2.65, depth: 0.35 }),
        { poly: rect(0, 0, 0.4, 2.8), ...base, z: 0.35, depth: 2.3, slices: 3 }, { poly: rect(5.6, 0, 6, 2.8), ...base, z: 0.35, depth: 2.3, slices: 3 },
        { poly: [[0, 2.8], [6, 2.8], [3, 4.75]], ...base, z: 0, depth: 0.35 }, { poly: [[0, 2.8], [6, 2.8], [3, 4.75]], ...base, z: 2.65, depth: 0.35 },
      ];
      const slope = 1.95 / 3, thick = 0.26; // 屋根の板。妻壁の斜めの辺にぴったり載る
      for (const side of [-1, 1]) {
        const at = (x, up) => [3 + side * x, 4.75 - slope * x + up];
        for (let i = 0; i < 5; i++) {
          const a = i * 0.7, b = (i + 1) * 0.7, poly = [at(a, 0), at(b, 0), at(b, thick), at(a, thick)];
          parts.push({ poly: side > 0 ? poly : poly.reverse(), ...roof, style: 'whole', z: -0.25, depth: 3.5, slices: 3 });
        }
      }
      return { parts, isAnchor: (c) => c.box.y0 < 0.02, shots: [[0.6, 0.9], [2.3, 0.7], [1.4, 2.4], [3.8, 0.8], [4.6, 0.6], [5.6, 0.5]] };
    },
    tower(material) {
      const [style, size] = STYLES[material], base = { material, style, size };
      const parts = [
        ...wall(1.6, 0, 4.2, 5.8, [[2.55, 3.6, 3.25, 4.6]], { ...base, z: 0, depth: 0.4 }), { poly: rect(1.6, 0, 4.2, 5.8), ...base, z: 1.3, depth: 0.4 },
        { poly: rect(1.6, 0, 2.05, 5.8), ...base, z: 0.4, depth: 0.9, slices: 2 }, { poly: rect(3.75, 0, 4.2, 5.8), ...base, z: 0.4, depth: 0.9, slices: 2 },
        { poly: rect(1.3, 5.8, 4.5, 6.2), ...base, z: -0.2, depth: 2.1, slices: 3 },
        ...[1.3, 2.3, 3.3].map((x) => ({ poly: rect(x + 0.1, 6.2, x + 0.8, 6.75), ...base, style: 'whole', z: -0.2, depth: 0.45 })),
      ];
      return { parts, isAnchor: (c) => c.box.y0 < 0.02, shots: [[3.9, 0.7], [3.3, 0.6], [2.7, 0.7], [3.6, 1.1], [3.9, 1.2], [2.9, 1.2]] };
    },
    bridge(material) {
      const [style, size] = STYLES[material], base = { material, style, size };
      const parts = [
        { poly: rect(-0.9, 0, 0.3, 2.5), ...base, z: 0, depth: 2, slices: 2 }, { poly: rect(6.3, 0, 7.5, 2.5), ...base, z: 0, depth: 2, slices: 2 },
        { poly: rect(2.95, 0, 3.65, 2.5), ...base, z: 0.3, depth: 1.4, slices: 2 },
        { poly: rect(-0.9, 2.5, 7.5, 3.05), ...base, z: 0, depth: 2, slices: 2 },
        ...Array.from({ length: 8 }, (_, i) => ({ poly: rect(-0.7 + i * 1.12, 3.05, -0.45 + i * 1.12, 3.75), ...base, style: 'whole', z: 0, depth: 0.25 })),
        { poly: rect(-0.8, 3.75, 7.5, 3.95), ...base, style: 'plank', size: 0.5, z: 0, depth: 0.25 },
      ];
      return { parts, isAnchor: (c) => c.box.y0 < 0.02, shots: [[3.3, 1.2], [3.3, 0.6], [1.6, 2.8], [5, 2.8], [6.6, 1.4]] };
    },
    hanging(material) {
      const [style, size] = STYLES[material], base = { material, style, size };
      const beam = { material: 'wood', style: 'whole', isAnchor: true, toughness: 40, depth: 0.5, z: 0.5 };
      const chain = (x) => Array.from({ length: 6 }, (_, i) => ({ poly: rect(x, 2.7 + i * 0.5, x + 0.13, 3.2 + i * 0.5), material: 'metal', style: 'whole', toughness: 0.4, z: 0.68, depth: 0.13 }));
      const box = (x, y, s) => ({ poly: rect(x, y, x + s, y + s), ...base, size: size * 0.8, z: 0.35, depth: 0.8 });
      const parts = [
        { poly: rect(-0.6, 0, -0.1, 5.7), ...beam }, { poly: rect(6.1, 0, 6.6, 5.7), ...beam }, { poly: rect(-0.9, 5.7, 6.9, 6.2), ...beam },
        ...chain(1.1), ...chain(4.8), { poly: rect(0.6, 2.3, 5.4, 2.7), ...base, z: 0.2, depth: 1.1 }, box(1.7, 2.7, 1.1), box(3.1, 2.7, 1.3),
      ];
      return { parts, isAnchor: () => false, shots: [[4.87, 4.2], [2.3, 3.2], [1.17, 4.2]] };
    },
  };
  let world = null; // いま図に出ている場面。指が建物の上かを調べるのに使う
  const SUPPORT = { house: '地面', tower: '地面', bridge: '地面（橋脚3本）', hanging: '上の梁' };

  DemoKit.mount('destruction-overview', {
    label: '横から見た建物を大砲で撃つ図。撃った所に穴があき、支えを失った部分が落ちて砕ける',
    height: stageHeight,
    controls: [
      { id: 'building', type: 'choice', label: '建物', value: 'house', options: [['house', '家'], ['tower', '塔'], ['bridge', '橋'], ['hanging', 'つり台']] },
      { id: 'material', type: 'choice', label: '素材', value: 'stone', options: Object.entries(TABLE).map(([key, value]) => [key, value.name]) },
      { id: 'weapon', type: 'choice', label: '撃つ物', value: 'cannon', options: [['bow', '矢'], ['stone', '投石'], ['cannon', '砲弾']] },
      { id: 'stress', type: 'toggle', label: '重さのかかり方を見る', value: false },
      { id: 'reset', type: 'button', label: '建て直す' },
    ],
    grab: (x, y) => !!world && (world.pick(x, y) !== null || inBuilding(x, y)),
    create(kit) {
      let building, scene, balls, timer, shot, aim, isAuto = true, isDone;
      const build = () => {
        building = BUILDINGS[kit.values.building](kit.values.material);
        scene = world = new Scene(new Structure(building.parts, { seed: 7, isAnchor: building.isAnchor }), { popSize: 5 });
        if (kit.width) frame(kit.width, kit.height);
        balls = []; timer = 0.9; shot = 0; isDone = false; aim = { x: 1, y: 2 };
      };
      const frame = (w, h) => {
        const k = Math.min(w / VIEW.width, h / VIEW.height);
        scene.view((w - VIEW.width * k) / 2 - VIEW.left * k, h - Math.max(0.75 * k, 26), k);
      };
      const muzzle = () => { const a = Math.atan2(aim.y - 0.75, aim.x + 2.55); return { x: -2.55 + Math.cos(a) * 0.95, y: 0.75 + Math.sin(a) * 0.95, angle: a }; };
      const fire = (target) => {
        aim = target;
        const from = muzzle(), distance = Math.hypot(target.x - from.x, target.y - from.y);
        balls.push({ from, target, time: 0, duration: 0.05 + distance / 42, weapon: WEAPONS[kit.values.weapon] });
      };
      const land = ({ target, from, weapon }) => {
        const l = Math.hypot(target.x - from.x, target.y - from.y) || 1;
        scene.hit(target.x, target.y, target.z, weapon.radius, weapon.amount, [(target.x - from.x) / l, (target.y - from.y) / l]);
      };
      const autoFire = (dt) => {
        timer -= dt;
        if (!isAuto || timer > 0) return;
        if (shot < building.shots.length) { const [x, y] = building.shots[shot++]; fire({ x, y, z: 0.2 }); timer = 1.15; }
        else if (!isDone) { isDone = true; timer = 5; }
        else build();
      };
      const report = () => {
        const s = scene.structure, standing = s.standing, all = s.chunks.length;
        const moving = scene.bodies.filter((b) => b.phase === 'move').length;
        kit.status(`${TABLE[kit.values.material].name}、支えは${SUPPORT[kit.values.building]}。残った部品 ${standing} / ${all}、切れたつながり ${s.cutBonds} / ${s.bonds.length}、動いている破片 ${moving}`);
      };
      build();
      for (const id of ['building', 'material', 'reset']) kit.on(id, () => { isAuto = false; build(); report(); });
      let said = 0;
      return {
        resize: frame,
        step(dt) {
          autoFire(dt);
          for (const ball of balls) { ball.time += dt; if (ball.time >= ball.duration) land(ball); }
          balls = balls.filter((ball) => ball.time < ball.duration);
          scene.step(dt);
          if ((said -= dt) <= 0) { said = 0.4; report(); }
        },
        down(p) {
          isAuto = false;
          const hit = scene.pick(p.x, p.y), c = scene.camera;
          fire(hit || { x: (p.x - c.x) / c.k, y: (c.y - p.y) / c.k, z: 0.2 });
        },
        draw(ctx, w, h) {
          const colors = kit.colors, [sx, sy] = scene.shakeOffset(), k = scene.camera.k;
          ctx.save(); ctx.translate(sx, sy);
          backdrop(ctx, w, h, scene.camera.y - 1.05 * k, colors);
          scene.draw(ctx, colors, { stressView: kit.values.stress });
          drawCannon(ctx, colors, scene, muzzle());
          for (const ball of balls) drawBall(ctx, colors, scene, ball);
          ctx.restore();
          if (isAuto) kit.text(ctx, '建物に触れると、そこを撃つ', 14, 24, { size: w < 500 ? 13 : 15, weight: 700, color: '#fff', halo: 'rgba(24,28,44,.75)' });
        },
      };
    },
  });

  function inBuilding(px, py) {
    const c = world.camera, x = (px - c.x) / c.k, y = (c.y - py) / c.k;
    return x > -1 && x < 8.4 && y > 0 && y < 6.8;
  }

  function drawCannon(ctx, colors, scene, { angle }) {
    const k = scene.camera.k, [x, y] = scene.screen(-2.55, 0.75), iron = mix(colors.metal, '#1d2440', 0.55);
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#2a2430'; ctx.lineJoin = 'round';
    ctx.save(); ctx.translate(x, y); ctx.rotate(-angle);
    ctx.fillStyle = iron; ctx.beginPath(); ctx.moveTo(-0.45 * k, -0.24 * k); ctx.lineTo(0.9 * k, -0.17 * k); ctx.lineTo(0.9 * k, 0.17 * k); ctx.lineTo(-0.45 * k, 0.24 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = mix(colors.metal, '#ffffff', 0.15); ctx.fillRect(0.76 * k, -0.22 * k, 0.16 * k, 0.44 * k); ctx.strokeRect(0.76 * k, -0.22 * k, 0.16 * k, 0.44 * k);
    ctx.restore();
    ctx.fillStyle = colors.wood; ctx.beginPath(); ctx.moveTo(x - 0.55 * k, y + 0.5 * k); ctx.lineTo(x + 0.1 * k, y + 0.02 * k); ctx.lineTo(x + 0.45 * k, y + 0.5 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = mix(colors.wood, '#000000', 0.2); ctx.beginPath(); ctx.arc(x, y + 0.36 * k, 0.38 * k, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(x - Math.cos(a) * 0.38 * k, y + 0.36 * k - Math.sin(a) * 0.38 * k); ctx.lineTo(x + Math.cos(a) * 0.38 * k, y + 0.36 * k + Math.sin(a) * 0.38 * k); } ctx.stroke();
  }

  function drawBall(ctx, colors, scene, { from, target, time, duration, weapon }) {
    const t = clamp(time / duration), arc = Math.sin(t * Math.PI) * 0.18, at = (u) => scene.screen(lerp(from.x, target.x, u), lerp(from.y, target.y, u) + arc);
    const [x, y] = at(t), tail = at(Math.max(0, t - 0.3)), size = Math.max(2.5, weapon.size * scene.camera.k / 40);
    ctx.strokeStyle = 'rgba(255,246,207,.85)'; ctx.lineWidth = size * 1.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(...tail); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#2a2430'; ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fill();
    if (t < 0.4) { const [mx, my] = scene.screen(from.x, from.y); ctx.fillStyle = '#fff6cf'; ctx.beginPath(); ctx.arc(mx, my, scene.camera.k * 0.32 * (1 - t), 0, 7); ctx.fill(); }
  }
}
