{
  const { lerp, clamp } = DemoKit;
  // GameFlow.cs と同じ表
  const SCREENS = {
    Boot: { label: '起動', parts: ['BootScreen'] },
    Title: { label: 'タイトル', parts: ['TitleView', 'TitlePresenter'] },
    Creator: { label: 'キャラクリ', parts: ['CreatorView', 'CreatorModel', 'CreatorPresenter'] },
    InGame: { label: 'インゲーム', parts: ['World（ECS）', 'EcsGameSession', 'InGameScreen'] },
    Pause: { label: 'ポーズ', parts: ['PauseView', 'PausePresenter'] },
    Settings: { label: '設定', parts: ['SettingsView', 'SettingsPresenter'] },
    Failure: { label: '失敗', parts: ['FailureView', 'FailurePresenter'] },
  };
  const MOVES = {
    Title: { NewGame: ['go', 'Creator'], Continue: ['go', 'InGame'], OpenSettings: ['push', 'Settings'] },
    Creator: { CharacterDecided: ['go', 'InGame'], Close: ['go', 'Title'] },
    InGame: { OpenPause: ['push', 'Pause'] },
    Pause: { Close: ['back'], OpenSettings: ['push', 'Settings'], QuitToTitle: ['go', 'Title'] },
    Settings: { Close: ['back'] },
    Failure: { Close: ['go', 'Title'] },
  };
  const PLACE = { Boot: [0.16, 0.27], Title: [0.48, 0.27], Creator: [0.16, 0.57], InGame: [0.48, 0.57], Settings: [0.83, 0.27], Pause: [0.83, 0.57], Failure: [0.16, 0.87] };
  const EDGES = [['Boot', 'Title'], ['Title', 'Creator'], ['Title', 'InGame'], ['Creator', 'InGame'], ['Pause', 'Title'], ['Failure', 'Title'],
    ['Title', 'Settings', 1], ['InGame', 'Pause', 1], ['Pause', 'Settings', 1]];

  DemoKit.mount('outgame-flow', {
    label: '画面の移動の表。合図を押すと、画面と、その画面のための部品が開いたり片付いたりする',
    height: (w) => (w < 620 ? w * 1.5 : Math.min(470, w * 0.52)),
    controls: [
      { id: 'NewGame', type: 'button', label: 'はじめから' }, { id: 'Continue', type: 'button', label: '続きから' },
      { id: 'CharacterDecided', type: 'button', label: '見た目を決定' }, { id: 'OpenPause', type: 'button', label: 'ポーズ' },
      { id: 'OpenSettings', type: 'button', label: '設定' }, { id: 'Close', type: 'button', label: '閉じる' },
      { id: 'QuitToTitle', type: 'button', label: 'タイトルへ' },
      { id: 'broken', type: 'toggle', label: 'インゲームの読み込みに失敗させる', value: false },
    ],
    create(kit) {
      let layers = [{ id: 'Title', age: 1, closing: false }], queue = [], wait = 0, flash = null;
      const top = () => layers.filter((l) => !l.closing).at(-1)?.id; // 閉じてから開くまでの間は、1枚もない
      const close = () => layers.filter((l) => !l.closing).at(-1).closing = true;
      const open = (id) => layers.push({ id, age: 0, closing: false });
      const describe = () => `いま操作できるのは「${SCREENS[top()].label}」。開いている範囲は App を含めて ${layers.filter((l) => !l.closing).length + 1} 段です。`;
      const fire = (signal) => {
        if (queue.length) { kit.status('移動の途中です。連打された合図は捨てます。'); return; }
        const from = top(), move = MOVES[from]?.[signal];
        if (!move) { kit.status(`「${SCREENS[from].label}」の表に ${signal} はないので、何も起きません。`); return; }
        flash = { from, to: move[1] ?? layers.filter((l) => !l.closing).at(-2).id, time: 0 };
        if (move[0] === 'back') queue.push(close);
        else {
          if (move[0] === 'go') layers.filter((l) => !l.closing).forEach(() => queue.push(close));
          if (move[1] === 'InGame' && kit.values.broken) {
            queue.push(() => open('InGame'), () => { close(); kit.status('開けなかったので、途中まで作った部品を片付けて「失敗」へ移ります。'); }, () => open('Failure'));
          } else queue.push(() => open(move[1]));
        }
        kit.redraw();
      };
      for (const signal of ['NewGame', 'Continue', 'CharacterDecided', 'OpenPause', 'OpenSettings', 'Close', 'QuitToTitle']) kit.on(signal, () => fire(signal));
      kit.status(describe());

      const boxOf = (id, w, h, bw, bh) => ({ x: PLACE[id][0] * w - bw / 2, y: PLACE[id][1] * h - bh / 2 });
      const edge = (ctx, a, b, dashed, hot, bw, bh, W, H) => {
        const p = PLACE[a], q = PLACE[b], x1 = p[0] * W, y1 = p[1] * H, x2 = q[0] * W, y2 = q[1] * H;
        const dx = x2 - x1, dy = y2 - y1, cut = Math.min(bw / 2 / Math.max(Math.abs(dx), 1e-3), bh / 2 / Math.max(Math.abs(dy), 1e-3)), g = 6 / Math.hypot(dx, dy);
        const sx = x1 + dx * (cut + g), sy = y1 + dy * (cut + g), ex = x2 - dx * (cut + g), ey = y2 - dy * (cut + g), angle = Math.atan2(dy, dx);
        ctx.strokeStyle = ctx.fillStyle = hot ? kit.colors.hot : kit.colors.muted; ctx.lineWidth = hot ? 3.5 : 1.6;
        ctx.setLineDash(dashed ? [6, 5] : []); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(angle - 0.4) * 10, ey - Math.sin(angle - 0.4) * 10); ctx.lineTo(ex - Math.cos(angle + 0.4) * 10, ey - Math.sin(angle + 0.4) * 10); ctx.fill();
      };
      const round = (ctx, x, y, w, h, r = 7) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

      return {
        step(dt) {
          for (const layer of layers) layer.age = clamp(layer.age + (layer.closing ? -dt : dt) * 4);
          layers = layers.filter((l) => !(l.closing && l.age <= 0));
          if (flash && (flash.time += dt) > 1) flash = null;
          if (!queue.length) return;
          wait -= dt;
          if (wait > 0) return;
          queue.shift()(); wait = 0.3;
          if (!queue.length && !kit.values.broken) kit.status(describe());
        },
        draw(ctx, w, h) {
          const narrow = w < 620, mapW = narrow ? w : w * 0.6, mapH = narrow ? h * 0.55 : h, bw = Math.min(118, mapW * 0.26), bh = 40, c = kit.colors;
          for (const [a, b, dashed] of EDGES) edge(ctx, a, b, dashed, flash && ((flash.from === a && flash.to === b) || (dashed && flash.from === b && flash.to === a)), bw, bh, mapW, mapH);
          const now = top();
          for (const id of Object.keys(SCREENS)) {
            const { x, y } = boxOf(id, mapW, mapH, bw, bh), isOpen = layers.some((l) => l.id === id && !l.closing);
            round(ctx, x, y, bw, bh); ctx.fillStyle = id === now ? c.hot : isOpen ? c.soft : c.fill; ctx.fill();
            ctx.lineWidth = 1.5; ctx.strokeStyle = isOpen ? c.ink : c.line; ctx.stroke();
            kit.text(ctx, SCREENS[id].label, x + bw / 2, y + bh / 2 + 1, { align: 'center', size: narrow ? 13 : 15, weight: isOpen ? 700 : 400, color: id === now ? '#10233f' : c.ink });
          }
          kit.text(ctx, '点線は「重ねて開く」', mapW * 0.64, mapH * 0.82, { size: narrow ? 12 : 13, color: c.muted, align: 'center' });
          kit.text(ctx, '「失敗」へは、どこからでも来る', mapW * 0.64, mapH * 0.92, { size: narrow ? 12 : 13, color: c.muted, align: 'center' });

          const sx = narrow ? 14 : mapW + 12, sw = (narrow ? w : w - 14) - sx - (narrow ? 14 : 0), rowH = narrow ? Math.min(44, (h * 0.38) / 5) : Math.min(76, h / 5.4), base = h - 14;
          kit.text(ctx, '開いている範囲', sx, narrow ? mapH + 12 : 24, { size: 14, weight: 700 });
          const drawRow = (index, title, parts, age, hot) => {
            const y = base - rowH * (index + 1) + lerp(-26, 0, age);
            ctx.globalAlpha = age; round(ctx, sx, y + 4, sw, rowH - 8); ctx.fillStyle = hot ? c.warm : c.fill; ctx.fill(); ctx.strokeStyle = hot ? c.hot : c.line; ctx.lineWidth = hot ? 2 : 1.2; ctx.stroke();
            const middle = y + rowH / 2, inline = rowH < 56;
            kit.text(ctx, title, sx + 12, inline ? middle : middle - 11, { size: 14, weight: 700 });
            kit.text(ctx, parts, sx + (inline ? 92 : 12), inline ? middle : middle + 12, { size: inline ? 11 : 12.5, color: c.muted });
            ctx.globalAlpha = 1;
          };
          drawRow(0, 'App', narrow ? '設定、保存、FlowMachine' : '設定、保存、FlowMachine（ずっと残る）', 1, false);
          layers.forEach((layer, i) => drawRow(i + 1, SCREENS[layer.id].label, SCREENS[layer.id].parts.join('、'), layer.age, layer.id === now && !layer.closing));
        },
      };
    },
  });
}
