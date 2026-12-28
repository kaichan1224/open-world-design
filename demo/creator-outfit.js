// 服の組み合わせで、隠れる体の面、髪の扱い、描画回数がどう変わるかを見せる図。
{
  const { lerp } = DemoKit;
  const F = DemoFace;
  // 体の面。頂点数は「1体あたり体だけで9,000頂点」の目安を、面の広さで分けた値
  const REGIONS = [
    ['Neck', '首', 400], ['Shoulders', '肩', 900], ['Chest', '胸', 1100], ['Belly', '腹', 700], ['Hips', '腰', 900], ['UpperArms', '上腕', 800],
    ['Forearms', '前腕', 700], ['Hands', '手', 1500], ['Thighs', '太もも', 800], ['Knees', '膝', 400], ['Shins', 'すね', 500], ['Feet', '足', 300],
  ];
  const NAME = Object.fromEntries(REGIONS.map(([key, name]) => [key, name]));
  const NAVY = ['#33528a', '#263f70'], LEATHER = ['#7a5138', '#5f3d2a'], SLATE = ['#5a6478', '#464e60'], CREAM = ['#efe6d2', '#d3c5a8'], STEEL = '#8fa3b8';
  // covers: 服が描く面、hides: 消してよい体の面。端の1面は残し、すき間から穴が見えないようにする
  const UPPER = [
    { name: 'なし', covers: [], hides: [], count: 0 },
    { name: 'シャツ', covers: ['Shoulders', 'Chest', 'Belly', 'UpperArms'], hides: ['Chest', 'Belly'], color: CREAM, gap: 1, count: 2600 },
    { name: '長い上着', covers: ['Shoulders', 'Chest', 'Belly', 'Hips', 'UpperArms', 'Forearms'], hides: ['Shoulders', 'Chest', 'Belly', 'Hips', 'UpperArms'], color: NAVY, gap: 1.7, isOver: true, count: 4200 },
  ];
  const LOWER = [
    { name: '短い', covers: ['Hips', 'Thighs'], hides: ['Hips'], color: SLATE, gap: 1.1, count: 1500 },
    { name: '長い', covers: ['Hips', 'Thighs', 'Knees', 'Shins'], hides: ['Hips', 'Thighs', 'Knees'], color: SLATE, gap: 1.1, count: 2300 },
  ];
  const HANDS = [{ name: 'なし', covers: [], hides: [], count: 0 }, { name: '手袋', covers: ['Hands', 'Forearms'], hides: ['Hands'], color: LEATHER, gap: 0.8, count: 1900 }];
  const FEET = [{ name: 'なし', covers: [], hides: [], count: 0 }, { name: 'ブーツ', covers: ['Feet', 'Shins'], hides: ['Feet', 'Shins'], color: LEATHER, gap: 1.4, count: 1600 }];
  const HEAD = [{ name: 'なし', hair: '全部残す', count: 0 }, { name: '帽子', hair: '頭頂をつぶす', count: 900 }, { name: 'フード', hair: '前髪だけ残す', count: 1300 }, { name: '兜', hair: '全部消す', count: 2400 }];
  const FACE_VERTICES = 12000, HAIR_VERTICES = 9000, HAIR_LEFT = [1, 1, 0.35, 0];
  const list = (options) => options.map((o, i) => [i, o.name]);

  DemoKit.mount('creator-outfit', {
    label: '左は体の面、右は着た姿。服で隠れて描かなくてよい面が、左に斜線で出る',
    height: (w) => (w < 560 ? 430 : 480),
    controls: [
      { id: 'upper', type: 'choice', label: '上', value: 2, options: list(UPPER) },
      { id: 'lower', type: 'choice', label: '下', value: 1, options: list(LOWER) },
      { id: 'hands', type: 'choice', label: '手', value: 1, options: list(HANDS) },
      { id: 'feet', type: 'choice', label: '足', value: 1, options: list(FEET) },
      { id: 'head', type: 'choice', label: '頭', value: 0, options: list(HEAD) },
      { id: 'girth', type: 'range', label: '体の太さ', min: 0, max: 30, step: 1, value: 0, unit: '%' },
      { id: 'transfer', type: 'toggle', label: '体の変形を服へ写す', value: true },
      { id: 'hide', type: 'toggle', label: '隠れた体を消す', value: true },
      { id: 'merge', type: 'toggle', label: '1つにまとめる', value: true },
    ],
    create(kit) {
      const recipe = F.createRecipe(); Object.assign(recipe, { Hair: 5 });
      const LINE = '#1a2947';
      // 胴の半分の幅。高さは足元から（cm）
      const TORSO = [[78, 13.4], [86, 13.6], [94, 11.4], [102, 10.4], [112, 12.4], [122, 14.4], [129, 14.6], [134, 6]];
      const halfAt = (y) => { for (let i = 1; i < TORSO.length; i++) if (y <= TORSO[i][0]) return lerp(TORSO[i - 1][1], TORSO[i][1], (y - TORSO[i - 1][0]) / (TORSO[i][0] - TORSO[i - 1][0])); return 6; };
      const BANDS = { Shoulders: [123, 134], Chest: [109, 123], Belly: [95, 109], Hips: [78, 95] };
      const LIMBS = {
        Neck: [[[0, 142], [0, 137], [0, 131]], [7.6, 7.6, 9], true],
        UpperArms: [[[14.6, 129], [18, 119], [20, 107]], [9, 9, 7.6]],
        Forearms: [[[20, 107], [22, 97], [24, 87]], [7.6, 7.4, 5.2]],
        Hands: [[[24, 87], [25.4, 80], [25.4, 75.5]], [5.2, 6.6, 5]],
        Thighs: [[[6.9, 82], [7.5, 68], [7.4, 53]], [13, 13.2, 10]],
        Knees: [[[7.4, 53], [7.5, 48], [7.7, 42]], [10, 9.6, 9]],
        Shins: [[[7.7, 42], [8, 30], [8, 9]], [9, 9.6, 6.6]],
      };
      /** 1つの面の形。左右や関節の丸みがあるので、複数の path で返す。grow は太さの倍率、gap は服のすき間（cm） */
      const shapesOf = (key, grow, gap) => {
        const shapes = []; let shape = new Path2D(); shapes.push(shape);
        if (BANDS[key]) {
          const [from, to] = BANDS[key], right = [];
          for (let i = 0; i <= 6; i++) { const y = lerp(from, to, i / 6); right.push([halfAt(y) * grow + gap, -y]); }
          right.forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y)); [...right].reverse().forEach(([x, y]) => shape.lineTo(-x, y)); shape.closePath();
          return shapes;
        }
        for (const k of key === 'Neck' ? [1] : [1, -1]) {
          const shift = key === 'Neck' ? 0 : (grow - 1) * 0.55;
          shapes.push(shape = new Path2D());
          if (key === 'Feet') {
            const x = (value) => k * (8.6 * (1 + shift) + (value - 8.6) * grow + Math.sign(value - 8.6) * gap);
            shape.moveTo(x(5), -9.4); shape.lineTo(x(11.6), -9.4); shape.quadraticCurveTo(x(14.6), -3, x(13.4), 0); shape.lineTo(x(5), 0); shape.quadraticCurveTo(x(3.8), -4, x(5), -9.4); shape.closePath();
            continue;
          }
          const [points, widths] = LIMBS[key], placed = points.map(([x, y]) => [k * x * (1 + shift), -y]), wide = widths.map((width) => width * grow + gap * 2);
          F.taper({ beginPath() {}, moveTo: (...a) => shape.moveTo(...a), lineTo: (...a) => shape.lineTo(...a), quadraticCurveTo: (...a) => shape.quadraticCurveTo(...a), bezierCurveTo: (...a) => shape.bezierCurveTo(...a), closePath: () => shape.closePath() }, placed, wide);
          // 関節の丸み。袖の付け根と指先が角ばらないようにする
          const round = key === 'UpperArms' ? 0 : key === 'Hands' ? 2 : -1;
          if (round >= 0) { const joint = new Path2D(); joint.arc(...placed[round], wide[round] / 2, 0, F.TAU); shapes.push(joint); }
        }
        return shapes;
      };
      const paint = (ctx, key, grow, gap, fill, stroke) => { const shapes = shapesOf(key, grow, gap); ctx.strokeStyle = stroke; shapes.forEach((shape) => ctx.stroke(shape)); ctx.fillStyle = fill; shapes.forEach((shape) => ctx.fill(shape)); };
      /** 服1着分。先に線、後から塗ると、面の境目の線が消えて1着に見える */
      const paintTogether = (ctx, keys, grow, gap, color, shade) => {
        const all = keys.flatMap((key) => shapesOf(key, grow, gap));
        ctx.save(); ctx.lineWidth = 1.2; ctx.strokeStyle = LINE; all.forEach((shape) => ctx.stroke(shape)); ctx.fillStyle = shade; all.forEach((shape) => ctx.fill(shape));
        // 同じ形を少し左へずらして明るい色で塗る。残った右側が影になる
        ctx.fillStyle = color; for (const shape of all) { ctx.save(); ctx.clip(shape); ctx.translate(-1.7, 0); all.forEach((other) => ctx.fill(other)); ctx.restore(); }
        ctx.restore();
      };
      const hatch = (ctx, color) => {
        const tile = document.createElement('canvas'); tile.width = tile.height = 10; const t = tile.getContext('2d');
        t.strokeStyle = color; t.lineWidth = 1.8; t.beginPath(); for (const o of [-10, 0, 10]) { t.moveTo(o, 10); t.lineTo(o + 10, 0); } t.stroke();
        const pattern = ctx.createPattern(tile, 'repeat'); pattern.setTransform(new DOMMatrix().scale(0.32)); return pattern;
      };

      const drawHeadgear = (ctx, kind) => {
        // 頭の座標: 目の高さが 0、頭頂が -140、あごが 110
        ctx.lineWidth = 3; ctx.strokeStyle = LINE;
        if (kind === 1) { ctx.fillStyle = LEATHER[0]; ctx.beginPath(); ctx.moveTo(-92, -84); ctx.bezierCurveTo(-94, -182, 94, -182, 92, -84); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, -80, 142, 24, 0, 0, F.TAU); ctx.fillStyle = '#8d6146'; ctx.fill(); ctx.stroke(); ctx.fillStyle = '#f0b95a'; ctx.fillRect(-90, -104, 180, 11); }
        if (kind === 2) { ctx.fillStyle = NAVY[0]; ctx.beginPath(); ctx.moveTo(0, -178); ctx.bezierCurveTo(-128, -174, -128, -20, -104, 128); ctx.lineTo(-52, 128); ctx.bezierCurveTo(-96, 60, -98, -112, 0, -122); ctx.bezierCurveTo(98, -112, 96, 60, 52, 128); ctx.lineTo(104, 128); ctx.bezierCurveTo(128, -20, 128, -174, 0, -178); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        if (kind === 3) { ctx.fillStyle = STEEL; ctx.beginPath(); ctx.moveTo(-98, 74); ctx.bezierCurveTo(-112, -190, 112, -190, 98, 74); ctx.lineTo(62, 98); ctx.lineTo(70, -26); ctx.lineTo(14, -34); ctx.lineTo(10, 26); ctx.lineTo(-10, 26); ctx.lineTo(-14, -34); ctx.lineTo(-70, -26); ctx.lineTo(-62, 98); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -122); ctx.lineTo(0, -34); ctx.stroke(); }
      };
      const drawFace = (ctx, kind) => {
        ctx.save(); ctx.translate(0, -139 - 104 * 0.102); ctx.scale(0.102, 0.102);
        if (kind === 2) { ctx.fillStyle = '#22355c'; ctx.beginPath(); ctx.ellipse(0, -20, 104, 140, 0, 0, F.TAU); ctx.fill(); }
        ctx.save();
        // 帽子はつばより上の髪を、フードは顔の外の髪を消す。実物では変形差分と、消す面の印で行う
        if (kind === 1) { ctx.beginPath(); ctx.rect(-300, -96, 600, 700); ctx.clip(); }
        if (kind === 2) { ctx.beginPath(); ctx.ellipse(0, -4, 92, 124, 0, 0, F.TAU); ctx.clip(); }
        F.drawHead(ctx, recipe, { onlyFace: true, hideHair: kind === 3 }); ctx.restore();
        drawHeadgear(ctx, kind); ctx.restore();
      };

      return {
        draw(ctx, w, h) {
          const v = kit.values, c = kit.colors, grow = 1 + v.girth / 100, clothGrow = v.transfer ? grow : 1;
          const worn = [LOWER[v.lower], FEET[v.feet], HANDS[v.hands], UPPER[v.upper]].filter((item) => item.covers.length);
          // 手袋と長い上着は前腕を取り合う。外側にある方だけを描く
          const isSleeveOver = v.upper === 2;
          const hidden = new Set(v.hide ? worn.flatMap((item) => item.hides) : []);
          const scale = Math.min(w / 124, (h - 46) / 172), y = h - 12, xs = [w * 0.27, w * 0.73], skin = F.css(F.colorOf(recipe, 'Skin')), stripes = hatch(ctx, c.hot);

          // 左: 体の面
          ctx.save(); ctx.translate(xs[0], y); ctx.scale(scale, scale); ctx.lineWidth = 0.6; ctx.lineJoin = 'round';
          for (const [key] of [...REGIONS.slice(5), ...REGIONS.slice(0, 5)]) paint(ctx, key, grow, 0, hidden.has(key) ? c.page : skin, hidden.has(key) ? c.hot : LINE);
          for (const [key] of REGIONS) if (hidden.has(key)) { ctx.fillStyle = stripes; shapesOf(key, grow, 0).forEach((shape) => ctx.fill(shape)); }
          drawFace(ctx, v.head === 1 || v.head === 0 ? 0 : v.head === 3 ? 3 : 0);
          ctx.restore();

          // 右: 着た姿
          ctx.save(); ctx.translate(xs[1], y); ctx.scale(scale, scale); ctx.lineWidth = 0.6; ctx.lineJoin = 'round';
          paintTogether(ctx, REGIONS.map(([key]) => key).filter((key) => !hidden.has(key)), grow, 0, skin, F.css(F.shadeOf(F.colorOf(recipe, 'Skin'), true)));
          let poking = 0;
          for (const item of worn) {
            const keys = item.covers.filter((key) => !(key === 'Forearms' && item === HANDS[1] && isSleeveOver) && !(key === 'Shins' && item === LOWER[1] && v.feet));
            paintTogether(ctx, keys, clothGrow, item.gap, ...item.color);
          }
          if (v.upper) { ctx.strokeStyle = v.upper === 2 ? '#f0b95a' : '#b9a986'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-4.6, -133); ctx.lineTo(0, -122); ctx.lineTo(4.6, -133); ctx.moveTo(0, -122); ctx.lineTo(0, v.upper === 2 ? -79 : -96); ctx.stroke(); }
          if (v.upper === 2) { const half = halfAt(100) * clothGrow + 1.9; ctx.fillStyle = LEATHER[0]; ctx.fillRect(-half, -101.5, half * 2, 3.4); ctx.fillStyle = '#f0b95a'; ctx.fillRect(-2.2, -102, 4.4, 4.4); }
          // 服より太くなった体は、服の外へ突き出る
          if (!v.transfer) for (const item of worn) for (const key of item.covers) {
            const base = BANDS[key] ? halfAt((BANDS[key][0] + BANDS[key][1]) / 2) : (LIMBS[key] ? LIMBS[key][1][1] / 2 : 4);
            if (hidden.has(key) || base * (grow - 1) <= item.gap) continue;
            poking++; ctx.lineWidth = 1; paint(ctx, key, grow, 0, skin, c.hot);
          }
          drawFace(ctx, v.head); ctx.restore();

          kit.text(ctx, '体の面', xs[0], 22, { size: 14, align: 'center', weight: 700, color: c.ink });
          kit.text(ctx, '着た姿', xs[1], 22, { size: 14, align: 'center', weight: 700, color: c.ink });

          const bodyVertices = REGIONS.reduce((sum, [key, , count]) => sum + (hidden.has(key) ? 0 : count), 0);
          const vertices = bodyVertices + worn.reduce((sum, item) => sum + item.count, 0) + HEAD[v.head].count + FACE_VERTICES + Math.round(HAIR_VERTICES * HAIR_LEFT[v.head]);
          const parts = 3 + worn.length + (v.head ? 1 : 0) - (v.head === 3 ? 1 : 0), draws = v.merge ? (v.head === 3 ? 2 : 3) : parts;
          const names = REGIONS.filter(([key]) => hidden.has(key)).map(([key]) => NAME[key]).join('、');
          kit.status(`描画回数は1つの描き方につき${draws}回（部品は${parts}個）。頂点は約${vertices.toLocaleString()}個。${names ? `消した体の面は${names}。` : '体の面は全部描いています。'}髪は${HEAD[v.head].hair}。${poking ? `体が服から${poking}か所で突き出ています。` : ''}`);
        },
      };
    },
  });
}
