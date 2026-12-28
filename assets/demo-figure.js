// 動きの図で共通に使う人物。関節の位置を渡すと、アニメ調の人を横から描く。
// 長さはメートルで考え、scale（1m が何画素か）で画面の大きさに直す。角度はラジアン、前へ倒す向きが正。
const DemoFigure = (() => {
  const { clamp, lerp, twoBone } = DemoKit;
  const BODY = { thigh: 0.40, shin: 0.36, ankle: 0.08, torso: 0.46, neck: 0.07, head: 0.134, upperArm: 0.25, foreArm: 0.23, foot: 0.2 };

  // 色を暗く、または明るくする。amount が負なら暗い
  const shade = (color, amount) => {
    const hex = color.replace('#', '');
    if (!/^[0-9a-f]{3,8}$/i.test(hex)) return color;
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
    const goal = amount < 0 ? 0 : 255, t = Math.abs(amount);
    const part = (i) => Math.round(lerp(parseInt(full.slice(i, i + 2), 16), goal, t));
    return `rgb(${part(0)},${part(2)},${part(4)})`;
  };
  const dir = (angle) => ({ x: Math.sin(angle), y: Math.cos(angle) }); // 0 で真下、正で前
  const add = (p, d, k) => ({ x: p.x + d.x * k, y: p.y + d.y * k });

  function shape(ctx, color, width, build) {
    ctx.beginPath(); build(ctx); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = shade(color, -0.42); ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke();
  }
  // 太さの違う2つの円をつないだ、腕や脚の形
  function limb(ctx, a, b, ra, rb, color, line) {
    const t = Math.atan2(b.y - a.y, b.x - a.x);
    shape(ctx, color, line, (c) => {
      c.arc(a.x, a.y, ra, t + Math.PI / 2, t - Math.PI / 2);
      c.arc(b.x, b.y, rb, t - Math.PI / 2, t + Math.PI / 2);
    });
  }

  function drawLeg(ctx, p, hip, side, s, colors, isFar) {
    const tone = isFar ? -0.2 : 0;
    const foot = p[side];
    const ankle = { x: foot.x, y: foot.y };
    const leg = twoBone(hip, ankle, BODY.thigh * s * p.legs, BODY.shin * s * p.legs, foot.bend || -1);
    const line = Math.max(1, s * 0.009);
    const skin = shade(colors.skin, tone), boot = shade(colors.wood, tone - 0.12), pants = shade(colors.cloth, tone - 0.3);
    limb(ctx, hip, leg.middle, 0.082 * s, 0.056 * s, skin, line);
    limb(ctx, leg.middle, leg.end, 0.055 * s, 0.038 * s, skin, line);
    limb(ctx, hip, { x: lerp(hip.x, leg.middle.x, 0.62), y: lerp(hip.y, leg.middle.y, 0.62) }, 0.09 * s, 0.079 * s, pants, line);
    // ブーツ。すねの途中から足首まで
    const top = { x: lerp(leg.middle.x, leg.end.x, 0.42), y: lerp(leg.middle.y, leg.end.y, 0.42) };
    limb(ctx, top, leg.end, 0.057 * s, 0.047 * s, boot, line);
    ctx.save();
    ctx.translate(leg.end.x, leg.end.y); ctx.rotate(foot.angle || 0);
    const f = s;
    shape(ctx, boot, line, (c) => {
      c.moveTo(-0.052 * f, -0.03 * f); c.lineTo(-0.058 * f, 0.075 * f); c.lineTo(0.135 * f, 0.075 * f);
      c.quadraticCurveTo(0.155 * f, 0.035 * f, 0.1 * f, 0.022 * f); c.quadraticCurveTo(0.055 * f, 0.01 * f, 0.045 * f, -0.03 * f);
    });
    ctx.fillStyle = shade(colors.wood, -0.55); ctx.fillRect(-0.062 * f, 0.062 * f, 0.205 * f, 0.02 * f);
    ctx.restore();
    return { knee: leg.middle, ankle: leg.end };
  }

  function drawArm(ctx, p, shoulder, side, s, colors, isFar) {
    const tone = isFar ? -0.2 : 0;
    const arm = p[side];
    const line = Math.max(1, s * 0.009);
    let elbow, wrist;
    if (arm.hand) {
      const solved = twoBone(shoulder, arm.hand, BODY.upperArm * s, BODY.foreArm * s, arm.bend || 1);
      elbow = solved.middle; wrist = solved.end;
    } else {
      elbow = add(shoulder, dir(arm.upper || 0), BODY.upperArm * s);
      wrist = add(elbow, dir(arm.lower ?? arm.upper ?? 0), BODY.foreArm * s);
    }
    const sleeve = shade(colors.cloth, tone), skin = shade(colors.skin, tone);
    limb(ctx, elbow, wrist, 0.037 * s, 0.03 * s, skin, line);
    shape(ctx, skin, line, (c) => c.arc(wrist.x, wrist.y, 0.04 * s, 0, 7));
    limb(ctx, shoulder, elbow, 0.057 * s, 0.05 * s, sleeve, line);
    const cuff = { x: lerp(elbow.x, wrist.x, 0.25), y: lerp(elbow.y, wrist.y, 0.25) };
    limb(ctx, elbow, cuff, 0.05 * s, 0.049 * s, sleeve, line);
    return { elbow, wrist };
  }

  function drawTorso(ctx, hip, chest, s, colors) {
    const t = Math.atan2(chest.x - hip.x, hip.y - chest.y);
    const line = Math.max(1, s * 0.009), length = Math.hypot(chest.x - hip.x, chest.y - hip.y);
    ctx.save();
    ctx.translate(hip.x, hip.y); ctx.rotate(t);
    shape(ctx, shade(colors.cloth, -0.3), line, (c) => {
      c.moveTo(-0.088 * s, 0.07 * s); c.lineTo(0.082 * s, 0.07 * s); c.lineTo(0.078 * s, -0.1 * s); c.lineTo(-0.08 * s, -0.1 * s);
    });
    // 上着。すそが少し広がる
    shape(ctx, colors.cloth, line, (c) => {
      c.moveTo(-0.105 * s, 0.0);
      c.quadraticCurveTo(0, 0.03 * s, 0.1 * s, 0.0);
      c.quadraticCurveTo(0.07 * s, -length * 0.35, 0.095 * s, -length * 0.62);
      c.quadraticCurveTo(0.1 * s, -length * 0.88, 0.035 * s, -length * 1.02);
      c.lineTo(-0.045 * s, -length * 1.02);
      c.quadraticCurveTo(-0.105 * s, -length * 0.85, -0.09 * s, -length * 0.55);
      c.quadraticCurveTo(-0.075 * s, -length * 0.3, -0.105 * s, 0.0);
    });
    ctx.fillStyle = shade(colors.wood, -0.2); ctx.fillRect(-0.083 * s, -length * 0.3, 0.158 * s, 0.03 * s);
    ctx.fillStyle = colors.hot; ctx.fillRect(0.045 * s, -length * 0.3 - 0.004 * s, 0.03 * s, 0.038 * s);
    ctx.restore();
  }

  function drawHead(ctx, p, neck, tilt, s, colors) {
    const r = BODY.head * s, line = Math.max(1, s * 0.009);
    const hair = colors.hair, dark = shade(hair, -0.28);
    ctx.save();
    ctx.translate(neck.x, neck.y); ctx.rotate(tilt); ctx.translate(0.02 * s, -r * 1.02);

    // 束ねた髪。体が動くと後ろへ流れる。頭の傾きは打ち消し、重力の向きにそろえる
    const swing = clamp(p.hair ?? 0.25, -0.6, 1.7);
    ctx.save();
    ctx.translate(-r * 0.92, -r * 0.42); ctx.rotate(-tilt + swing);
    shape(ctx, dark, line, (c) => {
      c.moveTo(r * 0.18, -r * 0.18);
      c.bezierCurveTo(-r * 0.75, -r * 0.1, -r * 0.72, r * 1.1, -r * 0.2, r * 2.15);
      c.bezierCurveTo(-r * 0.12, r * 1.45, r * 0.42, r * 0.9, r * 0.26, r * 0.12);
    });
    ctx.restore();
    ctx.fillStyle = colors.hot; ctx.beginPath(); ctx.arc(-r * 0.92, -r * 0.42, r * 0.2, 0, 7); ctx.fill();

    shape(ctx, dark, line, (c) => c.ellipse(-r * 0.12, -r * 0.12, r * 1.04, r * 1.02, 0, 0, 7));
    // 顔。横顔よりわずかにこちらを向ける
    shape(ctx, colors.skin, line, (c) => {
      c.moveTo(r * 0.55, -r * 0.72);
      c.quadraticCurveTo(r * 0.92, -r * 0.3, r * 0.86, r * 0.1);
      c.lineTo(r * 0.98, r * 0.32); c.lineTo(r * 0.86, r * 0.42);
      c.quadraticCurveTo(r * 0.86, r * 0.72, r * 0.6, r * 0.92);
      c.quadraticCurveTo(r * 0.36, r * 1.0, r * 0.02, r * 0.66);
      c.quadraticCurveTo(-r * 0.22, r * 0.4, -r * 0.2, -r * 0.1);
      c.quadraticCurveTo(-r * 0.1, -r * 0.75, r * 0.55, -r * 0.72);
    });
    ctx.fillStyle = 'rgba(235,110,110,0.32)'; ctx.beginPath(); ctx.ellipse(r * 0.38, r * 0.46, r * 0.16, r * 0.085, 0, 0, 7); ctx.fill();
    const look = p.look || { x: 0, y: 0 };
    const eye = { x: r * 0.52, y: r * 0.16 };
    ctx.lineCap = 'round';
    if (p.eyes === 'closed') {
      ctx.strokeStyle = shade(hair, -0.6); ctx.lineWidth = r * 0.09;
      ctx.beginPath(); ctx.moveTo(eye.x - r * 0.17, eye.y); ctx.quadraticCurveTo(eye.x, eye.y + r * 0.13, eye.x + r * 0.17, eye.y); ctx.stroke();
    } else {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(eye.x, eye.y, r * 0.17, r * 0.28, 0, 0, 7); ctx.fill();
      const iris = { x: eye.x + clamp(look.x, -1, 1) * r * 0.07 + r * 0.03, y: eye.y + clamp(look.y, -1, 1) * r * 0.09 };
      ctx.fillStyle = shade(colors.accent, -0.1); ctx.beginPath(); ctx.ellipse(iris.x, iris.y, r * 0.115, r * 0.21, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b1b28'; ctx.beginPath(); ctx.ellipse(iris.x, iris.y + r * 0.02, r * 0.055, r * 0.11, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(iris.x + r * 0.05, iris.y - r * 0.09, r * 0.048, 0, 7); ctx.fill();
      ctx.strokeStyle = shade(hair, -0.6); ctx.lineWidth = r * 0.095;
      ctx.beginPath(); ctx.moveTo(eye.x - r * 0.21, eye.y - r * 0.15); ctx.quadraticCurveTo(eye.x + r * 0.02, eye.y - r * 0.38, eye.x + r * 0.2, eye.y - r * 0.19); ctx.stroke();
    }
    ctx.strokeStyle = shade(hair, -0.35); ctx.lineWidth = r * 0.055;
    ctx.beginPath(); ctx.moveTo(eye.x - r * 0.17, eye.y - r * 0.42); ctx.quadraticCurveTo(eye.x + r * 0.05, eye.y - r * 0.53, eye.x + r * 0.22, eye.y - r * 0.43); ctx.stroke();
    ctx.strokeStyle = shade(colors.skin, -0.5); ctx.lineWidth = r * 0.055;
    ctx.beginPath(); ctx.moveTo(r * 0.6, r * 0.63); ctx.quadraticCurveTo(r * 0.7, r * 0.67, r * 0.78, r * 0.61); ctx.stroke();

    // 前髪と、耳を隠す横の束
    shape(ctx, hair, line, (c) => {
      c.moveTo(-r * 0.95, r * 0.05);
      c.bezierCurveTo(-r * 1.2, -r * 0.95, -r * 0.2, -r * 1.35, r * 0.45, -r * 1.02);
      c.bezierCurveTo(r * 0.85, -r * 0.85, r * 0.98, -r * 0.4, r * 0.93, -r * 0.02);
      c.quadraticCurveTo(r * 0.82, -r * 0.28, r * 0.66, -r * 0.4);
      c.quadraticCurveTo(r * 0.62, -r * 0.16, r * 0.42, -r * 0.02);
      c.quadraticCurveTo(r * 0.42, -r * 0.3, r * 0.3, -r * 0.42);
      c.quadraticCurveTo(r * 0.2, -r * 0.05, r * 0.16, r * 0.5);
      c.quadraticCurveTo(r * 0.02, r * 0.62, -r * 0.06, r * 0.82);
      c.quadraticCurveTo(-r * 0.22, r * 0.4, -r * 0.3, r * 0.16);
      c.quadraticCurveTo(-r * 0.6, r * 0.32, -r * 0.95, r * 0.05);
    });
    ctx.strokeStyle = shade(hair, 0.42); ctx.lineWidth = r * 0.11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.72); ctx.quadraticCurveTo(r * 0.02, -r * 0.98, r * 0.5, -r * 0.7); ctx.stroke();
    ctx.restore();
  }

  /**
   * 人を1人描く。位置はすべて画素。
   * pose: { scale, facing: 1|-1, hip: {x,y}, lean, head, hair, eyes, look,
   *         nearFoot: {x,y,angle}, farFoot, nearArm: {upper,lower} または {hand:{x,y},bend}, farArm, legs }
   * 足の x,y は足首の位置。戻り値は、図に印を付けるための関節の位置。
   */
  function draw(ctx, colors, pose) {
    const s = pose.scale, face = pose.facing || 1;
    const local = (q) => q && { ...q, x: (q.x - pose.hip.x) * face, y: q.y - pose.hip.y };
    const arm = (a = {}) => (a.hand ? { ...a, hand: local(a.hand) } : a);
    const p = {
      legs: 1, ...pose, nearFoot: local(pose.nearFoot), farFoot: local(pose.farFoot),
      nearArm: arm(pose.nearArm), farArm: arm(pose.farArm),
    };
    const lean = pose.lean || 0;
    const up = { x: Math.sin(lean), y: -Math.cos(lean) };
    const hip = { x: 0, y: 0 };
    const chest = add(hip, up, BODY.torso * s);
    const shoulder = add(hip, up, (BODY.torso - 0.065) * s);
    const neck = add(chest, up, BODY.neck * 0.6 * s);
    const line = Math.max(1, s * 0.009);

    ctx.save();
    ctx.translate(pose.hip.x, pose.hip.y); ctx.scale(face, 1);
    const farHand = drawArm(ctx, p, { x: shoulder.x + 0.015 * s, y: shoulder.y }, 'farArm', s, colors, true);
    const farLeg = drawLeg(ctx, p, { x: hip.x + 0.012 * s, y: hip.y + 0.02 * s }, 'farFoot', s, colors, true);
    const nearLeg = drawLeg(ctx, p, { x: hip.x - 0.006 * s, y: hip.y + 0.02 * s }, 'nearFoot', s, colors, false);
    limb(ctx, chest, neck, 0.045 * s, 0.042 * s, shade(colors.skin, -0.12), line);
    drawTorso(ctx, hip, chest, s, colors);
    drawHead(ctx, p, neck, (pose.head ?? lean * 0.25), s, colors);
    // 首巻き
    limb(ctx, add(chest, { x: -1, y: 0 }, 0.045 * s), add(chest, { x: 1, y: 0 }, 0.05 * s), 0.036 * s, 0.034 * s, colors.hot, line);
    const nearHand = drawArm(ctx, p, shoulder, 'nearArm', s, colors, false);
    ctx.restore();

    const world = (q) => ({ x: pose.hip.x + q.x * face, y: pose.hip.y + q.y });
    return {
      hip: pose.hip, chest: world(chest), neck: world(neck), shoulder: world(shoulder),
      head: world(add(neck, { x: Math.sin(pose.head ?? lean * 0.25), y: -Math.cos(pose.head ?? lean * 0.25) }, BODY.head * s)),
      nearKnee: world(nearLeg.knee), nearAnkle: world(nearLeg.ankle), farKnee: world(farLeg.knee), farAnkle: world(farLeg.ankle),
      nearHand: world(nearHand.wrist), nearElbow: world(nearHand.elbow), farHand: world(farHand.wrist),
    };
  }

  /**
   * 歩きと走りの足。phase は 0〜1 で1周。長さはメートルで返す。
   * stride は、片足が地面に付いている間に後ろへ流れる長さ。x は腰から前、y は床から上。
   */
  function gait(phase, { stride, lift, stance }) {
    const one = (offset) => {
      const t = (((phase + offset) % 1) + 1) % 1;
      if (t < stance) {
        const u = t / stance;
        const off = clamp((u - 0.72) / 0.28) * 0.55; // かかとが上がる間は、つま先を軸に回す
        return { x: lerp(stride / 2, -stride / 2, u), y: 0.107 * off, angle: lerp(-0.22, 0, clamp(u * 5)) + off, isDown: true };
      }
      const u = (t - stance) / (1 - stance), ease = u * u * (3 - 2 * u);
      return { x: lerp(-stride / 2, stride / 2, ease), y: Math.sin(Math.PI * u) * lift * (1.25 - 0.5 * u) + 0.059 * (1 - u) * (1 - u), angle: lerp(0.95, -0.25, ease), isDown: false };
    };
    return { near: one(0), far: one(0.5) };
  }

  /** 立ち姿の腰の高さ（足首の高さを含む）。膝をわずかに曲げておく */
  const hipHeight = BODY.thigh + BODY.shin + BODY.ankle + 0.012;
  return { draw, gait, shade, BODY, hipHeight };
})();
