// モデルの品質を7段階で見比べる図。人物の胸像は assets/demo-bust.js が組み立てる。
(() => {
  const { clamp, lerp } = DemoKit;
  const STAGES = [
    ['粗い形', '立体の土台だけです。顔は縦21段、横9列の点で作り、面のかどがそのまま見えます。'],
    ['滑らかな形', '同じ土台を曲面で割り直し、髪の束を細い先まで分けました。形はなめらかですが、鼻と口のまわりに灰色の陰が残り、絵には見えません。'],
    ['顔の法線', '顔の面の向きだけを、卵のような丸い形の向きに差し替えました。形は同じまま、鼻と口のまわりの汚れた陰が消えます。'],
    ['影の形', '明るさを2段に分け、影には暗い灰色ではなく赤みのある色を置きました。顔の影の境目は、光の角度ごとに決めた絵に従います。光の向きを90°にすると、頬に三角の光が残ります。'],
    ['輪郭線', '少しふくらませた形の裏側だけを描き、線にしました。太さと色は場所で変え、髪はこげ茶、肌は赤茶、上着は濃い紫です。'],
    ['髪の輪と縁の光', '髪の流れに沿うつやと、奥に空きがある縁だけに出る光を足しました。図をなぞって向きを変えると、つやの位置も動きます。'],
    ['細部', '細い髪、縫い目、布の織り目、金具の映り込み、瞳の筋、唇のつやを足しました。近づいて見たときの差が出ます。'],
  ];
  const VIEWS = { paint: 0, line: 1, mesh: 2 };
  const low = matchMedia('(max-height: 500px)');
  const APPROACH = 9, STILL = 420, STILL_COUNTS = [6172, 64068, 64068, 64068, 64068, 64068, 71280];
  let grab = () => false;
  /** 胸像の部品を読む。章の本文が先に読んでいれば、それを使う */
  const loadBust = () => new Promise((done, fail) => {
    if (typeof DemoBust !== 'undefined') { done(); return; }
    document.head.append(DemoKit.element('script', { src: 'assets/demo-bust.js', onload: done, onerror: () => fail(new Error('胸像の部品を読めません')) }));
  });

  DemoKit.mount('model-standard', {
    label: 'アニメ調の女性の胸像を、粗い形から仕上げまで7つの段階で見比べる図。光の向きと見る向きを変えられる',
    height: (w) => low.matches ? 300 : w < 560 ? Math.round(Math.min(460, w * 1.12)) : Math.round(Math.min(500, w * 0.62)),
    grab: (x, y) => grab(x, y),
    controls: [
      { id: 'stage', type: 'range', label: '足す段階', min: 1, max: 7, step: 1, value: 7, format: (v) => `${v} ${STAGES[v - 1][0]}` },
      { id: 'light', type: 'range', label: '光の向き', min: -180, max: 180, step: 5, value: 35, unit: '°' },
      { id: 'view', type: 'choice', label: '見え方', value: 'paint', options: [['paint', '仕上げ'], ['line', '線だけ'], ['mesh', '三角形']] },
    ],
    create(kit) {
      const { values } = kit;
      let bust = null, problem = '', ratio = Math.min(devicePixelRatio || 1, 2), slow = 0, stepped = -1e4;
      let yaw = 24, pitch = 0, hold = null, blink = 1.6, open = 1, ink, paper;
      const still = new Image(); still.onload = () => kit.redraw(); // 立体を描けない端末に出す、7段階を横に並べた画像
      const sway = { x: 0, speed: 0 };
      const target = () => ({ face: values.stage >= 3 ? 1 : 0, ramp: values.stage >= 4 ? 1 : 0, line: values.stage >= 5 ? 1 : 0, gloss: values.stage >= 6 ? 1 : 0, detail: values.stage >= 7 ? 1 : 0 });
      const blend = target();

      // 形を作るのに時間が要るので、図が近づくまで待つ
      const build = () => {
        try {
          bust = new DemoBust.Renderer();
          bust.canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); bust = null; problem = '描画が中断されました。ほかのページを閉じると戻ることがあります。'; kit.redraw(); });
          bust.canvas.addEventListener('webglcontextrestored', () => { problem = ''; build(); });
        } catch (error) {
          console.warn(error);
          problem = 'この端末では立体で動かせないため、撮っておいた画像を出しています。'; still.src = 'assets/img/model-standard.webp';
        }
        kit.redraw();
      };
      const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { near.disconnect(); loadBust().then(build, () => { problem = '図の部品を読み込めませんでした。ページを開き直してください。'; kit.redraw(); }); } }, { rootMargin: '500px' });
      near.observe(document.getElementById('demo-model-standard'));

      const rgb = (color) => {
        const probe = document.createElement('canvas').getContext('2d'); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1);
        return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
      };
      const recolor = () => { ink = rgb(kit.colors.ink); paper = rgb(kit.colors.page); };
      recolor();

      const wide = () => kit.width >= 600;
      const center = () => wide() ? 0.36 : 0.5;
      grab = (x, y) => ((x - kit.width * center()) / (kit.height * 0.36)) ** 2 + ((y - kit.height * 0.5) / (kit.height * 0.5)) ** 2 < 1;

      /** 段階の名前と三角形の数。広い画面では、右に7つを並べる */
      const names = (ctx, w, h, stage, count) => {
        const { colors } = kit, size = wide() ? 15 : 14;
        if (!wide()) {
          kit.text(ctx, `${stage} ${STAGES[stage - 1][0]}`, 14, 24, { size: 16, weight: 700, halo: colors.panel });
          kit.text(ctx, `三角形 ${count.toLocaleString()}`, 14, 46, { size: 14, color: colors.muted, halo: colors.panel });
          return;
        }
        const left = w * 0.7, gap = Math.min(34, (h - 130) / 7), top = h * 0.5 - gap * 3.6;
        STAGES.forEach(([name], i) => {
          const y = top + gap * i, on = i < stage;
          ctx.beginPath(); ctx.arc(left, y, 5, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = on ? colors.hot : colors.muted; ctx.stroke(); if (on) { ctx.fillStyle = colors.hot; ctx.fill(); }
          if (i) { ctx.beginPath(); ctx.moveTo(left, y - gap + 6); ctx.lineTo(left, y - 6); ctx.strokeStyle = on ? colors.hot : colors.line; ctx.stroke(); }
          kit.text(ctx, name, left + 18, y, { size, weight: i === stage - 1 ? 700 : 400, color: on ? colors.ink : colors.muted });
        });
        kit.text(ctx, `三角形 ${count.toLocaleString()}`, left - 5, top + gap * 7 + 8, { size, color: colors.muted });
      };
      const explain = () => kit.status(`段階${values.stage}：${STAGES[values.stage - 1][1]}${problem}`);

      return {
        recolor,
        step(dt) {
          stepped = performance.now();
          const k = 1 - Math.exp(-APPROACH * dt), goal = target();
          for (const key in blend) blend[key] = lerp(blend[key], goal[key], k);
          blink -= dt; if (blink < -0.2) blink = 2.4 + 2.6 * Math.abs(Math.sin(kit.time * 7.3));
          open = blink < 0 ? Math.abs(blink + 0.1) / 0.1 : 1; open = clamp(open * open * (3 - 2 * open));
          sway.speed += (-sway.x * 60 - sway.speed * 6) * dt; sway.x += sway.speed * dt;
          // 描くのが遅い端末では、少しずつ細かさを下げる
          slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 2);
          if (slow > 40 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); slow = 0; }
        },
        down(p) { hold = p; },
        move(p) {
          const dx = p.x - hold.x, dy = p.y - hold.y; hold = p;
          yaw = ((yaw - dx * 0.55 + 540) % 360) - 180; pitch = clamp(pitch + dy * 0.3, -25, 30);
          sway.speed = clamp(sway.speed - dx * 0.7, -26, 26);
        },
        up() { hold = null; },
        draw(ctx, w, h) {
          const { colors } = kit, x = w * center(), stage = values.stage, view = VIEWS[values.view];
          explain();
          if (!bust && !still.naturalWidth) { kit.text(ctx, problem ? '図を表示できません' : '準備しています', w / 2, h / 2, { align: 'center', color: colors.muted }); return; }
          if (performance.now() - stepped > 200) { Object.assign(blend, target()); open = 1; }
          ctx.beginPath(); ctx.arc(x, h * 0.5, h * 0.44, 0, Math.PI * 2); ctx.fillStyle = colors.soft; ctx.fill();
          if (!bust) { ctx.save(); ctx.clip(); ctx.drawImage(still, (stage - 1) * STILL, 0, STILL, STILL, x - h / 2, 0, h, h); ctx.restore(); names(ctx, w, h, stage, STILL_COUNTS[stage - 1]); return; }

          const t = kit.time, nod = [1.6 * Math.sin(t * 0.62), 4.5 * Math.sin(t * 0.37), 3.6 * Math.sin(t * 0.45 + 0.6)];
          bust.resize(w, h, ratio);
          bust.render({
            yaw, pitch, light: values.light, stage, wire: view, open, time: t, nod, blend, ink, paper, shiftX: center() * 2 - 1, zoom: low.matches ? 1.02 : 0.97, focus: 0.7,
            gaze: [clamp(Math.sin((yaw - nod[1]) * Math.PI / 180) * 0.4, -0.26, 0.26), clamp(pitch * 0.006, -0.1, 0.14)], sway: [sway.x * Math.cos(yaw * Math.PI / 180), 0, -sway.x * Math.sin(yaw * Math.PI / 180)],
          });
          ctx.drawImage(bust.canvas, 0, 0, w, h);

          const { rough, full, extra } = bust.counts;
          names(ctx, w, h, stage, stage < 2 ? rough : stage < 7 ? full : full + extra);
        },
      };
    },
  });
})();
