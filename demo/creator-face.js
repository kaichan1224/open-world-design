// 形の混合と骨のつまみで、顔の頂点がどれだけ動くかを見せる図。
{
  const { lerp, clamp } = DemoKit;
  const F = DemoFace;
  const OUTLINE_CHOICES = [[0, 'たまご'], [2, '丸顔'], [5, 'ハート'], [4, 'ベース']];
  const EYE_CHOICES = [[0, 'ぱっちり'], [1, 'つり目'], [2, 'たれ目'], [8, '細目']];
  const SEGMENTS = 40, RINGS = 7;

  // 閉じた線を、角度で等分した点に直す。どの輪郭でも同じ番号の点が同じ場所を指す
  const ringOf = (outline) => {
    const side = [[0, -118], [48, -110], [78, -84], ...outline];
    const full = [...side, ...F.mirror(side).slice(1, -1)];
    const center = [0, 0], points = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const angle = i / SEGMENTS * Math.PI * 2 - Math.PI / 2, dx = Math.cos(angle), dy = Math.sin(angle);
      let best = 0;
      for (let j = 0; j < full.length; j++) {
        const a = full[j], b = full[(j + 1) % full.length], ex = b[0] - a[0], ey = b[1] - a[1];
        const det = dx * ey - dy * ex; if (Math.abs(det) < 1e-6) continue;
        const t = ((a[0] - center[0]) * ey - (a[1] - center[1]) * ex) / det, u = ((a[0] - center[0]) * dy - (a[1] - center[1]) * dx) / det;
        if (t > 0 && u >= -0.001 && u <= 1.001) best = Math.max(best, t);
      }
      points.push([dx * best, dy * best]);
    }
    return points;
  };
  /** 顔の頂点を作る。輪郭の輪と、目のまわりの輪。並びは、どの顔でも同じ */
  const vertices = (recipe, at, open) => {
    const list = [], ring = ringOf(at.outline);
    for (let r = 1; r <= RINGS; r++) for (const [x, y] of ring) list.push([x * r / RINGS, y * r / RINGS]);
    for (const side of [1, -1]) for (let loop = 0; loop < 3; loop++) {
      const eye = at.eye.slice(0, 8).map((p) => [...p]);
      for (const i of [1, 2, 3]) eye[i][1] = lerp(eye[8 - i][1] - 1, eye[i][1], open);
      for (const [x, y] of eye) list.push([side * (at.eyeX + x * (1 + loop * 0.24)), at.eyeY + y * (1 + loop * 0.34)]);
    }
    return list;
  };

  DemoKit.mount('creator-face', {
    label: '顔の網目。形を混ぜたり骨を動かしたりすると、動いた頂点が色で分かる',
    height: (w) => (w < 560 ? 430 : 480),
    controls: [
      { id: 'outline', type: 'choice', label: '輪郭の形2', value: 2, options: OUTLINE_CHOICES.slice(1) },
      { id: 'outlineBlend', type: 'range', label: '輪郭: 形1から形2へ', min: 0, max: 100, step: 1, value: 70, unit: '%' },
      { id: 'eye', type: 'choice', label: '目の形2', value: 1, options: EYE_CHOICES.slice(1) },
      { id: 'eyeBlend', type: 'range', label: '目: 形1から形2へ', min: 0, max: 100, step: 1, value: 50, unit: '%' },
      { id: 'size', type: 'range', label: '骨: 目の大きさ', min: -50, max: 50, step: 1, value: 0 },
      { id: 'brow', type: 'range', label: '骨: 眉の高さ', min: -50, max: 50, step: 1, value: 0 },
      { id: 'blink', type: 'range', label: '目を閉じる', min: 0, max: 100, step: 1, value: 0, unit: '%' },
      { id: 'fit', type: 'toggle', label: '目の開きに合わせて弱める', value: true },
      { id: 'limit', type: 'toggle', label: '眉と目のすき間を守る', value: true },
    ],
    create(kit) {
      const base = F.createRecipe(), standard = F.layoutOf(base), origin = vertices(base, standard, 1);
      const standardOpening = standard.eye[6][1] - standard.eye[2][1];
      return {
        draw(ctx, w, h) {
          const v = kit.values, c = kit.colors, r = F.createRecipe();
          r.Hair = 0; r.OutlineB = v.outline; r.OutlineBlend = v.outlineBlend; r.EyeB = v.eye; r.EyeBlend = v.eyeBlend; r.EyeSize = 50 + v.size; r.BrowHeight = 50 + v.brow;
          const at = F.layoutOf(r), raw = -32 - 10 * F.signed(r, 'BrowHeight');
          const top = Math.min(...at.eye.map((p) => p[1]));
          if (!v.limit) at.browY = raw;
          const opening = at.eye[6][1] - at.eye[2][1];
          // まばたきの変形は、標準の目を閉じる量で作ってある
          const amount = v.blink / 100 * (v.fit ? 1 : standardOpening / opening), open = 1 - amount;
          const now = vertices(r, at, open), scale = Math.min(w / 215, h / 268), cx = w / 2, cy = h * 0.5 + 4 * scale;
          ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.lineJoin = 'round';
          const skin = F.css(F.colorOf(r, 'Skin'));
          ctx.beginPath(); for (let i = 0; i < SEGMENTS; i++) { const p = now[(RINGS - 1) * SEGMENTS + i]; ctx[i ? 'lineTo' : 'moveTo'](...p); } ctx.closePath(); ctx.fillStyle = skin; ctx.fill();

          // 輪郭の網
          ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(110,66,52,.42)'; ctx.beginPath();
          for (let ring = 0; ring < RINGS; ring++) for (let i = 0; i < SEGMENTS; i++) {
            const a = now[ring * SEGMENTS + i], b = now[ring * SEGMENTS + (i + 1) % SEGMENTS];
            ctx.moveTo(...a); ctx.lineTo(...b);
            if (ring) { ctx.moveTo(...a); ctx.lineTo(...now[(ring - 1) * SEGMENTS + i]); }
          }
          ctx.stroke();
          const eyeStart = RINGS * SEGMENTS, crossed = open < -0.02;
          for (let side = 0; side < 2; side++) {
            const loop = (n) => now.slice(eyeStart + side * 24 + n * 8, eyeStart + side * 24 + n * 8 + 8);
            const outer = loop(2); ctx.beginPath(); outer.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p)); ctx.closePath(); ctx.fillStyle = skin; ctx.fill();
            ctx.beginPath(); for (let n = 0; n < 3; n++) loop(n).forEach((p, i, all) => { ctx.moveTo(...p); ctx.lineTo(...all[(i + 1) % 8]); if (n) { ctx.moveTo(...p); ctx.lineTo(...loop(n - 1)[i]); } }); ctx.stroke();
            const inner = loop(0);
            if (open > 0.03) {
              ctx.save(); ctx.beginPath(); F.curve(ctx, inner.slice(0, 5)); F.curve(ctx, [inner[4], inner[5], inner[6], inner[7], inner[0]], false); ctx.closePath(); ctx.fillStyle = '#f5fbff'; ctx.fill(); ctx.clip();
              const s = side ? -1 : 1; ctx.beginPath(); ctx.ellipse(s * at.eyeX, at.eyeY, 15, Math.min(20, opening / 2 + 1), 0, 0, F.TAU); ctx.fillStyle = F.css(F.colorOf(r, 'IrisLeft')); ctx.fill(); ctx.beginPath(); ctx.ellipse(s * at.eyeX, at.eyeY, 6, 8, 0, 0, F.TAU); ctx.fillStyle = '#12304a'; ctx.fill(); ctx.restore();
            }
            ctx.fillStyle = crossed ? c.hot : '#3a1a18'; F.taper(ctx, inner.slice(0, 5), [1, 3, 4, 4.4, 2]); ctx.fill();
            ctx.strokeStyle = '#3a1a18'; ctx.lineWidth = 1; ctx.beginPath(); F.curve(ctx, [inner[4], inner[5], inner[6], inner[7], inner[0]]); ctx.stroke(); ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(110,66,52,.42)';
          }
          // 眉
          const isBrowHit = at.browY > at.eyeY + top - 4;
          for (const s of [1, -1]) { ctx.save(); ctx.translate(s * at.browX, at.browY); ctx.scale(s, 1); F.taper(ctx, F.BROWS[0].points, F.BROWS[0].widths); ctx.fillStyle = isBrowHit ? c.hot : '#6a4a38'; ctx.fill(); ctx.restore(); }
          ctx.strokeStyle = '#7a4436'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-12, at.mouthY - 1); ctx.quadraticCurveTo(0, at.mouthY + 4, 12, at.mouthY - 1); ctx.moveTo(-1, at.noseY - 3); ctx.lineTo(4, at.noseY + 1); ctx.lineTo(-1, at.noseY + 2); ctx.stroke();

          // 標準の顔から動いた頂点だけを、動いた量の色と線で示す
          let moved = 0, farthest = 0;
          now.forEach((p, i) => {
            const d = Math.hypot(p[0] - origin[i][0], p[1] - origin[i][1]);
            farthest = Math.max(farthest, d);
            if (d < 0.25) return;
            moved++;
            ctx.globalAlpha = clamp(0.35 + d / 8, 0, 1); ctx.strokeStyle = ctx.fillStyle = c.hot; ctx.lineWidth = 1.1;
            ctx.beginPath(); ctx.moveTo(...origin[i]); ctx.lineTo(...p); ctx.stroke(); ctx.beginPath(); ctx.arc(p[0], p[1], 0.9 + clamp(d / 6), 0, F.TAU); ctx.fill();
          });
          ctx.globalAlpha = 1; ctx.restore();
          const parts = [`${now.length}頂点のうち${moved}個が動き、最も動いた頂点は${farthest.toFixed(1)}mm。並びと数は、どの顔でも同じです。`];
          if (crossed) parts.push('上まぶたが下まぶたを突き抜けています。細い目に、標準の目を閉じる変形をそのまま足したためです。');
          if (isBrowHit) parts.push('眉が目に重なっています。');
          else if (v.limit && Math.abs(raw - at.browY) > 0.1) parts.push('眉は、目にぶつかる手前で止めています。');
          kit.status(parts.join(''));
        },
      };
    },
  });
}
