// 上から見た広場。見える・聞こえる、性格の採点、伝わり方、通報、捜索の円は code/City/Reaction と同じ式。
{
  const { clamp, lerp } = DemoKit;
  const W = 72, WALK = 1.3, CALL = 7, SPREAD = 7;
  const KIND = {
    bump: { name: '肩をぶつける', danger: 0.05, crime: 0, sight: 6, hear: 0, lasts: 0.3 },
    threat: { name: '武器を見せる', danger: 0.6, crime: 0.35, sight: 30, hear: 0, lasts: 1 },
    theft: { name: '車を盗む', danger: 0.25, crime: 0.5, sight: 40, hear: 10, lasts: 3 },
    shot: { name: '銃声', danger: 0.95, crime: 0.8, sight: 80, hear: 110, lasts: 1 },
  };
  const REACT = {
    none: ['ふだんどおり', 0], step: ['よける', 1.2], talk: ['言い返す', 3.5], film: ['撮る', 12], confront: ['立ち向かう', 8],
    hands: ['手を上げる', 6], flee: ['逃げる', 9], call: ['通報する', CALL + 1],
  };
  const TONE = { step: '#2f8f9d', talk: '#c9851a', film: '#7a5bd0', confront: '#b3261e', hands: '#8a6d3b', flee: '#e0552b', call: '#1f6fd6' };

  const choose = (kind, distance, clarity, isTarget, isCalled, self) => {
    const k = KIND[kind], near = clamp(1 - distance / 25), nerve = clamp(self.rough), danger = k.danger;
    let best = 'none', top = 0.15;
    const consider = (name, score) => { if (score > top) { top = score; best = name; } };
    if (isTarget) { consider('step', 0.45 * (1 - danger) * (1 - nerve * 0.8)); consider('talk', 0.9 * (1 - danger) * nerve); }
    consider('flee', danger * (0.45 + self.careful * 0.55) * (0.55 + near * 0.45));
    if (distance < 5 && clarity > 0.3) consider('hands', danger * (0.5 + self.careful * 0.6));
    if (k.crime > 0) consider('confront', nerve ** 3 * (1 - danger * 0.6) * (0.3 + near * 0.7) * 0.8);
    const safe = clamp(distance / 15) * (1 - danger * 0.6);
    if (!isCalled) consider('call', k.crime * self.careful * (0.2 + safe * 0.5));
    consider('film', k.crime * self.curious * safe * clarity * 1.2);
    return best;
  };

  DemoKit.mount('city-reaction', {
    label: '広場で出来事を起こすと、人の反応、通報、警察の捜索が広がる図',
    height: (w) => (w < 560 ? w * 1.18 : w * 0.66),
    grab: () => false,
    controls: [
      { id: 'kind', type: 'choice', label: '起こすこと', value: 'theft', options: Object.entries(KIND).map(([key, k]) => [key, k.name]) },
      { id: 'rough', type: 'range', label: '荒っぽい人の割合', min: 0, max: 1, step: 0.05, value: 0.35, format: (v) => `${Math.round(v * 100)}%` },
      { id: 'careful', type: 'range', label: '用心深い人の割合', min: 0, max: 1, step: 0.05, value: 0.5, format: (v) => `${Math.round(v * 100)}%` },
      { id: 'clothes', type: 'button', label: '見られずに着替える' },
    ],
    create(kit) {
      const random = DemoKit.random(21);
      let high = 48, people = [], walls = [], hero, events = [], waves = [], police = null, cars = [], time = 0, message = '', until = 0, told = '', scale = 1, ox = 0, oy = 0, nextId = 1, auto = 2.2, isIdle = true, route = [], calm = 0;

      const inWall = (x, y, r = 0.8) => walls.some((b) => x > b.x - r && x < b.x + b.w + r && y > b.y - r && y < b.y + b.h + r);
      const blocked = (ax, ay, bx, by) => {
        for (const b of walls) {
          let low = 0, top = 1; const d = [bx - ax, by - ay], o = [ax, ay], min = [b.x, b.y], max = [b.x + b.w, b.y + b.h];
          for (let k = 0; k < 2; k++) {
            if (Math.abs(d[k]) < 1e-6) { if (o[k] < min[k] || o[k] > max[k]) { low = 2; break; } continue; }
            const p = (min[k] - o[k]) / d[k], q = (max[k] - o[k]) / d[k];
            low = Math.max(low, Math.min(p, q)); top = Math.min(top, Math.max(p, q));
          }
          if (low < top && low < 1 && top > 0) return true;
        }
        return false;
      };
      const free = () => { for (;;) { const x = 2 + random() * (W - 4), y = 2 + random() * (high - 4); if (!inWall(x, y, 1.2)) return [x, y]; } };
      const nature = (person) => {
        // 山の形にばらつかせる。つまみは街の平均を動かす
        person.rough = clamp(kit.values.rough + person.seed[0] * 0.44); person.careful = clamp(kit.values.careful + person.seed[1] * 0.44); person.curious = clamp(0.45 + person.seed[2] * 0.44);
      };
      const bell = () => (random() + random() + random()) / 1.5 - 1;

      const reset = (w, h) => {
        const tall = h * W / w;
        if (Math.abs(tall - high) > 1 || !people.length) {
          high = tall; events = []; waves = []; police = null; cars = [];
          const m = high > 60;
          walls = m
            ? [{ x: -2, y: -2, w: 24, h: 17 }, { x: 47, y: -2, w: 28, h: 13 }, { x: 14, y: 32, w: 13, h: 9 }, { x: 52, y: 40, w: 22, h: 16 }, { x: -2, y: 66, w: 27, h: 22 }]
            : [{ x: -2, y: -2, w: 21, h: 14 }, { x: 52, y: -2, w: 24, h: 11 }, { x: 17, y: 22, w: 9, h: 8 }, { x: 51, y: 21, w: 9, h: 9 }, { x: -2, y: high - 12, w: 23, h: 15 }];
          people = [];
          for (let i = 0; i < 110; i++) { const [x, y] = free(), [gx, gy] = free(); const p = { x, y, gx, gy, face: random() * 6.28, seed: [bell(), bell(), bell()], paint: Math.floor(random() * 4), react: 'none', delay: 0, t: 0, alarm: 0, known: [], see: 0, id: i, rest: random() * 4 }; nature(p); people.push(p); }
          hero = { x: W * 0.52, y: high * 0.5, gx: W * 0.52, gy: high * 0.5, face: 0, outfit: 0, seenOutfit: null };
        }
        scale = w / W; ox = 0; oy = (h - high * scale) / 2;
      };

      const say = (text, seconds = 5) => { message = text; until = time + seconds; };
      const begin = (person, react, event, alarm, see) => {
        if (person.react === 'call') return;
        Object.assign(person, { react, alarm, event, see, t: 0, delay: (0.2 + random() * 0.5) * (react === 'call' ? 3 : 1), dx: event.x, dy: event.y });
        if (react === 'call') event.callers++;
      };

      const raise = () => {
        const kind = kit.values.kind, k = KIND[kind];
        const event = { id: nextId++, kind, x: hero.x, y: hero.y, time, callers: 0, reported: false, target: null, outfit: hero.outfit };
        if (kind === 'bump' || kind === 'threat') {
          const near = people.filter((p) => p.react === 'none').sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0];
          if (near) { near.x += clamp(hero.x + 1.6 - near.x, -6, 6); near.y += clamp(hero.y - near.y, -6, 6); near.face = Math.PI; event.target = near; }
        }
        events.push(event);
        if (k.hear > 0) waves.push({ x: hero.x, y: hero.y, r: 0, max: Math.min(k.hear, 90), sound: true });
        say({ bump: '肩がぶつかりました。された人だけが、性格に合わせて反応します。', threat: '武器を見せました。目の前の人は手を上げます。撃つ必要はありません。', theft: '車を盗みました。見えていた人だけが、誰がやったかを知っています。', shot: '銃声です。壁の向こうの人も気づきますが、誰が撃ったかは見えていません。' }[kind], 5);
      };

      const step = (dt) => {
        time += dt;
        const gap = Math.hypot(hero.gx - hero.x, hero.gy - hero.y);
        if (gap > 0.3) { hero.face = Math.atan2(hero.gy - hero.y, hero.gx - hero.x); const s = Math.min(gap, 7 * dt); const nx = hero.x + Math.cos(hero.face) * s, ny = hero.y + Math.sin(hero.face) * s; if (!inWall(nx, hero.y)) hero.x = nx; if (!inWall(hero.x, ny)) hero.y = ny; }

        // 見える・聞こえるの判定。1回に調べる数には上限がある
        let rays = 24;
        for (const event of events) {
          const k = KIND[event.kind];
          if (time - event.time > k.lasts) continue;
          for (const p of people) {
            if (rays <= 0) break;
            if (p.known.includes(event.id)) continue;
            const d = Math.hypot(event.x - p.x, event.y - p.y), facing = d < 0.5 ? 1 : ((event.x - p.x) * Math.cos(p.face) + (event.y - p.y) * Math.sin(p.face)) / d;
            const f = clamp((facing + 0.25) / 0.6), angle = f * f * (3 - 2 * f);
            let see = d < k.sight ? angle * Math.sqrt(1 - d / k.sight) : 0;
            const loud = k.hear ? clamp(1 - d / k.hear) : 0;
            if (see < 0.05 && loud <= 0) continue;
            rays--;
            const wall = blocked(p.x, p.y, event.x, event.y), heard = k.hear ? clamp(1 - d * (wall ? 1.8 : 1) / k.hear) : 0;
            if (wall) see = 0;
            if (see < 0.05 && heard <= 0) continue;
            p.known.push(event.id); if (p.known.length > 4) p.known.shift();
            const alarm = k.danger * lerp(0.5, 1, Math.max(see, heard));
            if (p.react !== 'none' && p.alarm > alarm) continue;
            begin(p, choose(event.kind, d, see, event.target === p, event.reported || event.callers >= 2, p), event, alarm, see);
          }
        }
        events = events.filter((event) => time - event.time < 25 || event.callers > 0);

        for (const p of people) {
          p.alarm *= Math.exp(-dt * 0.1155); if (p.alarm < 0.02) p.alarm = 0;
          if (p.react === 'none') walk(p, dt);
          else if (p.delay > 0) p.delay -= dt;
          else {
            p.t += dt;
            if (p.react === 'flee') { run(p, dt); if (p.t < 0.5) infect(p); }
            else if (p.react === 'call' && p.t < 2) run(p, dt * 0.35);
            else p.face = Math.atan2(p.dy - p.y, p.dx - p.x);
            if (p.react === 'confront') { const d = Math.hypot(hero.x - p.x, hero.y - p.y); if (d > 2 && d < 26) { p.face = Math.atan2(hero.y - p.y, hero.x - p.x); move(p, Math.cos(p.face) * 2.6 * dt, Math.sin(p.face) * 2.6 * dt); } }
            if (p.react === 'call' && p.t >= CALL) finish(p);
            else if (p.t >= REACT[p.react][1]) after(p);
          }
        }
        for (const wave of waves) wave.r += dt * 60;
        waves = waves.filter((wave) => wave.r < wave.max);
        if (police) stepPolice(dt);
        if (isIdle) play(dt);
      };

      // 触られるまでは、ひとりで一通りを見せる。盗む、離れて隠れる、捜索が終わるのを待つ、真ん中へ戻る
      const clear = (ax, ay, bx, by) => !blocked(ax, ay, bx, by) && !blocked(ax + 0.9, ay + 0.9, bx + 0.9, by + 0.9) && !blocked(ax - 0.9, ay - 0.9, bx - 0.9, by - 0.9);
      const hide = () => {
        let best = null, short = 1e9; const spots = Array.from({ length: 90 }, free);
        for (const via of spots) {
          if (!clear(hero.x, hero.y, ...via)) continue;
          for (const spot of spots) { if (!blocked(hero.x, hero.y, ...spot) || !clear(...via, ...spot)) continue; const d = Math.hypot(via[0] - hero.x, via[1] - hero.y) + Math.hypot(spot[0] - via[0], spot[1] - via[1]) - Math.hypot(spot[0] - hero.x, spot[1] - hero.y) * 0.8; if (d < short) { short = d; best = [via, spot]; } }
        }
        return best || [];
      };
      const play = (dt) => {
        auto -= dt;
        if (auto < 0 && auto > -1) { auto = -5; raise(); route = hide(); calm = 0; }
        if (auto < -1) {
          if (route.length && Math.hypot(hero.gx - hero.x, hero.gy - hero.y) < 0.5 && time > 5) [hero.gx, hero.gy] = route.shift();
          const isThere = route.length === 0 && Math.hypot(hero.gx - hero.x, hero.gy - hero.y) < 0.5;
          if (police && police.phase === 'search' && police.outfit === hero.outfit && isThere) changeClothes(); // 陰で着替える
          calm = police || people.some((p) => p.react !== 'none') ? 0 : calm + dt;
          if (calm > 4) { hero.x = hero.gx = W * 0.52; hero.y = hero.gy = high * 0.5; auto = 1.5; }
        }
      };

      const move = (p, dx, dy) => { if (!inWall(p.x + dx, p.y)) p.x = clamp(p.x + dx, -4, W + 4); if (!inWall(p.x, p.y + dy)) p.y = clamp(p.y + dy, -4, high + 4); };
      const walk = (p, dt) => {
        if (p.rest > 0) { p.rest -= dt; return; }
        const dx = p.gx - p.x, dy = p.gy - p.y, d = Math.hypot(dx, dy);
        if (d < 1 || p.stuck > 1.5) { [p.gx, p.gy] = free(); p.rest = random() * 5; p.stuck = 0; return; }
        p.face += clamp(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.face), Math.cos(Math.atan2(dy, dx) - p.face)), -4 * dt, 4 * dt);
        const x = p.x, y = p.y; move(p, Math.cos(p.face) * WALK * dt, Math.sin(p.face) * WALK * dt);
        p.stuck = Math.hypot(p.x - x, p.y - y) < WALK * dt * 0.4 ? (p.stuck || 0) + dt : 0;
      };
      const run = (p, dt) => {
        const away = Math.atan2(p.y - p.dy, p.x - p.dx) + p.seed[2] * 0.6; p.face = away;
        const x = p.x, y = p.y; move(p, Math.cos(away) * 4.6 * dt, Math.sin(away) * 4.6 * dt);
        if (Math.hypot(p.x - x, p.y - y) < dt) move(p, -Math.sin(away) * 4 * dt, Math.cos(away) * 4 * dt);
      };
      const infect = (p) => {
        const passed = p.alarm * 0.7; if (passed < 0.2) return;
        for (const q of people) {
          if (q === p || q.known.includes(p.event.id) || q.alarm >= passed || q.react === 'call' || Math.hypot(q.x - p.x, q.y - p.y) > SPREAD) continue;
          q.known.push(p.event.id);
          const scared = passed * (0.6 + q.careful) > 0.18 + q.rough * 0.3;
          if (q.react === 'none' && scared) { begin(q, 'flee', p.event, passed, 0); q.delay = 0.25 + random() * 0.55; } else q.alarm = passed;
        }
      };
      const finish = (p) => {
        const event = p.event; event.callers--; p.react = 'none'; p.t = 0;
        if (event.reported) return;
        event.reported = true;
        const crime = KIND[event.kind].crime; if (crime < 0.3) return;
        const knows = p.see > 0.35;
        if (!police) { police = { phase: 'coming', arrive: 5, x: event.x, y: event.y, since: 0, left: 26, heat: 0, outfit: null, notice: 0 }; cars = [{ x: -8, y: high * 0.56, a: 0 }, { x: W + 8, y: high * 0.44, a: Math.PI }]; }
        police.heat += crime; if (knows) police.outfit = event.outfit;
        police.left = Math.max(police.left, 18 + police.heat * 10);
        say(knows ? '通報がつながりました。警察に、服の色と場所が伝わりました。' : '通報がつながりました。ただし、この人は犯人を見ていません。', 6);
      };
      const after = (p) => {
        const event = p.event, k = KIND[event.kind], was = p.react; p.t = 0;
        if (was === 'flee' && !event.reported && event.callers < 2 && p.see > 0.1 && k.crime * (0.5 + p.careful) > 0.45) { p.react = 'call'; p.delay = 0.5; event.callers++; }
        else { p.react = 'none'; [p.gx, p.gy] = free(); p.rest = random() * 2; }
      };
      const radius = () => Math.min(5 + police.since * 1.5, 14 + police.heat * 14);
      const stepPolice = (dt) => {
        police.since += dt;
        if (police.phase === 'coming') { police.arrive -= dt; if (police.arrive <= 0) { police.phase = 'search'; police.since = 0; say('警察が着きました。捜すのは、通報された場所からです。今いる場所は知りません。', 6); } }
        cars.forEach((car, i) => {
          const r = police.phase === 'coming' ? 3 : radius() * 0.72, turn = time * 0.35 + i * Math.PI;
          let tx = police.x + Math.cos(turn) * r, ty = police.y + Math.sin(turn) * r;
          if (police.phase === 'chase') { tx = hero.x; ty = hero.y; }
          if (police.phase === 'leave') { tx = i ? W + 14 : -14; ty = high / 2; }
          const d = Math.hypot(tx - car.x, ty - car.y); if (d > (police.phase === 'chase' ? 4 : 0.5)) { car.a = Math.atan2(ty - car.y, tx - car.x); const s = Math.min(d, 9 * dt), nx = car.x + Math.cos(car.a) * s, ny = car.y + Math.sin(car.a) * s, x = car.x, y = car.y; if (!inWall(nx, car.y, 1.6)) car.x = nx; if (!inWall(car.x, ny, 1.6)) car.y = ny; if (Math.hypot(car.x - x, car.y - y) < s * 0.5) { const side = i ? 1 : -1; if (!inWall(car.x - Math.sin(car.a) * s * side, car.y + Math.cos(car.a) * s * side, 1.6)) { car.x -= Math.sin(car.a) * s * side; car.y += Math.cos(car.a) * s * side; } } }
        });
        if (police.phase === 'leave') { if (cars.every((car) => car.x < -8 || car.x > W + 8)) { police = null; cars = []; } return; }
        if (police.phase === 'coming') return;
        const eye = cars.reduce((best, car) => { const d = Math.hypot(car.x - hero.x, car.y - hero.y), see = d < 26 && !blocked(car.x, car.y, hero.x, hero.y) ? Math.sqrt(1 - d / 26) : 0; return Math.max(best, see); }, 0);
        const match = police.outfit === null ? 0.3 : police.outfit === hero.outfit ? 1 : 0.2;
        if (police.phase === 'search') {
          police.notice = clamp(police.notice + (eye > 0 && match >= 0.35 ? 0.9 * eye * match * match : -0.25) * dt);
          police.left -= dt;
          if (police.notice >= 1) { police.phase = 'chase'; say('見つかりました。服の色が、証言と合っていたためです。', 5); }
          else if (police.left <= 0) { police.phase = 'leave'; say('見つからないまま時間が過ぎ、警察は引き上げました。', 6); }
        } else if (police.phase === 'chase') {
          if (eye > 0.1) { police.x = hero.x; police.y = hero.y; police.since = 0; police.outfit = hero.outfit; police.left = 20; }
          else if (police.since > 2.5) { police.phase = 'search'; police.notice = 0; say('見失いました。最後に見た場所から、円を広げて捜します。', 5); }
        }
      };

      kit.on('kind', () => { isIdle = false; raise(); });
      kit.on('rough', () => people.forEach(nature)); kit.on('careful', () => people.forEach(nature));
      const changeClothes = () => {
        const watched = police && police.phase === 'chase';
        hero.outfit = (hero.outfit + 1) % 3;
        if (watched) police.outfit = hero.outfit;
        say(watched ? '着替えましたが、見られています。新しい服の色が、すぐ伝わりました。' : police && police.outfit !== null ? '着替えました。証言の服と違うので、警察は目の前でも気づきません。' : '着替えました。', 6);
      };
      kit.on('clothes', () => { isIdle = false; changeClothes(); });

      const at = (p) => [(p.x - ox) / scale, (p.y - oy) / scale];
      const report = () => {
        const counts = {}; for (const p of people) if (p.react !== 'none' && p.delay <= 0) counts[p.react] = (counts[p.react] || 0) + 1;
        const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([key, n]) => `${REACT[key][0]} ${n}人`).join('、');
        const text = time < until ? message : list ? `今の反応: ${list}` : police ? { coming: '警察が、通報された場所へ向かっています。', search: '警察は、最後に見た場所から円を広げて捜しています。', chase: '追われています。建物の陰に入ると、見失います。', leave: '警察は引き上げました。' }[police.phase] : '広場は落ち着いています。広場を触ると移動し、ボタンで出来事を起こします。';
        if (text !== told) { told = text; kit.status(text); }
      };

      reset(kit.width || 700, kit.height || 460);
      for (let i = 0; i < 60; i++) people.forEach((p) => walk(p, 0.1));
      const outfits = () => ['#e8b923', '#2b9a8f', '#d9669b'];
      return {
        resize: reset,
        down(p) {
          const [x, y] = at(p); isIdle = false;
          const caller = people.find((q) => q.react === 'call' && Math.hypot(q.x - x, q.y - y) < 3);
          if (caller) { caller.event.callers--; caller.react = 'hands'; caller.t = 0; caller.delay = 0; caller.dx = hero.x; caller.dy = hero.y; say('電話を止めました。この人からの通報は届きません。', 5); return; }
          hero.gx = clamp(x, 1, W - 1); hero.gy = clamp(y, 1, high - 1);
        },
        step(dt) { step(dt); report(); },
        draw(ctx, w, h) {
          const c = kit.colors, small = w < 560, size = small ? 1.55 : 1.15; // 狭い画面では、人を大きく描く
          ctx.fillStyle = c.panel; ctx.fillRect(0, 0, w, h);
          ctx.save(); ctx.translate(ox, oy); ctx.scale(scale, scale);
          // 石畳
          ctx.strokeStyle = c.line; ctx.globalAlpha = 0.45; ctx.lineWidth = 0.1; ctx.beginPath();
          for (let x = 0; x <= W; x += 4) { ctx.moveTo(x, 0); ctx.lineTo(x, high); } for (let y = 0; y <= high; y += 4) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); ctx.globalAlpha = 1;
          for (const wave of waves) { ctx.strokeStyle = TONE.flee; ctx.globalAlpha = 0.6 * (1 - wave.r / wave.max); ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(wave.x, wave.y, wave.r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
          if (police && police.phase !== 'leave') {
            const r = police.phase === 'coming' ? 4 : radius();
            ctx.fillStyle = TONE.call; ctx.globalAlpha = 0.13; ctx.beginPath(); ctx.arc(police.x, police.y, r, 0, 7); ctx.fill();
            ctx.globalAlpha = 0.9; ctx.strokeStyle = TONE.call; ctx.lineWidth = 0.35; ctx.setLineDash([1.6, 1.1]); ctx.lineDashOffset = -time * 2; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
          }
          for (const b of walls) {
            ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.roundRect(b.x + 0.7, b.y + 0.9, b.w, b.h, 0.8); ctx.fill();
            ctx.fillStyle = c.stone; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 0.8); ctx.fill(); ctx.stroke();
            ctx.globalAlpha = 0.35; ctx.fillStyle = c.page; ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 0.5); ctx.fill(); ctx.globalAlpha = 1;
          }
          const paints = [c.cloth, c.metal, c.muted, c.wood];
          for (const p of people) {
            const active = p.react !== 'none' && p.delay <= 0, tone = active ? TONE[p.react] : paints[p.paint];
            ctx.save(); ctx.translate(p.x, p.y);
            if (active) { ctx.fillStyle = tone; ctx.globalAlpha = 0.28; ctx.beginPath(); ctx.arc(0, 0, size * 1.45, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
            ctx.rotate(p.face);
            ctx.fillStyle = tone; ctx.strokeStyle = c.page; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.5, size * 0.85, 0, 0, 7); ctx.fill(); ctx.stroke();
            ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(size * 0.12, 0, size * 0.42, 0, 7); ctx.fill();
            ctx.restore();
            if (p.react === 'call' && p.delay <= 0) {
              ctx.strokeStyle = c.page; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.arc(p.x, p.y, size * 1.9, 0, 7); ctx.stroke();
              ctx.strokeStyle = TONE.call; ctx.beginPath(); ctx.arc(p.x, p.y, size * 1.9, -1.571, -1.571 + clamp(p.t / CALL) * 6.283); ctx.stroke();
            }
          }
          for (const car of cars) {
            ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(car.a); const k = small ? 1.3 : 1.05; ctx.scale(k, k);
            ctx.fillStyle = '#fff'; ctx.strokeStyle = '#16202e'; ctx.lineWidth = 0.2; ctx.beginPath(); ctx.roundRect(-2.2, -1, 4.4, 2, 0.5); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#16202e'; ctx.fillRect(-2.1, -0.95, 1.2, 1.9); ctx.fillRect(0.9, -0.95, 1.2, 1.9);
            const on = Math.sin(time * 13) > 0; ctx.fillStyle = on ? '#ff4a36' : '#3d7dff'; ctx.fillRect(-0.35, -0.8, 0.7, 0.8); ctx.fillStyle = on ? '#3d7dff' : '#ff4a36'; ctx.fillRect(-0.35, 0, 0.7, 0.8);
            ctx.restore();
          }
          // 主人公
          ctx.save(); ctx.translate(hero.x, hero.y); ctx.fillStyle = c.page; ctx.strokeStyle = c.ink; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.arc(0, 0, size * 1.75, 0, 7); ctx.fill(); ctx.stroke();
          ctx.rotate(hero.face); ctx.fillStyle = outfits()[hero.outfit]; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.75, size * 1.2, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(size * 0.15, 0, size * 0.6, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
          ctx.restore();

          const X = (x) => ox + x * scale, Y = (y) => oy + y * scale, font = small ? 12 : 13;
          const label = (text, x, y, color = c.ink) => kit.text(ctx, text, clamp(x, 46, w - 46), y, { size: font, weight: 700, align: 'center', color, halo: c.page });
          label('自分', X(hero.x), Y(hero.y) + size * 1.75 * scale + 15);
          const shown = new Set();
          for (const p of people) if (p.react === 'call' && p.delay <= 0 && !shown.has('call')) { shown.add('call'); label('通報中（触ると止まる）', clamp(X(p.x), 84, w - 84), Y(p.y) - size * 2.4 * scale); }
          for (const p of people) if (p.react !== 'none' && p.react !== 'call' && p.delay <= 0 && !shown.has(p.react) && p.x > 3 && p.x < W - 3 && !(X(p.x) > w - 130 && Y(p.y) < 78) && p.y > 6 && p.y < high - 2) { shown.add(p.react); label(REACT[p.react][0], X(p.x), Y(p.y) - size * 1.7 * scale); }
          if (police && police.phase !== 'leave') {
            const text = { coming: `到着まで ${Math.ceil(Math.max(0, police.arrive))}秒`, search: '捜している範囲', chase: '追われている' }[police.phase];
            label(text, X(police.x), clamp(Y(police.y - (police.phase === 'coming' ? 4 : radius())) - 7, 18, h - 10));
            if (police.phase === 'search' && police.notice > 0.02) { const bx = X(hero.x) - 26, by = Y(hero.y) - size * 1.75 * scale - 16; ctx.fillStyle = c.page; ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.fillRect(bx, by, 52, 8); ctx.strokeRect(bx, by, 52, 8); ctx.fillStyle = TONE.confront; ctx.fillRect(bx + 1, by + 1, 50 * police.notice, 6); label('気づかれかけている', X(hero.x), by - 6); }
          }
        },
      };
    },
  });
}
