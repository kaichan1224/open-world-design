// 肌から化粧までの層を1枚ずつ並べ、重ねた結果の1枚と見比べる図。
{
  const { clamp, lerp } = DemoKit;
  const F = DemoFace;
  // 1行が1つの始まり: 柄の番号、位置、大きさ、角度、左右対称、色
  const PAINTS = [
    { name: '頬の線', stamp: 6, at: [81, 57, 34, 0, 1], color: [49, 10, 8] },
    { name: 'はね線', stamp: 4, at: [81, 42, 26, 0, 1], color: [1, 12, 5] },
    { name: '花びら', stamp: 11, at: [79, 59, 28, 0, 0], color: [70, 9, 11] },
    { name: '三日月', stamp: 9, at: [50, 17, 26, 0, 0], color: [17, 9, 12] },
  ];
  const LAYERS = ['肌の色', '質感', '血色と影', '枠1', '枠2', '枠3'];
  const SLOT_LAYER = 3;
  let area = null; // 焼いた顔の置き場所。描くたびに決まり、指の判定でも使う

  DemoKit.mount('creator-texture', {
    label: '肌から化粧までの6つの層と、1枚に焼いた結果。右の顔を指で押すと化粧が動く',
    height: (w) => (w < 620 ? 560 : 430),
    controls: [
      { id: 'paint', type: 'choice', label: '枠1の柄', value: 0, options: PAINTS.map((p, i) => [i, p.name]) },
      { id: 'size', type: 'range', label: '大きさ', min: 6, max: 90, step: 1, value: 34 },
      { id: 'angle', type: 'range', label: '角度', min: 0, max: 355, step: 5, value: 0, unit: '度' },
      { id: 'opacity', type: 'range', label: '濃さ', min: 0, max: 100, step: 1, value: 90, unit: '%' },
      { id: 'metal', type: 'range', label: '金属', min: 0, max: 10, step: 1, value: 0 },
      { id: 'mirror', type: 'toggle', label: '左右対称', value: true },
      { id: 'above', type: 'toggle', label: '枠1をいちばん上にする', value: false },
      { id: 'lines', type: 'toggle', label: '柄の枠と折り返しの線', value: true },
    ],
    grab: (x, y) => area && x > area.x && x < area.x + area.w && y > area.y && y < area.y + area.h,
    create(kit) {
      const recipe = F.createRecipe();
      Object.assign(recipe, { Hair: 0, SkinTexture: 2, SkinTextureAmount: 8 });
      // 枠2: ぼかしたチーク、枠3: ほくろ。枠1と重なる位置に置き、順番の違いが見えるようにする
      Object.assign(recipe, { Makeup1: 5, M1X: 79, M1Y: 59, M1Size: 42, M1Opacity: 78, M1Hue: 1, M1Chroma: 10, M1Light: 10, M1IsSymmetric: 1 });
      Object.assign(recipe, { Makeup2: 1, M2X: 63, M2Y: 66, M2Size: 3, M2Opacity: 100, M2Hue: 8, M2Chroma: 4, M2Light: 4, M2IsSymmetric: 0 });
      let paint = -1, position = [81, 57];

      const outlinePath = (ctx) => { const o = F.outlineOf(recipe); ctx.beginPath(); ctx.moveTo(-o[0][0], -60); ctx.bezierCurveTo(-o[0][0], -150, o[0][0], -150, o[0][0], -60); ctx.lineTo(...o[0]); F.curve(ctx, [...o, ...F.mirror(o).slice(1)], false); ctx.closePath(); };
      const orderOf = () => (kit.values.above ? [1, 2, 0] : [0, 1, 2]);
      const skin = () => F.colorOf(recipe, 'Skin');

      const drawLayer = (ctx, index) => {
        ctx.save(); outlinePath(ctx);
        if (index === 0) { ctx.fillStyle = F.css(skin()); ctx.fill(); }
        ctx.clip();
        if (index === 1) { const random = DemoKit.random(182); ctx.fillStyle = F.css(F.shadeOf(skin(), true, 3), 0.42); for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.arc(lerp(-84, 84, random()), lerp(-128, 118, random()), 1.3 * (0.6 + random()), 0, F.TAU); ctx.fill(); } }
        if (index === 2) {
          for (const k of [-1, 1]) { const g = ctx.createRadialGradient(k * 52, 44, 2, k * 52, 44, 30); g.addColorStop(0, F.css(F.fit({ l: skin().l * 0.9, c: skin().c + 0.08, h: 22 }), 0.62)); g.addColorStop(1, F.css(skin(), 0)); ctx.fillStyle = g; ctx.fillRect(-100, 0, 200, 90); }
          ctx.fillStyle = F.css(F.fit({ l: 0.72, c: 0.12, h: 22 }), 0.75); ctx.beginPath(); ctx.ellipse(0, 78, 13, 4, 0, 0, F.TAU); ctx.fill();
        }
        if (index >= SLOT_LAYER) F.drawMakeup(ctx, recipe, orderOf()[index - SLOT_LAYER], false);
        ctx.restore();
      };

      const move = (p) => {
        const x = (p.x - area.cx) / area.scale, y = (p.y - area.cy) / area.scale;
        position = [clamp(Math.round(50 + x / 1.8), 0, 100), clamp(Math.round((y + 70) / 1.9), 0, 100)];
        kit.redraw();
      };

      return {
        down: move, move,
        draw(ctx, w, h) {
          const v = kit.values, c = kit.colors;
          if (paint !== v.paint) {
            // 柄を替えたら、その柄が似合う場所から始める
            const next = PAINTS[v.paint]; position = next.at.slice(0, 2);
            if (paint >= 0) { kit.set('size', next.at[2]); kit.set('mirror', Boolean(next.at[4])); }
            paint = v.paint;
          }
          const [hue, chroma, light] = PAINTS[paint].color;
          Object.assign(recipe, { Makeup0: PAINTS[paint].stamp, M0X: position[0], M0Y: position[1], M0Size: v.size, M0Angle: Math.round(v.angle / 5), M0Opacity: v.opacity, M0Metal: v.metal, M0IsSymmetric: v.mirror ? 1 : 0, M0Hue: hue, M0Chroma: chroma, M0Light: light });

          const isNarrow = w < 620, cardsWidth = isNarrow ? w : w * 0.56, cardsHeight = isNarrow ? h * 0.41 : h;
          const scale = Math.min((isNarrow ? w * 0.8 : w * 0.38) / 190, (isNarrow ? h * 0.46 : h * 0.78) / 262);
          area = { w: 210 * scale, h: 270 * scale, scale, cx: isNarrow ? w / 2 : w * 0.79, cy: isNarrow ? h * 0.745 : h * 0.54 };
          area.x = area.cx - area.w / 2; area.y = area.cy - area.h / 2;

          // 下の層を奥に、上の層を手前に。横から見たカードのように並べる
          const cardScale = Math.min(cardsWidth / 620, cardsHeight / (isNarrow ? 370 : 330)), step = (cardsWidth - 60 * cardScale) / LAYERS.length;
          LAYERS.forEach((name, i) => {
            const x = step * (i + 0.5) + 30 * cardScale, y = cardsHeight * 0.5 + (isNarrow ? 4 : 6), slot = i >= SLOT_LAYER ? orderOf()[i - SLOT_LAYER] : -1, isActive = slot === 0;
            ctx.save(); ctx.translate(x, y); ctx.transform(0.45 * cardScale, -0.14 * cardScale, 0, cardScale, 0, 0);
            ctx.beginPath(); ctx.roundRect(-104, -142, 208, 284, 8); ctx.fillStyle = c.page; ctx.globalAlpha = 0.7; ctx.fill(); ctx.globalAlpha = 1;
            ctx.strokeStyle = isActive ? c.hot : c.line; ctx.lineWidth = isActive ? 4 : 2; ctx.stroke();
            outlinePath(ctx); ctx.strokeStyle = c.line; ctx.lineWidth = 2; ctx.stroke();
            drawLayer(ctx, i); ctx.restore();
            const label = slot >= 0 ? `枠${slot + 1}` : name;
            kit.text(ctx, label, x, y + 142 * cardScale + (isNarrow ? 22 : 34), { size: isNarrow ? 12 : 14, align: 'center', weight: isActive ? 700 : 400, color: isActive ? c.ink : c.muted });
          });
          kit.text(ctx, isNarrow ? '下の層から上の層へ' : '下の層から上の層へ順に塗る', isNarrow ? 12 : 18, isNarrow ? 20 : 28, { size: 13, color: c.muted });

          // 焼いた1枚
          ctx.save(); ctx.translate(area.cx, area.cy); ctx.scale(scale, scale);
          for (let i = 0; i < LAYERS.length; i++) drawLayer(ctx, i);
          outlinePath(ctx); ctx.strokeStyle = F.css(F.lineOf(skin())); ctx.lineWidth = 1.5; ctx.stroke();
          const at = F.layoutOf(recipe); for (const k of [1, -1]) F.drawEye(ctx, recipe, at, k, F.MOODS.calm, null);
          for (const k of [1, -1]) { ctx.save(); ctx.translate(k * at.browX, at.browY); ctx.scale(k, 1); F.taper(ctx, F.BROWS[0].points, F.BROWS[0].widths); ctx.fillStyle = F.css(F.colorOf(recipe, 'Brow')); ctx.fill(); ctx.restore(); }
          ctx.strokeStyle = F.css(F.lineOf(skin())); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-12, 77); ctx.quadraticCurveTo(0, 82, 12, 77); ctx.stroke();
          if (v.lines) {
            const m = F.makeupAt(recipe, 0);
            ctx.strokeStyle = c.accent; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
            if (v.mirror) { ctx.beginPath(); ctx.moveTo(0, -134); ctx.lineTo(0, 128); ctx.stroke(); }
            for (const k of v.mirror ? [1, -1] : [1]) { ctx.save(); ctx.scale(k, 1); ctx.translate(m.x, m.y); ctx.rotate(m.angle); if (k === 1) ctx.setLineDash([]); ctx.strokeRect(-m.size, -m.size, m.size * 2, m.size * 2); ctx.restore(); ctx.setLineDash([5, 4]); }
          }
          ctx.restore();
          kit.text(ctx, '焼いた1枚', area.cx, area.cy - 139 * scale - 6, { size: 14, align: 'center', weight: 700, color: c.ink });

          const order = orderOf().map((slot) => `枠${slot + 1}`).join('、');
          kit.status(`塗る順番は ${order}。編集中は値が変わったときだけ塗り直します。${v.mirror ? '左右対称では、線の右側の位置を左へ折り返して、同じ柄を2回使います。' : '左右対称を切ると、片側にだけ乗ります。'}`);
        },
      };
    },
  });
}
