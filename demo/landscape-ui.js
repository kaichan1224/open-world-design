// 横に持った端末を実寸の比率で描き、親指が届くか、手で隠れるかを見せる図。
// 配置の表と判定の数字は TouchLayout.cs、ThumbReach.cs、ViewAngle.cs と同じ。
{
  const { clamp, lerp, random } = DemoKit;
  const TAU = Math.PI * 2;
  let geometry = null; // 描いた端末の位置。最初に描くまでは無い

  // 幅と高さ（mm）、欠けの幅、下の線の高さ。機種の寸法は目安
  const DEVICES = {
    tall: { name: '電話 19.5:9', size: [141, 65], notch: 9.8, home: 3.5, corner: 7 },
    taller: { name: '電話 20:9', size: [152, 68.5], notch: 7, home: 2.6, corner: 6 },
    old: { name: '電話 16:9', size: [122, 68.5], notch: 0, home: 0, corner: 1.5 },
    fold: { name: '折りたたみ 6:5', size: [148, 123], notch: 0, home: 3.3, corner: 4 },
    tablet: { name: 'タブレット 4:3', size: [230, 172], notch: 0, home: 3.8, corner: 6 },
  };
  // [名前, 角, 内側へ x, y, 直径]
  const LAYOUT = [
    ['Main', 'low', 21, 17, 15], ['Dodge', 'low', 18, 33, 11], ['Jump', 'low', 31.5, 29, 11], ['Skill', 'low', 37, 15.5, 11],
    ['Low', 'low', 6, 38.5, 11], ['Aim', 'low', 28, 43, 10], ['Menu', 'high', 6, 6.5, 8], ['Map', 'high', 17, 6.5, 8],
  ];
  const FACES = {
    walk: { Main: ['talk', '話す'], Jump: ['jump', '跳ぶ'], Dodge: ['dodge', '回避'], Low: ['crouch', 'しゃがむ'] },
    fight: { Main: ['attack', '攻撃'], Jump: ['jump', '跳ぶ'], Dodge: ['dodge', '回避'], Low: ['crouch', 'しゃがむ'], Skill: ['skill', '技'], Aim: ['aim', '注目'] },
    swim: { Jump: ['ashore', '岸へ'], Low: ['dive', '潜る'] },
    climb: { Jump: ['climb', '登る'], Low: ['drop', '降りる'] },
  };
  const COMMON = { Menu: ['menu', '一覧'], Map: ['map', '地図'] };
  const SCENES = { walk: '歩き', fight: '戦闘', swim: '泳ぎ', climb: '登り' };
  const EASY = '#2f9e7c', REACH = '#d9951f';

  const gripHeight = (h) => 14 + Math.max(0, h - 80) * 0.55;
  const verticalAngle = (aspect) => {
    const height = Math.min(Math.tan(22.5 / 180 * Math.PI) * Math.max(1, 16 / 9 / aspect), 1 / aspect);
    return Math.atan(height) * 2;
  };

  /** mm で置いたボタンの一覧。y は上から */
  function place(device, layout, notchSide) {
    const [w, h] = device.size, side = device.notch;
    if (layout === 'hand') {
      const lift = gripHeight(h) - 14;
      return LAYOUT.map(([id, corner, x, y, d]) => ({ id, corner, r: d / 2, x: w - side - x, y: corner === 'high' ? y : h - device.home - y - lift }));
    }
    // 16:9 の電話で決めた位置を、画面の割合のまま写した置き方。欠けも手の高さも見ていない
    const [bw, bh] = DEVICES.old.size, k = h / bh;
    return LAYOUT.map(([id, corner, x, y, d]) => ({ id, corner, r: d / 2 * k, x: w * (1 - x / bw), y: corner === 'high' ? y * k : h - y * k }));
  }

  // ---- 絵 ----
  const ICONS = {
    attack: (c) => { c.moveTo(-0.5, 0.5); c.lineTo(0.42, -0.42); c.lineTo(0.55, -0.55); c.moveTo(-0.5, 0.12); c.lineTo(-0.12, 0.5); },
    talk: (c) => { c.roundRect(-0.6, -0.5, 1.2, 0.8, 0.22); c.moveTo(-0.2, 0.3); c.lineTo(-0.3, 0.6); c.lineTo(0.1, 0.3); c.moveTo(-0.28, -0.1); c.lineTo(-0.24, -0.1); c.moveTo(0, -0.1); c.lineTo(0.04, -0.1); c.moveTo(0.28, -0.1); c.lineTo(0.32, -0.1); },
    jump: (c) => { c.moveTo(0, 0.2); c.lineTo(0, -0.55); c.moveTo(-0.34, -0.2); c.lineTo(0, -0.55); c.lineTo(0.34, -0.2); c.moveTo(-0.45, 0.5); c.lineTo(0.45, 0.5); },
    dodge: (c) => { c.moveTo(-0.45, -0.42); c.lineTo(-0.05, 0); c.lineTo(-0.45, 0.42); c.moveTo(0.08, -0.42); c.lineTo(0.48, 0); c.lineTo(0.08, 0.42); },
    crouch: (c) => { c.moveTo(-0.4, -0.3); c.lineTo(0, 0.1); c.lineTo(0.4, -0.3); c.moveTo(-0.45, 0.45); c.lineTo(0.45, 0.45); },
    skill: (c) => { for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.27 : 0.62; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } },
    aim: (c) => { c.arc(0, 0, 0.36, 0, TAU); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x * 0.24, y * 0.24); c.lineTo(x * 0.64, y * 0.64); } },
    climb: (c) => { c.moveTo(-0.5, 0.52); c.lineTo(-0.5, 0.14); c.lineTo(-0.1, 0.14); c.lineTo(-0.1, -0.24); c.lineTo(0.3, -0.24); c.lineTo(0.3, -0.58); c.moveTo(0.02, -0.34); c.lineTo(0.3, -0.62); c.lineTo(0.58, -0.34); },
    drop: (c) => { c.moveTo(0, -0.55); c.lineTo(0, 0.25); c.moveTo(-0.34, -0.1); c.lineTo(0, 0.25); c.lineTo(0.34, -0.1); c.moveTo(-0.45, 0.52); c.lineTo(0.45, 0.52); },
    dive: (c) => { c.moveTo(-0.6, -0.35); c.quadraticCurveTo(-0.3, -0.6, 0, -0.35); c.quadraticCurveTo(0.3, -0.1, 0.6, -0.35); c.moveTo(0, -0.08); c.lineTo(0, 0.55); c.moveTo(-0.3, 0.25); c.lineTo(0, 0.55); c.lineTo(0.3, 0.25); },
    ashore: (c) => { c.moveTo(-0.6, 0.35); c.quadraticCurveTo(-0.3, 0.1, 0, 0.35); c.quadraticCurveTo(0.3, 0.6, 0.6, 0.35); c.moveTo(0, 0.05); c.lineTo(0, -0.58); c.moveTo(-0.3, -0.28); c.lineTo(0, -0.58); c.lineTo(0.3, -0.28); },
    menu: (c) => { for (const y of [-0.36, 0, 0.36]) { c.moveTo(-0.45, y); c.lineTo(0.45, y); } },
    map: (c) => { c.moveTo(-0.55, -0.35); c.lineTo(-0.18, -0.5); c.lineTo(0.18, -0.35); c.lineTo(0.55, -0.5); c.lineTo(0.55, 0.35); c.lineTo(0.18, 0.5); c.lineTo(-0.18, 0.35); c.lineTo(-0.55, 0.5); c.closePath(); c.moveTo(-0.18, -0.5); c.lineTo(-0.18, 0.35); c.moveTo(0.18, -0.35); c.lineTo(0.18, 0.5); },
  };
  const icon = (ctx, name, x, y, size, color) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(size, size); ctx.beginPath(); ICONS[name](ctx); ctx.restore();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, size * 0.17); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  };

  const rocks = random(11), GRASS = Array.from({ length: 170 }, () => [(rocks() - 0.5) * 30, rocks() * 34 - 3, 0.5 + rocks() * 0.7]);
  const TREES = [[-6.5, 9], [-9, 15], [7.5, 12], [12, 19], [-15, 24], [4.5, 27], [18, 30], [-4, 34], [-22, 36], [26, 26]];

  function drawScene(ctx, w, h, s) {
    const { scene, yaw, walk, time, angle, c, light } = s;
    const f = h / 2 / Math.tan(angle / 2), pitch = 0.1, eye = 2.3, back = 5.2;
    const sin = Math.sin(yaw), cos = Math.cos(yaw), low = Math.sin(pitch), up = Math.cos(pitch);
    // 主人公の周りを回るカメラ。x は右、z は奥
    const project = (x, y, z) => {
      const rx = x * cos - z * sin, rz = x * sin + z * cos + back, ry = y - eye;
      const depth = rz * up - ry * low;
      return depth < 0.4 ? null : { x: w / 2 + rx / depth * f, y: h / 2 - (ry * up + rz * low) / depth * f, k: f / depth, depth };
    };
    const horizon = h / 2 - Math.tan(pitch) * f;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon); sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const ridge = (color, height, seed, rate) => {
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let x = 0; x <= w + 6; x += 6) {
        const a = yaw + Math.atan((x - w / 2) / f);
        ctx.lineTo(x, horizon - f * height * (0.55 + 0.3 * Math.sin(a * rate + seed) + 0.2 * Math.sin(a * rate * 2.3 + seed * 2)));
      }
      ctx.lineTo(w, h); ctx.fillStyle = color; ctx.fill();
    };
    ctx.fillStyle = c.cloud; ctx.globalAlpha = 0.75;
    for (const [a, y, r] of [[-0.55, 0.3, 26], [0.2, 0.36, 34], [0.85, 0.27, 22], [1.7, 0.33, 30], [-1.5, 0.34, 32]]) {
      const x = w / 2 + Math.tan(clamp(a - yaw, -1.4, 1.4)) * f, k = f / 330;
      for (const [dx, dy, m] of [[-1, 0.2, 0.7], [0, 0, 1], [1, 0.25, 0.65]]) { ctx.beginPath(); ctx.ellipse(x + dx * r * k, horizon - y * f + dy * r * k, r * m * k * 1.2, r * m * k * 0.5, 0, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    ridge(c.hillFar, 0.2, 1, 3.1); ridge(c.hillMid, 0.12, 4, 4.3); ridge(c.hillNear, 0.055, 2, 6.2);

    const isWater = scene === 'swim';
    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, isWater ? c.hillFar : c.groundFar); ground.addColorStop(isWater ? 0.35 : 1, isWater ? c.water : c.groundNear); if (isWater) ground.addColorStop(1, '#175a80');
    ctx.fillStyle = ground; ctx.fillRect(0, horizon, w, h - horizon);

    const shape = (points, color) => { const p = points.map((v) => project(...v)); if (p.some((v) => !v)) return; ctx.beginPath(); p.forEach((v, i) => ctx[i ? 'lineTo' : 'moveTo'](v.x, v.y)); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); };
    const move = scene === 'climb' || isWater ? 0 : walk;
    const wrap = (z, length) => ((z - move) % length + length) % length - 3;

    if (isWater) {
      shape([[-40, 0.1, 13], [-9, 0.1, 9.5], [4, 0.1, 10.5], [40, 0.1, 12], [40, 0.1, 60], [-40, 0.1, 60]], '#e8d8a4');
      shape([[-40, 0.25, 15.5], [-8, 0.25, 11.6], [5, 0.25, 12.4], [40, 0.25, 15], [40, 0.25, 60], [-40, 0.25, 60]], c.groundFar);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 26; i++) {
        const x = ((i * 37) % 23 - 11) * 1.1, z = ((i * 53) % 90) / 9 - 1.5, p = project(x, 0, z); if (!p) continue;
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(time * 1.6 + i); ctx.beginPath(); ctx.moveTo(p.x - p.k * 0.35, p.y); ctx.quadraticCurveTo(p.x, p.y - p.k * 0.05, p.x + p.k * 0.35, p.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (scene !== 'climb') {
      const path = []; for (let i = 0; i <= 14; i++) path.push([i * 2.6 - 3, Math.sin((i * 2.6 - 3 + move) * 0.12) * 1.3 + 0.3]);
      const left = path.map(([z, x]) => [x - 0.9, 0, z]), right = path.map(([z, x]) => [x + 0.9, 0, z]).reverse();
      ctx.globalAlpha = 0.9; shape([...left, ...right], light ? '#dcc795' : '#5c6d6a'); ctx.globalAlpha = 1;
      ctx.strokeStyle = c.grass; ctx.lineCap = 'round';
      for (const [x, z0, size] of GRASS) {
        const z = wrap(z0, 34); if (Math.abs(x) < 1.7) continue;
        const p = project(x, 0, z); if (!p || p.x < -20 || p.x > w + 20) continue;
        ctx.globalAlpha = clamp(1.5 - p.depth / 26); ctx.lineWidth = Math.max(0.8, p.k * 0.022); ctx.beginPath();
        for (const d of [-0.09, 0, 0.09]) { ctx.moveTo(p.x + d * p.k, p.y); ctx.lineTo(p.x + (d * 1.9 + 0.05 * Math.sin(time * 2 + x)) * p.k, p.y - 0.26 * size * p.k); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const items = [];
    if (scene !== 'climb') for (const [x, z0] of TREES) { const z = isWater ? z0 + 9 : wrap(z0, 40); items.push([x, z, (p) => {
      const k = p.k; ctx.fillStyle = c.wood; ctx.beginPath(); ctx.moveTo(p.x - 0.16 * k, p.y); ctx.lineTo(p.x - 0.09 * k, p.y - 1.5 * k); ctx.lineTo(p.x + 0.09 * k, p.y - 1.5 * k); ctx.lineTo(p.x + 0.18 * k, p.y); ctx.fill();
      for (const [dx, dy, r, color] of [[0.35, -1.7, 0.75, c.grass], [-0.4, -1.75, 0.8, c.grass], [0, -2.3, 0.95, c.groundNear], [-0.2, -2.5, 0.55, c.groundFar]]) { ctx.beginPath(); ctx.arc(p.x + dx * k, p.y + dy * k, r * k, 0, TAU); ctx.fillStyle = color; ctx.fill(); }
    }]); }
    if (scene === 'walk') items.push([1.5, 1.7, (p) => drawPerson(ctx, p, { facing: 'front', coat: '#c9803a', dark: '#7d4c22', hair: '#e7d7b2', time })]);
    if (scene === 'fight') items.push([-0.3, 3.1, (p) => drawGolem(ctx, p, time)]);
    items.push([0, 0, (p) => { if (scene !== 'climb') drawPerson(ctx, p, { facing: 'back', coat: c.cloth, dark: '#22406e', hair: c.hair, time, walk, isMoving: s.isMoving, mode: scene }); }]);
    if (scene === 'fight') { const p = project(-0.1, 0, 0.9); ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.26); ctx.beginPath(); ctx.arc(0, 0, p.k * 1.35, 0, TAU); ctx.fillStyle = '#ff5a36'; ctx.globalAlpha = 0.24 + 0.12 * Math.sin(time * 5); ctx.fill(); ctx.globalAlpha = 0.95; ctx.strokeStyle = '#ff5a36'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1; }
    items.map(([x, z, paint]) => [project(x, isWater && z === 0 ? 0 : isWater ? 0.25 : 0, z), paint]).filter(([p]) => p).sort((a, b) => b[0].depth - a[0].depth).forEach(([p, paint]) => paint(p));

    if (scene === 'climb') {
      const p = project(0, 0, 0), k = p.k, edge = (x) => p.y - k * (2.75 + 0.18 * Math.sin(x / k * 1.7 + 1) + 0.1 * Math.sin(x / k * 4.1)), shift = -Math.tan(yaw) * k * 1.2;
      ctx.beginPath(); ctx.moveTo(-10, h + 10); for (let x = -10; x <= w + 10; x += 8) ctx.lineTo(x, edge(x - w / 2 - shift)); ctx.lineTo(w + 10, h + 10);
      const wall = ctx.createLinearGradient(0, p.y - 3 * k, 0, h); wall.addColorStop(0, light ? '#b9a68c' : '#5a6379'); wall.addColorStop(1, light ? '#7d6d5c' : '#343d52'); ctx.fillStyle = wall; ctx.fill();
      ctx.save(); ctx.clip(); ctx.strokeStyle = light ? '#6b5c4c' : '#252d40'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      const dice = random(5); for (let i = 0; i < 90; i++) { const x = w / 2 + shift + (dice() - 0.5) * k * 9, y = p.y - dice() * k * 3.6 + k * 0.9, l = (0.15 + dice() * 0.5) * k; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (dice() - 0.5) * l * 0.5); ctx.lineTo(x + l * 1.1, y + l * 0.3); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.restore();
      ctx.beginPath(); for (let x = -10; x <= w + 10; x += 8) ctx[x < 0 ? 'moveTo' : 'lineTo'](x, edge(x - w / 2 - shift)); ctx.strokeStyle = c.groundNear; ctx.lineWidth = Math.max(4, k * 0.14); ctx.stroke();
      drawPerson(ctx, { x: w / 2 + shift * 0.2, y: p.y - k * 0.35, k }, { facing: 'back', coat: c.cloth, dark: '#22406e', hair: c.hair, time, walk, isMoving: s.isMoving, mode: 'climb' });
    }
  }

  /** 後ろ姿か正面の人。1 が 1m */
  function drawPerson(ctx, p, o) {
    const swing = o.isMoving ? Math.sin(o.walk * 4.2) : 0, isClimb = o.mode === 'climb', isSwim = o.mode === 'swim';
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k);
    if (isSwim) { ctx.translate(0, 1.15 + 0.03 * Math.sin(o.time * 2)); ctx.beginPath(); ctx.rect(-2, -3, 4, 1.85 - 0.03 * Math.sin(o.time * 2)); ctx.clip(); }
    else if (!isClimb) { ctx.beginPath(); ctx.ellipse(0, 0, 0.42, 0.1, 0, 0, TAU); ctx.fillStyle = '#0b1a2e'; ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1; ctx.translate(0, -Math.abs(swing) * 0.03); }
    const line = (points, width, color) => { ctx.beginPath(); points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); };
    const skin = '#f2c6a8', boot = '#6b4423';
    const leg = (x, lift, out) => { line([[x, -0.78], [x + out, -0.42 - lift * 0.4], [x + out * 0.7, -0.12 - lift]], 0.135, o.dark); line([[x + out * 0.8, -0.3 - lift * 0.8], [x + out * 0.7, -0.07 - lift]], 0.145, boot); };
    if (isClimb) { leg(-0.1, 0.3 + swing * 0.14, -0.16); leg(0.1, 0.12 - swing * 0.14, 0.14); } else { leg(-0.1, Math.max(0, swing) * 0.16, -0.01); leg(0.1, Math.max(0, -swing) * 0.16, 0.01); }
    const arm = (side, wave) => {
      const hand = isClimb ? [side * 0.36, -1.72 - wave * 0.16] : isSwim ? [side * 0.55, -1.12 + wave * 0.05] : [side * (0.31 + 0.02 * wave), -0.72 - Math.abs(wave) * 0.05];
      const elbow = isClimb ? [side * 0.4, -1.4] : isSwim ? [side * 0.38, -1.12] : [side * 0.33, -0.98];
      line([[side * 0.19, -1.22], elbow], 0.115, o.coat); line([elbow, hand], 0.095, o.coat); ctx.beginPath(); ctx.arc(...hand, 0.06, 0, TAU); ctx.fillStyle = skin; ctx.fill();
    };
    arm(-1, swing); arm(1, -swing);
    ctx.beginPath(); ctx.moveTo(-0.2, -1.29); ctx.quadraticCurveTo(0, -1.35, 0.2, -1.29); ctx.lineTo(0.16, -0.95); ctx.lineTo(0.25, -0.66); ctx.quadraticCurveTo(0, -0.6, -0.25, -0.66); ctx.lineTo(-0.16, -0.95); ctx.closePath(); ctx.fillStyle = o.coat; ctx.fill();
    line([[-0.16, -0.94], [0.16, -0.94]], 0.05, '#7a4a22');
    if (o.facing === 'back') {
      line([[0, -0.9], [0, -0.64]], 0.015, o.dark);
      if (!isSwim) { line([[-0.2, -1.36], [0.2, -0.86]], 0.05, '#8d9bab'); line([[-0.26, -1.43], [-0.2, -1.36]], 0.04, '#7a4a22'); line([[-0.25, -1.32], [-0.15, -1.4]], 0.03, '#d9a441'); }
      line([[-0.13, -1.31], [0.13, -1.31]], 0.09, '#ff5a36');
      ctx.fillStyle = o.hair; ctx.beginPath(); ctx.ellipse(0, -1.47, 0.152, 0.17, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.05, -1.55); ctx.quadraticCurveTo(-0.13 - swing * 0.05, -1.3, -0.03 + swing * 0.08 + Math.sin(o.time * 2) * 0.02, -1.06); ctx.quadraticCurveTo(0.12 + swing * 0.03, -1.3, 0.05, -1.55); ctx.fill();
      line([[-0.045, -1.52], [0.045, -1.52]], 0.035, '#ff5a36');
      ctx.beginPath(); ctx.arc(0, -1.47, 0.115, -2.5, -0.9); ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.3; ctx.lineWidth = 0.02; ctx.stroke(); ctx.globalAlpha = 1;
    } else {
      line([[-0.03, -1.32], [0.03, -1.32]], 0.09, skin);
      ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(0, -1.46, 0.125, 0.15, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = o.hair; ctx.beginPath(); ctx.moveTo(-0.15, -1.42); ctx.quadraticCurveTo(-0.17, -1.66, 0, -1.66); ctx.quadraticCurveTo(0.17, -1.66, 0.15, -1.42); ctx.quadraticCurveTo(0.12, -1.54, 0.02, -1.55); ctx.quadraticCurveTo(-0.1, -1.54, -0.15, -1.42); ctx.fill();
      ctx.fillStyle = '#33291f'; for (const x of [-0.05, 0.05]) { ctx.beginPath(); ctx.ellipse(x, -1.45, 0.014, 0.024, 0, 0, TAU); ctx.fill(); }
      line([[-0.025, -1.38], [0.025, -1.38]], 0.012, '#a3543c');
    }
    ctx.restore();
    if (isSwim) { ctx.strokeStyle = '#ffffff'; for (const [r, alpha] of [[0.5, 0.8], [0.8, 0.4]]) { const grow = r + 0.06 * Math.sin(o.time * 2 + r * 5); ctx.globalAlpha = alpha; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, grow * p.k, grow * p.k * 0.2, 0, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1; }
  }

  function drawGolem(ctx, p, time) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k);
    ctx.beginPath(); ctx.ellipse(0, 0, 0.95, 0.2, 0, 0, TAU); ctx.fillStyle = '#0b1a2e'; ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; ctx.translate(0, Math.sin(time * 2.2) * 0.04);
    const stone = (points, color) => { ctx.beginPath(); points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#3a4658'; ctx.lineWidth = 0.03; ctx.lineJoin = 'round'; ctx.stroke(); };
    const lift = 0.35 + 0.25 * Math.sin(time * 2.2);
    stone([[-0.55, 0], [-0.62, -0.5], [-0.2, -0.55], [-0.16, 0]], '#6f7d90'); stone([[0.55, 0], [0.62, -0.5], [0.2, -0.55], [0.16, 0]], '#66748a');
    stone([[-1.35, -0.25 - lift], [-1.42, -0.8 - lift], [-0.85, -1.5], [-0.62, -1.25], [-0.95, -0.2 - lift]], '#7b899c'); stone([[1.3, -0.15], [1.4, -0.7], [0.85, -1.5], [0.62, -1.25], [0.92, -0.1]], '#66748a');
    stone([[-0.75, -0.5], [-0.95, -1.35], [-0.45, -1.85], [0.45, -1.85], [0.95, -1.35], [0.7, -0.5]], '#8593a6'); stone([[-0.95, -1.35], [-0.45, -1.85], [0, -1.5], [-0.3, -1.1]], '#9aa7b8');
    stone([[-0.32, -1.72], [-0.36, -2.1], [0, -2.28], [0.36, -2.1], [0.32, -1.72]], '#97a4b5');
    ctx.fillStyle = '#ffb13d'; for (const x of [-0.14, 0.14]) { ctx.beginPath(); ctx.ellipse(x, -1.95, 0.07, 0.035, 0, 0, TAU); ctx.fill(); } ctx.beginPath(); ctx.moveTo(-0.14, -1.05); ctx.lineTo(0, -1.3); ctx.lineTo(0.14, -1.05); ctx.lineTo(0, -0.8); ctx.fill();
    ctx.restore();
  }

  DemoKit.mount('landscape-ui', {
    label: '横に持ったスマートフォンのゲーム画面。親指の届く範囲を重ね、届かないボタンと、手で隠れる表示を赤で示す',
    height: (w) => (w < 560 ? 318 : Math.min(480, w * 0.64)),
    controls: [
      { id: 'scene', type: 'choice', label: '場面', value: 'fight', options: Object.entries(SCENES) },
      { id: 'device', type: 'choice', label: '画面', value: 'tall', options: [['tall', '19.5:9'], ['taller', '20:9'], ['old', '16:9'], ['fold', '折りたたみ'], ['tablet', 'タブレット']] },
      { id: 'layout', type: 'choice', label: '置き方', value: 'hand', options: [['hand', '手に合わせる'], ['share', '画面の割合で置く']] },
      { id: 'notch', type: 'choice', label: '欠けの側', value: 'left', options: [['left', '左'], ['right', '右']] },
      { id: 'thumb', type: 'range', label: '親指の長さ', min: 50, max: 80, step: 1, value: 64, unit: 'mm' },
      { id: 'hands', type: 'toggle', label: '手と届く範囲を重ねる', value: true },
    ],
    grab: (x, y) => geometry && x > geometry.x && x < geometry.x + geometry.w && y > geometry.y && y < geometry.y + geometry.h,
    create(kit) {
      const state = { yaw: 0, walk: 0, time: 0.6, stick: null, look: null, pressed: null, buttons: [] };
      const v = kit.values;
      const mmOf = (p) => ({ x: (p.x - geometry.x) / geometry.scale, y: (p.y - geometry.y) / geometry.scale });
      return {
        step(dt) {
          state.time += dt;
          const wanted = state.stick ? clamp((Math.hypot(state.stick.dx, state.stick.dy) - 1.2) / 7.8) : v.scene === 'fight' ? 0 : 0.45;
          state.isMoving = wanted > 0.05; state.walk += dt * wanted * 2.6;
          if (state.stick) state.yaw += dt * state.stick.dx / 9 * 0.5;
        },
        down(p) {
          const m = mmOf(p); state.pressed = state.buttons.find((b) => Math.hypot(b.x - m.x, b.y - m.y) < b.r + 1.5)?.id ?? null;
          if (!state.pressed && m.x < DEVICES[v.device].size[0] * 0.42) state.stick = { x: m.x, y: m.y, dx: 0, dy: 0 }; else state.look = m;
        },
        move(p) {
          const m = mmOf(p);
          if (state.stick) { let dx = m.x - state.stick.x, dy = m.y - state.stick.y; const l = Math.hypot(dx, dy); if (l > 14.4) { state.stick.x += dx * (1 - 14.4 / l); state.stick.y += dy * (1 - 14.4 / l); dx = m.x - state.stick.x; dy = m.y - state.stick.y; } state.stick.dx = dx; state.stick.dy = dy; }
          else if (state.look) { state.yaw += (m.x - state.look.x) * 2.4 / 180 * Math.PI; state.look = m; }
        },
        up() { state.stick = state.look = state.pressed = null; },
        draw(ctx, w, h) {
          const c = kit.colors, device = DEVICES[v.device], [mw, mh] = device.size, bezel = 3.2, isPhone = mh < 80;
          const scale = Math.min((w - 20) / (mw + bezel * 2), (h - 66) / (mh + bezel * 2)), pw = mw * scale, ph = mh * scale;
          geometry = { x: (w - pw) / 2, y: Math.max(56 + bezel * scale, (h - ph) / 2), w: pw, h: ph, scale };
          const X = (x) => geometry.x + x * scale, Y = (y) => geometry.y + y * scale;
          const light = getComputedStyle(document.documentElement).colorScheme !== 'dark';

          ctx.beginPath(); ctx.roundRect(X(-bezel), Y(-bezel), pw + bezel * 2 * scale, ph + bezel * 2 * scale, (device.corner + bezel) * scale); ctx.fillStyle = '#111a28'; ctx.fill(); ctx.strokeStyle = c.muted; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.save(); ctx.beginPath(); ctx.roundRect(X(0), Y(0), pw, ph, device.corner * scale); ctx.clip();
          const angle = verticalAngle(mw / mh);
          ctx.save(); ctx.translate(X(0), Y(0)); drawScene(ctx, pw, ph, { scene: v.scene, yaw: state.yaw, walk: state.walk, time: state.time, isMoving: state.isMoving, angle, c, light }); ctx.restore();

          // 手の形。右は主なボタン、左はスティックへ伸ばす
          const grip = mh - gripHeight(mh), pivots = [[-6, grip], [mw + 6, grip]];
          const buttons = place(device, v.layout).filter((b) => FACES[v.scene][b.id] || COMMON[b.id]);
          state.buttons = buttons;
          const rest = { x: device.notch + 22, y: Math.min(mh - device.home - 18, grip - 4) }, stick = state.stick || { ...rest, dx: 0, dy: 0 };
          const goal = buttons.find((b) => b.id === (state.pressed || 'Main')) || buttons.find((b) => b.id === 'Low');
          const reachTo = ([x, y], target) => { const dx = target.x - x, dy = target.y - y, l = Math.hypot(dx, dy), k = Math.min(1, v.thumb * 1.12 / l); return [x + dx * k, y + dy * k]; };
          const thumbs = [[pivots[0], reachTo(pivots[0], { x: stick.x + stick.dx, y: stick.y + stick.dy })], [pivots[1], reachTo(pivots[1], goal)]];
          const zoneOf = (b) => { const d = Math.hypot(pivots[1][0] - b.x, pivots[1][1] - b.y) / v.thumb; return d <= 0.82 ? 'easy' : d <= 1.12 ? 'reach' : 'far'; };
          const covered = (x, y) => thumbs.some(([[ax, ay], [bx, by]]) => { const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)); return Math.hypot(x - lerp(ax, bx, t), y - lerp(ay, by, t)) < lerp(12, 8, t); });

          if (v.hands) for (const [a, b] of pivots) for (const [ratio, color, alpha] of [[1.12, REACH, 0.1], [0.82, EASY, 0.16]]) {
            ctx.beginPath(); ctx.arc(X(a), Y(b), v.thumb * ratio * scale, 0, TAU); ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = 1; ctx.setLineDash(ratio > 1 ? [5, 5] : []); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
          }

          // 見るだけの表示。隠れたら赤で囲む
          const hud = [], isHand = v.layout === 'hand', safe = isHand ? device.notch : 0, k = isHand ? 1 : mh / 68.5;
          if (v.scene === 'fight' || v.scene === 'climb') hud.push(isHand ? { name: '体力', x: safe + 4, y: 4, w: 30, h: 3.4, kind: 'bar', color: '#4fd08a', value: 0.62 } : { name: '体力', x: 5 * k, y: mh - 15 * k, w: 30 * k, h: 3.4 * k, kind: 'bar', color: '#4fd08a', value: 0.62 });
          if (v.scene === 'fight') hud.push({ name: '敵の体力', x: mw / 2 - 20 * k, y: 5 * k, w: 40 * k, h: 2.6 * k, kind: 'bar', color: '#ff7a5c', value: 0.8 });
          if (v.scene === 'swim') hud.push({ name: '息', x: mw / 2 - 26, y: mh * 0.6, w: 14, h: 2.6, kind: 'bar', color: '#bfefff', value: 0.7 });
          if (v.scene === 'walk') hud.push({ name: '字幕', x: mw / 2 - 23, y: mh - device.home - 9.5, w: 46, h: 6.5, kind: 'text', text: '橋の向こうで待ってるよ' });
          const hiddenHud = [];
          for (const item of hud) {
            let hit = 0; for (let i = 0; i < 12; i++) hit += covered(item.x + item.w * (i + 0.5) / 12, item.y + item.h / 2);
            const isHidden = v.hands && hit >= 3; if (isHidden) hiddenHud.push(item.name);
            const x = X(item.x), y = Y(item.y), iw = item.w * scale, ih = Math.max(5, item.h * scale);
            ctx.beginPath(); ctx.roundRect(x, y, iw, ih, Math.min(ih / 2, 6)); ctx.fillStyle = '#0b1626'; ctx.globalAlpha = 0.72; ctx.fill(); ctx.globalAlpha = 1;
            if (item.kind === 'bar') { ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, (iw - 3) * item.value, ih - 3, ih / 2); ctx.fillStyle = item.color; ctx.fill(); }
            else kit.text(ctx, item.text, x + iw / 2, y + ih / 2 + 0.5, { size: clamp(2.9 * scale, 8, 15), align: 'center', color: '#ffffff' });
            item.box = [x, y, iw, ih, isHidden];
          }

          // スティック。触るまでは薄く出す
          ctx.globalAlpha = state.stick ? 0.95 : 0.55; ctx.beginPath(); ctx.arc(X(stick.x), Y(stick.y), 9 * scale, 0, TAU); ctx.fillStyle = '#0b1626'; ctx.save(); ctx.globalAlpha *= 0.45; ctx.fill(); ctx.restore(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
          const l = Math.hypot(stick.dx, stick.dy), limit = Math.min(1, 9 / (l || 1)); ctx.beginPath(); ctx.arc(X(stick.x + stick.dx * limit), Y(stick.y + stick.dy * limit), 4.2 * scale, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.globalAlpha = 1;

          // ボタン。届きやすさは縁の色と、届かない物の印の両方で示す
          const count = { easy: [], reach: [], far: [] }, blocked = [];
          for (const b of buttons) {
            const [art, label] = FACES[v.scene][b.id] || COMMON[b.id], isTop = b.corner === 'high', zone = isTop ? 'top' : zoneOf(b);
            const isUnsafe = b.x + b.r > mw - (v.notch === 'right' ? device.notch : 0) + 0.01 && Math.abs(b.y - mh / 2) < 19 + b.r;
            if (!isTop) count[zone].push(label); if (isUnsafe && !isTop) blocked.push(label);
            const isBad = v.hands && (zone === 'far' || isUnsafe), x = X(b.x), y = Y(b.y), r = b.r * scale, isMain = b.id === 'Main';
            ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = state.pressed === b.id ? c.hot : isMain ? '#d8431f' : '#0b1626'; ctx.globalAlpha = isMain || state.pressed === b.id ? 0.92 : 0.66; ctx.fill(); ctx.globalAlpha = 1;
            ctx.strokeStyle = !v.hands || isTop ? '#ffffff' : isBad ? '#ff4b2b' : zone === 'easy' ? '#5fe0b4' : '#ffc14d'; ctx.lineWidth = isBad ? 3 : 2; ctx.stroke();
            const showsLabel = r > 21;
            icon(ctx, art, x, y - (showsLabel ? r * 0.17 : 0), r * (showsLabel ? 0.62 : 0.74), '#ffffff');
            if (showsLabel) kit.text(ctx, label, x, y + r * 0.58, { size: clamp(r * 0.36, 9, 12.5), align: 'center', color: '#ffffff' });
            if (isBad) { const s = Math.max(5, r * 0.32), bx = x + r * 0.72, by = y - r * 0.72; ctx.beginPath(); ctx.arc(bx, by, s, 0, TAU); ctx.fillStyle = '#ff4b2b'; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); for (const d of [-1, 1]) { ctx.moveTo(bx - s * 0.4 * d, by - s * 0.4); ctx.lineTo(bx + s * 0.4 * d, by + s * 0.4); } ctx.stroke(); }
          }

          if (v.hands) for (const [[ax, ay], [bx, by]] of thumbs) {
            const a = Math.atan2(by - ay, bx - ax), r0 = 11 * scale, r1 = 7.2 * scale, x0 = X(ax), y0 = Y(ay), x1 = X(bx), y1 = Y(by);
            ctx.beginPath(); ctx.arc(x1, y1, r1, a - Math.PI / 2, a + Math.PI / 2); ctx.lineTo(x0 - Math.sin(a) * r0, y0 + Math.cos(a) * r0); ctx.arc(x0, y0, r0, a + Math.PI / 2, a + Math.PI * 1.5); ctx.closePath();
            ctx.fillStyle = '#f0c2a2'; ctx.globalAlpha = 0.66; ctx.fill(); ctx.globalAlpha = 0.9; ctx.strokeStyle = '#8c5a3e'; ctx.lineWidth = 1.6; ctx.stroke();
            ctx.save(); ctx.translate(x1, y1); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(r1 * 0.32, 0, r1 * 0.5, r1 * 0.52, 0, 0, TAU); ctx.fillStyle = '#ffe9dc'; ctx.globalAlpha = 0.6; ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
          }
          for (const { box: [x, y, iw, ih, isHidden] } of hud) if (isHidden) { ctx.beginPath(); ctx.roundRect(x - 3, y - 3, iw + 6, ih + 6, 7); ctx.strokeStyle = '#ff4b2b'; ctx.lineWidth = 3; ctx.stroke(); }
          if (device.notch) { const nx = v.notch === 'left' ? 2.6 : mw - 2.6 - 4.2; ctx.beginPath(); ctx.roundRect(X(nx), Y(mh / 2 - (isPhone ? 9.5 : 6)), 4.2 * scale, 19 * scale, 2.1 * scale); ctx.fillStyle = '#05080e'; ctx.fill(); }
          if (device.home) { ctx.beginPath(); ctx.roundRect(X(mw / 2 - 18), Y(mh - 1.6), 36 * scale, Math.max(2, 0.8 * scale), 2); ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; }
          ctx.restore();

          const degrees = Math.round(angle * 180 / Math.PI), wide = Math.round(Math.atan(Math.tan(angle / 2) * mw / mh) * 360 / Math.PI), parts = [];
          if (count.far.length) parts.push(`${count.far.join('、')}に、親指が届きません`);
          if (blocked.length) parts.push(`${blocked.join('、')}が、${device.notch ? '画面の欠けに重なります' : '画面の端で切れます'}`);
          if (count.reach.length) parts.push(`${count.reach.join('、')}は、伸ばせば届きます`);
          if (!count.far.length && !count.reach.length && !blocked.length) parts.push('全部のボタンに、楽に届きます');
          if (hiddenHud.length) parts.push(`${hiddenHud.join('、')}が手で隠れます`);
          kit.status(`${SCENES[v.scene]}（${device.name}）: ${parts.join('。')}。画角は縦${degrees}度、横${wide}度。`);
        },
      };
    },
  });
}
