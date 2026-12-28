// 図: 上から見た区画の読み込み。予測、優先度、上限、失敗と頼み直しは code/WorldSim/Stream と同じ決まりで動く
{
  const { clamp, lerp } = DemoKit;
  const LAYERS = [ // 近い、中、遠い
    { size: 128, load: 128, keep: 176, mb: [6, 14] }, { size: 256, load: 384, keep: 480, mb: [14, 34] }, { size: 512, load: 1024, keep: 1280, mb: [6, 6] },
  ];
  const HALF = 4096, LIMIT = 600;
  const KINDS = { walk: ['走る', 6, 6, 6], horse: ['馬', 14, 1.6, 8], car: ['車', 33.3, .5, 9], jet: ['戦闘機', 90, .4, 10] };
  const hash = (a, b, c = 0) => { let x = (a * 374761393 + b * 668265263 + c * 2147483629) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const road = (z) => 260 * Math.sin(z / 420) + 120 * Math.sin(z / 170 + 1);
  const cross = (x) => 300 * Math.sin(x / 520 + 2);

  DemoKit.mount('stream-world', {
    label: '上から見た世界。動く車の先に、区画が読まれて細かくなり、後ろの区画は粗い形へ戻る',
    height: (w) => Math.round(w < 560 ? w * 1.05 : Math.min(w * 0.6, 560)),
    controls: [
      { id: 'kind', type: 'choice', label: '乗り物', value: 'car', options: Object.entries(KINDS).map(([key, [name]]) => [key, name]) },
      { id: 'disk', type: 'range', label: '読む速さ', min: 8, max: 120, step: 1, value: 60, format: (v) => `毎秒${v}MB` },
      { id: 'ahead', type: 'toggle', label: '行き先を予測する', value: true },
      { id: 'broken', type: 'toggle', label: '壊れたファイルを混ぜる', value: false },
      { id: 'warp', type: 'button', label: '遠くへ瞬間移動' },
    ],
    create(kit) {
      const state = { x: road(-900), z: -900, vx: 0, vz: 1, now: 0, target: null, zoom: 1, floors: new Map(), late: 0, warp: 0, count: { read: 0, freed: 0, retry: 0, evicted: 0 } };
      const cells = new Map(); // 'k,x,z' → { phase, shown, until, retryAt, failures, since, mb, done }
      const id = (k, x, z) => `${k},${x},${z}`, weight = (k, x, z) => Math.round(lerp(...LAYERS[k].mb, hash(x, z, k)));
      const isBad = (k, x, z) => kit.values.broken && k < 2 && hash(x, z, 40 + k) < .2;
      const get = (k, x, z) => { const key = id(k, x, z); let cell = cells.get(key); if (!cell) cells.set(key, cell = { k, x, z, phase: 0, shown: 0, until: 0, retryAt: 0, failures: 0, since: 0, done: 0, mb: weight(k, x, z) }); return cell; };
      const distance = (k, x, z, px, pz) => { const s = LAYERS[k].size, dx = Math.max(Math.abs(px - (x + .5) * s) - s / 2, 0), dz = Math.max(Math.abs(pz - (z + .5) * s) - s / 2, 0); return Math.hypot(dx, dz); };

      const predict = () => {
        const [, speed, turnRate, horizon] = KINDS[kit.values.kind], points = [{ x: state.x, z: state.z, t: 0 }];
        if (!kit.values.ahead || state.warp > 0) return points;
        for (let i = 1; i <= 4; i++) {
          const t = horizon * i / 4, d = speed * t, turn = Math.min(turnRate * t, 1.6), chord = d * Math.sin(turn / 2) / (turn / 2);
          points.push({ x: state.x + state.vx * d, z: state.z + state.vz * d, t });
          for (const a of [turn / 2, -turn / 2]) points.push({ x: state.x + (state.vx * Math.cos(a) - state.vz * Math.sin(a)) * chord, z: state.z + (state.vx * Math.sin(a) + state.vz * Math.cos(a)) * chord, t: t * 1.5 });
        }
        return points;
      };

      const plan = (points) => {
        const pace = Math.max(KINDS[kit.values.kind][1], 8), requests = [];
        LAYERS.forEach((layer, k) => {
          const seen = new Set();
          points.forEach((p, i) => {
            const reach = i ? layer.load / 2 : layer.keep;
            for (let z = Math.floor((p.z - reach) / layer.size); z <= Math.floor((p.z + reach) / layer.size); z++) for (let x = Math.floor((p.x - reach) / layer.size); x <= Math.floor((p.x + reach) / layer.size); x++) {
              const key = id(k, x, z);
              if (seen.has(key) || Math.abs((x + .5) * layer.size) > HALF || Math.abs((z + .5) * layer.size) > HALF) continue;
              seen.add(key);
              const cell = get(k, x, z), live = cell.phase === 1 || cell.phase === 2;
              let urgency = Infinity, wanted = false;
              points.forEach((q, j) => { const d = distance(k, x, z, q.x, q.z); urgency = Math.min(urgency, q.t + d / pace); wanted ||= d <= (j ? layer.load / 2 : live ? layer.keep : layer.load); });
              cell.urgency = urgency;
              if (wanted && state.now >= cell.retryAt) cell.until = Math.max(cell.until, state.now + 4);
              if (wanted && !live && state.now >= cell.retryAt) requests.push([k === 2 ? urgency * .25 - 4 : k === 1 ? (urgency < 2 ? urgency - 30 : urgency) : urgency + 2, cell]);
            }
          });
        });
        return requests.sort((a, b) => a[0] - b[0]).map(([, cell]) => cell);
      };

      const stream = (dt) => {
        const points = predict(), requests = plan(points);
        let used = 0, loading = 0;
        const loads = [];
        for (const [key, cell] of cells) {
          if (cell.phase === 1) { loading++; loads.push(cell); }
          if (cell.phase === 1 || cell.phase === 2) used += cell.mb;
          else if (!cell.phase && !cell.failures && cell.until < state.now) cells.delete(key);
        }
        // 同時に3つまで。読む速さは、読んでいる物で分け合う
        for (const cell of loads) {
          cell.done += kit.values.disk * dt / loads.length;
          if (state.now >= cell.until) { cell.phase = 0; cell.done = 0; continue; }
          if (cell.done < cell.mb) continue;
          if (isBad(cell.k, cell.x, cell.z)) { cell.phase = 3; cell.failures++; cell.retryAt = state.now + Math.min(.5 * 2 ** (cell.failures - 1), 60); state.count.retry++; } else { cell.phase = 2; cell.failures = 0; state.count.read++; }
        }
        let released = false;
        for (const cell of cells.values()) {
          if (cell.phase === 3 && state.now >= cell.retryAt) cell.phase = 0;
          if (cell.phase !== 2) continue;
          cell.shown = clamp(cell.shown + (state.now < cell.until ? dt : -dt) / (state.warp > 0 ? .05 : .5));
          if (!cell.shown && state.now >= cell.until && !released) { cell.phase = 0; cell.done = 0; state.count.freed++; released = true; }
        }
        let begins = 0;
        for (const cell of requests) {
          if (begins >= (state.warp > 0 ? 8 : 1) || loading + begins >= 3) break;
          if (used + cell.mb > LIMIT) {
            let worst = null;
            for (const other of cells.values()) if (other.phase === 2 && other.k < 2 && (other.urgency ?? 99) + (other.k ? 0 : 4) > Math.max(cell.urgency + 3, worst ? worst.urgency + (worst.k ? 0 : 4) : 0)) worst = other;
            if (worst && worst.until > state.now) { worst.until = state.now; worst.retryAt = state.now + 6; state.count.evicted++; }
            break;
          }
          cell.phase = 1; cell.done = 0; used += cell.mb; begins++;
        }
        state.used = used; state.waiting = requests.length; state.points = points;

        // もうすぐ踏む所に、まだ本物がなければ、仮の床を敷く
        const needed = new Set();
        for (const p of points) if (p.t <= 3.5) { const cell = get(1, Math.floor(p.x / 256), Math.floor(p.z / 256)); if (cell.phase !== 2) needed.add(id(1, cell.x, cell.z)); }
        for (const key of needed) state.floors.set(key, .3);
        for (const [key, left] of state.floors) if (!needed.has(key)) { if (left <= 0) state.floors.delete(key); else state.floors.set(key, left - dt); }
        const under = get(1, Math.floor(state.x / 256), Math.floor(state.z / 256));
        if (under.phase !== 2 && state.warp <= 0 && state.now > 6) state.late++;
        if (state.warp > 0 && state.now > state.warp + .4) {
          let ready = true;
          for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) { const cell = get(1, under.x + x, under.z + z); if (distance(1, cell.x, cell.z, state.x, state.z) < 150 && cell.phase !== 2 && !cell.failures) ready = false; }
          if (ready || state.now > state.warp + 6) { state.warpTook = state.now - state.warp; state.warp = 0; }
        }
      };

      const drive = (dt) => {
        if (state.warp > 0) return;
        const [, speed, turnRate] = KINDS[kit.values.kind];
        let wx, wz;
        if (state.target) { wx = state.target.x - state.x; wz = state.target.z - state.z; if (Math.hypot(wx, wz) < 20) state.target = null; }
        else { state.way ??= 1; const next = state.z + state.way * (50 + speed * 1.5); wx = road(next) - state.x; wz = next - state.z; if (Math.abs(state.z) > HALF - 500) state.way = -Math.sign(state.z); }
        const size = Math.hypot(wx, wz) || 1, turn = Math.atan2(state.vx * wz - state.vz * wx, state.vx * wx + state.vz * wz), a = clamp(turn, -turnRate * dt, turnRate * dt), { vx, vz } = state;
        if (size > 5) { state.vx = vx * Math.cos(a) - vz * Math.sin(a); state.vz = vx * Math.sin(a) + vz * Math.cos(a); }
        state.x = clamp(state.x + state.vx * speed * dt, -HALF + 10, HALF - 10); state.z = clamp(state.z + state.vz * speed * dt, -HALF + 10, HALF - 10);
      };

      kit.on('warp', () => { const z = -Math.sign(state.z || 1) * (900 + Math.random() * 2200); Object.assign(state, { z, x: road(z), warp: state.now, target: null }); });
      kit.on('kind', () => { state.late = 0; }); kit.on('ahead', () => { state.late = 0; }); kit.on('disk', () => { state.late = 0; });

      /** 家は、どの段でも同じ場所に立つ。粗い段では、まとまった塊になる */
      const houses = (x, z) => {
        const list = [];
        for (let i = 0; i < 5; i++) {
          const hx = (x + .12 + .76 * hash(x, z, i)) * 128, hz = (z + .12 + .76 * hash(x, z, i + 20)) * 128, w = 15 + hash(x, z, i + 40) * 20, h = 15 + hash(x, z, i + 60) * 20;
          if (Math.abs(hx - road(hz)) < 26 || Math.abs(hz - cross(hx)) < 24) continue;
          list.push([hx, hz, w, h, hash(x, z, i + 80)]);
        }
        return list;
      };

      const draw = (ctx, w, h) => {
        const { colors } = kit, dark = document.documentElement.dataset.theme === 'dark' || (matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light');
        const view = kit.values.kind === 'jet' ? 3000 : 1700, scale = Math.max(w, h * 1.2) / view;
        const lead = Math.min(KINDS[kit.values.kind][1] * 3, 170), cx = state.x + state.vx * lead * (state.warp ? 0 : 1), cz = state.z + state.vz * lead * (state.warp ? 0 : 1);
        state.camera = state.camera && !state.warp ? { x: lerp(state.camera.x, cx, .06), z: lerp(state.camera.z, cz, .06) } : { x: cx, z: cz };
        const { x: ox, z: oz } = state.camera, sx = (x) => (x - ox) * scale + w / 2, sy = (z) => (oz - z) * scale + h / 2;
        state.toWorld = (px, py) => ({ x: (px - w / 2) / scale + ox, z: oz - (py - h / 2) / scale });
        const range = (size) => [Math.floor((ox - w / 2 / scale) / size), Math.floor((ox + w / 2 / scale) / size), Math.floor((oz - h / 2 / scale) / size), Math.floor((oz + h / 2 / scale) / size)];
        ctx.fillStyle = dark ? '#28332f' : '#aebfae'; ctx.fillRect(0, 0, w, h);

        // 道と川は地平の段。いつでも見える
        const line = (points, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width * scale; ctx.lineJoin = 'round'; ctx.beginPath(); points.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](sx(x), sy(z))); ctx.stroke(); };
        const span = (from, to, f) => { const list = []; for (let v = from - 60; v <= to + 60; v += 24) list.push(f(v)); return list; };
        const [x0, x1, z0, z1] = [ox - w / 2 / scale, ox + w / 2 / scale, oz - h / 2 / scale, oz + h / 2 / scale];
        const eachCell = (k, run) => { const s = LAYERS[k].size, [a, b, c, d] = range(s); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) { if (Math.abs((x + .5) * s) > HALF || Math.abs((z + .5) * s) > HALF) continue; run(cells.get(id(k, x, z)), sx(x * s), sy((z + 1) * s), s * scale, x, z); } };
        const ink = (color, alpha) => { ctx.globalAlpha = alpha; ctx.fillStyle = color; };

        eachCell(2, (cell, px, py, size, x, z) => {
          if (cell?.phase !== 2) return;
          ink(dark ? '#34423b' : '#c3d0b8', cell.shown); ctx.fillRect(px, py, size + .5, size + .5);
        });
        line(span(x0, x1, (x) => [x, cross(x)]), 18, dark ? '#4a5254' : '#d9d6cc'); line(span(z0, z1, (z) => [road(z), z]), 24, dark ? '#565e61' : '#ece9e0');
        eachCell(1, (cell, px, py, size, x, z) => {
          const far = cells.get(id(2, x >> 1, z >> 1)), shown = cell?.phase === 2 ? cell.shown : 0;
          for (let q = 0; q < 4; q++) for (const [hx, hz, hw, hh, tone] of houses(x * 2 + (q & 1), z * 2 + (q >> 1))) {
            if (far?.phase === 2 && shown < 1) { ink(dark ? '#5c6a66' : '#93a08f', far.shown * (1 - shown)); ctx.fillRect(sx(hx - hw * .5), sy(hz + hh * .5), hw * scale, hh * scale); }
            if (!shown) continue;
            ink(dark ? '#0d1413' : '#6c7a68', .35 * shown); ctx.fillRect(sx(hx - hw * .5) + 3, sy(hz + hh * .5) + 3, hw * scale, hh * scale);
            ink(tone < .4 ? '#c96f4f' : tone < .7 ? '#e0b574' : '#8fa3b8', shown); ctx.fillRect(sx(hx - hw * .5), sy(hz + hh * .5), hw * scale, hh * scale);
            ink('#fff', .22 * shown); ctx.fillRect(sx(hx - hw * .5), sy(hz + hh * .5), hw * scale * .5, hh * scale);
          }
        });
        eachCell(0, (cell, px, py, size, x, z) => {
          if (cell?.phase !== 2) return;
          for (let i = 0; i < 18; i++) {
            const qx = (x + hash(x, z, i + 100)) * 128, qz = (z + hash(x, z, i + 130)) * 128;
            if (Math.abs(qx - road(qz)) < 15 || Math.abs(qz - cross(qx)) < 12) continue;
            ink(i < 14 ? (dark ? '#5f9a6b' : '#4f8f57') : '#e4c14f', cell.shown); ctx.beginPath(); ctx.arc(sx(qx), sy(qz), (i < 14 ? 5 : 2.6) * scale, 0, 7); ctx.fill();
          }
        });
        ctx.globalAlpha = 1;
        const frame = (cell, px, py, size) => {
          if (!cell || (cell.phase !== 1 && cell.phase !== 3)) return;
          ctx.fillStyle = cell.phase === 1 ? 'rgba(255,176,32,.20)' : 'rgba(224,60,50,.26)'; ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
          ctx.strokeStyle = cell.phase === 1 ? '#ff9d00' : '#e03c32'; ctx.lineWidth = 2; ctx.strokeRect(px + 2, py + 2, size - 4, size - 4);
          if (cell.phase === 1) { ctx.fillStyle = '#ff9d00'; ctx.fillRect(px + 2, py + size - 7, (size - 4) * clamp(cell.done / cell.mb), 5); }
          else kit.text(ctx, '×', px + size / 2, py + size / 2, { size: 22, color: '#e03c32', align: 'center', weight: 700 });
        };
        for (const k of [2, 1, 0]) eachCell(k, frame);
        eachCell(1, (cell, px, py, size, x, z) => { // 仮の床は、斜めの線
          if (!state.floors.has(id(1, x, z)) || cell?.phase === 2) return;
          ctx.save(); ctx.beginPath(); ctx.rect(px, py, size, size); ctx.clip(); ctx.strokeStyle = dark ? 'rgba(140,200,255,.6)' : 'rgba(20,90,180,.45)'; ctx.lineWidth = 2; ctx.beginPath();
          for (let i = -size; i < size; i += 12) { ctx.moveTo(px + i, py + size); ctx.lineTo(px + i + size, py); } ctx.stroke(); ctx.restore();
        });

        // 予測した先
        ctx.fillStyle = dark ? 'rgba(255,255,255,.75)' : 'rgba(16,38,68,.6)';
        for (const p of (state.points || []).slice(1)) { ctx.beginPath(); ctx.arc(sx(p.x), sy(p.z), 3.5, 0, 7); ctx.fill(); }
        ctx.save(); ctx.translate(sx(state.x), sy(state.z)); ctx.rotate(Math.atan2(state.vx, state.vz)); ctx.fillStyle = '#ff4d2e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();

        const bar = Math.min(w * .42, 240);
        ctx.fillStyle = dark ? 'rgba(12,18,24,.78)' : 'rgba(255,255,255,.86)'; ctx.fillRect(10, h - 46, bar + 20, 36);
        kit.text(ctx, `メモリー ${Math.round(state.used || 0)} / ${LIMIT}MB`, 20, h - 34, { size: 12 });
        ctx.fillStyle = colors.line; ctx.fillRect(20, h - 23, bar, 6); ctx.fillStyle = (state.used || 0) > LIMIT * .92 ? '#e03c32' : colors.accent; ctx.fillRect(20, h - 23, bar * clamp((state.used || 0) / LIMIT), 6);
        if (state.warp > 0) { ctx.fillStyle = 'rgba(8,12,18,.72)'; ctx.fillRect(0, 0, w, h); kit.text(ctx, '着く先の足元を、先に読んでいます', w / 2, h / 2, { size: 16, color: '#fff', align: 'center', weight: 700 }); }
      };

      // 始まりの足元は、読み終えておく
      for (let i = 0; i < 900; i++) { state.now += 1 / 30; stream(1 / 30); }
      Object.assign(state, { late: 0, count: { read: 0, freed: 0, retry: 0, evicted: 0 } });
      return {
        step(dt) {
          state.now += dt; drive(dt); stream(dt);
          const speed = KINDS[kit.values.kind][1] * 3.6;
          const words = [`時速${Math.round(speed)}km`, `読んだ ${state.count.read}`, `片付けた ${state.count.freed}`, `待ち ${state.waiting}`];
          if (state.count.evicted) words.push(`追い出した ${state.count.evicted}`);
          if (state.count.retry) words.push(`失敗して頼み直し ${state.count.retry}`);
          words.push(state.late ? `足元が間に合わず、仮の床で支えた時間 ${(state.late / 60).toFixed(1)}秒` : '足元は、いつも間に合っています');
          kit.status(words.join('　'));
        },
        draw,
        down(p) { if (state.toWorld) state.target = state.toWorld(p.x, p.y); },
        move(p) { if (state.target && state.toWorld) state.target = state.toWorld(p.x, p.y); },
        up() {},
      };
    },
  });
}
