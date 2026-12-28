// 図: 町の一角を上から見た所。爆発1つを、建物、車、人、火、風が、それぞれ勝手に読む。受け取る側を1つ止めると、そこだけが無反応になる
{
  const { clamp, lerp } = DemoKit;
  const PITCH = 110, SPAN = 220, WALK = 4, MARGIN = 14;
  const half = (i) => (i % 2 ? 3.5 : 7);
  const lot = (cx, cz) => [cx * PITCH + half(cx) + WALK, cz * PITCH + half(cz) + WALK, (cx + 1) * PITCH - half(cx + 1) - WALK, (cz + 1) * PITCH - half(cz + 1) - WALK];
  const PARK = lot(0, 1), POND = [26, 167, 54, 189];
  const SIZES = { grenade: [8, 1, '手榴弾'], car: [13, 1.6, '車'], tank: [24, 5, '燃料のタンク'] };
  const FIRE = 3; // 草のマス（m）
  const FX = Math.floor((PARK[2] - PARK[0]) / FIRE), FZ = Math.floor((PARK[3] - PARK[1]) / FIRE);
  const inPond = (x, z) => x > POND[0] && x < POND[2] && z > POND[1] && z < POND[3];
  const rows = (cx, cz, count, w, d, inset) => {
    const [x0, z0, x1, z1] = lot(cx, cz), step = (x1 - x0) / count, made = [];
    for (let i = 0; i < count; i++) for (const z of [z0 + inset, z1 - inset]) made.push([x0 + step * (i + 0.5), z, w, d]);
    return made;
  };
  const random = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

  DemoKit.mount('town-corner', {
    label: '町の一角を上から見た図。触った所で爆発が起き、建物が壊れ、車が止まり、人が逃げ、草に火が移る',
    height: (w) => (w < 620 ? Math.round(w * 1.04) + 118 : Math.min(540, Math.round(w * 0.62))),
    controls: [
      { id: 'size', type: 'choice', label: '爆発の大きさ', value: 'tank', options: [['grenade', '手榴弾'], ['car', '車'], ['tank', '燃料のタンク']] },
      { id: 'house', type: 'toggle', label: '建物が受け取る', value: true },
      { id: 'cars', type: 'toggle', label: '車が受け取る', value: true },
      { id: 'people', type: 'toggle', label: '人が受け取る', value: true },
      { id: 'fire', type: 'toggle', label: '火と風が受け取る', value: true },
      { id: 'reset', type: 'button', label: '元に戻す' },
    ],
    create(kit) {
      let houses, shops, towers, cars, people, grass, blasts, smoke, bits, queue, clock, log, rnd, view = { s: 1, x: 0, y: 0, side: 0 };

      const reset = () => {
        rnd = random(11); clock = 0; blasts = []; smoke = []; bits = []; queue = []; log = null;
        houses = rows(0, 0, 4, 13, 10, 13).map(([x, z, w, d]) => ({ x, z, w, d, cells: new Uint8Array(30).fill(1), fall: 0 }));
        shops = rows(1, 0, 5, 14, 11, 8); towers = [[0.24, 0.24], [0.76, 0.24], [0.24, 0.76], [0.76, 0.76]].map(([u, v]) => { const l = lot(1, 1); return [lerp(l[0], l[2], u), lerp(l[1], l[3], v), 24, 24]; });
        grass = { warm: new Float32Array(FX * FZ), char: new Float32Array(FX * FZ), state: new Uint8Array(FX * FZ) };
        cars = [];
        for (let i = 0; i < 20; i++) {
          const along = i % 2, road = Math.floor(rnd() * 3), way = rnd() < 0.5 ? 1 : -1;
          cars.push({ along, road, way, at: rnd() * SPAN, speed: 9, burn: 0, dead: false, spin: 0, dx: 0, dz: 0, tint: ['#5b7a99', '#a34b3f', '#c9c2b4', '#4d5a4a', '#d1a23f'][i % 5] });
        }
        people = [];
        for (let i = 0; i < 90; i++) people.push({ cx: i % 2, cz: (i >> 1) % 2, at: rnd(), way: rnd() < 0.5 ? 1 : -1, speed: 1.2 + rnd() * 0.5, fear: 0, down: 0, wait: 0, x: 0, z: 0, ox: 0, oz: 0, calls: 0 });
      };
      reset();
      kit.on('reset', reset);

      const ring = (p) => { // 区画の周りの歩道を1周する
        const [x0, z0, x1, z1] = lot(p.cx, p.cz), i = WALK * 0.5, a = x0 - i, b = z0 - i, c = x1 + i, d = z1 + i, w = c - a, h = d - b;
        let t = ((p.at % 1) + 1) % 1 * 2 * (w + h);
        if (t < w) return [a + t, b]; t -= w;
        if (t < h) return [c, b + t]; t -= h;
        if (t < w) return [c - t, d]; t -= w;
        return [a, d - t];
      };
      const perimeter = (p) => { const [x0, z0, x1, z1] = lot(p.cx, p.cz); return 2 * (x1 - x0 + z1 - z0 + WALK * 2); };
      const carAt = (c) => { const side = (c.road % 2 ? 1.75 : 4.2) * c.way, line = c.road * PITCH; return c.along ? [c.at + c.dx, line + side + c.dz] : [line - side + c.dx, c.at + c.dz]; };

      const blast = (x, z, size, cause) => {
        const [radius, strength, name] = SIZES[size];
        blasts.push({ x, z, radius, strength, age: 0 });
        const hit = { name, cause, house: 0, cars: 0, people: 0, heard: 0, grass: 0 };
        const v = kit.values;
        if (v.house) for (const h of houses) {
          for (let i = 0; i < 30; i++) {
            const cx = h.x + ((i % 6 + 0.5) / 6 - 0.5) * h.w, cz = h.z + ((Math.floor(i / 6) + 0.5) / 5 - 0.5) * h.d;
            if (!h.cells[i] || Math.hypot(cx - x, cz - z) > radius * Math.min(1, 0.35 + strength * 0.13)) continue;
            h.cells[i] = 0; hit.house++;
            for (let k = 0; k < 3; k++) bits.push({ x: cx, z: cz, vx: (cx - x) * 1.4 + (rnd() - 0.5) * 8, vz: (cz - z) * 1.4 + (rnd() - 0.5) * 8, life: 1.2 + rnd(), tone: rnd() });
          }
        }
        if (v.cars) for (const c of cars) {
          const [cx, cz] = carAt(c), d = Math.hypot(cx - x, cz - z);
          if (c.dead || d > radius) continue;
          const push = (1 - d / radius) * strength; hit.cars++;
          c.dead = true; c.spin = (rnd() - 0.5) * 2 * push; c.dx += (cx - x) / Math.max(d, 1) * push * 2; c.dz += (cz - z) / Math.max(d, 1) * push * 2;
          if (push > 0.6) c.burn = 0.01;
        }
        if (v.people) for (const p of people) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < radius) { p.down = 5 + rnd() * 5; hit.people++; }
          else if (d < 80) { p.fear = 12; p.wait = d / 340 + 0.15 + rnd() * 0.5; p.from = [x, z]; hit.heard++; if (d > 35 && rnd() < 0.12) p.calls = 5; }
        }
        if (v.fire) for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) {
          const gx = PARK[0] + (i + 0.5) * FIRE, gz = PARK[1] + (j + 0.5) * FIRE;
          if (Math.hypot(gx - x, gz - z) < radius * 0.5 && !inPond(gx, gz)) { grass.warm[i + j * FX] = 2; hit.grass++; }
        }
        for (let i = 0; i < 16; i++) smoke.push({ x: x + (rnd() - 0.5) * radius * 0.5, z: z + (rnd() - 0.5) * radius * 0.5, r: 2 + rnd() * 3, life: 1, grow: radius * 0.25 });
        log = hit;
      };

      const step = (dt) => {
        clock += dt;
        for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].wait -= dt) <= 0) { const q = queue.splice(i, 1)[0]; blast(q.x, q.z, 'car', '車の燃料'); }
        for (const b of blasts) b.age += dt;
        blasts = blasts.filter((b) => b.age < 1.6);

        for (const h of houses) { // 残りが半分を切ると、支えを失って全部落ちる
          const left = h.cells.reduce((a, b) => a + b, 0);
          if (left && left < 15) { h.fall += dt; if (h.fall > 0.7) { h.cells.fill(0); for (let k = 0; k < 40; k++) bits.push({ x: h.x + (rnd() - 0.5) * h.w, z: h.z + (rnd() - 0.5) * h.d, vx: (rnd() - 0.5) * 7, vz: (rnd() - 0.5) * 7, life: 1.5 + rnd(), tone: rnd() }); for (let k = 0; k < 10; k++) smoke.push({ x: h.x + (rnd() - 0.5) * h.w, z: h.z + (rnd() - 0.5) * h.d, r: 3, life: 1, grow: 5, dust: true }); } }
        }

        const green = (along) => (clock % 14 < 7 ? 1 : 0) === along;
        for (const c of cars) {
          if (c.burn > 0 && c.burn < 5) { c.burn += dt; if (rnd() < dt * 9) { const [x, z] = carAt(c); smoke.push({ x, z, r: 1.4, life: 1, grow: 3 }); } if (c.burn >= 5) { const [x, z] = carAt(c); queue.push({ x, z, wait: 0 }); c.burn = 9; } }
          if (c.dead) continue;
          let goal = 10;
          for (let j = 0; j < 3; j++) { const line = j * PITCH, stop = line - c.way * (half(j) + 7), gap = (stop - c.at) * c.way; if (gap > -1 && gap < 16 && !green(c.along)) goal = Math.min(goal, Math.max(0, gap - 0.5)); }
          for (const o of cars) { if (o === c || o.along !== c.along || o.road !== c.road || o.way !== c.way) continue; const gap = (o.at - c.at) * c.way; if (gap > 0 && gap < 18) goal = Math.min(goal, Math.max(0, gap - 7)); }
          if (kit.values.cars) for (const o of cars) if (o.dead && o !== c) { const [ox, oz] = carAt(o), [x, z] = carAt(c), ahead = c.along ? (ox - x) * c.way : (oz - z) * c.way, side = c.along ? Math.abs(oz - z) : Math.abs(ox - x); if (side < 2.4 && ahead > 0 && ahead < 20) goal = Math.min(goal, Math.max(0, ahead - 8)); }
          c.speed += clamp(goal - c.speed, -14 * dt, 3.5 * dt); c.at += c.speed * c.way * dt;
          if (c.at > SPAN + 12) c.at = -12; if (c.at < -12) c.at = SPAN + 12;
        }

        for (const p of people) {
          [p.x, p.z] = ring(p); p.x += p.ox; p.z += p.oz;
          if (p.down > 0) { p.down -= dt; continue; }
          p.calls = Math.max(0, p.calls - dt);
          let speed = p.speed;
          if (p.fear > 0) {
            if ((p.wait -= dt) > 0) speed = 0; else {
              p.fear -= dt; speed = 4.6;
              const ahead = ring({ ...p, at: p.at + p.way * 0.02 }); // 近づく向きなら、引き返す
              if (Math.hypot(ahead[0] - p.from[0], ahead[1] - p.from[1]) < Math.hypot(p.x - p.from[0], p.z - p.from[1]) - 0.3) p.way *= -1;
            }
          } else if (p.calls > 0) speed = 0;
          p.at += p.way * speed * dt / perimeter(p);
        }

        const { warm, char, state } = grass;
        for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) {
          const k = i + j * FX;
          if (state[k] === 2) continue;
          if (state[k] === 0) { if (warm[k] >= 1) state[k] = 1; else warm[k] = Math.max(0, warm[k] - dt * 0.1); continue; }
          char[k] += dt / 3.2; if (char[k] >= 1) { state[k] = 2; continue; }
          for (const [x, y, w] of [[1, 0, 1.6], [-1, 0, 0.35], [0, 1, 0.8], [0, -1, 0.8]]) {
            const a = i + x, b = j + y; if (a < 0 || b < 0 || a >= FX || b >= FZ || inPond(PARK[0] + (a + 0.5) * FIRE, PARK[1] + (b + 0.5) * FIRE)) continue;
            warm[a + b * FX] += dt * w * (0.35 + ((a * 7 + b * 13) % 5) * 0.09);
          }
          if (rnd() < dt * 0.25) smoke.push({ x: PARK[0] + (i + 0.5) * FIRE, z: PARK[1] + (j + 0.5) * FIRE, r: 1.2, life: 1, grow: 3 });
        }
        for (const s of smoke) { s.life -= dt * 0.32; s.r += s.grow * dt * 0.5; if (kit.values.fire) s.x += 5 * dt; }
        smoke = smoke.filter((s) => s.life > 0).slice(-160);
        for (const b of bits) { b.life -= dt; b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= 1 - 2.6 * dt; b.vz *= 1 - 2.6 * dt; }
        bits = bits.filter((b) => b.life > 0).slice(-260);
      };

      const draw = (ctx, w, h) => {
        const c = kit.colors, narrow = w < 620, size = narrow ? w : Math.min(h, w * 0.66);
        view = { s: size / (SPAN + MARGIN * 2), x: 0, y: 0, size };
        const X = (x) => (x + MARGIN) * view.s, Z = (z) => size - (z + MARGIN) * view.s, U = (m) => m * view.s;
        const box = (x0, z0, x1, z1, fill) => { ctx.fillStyle = fill; ctx.fillRect(X(x0), Z(z1), U(x1 - x0), U(z1 - z0)); };
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip();
        ctx.fillStyle = c.groundFar; ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 3; i++) { const r = half(i), t = i * PITCH; box(-MARGIN, t - r - WALK, SPAN + MARGIN, t + r + WALK, c.line); box(t - r - WALK, -MARGIN, t + r + WALK, SPAN + MARGIN, c.line); }
        for (let i = 0; i < 3; i++) { const r = half(i), t = i * PITCH; box(-MARGIN, t - r, SPAN + MARGIN, t + r, '#56616e'); box(t - r, -MARGIN, t + r, SPAN + MARGIN, '#56616e'); }
        box(...lot(0, 0), c.groundNear); box(...lot(1, 0), c.panel); box(...lot(1, 1), c.panel); box(...PARK, c.grass); box(...POND, c.water);

        for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) {
          const k = i + j * FX; if (!grass.state[k]) continue;
          const x = PARK[0] + i * FIRE, z = PARK[1] + j * FIRE;
          box(x, z, x + FIRE + 0.2, z + FIRE + 0.2, '#241d18');
          if (grass.state[k] === 1) { const f = Math.min(1, (1 - grass.char[k]) * 1.6), r = FIRE * (0.35 + 0.25 * Math.sin(clock * 11 + k)) * f; ctx.fillStyle = '#ffb23e'; ctx.beginPath(); ctx.arc(X(x + FIRE / 2), Z(z + FIRE / 2), U(r + 0.7), 0, 7); ctx.fill(); ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(X(x + FIRE / 2), Z(z + FIRE / 2), U(r), 0, 7); ctx.fill(); }
        }
        for (const [x, z, bw, bd] of shops) box(x - bw / 2, z - bd / 2, x + bw / 2, z + bd / 2, c.wood);
        for (const [x, z, bw, bd] of towers) { box(x - bw / 2, z - bd / 2, x + bw / 2, z + bd / 2, c.metal); box(x - bw / 2 + 2, z - bd / 2 + 2, x + bw / 2 - 2, z + bd / 2 - 2, c.glass); }
        for (const b of houses) {
          box(b.x - b.w / 2 - 1, b.z - b.d / 2 - 1, b.x + b.w / 2 + 1, b.z + b.d / 2 + 1, c.soft);
          const drop = clamp(b.fall / 0.7, 0, 1);
          for (let i = 0; i < 30; i++) if (b.cells[i]) { const cx = b.x + (i % 6 / 6 - 0.5) * b.w, cz = b.z + (Math.floor(i / 6) / 5 - 0.5) * b.d; ctx.globalAlpha = 1 - drop * 0.5; box(cx + 0.12, cz + 0.12, cx + b.w / 6 - 0.12, cz + b.d / 5 - 0.12, c.stone); }
          ctx.globalAlpha = 1;
        }
        for (const b of bits) { ctx.globalAlpha = Math.min(1, b.life); ctx.fillStyle = b.tone < 0.6 ? c.stone : c.wood; ctx.fillRect(X(b.x) - 1.3, Z(b.z) - 1.3, 2.6, 2.6); }
        ctx.globalAlpha = 1;

        for (const v of cars) {
          const [x, z] = carAt(v); ctx.save(); ctx.translate(X(x), Z(z)); ctx.rotate((v.along ? 0 : Math.PI / 2) + v.spin);
          ctx.fillStyle = v.burn > 5 ? '#241d18' : v.tint; ctx.fillRect(-U(2.5), -U(1.2), U(5), U(2.4)); ctx.fillStyle = 'rgba(20,26,32,.55)'; ctx.fillRect(-U(0.9), -U(1), U(2), U(2));
          if (v.burn > 0 && v.burn < 5) { ctx.fillStyle = '#ffb23e'; ctx.beginPath(); ctx.arc(0, 0, U(1.4 + Math.sin(clock * 17) * 0.4), 0, 7); ctx.fill(); }
          ctx.restore();
        }
        for (const p of people) {
          const x = X(p.x), z = Z(p.z), r = Math.max(1.7, U(1));
          if (p.down > 0) { ctx.fillStyle = c.ink; ctx.fillRect(x - r * 1.7, z - r * 0.7, r * 3.4, r * 1.4); continue; }
          ctx.fillStyle = p.fear > 0 ? c.hot : c.ink; ctx.beginPath(); ctx.arc(x, z, r, 0, 7); ctx.fill();
          if (p.calls > 0) { ctx.strokeStyle = c.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, z, r + 3 + Math.sin(clock * 9) * 1.5, 0, 7); ctx.stroke(); }
        }
        for (const s of smoke) { ctx.globalAlpha = s.life * 0.34; ctx.fillStyle = s.dust ? c.stone : '#3a3632'; ctx.beginPath(); ctx.arc(X(s.x), Z(s.z), U(s.r), 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
        for (const b of blasts) {
          const flash = clamp(1 - b.age / 0.25, 0, 1), wave = b.radius * 2 * (1 - Math.exp(-b.age * 5));
          ctx.fillStyle = `rgba(255,214,120,${flash})`; ctx.beginPath(); ctx.arc(X(b.x), Z(b.z), U(b.radius * (0.4 + b.age)), 0, 7); ctx.fill();
          if (kit.values.fire) { ctx.strokeStyle = `rgba(255,255,255,${clamp(1 - b.age / 0.8, 0, 1)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(b.x), Z(b.z), U(wave), 0, 7); ctx.stroke(); }
        }
        ctx.restore();

        const left = narrow ? 4 : size + 22, top = narrow ? size + 20 : 22, line = narrow ? 21 : 34, text = narrow ? 13 : 15;
        if (!log) { kit.text(ctx, '町のどこかを触ると、爆発します', left, top, { size: text, weight: 700 }); if (!narrow) kit.text(ctx, '家、車道、公園で試してください', left, top + line, { size: text, color: c.muted }); }
        else {
          kit.text(ctx, `${log.cause || log.name}の爆発を読んだ相手`, left, top, { size: text, weight: 700 });
          const v = kit.values, list = [[v.house, '建物', `部品 ${log.house} 個が壊れた`], [v.cars, '車', `${log.cars} 台が飛ばされた`], [v.people, '人', `${log.people} 人が倒れ、${log.heard} 人が逃げた`], [v.fire, '火と風', `草 ${log.grass} マスに着火`]];
          list.forEach(([on, who, what], i) => { const y = top + line * (i + 1); kit.text(ctx, who, left, y, { size: text, weight: 700, color: on ? c.accent : c.muted }); kit.text(ctx, on ? what : '読んでいない', left + text * 4.4, y, { size: text, color: on ? c.ink : c.muted }); });
        }
        const burning = grass.state.reduce((n, s) => n + (s === 1), 0), gone = houses.filter((b) => !b.cells.some((x) => x)).length;
        kit.status(log ? `壊れてなくなった家 ${gone}／8　燃えている草 ${burning}マス　電話している人 ${people.filter((p) => p.calls > 0).length}人` : '車は信号を守り、人は歩道を歩いています。どの計算も、相手の分野を知りません。');
      };

      return {
        step, draw,
        down: (p) => { const x = p.x / view.s - MARGIN, z = (view.size - p.y) / view.s - MARGIN; if (p.x < view.size && p.y < view.size) blast(x, z, kit.values.size); },
      };
    },
  });
}
