// 同じ髪を、描き方だけ変えて見比べる図。太さの補正、本数、影、つや、アニメ調と写実。
(() => {
  const { clamp } = DemoKit, { Stage, DRY, GRAVITY, ROWS } = DemoStrands;
  const low = matchMedia('(max-height: 500px)');
  let grab = () => false;

  DemoKit.mount('hair-render', {
    label: '同じ髪を、本数、太さの補正、影、つや、アニメ調と写実の割合を変えて見比べる図。遠くへ離すと、画素を拡大して見せる',
    height: (w) => low.matches ? 300 : w < 560 ? Math.round(Math.min(470, w * 1.18)) : Math.round(Math.min(560, w * 0.72)),
    grab: (x, y) => grab(x, y),
    controls: [
      { id: 'real', type: 'range', label: 'アニメ調 → 写実', min: 0, max: 100, step: 5, value: 0, unit: '%' },
      { id: 'light', type: 'range', label: '光の向き', min: -180, max: 180, step: 5, value: 38, unit: '°' },
      { id: 'keep', type: 'range', label: '描く本数', min: 5, max: 100, step: 5, value: 100, unit: '%' },
      { id: 'far', type: 'range', label: 'カメラとの距離', min: 1, max: 12, step: 0.5, value: 1, format: (v) => `${v.toFixed(1)} 倍` },
      { id: 'shadow', type: 'choice', label: '髪の影', value: '2', options: [['2', '厚みで薄める'], ['1', '有るか無いか'], ['0', 'なし']] },
      { id: 'widen', type: 'toggle', label: '減らした分だけ太くする', value: true },
      { id: 'thin', type: 'toggle', label: '1画素より細い毛は濃さを下げる', value: true },
      { id: 'group', type: 'toggle', label: '天使の輪を房でまとめる', value: true },
    ],
    create(kit) {
      const { values } = kit;
      let yaw = -26, pitch = 2, hold = null, isReset = true;
      const stage = new Stage(kit, 'hair-render', () => { isReset = true; }), input = () => ({ settings: DRY, gravity: [0, -GRAVITY, 0], wind: [60, 0, -20], time: kit.time });
      grab = (x, y) => ((x - kit.width / 2) / (kit.height * 0.42)) ** 2 + ((y - kit.height * 0.5) / (kit.height * 0.5)) ** 2 < 1;

      /** 小さく映った頭を切り抜き、画素が見える大きさへ拡大する */
      const magnify = (ctx, w, h, zoom) => {
        const { colors } = kit, source = stage.bust.canvas, big = source.width / w, size = Math.min(w < 560 ? 168 : 250, h * 0.52), scale = 5, cut = size / scale, x = w - size - 14, y = h - size - 14;
        const cx = w / 2, cy = h / 2 - (6.5 + 3.2) * (h / 2 / (22.6 / zoom));
        ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.fillStyle = colors.panel; ctx.fill(); ctx.clip(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(source, (cx - cut / 2) * big, (cy - cut / 2) * big, cut * big, cut * big, x, y, size, size); ctx.restore();
        ctx.lineWidth = 2; ctx.strokeStyle = colors.hot; ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.stroke(); ctx.strokeRect(cx - cut / 2, cy - cut / 2, cut, cut);
        kit.text(ctx, `${scale}倍に拡大`, x + 10, y + 18, { size: 14, weight: 700, halo: colors.panel });
      };

      return {
        recolor: () => stage.recolor(),
        step(dt) {
          if (stage.hair && isReset) { isReset = false; stage.hair.reset(stage.nod, input(), 45); }
          const t = kit.time; stage.step(dt, [2 + 2 * Math.sin(t * 0.9), 9 * Math.tanh(2.4 * Math.sin(t * 0.6)), 3 * Math.sin(t * 0.5 + 1)], 7, input());
        },
        down(p) { hold = p; },
        move(p) { yaw = ((yaw - (p.x - hold.x) * 0.55 + 540) % 360) - 180; pitch = clamp(pitch + (p.y - hold.y) * 0.3, -20, 30); hold = p; },
        up() { hold = null; },
        draw(ctx, w, h) {
          if (stage.hair && isReset) { isReset = false; stage.nod.splice(0, 3, 2, 6, 2); stage.hair.reset(stage.nod, input(), 45); }
          const keep = values.keep / 100 * stage.keep, zoom = (w < 560 ? 0.74 : 0.78) / values.far, isFar = values.far >= 3;
          if (!stage.draw(ctx, w, h, { yaw, pitch, light: values.light, zoom, focus: -3.2 }, { real: values.real / 100, keep, shadow: Number(values.shadow), compensate: values.widen ? 1 : 0, thin: values.thin ? 1 : 2, group: values.group ? 1 : 0, line: values.far < 2 ? 1 : 0 })) return;
          if (isFar) magnify(ctx, w, h, zoom);
          const count = Math.round(stage.count * keep), width = 850 / stage.count * (values.widen ? 1 / keep : 1), pixels = width * stage.bust.canvas.height / 2 / (22.6 / zoom), area = values.widen ? 100 : Math.round(keep * 100);
          kit.status(`髪 ${count.toLocaleString()}本、三角形 ${(count * (ROWS - 1) * 2).toLocaleString()}。1本の太さ ${pixels.toFixed(pixels < 1 ? 2 : 1)}画素、髪の総面積は元の ${area}%です。${pixels < 1 && !values.thin ? 'どの毛も1画素に太らせて描いたので、毛先まで詰まって重く見えます。' : ''}`);
        },
      };
    },
  });
})();
