// 図: 街の1区画に、生きて見える要素を1つずつ足していく。人の道順は C# と同じ「次に踏む点」の表で求める
{
  const { clamp, lerp, random } = DemoKit;
  const STEPS = ['空っぽ', '人', '日課', '交通', '反応', '室内', '小物', '音'];
  const NOTES = [
    '建物と道だけ。きれいでも、だれも住んでいない街に見えます',
    '背丈と服の違う人を56人。でも、全員がただ歩き回るだけです',
    '時刻ごとの行き先が付きました。時刻のつまみを、朝、昼、夜と動かしてみてください',
    '信号と車。人が横断歩道の手前で待つようになり、街に拍子が生まれます',
    '「驚かせる」を押すと、近くの人は逃げ、遠くの人は振り向き、車は止まります',
    '屋根の下にも人がいます。夜は、家に帰った人の窓に明かりが付きます',
    '木、看板、ベンチ、街灯。だれかが使っている跡が、街を古びさせます',
    '見えない所からも音がします。1区画が、これで完成です',
  ];
  const AREA = 60, WALK = 2.6, PEOPLE = 56;
  const A = 24.25, B = 35.75;             // 歩道の中央
  const at = (x, y) => ({ x, y });

  // ---- 歩道の網と、用事のある場所 ------------------------------------------
  const nodes = [], links = [];
  const node = (x, y) => nodes.push(at(x, y)) - 1;
  const link = (a, b, isCrossing) => links.push([a, b, isCrossing]);
  const corner = [[A, A], [B, A], [A, B], [B, B]].map(([x, y]) => node(x, y));
  link(corner[0], corner[1], 'y'); link(corner[2], corner[3], 'y');  // x 方向に歩くと、y 方向の車道を渡る
  link(corner[0], corner[2], 'x'); link(corner[1], corner[3], 'x');
  const PLACES = {
    home: { door: at(21, 9), on: at(A, 9), isIndoor: true, spots: 40 },
    office: { door: at(48, 21), on: at(48, A), isIndoor: true, spots: 40 },
    store: { door: at(9, 21), on: at(9, A), isIndoor: true, spots: 20, open: [0, 24] },
    shop: { door: at(21, 43), on: at(A, 43), isIndoor: true, spots: 20, open: [9, 20] },
    bar: { door: at(21, 54), on: at(A, 54), isIndoor: true, spots: 20, open: [17, 27] },
    cafe: { door: at(39.4, 47), on: at(B, 47), isIndoor: true, open: [7, 21], seats: [[42, 41.6], [45, 41.6], [48, 41.6], [51, 41.6], [44, 45.4], [47.5, 45.4], [51, 45.4], [42, 48.6], [45.5, 48.6]] },
    park: { door: at(38.5, 55), on: at(B, 55), seats: [[44, 53.4], [46, 53.4], [53.6, 53.4], [55.6, 53.4], [47, 57.6], [49, 58.2], [52, 57.8], [42, 57], [56.5, 56.5], [57, 49], [57, 45]] },
  };
  const arms = [[corner[0], 1, A, 'x'], [corner[0], A, 1, 'y'], [corner[1], 59, A, 'x'], [corner[1], B, 1, 'y'],
    [corner[2], 1, B, 'x'], [corner[2], A, 59, 'y'], [corner[3], 59, B, 'x'], [corner[3], B, 59, 'y']];
  for (const [from, x, y, axis] of arms) {
    const start = nodes[from], end = at(x, y);
    const here = Object.values(PLACES).filter((p) => Math.abs(p.on[axis === 'x' ? 'y' : 'x'] - start[axis === 'x' ? 'y' : 'x']) < 0.1
      && (p.on[axis] - start[axis]) * (end[axis] - start[axis]) > 0);
    here.sort((a, b) => Math.abs(a.on[axis] - start[axis]) - Math.abs(b.on[axis] - start[axis]));
    let last = from;
    for (const p of here) { p.node = node(p.on.x, p.on.y); link(last, p.node); last = p.node; }
    link(last, node(x, y));
  }
  const next = nodes.map(() => new Array(nodes.length).fill(-1));     // [今の点][行き先] = 次に踏む点
  nodes.forEach((_, goal) => {
    const reach = nodes.map((__, i) => (i === goal ? 0 : Infinity)), open = new Set(nodes.keys());
    while (open.size) {
      const near = [...open].reduce((a, b) => (reach[b] < reach[a] ? b : a));
      open.delete(near);
      for (const [a, b] of links) {
        if (a !== near && b !== near) continue;
        const other = a === near ? b : a, d = reach[near] + Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
        if (d < reach[other]) { reach[other] = d; next[other][goal] = near; }
      }
    }
  });
  const crossing = (a, b) => links.find((l) => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a))?.[2];

  const ROUTINES = [
    [[0, 'home'], [7, 'cafe'], [8.6, 'office'], [12, 'cafe'], [13.2, 'office'], [18, 'bar'], [22, 'home']],
    [[0, 'home'], [8.4, 'office'], [12, 'park'], [13.2, 'office'], [18, 'shop'], [19.4, 'home']],
    [[0, 'home'], [9.6, 'shop'], [11, 'park'], [12.6, 'cafe'], [15, 'park'], [17.6, 'store'], [19, 'home']],
    [[3, 'home'], [13, 'store'], [15, 'park'], [17.4, 'bar']],
    [[0, 'home'], [7.4, 'stroll'], [12.4, 'cafe'], [13.6, 'stroll'], [21, 'home']],
    [[0, 'home'], [8, 'stroll'], [20, 'bar'], [23.4, 'home']],
  ];
  const TOPS = ['#e4572e', '#2f6fb5', '#f2b632', '#4c9f70', '#8b5fbf', '#f4f1ea', '#384152', '#e88fa8', '#63b7c9', '#b98b5e'];
  const HAIR = ['#2b2430', '#5b3a29', '#c58b4a', '#8d8f98', '#3b3a5a', '#a34a3a'];
  const LEGS = ['#38404f', '#6b5a4a', '#2f4a68', '#7d8593', '#3d3340'];

  DemoKit.mount('city-overview', {
    label: '街の1区画を斜め上から見た図。人、日課、交通、反応、室内、小物、音を1つずつ足すと、空っぽの街が生きて見えるようになる',
    height: (w) => Math.round(clamp(w * 0.76, 340, 640)),
    controls: [
      { id: 'step', type: 'choice', label: 'ここまで足す', value: 0, options: STEPS.map((name, i) => [i, name]) },
      { id: 'hour', type: 'range', label: '時刻', min: 0, max: 24, step: 0.25, value: 11.5, format: (v) => `${Math.floor(v) % 24}:${String(Math.floor((v % 1) * 60)).padStart(2, '0')}` },
      { id: 'scare', type: 'button', label: '驚かせる' },
    ],
    create(kit) {
      const { values } = kit;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const dice = random(21), pick = (list) => list[Math.floor(dice() * list.length)];
      const on = STEPS.map((_, i) => (i === 0 ? 1 : 0));
      let k = 5, cx = 0, cy = 0, hour = values.hour, light = [1, 1, 1], night = 0, tones = new Map();
      let intro = calm ? -1 : 0, shownStep = 0, signal = 0, event = null, shownHour = hour, glows = [], words = [];

      // ---- 住民 ----------------------------------------------------------------
      const people = Array.from({ length: PEOPLE }, (_, i) => ({
        id: i, x: 0, y: 0, at: Math.floor(dice() * nodes.length), to: -1, place: null, state: 'walk', seat: -1, facing: 1, phase: dice() * 6, side: lerp(-1.1, 1.1, dice()),
        routine: ROUTINES[i % ROUTINES.length], early: lerp(-0.5, 0.5, dice()), tall: lerp(0.86, 1.14, dice()), speed: lerp(0.85, 1.15, dice()),
        top: TOPS[i % TOPS.length], hair: pick(HAIR), legs: pick(LEGS), hasBag: dice() < 0.35, hasHat: dice() < 0.18, fear: 0, look: 0, wait: 0,
      }));
      const planned = (one) => {
        if (values.step < 2) return 'stroll';
        const now = (hour - one.early + 24) % 24;
        let row = one.routine.at(-1);
        for (const stop of one.routine) if (stop[0] <= now) row = stop;
        return row[1];
      };
      const freeSeat = (name, id) => {
        const taken = new Set(people.filter((p) => p.place === name && p.seat >= 0).map((p) => p.seat));
        const count = PLACES[name].seats.length;
        for (let i = 0; i < count; i++) if (!taken.has((id + i) % count)) return (id + i) % count;
        return -1;
      };
      const goTo = (one, name) => {
        one.place = name; one.seat = -1;
        if (name === 'stroll') { one.goal = Math.floor(dice() * nodes.length); return; }
        if (PLACES[name].seats) { one.seat = freeSeat(name, one.id); if (one.seat < 0) { one.place = 'stroll'; one.goal = Math.floor(dice() * nodes.length); return; } }
        one.goal = PLACES[name].node;
      };
      const seatOf = (one) => { const p = PLACES[one.place], s = p.seats?.[one.seat]; return s ? at(s[0], s[1]) : p.door; };
      const wanted = (one) => (one.place === 'stroll' && one.fallback === planned(one) ? 'stroll' : planned(one));
      /** 時刻が飛んだときは、歩かせずに「その時刻の居場所」へ置く */
      const settle = () => people.forEach((one) => {
        one.fallback = null; goTo(one, planned(one)); one.fallback = planned(one); one.to = -1; one.wait = 0;
        if (one.place !== 'stroll' && dice() < 0.8) { const s = seatOf(one); one.x = s.x; one.y = s.y; one.at = one.goal; one.from = one.place; one.state = 'stay'; one.facing = one.id % 2 ? 1 : -1; return; }
        one.at = Math.floor(dice() * nodes.length); one.x = nodes[one.at].x; one.y = nodes[one.at].y; one.state = 'walk';
        const hop = next[one.at][one.goal];
        if (hop >= 0) { const t = dice() * 0.9; one.to = hop; one.x = lerp(one.x, nodes[hop].x, crossing(one.at, hop) ? 0 : t); one.y = lerp(one.y, nodes[hop].y, crossing(one.at, hop) ? 0 : t); if (crossing(one.at, hop)) one.to = -1; }
      });
      const canCross = (axis) => values.step < 3 || (axis === 'x' ? signal > 8.6 && signal < 12.4 : signal < 3.8);
      const isHidden = (one) => one.state === 'stay' && one.place !== 'park' && !(one.place === 'cafe' && on[5] > 0.5);
      const moveTo = (one, x, y, step) => {
        const dx = x - one.x, dy = y - one.y, d = Math.hypot(dx, dy);
        if (d <= step) { one.x = x; one.y = y; return true; }
        one.x += dx / d * step; one.y += dy / d * step; one.phase += step * 3.4;
        if (Math.abs(dx - dy) > 0.02) one.facing = dx - dy > 0 ? 1 : -1;
        return false;
      };
      const stepPerson = (one, dt) => {
        one.look = Math.max(0, one.look - dt);
        if (one.fear > 0) {
          one.fear -= dt;
          const dx = one.x - event.x, dy = one.y - event.y, d = Math.hypot(dx, dy) || 1;
          moveTo(one, clamp(one.x + dx / d * 4, 1, 59), clamp(one.y + dy / d * 4, 1, 59), WALK * 2.1 * dt);
          keepOnWalk(one);
          if (one.fear <= 0) { one.at = nearest(one); one.to = -1; one.look = 2 + dice() * 2; one.state = 'back'; }
          return;
        }
        if (one.look > 0 && one.state !== 'stay') { one.facing = (event.x - one.x) - (event.y - one.y) > 0 ? 1 : -1; return; }
        const speed = WALK * one.speed * dt;
        if (wanted(one) !== one.place) {
          const plan = planned(one);
          if (one.state === 'stay' || one.state === 'enter') one.state = 'leave';
          goTo(one, plan); one.fallback = plan;
        }
        if (one.state === 'back') { if (moveTo(one, nodes[one.at].x, nodes[one.at].y, speed)) one.state = 'walk'; return; }
        if (one.state === 'stay') return;
        if (one.state === 'leave') {
          const from = PLACES[one.from], isOut = one.isAtDoor || moveTo(one, from.door.x, from.door.y, speed);
          if (isOut) { one.isAtDoor = true; if (moveTo(one, from.on.x, from.on.y, speed)) { one.at = from.node; one.to = -1; one.state = 'walk'; one.isAtDoor = false; } }
          return;
        }
        if (one.state === 'enter') {
          const place = PLACES[one.place];
          if (!one.isAtDoor) { one.isAtDoor = moveTo(one, place.door.x, place.door.y, speed); return; }
          const s = seatOf(one);
          if (moveTo(one, s.x, s.y, speed)) { one.state = 'stay'; one.isAtDoor = false; one.facing = one.id % 2 ? 1 : -1; }
          return;
        }
        // 歩道の網を歩く
        if (one.to < 0) {
          if (one.at === one.goal) {
            if (one.place === 'stroll') { one.goal = Math.floor(dice() * nodes.length); return; }
            one.state = 'enter'; one.from = one.place; one.isAtDoor = false; return;
          }
          const hop = next[one.at][one.goal], axis = crossing(one.at, hop);
          if (axis && !canCross(axis)) { one.wait += dt; one.facing = 1; return; }
          one.to = hop; one.wait = 0;
        }
        const a = nodes[one.at], b = nodes[one.to], isAlongX = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
        const x = isAlongX ? b.x : b.x + one.side, y = isAlongX ? b.y + one.side : b.y;
        if (moveTo(one, x, y, speed)) { one.at = one.to; one.to = -1; }
      };
      const nearest = (one) => nodes.reduce((best, n, i) => (Math.hypot(n.x - one.x, n.y - one.y) < Math.hypot(nodes[best].x - one.x, nodes[best].y - one.y) ? i : best), 0);
      /** 逃げる人も、建物の中には入れない */
      const keepOnWalk = (one) => {
        if (one.x > 22.8 && one.x < 37.2) return;
        if (one.y > 22.8 && one.y < 37.2) return;
        if (one.x > 38 && one.y > 51) return;
        const toX = Math.abs(one.x - clamp(one.x, 22.8, 37.2)), toY = Math.abs(one.y - clamp(one.y, 22.8, 37.2));
        if (toX < toY) one.x = clamp(one.x, 22.8, 37.2); else one.y = clamp(one.y, 22.8, 37.2);
      };

      // ---- 車 ------------------------------------------------------------------
      // 左側通行。lane: 進む軸、向き、横の位置
      const LANES = [['x', 1, 28], ['x', -1, 32], ['y', 1, 32], ['y', -1, 28]];
      const PAINT = ['#d9d4c8', '#c8402f', '#2e5c8a', '#f0c03a', '#4a4f57', '#7fb3a5', '#efefef', '#8c6bb1'];
      const cars = LANES.flatMap((lane, l) => [0, 1, 2].map((i) => ({ lane: l, s: i * 24 + l * 6 - 8, v: 7, color: PAINT[(l * 3 + i) % PAINT.length], isVan: (l + i) % 4 === 0, brake: 0 })));
      const stepCars = (dt) => cars.forEach((car) => {
        const [axis] = LANES[car.lane];
        let gap = 40;
        for (const other of cars) if (other !== car && other.lane === car.lane) { const d = (other.s - car.s + 72) % 72; if (d > 0.01) gap = Math.min(gap, d - 5.6); }
        const isGreen = axis === 'x' ? signal < 6.4 : signal > 8 && signal < 14.4;
        const toLine = 20.6 - car.s;
        if (!isGreen && toLine > -0.6) gap = Math.min(gap, toLine);
        if (event && event.age < 3.5) { const p = carAt(car, 5); if (Math.hypot(p.x - event.x, p.y - event.y) < 14) gap = Math.min(gap, 0.4); }
        for (const one of people) {
          const [, sign, across] = LANES[car.lane], along = sign > 0 ? one[axis] : AREA - one[axis], off = Math.abs(one[axis === 'x' ? 'y' : 'x'] - across);
          if (off < 1.9 && along > car.s && along - car.s < 9 && !isHidden(one)) gap = Math.min(gap, along - car.s - 3.4);
        }
        const target = clamp(gap * 1.4, 0, 8.5);
        const before = car.v;
        car.v = target < car.v ? Math.max(target, car.v - 16 * dt) : Math.min(target, car.v + 5 * dt);
        car.brake = car.v < before - 0.01 || car.v < 0.3 ? 1 : 0;
        car.s += car.v * dt;
        if (car.s > 66) car.s -= 72;
      });
      const carAt = (car, ahead = 0) => { const [axis, sign, across] = LANES[car.lane], s = car.s + ahead, p = sign > 0 ? s : AREA - s; return axis === 'x' ? at(p, across) : at(across, p); };

      const scare = () => {
        const spot = [at(35, 26), at(24, 36), at(36, 47), at(30, 23)][Math.floor(dice() * 4)];
        event = { x: spot.x, y: spot.y, age: 0 };
        if (values.step < 4) { kit.status('大きな音がしました。でも、だれも気にしません。反応がないと、人は背景に見えます'); return; }
        for (const one of people) {
          if (one.state === 'stay' && PLACES[one.place]?.isIndoor) continue;
          const d = Math.hypot(one.x - spot.x, one.y - spot.y);
          if (d < 11) { one.fear = 1.6 + dice() * 1.2; one.state = one.state === 'stay' ? 'walk' : one.state; one.isAtDoor = false; one.seat = -1; one.place = 'stroll'; one.goal = 0; one.fallback = null; }
          else if (d < 26) one.look = 2.2 + dice() * 2;
        }
        kit.status('近い人は逃げ、少し離れた人は立ち止まって振り向き、車は止まりました');
      };
      kit.on('scare', () => { intro = -1; scare(); if (calm) step(0.9); });
      kit.on('step', () => { intro = -1; changed(); if (calm) finish(); });
      kit.on('hour', () => { intro = -1; const jump = Math.abs(values.hour - hour); hour = values.hour; tint(); if (values.step >= 2 && jump > 0.2) settle(); });
      const note = () => kit.status(NOTES[values.step]);
      /** 日課が付いた瞬間に、全員をその時刻の居場所へ置く */
      const changed = () => { note(); if ((values.step >= 2) !== (shownStep >= 2)) settle(); shownStep = values.step; };
      const finish = () => { STEPS.forEach((_, i) => { on[i] = i <= values.step ? 1 : 0; }); for (let i = 0; i < 90; i++) step(0.05, true); };

      // ---- 色 ------------------------------------------------------------------
      const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const tint = () => {
        const h = hour % 24, day = clamp(Math.min(h - 5, 19.4 - h) / 2), dusk = clamp(1 - Math.abs(h - 18) / 1.8) + clamp(1 - Math.abs(h - 6) / 1.4) * 0.7;
        night = 1 - day;
        light = [lerp(0.40, 1, day) + dusk * 0.12, lerp(0.45, 1, day) - dusk * 0.05, lerp(0.70, 1, day) - dusk * 0.12];
        tones = new Map();
      };
      const tone = (hex, b = 1, glow = 0) => {
        const key = `${hex}${b}${glow}`;
        let color = tones.get(key);
        if (!color) {
          const c = parse(hex).map((v, i) => Math.round(clamp(v * b * lerp(light[i], 1, glow), 0, 255)));
          tones.set(key, color = `rgb(${c})`);
        }
        return color;
      };

      // ---- 描く ----------------------------------------------------------------
      let ctx;
      const X = (x, y) => cx + (x - y) * k * 0.866, Y = (x, y, z = 0) => cy + (x + y) * k * 0.5 - z * k * 0.86;
      const poly = (color, ...points) => {
        ctx.fillStyle = color; ctx.beginPath();
        points.forEach(([x, y, z = 0], i) => (i ? ctx.lineTo(X(x, y), Y(x, y, z)) : ctx.moveTo(X(x, y), Y(x, y, z))));
        ctx.closePath(); ctx.fill();
      };
      const flat = (x0, y0, x1, y1, color, z = 0) => poly(color, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
      const faceX = (x, y0, y1, z0, z1, color) => poly(color, [x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]);
      const faceY = (y, x0, x1, z0, z1, color) => poly(color, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
      const box = (x0, y0, z0, x1, y1, z1, color, glow) => {
        faceX(x1, y0, y1, z0, z1, tone(color, 0.76, glow)); faceY(y1, x0, x1, z0, z1, tone(color, 0.9, glow)); flat(x0, y0, x1, y1, tone(color, 1.05, glow), z1);
      };
      const shadow = (x0, y0, x1, y1, z) => {
        if (night > 0.8) return;
        const r = z * 0.42; ctx.globalAlpha = 0.16 * (1 - night);
        poly('#1b2440', [x0, y1], [x1, y1], [x1, y0], [x1 + r, y0 - r * 0.25], [x1 + r, y1 - r * 0.25], [x0 + r, y1 - r * 0.25]);
        ctx.globalAlpha = 1;
      };

      const homeLights = () => people.filter((p) => p.state === 'stay' && p.place === 'home').length;
      /** 建物。front は1階の店の色。窓の明かりは、家にいる人の数だけ付く */
      const building = (b) => {
        box(b.x0, b.y0, 0, b.x1, b.y1, b.z, b.color);
        flat(b.x0 + 0.5, b.y0 + 0.5, b.x1 - 0.5, b.y1 - 0.5, tone(b.color, 0.86), b.z + 0.01);
        const rows = Math.floor((b.z - 4.4) / 2.6), lit = on[5] * (b.kind === 'home' ? clamp(homeLights() / 40) : b.kind === 'office' ? (hour > 8 && hour < 19.5 ? 0.85 : 0.08) : 0.5);
        const pane = (i, draw) => {
          const chance = ((i * 73 + b.x0 * 31 + b.y0 * 17) % 97) / 97, isLit = night > 0.25 && chance < lit;
          draw(isLit ? tone(['#ffd27a', '#ffe2a6', '#ffc46b'][i % 3], 1, 0.95) : tone(b.glass || '#6f93b3', 0.9), i);
        };
        let i = 0;
        for (let r = 0; r < rows; r++) {
          const z = 4.7 + r * 2.6;
          for (let y = b.y0 + 1.1; y < b.y1 - 1.4; y += 2.5) pane(i++, (c) => faceX(b.x1 + 0.02, y, y + 1.4, z, z + 1.5, c));
          for (let x = b.x0 + 1.1; x < b.x1 - 1.4; x += 2.5) pane(i++, (c) => faceY(b.y1 + 0.02, x, x + 1.4, z, z + 1.5, c));
        }
        shopFront(b);
        if (on[6] > 0.02) roofProps(b);
      };
      const shopFront = (b) => {
        for (const f of b.fronts || []) {
          const isOpen = !f.open || (hour >= f.open[0] && hour < f.open[1]) || hour + 24 < f.open[1];
          const inside = on[5] > 0.5 && isOpen, isX = f.axis === 'x', face = isX ? faceX : faceY, at0 = (isX ? b.x1 : b.y1) + 0.03;
          face(at0, f.from, f.to, 0.35, 3, inside ? tone(f.room, 1, 0.35 + night * 0.6) : tone('#51697f', 0.8));
          if (inside) {    // 棚と、中にいる人の影
            for (let s = f.from + 0.4; s < f.to - 1; s += 1.7) face(at0 + 0.01, s, s + 1.2, 0.35, 1.9, tone(f.shelf, 0.9, 0.3 + night * 0.4));
            const count = Math.min(3, people.filter((p) => p.state === 'stay' && p.place === f.place).length);
            for (let n = 0; n < count; n++) {
              const c = f.from + (f.to - f.from) * (0.22 + n * 0.29) + Math.sin(kit.time * 0.4 + n * 2) * 0.35, px = isX ? at0 + 0.02 : c, py = isX ? c : at0 + 0.02;
              ctx.fillStyle = tone('#2c2733', 1, 0.2); ctx.beginPath(); ctx.ellipse(X(px, py), Y(px, py, 1.05), k * 0.34, k * 0.75, 0, 0, 7); ctx.fill();
              ctx.beginPath(); ctx.arc(X(px, py), Y(px, py, 2.1), k * 0.32, 0, 7); ctx.fill();
            }
          }
          const middle = (f.from + f.to) / 2;
          face(at0 + 0.02, middle - 0.6, middle + 0.6, 0, 2.6, tone(inside ? '#fff3d6' : '#3b4a5a', inside ? 0.9 : 0.8, inside ? night * 0.7 : 0));
          if (on[6] < 0.02) continue;
          const out = 1.5 * on[6];      // 日よけと看板
          for (let s = f.from, n = 0; s < f.to - 0.2; s += 1.1, n++) {
            const e = Math.min(s + 1.1, f.to), c = tone(n % 2 ? '#fbf6ea' : f.awning, 1);
            if (isX) poly(c, [at0, s, 3.5], [at0, e, 3.5], [at0 + out, e, 2.75], [at0 + out, s, 2.75]); else poly(c, [s, at0, 3.5], [e, at0, 3.5], [e, at0 + out, 2.75], [s, at0 + out, 2.75]);
          }
        }
      };
      const roofProps = (b) => {
        ctx.globalAlpha = on[6];
        const w = b.x1 - b.x0, d = b.y1 - b.y0;
        box(b.x0 + 1.5, b.y0 + 1.5, b.z, b.x0 + 3.4, b.y0 + 2.8, b.z + 1.2, '#c9cdd1');
        if (w > 9) box(b.x0 + 5, b.y0 + 1.5, b.z, b.x0 + 6.6, b.y0 + 2.8, b.z + 1.1, '#c9cdd1');
        if (b.kind === 'home') { box(b.x0 + w * 0.55, b.y0 + d * 0.5, b.z, b.x0 + w * 0.55 + 3, b.y0 + d * 0.5 + 3, b.z + 2.6, '#9a6b4f'); }
        if (b.sign) {
          const z = b.z * 0.62;
          box(b.x1, b.y1 - 2.2, z - 3, b.x1 + 1.1, b.y1 - 1.7, z + 2.6, b.sign, night * 0.9);
          for (let i = 0; i < 4; i++) faceY(b.y1 - 1.68, b.x1 + 0.25, b.x1 + 0.85, z - 2.6 + i * 1.3, z - 1.8 + i * 1.3, tone('#fffaf0', 1, night * 0.9));
        }
        ctx.globalAlpha = 1;
      };

      const tree = (p) => {
        const s = on[6] * p.size, x = X(p.x, p.y), sway = Math.sin(kit.time * 1.1 + p.x) * k * 0.08;
        ctx.strokeStyle = tone('#7a5a42'); ctx.lineWidth = k * 0.4 * s; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, Y(p.x, p.y)); ctx.lineTo(x + sway, Y(p.x, p.y, 2.6 * s)); ctx.stroke();
        for (const [dx, z, r, b] of [[0.5, 3.4, 1.5, 0.78], [-0.7, 3.6, 1.35, 0.92], [0.1, 4.6, 1.45, 1.06]]) {
          ctx.fillStyle = tone(p.color, b); ctx.beginPath(); ctx.arc(x + (dx * k + sway) * s, Y(p.x, p.y, z * s), r * k * s, 0, 7); ctx.fill();
        }
      };
      const lamp = (p) => {
        const s = on[6]; ctx.strokeStyle = tone('#4a5160'); ctx.lineWidth = Math.max(1.2, k * 0.2); ctx.beginPath();
        ctx.moveTo(X(p.x, p.y), Y(p.x, p.y)); ctx.lineTo(X(p.x, p.y), Y(p.x, p.y, 5 * s)); ctx.lineTo(X(p.x, p.y) + p.lean * k * 0.9, Y(p.x, p.y, 5.3 * s)); ctx.stroke();
        ctx.fillStyle = tone('#fff0c2', 1, night); ctx.beginPath(); ctx.arc(X(p.x, p.y) + p.lean * k * 0.9, Y(p.x, p.y, 5.1 * s), k * 0.32, 0, 7); ctx.fill();
        if (night > 0.2 && s > 0.5) glows.push(() => glow(X(p.x, p.y) + p.lean * k * 0.9, Y(p.x, p.y, 1.4), k * 6.5, '255,168,64', 0.5 * night));
      };
      const glow = (x, y, r, rgb, alpha) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      };
      const signalPole = (p) => {
        const isGo = p.axis === 'x' ? signal < 6.4 : signal > 8 && signal < 14.4, x = X(p.x, p.y);
        ctx.globalAlpha = on[3]; ctx.strokeStyle = tone('#565d69'); ctx.lineWidth = Math.max(1.2, k * 0.2);
        ctx.beginPath(); ctx.moveTo(x, Y(p.x, p.y)); ctx.lineTo(x, Y(p.x, p.y, 4.6)); ctx.stroke();
        ctx.fillStyle = tone('#2d333d'); ctx.fillRect(x - k * 0.75, Y(p.x, p.y, 5.3), k * 1.5, k * 0.75);
        for (const [i, c, isLit] of [[-1, '#3fd08a', isGo], [1, '#ff5140', !isGo]]) { ctx.fillStyle = isLit ? c : tone('#59606c'); ctx.beginPath(); ctx.arc(x + i * k * 0.36, Y(p.x, p.y, 4.87), k * 0.26, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
      };
      const bench = (p) => { const s = on[6]; box(p.x - 1.7, p.y - 0.5, 0.35 * s, p.x + 1.7, p.y + 0.5, 0.6 * s, '#b07b4c'); };
      const planter = (p) => { const s = on[6]; box(p.x - 0.6, p.y - 0.6, 0, p.x + 0.6, p.y + 0.6, 0.7 * s, '#c96f4a'); ctx.fillStyle = tone(p.color); ctx.beginPath(); ctx.arc(X(p.x, p.y), Y(p.x, p.y, 1.2 * s), k * 0.75 * s, 0, 7); ctx.fill(); };
      const vending = (p) => { const s = on[6]; box(p.x - 0.5, p.y - 0.6, 0, p.x + 0.5, p.y + 0.6, 2.2 * s, p.color, night * 0.8); faceX(p.x + 0.52, p.y - 0.45, p.y + 0.45, 1 * s, 2 * s, tone('#eaf6ff', 1, night)); };
      const parasol = (p) => {
        const s = on[6], x = X(p.x, p.y); ctx.strokeStyle = tone('#8b8f98'); ctx.lineWidth = Math.max(1, k * 0.14); ctx.beginPath(); ctx.moveTo(x, Y(p.x, p.y)); ctx.lineTo(x, Y(p.x, p.y, 3 * s)); ctx.stroke();
        for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, r = 1.9 * s; poly(tone(i % 2 ? '#fff8ea' : p.color, Math.sin(a) + Math.cos(a) > 0.4 ? 1 : 0.86), [p.x, p.y, 3.3 * s], [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 2.5 * s], [p.x + Math.cos(b) * r, p.y + Math.sin(b) * r, 2.5 * s]); }
      };
      const fountain = (p) => {
        const x = X(p.x, p.y), y = Y(p.x, p.y), ring = (r, z, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y - z * k * 0.86, r * k * 1.22, r * k * 0.7, 0, 0, 7); ctx.fill(); };
        ring(2.3, 0, tone('#a7a39a')); ring(2.3, 0.6, tone('#d6d2c6')); ring(1.9, 0.6, tone('#6fb9d6'));
        ctx.strokeStyle = tone('#dff4ff', 1, 0.3); ctx.lineWidth = Math.max(1, k * 0.16);
        for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, h = 2.3 + Math.sin(kit.time * 5 + i) * 0.15; ctx.beginPath(); ctx.moveTo(x, y - 0.7 * k); ctx.quadraticCurveTo(x + Math.cos(a) * k * 0.9, y - h * k, x + Math.cos(a) * k * 1.6, y - 0.55 * k + Math.sin(a) * k * 0.7); ctx.stroke(); }
      };

      /** 人。足の振り、体、頭、髪だけで描く */
      const person = (one) => {
        const lit = Math.round(night * 3) / 12;       // 夜でも、街の明かりで少し見える
        const isSitting = one.state === 'stay', s = k * 1.32 * one.tall * on[1], z = one.place === 'cafe' && isSitting ? 0.2 : 0;
        const x = X(one.x, one.y), y = Y(one.x, one.y, z), isMoving = one.state !== 'stay' && !one.wait && one.look <= 0, swing = isMoving ? Math.sin(one.phase) * 0.34 : 0, f = one.facing;
        if (night < 0.8) { ctx.globalAlpha = 0.2; ctx.fillStyle = '#1b2440'; ctx.beginPath(); ctx.ellipse(x + s * 0.12, y, s * 0.42, s * 0.18, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
        const hip = isSitting ? 0.5 : 0.78, bob = isMoving ? Math.abs(Math.cos(one.phase)) * 0.05 : 0;
        ctx.lineCap = 'round'; ctx.strokeStyle = tone(one.legs, 1, lit); ctx.lineWidth = s * 0.2;
        ctx.beginPath();
        if (isSitting) { ctx.moveTo(x, y - s * hip); ctx.lineTo(x + f * s * 0.34, y - s * hip * 0.9); ctx.lineTo(x + f * s * 0.36, y - s * 0.1); }
        else { ctx.moveTo(x - s * 0.07, y - s * hip); ctx.lineTo(x - s * (0.07 + swing), y); ctx.moveTo(x + s * 0.07, y - s * hip); ctx.lineTo(x + s * (0.07 + swing), y); }
        ctx.stroke();
        ctx.strokeStyle = tone(one.top, 1, lit); ctx.lineWidth = s * 0.44;
        ctx.beginPath(); ctx.moveTo(x, y - s * (hip + 0.08 + bob)); ctx.lineTo(x + f * s * 0.03, y - s * (hip + 0.42 + bob)); ctx.stroke();
        ctx.lineWidth = s * 0.13; ctx.strokeStyle = tone(one.top, 0.8, lit); ctx.beginPath(); ctx.moveTo(x, y - s * (hip + 0.5 + bob));
        const raise = one.fear > 0 ? -0.5 : 0; ctx.lineTo(x + s * (swing * -0.9 + f * 0.1 + (raise ? f * 0.25 : 0)), y - s * (hip + 0.1 + bob - raise)); ctx.stroke();
        if (one.hasBag && !isSitting) { ctx.fillStyle = tone('#a56a3a'); ctx.fillRect(x - f * s * 0.36 - s * 0.1, y - s * (hip + 0.2), s * 0.22, s * 0.28); }
        const head = y - s * (hip + 0.88 + bob);
        ctx.fillStyle = tone(one.hair, 1, lit); ctx.beginPath(); ctx.arc(x - f * s * 0.04, head - s * 0.03, s * 0.29, 0, 7); ctx.fill();
        ctx.fillStyle = tone('#f3c7a6', 1, lit); ctx.beginPath(); ctx.arc(x + f * s * 0.07, head + s * 0.05, s * 0.2, 0, 7); ctx.fill();
        if (one.hasHat) { ctx.fillStyle = tone(one.top, 1.1, lit); ctx.beginPath(); ctx.ellipse(x, head - s * 0.16, s * 0.4, s * 0.12, 0, 0, 7); ctx.arc(x, head - s * 0.18, s * 0.23, Math.PI, 0); ctx.fill(); }
        if ((one.fear > 0 || one.look > 0) && !(one.x > 34.5 && one.y < 17)) words.push(() => { const isBig = one.fear > 0; kit.text(ctx, isBig ? '!' : '?', x, head - s * 0.62, { size: Math.max(11, s * 0.85), weight: 800, align: 'center', color: isBig ? '#d8361f' : '#1d5fa8', halo: '#fffdf6' }); });
      };

      const drawCar = (car) => {
        const [axis, sign] = LANES[car.lane], p = carAt(car), long = (car.isVan ? 2.6 : 2.3) * on[3], wide = 1.02;
        const span = (a, b, z0, z1, w, color, glowing) => (axis === 'x' ? box(p.x + a, p.y - w, z0, p.x + b, p.y + w, z1, color, glowing) : box(p.x - w, p.y + a, z0, p.x + w, p.y + b, z1, color, glowing));
        const front = sign * long;
        ctx.globalAlpha = 0.2 * (1 - night * 0.7); flat(...(axis === 'x' ? [p.x - long - 0.1, p.y - wide - 0.1, p.x + long + 0.5, p.y + wide + 0.2] : [p.x - wide - 0.1, p.y - long - 0.1, p.x + wide + 0.5, p.y + long + 0.2]), '#141b2e'); ctx.globalAlpha = 1;
        span(-long, long, 0.35, 1.05, wide, car.color);
        const a = car.isVan ? [-long + 0.15, long - 0.8] : [-long * 0.55, long * 0.5], cab = sign > 0 ? a : [-a[1], -a[0]];
        span(cab[0], cab[1], 1.05, car.isVan ? 2.2 : 1.75, wide * 0.86, car.color);
        const glassColor = tone('#31475c', 0.95), gz = car.isVan ? 1.95 : 1.65;     // 窓
        if (axis === 'x') { faceY(p.y + wide * 0.87, p.x + cab[0] + 0.2, p.x + cab[1] - 0.2, 1.12, gz, glassColor); faceX(p.x + cab[1] + 0.01, p.y - wide * 0.7, p.y + wide * 0.7, 1.12, gz, glassColor); }
        else { faceX(p.x + wide * 0.87, p.y + cab[0] + 0.2, p.y + cab[1] - 0.2, 1.12, gz, glassColor); faceY(p.y + cab[1] + 0.01, p.x - wide * 0.7, p.x + wide * 0.7, 1.12, gz, glassColor); }
        for (const t of [-0.6, 0.6]) {      // 車輪
          const q = axis === 'x' ? [p.x + t * long, p.y + wide] : [p.x + wide, p.y + t * long];
          ctx.fillStyle = '#23262d'; ctx.beginPath(); ctx.ellipse(X(...q), Y(...q, 0.38), k * 0.36, k * 0.42, 0, 0, 7); ctx.fill();
        }
        const end = sign > 0 ? front : -front, isFront = sign > 0;      // 見える側の灯り
        for (const w of [-0.6, 0.6]) {
          const q = axis === 'x' ? [p.x + end, p.y + w] : [p.x + w, p.y + end];
          ctx.fillStyle = isFront ? tone('#fff4c8', 1, 0.4 + night * 0.6) : car.brake ? '#ff3b26' : tone('#b03427', 1, night * 0.5);
          ctx.beginPath(); ctx.arc(X(...q), Y(...q, 0.8), k * 0.2, 0, 7); ctx.fill();
        }
        if (night > 0.3) { const q = axis === 'x' ? at(p.x + front + sign * 3, p.y) : at(p.x, p.y + front + sign * 3); glows.push(() => glow(X(q.x, q.y), Y(q.x, q.y), k * 3.6, '255,214,130', 0.34 * night * on[3])); }
      };

      // 喫茶店。「室内」を足すと屋根が外れ、中の席が見える
      const cafe = () => {
        const [x0, y0, x1, y1, z] = [39.4, 39.4, 54, 50.4, 3.6], roof = 1 - on[5], isOpen = hour >= 7 && hour < 21.5;
        flat(x0, y0, x1, y1, tone('#c99b6a', 1, on[5] * night * (isOpen ? 0.75 : 0)), 0.1);
        for (let i = 1; i < 7; i++) flat(x0 + i * 2, y0, x0 + i * 2 + 0.08, y1, tone('#a97d50', 1, on[5] * night * (isOpen ? 0.6 : 0)), 0.11);
        faceX(x0 + 0.3, y0, y1, 0, z, tone('#f0dfc0', 0.95, night * (isOpen ? 0.6 : 0))); faceY(y0 + 0.3, x0, x1, 0, z, tone('#f0dfc0', 1.02, night * (isOpen ? 0.6 : 0)));   // 奥の壁
        for (const [a, c] of [[41, '#d9705a'], [44.2, '#5d8f77'], [47.4, '#e3b34e'], [50.6, '#5b7fa8']]) faceY(y0 + 0.32, a, a + 1.6, 1.6, 2.8, tone(c, 1, night * 0.5));
        const inside = [];
        for (const [tx, ty] of [[42, 42.8], [45, 42.8], [48, 42.8], [51, 42.8], [44, 46.6], [47.5, 46.6], [51, 46.6]]) inside.push([tx + ty, () => { box(tx - 0.6, ty - 0.5, 0.85, tx + 0.6, ty + 0.5, 1, '#8a5a38', night * 0.5); ctx.fillStyle = tone('#fffdf5', 1, night * 0.6); ctx.beginPath(); ctx.arc(X(tx, ty), Y(tx, ty, 1.12), k * 0.18, 0, 7); ctx.fill(); }]);
        inside.push([45 + 49.6, () => box(47.6, 48.4, 0.1, 53, 49.4, 1.2, '#6e4a33', night * 0.5)]);
        if (on[5] > 0.5) for (const one of people) if (one.place === 'cafe' && one.state === 'stay') inside.push([one.x + one.y, () => person(one)]);
        if (on[5] > 0.02) inside.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => draw());
        faceX(x1, y0, y1, 0, lerp(z, 0.9, on[5]), tone('#d8c3a0', 0.76)); faceY(y1, x0, x1, 0, lerp(z, 0.9, on[5]), tone('#d8c3a0', 0.92));
        flat(x1 - 0.25, y0, x1, y1, tone('#e9d8b8'), lerp(z, 0.9, on[5])); flat(x0, y1 - 0.25, x1, y1, tone('#e9d8b8'), lerp(z, 0.9, on[5]));
        if (roof > 0.02) { ctx.globalAlpha = roof; const up = on[5] * 7; faceX(x1 + 0.4, y0 - 0.4, y1 + 0.4, z + up, z + 0.7 + up, tone('#b5523a', 0.78)); faceY(y1 + 0.4, x0 - 0.4, x1 + 0.4, z + up, z + 0.7 + up, tone('#b5523a', 0.92)); flat(x0 - 0.4, y0 - 0.4, x1 + 0.4, y1 + 0.4, tone('#c9614a', 1.05), z + 0.7 + up); ctx.globalAlpha = 1; }
        if (night > 0.3 && on[5] > 0.5 && isOpen) glows.push(() => glow(X(47, 45), Y(47, 45, 1), k * 11, '255,160,70', 0.34 * night));
      };

      const HOUSES = [
        { x0: 12, y0: 1, x1: 21, y1: 14, z: 17, color: '#e8d9c3', kind: 'home', glass: '#7ea0b8', fronts: [{ axis: 'x', from: 6, to: 12, place: 'home', room: '#f7dca8', shelf: '#b98a5a', awning: '#3f7d6e' }] },
        { x0: 1, y0: 1, x1: 10.6, y1: 10, z: 12, color: '#c9d6d8', kind: 'home', glass: '#6e92ad' },
        { x0: 1, y0: 12, x1: 10.6, y1: 21, z: 7, color: '#dfe7e2', kind: 'store', fronts: [{ axis: 'y', from: 2, to: 10, place: 'store', room: '#eef8ff', shelf: '#e06b4f', awning: '#2f8f6b' }] },
        { x0: 12, y0: 15.4, x1: 21, y1: 21, z: 9.6, color: '#d99a7c', kind: 'home', fronts: [{ axis: 'y', from: 13, to: 20, place: 'store', room: '#ffe6bd', shelf: '#6f9f7a', awning: '#c8553d' }], sign: '#d8432f' },
        { x0: 39, y0: 1, x1: 57, y1: 21, z: 13.6, color: '#b9c7d6', kind: 'office', glass: '#5d86a8', fronts: [{ axis: 'y', from: 42, to: 54, place: 'office', room: '#dfeefc', shelf: '#8fa7bd', awning: '#33506e', open: [7, 21] }] },
        { x0: 6, y0: 39, x1: 21, y1: 47.6, z: 7.2, color: '#f0c987', kind: 'shop', fronts: [{ axis: 'x', from: 40, to: 46.6, place: 'shop', room: '#fff0d2', shelf: '#d97b8f', awning: '#c84f6e', open: [9, 20] }] },
        { x0: 6, y0: 49, x1: 21, y1: 58.6, z: 9.8, color: '#9d8cb5', kind: 'home', glass: '#5a6f96', fronts: [{ axis: 'x', from: 50.4, to: 57.4, place: 'bar', room: '#ffb870', shelf: '#7c3f58', awning: '#4b3a72', open: [17, 27] }], sign: '#7a3fb0' },
      ];
      const PROPS = [
        ...[[23.4, 3.5], [23.4, 17.5], [36.8, 6], [36.8, 16], [4, 36.8], [16.5, 36.8], [43, 36.8], [57, 36.8], [23.4, 48.6], [36.6, 40]].map(([x, y], i) => ({ x, y, draw: tree, size: i % 3 === 1 ? 0.8 : 1, color: ['#5fa35a', '#7cb55c', '#4d9368', '#e79bb0'][i % 4] })),
        ...[[22.9, 22.9, 1], [37.1, 22.9, -1], [22.9, 37.1, 1], [37.1, 37.1, -1], [22.9, 58, 1], [57, 22.9, -1]].map(([x, y, lean]) => ({ x, y, lean, draw: lamp })),
        { x: 45, y: 53, draw: bench }, { x: 54.6, y: 53, draw: bench }, { x: 50, y: 55.6, draw: fountain },
        { x: 41, y: 57.4, draw: parasol, color: '#e4572e' }, { x: 57.4, y: 57.2, draw: parasol, color: '#2f6fb5' },
        { x: 21.8, y: 14.8, draw: vending, color: '#d8432f' }, { x: 21.8, y: 48.3, draw: vending, color: '#2f6fb5' },
        { x: 5, y: 22.2, draw: planter, color: '#6fae5e' }, { x: 40.4, y: 22.2, draw: planter, color: '#e58aa0' }, { x: 55.6, y: 22.2, draw: planter, color: '#6fae5e' }, { x: 57.4, y: 46.8, draw: planter, color: '#f2c14e' },
      ];
      const POLES = [{ x: 22.9, y: 26.4, axis: 'x' }, { x: 37.1, y: 33.6, axis: 'x' }, { x: 33.6, y: 22.9, axis: 'y' }, { x: 26.4, y: 37.1, axis: 'y' }];
      const SOUNDS = [
        { x: 21, y: 54, z: 5, word: '♪', when: (h) => h > 17 || h < 3, color: '#b04fd0', period: 1.7 },
        { x: 47, y: 45, z: 4, word: 'ざわざわ', when: (h) => h > 7 && h < 21, color: '#b0632a', period: 3.1 },
        { x: 30, y: 24, z: 4, word: 'ピヨピヨ', when: () => signal > 8.6 && signal < 12.4, color: '#1f8a5b', period: 1.9 },
        { x: 45, y: 28, z: 2, word: 'ブロロ', when: () => true, color: '#4a5568', period: 2.7 },
        { x: 50, y: 56, z: 3, word: 'サーッ', when: () => true, color: '#2d7fa8', period: 2.3 },
        { x: 23, y: 17, z: 6, word: 'チュン', when: (h) => h > 5 && h < 17, color: '#4d8a3a', period: 2.9 },
        { x: 9, y: 22, z: 4, word: 'ピンポン', when: (h) => h > 6, color: '#c2452f', period: 4.3 },
        { x: 40, y: 58, z: 3, word: 'リーリー', when: (h) => h > 18 || h < 5, color: '#5b7a2a', period: 2.2 },
      ];

      const region = (p) => { const band = (v) => (v < 22.5 ? 0 : v < 37.5 ? 1 : 2); return band(p.x) + band(p.y); };
      const ground = () => {
        const S = AREA;
        faceX(S, 0, S, -2.4, 0, tone('#8b7a68', 0.7)); faceY(S, 0, S, -2.4, 0, tone('#8b7a68', 0.86));
        flat(0, 0, S, S, tone('#d9d2c4'));
        flat(0, 26, S, 34, tone('#6d727c')); flat(26, 0, 34, S, tone('#6d727c'));
        flat(38, 51.4, S - 0.6, S - 0.6, tone('#e6d3ae')); flat(38, 38, S - 0.6, 51.4, tone('#cfd6b0'));
        const white = tone('#f4f2ea');
        for (let i = 0; i < 6; i++) { const o = 26.4 + i * 1.3; flat(23, o, 25.6, o + 0.7, white); flat(34.4, o, 37, o + 0.7, white); flat(o, 23, o + 0.7, 25.6, white); flat(o, 34.4, o + 0.7, 37, white); }
        for (let i = 0; i < 5; i++) for (const s of [2 + i * 4, 40 + i * 4]) { flat(s, 29.9, s + 2, 30.1, white); flat(29.9, s, 30.1, s + 2, white); }
        const edge = tone('#b9b2a4');
        for (const v of [25.8, 34]) { flat(0, v, 26, v + 0.2, edge); flat(34, v, S, v + 0.2, edge); flat(v, 0, v + 0.2, 26, edge); flat(v, 34, v + 0.2, S, edge); }
        for (const h of HOUSES) shadow(h.x0, h.y0, h.x1, h.y1, h.z);
        shadow(39.4, 39.4, 54, 50.4, lerp(3.6, 0.9, on[5]));
      };

      const draw = (context, w, h) => {
        ctx = context; glows = []; words = [];
        ground();
        const items = HOUSES.map((b) => [region(at((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)), (b.x0 + b.x1 + b.y0 + b.y1) / 2, () => building(b)]);
        items.push([4, 90, cafe]);
        if (on[6] > 0.02) for (const p of PROPS) items.push([region(p), p.x + p.y + (p.x > 38 && p.y > 38 ? 20 : 0), () => p.draw(p)]);
        if (on[3] > 0.02) {
          for (const p of POLES) items.push([region(p), p.x + p.y, () => signalPole(p)]);
          for (const car of cars) { const p = carAt(car); if (p.x > 1.6 && p.x < 58.4 && p.y > 1.6 && p.y < 58.4) items.push([region(p), p.x + p.y, () => drawCar(car)]); }
        }
        if (on[1] > 0.02) for (const one of people) if (!isHidden(one) && !(one.place === 'cafe' && one.state === 'stay')) items.push([region(one), one.x + one.y + (one.x > 38 && one.y > 38 ? 20 : 0), () => person(one)]);
        items.sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, , paint]) => paint());
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; glows.forEach((shine) => shine()); ctx.restore();
        if (event && event.age < 1.1) { const r = event.age * 13 * k, x = X(event.x, event.y), y = Y(event.x, event.y, 0.5); ctx.strokeStyle = `rgba(216,54,31,${1 - event.age / 1.1})`; ctx.lineWidth = 3; for (const s of [1, 0.6]) { ctx.beginPath(); ctx.ellipse(x, y, r * s, r * s * 0.58, 0, 0, 7); ctx.stroke(); } kit.text(ctx, 'ガシャン', x, y - k * 2.4, { size: Math.max(14, k * 2.6), weight: 900, align: 'center', color: '#d8361f', halo: '#fffdf6' }); }
        words.forEach((write) => write());
        if (on[7] > 0.3) for (const s of SOUNDS) {
          if (!s.when(hour % 24)) continue;
          const t = (kit.time / s.period + s.x) % 1, x = X(s.x, s.y) + Math.sin(t * 5 + s.y) * k * 0.6, y = Y(s.x, s.y, s.z + t * 3.4);
          ctx.globalAlpha = Math.sin(t * Math.PI) * on[7]; kit.text(ctx, s.word, x, y, { size: Math.max(11, k * 1.75), weight: 700, align: 'center', color: s.color, halo: '#fffdf6' }); ctx.globalAlpha = 1;
        }
      };

      function step(dt) {
        if (intro >= 0) {
          intro += dt;
          const reached = Math.min(7, Math.floor(intro / 2.4));
          if (reached !== values.step) { kit.set('step', reached); changed(); }
          if (intro > 7 * 2.4 + 1) intro = -1;
        }
        STEPS.forEach((_, i) => { on[i] += (((i <= values.step) ? 1 : 0) - on[i]) * Math.min(1, dt * 5); });
        signal = (signal + dt) % 16;
        if (event) event.age += dt;
        if (values.step >= 2) {
          hour = (hour + dt / 11) % 24;
          if (Math.abs(hour - shownHour) > 0.2) { shownHour = hour; kit.set('hour', Math.round(hour * 4) / 4); tint(); }
        }
        people.forEach((one) => stepPerson(one, dt));
        if (values.step >= 3) stepCars(dt);
      }

      people.forEach((one) => { one.x = nodes[one.at].x; one.y = nodes[one.at].y; });
      tint(); settle(); note();
      if (calm) { kit.set('step', 7); changed(); finish(); }
      return {
        step, draw,
        resize(w, h) { k = w / (AREA * 1.732) * (w < 520 ? 1.34 : 1.2); cx = w / 2; cy = h * 0.6 - 30 * k; },
      };
    },
  });
}
