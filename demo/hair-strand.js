// 1本ずつの髪を、本当に計算して揺らす図。髪型と計算と描画は assets/demo-strands.js、人物は assets/demo-bust.js。
(() => {
  const { clamp } = DemoKit, { Stage, DRY, GRAVITY, POINTS, wet } = DemoStrands;
  const low = matchMedia('(max-height: 500px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let grab = () => false;

  DemoKit.mount('hair-strand', {
    label: '人物の頭に生えた1万本の髪を、240本の導く毛で揺らす図。頭を振る、風、濡れ、重力、従来の鎖との見比べを選べる',
    height: (w) => low.matches ? 300 : w < 560 ? Math.round(Math.min(470, w * 1.18)) : Math.round(Math.min(560, w * 0.72)),
    grab: (x, y) => grab(x, y),
    controls: [
      { id: 'way', type: 'choice', label: '揺らし方', value: 'strands', options: [['strands', '1本ずつの髪'], ['guides', '導く毛だけ'], ['chain', '従来の鎖']] },
      { id: 'hold', type: 'range', label: '髪型を保つ力', min: 0, max: 2, step: 0.1, value: 1, format: (v) => v === 0 ? 'なし' : `${v.toFixed(1)} 倍` },
      { id: 'wind', type: 'range', label: '風', min: 0, max: 12, step: 0.5, value: 1.5, unit: ' m/秒' },
      { id: 'gravity', type: 'choice', label: '重力', value: '1', options: [['1', '地球'], ['0.17', '月面'], ['0', '無重力']] },
      { id: 'wet', type: 'toggle', label: '濡れている', value: false },
      { id: 'shake', type: 'button', label: '頭を振る' },
      { id: 'bow', type: 'button', label: 'おじぎする' },
    ],
    create(kit) {
      const { values } = kit, push = [0, 0];
      let yaw = -26, hold = null, action = null, damp = 0, gust = 0, isReset = true, isMoving = false;
      const stage = new Stage(kit, 'hair-strand', () => { isReset = true; });
      kit.on('shake', () => { action = { kind: 'shake', time: 0 }; });
      kit.on('bow', () => { action = { kind: 'bow', time: 0 }; });
      kit.on('way', () => { isReset = true; });
      grab = (x, y) => ((x - kit.width / 2) / (kit.height * 0.42)) ** 2 + ((y - kit.height * 0.5) / (kit.height * 0.5)) ** 2 < 1;

      const input = () => {
        const s = wet(DRY, damp), g = Number(values.gravity), blow = values.wind * 100 * gust, a = -yaw * Math.PI / 180; // 風は、見ている人の左から右へ吹く
        return {
          settings: { ...s, hold: s.hold * values.hold, bend: s.bend * clamp(values.hold, 0.12, 1) }, gravity: [0, -GRAVITY * g, 0], time: kit.time, isChain: values.way === 'chain',
          wind: [Math.cos(a) * blow, 0.12 * blow, (Math.sin(a) - 0.25) * blow],
        };
      };
      const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
      /** 頭の動き。会話のうなずきと見回しに、押したボタンの動きを重ねる */
      const goal = (dt) => {
        const t = kit.time, g = [2.5 * Math.sin(t * 1.3) + 1.5, 13 * Math.tanh(2.6 * Math.sin(t * 0.72)), 3.5 * Math.sin(t * 0.55 + 1)];
        if (action) {
          const s = action.time += dt;
          if (action.kind === 'shake') { const fade = Math.sin(Math.PI * clamp(s / 2.4)); g[1] = 40 * Math.sin(s * 7.2) * fade; g[2] = 9 * Math.sin(s * 7.2 + 1) * fade; if (s > 2.4) action = null; } else { g[0] = 24 * (smooth(s / 0.45) - smooth((s - 1.3) / 0.35)); g[1] *= 0.2; if (s > 1.8) action = null; }
        }
        return [clamp(g[0] + push[1], -16, 25), clamp(g[1] + push[0], -48, 48), clamp(g[2], -22, 22)];
      };
      const start = () => { isReset = false; damp = values.wet ? 1 : 0; gust = 0.75; if (!isMoving) stage.nod.splice(0, 3, 2, 8, 3); stage.hair.reset(stage.nod, input(), 45); };

      return {
        recolor: () => stage.recolor(),
        step(dt) {
          isMoving = true; if (!hold) { push[0] *= Math.exp(-dt * 3); push[1] *= Math.exp(-dt * 3); }
          damp += ((values.wet ? 1 : 0) - damp) * (1 - Math.exp(-dt * 2.5));
          gust = 0.62 + 0.38 * Math.sin(kit.time * 1.9) * Math.cos(kit.time * 0.63 + 1) + 0.12 * Math.sin(kit.time * 5.3);
          if (stage.hair && isReset) start();
          stage.step(dt, goal(dt), action ? 15 : 8, input());
        },
        down(p) { hold = p; },
        move(p) { push[0] = clamp(push[0] + (p.x - hold.x) * 0.34, -46, 46); push[1] = clamp(push[1] + (p.y - hold.y) * 0.2, -14, 20); yaw = clamp(yaw - (p.x - hold.x) * 0.1, -80, 80); hold = p; },
        up() { hold = null; },
        draw(ctx, w, h) {
          if (stage.hair && (isReset || calm.matches && !action)) start(); // 動きを止めている人には、つまみの設定で落ち着いた形を見せる
          const way = values.way;
          if (!stage.draw(ctx, w, h, { yaw, pitch: 2, light: 38, zoom: w < 560 ? 0.74 : 0.78, focus: -3.2 }, { wet: damp, guidesOnly: way === 'guides', isChain: way === 'chain' })) return;
          const drawn = Math.round(stage.count * stage.keep).toLocaleString(), guides = stage.guides;
          kit.status({
            strands: `描いた髪 ${drawn}本。計算しているのは導く毛 ${guides}本の ${(guides * POINTS).toLocaleString()}点だけで、1フレームに ${stage.steps}回ずつ進めています。`,
            guides: `本当に計算している ${guides}本です。残りの髪は、近い1〜3本に付いて動きます。`,
            chain: `描いた髪は同じ ${drawn}本ですが、動かしているのは鎖12本の48関節だけです。束が板のようにまとまって動きます。`,
          }[way] + (stage.cost ? `計算 ${stage.cost.toFixed(1)}ミリ秒。` : ''));
        },
      };
    },
  });
})();
