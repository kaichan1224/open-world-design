// 水の深さで、歩きと泳ぎが切り替わる図。境目と浮力の式は SwimRules.cs と同じ。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure;
  const BODY = { height: 1.6, leg: 0.82 };
  const STAGE = [
    [0.02, '乾いた地面', 'ふつうに走れます。'],
    [BODY.leg * 0.5, '足首', '足音が水音に変わり、しぶきが上がります。速さはほぼ同じです。'],
    [BODY.leg * 1.05, '腰', '水をかき分けて歩きます。深くなるほど遅くなり、走れません。'],
    [BODY.height * 0.82, '胸', '泳ぎに入ります。浮力が体重を支えます。'],
    [Infinity, '頭まで', '水面に浮いて泳ぎます。押している間だけ潜り、息が減ります。'],
  ];
  const stageOf = (depth) => STAGE.findIndex(([limit]) => depth < limit || limit === Infinity);

  DemoKit.mount('motion-swim', {
    label: '水の深さを変えると、体の状態が変わる図',
    height: (w) => clamp(w * 0.56, 360, 500),
    controls: [
      { id: 'water', type: 'range', label: '水の深さ', min: 0, max: 2.6, step: 0.02, value: 0.5, format: (v) => `${v.toFixed(2)}m` },
      { id: 'flow', type: 'range', label: '川の流れ', min: 0, max: 3, step: 0.1, value: 0.4, format: (v) => `秒速${v.toFixed(1)}m` },
      { id: 'dive', type: 'toggle', label: '潜る', value: false },
    ],
    create(kit) {
      let water = kit.values.water, feet = 0, velocity = 0, isSwimming = false, swim = 0, wet = 0, breath = 1, phase = 0, travel = 0, time = 0, dive = 0, speed = 1.6, last = '';
      const bubbles = [], random = DemoKit.random(4);

      const report = () => {
        const depth = water - feet, stage = STAGE[stageOf(isSwimming ? Math.max(water, BODY.leg) : water)];
        const under = isSwimming && depth > BODY.height * 0.98;
        let text = isSwimming
          ? (under ? `潜水。息の残り ${Math.round(breath * 100)}%。体は水中で、上下にも進めます。` : `${stage[1]}の深さ: ${stage[2]}`)
          : `${stage[1]}の深さ: ${stage[2]}`;
        const forward = isSwimming ? 2.4 - kit.values.flow : speed;
        if (isSwimming && forward < 0) text += ' 流れの方が速く、押し戻されています。';
        if (breath <= 0) text = '息が切れました。5秒たつと溺れ、最後にいた安全な岸へ戻ります。';
        if (text !== last) { last = text; kit.status(text); }
      };
      report();

      return {
        step(dt) {
          time += dt;
          const v = kit.values;
          water += clamp(v.water - water, -1.6 * dt, 1.6 * dt);
          const depth = water - feet;
          isSwimming = depth > BODY.leg * (isSwimming ? 0.95 : 1.2);
          swim += clamp((isSwimming ? 1 : 0) - swim, -2.2 * dt, 2.2 * dt);
          const wantsDive = isSwimming && v.dive && water > 1.9 && breath > 0;
          dive += clamp((wantsDive ? 1 : 0) - dive, -2 * dt, 2 * dt);
          if (isSwimming) {
            const submerged = clamp(depth / BODY.height);
            velocity += 12 * (1.25 * submerged - 1) * dt - (wantsDive ? 7 * dt : 0);
            velocity /= 1 + (7 + Math.abs(velocity)) * submerged * dt;
          } else velocity -= 22 * dt;
          feet += velocity * dt;
          const floorLimit = lerp(0, 0.42, dive);
          if (feet < floorLimit && velocity <= 0) { feet = lerp(feet, floorLimit, isSwimming && dive > 0 ? Math.min(1, dt * 6) : 1); velocity = 0; }
          const share = clamp(depth / (BODY.leg * 1.1));
          speed = isSwimming ? 2.4 - v.flow : 3.2 * lerp(1, 0.45, share * share);
          travel += speed * dt; phase = (phase + dt * (isSwimming ? 0.75 : speed / 2.1)) % 1;
          const submergedNow = clamp((water - feet) / BODY.height);
          if (submergedNow > wet) wet += (submergedNow - wet) * (1 - Math.exp(-4 * dt)); else if (submergedNow <= 0.01) wet = Math.max(0, wet - 0.12 * dt);
          const under = isSwimming && dive > 0.6;
          breath = clamp(breath + (under ? -1 : 4) * dt / 12);
          if (under && random() < dt * 9) bubbles.push({ x: 0.55, y: feet + 0.75, r: 0.012 + random() * 0.02, s: random() * 6 });
          for (const b of bubbles) { b.y += dt * 0.7; b.x += Math.sin(time * 5 + b.s) * dt * 0.12 - speed * dt * 0.25; }
          while (bubbles.length && bubbles[0].y > water) bubbles.shift();
          report();
        },
        draw(ctx, w, h) {
          const c = kit.colors, wide = w > 640;
          const s = (h - 40) / 3.15, floor = h - 36, x = w * (wide ? 0.46 : 0.42), at = (m) => floor - m * s;
          const sky = ctx.createLinearGradient(0, 0, 0, floor); sky.addColorStop(0, c.skyTop); sky.addColorStop(1, c.skyLow);
          ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
          const hills = (color, rate, size, y) => {
            ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-size, floor);
            for (let i = -1; i < w / size + 2; i++) { const px = i * size - (((travel * s * rate) % size) + size) % size; ctx.quadraticCurveTo(px + size / 2, at(y * 1.6), px + size, at(y * 0.5)); }
            ctx.lineTo(w + size, floor); ctx.fill();
          };
          hills(c.hillFar, 0.04, 260, 1.5); hills(c.hillNear, 0.1, 190, 0.9);
          // 川底
          ctx.fillStyle = F.shade(c.stone, -0.25); ctx.fillRect(0, floor, w, h - floor);
          for (let i = -1; i < w / 70 + 2; i++) {
            const px = i * 70 - (((travel * s) % 70) + 70) % 70, k = ((Math.floor(travel * s / 70) + i) % 5 + 5) % 5;
            ctx.fillStyle = F.shade(c.stone, [-0.1, 0.1, -0.3, 0, -0.18][k]); ctx.beginPath(); ctx.ellipse(px, floor + 4, 16 + k * 4, 6 + k * 1.6, 0, 0, 7); ctx.fill();
          }

          const wave = (px) => at(water) + (water > 0.03 ? Math.sin(px * 0.028 + time * 2.1) * 2.4 + Math.sin(px * 0.051 - time * 1.4) * 1.5 : 0);
          const surface = () => { ctx.beginPath(); ctx.moveTo(0, wave(0)); for (let px = 8; px <= w + 8; px += 8) ctx.lineTo(px, wave(px)); };

          // 人物。立って歩く姿と、水面で泳ぐ姿を混ぜる
          const b = swim * swim * (3 - 2 * swim), kick = phase * Math.PI * 2;
          const g = F.gait(phase, { stride: 0.62, lift: 0.16 + clamp(water, 0, 0.6) * 0.15, stance: 0.55 });
          const tilt = b * lerp(1.0, 1.5, dive);
          const swimHipY = feet + lerp(1.06, 0.62, dive);
          const hip = { x: x - b * 0.32 * s, y: at(lerp(F.hipHeight - 0.045, swimHipY, b)) };
          if (!isSwimming) hip.y = at(feet + lerp(F.hipHeight - 0.045, 1.06, b));
          const back = tilt + 0.12, flutter = Math.sin(kick * 2);
          const swimFoot = (sign) => ({
            x: hip.x - Math.sin(back) * 0.71 * s, y: hip.y + Math.cos(back) * 0.71 * s + sign * flutter * 0.1 * s, angle: 1.3 + tilt,
          });
          const walkFoot = (q) => ({ x: x + q.x * s, y: at(feet + 0.08 + q.y), angle: q.angle });
          const blend = (a, d) => ({ x: lerp(a.x, d.x, b), y: lerp(a.y, d.y, b), angle: lerp(a.angle, d.angle, b), bend: -1 });
          const stroke = (offset) => { const t = kick + offset; return { upper: tilt + 1.45 + Math.sin(t) * 0.95, lower: tilt + 1.65 + Math.sin(t - 0.5) * 0.75 }; };
          const walkArm = (q) => ({ upper: -q.x * 0.9 + clamp(water - 0.5, 0, 0.6) * 1.0, lower: -q.x * 0.9 + 0.5 + clamp(water - 0.5, 0, 0.6) * 1.6 });
          const arm = (a, d) => ({ upper: lerp(a.upper, d.upper, b), lower: lerp(a.lower, d.lower, b) });
          const wetColors = { ...c, cloth: F.shade(c.cloth, -0.32 * wet), hair: F.shade(c.hair, -0.3 * wet), wood: F.shade(c.wood, -0.25 * wet) };
          F.draw(ctx, wetColors, {
            scale: s, hip, lean: lerp(0.08 + clamp(water, 0, 0.9) * 0.12, tilt, b), head: lerp(0.03, lerp(0.05, 1.0, dive), b), hair: lerp(0.35, 1.25, b) + Math.sin(time * 3) * 0.08,
            nearFoot: blend(walkFoot(g.near), swimFoot(1)), farFoot: blend(walkFoot(g.far), swimFoot(-1)),
            nearArm: arm(walkArm(g.near), stroke(0)), farArm: arm(walkArm(g.far), stroke(Math.PI)),
          });

          // 水は人物の手前に、透かして重ねる
          if (water > 0.01) {
            surface(); ctx.lineTo(w, floor + 8); ctx.lineTo(0, floor + 8); ctx.closePath();
            ctx.save(); ctx.globalAlpha = 0.46; ctx.fillStyle = c.water; ctx.fill(); ctx.restore();
            surface(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
            const streaks = Math.round(5 + kit.values.flow * 3);
            for (let i = 0; i < streaks; i++) {
              const span = w + 120, px = span - (((time * kit.values.flow * s * 0.8 + travel * s * 0.4 + i * 137) % span) + span) % span - 60, y = at(water * ((i * 0.37) % 0.8 + 0.1));
              ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + 10 + kit.values.flow * 14, y); ctx.stroke();
            }
            // 体が水面を割る所の波
            const top = feet + (isSwimming ? lerp(1.35, 0.9, dive) : 1.6);
            if (top > water && water > 0.05) {
              ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
              for (let i = 0; i < 2; i++) { const r = (0.16 + i * 0.13 + (time * 0.5 % 0.13)) * s; ctx.globalAlpha = 0.8 - i * 0.35; ctx.beginPath(); ctx.ellipse(x, wave(x) + 1, r, r * 0.16, 0, 0, 7); ctx.stroke(); }
              ctx.globalAlpha = 1;
            }
          }
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5;
          for (const q of bubbles) { ctx.beginPath(); ctx.arc(x + q.x * s, at(q.y), q.r * s, 0, 7); ctx.stroke(); }

          // 深さの目盛り。境目の名前を右に並べる
          const rx = w - (wide ? 150 : 92);
          [['足首', 0.02], ['腰', BODY.leg * 0.5], ['胸', BODY.leg * 1.05], ['頭まで', BODY.height * 0.82]].forEach(([name, from]) => {
            const y = at(from), on = water >= from;
            ctx.strokeStyle = on ? '#fff' : 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
            ctx.beginPath(); ctx.moveTo(rx, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
            kit.text(ctx, wide ? `${name}  ${from < 0.1 ? '0' : from.toFixed(2)}m〜` : name, rx + 6, y - 11, { size: 14, weight: on ? 700 : 400, color: '#fff', halo: 'rgba(10,30,60,0.75)' });
          });

          // 息と濡れ
          const bar = (label, value, y, color) => {
            kit.text(ctx, label, 14, y, { size: 14, weight: 700, color: '#fff', halo: 'rgba(10,30,60,0.75)' });
            ctx.fillStyle = 'rgba(10,30,60,0.55)'; ctx.fillRect(54, y - 6, 92, 12); ctx.fillStyle = color; ctx.fillRect(55, y - 5, 90 * value, 10);
          };
          bar('息', breath, 24, breath < 0.3 ? c.hot : '#fff'); bar('濡れ', wet, 48, c.glass);
        },
      };
    },
  });
}
