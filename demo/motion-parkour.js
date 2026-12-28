// 障害物の高さ・奥行きと、走る速さから動きが選ばれ、人が越える図。
// 選び方は TraversalChooser.cs、通る点は TraversalPlanner.cs と同じ式。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure;
  const BODY = { height: 1.6, leg: 0.82, arm: 0.56 }, RADIUS = 0.25, STEP = 0.35, GAP = 0.05;
  const STANDING = BODY.height * 0.82 + BODY.arm, GRAB = STANDING + 0.75;
  const NAME = { StepOver: 'またぐ', Vault: '手をついて飛び越す', Mantle: 'よじ登る', Hang: '跳んでぶら下がる', Duck: 'くぐる', Slide: '滑り込む' };
  const TIMING = {
    StepOver: [0.14, 0.22, 0.42], Vault: [0.20, 0.34, 0.62], Mantle: [0.25, 0.75, 1.0],
    Hang: [0.35, 0.6, 0.6], Slide: [0.15, 0.45, 0.75], Duck: [0.25, 0.7, 1.1],
  };
  const m = (v) => `${v.toFixed(2)}m`;

  // ---- 選ぶ
  function choose({ kind, height, depth, speed }) {
    if (kind === 'beam') {
      const gap = height / BODY.height;
      if (gap >= 1) return { why: `空きが ${m(height)} あり、立ったまま通れます。`, pass: true, title: 'そのまま歩く' };
      if (gap >= 0.35 && speed >= 5) return { action: 'Slide', why: `空きは ${m(height)}。秒速5m以上で走っているので、滑り込みます。` };
      if (gap >= 0.6) return { action: 'Duck', why: `空きは ${m(height)} で、身長の6割より高いので、しゃがんで通ります。` };
      return { title: '通れない', why: gap >= 0.35 ? `空きが ${m(height)} しかありません。秒速5m以上なら滑り込めます。` : `空きが ${m(height)} では、滑り込んでも通れません。` };
    }
    if (height <= STEP) return { why: `高さ ${m(height)} は歩いて上がれる段差（0.35mまで）です。`, pass: true, title: 'そのまま歩く' };
    let reason;
    if (height <= BODY.leg * 0.85 && depth <= 0.6) return { action: 'StepOver', why: `高さ ${m(height)} は脚の長さの85%（0.70m）まで、奥行きは0.6mまでなので、またぎます。` };
    if (height > BODY.height * 0.85) reason = `高さ ${m(height)} は、飛び越せる 1.36m を超えています。`;
    else if (depth > 1.3) reason = `奥行き ${m(depth)} は、飛び越せる 1.3m を超えています。`;
    else if (speed < 2.5) reason = `秒速 ${speed.toFixed(1)}m では、飛び越す勢いが足りません（2.5m以上）。`;
    else return { action: 'Vault', why: `高さは 1.36m まで、奥行きは 1.3m まで、速さは秒速2.5m以上。3つとも合うので、止まらずに越えます。` };
    if (height <= STANDING) {
      return depth >= BODY.leg * 0.35
        ? { action: 'Mantle', why: `${reason}手は届く（1.87mまで）ので、上に乗ります。` }
        : { title: '越えられない', why: `${reason}上に立てる奥行き（0.29m）もありません。` };
    }
    if (height <= GRAB) return { action: 'Hang', why: `立ったままでは届かず、跳べば届く高さ（2.62mまで）です。縁にぶら下がり、もう一度押すと登ります。` };
    return { title: '越えられない', why: `高さ ${m(height)} は、跳んでも手が届きません。浅い角度で走り込めば、壁走りになります。` };
  }

  // ---- 通る点を並べ、3次の曲線でつなぐ
  function plan(action, body, v, { height, depth }) {
    const key = (t, x, y) => ({ t, x, y });
    let [contact, top, end] = TIMING[action];
    const distance = -body.x - RADIUS, natural = Math.max(distance, 0) / Math.max(v, 1);
    const shifted = contact * clamp(natural / contact, 0.7, 1.8), delay = shifted - contact;
    contact += delay; top += delay; end += delay;
    const before = -(RADIUS + GAP), keys = [key(0, body.x, body.y)];
    let endVelocity = { x: 0, y: 0 };
    if (action === 'StepOver' || action === 'Vault') {
      const clear = action === 'Vault' ? 0.12 : 0.05, pace = Math.max(v, 2.5), exit = RADIUS * 1.5;
      top = contact + clamp((depth + RADIUS + GAP) / pace, 0.08, 0.45); end = top + clamp(exit / pace, 0.06, 0.2);
      keys.push(key(contact, before, height + clear / 2), key(top, depth, height + clear), key(end, depth + exit, height));
      endVelocity = { x: v * 0.9, y: -1.5 };
    } else if (action === 'Mantle') {
      keys.push(key(contact, before, 0.1), key(top, before, height + 0.02), key(end, RADIUS + GAP, height));
    } else if (action === 'Hang') {
      keys.push(key(contact, before, height - BODY.height * 0.95), key(end, before, height - STANDING));
    } else {
      const goal = depth + RADIUS * 2;
      keys.push(key(contact, lerp(body.x, goal, 0.3), 0), key(Math.max(end, contact + (goal - body.x) / Math.max(v, 1.4) * 0.7), goal, 0));
      endVelocity = { x: v * 0.9, y: 0 };
    }
    return { action, keys, contact, top, start: { x: v, y: 0 }, end: endVelocity, duration: keys[keys.length - 1].t };
  }
  function at(p, time) {
    const k = p.keys; let i = 0;
    while (i < k.length - 2 && k[i + 1].t <= time) i++;
    const a = k[i], b = k[i + 1], seconds = b.t - a.t, t = clamp((time - a.t) / seconds), t2 = t * t, t3 = t2 * t;
    const slope = (n, axis) => (k[n + 1][axis] - k[n][axis]) / Math.max(k[n + 1].t - k[n].t, 1e-4);
    const velocity = (n, axis) => {
      if (n === 0) return p.start[axis];
      if (n === k.length - 1) return p.end[axis];
      const l = slope(n - 1, axis), r = slope(n, axis); return l * r > 0 ? 2 * l * r / (l + r) : 0;
    };
    const one = (axis) => a[axis] * (2 * t3 - 3 * t2 + 1) + velocity(i, axis) * seconds * (t3 - 2 * t2 + t) + b[axis] * (3 * t2 - 2 * t3) + velocity(i + 1, axis) * seconds * (t3 - t2);
    return { x: one('x'), y: one('y') };
  }

  // ---- 姿勢。すべて体の足元からの位置（m）。y は上が正
  const chain = (hip, lean, upper, lower) => {
    const s = { x: hip.x + Math.sin(lean) * 0.395, y: hip.y + Math.cos(lean) * 0.395 };
    return { x: s.x + Math.sin(upper) * 0.25 + Math.sin(lower) * 0.23, y: s.y - Math.cos(upper) * 0.25 - Math.cos(lower) * 0.23 };
  };
  const make = (hipX, hipY, lean, head, near, far, nearHand, farHand, hair) => ({ hip: { x: hipX, y: hipY }, lean, head, near, far, nearHand, farHand, hair });
  const foot = (x, y, angle = 0) => ({ x, y, angle });
  function running(phase, v) {
    const run = clamp((v - 1.6) / 3.9), g = F.gait(phase, { stride: lerp(0.55, 0.98, run), lift: lerp(0.13, 0.34, run), stance: lerp(0.6, 0.36, run) });
    const hip = { x: 0, y: F.hipHeight - lerp(0.03, 0.09, run) }, lean = lerp(0.04, 0.2, run);
    const hand = (q) => { const a = -q.x * 1.2; return chain(hip, lean, a, a + lerp(0.3, 1.4, run)); };
    return make(0, hip.y, lean, 0.03, foot(g.near.x, 0.08 + g.near.y, g.near.angle), foot(g.far.x, 0.08 + g.far.y, g.far.angle), hand(g.near), hand(g.far), lerp(0.3, 1.1, run));
  }
  const standing = (look) => make(0, F.hipHeight - 0.01, -0.02, look, foot(-0.06, 0.08), foot(0.08, 0.08), chain({ x: 0, y: 0.85 }, 0, -0.05, 0.2), chain({ x: 0, y: 0.85 }, 0, 0.1, 0.35), 0.25);
  const falling = () => make(0, 0.86, 0.12, 0.05, foot(-0.12, 0.2, 0.5), foot(0.2, 0.16, 0.2), chain({ x: 0, y: 0.86 }, 0.1, 1.5, 1.9), chain({ x: 0, y: 0.86 }, 0.1, -1.2, -0.7), 0.9);

  function acting(p, time, body, { height, depth }) {
    const edge = { x: 0.06 - body.x, y: height + 0.03 - body.y }, t = time;
    const until = (a, b) => clamp((t - a) / Math.max(b - a, 1e-3)), soft = (u) => u * u * (3 - 2 * u);
    switch (p.action) {
      case 'StepOver': {
        const u = until(0, p.duration), lead = Math.sin(Math.PI * clamp(u * 1.1)), trail = Math.sin(Math.PI * clamp(u * 1.35 - 0.35));
        return make(0, 0.8, 0.16, 0.05, foot(lerp(-0.1, 0.46, soft(clamp(u * 1.4))), 0.1 + lead * 0.16, -0.1), foot(lerp(-0.42, 0.05, u), 0.12 + trail * 0.26, 0.7 - u * 0.7), chain({ x: 0, y: 0.8 }, 0.16, -0.7, 0.4), chain({ x: 0, y: 0.8 }, 0.16, 0.7, 1.7), 0.8);
      }
      case 'Vault': {
        const over = until(p.contact * 0.6, p.top), out = until(p.top, p.duration), hipY = lerp(lerp(0.78, 0.5, soft(over)), 0.76, soft(out));
        const lean = lerp(lerp(0.25, 0.85, soft(over)), 0.25, soft(out));
        const pose = make(0, hipY, lean, 0.12, foot(lerp(-0.2, 0.36, soft(over)), lerp(0.12, 0.2, over) - out * 0.08, 0.1), foot(lerp(-0.45, 0.16, soft(over)), lerp(0.2, 0.3, over) - out * 0.12, 0.35), chain({ x: 0, y: hipY }, lean, 0.9, 1.4), chain({ x: 0, y: hipY }, lean, -0.9, -0.4), 1.15);
        const reach = depth > 0.7 ? { x: edge.x + depth * 0.35 } : edge;
        if (t > p.contact * 0.55 && t < p.top + 0.03) { pose.nearHand = { x: reach.x, y: edge.y }; pose.lock = true; }
        return pose;
      }
      case 'Mantle': {
        const pull = until(p.contact, p.top), over = until(p.top, p.duration), left = height - body.y;
        const hipY = lerp(lerp(0.84, 0.62, soft(pull)), 0.8, soft(over)), lean = lerp(lerp(0.06, 0.62, soft(pull)), 0.12, soft(over));
        const near = over > 0 ? foot(lerp(0.3, 0.1, over), 0.09, 0) : foot(lerp(0.02, 0.24, pull), lerp(0.1, 0.3, soft(pull)), lerp(0, -0.9, Math.sin(pull * 3.14)));
        const far = foot(lerp(-0.05, over > 0 ? -0.08 : 0.06, pull), 0.09 + 0.12 * Math.sin(pull * 6), over > 0 ? 0 : -0.5 * pull);
        const pose = make(0, hipY, lean, lerp(-0.25, 0.1, pull), near, far, null, null, 0.3);
        const hand = left > -0.05 || over < 0.4 ? edge : chain(pose.hip, lean, 0.4, 0.9);
        pose.nearHand = { ...hand }; pose.farHand = { x: hand.x + 0.04, y: hand.y }; pose.lock = over < 0.4;
        return pose;
      }
      case 'Hang': {
        const u = until(p.contact * 0.7, p.duration), swing = Math.sin(t * 5) * 0.05;
        return { ...make(-0.04, 0.8, -0.06, -0.3, foot(-0.12 + swing, 0.02 + 0.1 * (1 - u), 0.7), foot(0.02 + swing, 0.08 + 0.1 * (1 - u), 0.6), { ...edge }, { x: edge.x + 0.05, y: edge.y }, 0.3), lock: true };
      }
      case 'Slide': {
        const u = Math.min(until(0, p.contact), 1 - until(p.duration - 0.16, p.duration)), hipY = lerp(0.78, 0.2, soft(u)), lean = lerp(0.15, -1.02, soft(u));
        return make(0, hipY, lean, lerp(0, -0.42, u), foot(lerp(0.2, 0.68, u), lerp(0.1, 0.13, u), -0.5 * u), foot(lerp(-0.2, 0.36, u), 0.1, -0.15 * u), chain({ x: 0, y: hipY }, lean, -1.1, -0.6), chain({ x: 0, y: hipY }, lean, 0.7, 1.5), 1.3);
      }
      default: { // Duck
        const room = clamp((height - 0.96) / 0.64), u = Math.min(until(0, p.contact), 1 - until(p.duration - 0.2, p.duration)), g = F.gait((t * 1.5) % 1, { stride: 0.5, lift: 0.1, stance: 0.6 });
        const hipY = lerp(0.8, lerp(0.5, 0.66, room), soft(u)), lean = lerp(0.1, lerp(1.12, 0.75, room), soft(u));
        return make(-0.12 * u, hipY, lean, 0.25 * u, foot(g.near.x, 0.08 + g.near.y, g.near.angle), foot(g.far.x, 0.08 + g.far.y, g.far.angle), chain({ x: 0, y: hipY }, lean, 0.2, 0.9), chain({ x: 0, y: hipY }, lean, 0.6, 1.3), 0.5);
      }
    }
  }
  const mixPoint = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: lerp(a.angle || 0, b.angle || 0, t) });
  const mixPose = (a, b, t) => ({
    hip: mixPoint(a.hip, b.hip, t), lean: lerp(a.lean, b.lean, t), head: lerp(a.head, b.head, t), hair: lerp(a.hair, b.hair, t),
    near: mixPoint(a.near, b.near, t), far: mixPoint(a.far, b.far, t), nearHand: mixPoint(a.nearHand, b.nearHand, t), farHand: mixPoint(a.farHand, b.farHand, t),
  });

  DemoKit.mount('motion-parkour', {
    label: '障害物の高さと奥行き、走る速さを変えると、越え方が変わる図',
    height: (w) => clamp(w * 0.5, 350, 480),
    controls: [
      { id: 'kind', type: 'choice', label: '障害物', options: [['wall', '塀と段'], ['beam', '頭上の梁']], value: 'wall' },
      { id: 'height', type: 'range', label: '高さ（梁は下の空き）', min: 0.2, max: 3, step: 0.05, value: 0.95, format: m },
      { id: 'depth', type: 'range', label: '奥行き', min: 0.1, max: 3, step: 0.05, value: 0.4, format: m },
      { id: 'speed', type: 'range', label: '走る速さ', min: 1, max: 7, step: 0.1, value: 5, format: (v) => `秒速${v.toFixed(1)}m` },
    ],
    create(kit) {
      const scale = (w, h) => (Math.max(h, 200) - 34) / 3.75;
      let body, mode, active, clock, phase, choice, from, blend, current, vertical, wait, lastStep = 0;
      const enter = (next) => { mode = next; from = current; blend = 0; clock = 0; };
      const restart = () => {
        const v = kit.values; choice = choose(v);
        body = { x: -(kit.width * (kit.width > 640 ? 0.42 : 0.44)) / scale(kit.width, kit.height) - 0.2, y: 0 }; mode = 'run'; active = null; clock = 0; phase = 0.1; from = null; blend = 1; vertical = 0; wait = 0;
        current = running(phase, v.speed);
        kit.status(`${choice.action ? NAME[choice.action] : choice.title}。${choice.why}`);
      };
      const ground = (x) => (kit.values.kind === 'wall' && x > -0.12 && x < kit.values.depth + 0.12 ? kit.values.height : 0);

      const step = (dt) => {
        lastStep = performance.now();
        const v = kit.values, speed = v.speed; clock += dt; blend = Math.min(1, blend + dt / 0.12);
        let target;
        if (mode === 'run') {
          phase = (phase + dt * (speed < 3 ? speed / 1.75 : 1.05 + speed * 0.09)) % 1;
          body.x += speed * dt;
          if (body.x < 0 && choice.action) {
            const contact = TIMING[choice.action][0];
            if (-body.x <= RADIUS + Math.max(speed, 1) * contact * 1.8 && -body.x > 0.05) { active = plan(choice.action, body, speed, v); enter('act'); }
          } else if (body.x < 0 && !choice.pass && -body.x <= RADIUS + GAP + 0.06) { enter('blocked'); }
          if (mode === 'run') {
            const floor = ground(body.x);
            if (floor < body.y - 0.36) { vertical = 0; enter('air'); } else body.y += (floor - body.y) * Math.min(1, dt * 16);
          }
          target = running(phase, speed);
        }
        if (mode === 'act') {
          const p = at(active, clock); body.x = p.x; body.y = p.y; target = acting(active, clock, body, v);
          if (clock >= active.duration) {
            if (active.action === 'Hang') { if (clock > active.duration + 0.55) { active = { ...plan('Mantle', body, 0, v), action: 'Mantle' }; active.keys[1].y = body.y + 0.05; active.start = { x: 0, y: 0 }; enter('act'); } }
            else if (body.y > ground(body.x) + 0.03) { vertical = active.end.y; enter('air'); } else enter('run');
          }
        } else if (mode === 'air') {
          vertical -= 25 * dt; body.y += vertical * dt; body.x += speed * 0.9 * dt; target = falling();
          if (body.y <= ground(body.x)) { body.y = ground(body.x); enter('run'); }
        } else if (mode === 'blocked') { target = standing(v.kind === 'wall' ? -0.42 : 0.2); wait += dt; if (wait > 1.8) return restart(); }
        const lock = target.lock; current = from && blend < 1 ? mixPose(from, target, blend * blend * (3 - 2 * blend)) : target;
        if (lock && blend > 0.6) { current = { ...current, nearHand: target.nearHand, farHand: active && active.action !== 'Vault' ? target.farHand : current.farHand }; }
        if (body.x > kit.width / scale(kit.width, kit.height) * 0.6 + 0.4) restart();
      };
      // 動きを止めた人にも、越えている途中の1枚を見せる
      const settle = () => { for (let i = 0; i < 400 && mode === 'run' && body.x < 0; i++) step(1 / 60); if (mode === 'act') for (let i = 0; clock < active.contact + 0.06 && i < 90; i++) step(1 / 60); lastStep = 0; };
      const change = () => { restart(); if (performance.now() - lastStep > 200) settle(); };
      for (const id of ['kind', 'height', 'depth', 'speed']) kit.on(id, change);
      restart(); settle();

      return {
        step,
        resize() { restart(); settle(); },
        draw(ctx, w, h) {
          const c = kit.colors, wide = w > 640, s = scale(w, h), floor = h - 30, ox = w * (wide ? 0.42 : 0.44), v = kit.values;
          const X = (x) => ox + x * s, Y = (y) => floor - y * s;
          const sky = ctx.createLinearGradient(0, 0, 0, floor); sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
          ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = c.hillFar; ctx.beginPath(); ctx.moveTo(0, floor);
          for (let i = 0; i < w / 220 + 1; i++) ctx.quadraticCurveTo(i * 220 + 110, floor - 150, i * 220 + 220, floor - 40);
          ctx.lineTo(w, floor); ctx.fill();
          ctx.fillStyle = c.groundNear; ctx.fillRect(0, floor, w, h - floor); ctx.fillStyle = c.grass; ctx.fillRect(0, floor, w, 6);

          const brick = (x, y, bw, bh, color) => {
            ctx.save(); ctx.beginPath(); ctx.rect(x, y, bw, bh); ctx.clip(); ctx.fillStyle = color; ctx.fillRect(x, y, bw, bh);
            ctx.strokeStyle = F.shade(color, -0.22); ctx.lineWidth = 1.5; const row = 0.2 * s;
            for (let i = 0; i * row < bh; i++) {
              const by = y + bh - i * row; ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x + bw, by); ctx.stroke();
              for (let bx = x + (i % 2 ? 0.2 : 0.4) * s; bx < x + bw; bx += 0.4 * s) { ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - row); ctx.stroke(); }
            }
            ctx.restore(); ctx.strokeStyle = F.shade(color, -0.45); ctx.lineWidth = 2; ctx.strokeRect(x, y, bw, bh);
          };
          if (v.kind === 'wall') {
            brick(X(0), Y(v.height), v.depth * s, v.height * s, c.stone);
            ctx.fillStyle = c.warm; ctx.fillRect(X(0) - 3, Y(v.height) - 4, v.depth * s + 6, 8); ctx.strokeStyle = F.shade(c.stone, -0.45); ctx.lineWidth = 1.5; ctx.strokeRect(X(0) - 3, Y(v.height) - 4, v.depth * s + 6, 8);
          } else {
            const top = 0; brick(X(0), top - 4, v.depth * s, Y(v.height) - top + 4, c.stone);
            ctx.fillStyle = c.wood; ctx.fillRect(X(0) - 5, Y(v.height) - 12, v.depth * s + 10, 12); ctx.strokeStyle = F.shade(c.wood, -0.4); ctx.strokeRect(X(0) - 5, Y(v.height) - 12, v.depth * s + 10, 12);
          }

          // 通る道と、合わせる点
          if (active && mode !== 'blocked') {
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([3, 7]); ctx.lineCap = 'round'; ctx.beginPath();
            for (let i = 0; i <= 40; i++) { const p = at(active, active.duration * i / 40); i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y)); }
            ctx.stroke(); ctx.setLineDash([]);
            for (const k of active.keys.slice(1)) { ctx.fillStyle = c.hot; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(k.x), Y(k.y), 6, 0, 7); ctx.fill(); ctx.stroke(); }
          }

          const p = (q) => ({ x: X(body.x + q.x), y: Y(body.y + q.y), angle: q.angle });
          F.draw(ctx, c, {
            scale: s, hip: p(current.hip), lean: current.lean, head: current.head, hair: current.hair + Math.sin(clock * 9) * 0.05,
            nearFoot: p(current.near), farFoot: p(current.far), nearArm: { hand: p(current.nearHand), bend: 1 }, farArm: { hand: p(current.farHand), bend: 1 },
          });
          const title = choice.action ? NAME[choice.action] : choice.title;
          kit.text(ctx, title, 14, 28, { size: wide ? 24 : 20, weight: 700, color: '#fff', halo: choice.action || choice.pass ? 'rgba(10,30,60,0.85)' : '#a02612' });
          if (choice.action) kit.text(ctx, '赤い点に体を合わせる', 14, 54, { size: 14, color: '#fff', halo: 'rgba(10,30,60,0.75)' });
        },
      };
    },
  });
}
