// 上から見た街区。車間の式、信号、交差点の許し、譲り方は CarFollowing.cs / TrafficSimulation.cs と同じ考え方。
{
  const { clamp, lerp } = DemoKit;
  const BLOCK = 64, HALF = 9, OUT = 14, STREET = 2.1;
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 東、南、西、北（画面の下が南）
  const LIGHT = { green: '#2f9e6b', yellow: '#dd9f1f', red: '#d9483b' };
  const TURN = { straight: 0, left: 1, right: 2 };

  // ---- 車間の式（IDM）----
  const STYLE = { accel: 2.2, comfort: 2.8, headway: 1.1, gap: 2 };
  const follow = (v, desired, gap, lead) => {
    const free = Math.max(1 - (v / Math.max(desired, 0.1)) ** 4, -STYLE.comfort / STYLE.accel);
    const wanted = STYLE.gap + Math.max(0, v * STYLE.headway + v * (v - lead) / (2 * Math.sqrt(STYLE.accel * STYLE.comfort)));
    return Math.max(STYLE.accel * (free - (wanted / Math.max(gap, 0.1)) ** 2), -8);
  };
  const advance = (v, a, dt) => (a >= 0 ? v + a * dt : v <= 0.01 ? 0 : v / (1 - a * dt / v));

  function buildTown(nx, ny) {
    const lanes = [], inbound = {}, outbound = {};
    const left = (d) => [DIR[d][1], -DIR[d][0]];
    const add = (points, extra) => {
      let length = 0; const at = [0];
      for (let i = 1; i < points.length; i++) { length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); at.push(length); }
      lanes.push({ points, at, length, next: [], prev: [], cars: [], flow: 1, junction: -1, limit: 11, yieldUntil: 0, yieldFrom: 0, ...extra, id: lanes.length });
      return lanes[lanes.length - 1];
    };
    const center = (i, j) => [(i + 0.5) * BLOCK, (j + 0.5) * BLOCK];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let d = 0; d < 4; d++) {
      const [cx, cy] = center(i, j), [dx, dy] = DIR[d], [lx, ly] = left(d);
      const pi = i - dx, pj = j - dy, inside = pi >= 0 && pj >= 0 && pi < nx && pj < ny;
      const back = inside ? BLOCK - HALF : BLOCK / 2 + OUT;
      const lane = add([[cx - dx * back + lx * STREET, cy - dy * back + ly * STREET], [cx - dx * HALF + lx * STREET, cy - dy * HALF + ly * STREET]], { entry: !inside, dir: d });
      inbound[`${i},${j},${d}`] = lane;
      if (inside) outbound[`${pi},${pj},${d}`] = lane;
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny)
        outbound[`${i},${j},${d}`] = add([[cx + dx * HALF + lx * STREET, cy + dy * HALF + ly * STREET], [cx + dx * (BLOCK / 2 + OUT) + lx * STREET, cy + dy * (BLOCK / 2 + OUT) + ly * STREET]], { exit: true, dir: d });
    }
    const junctions = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const id = junctions.length, crossings = [];
      for (let d = 0; d < 4; d++) for (let e = 0; e < 4; e++) {
        if (e === (d + 2) % 4) continue;
        const from = inbound[`${i},${j},${d}`], to = outbound[`${i},${j},${e}`];
        const turn = d === e ? TURN.straight : DIR[d][0] * DIR[e][1] - DIR[d][1] * DIR[e][0] > 0 ? TURN.right : TURN.left;
        const a = from.points[1], b = to.points[0], corner = d % 2 === 0 ? [b[0], a[1]] : [a[0], b[1]], points = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, u = 1 - t;
          points.push(turn ? [u * u * a[0] + 2 * u * t * corner[0] + t * t * b[0], u * u * a[1] + 2 * u * t * corner[1] + t * t * b[1]] : [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
        }
        const lane = add(points, { junction: id, turn, group: (d % 2) * 2 + (turn === TURN.right ? 1 : 0), limit: turn ? 5.5 : 11, arm: turn ? e : -1, entryLane: from.id });
        from.next.push(lane); lane.next.push(to); lane.prev.push(from); to.prev.push(lane); crossings.push(lane);
      }
      for (const a of crossings) a.conflicts = new Set(crossings.filter((b) => a !== b && a.entryLane !== b.entryLane
        && a.points.some((p) => b.points.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.9))));
      junctions.push({ id, center: center(i, j), offset: (i + j) * 5, crossings, busy: new Set() });
    }
    return { lanes, junctions, inbound, nx, ny };
  }

  const PHASES = [[0, 9], [1, 3.5], [2, 9], [3, 3.5]], YELLOW = 2, CLEAR = 1.4;
  const CYCLE = PHASES.reduce((sum, [, green]) => sum + green + YELLOW + CLEAR, 0);
  // 数える変数を持たず、時刻だけから色を求める
  const lightAt = (junction, group, time) => {
    let t = (time + junction.offset) % CYCLE;
    for (const [open, green] of PHASES) {
      if (t < green + YELLOW) return open !== group ? 'red' : t < green ? 'green' : 'yellow';
      t -= green + YELLOW + CLEAR;
      if (t < 0) return 'red';
    }
    return 'red';
  };

  const pointAt = (lane, s) => {
    const { points, at } = lane; let i = 1;
    while (i < points.length - 1 && at[i] < s) i++;
    const t = (s - at[i - 1]) / (at[i] - at[i - 1]), a = points[i - 1], b = points[i];
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), Math.atan2(b[1] - a[1], b[0] - a[0])];
  };

  DemoKit.mount('city-traffic', {
    label: '上から見た街区を、車が信号を守って走る図',
    height: (w) => (w < 560 ? w * 1.02 : w * 0.64),
    grab: () => false,
    controls: [
      { id: 'density', type: 'range', label: '混み具合', min: 0.1, max: 1, step: 0.05, value: 0.5, format: (v) => `${Math.round(v * 100)}%` },
      { id: 'signals', type: 'toggle', label: '信号', value: true },
      { id: 'heat', type: 'toggle', label: '混んだ道に色', value: false },
      { id: 'crash', type: 'button', label: '事故を起こす' },
      { id: 'ambulance', type: 'button', label: '救急車を呼ぶ' },
    ],
    create(kit) {
      const random = DemoKit.random(12);
      let town, cars, walkers, time, crash, message, messageUntil, told, scale, originX, originY, buildings;

      const reset = (w, h) => {
        const nx = w < 560 ? 2 : 3;
        if (!town || town.nx !== nx) {
          town = buildTown(nx, 2); cars = []; walkers = []; time = 0; crash = null; message = ''; messageUntil = 0; told = '';
          buildings = [];
          for (let i = 0; i <= nx; i++) for (let j = 0; j <= 2; j++) buildings.push(block(i, j));
          for (let i = 0; i < 900; i++) step(0.05); // 開いた瞬間から、流れている街に見せる
        }
        scale = Math.max(w / (nx * BLOCK), h / (2 * BLOCK));
        originX = (w - nx * BLOCK * scale) / 2; originY = (h - 2 * BLOCK * scale) / 2;
      };

      const block = (i, j) => {
        const x = (i - 0.5) * BLOCK + 7.4, y = (j - 0.5) * BLOCK + 7.4, size = BLOCK - 14.8, houses = [], trees = [];
        if ((i * 2 + j) % 5 === 2) {
          for (let k = 0; k < 13; k++) trees.push([x + 4 + random() * (size - 8), y + 4 + random() * (size - 8), 2 + random() * 1.8]);
          return { x, y, size, park: true, houses, trees };
        }
        const columns = 2 + Math.floor(random() * 2), rows = 2;
        for (let a = 0; a < columns; a++) for (let b = 0; b < rows; b++) {
          const w = size / columns, h = size / rows, inset = 1.4 + random() * 1.6;
          houses.push([x + a * w + inset, y + b * h + inset, w - inset * 2, h - inset * 2, Math.floor(random() * 5)]);
        }
        return { x, y, size, houses, trees };
      };

      const pick = (lane, goal) => {
        if (!lane || lane.next.length === 0) return null;
        if (goal) return lane.next.reduce((best, next) => ((goal[next.id] ?? 1e9) < (goal[best.id] ?? 1e9) ? next : best));
        if (lane.next.length === 1) return lane.next[0];
        let best = null, bestScore = -1;
        for (const next of lane.next) {
          const flow = Math.max(next.next[0].flow, 0.05), weight = [1, 0.45, 0.35][next.turn] * flow * flow;
          const score = random() ** (1 / weight);
          if (score > bestScore) { bestScore = score; best = next; }
        }
        return best;
      };

      const spawn = (lane, extra = {}) => {
        const car = { lane, s: 5, v: 7, length: 4.4, side: 0, hold: null, prev: null, wait: 0, hurry: 0.9 + random() * 0.22, paint: Math.floor(random() * 5), goal: null, ...extra };
        car.next = pick(lane, car.goal); car.after = pick(car.next, car.goal);
        cars.push(car); lane.cars.push(car);
        return car;
      };
      const hasRoom = (lane) => lane.cars.every((car) => car.s - car.length > 12);

      // 行き先から逆向きに、全部の道の所要時間を1回で求める
      const timesTo = (target) => {
        const times = { [target.id]: 0 }, open = [target];
        while (open.length) {
          open.sort((a, b) => times[b.id] - times[a.id]);
          const lane = open.pop();
          for (const from of lane.prev) {
            const cost = times[lane.id] + from.length / (from.limit * Math.max(from.flow, 0.1));
            if (cost < (times[from.id] ?? Infinity)) { times[from.id] = cost; if (!open.includes(from)) open.push(from); }
          }
        }
        return times;
      };

      const say = (text, seconds = 5) => { message = text; messageUntil = time + seconds; };

      kit.on('crash', () => {
        if (crash) { crash = null; say('事故の車をどけました。詰まっていた車が、前から順に動き出します。'); return; }
        const candidates = town.lanes.filter((lane) => lane.junction < 0 && !lane.exit && !lane.entry);
        const lane = candidates[Math.floor(random() * candidates.length)];
        crash = { lane, s: lane.length * 0.55, length: 7, time: 0 };
        lane.cars = lane.cars.filter((car) => { const hit = Math.abs(car.s - crash.s + 3) < 9; if (hit) cars.splice(cars.indexOf(car), 1); return !hit; });
        say('事故です。後ろに列ができ、手前の交差点では、ほかの道を選ぶ車が増えます。', 8);
      });
      kit.on('ambulance', () => {
        if (cars.some((car) => car.siren)) { say('救急車は、もう向かっています。'); return; }
        const target = crash ? crash.lane : town.lanes.filter((lane) => lane.exit)[Math.floor(random() * 4)];
        const times = timesTo(target);
        const entries = town.lanes.filter((lane) => lane.entry && hasRoom(lane) && times[lane.id] < 1e6);
        if (entries.length === 0) { say('入口が詰まっています。もう一度押してください。'); return; }
        entries.sort((a, b) => times[b.id] - times[a.id]);
        spawn(entries[0], { siren: true, length: 6, hurry: 1.35, goal: times, target });
        say('救急車が来ました。前の車は左へ寄り、救急車は空いた真ん中を抜けます。', 7);
      });
      kit.on('signals', (on) => say(on ? '信号が付きました。' : '信号が消えました。先に来た車から、ぶつからない組み合わせだけが通ります。', 6));

      const lastOf = (lane) => lane.cars.reduce((last, car) => (!last || car.s < last.s ? car : last), null);
      const tryPass = (car) => {
        const crossing = car.next, junction = town.junctions[crossing.junction], toEnd = car.lane.length - car.s;
        if (kit.values.signals && !car.siren) {
          const light = lightAt(junction, crossing.group, time);
          if (light === 'red' || (light === 'yellow' && car.v * car.v / 8 < toEnd)) return;
        }
        for (const other of junction.held.keys()) if (crossing.conflicts.has(other)) return;
        if (crossing.arm >= 0 && junction.busy.has(crossing.arm)) return;
        const exit = crossing.next[0], last = lastOf(exit);
        const free = (last ? last.s - last.length + Math.max(0, last.v - 1) * 3 : exit.length) - (exit.heading || 0);
        if (free < car.length + STYLE.gap) return;
        car.hold = crossing; junction.held.set(crossing, true); exit.heading = (exit.heading || 0) + car.length + STYLE.gap;
      };

      const step = (dt) => {
        time += dt;
        for (const junction of town.junctions) { junction.held = new Map(); junction.busy.clear(); }
        for (const lane of town.lanes) { lane.cars = []; lane.heading = 0; }
        for (const car of cars) {
          car.lane.cars.push(car);
          if (car.hold) { town.junctions[car.hold.junction].held.set(car.hold, true); if (car.lane !== car.hold.next[0]) car.hold.next[0].heading += car.length + STYLE.gap; }
          if (car.siren) {
            let lane = car.lane, from = car.s;
            for (const next of [car.next, car.after, null]) { if (!lane) break; lane.yieldUntil = time + 1; lane.yieldFrom = from; lane = next; from = 0; }
          }
        }
        for (const walker of walkers) town.junctions[walker.junction].busy.add(walker.arm);
        for (const lane of town.lanes) {
          const mean = lane.cars.length ? lane.cars.reduce((sum, car) => sum + car.v, 0) / lane.cars.length / lane.limit : 1;
          lane.flow += (clamp(mean) - lane.flow) * (1 - Math.exp(-dt / 4));
        }

        // 交差点の許し。サイレン、長く待った車、直進の順
        const waiting = cars.filter((car) => !car.hold && car.next && car.next.junction >= 0
          && car.lane.length - car.s < car.v * car.v / (2 * STYLE.comfort) + car.v + 4
          && (car.siren || !car.lane.cars.some((other) => other.s > car.s)));
        waiting.sort((a, b) => rank(b) - rank(a));
        waiting.forEach(tryPass);

        for (const car of cars) {
          const toEnd = car.lane.length - car.s;
          let desired = car.lane.limit * car.hurry;
          car.yields = !car.siren && car.lane.yieldUntil > time && car.s > car.lane.yieldFrom;
          if (car.yields) desired *= 0.3;
          if (car.next) desired = Math.min(desired, Math.sqrt(car.next.limit ** 2 * (car.siren ? 1.5 : 1) + 4.4 * Math.max(0, toEnd)));
          let a = follow(car.v, desired, 500, desired);
          const look = (lane, offset, after) => {
            let nearest = null;
            for (const other of lane.cars) if (other !== car && other.s > after && (!car.siren || Math.abs(other.side - car.side) < 1.8) && (!nearest || other.s < nearest.s)) nearest = other;
            if (crash && crash.lane === lane && crash.s > after && (!nearest || crash.s < nearest.s)) nearest = { s: crash.s, length: crash.length, v: 0 };
            if (nearest) a = Math.min(a, follow(car.v, desired, offset + nearest.s - nearest.length, nearest.v));
            return !!nearest;
          };
          if (!look(car.lane, -car.s, car.s)) {
            if (car.next && car.next.junction >= 0 && car.hold !== car.next) a = Math.min(a, follow(car.v, desired, toEnd + 0.8, 0));
            else if (car.next && !look(car.next, toEnd, -1e9) && car.after) look(car.after, toEnd + car.next.length, -1e9);
          }
          // 同じ入口から別の方へ分かれた車の、残っている後ろの端
          if (car.next && toEnd < 25) for (const sibling of car.lane.next) if (sibling !== car.next) for (const other of sibling.cars) if (other.s - other.length < 3) a = Math.min(a, follow(car.v, desired, Math.max(0.5, toEnd + other.s - other.length), other.v));
          car.a = a;
        }

        for (const car of cars) {
          const v = advance(car.v, car.a, dt);
          car.s += (car.v + v) / 2 * dt; car.v = v; car.wait = v < 0.4 ? car.wait + dt : 0;
          const straight = car.lane.junction < 0, target = straight ? (car.siren ? 1.5 : car.yields ? -1.1 : 0) : 0;
          car.side += clamp(target - car.side, -1, 1) * Math.min(1, Math.max(car.yields ? 0.4 : 0, Math.min(1.6, v * 0.4)) * dt / Math.max(Math.abs(target - car.side), 0.01));
          while (car.next && car.s >= car.lane.length) { car.s -= car.lane.length; car.prev = car.lane; car.lane = car.next; car.next = car.after; car.after = pick(car.next, car.goal); }
          if (car.hold && car.prev === car.hold && car.s > car.length) car.hold = null;
          if (car.siren && crash && car.lane === crash.lane && crash.s - crash.length - car.s < 6) {
            car.help = (car.help || 0) + dt;
            if (car.help > 3) { crash = null; car.siren = false; car.goal = null; car.hurry = 1; car.after = pick(car.next); say('救急車が着きました。事故の車が片づき、流れが戻ります。', 6); }
          }
        }
        cars = cars.filter((car) => !(car.lane.exit && car.s > car.lane.length - 1));

        const wanted = Math.round(kit.values.density * town.nx * 2 * 8);
        if (cars.length < wanted) {
          const entries = town.lanes.filter((lane) => lane.entry && hasRoom(lane));
          if (entries.length && random() < dt * 5) spawn(entries[Math.floor(random() * entries.length)]);
        }

        if (kit.values.signals && random() < dt * 0.9) {
          const junction = town.junctions[Math.floor(random() * town.junctions.length)];
          const group = random() < 0.5 ? 0 : 2; // 東西が青なら、北と南の横断歩道を渡れる
          const now = (time + junction.offset) % CYCLE, start = group === 0 ? 0 : 9 + 3.5 + 2 * (YELLOW + CLEAR);
          if (now >= start && now < start + 3) {
            const arm = (group === 0 ? 1 : 0) + (random() < 0.5 ? 2 : 0), forward = random() < 0.5;
            for (let k = 0; k < 1 + random() * 3; k++) walkers.push({ junction: junction.id, arm, t: -k * 0.08, forward, lane: random() * 2 - 1, paint: Math.floor(random() * 3) });
          }
        }
        for (const walker of walkers) walker.t += dt * 0.17;
        walkers = walkers.filter((walker) => walker.t < 1);
      };
      const rank = (car) => (car.siren ? 1000 : 0) + car.wait * 0.3 + (car.next.turn === TURN.straight ? 2 : 0) - (car.lane.length - car.s) * 0.05;

      const report = () => {
        const stopped = cars.filter((car) => car.v < 0.5).length;
        const mean = cars.length ? cars.reduce((sum, car) => sum + car.v, 0) / cars.length : 0;
        const text = time < messageUntil ? message : `${cars.length}台が走っています。平均は時速${Math.round(mean * 3.6)}km、止まっているのは${stopped}台です。`;
        if (text !== told) { told = text; kit.status(text); }
      };

      const paints = (c) => [c.cloth, c.metal, c.strong, c.accent, c.muted];
      const drawCar = (ctx, c, car) => {
        const [x, y, angle] = pointAt(car.lane, car.s - car.length / 2 >= 0 ? car.s - car.length / 2 : 0);
        const behind = Math.min(0, car.s - car.length / 2);
        ctx.save();
        ctx.translate(x + Math.cos(angle) * behind - Math.sin(angle) * car.side, y + Math.sin(angle) * behind + Math.cos(angle) * car.side);
        ctx.rotate(angle);
        const half = car.length / 2, wide = car.goal || car.siren ? 1.1 : 0.98;
        ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.roundRect(-half + 0.3, -wide + 0.45, car.length, wide * 2, 0.6); ctx.fill();
        ctx.fillStyle = car.siren ? '#fff' : paints(c)[car.paint]; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.22;
        ctx.beginPath(); ctx.roundRect(-half, -wide, car.length, wide * 2, 0.7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.ink; ctx.globalAlpha = 0.65;
        ctx.fillRect(half - 1.75, -wide + 0.3, 0.75, wide * 2 - 0.6); ctx.fillRect(-half + 0.5, -wide + 0.35, 0.5, wide * 2 - 0.7);
        ctx.globalAlpha = 1;
        if (car.a < -0.6 || car.v < 0.2) { ctx.fillStyle = LIGHT.red; ctx.fillRect(-half - 0.15, -wide + 0.1, 0.45, 0.6); ctx.fillRect(-half - 0.15, wide - 0.7, 0.45, 0.6); }
        const turning = car.lane.junction >= 0 ? car.lane.turn : car.next && car.lane.length - car.s < 26 ? car.next.turn : 0;
        if (turning && Math.sin(time * 9) > 0) { ctx.fillStyle = LIGHT.yellow; const side = turning === TURN.left ? -wide : wide - 0.6; ctx.fillRect(half - 0.5, side, 0.6, 0.6); ctx.fillRect(-half - 0.1, side, 0.6, 0.6); }
        if (car.siren) {
          const blink = Math.sin(time * 14) > 0;
          ctx.fillStyle = LIGHT.red; ctx.fillRect(-0.35, -wide + 0.25, 0.7, wide * 2 - 0.5);
          ctx.fillStyle = blink ? '#ff5b4a' : '#3d7dff'; ctx.beginPath(); ctx.arc(0.1, 0, 0.55, 0, 7); ctx.fill();
          ctx.strokeStyle = blink ? '#ff5b4a' : '#3d7dff'; ctx.lineWidth = 0.35; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(0, 0, 4.6 + (time * 9 % 4), 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.restore();
      };

      reset(kit.width || 700, kit.height || 440);
      return {
        resize: reset,
        step(dt) { step(dt); report(); },
        draw(ctx, w, h) {
          const c = kit.colors, wide = town.nx * BLOCK, high = 2 * BLOCK;
          ctx.fillStyle = c.panel; ctx.fillRect(0, 0, w, h);
          ctx.save(); ctx.translate(originX, originY); ctx.scale(scale, scale);
          // 街区
          for (const b of buildings) {
            ctx.fillStyle = b.park ? c.grass : c.soft; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.size, b.size, 2.5); ctx.fill();
            for (const [x, y, bw, bh, tone] of b.houses) {
              ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(x + 0.9, y + 1.1, bw, bh);
              ctx.fillStyle = [c.panel, c.page, c.strong, c.page, c.warm][tone]; ctx.strokeStyle = c.line; ctx.lineWidth = 0.3; ctx.fillRect(x, y, bw, bh); ctx.strokeRect(x, y, bw, bh);
            }
            for (const [x, y, r] of b.trees) { ctx.fillStyle = c.hillNear; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.fillStyle = c.grass; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.6, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
          }
          // 道
          ctx.fillStyle = c.stone; ctx.globalAlpha = 0.6; ctx.beginPath();
          for (let i = 0; i < town.nx; i++) ctx.rect((i + 0.5) * BLOCK - 4.6, -OUT, 9.2, high + OUT * 2);
          for (let j = 0; j < 2; j++) ctx.rect(-OUT, (j + 0.5) * BLOCK - 4.6, wide + OUT * 2, 9.2);
          ctx.fill(); ctx.globalAlpha = 1;
          if (kit.values.heat) for (const lane of town.lanes) {
            if (lane.junction >= 0) continue;
            ctx.globalAlpha = clamp((1 - lane.flow) * 0.85); ctx.strokeStyle = LIGHT.red; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(...lane.points[0]); ctx.lineTo(...lane.points[1]); ctx.stroke(); ctx.globalAlpha = 1;
          }
          ctx.strokeStyle = c.page; ctx.lineWidth = 0.3; ctx.setLineDash([2.4, 2]);
          for (const lane of town.lanes) if (lane.junction < 0) {
            const [lx, ly] = [DIR[lane.dir][1], -DIR[lane.dir][0]];
            ctx.beginPath(); ctx.moveTo(lane.points[0][0] - lx * STREET, lane.points[0][1] - ly * STREET); ctx.lineTo(lane.points[1][0] - lx * STREET, lane.points[1][1] - ly * STREET); ctx.stroke();
          }
          ctx.setLineDash([]);
          for (const junction of town.junctions) for (let d = 0; d < 4; d++) {
            const [cx, cy] = junction.center, [dx, dy] = DIR[d];
            ctx.fillStyle = c.page; ctx.globalAlpha = 0.85;
            for (let k = -3; k <= 3; k++) { const px = cx + dx * 6.4 - dy * k * 1.25, py = cy + dy * 6.4 + dx * k * 1.25; ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(dy, dx)); ctx.fillRect(-1.1, -0.32, 2.2, 0.64); ctx.restore(); }
            ctx.globalAlpha = 1;
            // 停止線に付けた信号。直進・左折と、右折の2つ
            const [lx, ly] = [dy, -dx], sx = cx - dx * (HALF - 0.3), sy = cy - dy * (HALF - 0.3);
            const on = kit.values.signals, group = (d % 2) * 2;
            ctx.lineWidth = 0.95; ctx.lineCap = 'butt';
            ctx.strokeStyle = on ? LIGHT[lightAt(junction, group, time)] : c.muted; ctx.beginPath(); ctx.moveTo(sx + lx * 1.55, sy + ly * 1.55); ctx.lineTo(sx + lx * 4.3, sy + ly * 4.3); ctx.stroke();
            ctx.strokeStyle = on ? LIGHT[lightAt(junction, group + 1, time)] : c.muted; ctx.beginPath(); ctx.moveTo(sx + lx * 0.2, sy + ly * 0.2); ctx.lineTo(sx + lx * 1.25, sy + ly * 1.25); ctx.stroke();
          }
          for (const walker of walkers) {
            if (walker.t < 0) continue;
            const [cx, cy] = town.junctions[walker.junction].center, [dx, dy] = DIR[walker.arm], across = lerp(-5.2, 5.2, walker.forward ? walker.t : 1 - walker.t);
            const x = cx + dx * (6.4 + walker.lane) - dy * across, y = cy + dy * (6.4 + walker.lane) + dx * across;
            ctx.fillStyle = [c.accent, c.hair, c.cloth][walker.paint]; ctx.strokeStyle = c.page; ctx.lineWidth = 0.25; ctx.beginPath(); ctx.ellipse(x, y, 0.95, 0.65, Math.atan2(dx, -dy), 0, 7); ctx.fill(); ctx.stroke();
            ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(x, y, 0.45, 0, 7); ctx.fill();
          }
          if (crash) {
            const [x, y, angle] = pointAt(crash.lane, crash.s - 3);
            ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
            for (const [ox, oy, turn, tone] of [[1.6, -0.3, 0.5, c.accent], [-2.2, 0.6, -0.25, c.metal]]) { ctx.save(); ctx.translate(ox, oy); ctx.rotate(turn); ctx.fillStyle = tone; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.25; ctx.beginPath(); ctx.roundRect(-2.2, -1, 4.4, 2, 0.6); ctx.fill(); ctx.stroke(); ctx.restore(); }
            ctx.restore();
            for (let k = 0; k < 4; k++) { const t = (time * 0.35 + k / 4) % 1; ctx.fillStyle = c.ink; ctx.globalAlpha = 0.22 * (1 - t); ctx.beginPath(); ctx.arc(x + t * 5 + Math.sin(k * 4) * 0.8, y - t * 7, 1 + t * 3, 0, 7); ctx.fill(); }
            ctx.globalAlpha = 1; ctx.fillStyle = LIGHT.yellow; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.35; ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 2.8, y - 4.2); ctx.lineTo(x - 2.8, y - 4.2); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = c.ink; ctx.fillRect(x - 0.3, y - 7.6, 0.6, 1.8); ctx.fillRect(x - 0.3, y - 5.3, 0.6, 0.6);
          }
          for (const car of cars) if (!car.siren) drawCar(ctx, c, car);
          for (const car of cars) if (car.siren) drawCar(ctx, c, car);
          ctx.restore();
        },
      };
    },
  });
}
