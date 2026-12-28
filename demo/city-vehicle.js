// 上から見た1台。タイヤの曲線、摩擦の円、切れ角の絞り、荷重の移動は TireMath.cs / VehicleMotion.cs と同じ式。
{
  const { clamp, lerp } = DemoKit;
  const MASS = 1400, INERTIA = 2300, BASE = 1.35, TRACK = 0.78, HEIGHT = 0.5, G = 9.81, PEAK = 0.14;
  const REST = MASS * G / 4, FULL = 34 * Math.PI / 180, DRIVE = 7500, POWER = 130000, BRAKE = 15500;
  const ROAD = { dry: [1, '乾いた道'], wet: [0.62, '雨の道'], ice: [0.24, '凍った道'] };
  const WHEELS = [[BASE, -TRACK], [BASE, TRACK], [-BASE, -TRACK], [-BASE, TRACK]]; // 前左、前右、後左、後右（右が正）
  const curve = (slip, tail) => {
    const x = Math.abs(slip) / PEAK;
    return Math.sign(slip) * (x < 1 ? x * (1.5 - 0.5 * x * x) : tail + (1 - tail) / (1 + (x - 1) ** 2 * 0.6));
  };
  const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

  // 8の字の道。半径がゆるい所ときつい所がある
  const SIZE = 30, course = [];
  for (let i = 0; i < 240; i++) { const t = i / 240 * Math.PI * 2, d = 1 + Math.sin(t) ** 2; course.push([SIZE * 1.25 * Math.cos(t) / d, SIZE * 1.7 * Math.sin(t) * Math.cos(t) / d]); }

  DemoKit.mount('city-vehicle', {
    label: '上から見た車を走らせ、4つの車輪の荷重と、つかむ力の円を見る図',
    height: (w) => clamp(w * 0.62, 370, 470),
    grab: () => true,
    controls: [
      { id: 'assist', type: 'range', label: '手触り（本物 ↔ アーケード）', min: 0, max: 1, step: 0.05, value: 0.5, format: (v) => (v < 0.25 ? '本物寄り' : v > 0.75 ? 'アーケード' : '中間') },
      { id: 'road', type: 'choice', label: '路面', value: 'dry', options: Object.entries(ROAD).map(([key, [, name]]) => [key, name]) },
      { id: 'hand', type: 'toggle', label: '手ブレーキ', value: false },
    ],
    create(kit) {
      let x = course[0][0], y = course[0][1], angle = Math.PI / 2, vx = 0, vy = 6, spin = 0, steer = 0, ax = 0, ay = 0, zoom = 1, time = 0, told = '';
      let wheels = WHEELS.map(() => ({ load: REST, fx: 0, fy: 0, limit: REST, usage: 0 })), marks = [], smoke = [];
      let input = { steer: 0, throttle: 0, brake: 0 }, fingers = null, manualUntil = 0, target = 8, scale = 28, stuck = 0;
      const layout = () => {
        const w = kit.width, h = kit.height, r = w < 560 ? 44 : 54;
        return { r, stick: [r + 22, h - r - 18], gas: [w - r - 14, h - r - 22], brake: [w - r * 2.65 - 14, h - r * 0.8 - 14] };
      };

      const steerLimit = (speed) => {
        const grip = 1; // 切れ角は、乾いた道の車の性格で決める。路面で変えると、手の感覚が合わなくなる
        return Math.min(FULL, Math.atan(2 * BASE * G * grip / Math.max(speed * speed, 1)) + PEAK * lerp(1.6, 0.9, kit.values.assist));
      };

      const autopilot = () => {
        let best = 0, near = 1e9;
        course.forEach(([cx, cy], i) => { const d = Math.hypot(cx - x, cy - y) + Math.abs(wrap(i - target)) * 0 + (Math.abs(((i - target + 360) % 240) - 120) > 40 ? 40 : 0); if (d < near) { near = d; best = i; } });
        target = best;
        const speed = Math.hypot(vx, vy), ahead = course[(best + 6 + Math.round(speed * 0.75)) % 240];
        const bearing = wrap(Math.atan2(ahead[1] - y, ahead[0] - x) - angle);
        const far = course[(best + 26) % 240], bend = Math.abs(wrap(Math.atan2(far[1] - y, far[0] - x) - angle));
        const wanted = lerp(15, 7.4, clamp(bend / 1.0)) * Math.sqrt(ROAD[kit.values.road][0]) * (kit.values.road === 'dry' ? 0.94 : 1.08);
        input.steer = clamp(bearing * 1.9 / Math.max(steerLimit(speed), 0.12) * 0.55, -1, 1);
        input.throttle = clamp((wanted - speed) * 0.5); input.brake = clamp((speed - wanted - 1.2) * 0.35);
      };

      const physics = (dt) => {
        const assist = kit.values.assist, grip = ROAD[kit.values.road][0], cos = Math.cos(angle), sin = Math.sin(angle);
        const along = vx * cos + vy * sin, across = -vx * sin + vy * cos, speed = Math.abs(along);
        let wanted = input.steer * steerLimit(speed);
        if (speed > 5) wanted += Math.atan2(across, speed) * assist;
        steer += (clamp(wanted, -FULL, FULL) - steer) * (1 - Math.exp(-12 * dt));

        let fx = -along * Math.abs(along) * 0.42, fy = 0, torque = 0;
        WHEELS.forEach(([px, py], i) => {
          const front = i < 2, wheel = wheels[i], share = MASS / 4;
          // 加速で後ろへ、曲がると外側へ、荷重が移る
          wheel.load = Math.max(0, REST - (front ? 1 : -1) * MASS * ax * HEIGHT / (4 * BASE) - (py > 0 ? 1 : -1) * MASS * ay * HEIGHT / (4 * TRACK));
          let limit = wheel.load * grip * clamp(1.06 - 0.06 * wheel.load / REST, 0.75, 1.05);
          const turn = front ? steer : 0, c = Math.cos(turn), s = Math.sin(turn);
          const wx = along - spin * py, wy = across + spin * px, u = wx * c + wy * s, v = -wx * s + wy * c;
          const slip = Math.atan2(v, Math.max(Math.abs(u), 2)), hold = -v * share / dt * 0.5, side = -curve(slip, lerp(0.75, 0.95, assist)) * limit;
          const lateral = Math.abs(hold) < Math.abs(side) ? hold : side;
          let drive = 0;
          if (input.throttle > 0) drive = Math.min(DRIVE, POWER / Math.max(u, 1)) * input.throttle * 0.25 * clamp((46 - u) / 2);
          else if (input.brake > 0 && u < 0.5) drive = -DRIVE * 0.125 * input.brake * clamp((6 + u) / 2);
          let pedal = u > 0.5 ? BRAKE * input.brake * (front ? 0.62 : 0.38) * 0.5 : 0;
          const locked = kit.values.hand && !front;
          if (locked) { pedal = Math.max(pedal, BRAKE * 0.4); drive = 0; if (Math.abs(u) > 2) limit *= lerp(0.75, 0.9, assist); }
          if (!input.throttle && !input.brake) pedal = Math.max(pedal, Math.abs(u) < 0.6 ? 3800 : 170);
          let forward = drive - Math.sign(u) * Math.min(pedal, Math.abs(u) * share / dt * 0.5), sideways = lateral;
          const usage = Math.hypot(forward, sideways) / Math.max(limit, 1);
          if (usage > 1) { forward /= usage; sideways /= usage; }
          Object.assign(wheel, { limit, usage: locked && Math.abs(u) > 2 ? Math.max(usage, 1.1) : usage, fx: forward * c - sideways * s, fy: forward * s + sideways * c, slide: Math.abs(v) + (usage > 1 ? 2 : 0) });
          fx += wheel.fx; fy += wheel.fy; torque += px * wheel.fy - py * wheel.fx;
        });
        const wish = Math.abs(along * Math.tan(steer)) / (2 * BASE), possible = G / Math.max(Math.hypot(vx, vy), 1), extra = Math.max(0, Math.abs(spin) - Math.min(wish, possible) - 0.25);
        torque -= Math.sign(spin) * extra * INERTIA * 4 * assist;
        const blend = 1 - Math.exp(-dt / 0.07);
        ax += (fx / MASS - ax) * blend; ay += (fy / MASS - ay) * blend;
        vx += (fx * cos - fy * sin) / MASS * dt; vy += (fx * sin + fy * cos) / MASS * dt;
        spin += torque / INERTIA * dt; angle = wrap(angle + spin * dt); x += vx * dt; y += vy * dt;
      };

      const place = (px, py) => [x + px * Math.cos(angle) - py * Math.sin(angle), y + px * Math.sin(angle) + py * Math.cos(angle)];
      const isManual = () => fingers || time < manualUntil;

      const report = () => {
        const speed = Math.hypot(vx, vy), kmh = Math.round(speed * 3.6 / 2) * 2, sliding = wheels.map((wheel, i) => (wheel.usage > 1 && speed > 3 ? i : -1)).filter((i) => i >= 0);
        const front = sliding.some((i) => i < 2), rear = sliding.some((i) => i > 1);
        const state = front && rear ? '4輪とも限界を超え、流れています' : rear ? '後輪が限界を超え、おしりが流れています' : front ? '前輪が限界を超え、曲がり切れずふくらんでいます' : 'タイヤは、つかむ力の範囲に収まっています';
        const text = `時速${kmh}km。${state}。${isManual() ? '' : '指で触ると、自分で運転できます。'}`;
        if (text !== told && (time * 4 | 0) !== ((time - 0.05) * 4 | 0)) { told = text; kit.status(text); }
      };

      const read = (p) => {
        const at = layout();
        if (!fingers) return;
        if (fingers.side === 'left') { fingers.dx = clamp((p.x - fingers.x) / at.r, -1, 1); fingers.dy = clamp((p.y - fingers.y) / at.r, -1, 1); const m = clamp((Math.abs(fingers.dx) - 0.1) / 0.9) ** 1.6 * Math.sign(fingers.dx); input = { steer: m, throttle: clamp(-fingers.dy * 1.4 + 0.45), brake: clamp(fingers.dy * 1.6 - 0.5) }; }
        else { const brake = Math.hypot(p.x - at.brake[0], p.y - at.brake[1]) < Math.hypot(p.x - at.gas[0], p.y - at.gas[1]); fingers.brake = brake; }
      };

      return {
        down(p) { const at = layout(); fingers = p.x < kit.width * 0.6 ? { side: 'left', x: p.x, y: p.y, dx: 0, dy: 0 } : { side: 'right' }; if (fingers.side === 'left' && Math.hypot(p.x - at.stick[0], p.y - at.stick[1]) < at.r) [fingers.x, fingers.y] = at.stick; read(p); },
        move(p) { read(p); },
        up() { fingers = null; manualUntil = time + 1.2; input = { steer: 0, throttle: 0, brake: 0 }; },
        step(dt) {
          time += dt;
          if (!isManual() || fingers?.side === 'right') autopilot();
          if (fingers?.side === 'right') { input.throttle = fingers.brake ? 0 : 1; input.brake = fingers.brake ? 1 : 0; } // 指が1本のときは、道に沿って曲がる
          for (let i = 0; i < 6; i++) physics(dt / 6);
          const speed = Math.hypot(vx, vy);
          // 道から離れ過ぎたら、いちばん近い道の上へ戻す
          stuck = Math.hypot(x, y) > 75 || (!isManual() && speed < 0.6) ? stuck + dt : 0;
          if (stuck > 2) { [x, y] = course[target]; const n = course[(target + 3) % 240]; angle = Math.atan2(n[1] - y, n[0] - x); vx = Math.cos(angle) * 5; vy = Math.sin(angle) * 5; spin = 0; stuck = 0; }
          wheels.forEach((wheel, i) => {
            if (wheel.usage > 1 && speed > 3 && wheel.load > 300) {
              const at = place(...WHEELS[i]);
              marks.push({ i, x: at[0], y: at[1], t: time, a: clamp(wheel.load / REST * 0.6, 0.15, 0.7) });
              if (kit.values.road === 'dry' && Math.random() < 0.35) smoke.push({ x: at[0], y: at[1], t: 0 });
            } else if (kit.values.road === 'wet' && speed > 7 && Math.random() < 0.2) { const at = place(...WHEELS[i]); smoke.push({ x: at[0], y: at[1], t: 0.25, wet: true }); }
          });
          if (marks.length > 900) marks.splice(0, marks.length - 900);
          for (const puff of smoke) puff.t += dt * 1.3;
          smoke = smoke.filter((puff) => puff.t < 1).slice(-60);
          zoom += (lerp(1.08, 0.78, clamp(speed / 18)) - zoom) * (1 - Math.exp(-2 * dt));
          report();
        },
        draw(ctx, w, h) {
          const c = kit.colors; scale = (w < 560 ? 23 : 30) * zoom;
          const lead = w < 560 ? 0.12 : 0.2;
          const camX = x + vx * lead, camY = y + vy * lead;
          ctx.fillStyle = kit.values.road === 'ice' ? c.skyLow : c.grass; ctx.fillRect(0, 0, w, h);
          ctx.save(); ctx.translate(w / 2, h * 0.44); ctx.scale(scale, scale); ctx.translate(-camX, -camY);
          // 草地の模様は、速さが分かるための目印
          ctx.fillStyle = c.hillNear; ctx.globalAlpha = 0.35;
          const span = w / scale / 2 + 4;
          for (let gx = Math.floor((camX - span) / 4); gx <= (camX + span) / 4; gx++) for (let gy = Math.floor((camY - span) / 4); gy <= (camY + span) / 4; gy++) {
            const n = Math.abs(Math.sin(gx * 12.9 + gy * 78.2) * 43758.5) % 1; ctx.beginPath(); ctx.ellipse(gx * 4 + n * 3, gy * 4 + (n * 7 % 1) * 3, 0.5 + n * 0.5, 0.35 + n * 0.3, n * 3, 0, 7); ctx.fill();
          }
          ctx.globalAlpha = 1;
          const trace = () => { ctx.beginPath(); course.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); };
          ctx.lineJoin = 'round'; trace(); ctx.strokeStyle = c.page; ctx.lineWidth = 9.4; ctx.stroke();
          trace(); ctx.strokeStyle = c.stone; ctx.lineWidth = 8.8; ctx.stroke();
          if (kit.values.road !== 'dry') { trace(); ctx.strokeStyle = kit.values.road === 'wet' ? c.water : c.page; ctx.globalAlpha = kit.values.road === 'wet' ? 0.3 : 0.55; ctx.lineWidth = 8.8; ctx.stroke(); ctx.globalAlpha = 1; }
          trace(); ctx.strokeStyle = c.page; ctx.lineWidth = 0.16; ctx.setLineDash([1.6, 1.8]); ctx.stroke(); ctx.setLineDash([]);

          ctx.strokeStyle = '#1b2130'; ctx.lineWidth = 0.24; ctx.lineCap = 'round';
          for (let i = 0; i < 4; i++) {
            let before = null;
            for (const mark of marks) { if (mark.i !== i) continue; if (before && mark.t - before.t < 0.12) { ctx.globalAlpha = mark.a * clamp(1 - (time - mark.t - 6) / 6) * 0.7; ctx.beginPath(); ctx.moveTo(before.x, before.y); ctx.lineTo(mark.x, mark.y); ctx.stroke(); } before = mark; }
          }
          ctx.globalAlpha = 1;
          for (const puff of smoke) { ctx.fillStyle = puff.wet ? '#bfe3f5' : '#f4f1ea'; ctx.globalAlpha = (1 - puff.t) * 0.55; ctx.beginPath(); ctx.arc(puff.x, puff.y, 0.25 + puff.t * 0.9, 0, 7); ctx.fill(); }
          ctx.globalAlpha = 1;

          // 車。曲がる力の分だけ、屋根が外側へずれて見える
          ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
          ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.roundRect(-2.1, -0.8, 4.35, 1.85, 0.4); ctx.fill();
          WHEELS.forEach(([px, py], i) => { ctx.save(); ctx.translate(px, py * 1.02); ctx.rotate(i < 2 ? steer : 0); ctx.fillStyle = '#1b2130'; ctx.beginPath(); ctx.roundRect(-0.36, -0.15, 0.72, 0.3, 0.08); ctx.fill(); ctx.restore(); });
          const roll = clamp(-ay / 9, -1, 1) * 0.12, pitch = clamp(-ax / 9, -1, 1) * 0.12;
          ctx.fillStyle = c.accent; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.roundRect(-2.15, -0.86, 4.3, 1.72, 0.42); ctx.fill(); ctx.stroke();
          ctx.translate(pitch, roll);
          ctx.fillStyle = c.glass; ctx.beginPath(); ctx.roundRect(-1.45, -0.7, 2.35, 1.4, 0.3); ctx.fill(); ctx.stroke();
          ctx.fillStyle = c.accent; ctx.beginPath(); ctx.roundRect(-1.0, -0.62, 1.35, 1.24, 0.2); ctx.fill(); ctx.stroke();
          ctx.translate(-pitch, -roll);
          ctx.fillStyle = input.brake > 0.05 || kit.values.hand ? '#ff4a36' : c.warm; ctx.fillRect(-2.16, -0.76, 0.16, 0.36); ctx.fillRect(-2.16, 0.4, 0.16, 0.36);
          ctx.fillStyle = '#fff3c4'; ctx.fillRect(2.0, -0.74, 0.14, 0.34); ctx.fillRect(2.0, 0.4, 0.14, 0.34);

          // 円の大きさが荷重とつかむ力の上限、矢印が今使っている力
          WHEELS.forEach(([px, py], i) => {
            const wheel = wheels[i], unit = 0.78 / REST, r = Math.max(0.08, wheel.limit * unit), over = wheel.usage > 1, cx = px * 1.05, cy = py * 1.45;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = over ? c.hot : c.page; ctx.globalAlpha = over ? 0.55 : 0.5; ctx.fill(); ctx.globalAlpha = 1;
            ctx.strokeStyle = over ? c.hot : c.ink; ctx.lineWidth = over ? 0.11 : 0.06; ctx.stroke();
            const ex = cx + wheel.fx * unit, ey = cy + wheel.fy * unit, long = Math.hypot(wheel.fx, wheel.fy) * unit;
            if (long > 0.08) { ctx.strokeStyle = c.ink; ctx.fillStyle = c.ink; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke(); const a = Math.atan2(ey - cy, ex - cx); ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * 0.14, ey + Math.sin(a) * 0.14); ctx.lineTo(ex + Math.cos(a + 2.4) * 0.2, ey + Math.sin(a + 2.4) * 0.2); ctx.lineTo(ex + Math.cos(a - 2.4) * 0.2, ey + Math.sin(a - 2.4) * 0.2); ctx.closePath(); ctx.fill(); }
          });
          ctx.restore(); ctx.restore();

          // 指の場所
          const at = layout(), pad = (px, py, r, on, label) => { ctx.globalAlpha = on ? 0.95 : 0.72; ctx.fillStyle = on ? c.hot : c.page; ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; kit.text(ctx, label, px, py + 5, { size: w < 560 ? 12 : 13, align: 'center', weight: 700, color: c.ink }); };
          const base = fingers && fingers.side === 'left' ? [fingers.x, fingers.y] : at.stick;
          ctx.globalAlpha = 0.72; ctx.fillStyle = c.page; ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(...base, at.r, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
          const nx = fingers && fingers.side === 'left' ? fingers.dx : input.steer, ny = fingers && fingers.side === 'left' ? fingers.dy : 0;
          ctx.fillStyle = c.ink; ctx.beginPath(); ctx.arc(base[0] + nx * at.r * 0.6, base[1] + ny * at.r * 0.6, at.r * 0.38, 0, 7); ctx.fill();
          kit.text(ctx, '曲がる', base[0], base[1] - at.r - 8, { size: w < 560 ? 12 : 13, align: 'center', weight: 700, halo: c.page });
          pad(...at.gas, at.r * 0.86, input.throttle > 0.05, 'アクセル'); pad(...at.brake, at.r * 0.66, input.brake > 0.05, 'ブレーキ');
          kit.text(ctx, '円 = つかめる力の上限', 14, 24, { size: w < 560 ? 12 : 13, weight: 700, halo: c.page });
          kit.text(ctx, '矢印 = 今使っている力', 14, 43, { size: w < 560 ? 12 : 13, weight: 700, halo: c.page });
        },
      };
    },
  });
}
