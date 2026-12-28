// 体の速さと足の動きを合わせる図。式は StrideMatching.cs と同じ。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure;
  const WALK = { natural: 1.6, cycle: 1.05, stance: 0.6, lift: 0.13 };
  const RUN = { natural: 5.5, cycle: 0.66, stance: 0.35, lift: 0.36 };
  const mix = (t) => Object.fromEntries(Object.keys(WALK).map((key) => [key, lerp(WALK[key], RUN[key], t)]));

  function match(speed, isMatched) {
    if (!isMatched) {
      // 補正なし: 近い方の動きを、作ったままの速さで再生する
      const clip = speed < 3.2 ? WALK : RUN;
      return { clip, rate: 1, stride: 1, slip: (speed - clip.natural) * clip.cycle * clip.stance, run: speed < 3.2 ? 0 : 1 };
    }
    const run = clamp((speed - WALK.natural) / (RUN.natural - WALK.natural));
    const clip = mix(run), ratio = Math.max(speed / clip.natural, 0.01);
    let rate = clamp(Math.sqrt(ratio), 0.8, 1.25);
    const stride = clamp(ratio / rate, 0.6, 1.25);
    rate = clamp(ratio / stride, 0.8, 1.25);
    return { clip, rate, stride, slip: (speed - clip.natural * rate * stride) * clip.cycle * clip.stance / rate, run };
  }

  const mixed = (m) => (m.run <= 0 ? '歩きの動きで' : m.run >= 1 ? '走りの動きで' : `歩き${Math.round((1 - m.run) * 100)}%と走り${Math.round(m.run * 100)}%を混ぜ`);

  DemoKit.mount('motion-locomotion', {
    label: '速さを変えると、足が地面を滑る長さが変わる図',
    height: (w) => clamp(w * 0.44, 300, 420),
    controls: [
      { id: 'speed', type: 'range', label: '体が進む速さ', min: 0.8, max: 7, step: 0.1, value: 2.4, format: (v) => `秒速${v.toFixed(1)}m` },
      { id: 'matched', type: 'toggle', label: '歩幅合わせをする', value: false },
    ],
    create(kit) {
      let phase = 0.12, travel = 0;
      const prints = []; // 足が付いてから離れるまでの跡。world はメートル
      const active = { near: null, far: null };
      const report = () => {
        const m = match(kit.values.speed, kit.values.matched), slip = Math.abs(m.slip) * 100;
        kit.status(slip < 0.5
          ? `足は滑りません。${mixed(m)}、再生の速さを ${m.rate.toFixed(2)}倍、歩幅を ${m.stride.toFixed(2)}倍にしています。`
          : `1歩ごとに ${slip.toFixed(0)}cm 滑ります。赤い線が、足が地面をこすった跡です。${m.slip > 0 ? '体の方が速く進んでいます。' : '足の方が速く動いています。'}`);
        prints.length = 0; active.near = active.far = null;
      };
      kit.on('speed', report); kit.on('matched', report); report();

      const pose = (m) => {
        const length = m.clip.natural * m.stride * m.clip.cycle * m.clip.stance;
        return F.gait(phase, { stride: length, lift: m.clip.lift * lerp(0.6, 1, m.stride), stance: m.clip.stance });
      };
      return {
        step(dt) {
          const m = match(kit.values.speed, kit.values.matched);
          phase = (phase + m.rate * dt / m.clip.cycle) % 1; travel += kit.values.speed * dt;
          const g = pose(m);
          for (const side of ['near', 'far']) {
            const at = travel + g[side].x;
            if (g[side].isDown) {
              if (!active[side]) { active[side] = { from: at, to: at, side }; prints.push(active[side]); }
              active[side].to = at;
            } else active[side] = null;
          }
          while (prints.length && prints[0].to < travel - 6) prints.shift();
        },
        draw(ctx, w, h) {
          const c = kit.colors, m = match(kit.values.speed, kit.values.matched), g = pose(m);
          const s = Math.min((h - 96) / 1.72, w / 2.5), floor = h - 46, x = w * (w > 640 ? 0.5 : 0.52);
          const sky = ctx.createLinearGradient(0, 0, 0, floor); sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
          ctx.fillStyle = sky; ctx.fillRect(0, 0, w, floor);
          for (const [color, rate, size, y] of [[c.hillFar, 0.05, 230, 58], [c.hillMid, 0.12, 170, 34]]) {
            ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, floor);
            for (let i = -1; i < w / size + 2; i++) {
              const px = i * size - (travel * s * rate) % size; ctx.quadraticCurveTo(px + size / 2, floor - y * 2, px + size, floor - y * 0.4);
            }
            ctx.lineTo(w, floor); ctx.fill();
          }
          ctx.fillStyle = c.groundNear; ctx.fillRect(0, floor, w, h - floor);
          ctx.fillStyle = c.grass; ctx.fillRect(0, floor, w, 6);
          // 1m ごとの目盛り
          const first = Math.floor(travel - x / s) - 1;
          for (let i = first; i < first + w / s + 3; i++) {
            const px = x + (i - travel) * s; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(px - 1, floor + 8, 2, i % 5 === 0 ? 14 : 8);
          }
          for (const print of prints) {
            const a = x + (print.from - travel) * s, b = x + (print.to - travel) * s, y = floor + (print.side === 'near' ? 5 : 1);
            if (Math.abs(b - a) > 2) { ctx.strokeStyle = c.hot; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.stroke(); }
            else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(a + 0.04 * s, y + 1, 0.08 * s, 3, 0, 0, 7); ctx.fill(); }
          }
          const bob = Math.cos(phase * Math.PI * 4) * lerp(0.012, -0.035, m.run) * s;
          const hipY = floor - (F.hipHeight - lerp(0.035, 0.1, m.run) - Math.max(0, m.stride - 1) * 0.08) * s + bob;
          const foot = (q) => ({ x: x + q.x * s, y: floor - (0.08 + q.y) * s, angle: q.angle });
          const swing = (q) => { const a = -q.x * lerp(0.95, 1.25, m.run); return { upper: a, lower: a + lerp(0.3, 1.45, m.run) }; };
          F.draw(ctx, c, {
            scale: s, hip: { x, y: hipY }, lean: lerp(0.04, 0.2, m.run), hair: lerp(0.3, 1.15, m.run) + Math.sin(phase * 12.56) * 0.08,
            nearFoot: foot(g.near), farFoot: foot(g.far), nearArm: swing(g.near), farArm: swing(g.far),
          });
          const slip = Math.abs(m.slip) * 100;
          kit.text(ctx, slip < 0.5 ? '滑りなし' : `1歩で ${slip.toFixed(0)}cm 滑る`, 16, 28, { size: w > 640 ? 22 : 19, weight: 700, color: slip < 0.5 ? '#fff' : '#fff', halo: slip < 0.5 ? '#1d6b3c' : '#a02612' });
          kit.text(ctx, '目盛りは 1m', 16, h - 13, { size: 13, color: '#fff', halo: 'rgba(0,0,0,0.45)' });
        },
      };
    },
  });
}
