// スマートフォンの画面で、親指の届く範囲と、編集中・完成後の重さを見せる図。
{
  const { clamp } = DemoKit;
  const F = DemoFace;
  // 1辺の画素数と1画素のビット数から容量（MB）を出す。creator-mobile 章の表と同じ計算
  const image = (size, bits, hasMips, count = 1) => count * size * size * bits / 8 * (hasMips ? 4 / 3 : 1) / 1048576;
  const SOURCES = image(1024, 8, true) + image(512, 4, true, 6) + image(1024, 4, true, 4) + image(256, 8, true, 48) + image(512, 8, true, 2);
  const MORPHS = (12000 * 36 + 9000) * 12 / 1048576, MESH = 33000 * 96 / 1048576, BODY = image(1024, 8, true, 2);
  const COST = {
    editing: { draws: 7, memory: [['合成先 顔2枚', image(1024, 32, false, 2)], ['合成先 髪2枚', image(512, 32, false, 2)], ['柄、質感、しわ', SOURCES], ['形の元データ', MORPHS], ['体と服の画像', BODY], ['メッシュ', MESH]] },
    baked: { draws: 3, memory: [['顔2枚', image(1024, 8, true, 2)], ['髪2枚', image(512, 8, true, 2)], ['体と服の画像', BODY], ['メッシュ', MESH]] },
  };
  const EASY = '#2f9e7c', REACH = '#d9951f';
  const ZONE = { easy: '楽に届く', reach: '伸ばせば届く', far: '届かない' };

  // 寄るときの倍率と、見ている所（顔の絵の中での中心と半径）。左右は対称なので、寄るのは片目でよい
  const VIEWS = { all: { zoom: 1, x: 0, y: 0, radius: [82, 112], name: '顔' }, eyes: { zoom: 2.4, x: 40, y: 8, radius: [26, 24], name: '見ている目' } };

  /** 操作の置き場所（mm）。よく触る物は 9mm 以上。[名前, x, y, 幅, 高さ] */
  function place(isWide, isGood) {
    const items = [];
    if (isWide && isGood) {
      const tabs = ['見本', '輪郭', '目', '眉', '鼻', '口', '髪', '化粧', '肌', '体'];
      tabs.forEach((name, i) => items.push([name, 11 + (i % 2) * 12.2, 4.5 + Math.floor(i / 2) * 11, 11, 9.5]));
      items.push(['決定', 110, 3, 20, 8.5], ['形を選ぶ', 88, 13.2, 42, 8]);
      for (let i = 0; i < 3; i++) items.push(['つまみ', 88, 22.8 + i * 9.8, 42, 9]);
      items.push(['戻す', 88, 52.4, 20, 8.5], ['比べる', 110, 52.4, 20, 8.5]);
    } else if (isWide) {
      ['輪郭', '目', '眉', '鼻', '口', '髪', '化粧'].forEach((name, i) => items.push([name, 29 + i * 12.2, 3, 11, 8.5]));
      for (let i = 0; i < 3; i++) items.push(['つまみ', 44, 33.5 + i * 9.2, 53, 8.6]);
      items.push(['戻す', 11, 3, 16, 8.5], ['決定', 116, 3, 14, 8.5]);
    } else if (isGood) {
      ['輪郭', '目', '鼻', '口', '髪'].forEach((name, i) => items.push([name, 2 + i * 13, 92, 12, 9]));
      for (let i = 0; i < 3; i++) items.push(['つまみ', 4, 105 + i * 10.5, 60, 9]);
      items.push(['戻す', 4, 137, 14, 8.5], ['決定', 44, 137, 20, 8.5]);
    } else {
      ['輪郭', '目', '鼻', '口', '髪', '体'].forEach((name, i) => items.push([name, 1.5, 22 + i * 12, 11, 10]));
      for (let i = 0; i < 5; i++) items.push(['つまみ', 42, 30 + i * 13, 25, 9]);
      items.push(['戻す', 2, 4, 14, 9], ['決定', 48, 4, 18, 9]);
    }
    return items;
  }

  DemoKit.mount('creator-mobile', {
    label: '横に持ったスマートフォンのキャラクリ画面。親指の届く範囲を色で重ね、部品の置き場所を確かめる',
    height: (w) => (w < 560 ? 440 : 520),
    controls: [
      { id: 'layout', type: 'choice', label: '操作の置き場所', value: 'good', options: [['good', '手の近く'], ['bad', '顔の周り']] },
      { id: 'hold', type: 'choice', label: '持ち方', value: 'wide', options: [['wide', '横に両手'], ['right', '縦に右手'], ['left', '縦に左手']] },
      { id: 'view', type: 'choice', label: 'カメラ', value: 'all', options: [['all', '顔全体'], ['eyes', '目元に寄る']] },
      { id: 'state', type: 'choice', label: '状態', value: 'editing', options: [['editing', '編集中'], ['baked', '決定した後']] },
      { id: 'reach', type: 'toggle', label: '親指の範囲を重ねる', value: true },
      { id: 'thumb', type: 'range', label: '親指の長さ', min: 50, max: 80, step: 1, value: 64, unit: 'mm' },
    ],
    create(kit) {
      const recipe = F.createRecipe();
      Object.assign(recipe, { Hair: 4, Makeup0: 5, M0X: 77, M0Y: 58, M0Size: 34, M0Opacity: 60, M0Hue: 2, M0Chroma: 9, M0Light: 11, M0IsSymmetric: 1, HairAccentRatio: 40, HairAccentHue: 50, HairAccentChroma: 8, HairAccentLight: 9 });
      return {
        draw(ctx, w, h) {
          const v = kit.values, c = kit.colors, isWide = v.hold === 'wide', isGood = v.layout === 'good', isNarrow = w < 560;
          // 6.1型ほどの電話。横に持つと、欠けのある側に合わせて左右を10mmずつ空ける
          const mm = isWide ? [141, 65] : [68, 148];
          const isBelow = isNarrow || isWide, chartHeight = isBelow ? (isNarrow ? 132 : 104) : 0, chartWidth = isBelow ? 0 : Math.min(300, w * 0.38);
          const top = isNarrow ? 34 : isWide ? 40 : 14;
          const scale = Math.min((w - chartWidth - 32) / mm[0], (h - chartHeight - top - 14) / mm[1]);
          const pw = mm[0] * scale, ph = mm[1] * scale, px = (w - chartWidth - pw) / 2, py = top + (h - chartHeight - top - 14 - ph) / 2;
          const X = (x) => px + x * scale, Y = (y) => py + y * scale;
          const items = place(isWide, isGood);

          // 親指の付け根。片手持ちでは画面の下の角の少し外、両手では左右の辺の下寄り
          const roots = isWide ? [[-6, 51], [147, 51]] : v.hold === 'right' ? [[70, 128]] : [[-2, 128]];
          // つまみは、なぞった量だけ動く。どこを触ってもよいので、手に近い方の端で判定する
          const zoneOf = ([name, x, y, bw, bh]) => {
            const d = Math.min(...roots.map(([a, b]) => { const tx = name === 'つまみ' ? clamp((a - x) / bw, 0.25, 0.75) : 0.5; return Math.hypot(x + bw * tx - a, y + bh / 2 - b); }));
            return d < v.thumb * 0.82 ? 'easy' : d < v.thumb * 1.12 ? 'reach' : 'far';
          };
          const COLORS = { easy: EASY, reach: REACH, far: c.hot };

          ctx.save(); ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 7 * scale); ctx.fillStyle = c.page; ctx.fill(); ctx.clip();
          const view = VIEWS[v.view], stage = isWide || !isGood ? ph : 90 * scale;
          const faceSize = isWide ? 0.24 : isGood ? 0.27 : 0.35, faceY = isWide ? 32 : isGood ? 45 : 62;
          const face = { x: X(isWide ? (isGood ? 61 : 70.5) : 34), y: Y(faceY), scale: scale * faceSize * view.zoom };
          ctx.save(); ctx.translate(px, py); F.drawSky(ctx, pw, stage, 'day'); ctx.restore();
          ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, stage); ctx.clip(); ctx.translate(face.x, face.y); ctx.scale(face.scale, face.scale); ctx.translate(-view.x, -view.y); F.drawHead(ctx, recipe, {}); ctx.restore();

          let hiddenFace = 0;
          const counts = { easy: 0, reach: 0, far: 0 };
          if (v.reach) {
            roots.forEach(([a, b]) => {
              for (const [ratio, color, alpha] of [[1.12, REACH, 0.12], [0.82, EASY, 0.2]]) { ctx.beginPath(); ctx.arc(X(a), Y(b), v.thumb * ratio * scale, 0, F.TAU); ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); }
            });
          }
          for (const item of items) {
            const [name, x, y, bw, bh] = item, zone = zoneOf(item); counts[zone]++;
            const cx = X(x + bw / 2), cy = Y(y + bh / 2), radius = view.radius.map((r) => r * face.scale);
            // 部品の四角のうち、見ている所の中心に一番近い点が、その楕円に入っていれば重なり
            const nx = clamp(face.x, X(x), X(x + bw)), ny = clamp(Y(faceY), Y(y), Y(y + bh));
            if (((nx - face.x) / radius[0]) ** 2 + ((ny - Y(faceY)) / radius[1]) ** 2 < 0.85) hiddenFace++;
            ctx.beginPath(); ctx.roundRect(X(x), Y(y), bw * scale, bh * scale, 1.6 * scale); ctx.fillStyle = c.page; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
            ctx.strokeStyle = v.reach ? COLORS[zone] : c.line; ctx.lineWidth = v.reach ? 2.2 : 1.4; ctx.stroke();
            if (name === 'つまみ') { ctx.fillStyle = c.muted; ctx.fillRect(X(x + 3), cy - 1, (bw - 6) * scale, 2); ctx.beginPath(); ctx.arc(X(x + bw * (0.35 + 0.08 * (Math.floor(y) % 5))), cy, 1.9 * scale, 0, F.TAU); ctx.fillStyle = c.hot; ctx.fill(); }
            else if (name === '形を選ぶ') for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.roundRect(X(x + 1.2 + i * 8.05), Y(y + 1), 7.2 * scale, (bh - 2) * scale, scale); ctx.fillStyle = i === 1 ? c.accent : c.panel; ctx.fill(); ctx.beginPath(); ctx.ellipse(X(x + 4.8 + i * 8.05), cy, (1.6 + i * 0.25) * scale, (1.9 - i * 0.22) * scale, 0, 0, F.TAU); ctx.strokeStyle = i === 1 ? c.page : c.muted; ctx.lineWidth = 1.5; ctx.stroke(); }
            else { if (name === '目') { ctx.beginPath(); ctx.roundRect(X(x), Y(y), bw * scale, bh * scale, 1.6 * scale); ctx.fillStyle = c.accent; ctx.fill(); ctx.stroke(); } kit.text(ctx, name, cx, cy + 1, { size: clamp(3.2 * scale, 9, 14), align: 'center', color: name === '目' ? c.page : c.ink }); }
          }
          if (isWide) {
            ctx.beginPath(); ctx.roundRect(X(2.4), Y(23), 4.2 * scale, 19 * scale, 2.1 * scale); ctx.fillStyle = '#05080e'; ctx.fill();
            ctx.beginPath(); ctx.roundRect(X(52.5), Y(63), 36 * scale, Math.max(2, 0.8 * scale), 2); ctx.fillStyle = c.ink; ctx.fill();
          }
          ctx.restore();
          ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 7 * scale); ctx.strokeStyle = c.ink; ctx.lineWidth = 3; ctx.stroke();

          // 重さの棒。両方の状態を並べ、今の状態だけを濃くする
          const cost = COST[v.state], total = (k) => COST[k].memory.reduce((sum, [, value]) => sum + value, 0), most = total('editing');
          const isTwoColumns = isBelow && !isNarrow;
          const bx = isBelow ? 16 : w - chartWidth + 4, by = isBelow ? h - chartHeight + 12 : h * 0.13, bw = isTwoColumns ? (w - 32 - 36) / 2 : isBelow ? w - 32 : chartWidth - 24;
          const bar = (title, x, y, key, value, max, text) => {
            const isOn = v.state === key; kit.text(ctx, title, x, y, { size: 13, color: isOn ? c.ink : c.muted, weight: isOn ? 700 : 400 }); kit.text(ctx, text, x + bw, y, { size: 13, align: 'right', color: isOn ? c.ink : c.muted, weight: isOn ? 700 : 400 });
            ctx.fillStyle = c.line; ctx.fillRect(x, y + 10, bw, 7); ctx.fillStyle = isOn ? c.hot : c.muted; ctx.fillRect(x, y + 10, bw * value / max, 7);
          };
          const gap = isNarrow ? 28 : 40, mx = isTwoColumns ? bx + bw + 36 : bx, my = isTwoColumns ? by : by + gap * 2;
          bar('描画回数 編集中', bx, by, 'editing', COST.editing.draws, 7, `${COST.editing.draws}回`); bar('描画回数 決定した後', bx, by + gap, 'baked', COST.baked.draws, 7, `${COST.baked.draws}回`);
          bar('メモリ 編集中', mx, my, 'editing', most, most, `${most.toFixed(1)}MB`); bar('メモリ 決定した後', mx, my + gap, 'baked', total('baked'), most, `${total('baked').toFixed(1)}MB`);
          if (!isBelow) cost.memory.forEach(([name, value], i) => { const y = by + gap * 4 + 14 + i * 24; kit.text(ctx, name, bx, y, { size: 13, color: c.muted }); kit.text(ctx, `${value.toFixed(1)}MB`, bx + bw, y, { size: 13, align: 'right', color: c.muted }); });
          if (v.reach && isBelow) [[EASY, '楽に届く'], [REACH, '伸ばせば届く'], [c.hot, '届かない']].forEach(([color, name], i) => { const x = 16 + [0, 86, 200][i]; ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, 11, 13, 13, 3); ctx.fill(); kit.text(ctx, name, x + 19, 18, { size: 13, color: c.ink }); });

          if (v.reach && !isBelow) [[EASY, '楽に届く'], [REACH, '伸ばせば届く'], [c.hot, '届かない']].forEach(([color, name], i) => { const y = by + gap * 4 + 176 + i * 22; ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(bx, y - 7, 13, 13, 3); ctx.fill(); kit.text(ctx, name, bx + 19, y, { size: 13, color: c.ink }); });
          const placeText = Object.entries(counts).filter(([, n]) => n).map(([key, n]) => `${ZONE[key]} ${n}個`).join('、');
const size = Math.round(view.radius[1] * 2 * faceSize * view.zoom);
          kit.status(`操作の部品は、${placeText}。${hiddenFace ? `${view.name}に重なる部品が${hiddenFace}個あり、動かした結果が見えません。` : `${view.name}に重なる部品はありません。`}${v.view === 'all' ? `顔の高さは${size}mm相当。` : `目を${view.zoom}倍に寄せて見ています。`}`);
        },
      };
    },
  });
}
