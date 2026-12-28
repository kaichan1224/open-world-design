// 図: 街を真上から見て、住民を考える段で色分けする。居場所の式と段の配り方は、C# の RoutineSolver と AssignStagesJob に合わせてある
{
  const { clamp, lerp, random } = DemoKit;
  const XS = [0, 58, 116, 182, 240, 306, 364, 430, 488], YS = [0, 56, 112, 172, 228, 288, 344];
  const COLS = XS.length, MAP = { width: 488, height: 344 };
  const DAY = 1440, METERS_PER_MINUTE = 6.5, MINUTES_PER_SECOND = 2.4;     // 見やすいよう、街の広さに対して速く歩かせる
  const DEVICES = {
    pc: { people: 2400, near: 70, middle: 400, spare: 12, nearDistance: 100, middleDistance: 400 },
    phone: { people: 1000, near: 15, middle: 135, spare: 3, nearDistance: 40, middleDistance: 150 },
  };
  const FAR = 0, MIDDLE = 1, NEAR = 2;
  const live = { k: 1, eye: { x: 0, y: 0 } };      // 図の外（指を受け取る場所の判定）と共有する値
  const wrap = (minute) => ((minute % DAY) + DAY) % DAY;
  const unit = (seed, salt) => { let h = Math.imul(seed ^ (salt * 0x9E3779B9), 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ---- 街の表。道の交わる点、次に踏む点、場所 --------------------------------
  const nodes = YS.flatMap((y) => XS.map((x) => ({ x, y }))), count = nodes.length;
  const isPark = (c, r) => r === 2 && (c === 3 || c === 4);
  const hop = (from, to) => {     // 格子なので、曲がり角の選び方だけを行き先で変える
    const fx = from % COLS, fy = Math.floor(from / COLS), tx = to % COLS, ty = Math.floor(to / COLS);
    if (fx !== tx && (fy === ty || (fx * 7 + fy * 3 + to) % 2)) return from + Math.sign(tx - fx);
    return from + Math.sign(ty - fy) * COLS;
  };
  const span = (a, b) => Math.abs(nodes[a].x - nodes[b].x) + Math.abs(nodes[a].y - nodes[b].y);
  const places = [], blocks = [];
  const dice = random(12);
  for (let r = 0; r < YS.length - 1; r++) for (let c = 0; c < XS.length - 1; c++) {
    const block = { x0: XS[c] + 7, y0: YS[r] + 7, x1: XS[c + 1] - 7, y1: YS[r + 1] - 7, c, r };
    blocks.push(block);
    if (isPark(c, r)) {
      block.kind = 'park';
      for (let i = c === 4 ? 1 : 0; i < 2; i++) places.push({ kind: 'haunt', x: lerp(block.x0 + 12, block.x1 - 12, 0.25 + i * 0.5), y: (block.y0 + block.y1) / 2 + (i ? 6 : -6), node: r * COLS + c + (i ? COLS + 1 : 0), capacity: 90, spread: 14, isIndoor: false });
      continue;
    }
    block.kind = c < 3 ? 'home' : c < 5 ? 'shop' : 'work';
    block.houses = [];
    const nx = block.kind === 'work' ? 2 : 3, w = (block.x1 - block.x0) / nx, h = (block.y1 - block.y0) / 2;
    for (let i = 0; i < nx * 2; i++) {
      const x = block.x0 + (i % nx) * w, y = block.y0 + Math.floor(i / nx) * h, tone = dice();
      block.houses.push({ x: x + 1, y: y + 1, w: w - 2, h: h - 2, tone });
      const corner = r * COLS + c + (i % nx >= nx / 2 ? 1 : 0) + (i >= nx ? COLS : 0);
      const kind = block.kind === 'shop' ? (i % 2 ? 'meal' : 'haunt') : dice() < 0.14 ? 'meal' : block.kind;
      places.push({ kind, x: x + w / 2, y: y + h / 2, node: corner, capacity: kind === 'work' ? 50 : 30, spread: Math.min(w, h) / 2 - 3, isIndoor: true });
    }
  }
  const ROLE = ['home', 'work', 'meal', 'haunt'];
  const ROUTINES = [
    [[0, 0], [540, 1], [735, 2], [810, 1], [1110, 3], [1290, 0]],
    [[240, 0], [840, 3], [1020, 2], [1140, 1]],
    [[0, 0], [600, 3], [750, 2], [900, 3], [1140, 0]],
  ];
  const roster = (() => {
    const used = new Array(places.length).fill(0);
    const pick = (kind, near, reach) => {
      const list = places.map((p, i) => i).filter((i) => places[i].kind === kind && (near < 0 || span(places[near].node, places[i].node) <= reach));
      let best = -1;
      for (let i = 0; i < 4; i++) { const one = list[Math.floor(dice() * list.length)]; if (best < 0 || used[one] / places[one].capacity < used[best] / places[best].capacity) best = one; }
      used[best]++;
      return best;
    };
    return Array.from({ length: 2400 }, () => {
      const home = pick('home', -1), r = dice();
      return { seed: Math.floor(dice() * 4e9) | 1, routine: r < 0.6 ? 0 : r < 0.78 ? 1 : 2, at: [home, pick('work', home, 420), pick('meal', home, 330), pick('haunt', home, 330)], x: 0, y: 0, isWalking: false, isIndoor: true, stage: FAR, goal: FAR, progress: 1 };
    });
  })();
  /** 時刻を入れると居場所が出る。前のフレームの値は使わない */
  const evaluate = (one, minute, out) => {
    const stops = ROUTINES[one.routine], now = wrap(minute - (unit(one.seed, 0) - 0.5) * 50);
    let row = stops.length - 1;
    for (let i = 0; i < stops.length && stops[i][0] <= now; i++) row = i;
    const next = stops[(row + 1) % stops.length], here = one.at[stops[row][1]], there = one.at[next[1]];
    const stand = (index) => {
      const p = places[index], a = unit(one.seed, 2) * 6.283, r = Math.sqrt(unit(one.seed, 3)) * p.spread;
      out.x = p.x + Math.cos(a) * r; out.y = p.y + Math.sin(a) * r; out.isWalking = false; out.isIndoor = p.isIndoor; out.place = index;
    };
    if (here === there) return stand(here);
    const a = places[here], b = places[there], na = nodes[a.node], nb = nodes[b.node];
    const out1 = Math.hypot(a.x - na.x, a.y - na.y), road = span(a.node, b.node), in1 = Math.hypot(b.x - nb.x, b.y - nb.y);
    let left = out1 + road + in1 - wrap(next[0] - now) * METERS_PER_MINUTE;
    if (left <= 0) return stand(here);
    out.isWalking = true; out.isIndoor = false; out.place = -1;
    if (left < out1) { const t = left / out1; out.x = lerp(a.x, na.x, t); out.y = lerp(a.y, na.y, t); return undefined; }
    left -= out1;
    let from = a.node;
    while (from !== b.node) {
      const to = hop(from, b.node), d = span(from, to);
      if (left <= d) {
        const dx = (nodes[to].x - nodes[from].x) / d, dy = (nodes[to].y - nodes[from].y) / d, side = lerp(2.4, 4.6, unit(one.seed, 1));
        out.x = nodes[from].x + dx * left + dy * side; out.y = nodes[from].y + dy * left - dx * side; return undefined;
      }
      left -= d; from = to;
    }
    const t = clamp(left / in1); out.x = lerp(nb.x, b.x, t); out.y = lerp(nb.y, b.y, t);
    return undefined;
  };
  /** 1日を先に計算し、道にいる人の数を数える。CensusJob と同じ */
  const census = Array.from({ length: 73 }, (_, i) => { const spot = {}; let walking = 0; for (const one of roster) { evaluate(one, i * 20, spot); if (!spot.isIndoor) walking++; } return walking / roster.length; });
  const busiest = Math.max(...census);

  DemoKit.mount('city-crowd', {
    label: '街を真上から見た図。住民は点で、近い、中くらい、遠いの3段に色分けされる。視点を動かすと段が移り、時刻を変えると人の居場所が変わる',
    height: (w) => Math.round(w * MAP.height / MAP.width) + 64,
    controls: [
      { id: 'hour', type: 'range', label: '時刻', min: 0, max: 24, step: 0.1, value: 8.6, format: (v) => `${Math.floor(v) % 24}:${String(Math.floor((v % 1) * 60)).padStart(2, '0')}` },
      { id: 'device', type: 'choice', label: '端末', value: 'pc', options: [['pc', 'PC'], ['phone', 'スマートフォン']] },
    ],
    grab: (x, y) => Math.hypot(x - live.eye.x * live.k, y - live.eye.y * live.k) < 44,
    create(kit) {
      const { values } = kit;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const eye = { x: 182, y: 200, angle: -0.6, walk: 0, isHeld: false, rest: 0, turn: 0 };
      live.eye = eye;
      let minute = values.hour * 60, frame = 0, map = null, isDark = false, counts = [0, 0, 0, 0];
      const ROUTE = [[182, 288], [182, 172], [306, 172], [306, 228], [430, 228], [430, 112], [240, 112], [240, 56], [116, 56], [116, 288]];
      let leg = 0;
      const device = () => DEVICES[values.device];
      const sees = (one) => { const dx = one.x - eye.x, dy = one.y - eye.y; return dx * Math.cos(eye.angle) + dy * Math.sin(eye.angle) >= Math.hypot(dx, dy) * 0.78; };

      const assign = (isInstant) => {
        const b = device(), people = roster.slice(0, b.people);
        let near = 0, middle = 0;
        for (const one of people) {
          one.distance = Math.hypot(one.x - eye.x, one.y - eye.y); one.isSeen = sees(one);
          const heavier = Math.max(one.stage, one.goal);
          one.rank = one.distance * (one.isSeen ? 1 : 1.3) * (one.isIndoor ? 2 : 1) * (heavier === FAR || isInstant ? 1 : 0.85);
          if (heavier === NEAR) near++; else if (heavier === MIDDLE) middle++;
        }
        const order = [...people].sort((a, c) => a.rank - c.rank);
        let nearGiven = 0, middleGiven = 0;
        for (const one of order) {
          one.wanted = FAR;
          if (one.rank <= b.nearDistance && nearGiven < b.near) { one.wanted = NEAR; nearGiven++; } else if (one.rank <= b.middleDistance && middleGiven < b.middle) { one.wanted = MIDDLE; middleGiven++; }
          if (isInstant) { one.stage = one.goal = one.wanted; one.progress = 1; }
        }
        if (isInstant) return;
        for (let i = order.length - 1; i >= 0; i--) {
          const one = order[i];
          if (one.stage !== one.goal || one.wanted >= one.stage) continue;
          if (one.isSeen && !one.isIndoor && one.distance < (one.wanted === FAR ? 60 : 15)) continue;
          one.goal = one.wanted; one.progress = 0;
        }
        for (const one of order) {
          if (one.stage !== one.goal || one.wanted <= one.stage) continue;
          if (one.wanted === NEAR ? near >= b.near + b.spare : middle >= b.middle + b.spare) continue;
          if (one.wanted === NEAR) { near++; if (one.stage === MIDDLE) middle--; } else middle++;
          one.goal = one.wanted; one.progress = 0;
        }
      };
      const place = () => { for (const one of roster) evaluate(one, minute, one); };
      const report = () => {
        const b = device();
        counts = [0, 0, 0, 0];
        let outside = 0;
        for (let i = 0; i < b.people; i++) { counts[roster[i].stage === roster[i].goal ? roster[i].stage : 3]++; if (!roster[i].isIndoor) outside++; }
        const h = minute / 60, when = h < 5 ? '深夜。ほとんどの人が家にいます' : h < 7.4 ? '早朝。通りはまだ静かです' : h < 9.4 ? '朝。左の住宅地から、右の仕事場へ人が流れます' : h < 11.8 ? '午前。ほとんどの人が仕事場にいて、通りはすいています' : h < 14 ? '昼。食事に出た人で、通りが混みます' : h < 18 ? '午後。中央の公園と店に人が集まります' : h < 22.4 ? '夕方から夜。帰る人と、店へ寄る人です' : '夜。少しずつ家に戻ります';
        kit.status(`${when}。いま外にいるのは${outside.toLocaleString()}人です`);
      };
      const refresh = () => { place(); assign(true); report(); };
      kit.on('hour', () => { minute = values.hour * 60; refresh(); });
      kit.on('device', refresh);

      const paintMap = () => {
        const k = live.k, ratio = Math.min(devicePixelRatio || 1, 2);
        map = document.createElement('canvas'); map.width = Math.ceil(MAP.width * k * ratio); map.height = Math.ceil(MAP.height * k * ratio);
        const c = map.getContext('2d'); c.scale(ratio * k, ratio * k);
        const probe = kit.colors.page.replace('#', ''); isDark = parseInt(probe.slice(0, 2), 16) < 90;
        const P = isDark
          ? { road: '#2b3448', walk: '#38435a', home: ['#55503f', '#5e5644'], shop: ['#6a4d4a', '#70583f'], work: ['#3f5570', '#48607c'], park: '#2f5a48', tree: '#3f7a5c', line: '#4c5870', pond: '#2f5f80' }
          : { road: '#c9ced6', walk: '#e4e6e8', home: ['#f3e3c4', '#eed8b2'], shop: ['#f3c9b8', '#f5d6a6'], work: ['#c4d6e8', '#b2c8de'], park: '#bfe0ac', tree: '#86bd7a', line: '#f6f7f8', pond: '#a5d6ea' };
        c.fillStyle = P.road; c.fillRect(0, 0, MAP.width, MAP.height);
        c.strokeStyle = P.line; c.lineWidth = 0.8; c.setLineDash([5, 5]);
        for (const x of XS) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, MAP.height); c.stroke(); }
        for (const y of YS) { c.beginPath(); c.moveTo(0, y); c.lineTo(MAP.width, y); c.stroke(); }
        c.setLineDash([]);
        const tree = random(4);
        for (const b of blocks) {
          c.fillStyle = b.kind === 'park' ? P.park : P.walk; c.beginPath(); c.roundRect(b.x0 - 2, b.y0 - 2, b.x1 - b.x0 + 4, b.y1 - b.y0 + 4, 4); c.fill();
          if (b.kind === 'park') {
            c.fillStyle = P.pond; c.beginPath(); c.ellipse((b.x0 + b.x1) / 2 + (b.c === 3 ? 14 : -14), (b.y0 + b.y1) / 2, 12, 8, 0, 0, 7); if (b.c === 4) c.fill();
            c.fillStyle = P.tree; for (let i = 0; i < 16; i++) { c.beginPath(); c.arc(lerp(b.x0 + 3, b.x1 - 3, tree()), i % 2 ? b.y0 + 3 + tree() * 5 : b.y1 - 3 - tree() * 5, 2.4 + tree() * 1.6, 0, 7); c.fill(); }
            continue;
          }
          for (const h of b.houses) {
            c.fillStyle = P[b.kind][h.tone > 0.5 ? 1 : 0]; c.fillRect(h.x, h.y, h.w, h.h);
            c.fillStyle = isDark ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.4)'; c.fillRect(h.x + 1.4, h.y + 1.4, h.w - 2.8, h.h - 2.8);
          }
        }
      };

      const COLORS = () => (isDark ? { near: '#ff8a5c', middle: '#6fb4ff', far: '#c7cedb', inside: '#8f98a8' } : { near: '#e2431e', middle: '#1c6fd1', far: '#5b6472', inside: '#9aa2ae' });
      const draw = (ctx, w, h) => {
        const k = live.k, C = COLORS(), b = device(), mapHeight = MAP.height * k, hour = minute / 60;
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, mapHeight); ctx.clip();
        ctx.drawImage(map, 0, 0, MAP.width * k, mapHeight);
        const day = clamp(Math.min(hour - 5, 19.5 - hour) / 1.6);
        ctx.fillStyle = `rgba(22,28,66,${(1 - day) * (isDark ? 0.35 : 0.3)})`; ctx.fillRect(0, 0, w, mapHeight);

        // 見えている範囲
        const reach = 130 * k, ex = eye.x * k, ey = eye.y * k, half = Math.acos(0.78);
        const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, reach); g.addColorStop(0, isDark ? 'rgba(255,214,120,.55)' : 'rgba(255,196,60,.62)'); g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.arc(ex, ey, reach, eye.angle - half, eye.angle + half); ctx.fill();

        const dot = (list, color, r) => { ctx.fillStyle = color; ctx.beginPath(); for (const one of list) { ctx.moveTo(one.x * k + r, one.y * k); ctx.arc(one.x * k, one.y * k, r, 0, 7); } ctx.fill(); };
        const groups = [[], [], [], []], waiting = [];
        for (let i = 0; i < b.people; i++) {
          const one = roster[i], heavier = Math.max(one.stage, one.goal);
          (heavier === NEAR ? groups[3] : heavier === MIDDLE ? groups[2] : one.isIndoor ? groups[0] : groups[1]).push(one);
          if (one.stage !== one.goal && one.goal > one.stage) waiting.push(one);
        }
        const size = Math.max(1, k * 1.05);
        ctx.globalAlpha = 0.55; dot(groups[0], day < 0.4 && !isDark ? '#ffe9b0' : C.inside, size * 0.8); ctx.globalAlpha = 1;
        dot(groups[1], day < 0.4 && !isDark ? '#ffffff' : C.far, size);
        dot(groups[2], C.middle, size * 1.35);
        dot(groups[3], isDark ? '#10182a' : '#ffffff', size * 2.5); dot(groups[3], C.near, size * 1.95);
        ctx.strokeStyle = isDark ? '#fff' : '#12203a'; ctx.lineWidth = 1.2; ctx.beginPath();
        for (const one of waiting) { ctx.moveTo(one.x * k + size * 2.9, one.y * k); ctx.arc(one.x * k, one.y * k, size * 2.9, 0, 7); }
        ctx.stroke();

        // 視点
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(eye.angle);
        ctx.fillStyle = isDark ? '#ffe08a' : '#12203a'; ctx.strokeStyle = isDark ? '#10182a' : '#ffffff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-9, -10); ctx.lineTo(-4, 0); ctx.lineTo(-9, 10); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
        if (eye.rest <= 0 && !eye.isHeld && kit.time < 9) kit.text(ctx, 'つかんで動かせます', clamp(ex, 80, w - 80), ey + 26, { size: 13, weight: 700, align: 'center', halo: kit.colors.page });

        // 凡例と人数
        const rows = [['近い', C.near, counts[2]], ['中くらい', C.middle, counts[1]], ['遠い', C.far, counts[0]], ['切り替え中', '', counts[3]]], small = w < 520, lh = small ? 17 : 21, bw = small ? 128 : 168;
        ctx.globalAlpha = 0.93; ctx.fillStyle = kit.colors.page; ctx.beginPath(); ctx.roundRect(8, 8, bw, lh * 4 + 12, 6); ctx.fill(); ctx.globalAlpha = 1;
        rows.forEach(([name, color, n], i) => {
          const y = 14 + lh * (i + 0.5);
          ctx.beginPath(); ctx.arc(20, y, small ? 4 : 5, 0, 7);
          if (color) { ctx.fillStyle = color; ctx.fill(); } else { ctx.strokeStyle = kit.colors.ink; ctx.lineWidth = 1.4; ctx.stroke(); }
          kit.text(ctx, name, 31, y, { size: small ? 12 : 14, weight: 700 });
          kit.text(ctx, `${n.toLocaleString()}人`, bw + 1, y, { size: small ? 12 : 14, weight: 700, align: 'right' });
        });
        ctx.restore();

        // 1日の混み具合
        const top = mapHeight + 8, base = h - 20, X = (m) => 8 + m / DAY * (w - 16);
        ctx.fillStyle = kit.colors.soft; ctx.beginPath(); ctx.moveTo(X(0), base);
        census.forEach((v, i) => ctx.lineTo(X(i * 20), base - v / busiest * (base - top - 2))); ctx.lineTo(X(DAY), base); ctx.fill();
        ctx.fillStyle = kit.colors.hot; ctx.fillRect(X(minute) - 1.5, top - 4, 3, base - top + 4);
        for (const m of [0, 6, 12, 18, 24]) kit.text(ctx, `${m}時`, clamp(X(m * 60), 14, w - 16), h - 9, { size: 12, align: 'center', color: kit.colors.muted });
        kit.text(ctx, '外にいる人', 12, top + 6, { size: 12, color: kit.colors.muted, halo: kit.colors.page });
      };

      refresh();
      return {
        step(dt) {
          frame++;
          minute = wrap(minute + dt * MINUTES_PER_SECOND);
          if (frame % 12 === 0) kit.set('hour', Math.round(minute / 6) / 10);
          const b = device();
          for (let i = 0; i < b.people; i++) if (roster[i].stage !== FAR || roster[i].goal !== FAR || (i + frame) % 10 === 0) evaluate(roster[i], minute, roster[i]);
          if (!eye.isHeld) {
            eye.rest -= dt;
            const [tx, ty] = ROUTE[leg], dx = tx - eye.x, dy = ty - eye.y, d = Math.hypot(dx, dy);
            if (eye.rest <= 0) { if (d < 2) leg = (leg + 1) % ROUTE.length; else { eye.x += dx / d * 20 * dt; eye.y += dy / d * 20 * dt; } }
            eye.turn += dt;
            const target = eye.rest > 0 ? eye.angle : Math.atan2(dy, dx) + Math.sin(eye.turn * 0.7) * 0.5, off = Math.atan2(Math.sin(target - eye.angle), Math.cos(target - eye.angle));
            eye.angle += off * Math.min(1, dt * 2.5);
          }
          if (frame % 10 === 0) assign(false);
          for (let i = 0; i < b.people; i++) { const one = roster[i]; if (one.stage !== one.goal) { one.progress += dt / (Math.max(one.stage, one.goal) === NEAR ? 0.5 : 0.2); if (one.progress >= 1) one.stage = one.goal; } }
          if (frame % 20 === 0) report();
        },
        draw,
        down() { eye.isHeld = true; },
        move(p) {
          const x = clamp(p.x / live.k, 4, MAP.width - 4), y = clamp(p.y / live.k, 4, MAP.height - 4), dx = x - eye.x, dy = y - eye.y;
          if (Math.hypot(dx, dy) > 1.2) { const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - eye.angle), Math.cos(Math.atan2(dy, dx) - eye.angle)); eye.angle += off * 0.25; }
          eye.x = x; eye.y = y;
          if (calm) { assign(true); report(); }
        },
        up() { eye.isHeld = false; eye.rest = 5; },
        resize(w) { live.k = w / MAP.width; paintMap(); },
        recolor() { paintMap(); },
      };
    },
  });
}
