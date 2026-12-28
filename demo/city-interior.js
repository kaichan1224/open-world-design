// 図: 通りの店を正面から見る。近づくと室内を読み、窓の中の偽物の部屋が本物へ替わる。判断は C# の DoorPrediction と InteriorDecision に合わせてある
{
  const { clamp, lerp, random } = DemoKit;
  const WIDTH = 8, FLOOR = 3.1, DEPTH = 4.4, D = 7, EYE = 1.6, PHOTO = 3, LOAD = 1.5, WALKWAY = -1.5;
  const WINDOW = { x0: 0.6, x1: 4.7, y0: 0.75, y1: 2.65 }, DOOR = { x0: 5.5, x1: 6.7, y0: 0, y1: 2.35 };
  const BUDGET = { pc: { max: 6, lead: 6, keep: 20 }, phone: { max: 2, lead: 6, keep: 8 } };
  const NEVER = 1000;
  // 家具は箱で書く: [左, 下, 手前, 幅, 高さ, 奥行き, 色]
  const table = (x, d, c) => [[x - 0.05, 0, d, 0.1, 0.7, 0.1, '#6b5140'], [x - 0.5, 0.7, d - 0.35, 1, 0.07, 0.8, c]];
  const shelf = (x, d, w, colors, seed) => {
    const dice = random(seed), out = [[x, 0, d, w, 2.3, 0.4, '#8a6a4e']];
    for (let r = 0; r < 3; r++) for (let at = x + 0.08; at < x + w - 0.16;) { const t = 0.1 + dice() * 0.12; out.push([at, 0.18 + r * 0.72, d - 0.03, t, 0.34 + dice() * 0.2, 0.1, colors[Math.floor(dice() * colors.length)]]); at += t + 0.02; }
    return out;
  };
  const SHOPS = [
    { name: '喫茶 ハト', wall: '#c7705a', room: '#f0dcb8', floor: '#a87850', awning: '#8f3f35', people: [[1.5, 2.2, '#3f7d8c', 1], [3.7, 3.6, '#f1efe8', 0]],
      items: [[2.4, 0, 3.4, 3, 1.05, 0.6, '#6f4a34'], [2.6, 1.7, 4.2, 2.6, 0.08, 0.2, '#7d5a40'], [2.8, 1.78, 4.2, 0.2, 0.3, 0.1, '#d9a441'], [3.2, 1.78, 4.2, 0.2, 0.36, 0.1, '#4f8a6b'], [3.6, 1.78, 4.2, 0.2, 0.28, 0.1, '#b8503a'], [4.1, 1.78, 4.2, 0.3, 0.3, 0.1, '#e8e2d2'], ...table(1.9, 2.2, '#e9d3a8'), ...table(3.4, 1.4, '#e9d3a8'), [6.9, 0, 2.6, 0.6, 1.5, 0.6, '#4f8a5b']] },
    { name: '古本 みなと', wall: '#6d8a99', room: '#ece4d0', floor: '#8b6b52', awning: '#2f5468', people: [[5.3, 2.4, '#8a5f9e', 0]],
      items: [...shelf(0.3, 3.9, 2.2, ['#b8503a', '#2f6fb5', '#e3b34e', '#5b8c5a', '#efe6d2'], 3), ...shelf(2.8, 3.9, 2.2, ['#a84b5c', '#44657e', '#d9a441', '#efe6d2'], 9), [2, 0, 1.6, 1.5, 0.75, 0.8, '#9c7a58'], [2.15, 0.75, 1.7, 0.5, 0.18, 0.5, '#b8503a'], [2.8, 0.75, 1.75, 0.45, 0.28, 0.45, '#2f6fb5'], [6.7, 0, 3.2, 1, 1, 0.8, '#7a5a42']] },
    { name: '花 つゆくさ', wall: '#8fae8b', room: '#f3f0e2', floor: '#b9b3a4', awning: '#e08aa0', people: [[4.9, 3, '#4c9f70', 0]],
      items: [[0.5, 0, 1.3, 0.5, 0.45, 0.5, '#7d8a90'], [0.45, 0.45, 1.25, 0.6, 0.55, 0.6, '#e4577a'], [1.3, 0, 1.6, 0.5, 0.45, 0.5, '#7d8a90'], [1.25, 0.45, 1.55, 0.6, 0.6, 0.6, '#f2b632'], [2.1, 0, 1.2, 0.5, 0.45, 0.5, '#7d8a90'], [2.05, 0.45, 1.15, 0.6, 0.5, 0.6, '#8b6fd0'], [3, 0, 2.2, 0.5, 0.6, 0.5, '#c96f4a'], [2.85, 0.6, 2.05, 0.8, 1.1, 0.8, '#4d9368'], [3.4, 0, 3.6, 3, 0.95, 0.6, '#d9cdb4'], [0.4, 1.4, 4.1, 2.4, 0.08, 0.3, '#a58a68'], [0.6, 1.48, 4.1, 0.4, 0.5, 0.3, '#6fae5e'], [1.4, 1.48, 4.1, 0.4, 0.4, 0.3, '#e58aa0'], [2.1, 1.48, 4.1, 0.4, 0.55, 0.3, '#5fa35a']] },
    { name: '中華 一番', wall: '#d9b26a', room: '#f6e3b4', floor: '#7f6a5a', awning: '#c8402f', people: [[1.1, 1.7, '#384152', 1], [3.9, 3.9, '#f1efe8', 0], [3.6, 1.7, '#c8402f', 1]],
      items: [[1.6, 0, 3.1, 4.6, 1.1, 0.5, '#a8382b'], [1.6, 1.1, 3.1, 4.6, 0.06, 0.6, '#e8d2a2'], [2, 1.9, 4.3, 0.5, 0.4, 0.05, '#fff6df'], [2.8, 1.9, 4.3, 0.5, 0.4, 0.05, '#ffe08a'], [3.6, 1.9, 4.3, 0.5, 0.4, 0.05, '#fff6df'], ...table(1.6, 1.6, '#c8402f'), ...table(4.1, 1.6, '#c8402f')] },
    { name: '理容 ナミ', wall: '#a9b8c9', room: '#e6eff2', floor: '#dfe3e6', awning: '#2f6fb5', people: [[2.3, 2.5, '#f1efe8', 0]],
      items: [[0.8, 1, 4.3, 1.1, 1.2, 0.05, '#bfe0ea'], [2.4, 1, 4.3, 1.1, 1.2, 0.05, '#bfe0ea'], [4, 1, 4.3, 1.1, 1.2, 0.05, '#bfe0ea'], [0.6, 0.8, 3.9, 4.7, 0.08, 0.5, '#7d8a90'], [1.1, 0, 2.7, 0.7, 0.5, 0.7, '#8f3f35'], [1.1, 0.5, 3.2, 0.7, 0.8, 0.2, '#a84b3f'], [2.8, 0, 2.7, 0.7, 0.5, 0.7, '#8f3f35'], [2.8, 0.5, 3.2, 0.7, 0.8, 0.2, '#a84b3f'], [6.6, 0, 3, 1, 0.45, 0.6, '#5d7f99']] },
  ];
  const STREET = SHOPS.length * WIDTH;
  const doorX = (i) => i * WIDTH + (DOOR.x0 + DOOR.x1) / 2;
  const live = { x: 0, y: 0 };

  DemoKit.mount('city-interior', {
    label: '通りに並ぶ店の正面図。人が扉に近づくと室内が読み込まれ、窓の中が偽物の部屋から本物の部屋へ替わる。中へ入ると、正面の壁が消えて室内が見える',
    height: (w) => (w < 520 ? 380 : Math.round(clamp(w * 0.6, 400, 520))),
    controls: [
      { id: 'enter', type: 'button', label: '店に入る・出る' },
      { id: 'device', type: 'choice', label: '端末', value: 'phone', options: [['phone', 'スマートフォン'], ['pc', 'PC']] },
      { id: 'fake', type: 'toggle', label: '窓に偽物の部屋を置く', value: true },
    ],
    grab: (x, y) => Math.abs(x - live.x) < 48 && Math.abs(y - live.y) < 90,
    create(kit) {
      const { values } = kit;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const rooms = SHOPS.map(() => ({ phase: 'closed', loading: 0, unused: 0, blend: 0, open: 0, seconds: NEVER }));
      const me = { x: 1.5, d: WALKWAY, v: 0, goal: null, inside: -1, stay: 0, phase: 0, facing: 1, held: false, target: 0, wait: 0, isAuto: true };
      let camera = 5, front = 0, ppm = 46, horizon = 200, ctx, plan = 0, wasWaiting = 0;
      const PLAN = [1, 3, 2, 4, 0];

      const secondsTo = (i) => {
        const dx = doorX(i) - me.x, dz = Math.abs(me.d);
        if (Math.abs(me.v) < 0.8) return Math.hypot(dx, dz) / 0.8;
        const along = dx * Math.sign(me.v);
        return along <= 0 ? (me.goal === i ? 0.5 : NEVER) : along / Math.abs(me.v) + dz / 0.8;
      };
      const stepRooms = (dt) => {
        const b = BUDGET[values.device];
        rooms.forEach((r, i) => { r.seconds = me.inside === i ? 0 : secondsTo(i); });
        const order = rooms.map((_, i) => i).sort((p, q) => rooms[p].seconds * (rooms[p].phase === 'closed' ? 1 : 0.7) - rooms[q].seconds * (rooms[q].phase === 'closed' ? 1 : 0.7));
        const seats = new Set(order.slice(0, b.max).filter((i) => rooms[i].seconds < NEVER));
        let loaded = rooms.filter((r) => r.phase !== 'closed').length;
        rooms.forEach((r, i) => {
          const isInside = me.inside === i, hasSeat = seats.has(i) && (r.phase !== 'closed' || loaded <= b.max), isWanted = isInside || (r.seconds <= b.lead && hasSeat);
          r.unused = isWanted ? 0 : r.unused + dt;
          if (r.phase === 'loading') { r.loading += dt / LOAD; if (r.loading >= 1) r.phase = 'ready'; } else if (r.phase === 'closed' && isWanted) { r.phase = 'loading'; r.loading = 0; loaded++; } else if (r.phase === 'ready' && isInside) r.phase = 'inside'; else if (r.phase === 'inside' && !isInside) r.phase = 'ready'; else if (r.phase === 'ready' && !isWanted && (!hasSeat || r.unused > b.keep)) r.phase = 'closed';
          const isReal = r.phase === 'ready' || r.phase === 'inside';
          r.blend = clamp(r.blend + (isReal ? 3 : -3) * dt);
          r.open = clamp(r.open + ((me.goal === i && isReal && Math.abs(me.x - doorX(i)) < 0.5) ? 4 : -4) * dt);
        });
      };
      const walk = (x, speed, dt) => { const dx = x - me.x; if (Math.abs(dx) < speed * dt) { me.x = x; me.v = 0; return true; } me.v = Math.sign(dx) * speed; me.x += me.v * dt; me.facing = Math.sign(dx); me.phase += dt * speed * 3; return false; };
      const stepMe = (dt) => {
        me.wait = 0;
        if (me.held) { me.goal = null; walk(clamp(me.target, 0.6, STREET - 0.6), 5, dt); return; }
        if (me.inside >= 0) {
          const seat = me.inside * WIDTH + [2.9, 4.2, 3.4, 5.4, 4.6][me.inside];
          if (me.stay > 0) { me.stay -= dt; me.d = Math.min(1.6, me.d + dt * 2); if (me.d > 0.6) walk(seat, 1.6, dt); else me.v = 0; if (me.stay <= 0) me.leaving = true; return; }
          if (walk(doorX(me.inside), 2, dt)) { me.d -= dt * 2; me.phase += dt * 6; if (me.d <= -0.2) me.inside = -1; }
          return;
        }
        if (me.d > WALKWAY && me.goal === null) { me.d = Math.max(WALKWAY, me.d - dt * 2); me.phase += dt * 6; return; }
        if (me.goal === null) {
          if (!me.isAuto) { me.v = 0; return; }
          me.goal = PLAN[plan++ % PLAN.length];
        }
        if (!walk(doorX(me.goal), 2.2, dt)) return;
        const isReady = rooms[me.goal].phase === 'ready' || rooms[me.goal].phase === 'inside';
        if (!isReady) { me.wait = 1; me.d = Math.min(-0.35, me.d + dt * 2); return; }
        me.d += dt * 2; me.phase += dt * 6;
        if (me.d > 0.2) { me.inside = me.goal; me.goal = null; me.stay = 3.6; }
      };

      // ---- 投影。窓の面が d = 0、奥が正 --------------------------------------------
      const S = (x, y, d) => { const s = D / (D + d) * ppm; return [kit.width / 2 + (x - camera) * s, horizon - (y - EYE) * s]; };
      const poly = (color, points) => { ctx.fillStyle = color; ctx.beginPath(); points.forEach((p, i) => { const q = S(...p); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.closePath(); ctx.fill(); };
      const cache = new Map();
      const shade = (hex, b, gray = 0) => {
        const key = `${hex}${b}${gray}`; let out = cache.get(key);
        if (!out) { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), m = (c[0] + c[1] + c[2]) / 3; cache.set(key, out = `rgb(${c.map((v) => Math.round(clamp(lerp(v, m, gray) * b, 0, 255)))})`); }
        return out;
      };
      const box = (x, y, d, w, h, l, color) => {
        const cam = camera;
        if (cam < x) poly(shade(color, 0.72), [[x, y, d], [x, y, d + l], [x, y + h, d + l], [x, y + h, d]]);
        if (cam > x + w) poly(shade(color, 0.72), [[x + w, y, d], [x + w, y, d + l], [x + w, y + h, d + l], [x + w, y + h, d]]);
        if (y + h < EYE) poly(shade(color, 1.12), [[x, y + h, d], [x + w, y + h, d], [x + w, y + h, d + l], [x, y + h, d + l]]);
        poly(shade(color, 0.95), [[x, y, d], [x + w, y, d], [x + w, y + h, d], [x, y + h, d]]);
      };
      const shell = (o, s, gray) => {     // 部屋の6面のうち、見える5面
        const w = WIDTH - 0.3, x = o + 0.15, y = FLOOR;
        poly(shade(s.floor, 0.95, gray), [[x, 0, 0], [x + w, 0, 0], [x + w, 0, DEPTH], [x, 0, DEPTH]]);
        poly(shade(s.room, 1.03, gray), [[x, y, 0], [x + w, y, 0], [x + w, y, DEPTH], [x, y, DEPTH]]);
        poly(shade(s.room, 0.78, gray), [[x, 0, 0], [x, 0, DEPTH], [x, y, DEPTH], [x, y, 0]]);
        poly(shade(s.room, 0.84, gray), [[x + w, 0, 0], [x + w, 0, DEPTH], [x + w, y, DEPTH], [x + w, y, 0]]);
        poly(shade(s.room, 0.94, gray), [[x, 0, DEPTH], [x + w, 0, DEPTH], [x + w, y, DEPTH], [x, y, DEPTH]]);
      };
      /** 人。身長 1.65m。isSitting なら椅子に座る */
      const person = (x, d, top, isSitting, phase, isMoving, facing, isMe) => {
        const s = D / (D + d) * ppm, [px, py] = S(x, 0, d), hip = isSitting ? 0.5 : 0.8, swing = isMoving ? Math.sin(phase) * 0.28 : 0, bob = isMoving ? Math.abs(Math.cos(phase)) * 0.04 : 0;
        ctx.globalAlpha *= 0.2; ctx.fillStyle = '#10182a'; ctx.beginPath(); ctx.ellipse(px, py, s * 0.34, s * 0.09, 0, 0, 7); ctx.fill(); ctx.globalAlpha *= 5;
        ctx.lineCap = 'round'; ctx.strokeStyle = '#3a4256'; ctx.lineWidth = s * 0.16; ctx.beginPath();
        if (isSitting) { ctx.moveTo(px, py - s * hip); ctx.lineTo(px + facing * s * 0.36, py - s * 0.48); ctx.lineTo(px + facing * s * 0.36, py - s * 0.06); } else { ctx.moveTo(px - s * 0.06, py - s * hip); ctx.lineTo(px - s * (0.06 + swing), py - s * 0.03); ctx.moveTo(px + s * 0.06, py - s * hip); ctx.lineTo(px + s * (0.06 + swing), py - s * 0.03); }
        ctx.stroke();
        ctx.strokeStyle = top; ctx.lineWidth = s * 0.36; ctx.beginPath(); ctx.moveTo(px, py - s * (hip + 0.08 + bob)); ctx.lineTo(px + facing * s * 0.02, py - s * (hip + 0.4 + bob)); ctx.stroke();
        ctx.strokeStyle = shade(top, 0.8); ctx.lineWidth = s * 0.11; ctx.beginPath(); ctx.moveTo(px, py - s * (hip + 0.46 + bob)); ctx.lineTo(px + s * (facing * 0.12 - swing * 0.8), py - s * (hip + 0.06 + bob)); ctx.stroke();
        const hy = py - s * (hip + 0.75 + bob);
        ctx.fillStyle = isMe ? '#2b2430' : '#5b3a29'; ctx.beginPath(); ctx.arc(px - facing * s * 0.03, hy - s * 0.02, s * 0.2, 0, 7); ctx.fill();
        ctx.fillStyle = '#f3c7a6'; ctx.beginPath(); ctx.arc(px + facing * s * 0.045, hy + s * 0.035, s * 0.145, 0, 7); ctx.fill();
        if (isMe) { ctx.strokeStyle = '#e8452a'; ctx.lineWidth = s * 0.1; ctx.beginPath(); ctx.moveTo(px - s * 0.13, hy + s * 0.2); ctx.lineTo(px + s * 0.13, hy + s * 0.2); ctx.lineTo(px - facing * s * 0.26, hy + s * (0.34 + Math.sin(phase) * 0.03)); ctx.stroke(); }
      };
      const realRoom = (i, s, isMeHere) => {
        const o = i * WIDTH; shell(o, s, 0);
        const things = s.items.map((p) => [p[2] + p[5] * 0.5, () => box(o + p[0], p[1], p[2], p[3], p[4], p[5], p[6])]);
        s.people.forEach(([x, d, top, isSitting], n) => things.push([d - 0.01, () => { const t = kit.time * 0.5 + n * 2, move = isSitting ? 0 : Math.sin(t) * 0.7; person(o + x + move, d, top, isSitting, kit.time * 5, !isSitting && Math.abs(Math.cos(t)) > 0.3, isSitting ? 1 : Math.cos(t) > 0 ? 1 : -1); }]));
        if (isMeHere) things.push([me.d, drawMe]);
        things.sort((a, b) => b[0] - a[0]).forEach(([, paint]) => paint());
      };
      const fakeRoom = (o, s) => {        // 家具は、写真として奥の壁に張り付いている
        shell(o, s, 0.45);
        const mid = o + WIDTH / 2, flat = (x, y, d) => { const k = (PHOTO + DEPTH) / (PHOTO + d); return [clamp(mid + (x - mid) * k, o + 0.15, o + WIDTH - 0.15), clamp(EYE + (y - EYE) * k, 0, FLOOR), DEPTH - 0.01]; };
        for (const [x, y, d, w, h, , color] of [...s.items].sort((a, b) => b[2] - a[2])) poly(shade(color, 0.85, 0.45), [flat(o + x, y, d), flat(o + x + w, y, d), flat(o + x + w, y + h, d), flat(o + x, y + h, d)]);
      };
      const drawMe = () => person(me.x, me.d, '#2f6fb5', false, me.phase, Math.abs(me.v) > 0.1 || (me.d > WALKWAY && me.d < 1.4 && !me.wait), me.facing, true);
      const rectPath = (o, r) => { const a = S(o + r.x0, r.y1, 0), b = S(o + r.x1, r.y0, 0); ctx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); };

      const drawShop = (i) => {
        const s = SHOPS[i], r = rooms[i], o = i * WIDTH, isInside = me.inside === i, off = isInside || front > 0.01 && lastInside === i ? front : 0;
        const [left] = S(o, 0, 0), [right] = S(o + WIDTH, 0, 0);
        if (right < -4 || left > kit.width + 4) return;
        // 1. 窓と扉の向こう
        ctx.save(); ctx.beginPath();
        if (off > 0.01) rectPath(o, { x0: 0.1, x1: WIDTH - 0.1, y0: 0, y1: FLOOR }); else { rectPath(o, WINDOW); rectPath(o, DOOR); }
        ctx.clip();
        if (values.fake) fakeRoom(o, s); else poly('#26303f', [[o, 0, 0], [o + WIDTH, 0, 0], [o + WIDTH, FLOOR, 0], [o, FLOOR, 0]]);
        if (r.blend > 0.01) { ctx.globalAlpha = r.blend; realRoom(i, s, isInside || (me.goal === i && me.d > -0.05)); ctx.globalAlpha = 1; }
        ctx.restore();
        // 2. ガラスの映り込み
        ctx.save(); ctx.beginPath(); rectPath(o, WINDOW); ctx.clip(); ctx.globalAlpha = (1 - off) * lerp(0.3, 0.12, r.blend); ctx.fillStyle = '#ffffff';
        const shift = (camera - o) * 0.4;
        for (const [a, w] of [[0.5, 0.5], [1.4, 0.2], [3.2, 0.7]]) { const x = o + a + shift; ctx.beginPath(); [[x, 0.7], [x + w, 0.7], [x + w + 1.2, 2.7], [x + 1.2, 2.7]].forEach((p, n) => { const q = S(p[0], p[1], 0); if (n) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.fill(); }
        ctx.restore();
        // 3. 正面の壁。窓と扉の所だけ穴が空いている
        const top = 6;
        ctx.globalAlpha = 1 - off;
        ctx.fillStyle = shade(s.wall, isDark ? 0.62 : 1); ctx.beginPath(); rectPath(o, { x0: 0, x1: WIDTH, y0: 0, y1: FLOOR + 0.1 }); rectPath(o, WINDOW); rectPath(o, DOOR); ctx.fill('evenodd');
        ctx.strokeStyle = shade(s.wall, isDark ? 0.4 : 0.66); ctx.lineWidth = Math.max(2, ppm * 0.07); ctx.beginPath(); rectPath(o, WINDOW); rectPath(o, DOOR); ctx.stroke();
        const mid = S(o + (WINDOW.x0 + WINDOW.x1) / 2, WINDOW.y1, 0), low = S(o, WINDOW.y0, 0); ctx.lineWidth = Math.max(1.5, ppm * 0.04); ctx.beginPath(); ctx.moveTo(mid[0], mid[1]); ctx.lineTo(mid[0], low[1]); ctx.stroke();
        // 扉。開くと細く見える
        const dw = lerp(1, 0.16, r.open); ctx.fillStyle = shade(s.awning, isDark ? 0.8 : 1); ctx.globalAlpha = (1 - off) * 0.92;
        const dl = S(o + DOOR.x0, DOOR.y1, 0), dr = S(o + DOOR.x1, 0, 0), full = dr[0] - dl[0];
        ctx.beginPath(); ctx.rect(dl[0], dl[1], full * dw, dr[1] - dl[1]); if (dw > 0.6) ctx.rect(dl[0] + full * 0.2, dl[1] + ppm * 0.25, full * 0.6 * dw, ppm * 1); ctx.fill('evenodd');
        ctx.globalAlpha = 1 - off * 0.75;
        // 2階。ここの窓は、ずっと偽物
        ctx.fillStyle = shade(s.wall, isDark ? 0.56 : 0.94); ctx.beginPath(); rectPath(o, { x0: 0, x1: WIDTH, y0: FLOOR + 0.1, y1: top }); ctx.fill();
        for (let n = 0; n < 3; n++) {
          const win = { x0: 0.9 + n * 2.3, x1: 2.3 + n * 2.3, y0: 4.1, y1: 5.4 };
          ctx.save(); ctx.beginPath(); rectPath(o, win); ctx.clip();
          const tone = ['#e9cf9c', '#bcd0dc', '#dcc4d0'][(i + n) % 3], d = 2.6;
          poly(shade(tone, isDark ? 0.55 : 0.8), [[o + win.x0, win.y0, d], [o + win.x1, win.y0, d], [o + win.x1, win.y1, d], [o + win.x0, win.y1, d]]);
          poly(shade(tone, isDark ? 0.7 : 1.05), [[o + win.x0, win.y1, 0], [o + win.x1, win.y1, 0], [o + win.x1, win.y1, d], [o + win.x0, win.y1, d]]);
          poly(shade(tone, isDark ? 0.42 : 0.62), [[o + win.x0, win.y0, 0], [o + win.x0, win.y0, d], [o + win.x0, win.y1, d], [o + win.x0, win.y1, 0]]);
          poly(shade(tone, isDark ? 0.45 : 0.68), [[o + win.x1, win.y0, 0], [o + win.x1, win.y0, d], [o + win.x1, win.y1, d], [o + win.x1, win.y1, 0]]);
          ctx.restore(); ctx.strokeStyle = shade(s.wall, isDark ? 0.4 : 0.66); ctx.lineWidth = Math.max(2, ppm * 0.06); ctx.beginPath(); rectPath(o, win); ctx.stroke();
        }
        // 看板と日よけ
        const a = S(o + 0.3, 3.75, 0), b = S(o + WIDTH - 0.3, 3.2, 0);
        ctx.fillStyle = shade(s.awning, isDark ? 0.85 : 1); ctx.beginPath(); ctx.roundRect(a[0], a[1], b[0] - a[0], b[1] - a[1], 3); ctx.fill();
        kit.text(ctx, s.name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1, { size: Math.max(13, ppm * 0.38), weight: 900, align: 'center', color: '#fffaf0' });
        ctx.globalAlpha = 1 - off;
        for (let n = 0; n < 10; n++) poly(shade(n % 2 ? '#fbf6ea' : s.awning, isDark ? 0.8 : 1), [[o + 0.4 + n * 0.45, 3.15, 0], [o + 0.85 + n * 0.45, 3.15, 0], [o + 0.85 + n * 0.45, 2.75, -0.8], [o + 0.4 + n * 0.45, 2.75, -0.8]]);
        ctx.globalAlpha = 1;
        // 窓の札
        if (off < 0.5) {
          const [tx, ty] = S(o + WINDOW.x0 + 0.1, WINDOW.y0, 0), isReal = r.blend > 0.5, label = isReal ? '本物の部屋' : values.fake ? '偽物の部屋' : '何もない';
          const size = 13, wide = label.length * size + 14, x = clamp(tx, 4, kit.width - wide - 4);
          if (tx > -ppm * 2 && tx < kit.width - 30) { ctx.fillStyle = isReal ? '#e8452a' : '#3d4a5e'; ctx.beginPath(); ctx.roundRect(x, ty + 5, wide, 22, 4); ctx.fill(); kit.text(ctx, label, x + wide / 2, ty + 16.5, { size, weight: 700, align: 'center', color: '#ffffff' }); }
        }
        // 状態
        const [x, y] = S(o + 6.45, 2.76, 0);     // 扉の真上
        if (off < 0.5) {
          const text = r.phase === 'closed' ? '読んでいない' : r.phase === 'loading' ? '読み込み中' : r.phase === 'ready' ? '入れます' : '中にいる', color = { closed: kit.colors.muted, loading: '#c77700', ready: '#1f8a5b', inside: '#d8361f' }[r.phase];
          ctx.fillStyle = kit.colors.page; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 54, y - 14, 108, 28, 14); ctx.fill();
          if (r.phase === 'loading') { ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(240,160,40,.4)'; ctx.fillRect(x - 54, y - 14, 108 * r.loading, 28); ctx.restore(); }
          ctx.beginPath(); ctx.roundRect(x - 54, y - 14, 108, 28, 14); ctx.stroke();
          kit.text(ctx, text, x, y + 1, { size: 14, weight: 700, align: 'center', color: isDark ? kit.colors.ink : color });
        }
      };

      let isDark = false, lastInside = -1;
      const recolor = () => { isDark = parseInt(kit.colors.page.slice(1, 3), 16) < 90; };
      const draw = (context, w, h) => {
        ctx = context;
        const sky = ctx.createLinearGradient(0, 0, 0, horizon); sky.addColorStop(0, kit.colors.skyTop); sky.addColorStop(1, kit.colors.skyLow); ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
        const near = -3.6, x0 = camera - 30, x1 = camera + 30;
        poly(isDark ? '#3a4356' : '#d5d3cc', [[x0, 0, 0], [x1, 0, 0], [x1, 0, near], [x0, 0, near]]);
        ctx.strokeStyle = isDark ? '#4a5468' : '#bdb9ae'; ctx.lineWidth = 1; ctx.beginPath();
        for (let x = Math.ceil(x0 / 2) * 2; x < x1; x += 2) { ctx.moveTo(...S(x, 0, 0)); ctx.lineTo(...S(x, 0, near)); }
        ctx.moveTo(...S(x0, 0, -1.8)); ctx.lineTo(...S(x1, 0, -1.8)); ctx.stroke();
        poly(isDark ? '#2a3142' : '#8a8f99', [[x0, 0, near], [x1, 0, near], [x1, 0, near - 1.6], [x0, 0, near - 1.6]]);
        SHOPS.forEach((_, i) => drawShop(i));
        // 扉までの見積もり
        if (me.inside < 0) {
          const best = rooms.reduce((b, r, i) => (r.seconds < rooms[b].seconds ? i : b), 0), r = rooms[best];
          if (r.seconds < NEVER && Math.abs(me.v) > 0.1) {
            const a = S(me.x, 0.05, me.d), b = S(doorX(best), 0.05, -0.3); ctx.setLineDash([6, 6]); ctx.strokeStyle = isDark ? '#ffb199' : '#d8361f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(b[0], a[1]); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
            kit.text(ctx, `扉まで約${Math.max(0, r.seconds).toFixed(0)}秒`, clamp((a[0] + b[0]) / 2, 70, w - 70), a[1] + 20, { size: 14, weight: 700, align: 'center', halo: isDark ? '#2a3142' : '#f4f2ea' });
          }
          if (me.d <= -0.05 || me.goal === null) drawMe();
          if (me.wait) kit.text(ctx, '読み終わりを待っています', clamp(S(me.x, 2, me.d)[0], 90, w - 90), S(me.x, 2.15, me.d)[1], { size: 14, weight: 700, align: 'center', halo: kit.colors.page });
        }
        [live.x, live.y] = S(me.x, 0.8, me.d);
        // 音の量
        const out = clamp((1.5 - (me.d - 0)) / 3) * (1 - front * 0.6), bw = w < 520 ? 70 : 96;
        ctx.globalAlpha = 0.94; ctx.fillStyle = kit.colors.page; ctx.beginPath(); ctx.roundRect(8, 8, bw + 76, 46, 6); ctx.fill(); ctx.globalAlpha = 1;
        [['外の音', out, '#2f6fb5'], ['中の音', 1 - out, '#e8452a']].forEach(([name, v, color], i) => { const y = 21 + i * 20; kit.text(ctx, name, 16, y, { size: 13 }); ctx.fillStyle = kit.colors.line; ctx.fillRect(66, y - 4, bw, 8); ctx.fillStyle = color; ctx.fillRect(66, y - 4, bw * clamp(v, 0.03, 1), 8); });
      };
      const report = () => {
        const b = BUDGET[values.device], loaded = rooms.filter((r) => r.phase !== 'closed').length, name = SHOPS[me.inside]?.name;
        kit.status(me.inside >= 0 ? `「${name}」の中です。正面の壁を消し、外の音を小さくしました。読んである部屋は${loaded}つ` : me.wait ? '取っ手に手をかけて、読み終わりを待っています' : `読んである部屋は${loaded}つ（上限${b.max}）。遠い窓の中は、写真で作った偽物です`);
      };
      const step = (dt) => {
        stepMe(dt); stepRooms(dt);
        if (me.inside >= 0) lastInside = me.inside;
        front = clamp(front + (me.inside >= 0 && !(me.stay <= 0 && me.d < 0.6) ? 3 : -3) * dt);
        const view = kit.width / ppm / 2, focus = me.inside >= 0 ? me.inside * WIDTH + WIDTH / 2 : me.x + me.facing * (view < 5 ? 1.2 : 2.4);
        camera = lerp(camera, clamp(focus, Math.min(view, STREET / 2) - 0.5, Math.max(STREET - view, STREET / 2) + 0.5), 1 - Math.exp(-dt * 2.2));
        report();
      };
      kit.on('enter', () => {
        me.isAuto = false;
        if (me.inside >= 0) me.stay = Math.min(me.stay, 0.01);
        else { me.goal = SHOPS.reduce((b, _, i) => (Math.abs(doorX(i) - me.x) < Math.abs(doorX(b) - me.x) ? i : b), 0); }
        if (calm) for (let i = 0; i < 200; i++) step(0.03);
      });
      kit.on('device', () => { if (calm) step(0.5); });
      recolor();
      if (calm) for (let i = 0; i < 60; i++) step(0.03);
      return {
        step, draw, recolor: () => { recolor(); },
        down() { if (me.inside >= 0) return; me.held = true; me.isAuto = false; me.target = me.x; },
        move(p) { if (me.held) me.target = camera + (p.x - kit.width / 2) / (ppm * D / (D + WALKWAY)); },
        up() { me.held = false; me.v = 0; },
        resize(w, h) { ppm = w < 520 ? w / 9.4 : Math.min(w / 14.5, h / 8.2); horizon = Math.round(ppm * (6 - EYE) + (w < 520 ? 58 : 14)); },
      };
    },
  });
}
