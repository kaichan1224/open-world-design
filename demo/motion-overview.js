// 姿勢の7つの層を、1枚ずつ足していく図。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFigure;
  const LAYERS = [
    ['土台の動き', '「扉に手を伸ばす」クリップを、そのまま再生しただけです。段差も扉の位置も知りません。'],
    ['上半身の上書き', '左手でランタンを持ちました。脚は土台の動きのままです。'],
    ['加算', '呼吸の揺れと、明かりをかざす前傾を、今の姿勢に足しました。'],
    ['目標合わせ', '体ごと、扉に手が届く位置まで寄せました。段に足がめり込む問題は残っています。'],
    ['IK', '足が段に乗り、手が取っ手に重なりました。目は飛んでいる蝶を追います。'],
    ['揺れもの', '髪とランタンが、体の動きから少し遅れて揺れます。'],
    ['表情', 'まばたきをして、口元が動きます。ここまでの骨には触りません。'],
  ];

  DemoKit.mount('motion-overview', {
    label: '扉を開ける人物に、動きの層を1枚ずつ足していく図',
    height: (w) => clamp(w * 0.5, 330, 460),
    controls: [
      { id: 'layers', type: 'range', label: '重ねる層の数', min: 1, max: 7, step: 1, value: 1, format: (v) => `${v}枚` },
    ],
    create(kit) {
      const weight = LAYERS.map((_, i) => (i === 0 ? 1 : 0));
      let time = 0.6, sway = 0, swayVelocity = 0, lastX = 0;

      const settle = (dt) => {
        for (let i = 0; i < 7; i++) {
          const goal = i < kit.values.layers ? 1 : 0;
          weight[i] = clamp(weight[i] + Math.sign(goal - weight[i]) * dt / 0.35);
          if (Math.abs(goal - weight[i]) < 0.02) weight[i] = goal;
        }
      };
      const smooth = (t) => t * t * (3 - 2 * t);
      const describe = () => kit.status(`${kit.values.layers}枚目「${LAYERS[kit.values.layers - 1][0]}」: ${LAYERS[kit.values.layers - 1][1]}`);
      kit.on('layers', () => { describe(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) settle(10); });
      describe();

      return {
        step(dt) {
          time += dt; settle(dt);
          const x = Math.sin(time * 1.7) * 0.5 + weight[3] * 2;
          const push = (lastX - x) / Math.max(dt, 0.001) * 0.35; lastX = x;
          swayVelocity += ((push - sway) * 60 - swayVelocity * 5) * dt; sway += swayVelocity * dt;
        },
        draw(ctx, w, h) {
          const c = kit.colors, wide = w > 640;
          const s = Math.min((h - 66) / 1.78, w / 2.6);
          const floor = h - 26, door = wide ? w * 0.66 : w * 0.7;
          const step = 0.17 * s, stepX = door - 0.62 * s;
          const v = weight.map(smooth);

          // 部屋と扉
          ctx.fillStyle = c.panel; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = c.strong; ctx.fillRect(0, floor, w, h - floor);
          ctx.fillStyle = F.shade(c.stone, 0.12); ctx.fillRect(stepX, floor - step, w - stepX, step);
          ctx.fillStyle = F.shade(c.stone, -0.12); ctx.fillRect(stepX, floor - step, w - stepX, 5);
          const doorTop = floor - step - 1.72 * s;
          ctx.fillStyle = F.shade(c.wood, -0.38); ctx.fillRect(door - 8, doorTop - 8, 0.98 * s + 16, 1.72 * s + 8);
          ctx.fillStyle = c.wood; ctx.fillRect(door, doorTop, 0.98 * s, 1.72 * s);
          ctx.strokeStyle = F.shade(c.wood, -0.3); ctx.lineWidth = 2;
          for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(door + i * 0.245 * s, doorTop); ctx.lineTo(door + i * 0.245 * s, floor - step); ctx.stroke(); }
          const knob = { x: door - 0.015 * s, y: floor - step - 0.86 * s };
          ctx.fillStyle = c.metal; ctx.fillRect(knob.x, knob.y - 5, 0.1 * s, 10);
          ctx.beginPath(); ctx.arc(knob.x, knob.y, 0.034 * s, 0, 7); ctx.fill();

          // 目標合わせ: 体を扉へ寄せる。IK: 足と手を合わせる
          const breath = Math.sin(time * 2.4);
          const ideal = door - 0.44 * s, clip = door - 0.80 * s;
          const x = lerp(clip, ideal, v[3]);
          const footY = floor - 0.08 * s;
          const near = { x: x - 0.27 * s, y: footY, angle: 0 };
          const far = { x: x + 0.13 * s, y: footY, angle: 0 };
          const onStep = (foot) => (foot.x > stepX - 0.03 * s ? step : 0);
          near.y -= onStep(near) * v[4]; far.y -= onStep(far) * v[4];
          const lean = 0.03 + (0.07 + breath * 0.018) * v[2];
          const hip = { x, y: floor - (F.hipHeight - 0.045) * s - breath * 0.006 * s * v[2] };
          const shoulder = { x: hip.x + Math.sin(lean) * 0.4 * s, y: hip.y - Math.cos(lean) * 0.395 * s };
          const clipHand = { x: shoulder.x + 0.4 * s, y: shoulder.y + 0.14 * s };
          const hand = { x: lerp(clipHand.x, knob.x - 0.01 * s, v[4]), y: lerp(clipHand.y, knob.y, v[4]) };
          const moth = { x: door - 0.75 * s + Math.sin(time * 0.9) * 0.55 * s, y: doorTop + 0.2 * s + Math.sin(time * 2.1) * 0.08 * s };
          const gaze = clamp(Math.atan2(shoulder.y - 0.2 * s - moth.y, Math.max(moth.x - x, 0.12 * s)), -0.2, 0.75) * v[4];
          const lamp = { x: shoulder.x + lerp(0.05, 0.3, v[1]) * s, y: shoulder.y + lerp(0.46, -0.12, v[1]) * s };
          const hair = 0.22 + clamp(sway, -0.7, 0.9) * v[5];
          const blink = v[6] > 0.5 && (time % 2.6) < 0.16;
          // ランタン
          if (v[1] > 0.01) {
            const swing = clamp(sway, -1, 1) * 0.5 * v[5];
            ctx.save(); ctx.globalAlpha = v[1]; ctx.translate(lamp.x, lamp.y); ctx.rotate(swing);
            const glow = ctx.createRadialGradient(0, 0.17 * s, 2, 0, 0.17 * s, 0.42 * s);
            glow.addColorStop(0, 'rgba(255,214,120,0.55)'); glow.addColorStop(1, 'rgba(255,214,120,0)');
            ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0.17 * s, 0.42 * s, 0, 7); ctx.fill();
            ctx.strokeStyle = c.metal; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0.07 * s, 0.045 * s, Math.PI, 0); ctx.stroke();
            ctx.fillStyle = c.metal; ctx.fillRect(-0.06 * s, 0.07 * s, 0.12 * s, 0.025 * s); ctx.fillRect(-0.06 * s, 0.225 * s, 0.12 * s, 0.025 * s);
            ctx.fillStyle = '#ffd978'; ctx.fillRect(-0.045 * s, 0.095 * s, 0.09 * s, 0.13 * s);
            ctx.restore();
          }

          const joints = F.draw(ctx, c, {
            scale: s, hip, lean, head: 0.02 - gaze * 0.45, hair, eyes: blink ? 'closed' : 'open',
            look: { x: 0.3, y: -gaze * 1.3 }, nearFoot: near, farFoot: far,
            nearArm: { hand, bend: 1 },
            farArm: v[1] > 0.01 ? { hand: lamp, bend: 1 } : { upper: 0.06, lower: 0.2 },
          });
          if (v[6] > 0.5) { // 笑った口
            const m = { x: joints.head.x + 0.092 * s, y: joints.head.y + 0.072 * s };
            ctx.fillStyle = F.shade(c.hot, -0.3); ctx.beginPath(); ctx.arc(m.x, m.y, 0.017 * s, 0, Math.PI); ctx.fill();
          }

          // 蝶
          if (v[4] > 0.01) {
            const flap = 0.35 + Math.abs(Math.sin(time * 9)) * 0.65; ctx.save(); ctx.globalAlpha = v[4]; ctx.translate(moth.x, moth.y); ctx.rotate(0.25);
            for (const side of [-1, 1]) {
              ctx.fillStyle = c.metal; ctx.beginPath(); ctx.ellipse(side * 9 * flap, -5, 9 * flap, 7, -side * 0.5, 0, 7); ctx.fill();
              ctx.fillStyle = c.glass; ctx.beginPath(); ctx.ellipse(side * 6 * flap, 5, 6 * flap, 5, side * 0.6, 0, 7); ctx.fill();
            }
            ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.moveTo(0, -8); ctx.lineTo(-4, -14); ctx.moveTo(0, -8); ctx.lineTo(4, -14); ctx.stroke();
            ctx.restore();
          }

          // 合っていない所に印
          const mark = (px, py, label, alpha, side) => {
            if (alpha < 0.05) return;
            ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = c.accent; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
            ctx.beginPath(); ctx.arc(px, py, 0.12 * s, 0, 7); ctx.stroke(); ctx.setLineDash([]);
            const [tx, ty] = side ? [px + side * (0.12 * s + 6), py] : [px + 0.06 * s, py - 0.12 * s - 12];
            kit.text(ctx, label, tx, ty, { size: 14, weight: 700, color: c.accent, align: side ? 'right' : 'center', halo: c.panel });
            ctx.restore();
          };
          mark(hand.x, hand.y, '届いていない', 1 - v[3], 0);
          mark(far.x + 0.03 * s, floor - 0.06 * s, '足がめり込む', v[3] * (1 - v[4]), -1);

          // 重ねた層の一覧
          const top = 22;
          if (wide) {
            LAYERS.forEach(([name], i) => {
              const y = top + 8 + i * 30, on = i < kit.values.layers;
              ctx.fillStyle = on ? c.hot : c.strong; ctx.beginPath(); ctx.arc(26, y, 11, 0, 7); ctx.fill();
              kit.text(ctx, String(i + 1), 26, y + 0.5, { size: 13, weight: 700, align: 'center', color: on ? '#fff' : c.muted });
              kit.text(ctx, name, 46, y, { size: 15, weight: on ? 700 : 400, color: on ? c.ink : c.muted });
            });
          } else {
            kit.text(ctx, `${kit.values.layers}  ${LAYERS[kit.values.layers - 1][0]}`, 14, top + 4, { size: 17, weight: 700, halo: c.panel });
          }
        },
      };
    },
  });
}
