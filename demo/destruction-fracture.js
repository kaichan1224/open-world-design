// 図: 割れ方の型を選び、板に当てて割る。左が割り方の設計図、右が当てた結果。計算は destruction-core.js
{
  const { Shape, Structure, Scene, mix, backdrop, stageHeight } = Rubble;
  const { clamp, random } = DemoKit;
  const STYLES = {
    impact: { name: '当たった所を細かく', material: 'stone', follows: true }, uniform: { name: '均等', material: 'stone' },
    grain: { name: '木の縦割れ', material: 'wood' }, radial: { name: 'ガラスの放射', material: 'glass', follows: true },
    brick: { name: 'れんが', material: 'stone' }, plank: { name: '板張り', material: 'wood' },
  };
  const SIZE = { width: 3.6, height: 3.2, depth: 0.25 };
  const REGION = Shape.rect(0, 0, SIZE.width, SIZE.height);
  const SEED = 5;
  let layout = null; // 図の中での板の位置。指が板の上かを調べるのに使う

  DemoKit.mount('destruction-fracture', {
    label: '左は板の割り方の設計図、右はその板に弾を当てて割った結果。割れ方の型を切り替えられる',
    height: stageHeight,
    controls: [
      { id: 'style', type: 'choice', label: '割れ方', value: 'impact', options: Object.entries(STYLES).map(([key, value]) => [key, value.name]) },
      { id: 'size', type: 'range', label: '破片の大きさ', min: 0.25, max: 0.9, step: 0.05, value: 0.45, format: (v) => `${v.toFixed(2)} m` },
      { id: 'reset', type: 'button', label: '元に戻す' },
    ],
    grab: (x, y) => !!layout && toBoard(x, y) !== null,
    create(kit) {
      let scene, cells, at = [1.3, 1.9], clock, shot, isAuto = true, isFresh, volumes;
      const settings = () => STYLES[kit.values.style];
      const build = () => {
        const { material } = settings(), style = kit.values.style, size = kit.values.size;
        cells = Shape.fracture(REGION, style, size, random(SEED), at);
        volumes = cells.map((poly) => Shape.measure(poly).area * SIZE.depth * 1000);
        const part = { poly: REGION, z: 0, depth: SIZE.depth, material, style, size, impact: at };
        scene = new Scene(new Structure([part], { seed: SEED, isAnchor: (c) => c.box.y0 < 0.02 }), { shake: 4, restSeconds: 30, popSize: 99 });
        isFresh = true; clock = 0; shot = null;
        if (kit.width) frame(kit.width, kit.height);
        report();
      };
      const frame = (w, h) => {
        const k = Math.min(w / 10.2, h / 4.9), gap = Math.min(w - 2 * 4.2 * k, 1.6 * k) / 2, ground = h - 0.75 * k;
        layout = { k, ground, plan: w / 2 - gap - SIZE.width * k, real: w / 2 + gap };
        scene.view(layout.real, ground, k);
      };
      const fire = (p) => {
        if (settings().follows && isFresh) { at = p; build(); }
        isFresh = false; shot = { p, time: 0 };
      };
      const report = () => {
        const small = Math.min(...volumes), big = Math.max(...volumes), total = volumes.reduce((a, b) => a + b, 0);
        kit.status(`${settings().name}: 部品 ${cells.length} 個、つながり ${scene.structure.bonds.length} 本。いちばん小さい部品 ${small.toFixed(1)} L、大きい部品 ${big.toFixed(1)} L。合計 ${total.toFixed(0)} L（元の板は ${(SIZE.width * SIZE.height * SIZE.depth * 1000).toFixed(0)} L）`);
      };
      build();
      kit.on('style', () => { isAuto = false; build(); clock = -0.2; shot = { p: at, time: -0.5 }; isFresh = false; });
      for (const id of ['size', 'reset']) kit.on(id, () => { isAuto = false; build(); });
      const keys = Object.keys(STYLES);
      return {
        resize: frame,
        step(dt) {
          clock += dt;
          if (isAuto && isFresh && clock > 1.1) fire(at);
          if (isAuto && clock > 5.5) { kit.set('style', keys[(keys.indexOf(kit.values.style) + 1) % keys.length]); build(); }
          if (shot && (shot.time += dt) > 0.12) { scene.hit(shot.p[0], shot.p[1], 0.1, 0.95, kit.values.style === 'radial' ? 700 : 2600, [0.7, 0.1]); shot = null; }
          scene.step(dt);
        },
        down(p) { isAuto = false; const q = toBoard(p.x, p.y); if (q) fire(q); },
        draw(ctx, w, h) {
          const colors = kit.colors, { k, ground, plan, real } = layout, size = w < 500 ? 12 : 14, [sx, sy] = scene.shakeOffset();
          backdrop(ctx, w, h, ground - 0.35 * k, colors);
          drawPlan(ctx, colors, cells, plan, ground, k, volumes, settings().follows ? at : null);
          ctx.save(); ctx.translate(sx, sy); scene.draw(ctx, colors);
          if (shot && shot.time > 0) {
            const t = clamp(shot.time / 0.12), [x, y] = scene.screen(shot.p[0] - 2.2 * (1 - t), shot.p[1] - 0.3 * (1 - t));
            ctx.strokeStyle = 'rgba(255,246,207,.9)'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 0.5 * k, y + 0.07 * k); ctx.lineTo(x, y); ctx.stroke();
            ctx.fillStyle = '#2a2430'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
          }
          ctx.restore();
          const y = Math.min(ground + 0.42 * k, h - 12), halo = colors.page;
          kit.text(ctx, '割り方の設計図', plan + SIZE.width * k / 2, y, { size, align: 'center', weight: 700, halo });
          kit.text(ctx, isFresh ? '板に触れると当たる' : '当てた結果', real + SIZE.width * k / 2, y, { size, align: 'center', weight: 700, halo });
        },
      };
    },
  });

  /** 左の設計図と右の板のどちらに触れても、同じ場所として扱う */
  function toBoard(x, y) {
    const { k, ground, plan, real } = layout;
    for (const left of [plan, real]) {
      const p = [(x - left) / k, (ground - y) / k];
      if (p[0] > 0 && p[0] < SIZE.width && p[1] > 0 && p[1] < SIZE.height) return p;
    }
    return null;
  }

  /** 部品を大きさで塗り分ける。小さいほど濃い赤、大きいほど薄い青 */
  function drawPlan(ctx, colors, cells, left, ground, k, volumes, at) {
    const big = Math.max(...volumes), small = Math.min(...volumes);
    ctx.lineJoin = 'round';
    cells.forEach((poly, i) => {
      const t = Math.round(clamp((volumes[i] - small) / Math.max(big - small, 1e-3)) * 8) / 8;
      ctx.beginPath(); poly.forEach(([x, y], n) => (n ? ctx.lineTo(left + x * k, ground - y * k) : ctx.moveTo(left + x * k, ground - y * k))); ctx.closePath();
      ctx.fillStyle = mix(mix('#ff6a43', '#ffffff', 0.1), '#cfe4f4', Math.sqrt(t)); ctx.fill();
      ctx.strokeStyle = '#22304a'; ctx.lineWidth = 1.4; ctx.stroke();
      const m = Shape.measure(poly); ctx.fillStyle = '#22304a'; ctx.beginPath(); ctx.arc(left + m.x * k, ground - m.y * k, Math.max(1.2, k * 0.022), 0, 7); ctx.fill();
    });
    ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2.5; ctx.strokeRect(left, ground - SIZE.height * k, SIZE.width * k, SIZE.height * k);
    if (!at) return;
    const x = left + at[0] * k, y = ground - at[1] * k, r = k * 0.17;
    for (const [color, width] of [['#ffffff', 5], ['#22304a', 2.2]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + dx * r * 0.5, y + dy * r * 0.5); ctx.lineTo(x + dx * r * 1.6, y + dy * r * 1.6); }
      ctx.stroke();
    }
  }
}
