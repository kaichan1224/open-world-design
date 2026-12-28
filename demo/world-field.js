// 図: 1つの場を、草、火、落ち葉、スカーフが一緒に読む。上から見た小さな集落で、壁を壊すと風の通り道が変わる
{
  const { clamp, lerp } = DemoKit;
  const NX = 96, NY = 54, CELL = 0.5; // 48m × 27m
  const at = (x, y) => x + y * NX;
  const WALLS = [
    [10, 6, 3, 17], [10, 31, 3, 17], [24, 8, 16, 3], [24, 11, 3, 13], [37, 11, 3, 7], [37, 25, 3, 8],
    [24, 30, 16, 3], [52, 20, 3, 26], [66, 8, 18, 3], [66, 11, 3, 10], [81, 11, 3, 18],
  ];
  const CRATES = [[30, 20], [32, 21], [31, 23], [58, 34], [60, 35], [73, 17], [75, 18]];

  /** 圧力で行き先をならす、いちばん単純な流体。C# と同じ順番: 運ぶ → 力 → 広がりを消す */
  class Air {
    constructor() {
      this.u = new Float32Array(NX * NY); this.v = new Float32Array(NX * NY);
      this.nu = new Float32Array(NX * NY); this.nv = new Float32Array(NX * NY);
      this.p = new Float32Array(NX * NY); this.solid = new Uint8Array(NX * NY);
    }
    sample(field, x, y) {
      x = clamp(x, 0, NX - 1.001); y = clamp(y, 0, NY - 1.001);
      const i = x | 0, j = y | 0, s = x - i, t = y - j, k = at(i, j);
      return lerp(lerp(field[k], field[k + 1], s), lerp(field[k + NX], field[k + NX + 1], s), t);
    }
    step(dt, windU, windV, mover) {
      const { u, v, nu, nv, p, solid } = this;
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        const k = at(x, y);
        if (solid[k]) { nu[k] = nv[k] = 0; continue; }
        const bx = x - u[k] * dt / CELL, by = y - v[k] * dt / CELL;
        nu[k] = this.sample(u, bx, by); nv[k] = this.sample(v, bx, by);
        const edge = Math.min(x, y, NX - 1 - x, NY - 1 - y);
        const pull = edge < 2 ? 1 : 0.35 * dt; // 端は大域の風。中は、ゆっくり引かれる
        nu[k] += (windU - nu[k]) * pull; nv[k] += (windV - nv[k]) * pull;
        if (mover) {
          const d = Math.hypot(x * CELL - mover.x, y * CELL - mover.y);
          if (d < 1.1) { nu[k] = lerp(nu[k], mover.vx, 0.8); nv[k] = lerp(nv[k], mover.vy, 0.8); }
        }
      }
      for (let turn = 0; turn < 24; turn++) for (let color = 0; color < 2; color++) {
        for (let y = 1; y < NY - 1; y++) for (let x = 1 + ((y + color) & 1); x < NX - 1; x += 2) {
          const k = at(x, y);
          if (solid[k]) continue;
          const l = !solid[k - 1], r = !solid[k + 1], b = !solid[k - NX], t = !solid[k + NX], n = l + r + b + t;
          if (!n) continue;
          const spread = (r ? nu[k + 1] : 0) - (l ? nu[k - 1] : 0) + (t ? nv[k + NX] : 0) - (b ? nv[k - NX] : 0);
          p[k] = ((l ? p[k - 1] : 0) + (r ? p[k + 1] : 0) + (b ? p[k - NX] : 0) + (t ? p[k + NX] : 0) - spread * 0.5) / n;
        }
      }
      for (let y = 1; y < NY - 1; y++) for (let x = 1; x < NX - 1; x++) {
        const k = at(x, y);
        if (solid[k]) continue;
        const here = p[k];
        nu[k] -= 0.5 * ((solid[k + 1] ? here : p[k + 1]) - (solid[k - 1] ? here : p[k - 1]));
        nv[k] -= 0.5 * ((solid[k + NX] ? here : p[k + NX]) - (solid[k - NX] ? here : p[k - NX]));
      }
      [this.u, this.nu] = [nu, u]; [this.v, this.nv] = [nv, v];
    }
  }

  DemoKit.mount('world-field', {
    label: '上から見た集落。壁の陰は風が弱く、すき間は速い。草、火、落ち葉、スカーフが同じ風で動く',
    height: (w) => Math.round(w * (w < 560 ? 0.72 : 0.5625)),
    controls: [
      { id: 'tool', type: 'choice', label: '触ると', value: 'break', options: [['break', '壁を壊す'], ['fire', '火を付ける'], ['walk', '人が走る']] },
      { id: 'wind', type: 'range', label: '風の強さ', min: 0, max: 14, step: 0.5, value: 6, unit: 'm/秒' },
      { id: 'show', type: 'toggle', label: '風の速さを色で見る', value: false },
      { id: 'reset', type: 'button', label: '元に戻す' },
    ],
    create(kit) {
      let air, walls, warm, char, state, leaves, chunks, crates, hero, scarf, clock, fuelLeft, broken, isTouched;
      const blades = [];
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 2600; i++) blades.push([random() * NX * CELL, random() * NY * CELL, 0.7 + random() * 0.6, random() * 6.28]);

      const markSolid = () => { air.solid.fill(0); for (const w of walls) if (!w.gone) for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) air.solid[at(x, y)] = 1; };
      const reset = () => {
        air = new Air(); clock = 0; broken = 0; isTouched = false; chunks = [];
        // 壁は、約2mごとに区切っておく。触った区切りだけが壊れる
        walls = WALLS.flatMap(([x, y, w, h]) => {
          const isTall = h > w, count = Math.max(1, Math.round((isTall ? h : w) / 4)), parts = [];
          for (let i = 0; i < count; i++) {
            const a = Math.round((isTall ? h : w) * i / count), b = Math.round((isTall ? h : w) * (i + 1) / count);
            parts.push(isTall ? { x, y: y + a, w, h: b - a } : { x: x + a, y, w: b - a, h });
          }
          return parts;
        });
        warm = new Float32Array(NX * NY); char = new Float32Array(NX * NY); state = new Uint8Array(NX * NY).fill(1);
        for (let y = 24; y < 29; y++) for (let x = 0; x < NX; x++) state[at(x, y)] = 0; // 道は燃えない
        crates = CRATES.map(([x, y]) => ({ x, y, warm: 0, char: 0, burning: false }));
        leaves = Array.from({ length: 90 }, () => ({ x: random() * NX * CELL, y: random() * NY * CELL, spin: random() * 6 }));
        hero = { x: 22, y: 13.2, vx: 0, vy: 0, tx: 22, ty: 13.2, turn: 0 };
        scarf = Array.from({ length: 9 }, (_, i) => ({ x: hero.x + i * 0.22, y: hero.y }));
        markSolid();
        for (let i = 0; i < 90; i++) air.step(1 / 30, kit.values.wind ?? 6, 0);
      };

      const isBlocked = (x, y) => air.solid[at(clamp(Math.floor(x / CELL), 0, NX - 1), clamp(Math.floor(y / CELL), 0, NY - 1))] === 1;
      const windAt = (x, y) => [air.sample(air.u, x / CELL - 0.5, y / CELL - 0.5), air.sample(air.v, x / CELL - 0.5, y / CELL - 0.5)];

      const breakAt = (x, y) => {
        const wall = walls.find((w) => !w.gone && x >= w.x * CELL - 0.6 && x <= (w.x + w.w) * CELL + 0.6 && y >= w.y * CELL - 0.6 && y <= (w.y + w.h) * CELL + 0.6);
        if (!wall) return false;
        wall.gone = true; broken++;
        for (let i = 0; i < 26; i++) {
          const cx = (wall.x + random() * wall.w) * CELL, cy = (wall.y + random() * wall.h) * CELL, a = random() * 6.28, s = 1 + random() * 5;
          chunks.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 0.5 + random() * 2, vz: 1 + random() * 3, r: 0.1 + random() * 0.22, spin: random() * 6 });
        }
        if (chunks.length > 260) chunks.splice(0, chunks.length - 260);
        markSolid();
        return true;
      };
      const ignite = (x, y, r = 0.9) => {
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (state[at(i, j)] === 1 && !air.solid[at(i, j)] && Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) < r) state[at(i, j)] = 2;
        for (const c of crates) if (Math.hypot((c.x + 1) * CELL - x, (c.y + 1) * CELL - y) < r + 0.7) { c.burning = c.char < 1; }
      };

      /** 隣のマスをあぶる。風下ほど速い。C# の SpreadGroundJob と同じ式 */
      const burn = (dt) => {
        for (let y = 1; y < NY - 1; y++) for (let x = 1; x < NX - 1; x++) {
          const k = at(x, y);
          if (state[k] === 1) { if (warm[k] >= 1) state[k] = 2; else if (warm[k] > 0) warm[k] = Math.max(0, warm[k] - dt * 0.15); continue; }
          if (state[k] !== 2) continue;
          char[k] += dt / 3.2;
          if (char[k] >= 1) { char[k] = 1; state[k] = 3; continue; }
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const n = at(x + i, y + j);
            if (!(i || j) || state[n] !== 1 || air.solid[n]) continue;
            const size = Math.hypot(i, j), push = clamp(1 + (air.u[k] * i + air.v[k] * j) / size * 0.25, 0.4, 4);
            warm[n] += dt * 0.42 * push / size;
          }
        }
        for (const c of crates) {
          if (c.char >= 1) { c.burning = false; continue; }
          if (c.burning) { c.char += dt / 9; for (let j = -1; j < 3; j++) for (let i = -1; i < 3; i++) { const n = at(c.x + i, c.y + j); if (state[n] === 1) warm[n] += dt * 0.8; } continue; }
          let heat = 0;
          for (let j = -1; j < 3; j++) for (let i = -1; i < 3; i++) if (state[at(c.x + i, c.y + j)] === 2) heat += 0.25;
          for (const o of crates) if (o.burning && Math.hypot(o.x - c.x, o.y - c.y) < 3.4) heat += 1;
          c.warm = clamp(c.warm + (heat > 0 ? Math.min(heat, 2) / 2 : -0.25) * dt);
          if (c.warm >= 1) c.burning = true;
        }
      };

      const auto = (dt) => {
        if (isTouched) return;
        const before = clock; clock += dt;
        const passes = (t) => before < t && clock >= t;
        if (passes(2.5)) breakAt(5.75, 19.5);
        if (passes(4)) breakAt(5.75, 9);
        if (passes(6)) ignite(13.5, 10.5);
        if (passes(9)) [hero.tx, hero.ty] = [44, 13.2];
        if (passes(14)) [hero.tx, hero.ty] = [22, 13.2];
        if (clock > 24) reset();
      };

      const moveHero = (dt) => {
        const dx = hero.tx - hero.x, dy = hero.ty - hero.y, d = Math.hypot(dx, dy), speed = d > 0.1 ? Math.min(6.5, d * 4) : 0;
        const wantX = d > 0.1 ? dx / d * speed : 0, wantY = d > 0.1 ? dy / d * speed : 0;
        hero.vx += (wantX - hero.vx) * Math.min(1, dt * 8); hero.vy += (wantY - hero.vy) * Math.min(1, dt * 8);
        const nx = hero.x + hero.vx * dt, ny = hero.y + hero.vy * dt;
        if (!isBlocked(nx, hero.y)) hero.x = nx; else hero.vx = 0;
        if (!isBlocked(hero.x, ny)) hero.y = ny; else hero.vy = 0;
        scarf[0].x = hero.x; scarf[0].y = hero.y;
        for (let i = 1; i < scarf.length; i++) {
          const s = scarf[i], [u, v] = windAt(s.x, s.y), flap = Math.sin(kit.time * 9 - i * 1.1) * 0.5 * Math.min(1, Math.hypot(u, v) / 4);
          s.x += (u * 0.55 - v * flap * 0.4) * dt; s.y += (v * 0.55 + u * flap * 0.4) * dt;
          const p = scarf[i - 1], ex = s.x - p.x, ey = s.y - p.y, e = Math.hypot(ex, ey) || 1;
          s.x = p.x + ex / e * 0.2; s.y = p.y + ey / e * 0.2;
        }
      };

      reset();
      kit.on('reset', reset);
      let said = 0, rest = 0;
      const toMeters = (p) => [p.x / kit.width * NX * CELL, p.y / kit.height * NY * CELL];
      const use = (p) => {
        const [x, y] = toMeters(p);
        if (!isTouched && clock > 0) { isTouched = true; }
        if (kit.values.tool === 'break') breakAt(x, y);
        else if (kit.values.tool === 'fire') ignite(x, y);
        else [hero.tx, hero.ty] = [x, y];
      };

      return {
        step(dt) {
          auto(dt);
          rest += dt;
          while (rest > 1 / 60) {
            rest -= 1 / 60;
            const gust = 1 + 0.25 * Math.sin(kit.time * 0.9) * Math.sin(kit.time * 0.37 + 1);
            air.step(1 / 60, kit.values.wind * gust, Math.sin(kit.time * 0.23) * kit.values.wind * 0.12, hero);
          }
          moveHero(dt); burn(dt);
          for (const l of leaves) {
            const [u, v] = windAt(l.x, l.y), nx = l.x + u * dt * 0.8, ny = l.y + v * dt * 0.8;
            if (isBlocked(nx, ny)) { l.y += (random() - 0.5) * dt * 3; } else { l.x = nx; l.y = ny; }
            l.spin += Math.hypot(u, v) * dt * 2;
            if (l.x > NX * CELL || l.x < 0 || l.y < 0 || l.y > NY * CELL) { l.x = kit.values.wind > 0 ? 0 : random() * 48; l.y = random() * NY * CELL; }
          }
          for (const c of chunks) {
            if (c.z <= 0 && Math.hypot(c.vx, c.vy) < 0.05) continue;
            c.vz -= 9.8 * dt; c.z += c.vz * dt;
            if (c.z <= 0) { c.z = 0; c.vz = Math.abs(c.vz) > 1 ? -c.vz * 0.3 : 0; c.vx *= 0.6; c.vy *= 0.6; }
            const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
            if (isBlocked(nx, ny)) { c.vx *= -0.3; c.vy *= -0.3; } else { c.x = nx; c.y = ny; }
            c.spin += c.vx * dt * 3;
          }
          if ((said -= dt) <= 0) {
            said = 0.3;
            const [u, v] = windAt(hero.x, hero.y);
            let burning = 0; for (const s of state) if (s === 2) burning++;
            kit.status(`人の位置の風 ${Math.hypot(u - 0, v).toFixed(1)}m/秒（空の風 ${kit.values.wind.toFixed(1)}）、壊した壁 ${broken}、燃えている草 ${(burning * CELL * CELL).toFixed(0)}㎡`);
          }
        },
        down(p) { use(p); },
        move(p) { if (kit.values.tool !== 'break') use(p); },
        draw(ctx, w, h) { draw(ctx, w, h, kit, { air, walls, char, state, leaves, chunks, crates, hero, scarf, blades, windAt }); },
      };
    },
  });

  // 広さ全体に塗る色は、1マス1画素の小さな絵にしてから、なめらかに引き伸ばす
  const layer = document.createElement('canvas');
  layer.width = NX; layer.height = NY;
  const layerContext = layer.getContext('2d'), pixels = layerContext.createImageData(NX, NY);
  function spread(ctx, w, h, paint) {
    for (let i = 0; i < NX * NY; i++) pixels.data.set(paint(i), i * 4);
    layerContext.putImageData(pixels, 0, 0);
    ctx.drawImage(layer, 0, 0, w, h);
  }
  const RAMP = [[28, 58, 140], [38, 150, 170], [240, 200, 70], [230, 80, 40]]; // 遅い → 速い
  const ramp = (t) => { const at = clamp(t) * 2.999, i = at | 0; return RAMP[i].map((v, j) => lerp(v, RAMP[i + 1][j], at - i)); };

  function draw(ctx, w, h, kit, s) {
    const c = kit.colors, k = w / (NX * CELL), ky = h / (NY * CELL), cw = w / NX, ch = h / NY;
    const isDarkPage = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
    const meadow = isDarkPage ? ['#33562c', '#264520', '#7fae52'] : ['#7fae55', '#4d7f38', '#c4e088'];
    ctx.fillStyle = meadow[0]; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = isDarkPage ? '#6b5a42' : '#d3bd94'; ctx.fillRect(0, 24 * ch, w, 5 * ch);

    if (kit.values.show) {
      const full = Math.max(kit.values.wind * 1.8, 4);
      spread(ctx, w, h, (i) => [...ramp(Math.hypot(s.air.u[i], s.air.v[i]) / full), 190]);
    }
    spread(ctx, w, h, (i) => [26, 21, 18, Math.min(215, s.char[i] * 290)]);

    // 草。根元から、その場所の風の向きへ倒れる
    ctx.lineWidth = Math.max(1, k * 0.085); ctx.lineCap = 'round';
    for (const isDark of [true, false]) {
      ctx.strokeStyle = isDark ? meadow[1] : meadow[2]; ctx.beginPath();
      s.blades.forEach(([x, y, size, phase], i) => {
        if ((i & 1) === (isDark ? 1 : 0)) return;
        const cell = at(clamp(x / CELL | 0, 0, NX - 1), clamp(y / CELL | 0, 0, NY - 1));
        if (s.air.solid[cell] || s.state[cell] === 0 || s.char[cell] > 0.5) return;
        const [u, v] = s.windAt(x, y), speed = Math.hypot(u, v), shake = Math.sin(kit.time * (5 + speed) + phase) * 0.03 * speed;
        const lean = Math.min(speed * 0.085, 0.8) * size / Math.max(speed, 0.1);
        ctx.moveTo(x * k, y * ky); ctx.lineTo((x + u * lean - v * shake * 0.2) * k, (y + v * lean + u * shake * 0.2 - 0.16 * size) * ky);
      });
      ctx.stroke();
    }

    for (const p of s.chunks) {
      ctx.fillStyle = 'rgb(0 0 0 / .22)'; ctx.fillRect((p.x - p.r) * k, (p.y - p.r + 0.08) * ky, p.r * 2 * k, p.r * 2 * k);
      ctx.save(); ctx.translate(p.x * k, (p.y - p.z * 0.5) * ky); ctx.rotate(p.spin); ctx.fillStyle = c.stone; ctx.fillRect(-p.r * k, -p.r * k, p.r * 2 * k, p.r * 1.6 * k); ctx.restore();
    }
    for (const b of s.crates) {
      const x = b.x * cw, y = b.y * ch, size = cw * 2;
      ctx.fillStyle = 'rgb(0 0 0 / .25)'; ctx.fillRect(x + size * 0.12, y + size * 0.12, size, size);
      ctx.fillStyle = c.wood; ctx.fillRect(x, y, size, size);
      ctx.fillStyle = `rgb(20 16 14 / ${Math.min(0.92, b.char * 1.2)})`; ctx.fillRect(x, y, size, size);
      ctx.strokeStyle = 'rgb(0 0 0 / .4)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, size, size);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + size, y + size); ctx.stroke();
    }

    drawFlames(ctx, kit, s, cw, ch, k, ky);

    for (const wall of s.walls) if (!wall.gone) { ctx.fillStyle = 'rgb(0 0 0 / .28)'; ctx.fillRect(wall.x * cw + k * 0.35, wall.y * ch + k * 0.4, wall.w * cw, wall.h * ch); }
    for (const wall of s.walls) {
      if (wall.gone) continue;
      ctx.fillStyle = c.stone; ctx.fillRect(wall.x * cw, wall.y * ch, wall.w * cw, wall.h * ch);
      ctx.strokeStyle = 'rgb(0 0 0 / .25)'; ctx.lineWidth = 1; ctx.strokeRect(wall.x * cw + 0.5, wall.y * ch + 0.5, wall.w * cw - 1, wall.h * ch - 1);
    }

    ctx.fillStyle = c.accent;
    for (const l of s.leaves) { ctx.save(); ctx.translate(l.x * k, l.y * ky); ctx.rotate(l.spin); ctx.fillRect(-k * 0.13, -k * 0.06, k * 0.26, k * 0.12); ctx.restore(); }

    ctx.strokeStyle = c.hot; ctx.lineWidth = Math.max(3, k * 0.24); ctx.lineJoin = 'round'; ctx.beginPath();
    s.scarf.forEach((p, i) => (i ? ctx.lineTo(p.x * k, p.y * ky) : ctx.moveTo(p.x * k, p.y * ky))); ctx.stroke();
    ctx.fillStyle = c.cloth; ctx.beginPath(); ctx.arc(s.hero.x * k, s.hero.y * ky, Math.max(5, k * 0.42), 0, 7); ctx.fill();
    ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(s.hero.x * k, s.hero.y * ky, Math.max(3.2, k * 0.27), 0, 7); ctx.fill();
  }

  function drawFlames(ctx, kit, s, cw, ch, k, ky) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const flame = (x, y, size, seed) => {
      const [u, v] = s.windAt(x, y), beat = 0.75 + 0.25 * Math.sin(kit.time * 13 + seed * 7);
      for (const [far, wide, color] of [[1, 1, 'rgb(190 50 8 / .5)'], [0.62, 0.62, 'rgb(230 120 20 / .55)'], [0.34, 0.36, 'rgb(255 220 120 / .6)']]) {
        const tx = (x + u * 0.11 * far * size) * k, ty = (y + v * 0.11 * far * size - 0.75 * size * far * beat) * ky, r = size * 0.36 * wide * k;
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x * k - r, y * ky); ctx.quadraticCurveTo(x * k - r, (y * ky + ty) / 2, tx, ty); ctx.quadraticCurveTo(x * k + r, (y * ky + ty) / 2, x * k + r, y * ky);
        ctx.arc(x * k, y * ky, r, 0, Math.PI); ctx.fill();
      }
    };
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const i = at(x, y);
      if (s.state[i] === 2 && (x * 7 + y * 13) % 3 === 0) flame((x + 0.5) * CELL, (y + 0.5) * CELL, 1.1 * Math.min(1, (1 - s.char[i]) * 2.5), x * 3 + y);
    }
    for (const b of s.crates) if (b.burning) for (let i = 0; i < 3; i++) flame((b.x + 0.4 + i * 0.6) * CELL, (b.y + 0.7 + (i & 1) * 0.6) * CELL, 1.7 * Math.min(1, (1 - b.char) * 4), b.x + i);
    ctx.restore();
  }
}
