{
  const { clamp, lerp } = DemoKit;
  let hit = () => false; // つまみの上だけ指の操作を受け取る。位置は描くたびに変わる
  DemoKit.mount('outgame-mvp', {
    label: '設定画面のつまみを動かすと、View、Presenter、Model の順に伝わり、直した値だけが画面に戻ってくる',
    height: (w) => (w < 620 ? w * 1.45 : clamp(w * 0.48, 400, 430)),
    controls: [
      { id: 'speed', type: 'range', label: '伝わる様子の速さ', min: 0.3, max: 3, step: 0.1, value: 1, format: (v) => `${v.toFixed(1)}倍` },
      { id: 'fake', type: 'toggle', label: '画面を、テスト用の偽物に替える', value: false },
      { id: 'reset', type: 'button', label: '既定に戻す' },
    ],
    grab: (x, y) => hit(x, y),
    create(kit) {
      const volume = { knob: 0.8, model: 0.8, text: '80%', sound: 0.8 };
      let pulses = [], dragging = false, slider = { x: 0, y: 0, w: 1 }, log = [];
      const percent = (v) => `${Math.round(v * 100)}%`;
      const send = (from, to, label, then) => pulses.push({ from, to, label, then, t: 0 });
      const note = (line) => { log = [...log, line].slice(-4); };
      const show = (v) => () => { volume.text = percent(v); if (!dragging) volume.knob = v; note(`ShowRow(0, "${percent(v)}")`); };
      const change = (raw) => {
        send('view', 'presenter', `RowMoved(0, ${raw.toFixed(3)})`, () => {
          const value = Math.round(raw * 20) / 20;
          note(`Set(0, ${raw.toFixed(3)}) → ${value.toFixed(2)}`);
          send('presenter', 'model', `Set(0, ${raw.toFixed(3)})`, () => {
            if (Math.abs(volume.model - value) < 1e-6) { send('presenter', 'view', `ShowRow(0, "${percent(value)}")`, show(value)); return; }
            volume.model = value;
            send('model', 'presenter', 'Changed(0)', () => send('presenter', 'view', `ShowRow(0, "${percent(value)}")`, show(value)));
            send('model', 'engine', 'Changed(0)', () => { volume.sound = value; });
          });
        });
      };
      kit.on('reset', () => send('view', 'presenter', 'ResetPressed()', () => send('presenter', 'model', 'ResetAll()', () => {
        volume.model = 0.8;
        send('model', 'presenter', 'Changed(0)', () => send('presenter', 'view', 'ShowRow(0, "80%")', show(0.8)));
        send('model', 'engine', 'Changed(0)', () => { volume.sound = 0.8; });
      })));
      kit.on('fake', () => kit.status(kit.values.fake
        ? 'テストでは、画面の代わりに偽物を渡します。Presenter と Model は1行も変わりません。'
        : '画面は「動かされた」と知らせ、渡された文字を出すだけです。刻みに合わせる判断は Model がします。'));
      kit.status('つまみを左右に動かしてください。中途半端な値は、5%刻みに直ってから画面に戻ります。');
      hit = (x, y) => Math.abs(y - slider.y) < 26 && x > slider.x - 24 && x < slider.x + slider.w + 24;
      let sent = 0;
      const drag = (p) => {
        volume.knob = clamp((p.x - slider.x) / slider.w);
        if (Math.abs(volume.knob - sent) < 0.02 || pulses.length > 5) return;
        sent = volume.knob; change(volume.knob);
      };
      const round = (ctx, x, y, w, h, fill, stroke, line = 1.5) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); };

      return {
        down: (p) => { dragging = true; drag(p); }, move: drag,
        up: () => { dragging = false; sent = volume.knob; change(volume.knob); },
        step(dt) {
          const done = [];
          for (const pulse of pulses) if ((pulse.t += dt * 1.7 * kit.values.speed) >= 1) done.push(pulse);
          pulses = pulses.filter((p) => p.t < 1);
          for (const pulse of done) pulse.then?.();
        },
        draw(ctx, w, h) {
          const narrow = w < 620, c = kit.colors, bw = narrow ? w * 0.4 : Math.max(146, w * 0.19), bh = narrow ? 64 : 76;
          const at = narrow
            ? { view: [w * 0.26, h * 0.22], presenter: [w * 0.74, h * 0.22], model: [w * 0.74, h * 0.46], engine: [w * 0.26, h * 0.46] }
            : { view: [w * 0.13, h * 0.26], presenter: [w * 0.49, h * 0.26], model: [w * 0.86, h * 0.26], engine: [w * 0.86, h * 0.72] };
          const names = { view: [kit.values.fake ? 'FakeSettingsView' : 'SettingsView', kit.values.fake ? 'テスト用の偽物' : '見せる・知らせる'], presenter: ['SettingsPresenter', '橋渡し'], model: ['GameSettings', `値 ${volume.model.toFixed(2)}`], engine: ['音を鳴らす部品', `音量 ${percent(volume.sound)}`] };
          const line = (a, b) => { ctx.strokeStyle = c.line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...at[a]); ctx.lineTo(...at[b]); ctx.stroke(); };
          line('view', 'presenter'); line('presenter', 'model'); line('model', 'engine');
          for (const [key, [title, note]] of Object.entries(names)) {
            const [x, y] = at[key], busy = pulses.some((p) => (p.from === key && p.t < 0.15) || (p.to === key && p.t > 0.85));
            round(ctx, x - bw / 2, y - bh / 2, bw, bh, key === 'view' ? (kit.values.fake ? c.fill : c.soft) : c.fill, busy ? c.hot : c.muted, busy ? 3 : 1.5);
            kit.text(ctx, title, x, y - 11, { align: 'center', size: narrow ? 13 : 14.5, weight: 700 });
            kit.text(ctx, note, x, y + 14, { align: 'center', size: 12.5, color: c.muted });
          }
          for (const pulse of pulses) {
            const a = at[pulse.from], b = at[pulse.to], back = b[0] < a[0] || b[1] < a[1] ? 1 : -1, x = lerp(a[0], b[0], pulse.t), y = lerp(a[1], b[1], pulse.t);
            ctx.fillStyle = c.hot; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill();
            kit.text(ctx, pulse.label, clamp(x, 80, w - 80), y + back * (bh / 2 + 14), { align: 'center', size: 12.5, weight: 700, halo: c.panel });
          }
          const px = narrow ? 16 : w * 0.035, pw = narrow ? w - 32 : w * 0.56, py = narrow ? h * 0.59 : h * 0.5, ph = narrow ? 136 : h * 0.4;
          if (kit.values.fake) {
            round(ctx, px, py, pw, ph, c.fill, c.line);
            kit.text(ctx, '画面なしで動く自動テスト', px + 16, py + 22, { size: 13, color: c.muted });
            kit.text(ctx, 'view.Move(0, 0.512f)', px + 16, py + 50, { size: 14 });
            kit.text(ctx, `view.Rows[0].ValueText == "${volume.text}"`, px + 16, py + 76, { size: 14 });
            slider = { x: px + 20, y: py + ph - 26, w: pw - 40 };
          } else {
            round(ctx, px, py, pw, ph, c.page, c.ink, 2);
            kit.text(ctx, '設定', px + 18, py + 26, { size: 16, weight: 700 });
            kit.text(ctx, '音楽の大きさ', px + 18, py + 60, { size: 14 });
            kit.text(ctx, volume.text, px + pw - 18, py + 60, { size: 16, weight: 700, align: 'right' });
            slider = { x: px + 26, y: py + Math.min(ph - 26, 98), w: pw - 52 };
          }
          ctx.lineCap = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(slider.x, slider.y); ctx.lineTo(slider.x + slider.w, slider.y); ctx.stroke();
          ctx.strokeStyle = c.hot; ctx.beginPath(); ctx.moveTo(slider.x, slider.y); ctx.lineTo(slider.x + slider.w * volume.knob, slider.y); ctx.stroke();
          ctx.fillStyle = c.hot; ctx.strokeStyle = c.page; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(slider.x + slider.w * volume.knob, slider.y, 13, 0, 7); ctx.fill(); ctx.stroke();
          if (narrow) log.slice(-3).forEach((entry, i) => kit.text(ctx, entry, 16, py + ph + 16 + i * 18, { size: 12.5, color: c.muted }));
        },
      };
    },
  });
}
