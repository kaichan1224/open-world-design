// 押された人が、踏ん張るか、足を出すか、倒れるかを、C# と同じ式で決める。
{
  const { clamp, lerp } = DemoKit, F = DemoFigure;
  const MASS = 50, GRAVITY = 9.81, CENTER = 1.6 * 0.56, FOOT = 0.11, REACH = 0.70, STEP = 0.28;
  const RATE = Math.sqrt(GRAVITY / CENTER);
  const ease = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
  const RISE = 1.9;
  const HEIGHT = { head: 1.42, chest: 1.18, hips: 0.88 };
  const NAMES = { head: '頭', chest: '胸', hips: '腰' };

  // --- よろけの計画（StaggerPlanner と同じ） ---
  function plan(center, velocity, feet, awareness) {
    const target = center + velocity / RATE;
    const low = Math.min(feet.near, feet.far) - FOOT * awareness, high = Math.max(feet.near, feet.far) + FOOT * awareness;
    const pivot = clamp(target, low, high), side = Math.sign(target - pivot);
    let outside = Math.abs(target - pivot);
    if (awareness < 0.1) return { outcome: 'fall', side: side || Math.sign(velocity), steps: [] };
    if (outside < 1e-4) return { outcome: 'hold', side: Math.sign(velocity), steps: [] };
    const reach = REACH * lerp(0.4, 1, awareness), steps = [];
    let at = lerp(0.30, 0.12, awareness), place = pivot, edge = 0;
    let near = side * feet.near < side * feet.far; // 倒れる向きから遠い足を出す
    outside *= Math.exp(RATE * at);
    for (let i = 0; i < 4; i++) {
      at += STEP;
      outside *= Math.exp(RATE * STEP);
      const length = Math.min(edge + outside, reach);
      place += side * length; outside += edge - length - FOOT * awareness;
      edge = FOOT * awareness;
      steps.push({ place, at, foot: near ? 'near' : 'far' });
      near = !near;
      if (outside <= 0) return { outcome: 'step', side, steps };
    }
    return { outcome: 'fall', side, steps };
  }

  // --- 当たった場所から伝わる揺れ（HitWave と同じ） ---
  const DEPTH = { head: [1, true], chest: [0, true], hips: [0, false] };
  const PEAK = { head: 0.07, chest: 0.11, hips: 0.16 };
  function wave(hit, part, strength, awareness, elapsed) {
    const [a, upperA] = DEPTH[hit], [b, upperB] = DEPTH[part];
    const joints = hit === part ? 0 : a + b + (upperA === upperB ? 0 : 1);
    const loose = lerp(1.8, 1, awareness), t = elapsed - joints * 0.045 * loose;
    if (t <= 0) return 0;
    const x = t / (PEAK[part] * loose);
    return strength * 0.62 ** joints * x * Math.exp(1 - x);
  }

  // --- 点の体（PointBodySolver の横から見た版） ---
  const STICKS = [['head', 'chest'], ['chest', 'hip'], ['hip', 'kneeA'], ['kneeA', 'near'], ['hip', 'kneeB'], ['kneeB', 'far'],
    ['chest', 'elbowA'], ['elbowA', 'handA'], ['chest', 'elbowB'], ['elbowB', 'handB']];
  const FOLDS = [['head', 'hip', 0.8], ['hip', 'near', 0.4], ['hip', 'far', 0.4], ['chest', 'kneeA', 0.45], ['chest', 'kneeB', 0.45], ['chest', 'handA', 0.35], ['chest', 'handB', 0.35]];
  const LIGHT = { head: 0.8, chest: 0.35, hip: 0.35, kneeA: 0.8, kneeB: 0.8, near: 1, far: 1, elbowA: 1, elbowB: 1, handA: 1.3, handB: 1.3 };
  const ROUND = { head: 0.13, chest: 0.10, hip: 0.10, near: 0.115, far: 0.115, kneeA: 0.09, kneeB: 0.09 };
  function makeBody(points, speed) {
    const body = { p: {}, lengths: [], folds: [] };
    for (const [name, q] of Object.entries(points)) body.p[name] = { x: q.x, y: q.y, vx: speed * clamp(q.y), vy: 0 };
    const between = (a, b) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
    body.lengths = [0.24, F.BODY.torso, F.BODY.thigh, F.BODY.shin, F.BODY.thigh, F.BODY.shin, F.BODY.upperArm, F.BODY.foreArm, F.BODY.upperArm, F.BODY.foreArm];
    body.folds = FOLDS.map(([a, b, k]) => k * (0.2 + between(a, b)));
    return body;
  }
  function push(body, a, b, length, isMinimum) {
    const p = body.p[a], q = body.p[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
    if (isMinimum && d >= length) return;
    const k = (d - length) / d / (LIGHT[a] + LIGHT[b]);
    p.x += dx * k * LIGHT[a]; p.y += dy * k * LIGHT[a]; q.x -= dx * k * LIGHT[b]; q.y -= dy * k * LIGHT[b];
  }
  // 膝は、前にだけ曲がる。後ろへ折れたら、脚の線の上まで戻す
  function bendForward(hip, knee, foot) {
    const dx = foot.x - hip.x, dy = foot.y - hip.y, length = Math.hypot(dx, dy) || 1e-6;
    const side = (dx * (knee.y - hip.y) - dy * (knee.x - hip.x)) / length;
    if (side < 0) { knee.x -= side * -dy / length; knee.y -= side * dx / length; }
  }
  function stepBody(body, dt) {
    const h = dt / 4;
    for (let step = 0; step < 4; step++) {
      const before = {};
      for (const [name, p] of Object.entries(body.p)) {
        before[name] = { x: p.x, y: p.y };
        const keep = Math.exp(-0.9 * h);
        p.vy = (p.vy - GRAVITY * h) * keep; p.vx *= keep;
        p.x += p.vx * h; p.y += p.vy * h;
      }
      for (let pass = 0; pass < 3; pass++) {
        STICKS.forEach(([a, b], i) => push(body, a, b, body.lengths[i], false));
        FOLDS.forEach(([a, b], i) => push(body, a, b, body.folds[i], true));
        bendForward(body.p.hip, body.p.kneeA, body.p.near); bendForward(body.p.hip, body.p.kneeB, body.p.far);
      }
      for (const [name, p] of Object.entries(body.p)) {
        const floor = ROUND[name] ?? 0.05, touch = p.y < floor;
        if (touch) { p.y = floor; p.x = lerp(p.x, before[name].x, 0.16); }
        p.vx = (p.x - before[name].x) / h; p.vy = (p.y - before[name].y) / h;
        if (touch) p.vy = Math.min(p.vy, 0);
      }
    }
    return Object.values(body.p).reduce((sum, p) => sum + Math.hypot(p.vx, p.vy), 0) / 11;
  }

  let scale = 150, ground = 300, camera = 0, width = 700;
  const toX = (x) => width / 2 + (x - camera) * scale, toY = (y) => ground - y * scale;

  DemoKit.mount('motion-reaction', {
    label: '押された人が、足を踏み出してこらえたり、倒れて起き上がったりする図。体に触れると、そこを押す。',
    height: (w) => clamp(w * 0.52, 340, 430),
    controls: [
      { id: 'part', type: 'choice', label: '押す場所', options: [['head', '頭'], ['chest', '胸'], ['hips', '腰']], value: 'chest' },
      { id: 'mind', type: 'choice', label: '意識', options: [[1, 'はっきり'], [0.5, 'もうろう'], [0, '気絶']], value: 1 },
      { id: 'force', type: 'range', label: '押す強さ', min: 10, max: 100, step: 5, value: 45, format: (v) => `${v} N・s` },
      { id: 'back', type: 'button', label: '後ろから押す' },
      { id: 'front', type: 'button', label: '前から押す' },
    ],
    grab: (x, y) => Math.abs(x - toX(camera)) < scale * 0.45 && y > toY(1.75) && y < ground,
    create(kit) {
      const s = {
        stage: 'stand', t: 0.4, center: 0, speed: 0, feet: { near: -0.09, far: 0.09 }, plan: null, hit: null, body: null, still: 0, lying: null, wait: 0,
      };
      let touched = false, count = 0;

      function shove(direction) {
        if (s.stage === 'fall' || s.stage === 'rise') return;
        const { part, mind, force } = kit.values;
        s.speed += direction * force / MASS;
        s.plan = plan(s.center, s.speed, s.feet, mind);
        s.start = { ...s.feet };
        s.from = { ...s.feet };
        s.hit = { part, direction, mind, strength: Math.min(force / MASS * 0.45, 0.9) };
        s.stage = 'stagger'; s.t = 0;
        const n = s.plan.steps.length;
        const what = { hold: '足を動かさずに、こらえる', step: `${n}歩で、こらえる`, fall: mind === 0 ? '踏ん張れず、その場で崩れる' : 'もう足が追い付かない。倒れる' }[s.plan.outcome];
        kit.status(`${direction > 0 ? '後ろ' : '前'}から${NAMES[part]}を ${force} N・s で押した → ${what}`);
      }
      kit.on('back', () => { touched = true; shove(1); });
      kit.on('front', () => { touched = true; shove(-1); });

      function pivot() {
        const steps = s.plan.steps, capture = s.center + s.speed / RATE;
        let landed = 0;
        while (landed < steps.length && s.t >= steps[landed].at) landed++;
        if (s.plan.outcome === 'step' && landed === steps.length) return capture;
        let a, b;
        if (landed === 0) { a = s.start.near; b = s.start.far; }
        else {
          b = steps[landed - 1].place;
          a = landed > 1 ? steps[landed - 2].place : clamp(b, Math.min(s.start.near, s.start.far), Math.max(s.start.near, s.start.far));
        }
        const wide = FOOT * s.hit.mind;
        return clamp(capture, Math.min(a, b) - wide, Math.max(a, b) + wide);
      }

      // 今の姿勢を、メートルで作る
      function pose() {
        const p = { near: { x: s.feet.near, y: 0, angle: 0 }, far: { x: s.feet.far, y: 0, angle: 0 }, lean: 0.02, head: 0, arm: [0.06, 0.2, -0.04, 0.16] };
        if (s.stage === 'stagger') {
          for (const step of s.plan.steps) {
            const u = (s.t - (step.at - STEP)) / STEP;
            if (u <= 0) break;
            const from = step.from ?? (step.from = s.feet[step.foot]);
            const at = lerp(from, step.place, ease(u));
            p[step.foot] = { x: at, y: u < 1 ? Math.sin(Math.PI * clamp(u)) * 0.13 : 0, angle: u < 1 ? 0.5 * Math.sin(Math.PI * clamp(u)) : 0 };
            if (u >= 1) s.feet[step.foot] = step.place;
          }
          const { part, direction, mind, strength } = s.hit, w = (q) => wave(part, q, strength, mind, s.t) * direction;
          const tilt = clamp((s.center - (p.near.x + p.far.x) / 2) * 0.55, -0.9, 0.9);
          const hips = w('hips'), chest = w('chest');
          p.lean = 0.02 + chest * 0.75 + hips * 0.4 + tilt * 0.7;
          p.head = p.lean * 0.3 + w('head') * 0.8;
          const flail = clamp(Math.abs(s.speed) * 0.7 + Math.abs(chest)) * (mind > 0 ? 1 : 0.2);
          p.arm = [0.06 + flail * 1.5 * direction, 0.2 + flail * 2.0 * direction, -0.04 - flail * 1.1 * direction, 0.16 - flail * 0.7 * direction];
        }
        const spread = Math.abs(p.near.x - p.far.x) / 2, leg = F.BODY.thigh + F.BODY.shin - 0.012;
        const middle = (s.feet.near + s.feet.far) / 2;
        const x = s.stage === 'stand' ? lerp(s.center, middle, 1) : s.center;
        const far = Math.max(Math.abs(x - p.near.x), Math.abs(x - p.far.x), spread);
        p.hip = { x, y: Math.max(F.BODY.ankle + Math.sqrt(Math.max(leg * leg - far * far, 0.2)), 0.5) };
        return p;
      }

      function toPoints(p) {
        const up = { x: Math.sin(p.lean), y: Math.cos(p.lean) }, chest = { x: p.hip.x + up.x * F.BODY.torso, y: p.hip.y + up.y * F.BODY.torso };
        const hand = (a, b) => {
          const elbow = { x: chest.x + Math.sin(a) * F.BODY.upperArm, y: chest.y - Math.cos(a) * F.BODY.upperArm };
          return [elbow, { x: elbow.x + Math.sin(b) * F.BODY.foreArm, y: elbow.y - Math.cos(b) * F.BODY.foreArm }];
        };
        const [elbowA, handA] = hand(p.arm[0], p.arm[1]), [elbowB, handB] = hand(p.arm[2], p.arm[3]);
        const near = { x: p.near.x, y: p.near.y + F.BODY.ankle }, far = { x: p.far.x, y: p.far.y + F.BODY.ankle };
        const knee = (f) => ({ x: (p.hip.x + f.x) / 2 + 0.05, y: (p.hip.y + f.y) / 2 });
        return { hip: p.hip, chest, head: { x: chest.x + up.x * 0.24, y: chest.y + up.y * 0.24 }, near, far, kneeA: knee(near), kneeB: knee(far), elbowA, handA, elbowB, handB };
      }

      // 点の体から、描くための姿勢を作る
      function fromBody() {
        const q = s.body.p, lean = Math.atan2(q.chest.x - q.hip.x, q.chest.y - q.hip.y);
        // 寝ているときは、足先を床に沿わせる。すねの向きのままだと、つま先が床に刺さる
        const foot = (knee, f) => {
          const shin = Math.atan2(knee.x - f.x, knee.y - f.y), isLow = f.y < 0.2;
          return { x: f.x, y: f.y - F.BODY.ankle, angle: isLow ? clamp(shin, -1.45, 0.35) : clamp(shin, -1.6, 1.6), bend: -1 };
        };
        return { hip: { ...q.hip }, lean, head: Math.atan2(q.head.x - q.chest.x, q.head.y - q.chest.y), near: foot(q.kneeA, q.near), far: foot(q.kneeB, q.far), hands: [{ ...q.handA }, { ...q.handB }] };
      }

      // 起き上がり。倒れた姿勢 → しゃがむ → 立つ、を滑らかにつなぐ
      function rising() {
        const a = s.lying, faceUp = Math.sin(a.lean) < 0, u = s.t / RISE;
        const base = a.hip.x + (faceUp ? 0.18 : 0.02), side = 0.12;
        // 仰向けなら座ってから、うつ伏せなら四つん這いになってから
        const middle = faceUp
          ? { hip: { x: a.hip.x, y: 0.13 }, lean: 0.25, head: 0.3, near: { x: a.hip.x + 0.40, y: 0, angle: 0 }, far: { x: a.hip.x + 0.48, y: 0, angle: 0 }, hands: [{ x: a.hip.x - 0.16, y: 0.05 }, { x: a.hip.x - 0.22, y: 0.05 }] }
          : { hip: { x: a.hip.x, y: 0.52 }, lean: 1.28, head: 0.9, near: { x: a.hip.x - 0.34, y: 0.035, angle: 0.35 }, far: { x: a.hip.x - 0.26, y: 0.035, angle: 0.35 }, hands: [{ x: a.hip.x + 0.46, y: 0.05 }, { x: a.hip.x + 0.52, y: 0.05 }] };
        const crouch = { hip: { x: base - 0.12, y: 0.42 }, lean: 0.75, head: 0.45, near: { x: base - side, y: 0, angle: 0 }, far: { x: base + side, y: 0, angle: 0 }, hands: [{ x: base + 0.22, y: 0.42 }, { x: base + 0.26, y: 0.32 }] };
        s.feet = { near: base - side, far: base + side };
        const stand = pose(); stand.hip.x = base; stand.hands = toPoints(stand); stand.hands = [stand.hands.handA, stand.hands.handB];
        const mix = (p, q, t) => {
          const m = (k) => ({ x: lerp(p[k].x, q[k].x, t), y: lerp(p[k].y, q[k].y, t), angle: lerp(p[k].angle || 0, q[k].angle || 0, t) });
          return { hip: m('hip'), lean: lerp(p.lean, q.lean, t), head: lerp(p.head, q.head, t), near: m('near'), far: m('far'),
            hands: [0, 1].map((i) => ({ x: lerp(p.hands[i].x, q.hands[i].x, t), y: lerp(p.hands[i].y, q.hands[i].y, t) })) };
        };
        s.center = base;
        if (u < 0.38) return mix(a, middle, ease(u / 0.38));
        return u < 0.68 ? mix(middle, crouch, ease((u - 0.38) / 0.3)) : mix(crouch, stand, ease((u - 0.68) / 0.32));
      }

      function follow(dt) { camera += (s.center - camera) * (1 - Math.exp(-dt * 3)); }

      return {
        resize(w, h) { width = w; ground = h - 46; scale = (h - (w < 520 ? 112 : 80)) / 1.9; }, // 狭い画面では、左上の説明が頭に重ならない大きさにする
        step(dt) {
          s.t += dt;
          if (!touched && s.stage === 'stand' && s.t > 1.6) { shove(count++ % 2 === 0 ? 1 : -1); }
          if (s.stage === 'stagger') {
            // 足が付く時刻で区切って進める
            const end = s.t;
            let foot = 0;
            for (s.t = end - dt; s.t < end;) {
              const next = Math.min(end, ...s.plan.steps.map((q) => q.at).filter((at) => at > s.t));
              foot = pivot();
              const away = s.center - foot, grow = Math.exp(RATE * (next - s.t)), cosh = (grow + 1 / grow) / 2, sinh = (grow - 1 / grow) / 2;
              s.center = foot + away * cosh + s.speed / RATE * sinh;
              s.speed = away * RATE * sinh + s.speed * cosh;
              s.t = next;
            }
            const lastAt = s.plan.steps.at(-1)?.at ?? 0;
            if (s.plan.outcome === 'fall' && (Math.abs(s.center - foot) > CENTER * 0.42 || (kit.values.mind === 0 && s.t > 0.1))) {
              s.pose = pose();
              s.body = makeBody(toPoints(s.pose), s.speed);
              s.stage = 'fall'; s.t = 0; s.still = 0;
            } else if (s.t > lastAt + 0.5 && Math.abs(s.speed) < 0.05) {
              const middle = s.center;
              s.settle = { ...s.feet }; s.speed = 0; s.stage = 'stand'; s.t = 0; s.center = middle;
            }
          } else if (s.stage === 'fall') {
            const speed = stepBody(s.body, dt);
            s.center = s.body.p.hip.x;
            s.still = speed < 0.3 ? s.still + dt : 0;
            if (s.still > (kit.values.mind === 0 ? 1.6 : 0.5) || s.t > 5) {
              s.lying = fromBody(); s.stage = 'rise'; s.t = 0;
              kit.status(`止まったのを確かめてから、起き上がる（${Math.sin(s.lying.lean) > 0 ? 'うつ伏せ' : '仰向け'}からの動き）`);
            }
          } else if (s.stage === 'rise' && s.t > RISE) {
            s.stage = 'stand'; s.t = 0; s.speed = 0; s.plan = null;
          } else if (s.stage === 'stand' && s.t > 0.35) {
            // 広がった足を、ゆっくり元の幅に戻す
            const middle = (s.feet.near + s.feet.far) / 2;
            s.feet.near = lerp(s.feet.near, middle - 0.09, 1 - Math.exp(-dt * 6)); s.feet.far = lerp(s.feet.far, middle + 0.09, 1 - Math.exp(-dt * 6));
            s.center = lerp(s.center, middle, 1 - Math.exp(-dt * 6));
          }
          follow(dt);
        },
        draw(ctx, w, h) {
          const c = kit.colors;
          const sky = ctx.createLinearGradient(0, 0, 0, ground);
          sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
          ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = c.groundNear; ctx.fillRect(0, ground, w, h - ground);
          ctx.strokeStyle = c.groundFar; ctx.lineWidth = 2;
          for (let x = Math.floor(camera - w / scale); x < camera + w / scale; x += 0.5) {
            ctx.beginPath(); ctx.moveTo(toX(x), ground); ctx.lineTo(toX(x) - 14, h); ctx.stroke();
          }

          const p = s.stage === 'fall' ? fromBody() : s.stage === 'rise' ? rising() : pose();
          const foot = (f) => ({ x: toX(f.x), y: toY(f.y + F.BODY.ankle), angle: -(f.angle || 0) * -1, bend: -1 });
          const arm = (i) => (p.hands ? { hand: { x: toX(p.hands[i].x), y: toY(p.hands[i].y) }, bend: 1 } : { upper: p.arm[i * 2], lower: p.arm[i * 2 + 1] });

          const isUp = s.stage === 'stagger' || s.stage === 'stand';
          if (isUp) {
            // 足の裏で支えられる範囲
            const down = [p.near, p.far].filter((f) => f.y < 0.01).map((f) => f.x);
            const wide = FOOT * Math.max(kit.values.mind, 0.15);
            ctx.fillStyle = c.cloth; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
            const left = toX(Math.min(...down) - wide), right = toX(Math.max(...down) + wide);
            ctx.beginPath(); ctx.roundRect(left, ground + 3, right - left, 9, 4); ctx.fill(); ctx.stroke();
          }
          if (s.stage === 'stagger') {
            const labels = []; // 近い足跡は、1つの札にまとめる
            s.plan.steps.forEach((step, i) => {
              const x = toX(step.place);
              ctx.strokeStyle = c.hot; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
              ctx.beginPath(); ctx.ellipse(x + 6, ground + 7, 19, 6, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
              const near = labels.at(-1);
              if (near && Math.abs(near.x - x) < 52) { near.names.push(i + 1); near.x = (near.x + x) / 2; } else labels.push({ x, names: [i + 1] });
            });
            for (const label of labels) {
              kit.text(ctx, `${label.names.join('・')}歩目`, label.x + 6, ground + 28, { size: 13.5, align: 'center', weight: 700, color: '#fff', halo: F.shade(c.groundNear, -0.55) });
            }
          }

          F.draw(ctx, c, {
            scale, facing: 1, hip: { x: toX(p.hip.x), y: toY(p.hip.y) }, lean: p.lean, head: p.head,
            hair: s.stage === 'stagger' ? clamp(0.25 + s.speed * 0.5, -0.5, 1.4) : 0.25, eyes: kit.values.mind === 0 || s.stage === 'fall' ? 'closed' : 'open',
            nearFoot: foot(p.near), farFoot: foot(p.far), nearArm: arm(0), farArm: arm(1),
          });

          if (isUp) {
            // 重心と、止まれる点
            const x = toX(s.center), y = toY(p.hip.y + 0.08);
            const capture = toX(s.center + s.speed / RATE);
            ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, ground); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = '#fff'; ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke();
            if (s.stage === 'stagger' && Math.abs(s.speed) > 0.05) {
              ctx.strokeStyle = c.hot; ctx.lineWidth = 3;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(capture, ground); ctx.stroke();
              ctx.fillStyle = c.hot; ctx.beginPath(); ctx.moveTo(capture, ground + 1); ctx.lineTo(capture - 8, ground - 13); ctx.lineTo(capture + 8, ground - 13); ctx.fill();
            }
          }
          if (s.hit && s.stage === 'stagger' && s.t < 0.7) {
            const y = toY(HEIGHT[s.hit.part]), d = s.hit.direction, x = toX(s.center) - d * (0.2 * scale + 12 - Math.min(s.t * 90, 14)), long = 34 + kit.values.force * 0.45;
            ctx.globalAlpha = clamp((0.7 - s.t) * 4); ctx.fillStyle = c.hot; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d * 20, y - 17); ctx.lineTo(x - d * 20, y - 7); ctx.lineTo(x - d * long, y - 7);
            ctx.lineTo(x - d * long, y + 7); ctx.lineTo(x - d * 20, y + 7); ctx.lineTo(x - d * 20, y + 17); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
          }
          const top = 24;
          ctx.fillStyle = c.panel; ctx.globalAlpha = 0.88; ctx.beginPath(); ctx.roundRect(8, 8, 186, 81, 8); ctx.fill(); ctx.globalAlpha = 1;
          ctx.fillStyle = '#fff'; ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(20, top, 6, 0, 7); ctx.fill(); ctx.stroke();
          kit.text(ctx, '重心', 32, top, { size: 13 });
          ctx.fillStyle = c.hot; ctx.beginPath(); ctx.moveTo(20, top + 31); ctx.lineTo(13, top + 19); ctx.lineTo(27, top + 19); ctx.fill();
          kit.text(ctx, '足を置けば止まれる点', 32, top + 25, { size: 13 });
          ctx.fillStyle = c.cloth; ctx.beginPath(); ctx.roundRect(12, top + 46, 16, 8, 3); ctx.fill();
          kit.text(ctx, '今、支えられる範囲', 32, top + 50, { size: 13 });
        },
        down(q) {
          touched = true;
          const y = (ground - q.y) / scale;
          kit.set('part', y > 1.3 ? 'head' : y > 0.98 ? 'chest' : 'hips');
          shove(q.x < toX(s.center) ? 1 : -1);
        },
      };
    },
  });
}
