{
  const { clamp, lerp } = DemoKit;
  DemoKit.mount('secondary-solver', {
    label: '頭をつかんで動かすと、髪の束が遅れてついてくる。戻る速さ、収まり、風、刻みの数を変えられる',
    height: (w) => (w < 560 ? w * 1.02 : Math.min(500, w * 0.56)),
    controls: [
      { id: 'frequency', type: 'range', label: '元の形へ戻る速さ', min: 0.4, max: 24, step: 0.2, value: 2.2, format: (v) => `1秒に ${v.toFixed(1)} 回` },
      { id: 'damping', type: 'range', label: '収まりやすさ', min: 0, max: 1, step: 0.05, value: 0.35, format: (v) => v.toFixed(2) },
      { id: 'wind', type: 'range', label: '風', min: 0, max: 14, step: 0.5, value: 0, unit: ' m/秒' },
      { id: 'steps', type: 'range', label: '1フレームの刻み', min: 1, max: 8, step: 1, value: 2, unit: '回' },
      { id: 'collide', type: 'toggle', label: '体との当たり判定', value: true },
      { id: 'wet', type: 'toggle', label: '濡れている', value: false },
      { id: 'points', type: 'toggle', label: '点と体の形を見せる', value: false },
      { id: 'method', type: 'choice', label: '計算の式', options: [['implicit', 'この章の式'], ['explicit', '力を足すだけの式']], value: 'implicit' },
      { id: 'break', type: 'button', label: '壊れる設定にする' },
      { id: 'restore', type: 'button', label: '元に戻す' },
    ],
    create(kit) {
      const toon = new Sway.Toon(), person = new Sway.Person(toon);
      const hair = Sway.backHair(Sway.HAIR, { count: 9, bones: 6, spacing: 0.07 }), sides = Sway.sideHair();
      const goal = { x: 0, y: 0 }, now = { x: 0, y: 0 };
      let bones, capsules, held = false, idle = 0, roll = 0, start = null;
      const BREAK = { frequency: 22, steps: 1, method: 'explicit', damping: 0.05 }, NORMAL = { frequency: 2.2, steps: 2, method: 'implicit', damping: 0.35, wind: 0 };
      const apply = (values) => { for (const [key, value] of Object.entries(values)) kit.set(key, value); for (const piece of [hair, sides]) piece.isReset = true; kit.redraw(); };
      kit.on('break', () => apply(BREAK));
      kit.on('restore', () => apply(NORMAL));

      const settingsOf = () => {
        const v = kit.values, s = { ...Sway.HAIR, frequency: v.frequency, damping: v.damping };
        if (!v.wet) return s;
        const mass = 2.6;                      // C# の WetSpring と同じ
        return { ...s, frequency: s.frequency / Math.sqrt(mass), drag: s.drag / mass, shapeHold: 0.45, friction: 0.7 };
      };
      const gust = (p, i) => {
        const wave = 0.5 + 0.5 * Math.sin(kit.time * 1.7 - p[0] * 3) * Math.cos(kit.time * 0.63 + p[0]);
        return Math.max(wave * 1.4 + Math.sin(kit.time * 7 + i * 2.4) * 0.35 * wave, 0);
      };
      const update = (dt) => {
        if (!held) {
          idle += dt;
          // 触っていないときは、左右を見て、ときどき素早く振り向く
          goal.x = Math.sin(idle * 1.5) > 0 ? 0.5 : -0.5; goal.y = Math.sin(idle * 0.8) * 0.2;
        }
        const follow = 1 - Math.exp(-dt * (held ? 26 : 9)), before = now.x;
        now.x = lerp(now.x, goal.x, follow); now.y = lerp(now.y, goal.y, follow);
        roll = lerp(roll, clamp((now.x - before) / Math.max(dt, 1e-3) * 0.05, -0.3, 0.3), 1 - Math.exp(-dt * 10));
        bones = Sway.Person.pose({
          root: [now.x * 0.16, 0.86, 0], chest: [now.y * 0.12, now.x * 0.25, 0], head: [now.y * 0.9, now.x * 1.25, -roll],
          armL: [0, 0, 0.18], armR: [0, 0, -0.18],
        });
        capsules = Sway.Person.capsules(bones);
        const layers = kit.values.collide ? ['head', 'torso'] : [], settings = settingsOf();
        for (const piece of [hair, sides]) {
          piece.layers = layers; piece.settings = { ...settings, inner: piece.settings.inner };
          piece.update(dt, bones, capsules, { wind: [kit.values.wind, 0, kit.values.wind * 0.15], gust, method: kit.values.method, stepsPerSecond: kit.values.steps / Math.max(dt, 1e-3) });
        }
        const speed = Math.max(...hair.points.map((p) => Sway.length(p.v)));
        kit.status(speed > 14 ? `毛先の速さ ${speed.toFixed(0)} m/秒。計算が暴れています。` : `毛先の速さ ${speed.toFixed(1)} m/秒。点は ${hair.points.length + sides.points.length} 個です。`);
      };
      for (let i = 0; i < 30; i++) update(1 / 60);

      const overlay = (ctx) => {
        ctx.strokeStyle = kit.colors.accent; ctx.lineWidth = 2;
        for (const capsule of capsules) {
          if (capsule.layer === 'legs') continue;
          const a = toon.project(capsule.a), b = toon.project(capsule.b), r = capsule.r / 2 / Math.tan(12 * Math.PI / 180) * a.scale, angle = Math.atan2(b.y - a.y, b.x - a.x);
          ctx.beginPath(); ctx.arc(a.x, a.y, r, angle + Math.PI / 2, angle - Math.PI / 2); ctx.arc(b.x, b.y, r, angle - Math.PI / 2, angle + Math.PI / 2); ctx.closePath(); ctx.stroke();
        }
        for (const piece of [hair, sides]) piece.points.forEach((point, i) => {
          const p = toon.project(piece.world(i));
          ctx.fillStyle = point.isTouching ? kit.colors.hot : kit.colors.panel; ctx.strokeStyle = kit.colors.ink; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill(); ctx.stroke();
        });
      };
      return {
        step: update,
        draw(ctx, w, h) {
          const colors = person.colors(kit);
          if (kit.values.wind > 0) {
            ctx.strokeStyle = kit.colors.line; ctx.lineWidth = 2; ctx.lineCap = 'round';
            for (let i = 0; i < 14; i++) {
              const y = (i * 0.0731 % 1) * h, length = 26 + kit.values.wind * 7, x = ((i * 0.377 + kit.time * (0.12 + kit.values.wind * 0.06)) % 1.3 - 0.15) * w;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + length / 2, y - 5, x + length, y); ctx.stroke();
            }
          }
          toon.begin(w, h, { yaw: 0.28, pitch: 0.03, distance: 2.05, target: [0, 1.33, 0], fov: 24 });
          person.drawBody(bones, colors, { time: kit.time, onlyBust: true });
          person.drawLocks(hair, bones, colors, { width: 0.05 });
          person.drawLocks(sides, bones, colors, { width: 0.032, name: 'side' });
          person.drawHairCap(bones, colors, [-roll * 0.05, 0, 0], [-roll * 0.12, 0, 0]);
          toon.end(ctx);
          if (kit.values.points) overlay(ctx);
          if (!held) kit.text(ctx, '頭をつかんで動かせます', 14, 22, { size: 13, color: kit.colors.muted, halo: kit.colors.panel });
        },
        down(p) { held = true; start = { x: p.x, y: p.y, gx: now.x, gy: now.y }; },
        move(p) { goal.x = clamp(start.gx + (p.x - start.x) / kit.width * 3.2, -1.1, 1.1); goal.y = clamp(start.gy + (p.y - start.y) / kit.height * 2, -0.6, 0.6); },
        up() { held = false; },
      };
    },
  });
}
