{
  const { clamp } = DemoKit;
  // GameWiring.cs の設定画面とインゲームを、そのまま写した配線
  const PARTS = {
    ScreenLayer: { scope: 0, needs: [], given: true }, ScreenAssets: { scope: 0, needs: [], given: true }, SaveFolder: { scope: 0, needs: [], given: true },
    GameSettings: { scope: 0, needs: [] }, SaveFiles: { scope: 0, needs: ['GameSettings', 'SaveFolder'] },
    SettingsView: { scope: 1, needs: ['ScreenLayer', 'ScreenAssets'] }, SettingsPresenter: { scope: 1, needs: ['GameSettings', 'SettingsView', 'SaveFiles'] },
  };
  const PLACE = {
    ScreenLayer: [0.13, 0.35], ScreenAssets: [0.36, 0.2], GameSettings: [0.635, 0.2], SaveFolder: [0.865, 0.2], SaveFiles: [0.865, 0.37],
    SettingsView: [0.25, 0.68], SettingsPresenter: [0.635, 0.68],
  };
  const NARROW = {
    ScreenLayer: [0.18, 0.38], ScreenAssets: [0.4, 0.26], SaveFolder: [0.52, 0.12], GameSettings: [0.6, 0.4], SaveFiles: [0.83, 0.25],
    SettingsView: [0.28, 0.72], SettingsPresenter: [0.72, 0.72],
  };
  DemoKit.mount('di-container', {
    label: 'コンテナの配線図。取り出すと、必要な部品から順番に作られる。登録を間違えると、開く前に止まる',
    height: (w) => (w < 620 ? w * 1.15 : clamp(w * 0.5, 410, 440)),
    controls: [
      { id: 'open', type: 'button', label: '設定画面を開く' }, { id: 'close', type: 'button', label: '閉じる' },
      { id: 'mistake', type: 'choice', label: '配線の間違い', options: [['none', 'なし'], ['missing', '保存の登録を忘れる'], ['loop', '輪にする']], value: 'none' },
    ],
    create(kit) {
      const made = {}, order = [];
      let queue = [], wait = 0, visits = 0;
      const give = () => { for (const [name, part] of Object.entries(PARTS)) if (part.given) made[name] = 1; };
      const clear = () => { for (const key of Object.keys(made)) delete made[key]; order.length = 0; queue = []; give(); };
      const problem = () => ({ missing: 'SettingsPresenter に必要な IGameSaver が登録されていません。', loop: '依存が輪になっています: GameSettings → SaveFiles → GameSettings。' })[kit.values.mistake];
      const refresh = () => {
        clear(); visits = 0;
        kit.status(problem() ? `組み立てに失敗しました。${problem()} 画面は1枚も開いていません。` : '配線に問題はありません。「設定画面を開く」を押すと、足りない部品から順に作ります。');
      };
      kit.on('mistake', refresh);
      kit.on('open', () => {
        if (problem()) { kit.status(`開けません。${problem()}`); return; }
        if (queue.length || made.SettingsPresenter) return;
        visits++;
        const visit = (name) => { if (made[name] || queue.includes(name)) return; PARTS[name].needs.forEach(visit); queue.push(name); };
        order.length = 0; visit('SettingsPresenter'); wait = 0;
        kit.status(visits === 1 ? 'App の部品も、初めて必要になったので、いま作ります。' : `${visits}回目は、App の部品が残っているので、画面の2つだけを作ります。`);
      });
      kit.on('close', () => {
        if (!made.SettingsPresenter) return;
        delete made.SettingsPresenter; delete made.SettingsView; order.length = 0;
        kit.status('内側の範囲だけを片付けました。App の部品は残っています。もう一度開いてみてください。');
      });
      refresh();
      return {
        step(dt) {
          for (const key of Object.keys(made)) made[key] = clamp(made[key] + dt * 3);
          if (!queue.length || (wait -= dt) > 0) return;
          const name = queue.shift(); made[name] = 0.01; order.push(name); wait = 0.55;
          if (!queue.length) kit.status(`作った順は ${order.join(' → ')} です。閉じるときは、画面の部品だけを逆の順に片付けます。`);
        },
        draw(ctx, w, h) {
          const c = kit.colors, narrow = w < 620, bw = narrow ? w * 0.28 : Math.min(170, w * 0.2), bh = narrow ? 34 : 42, size = narrow ? 10.5 : 14, place = narrow ? NARROW : PLACE;
          const X = (name) => place[name][0] * w, Y = (name) => place[name][1] * h + 10, bad = kit.values.mistake;
          const area = (y, height, title, open) => {
            ctx.beginPath(); ctx.roundRect(8, y, w - 16, height, 10); ctx.fillStyle = open ? c.fill : c.panel; ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
            ctx.setLineDash(open ? [] : [6, 5]); ctx.strokeStyle = c.muted; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
            kit.text(ctx, title, 20, y + 18, { size: 13, weight: 700, color: c.muted });
          };
          area(8, h * 0.47, 'App の範囲', true); area(h * 0.55, h * 0.28, '設定画面の範囲', !!made.SettingsView);
          const arrow = (a, b, hot, bendX = 0) => {
            const x1 = X(a), y1 = Y(a), x2 = X(b), y2 = Y(b), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), cut = Math.min(bw / 2 / Math.max(Math.abs(dx), 1e-3), bh / 2 / Math.max(Math.abs(dy), 1e-3)) + 5 / len;
            const sx = x1 + dx * cut + bendX, sy = y1 + dy * cut, ex = x2 - dx * cut + bendX, ey = y2 - dy * cut, angle = Math.atan2(ey - sy, ex - sx);
            ctx.strokeStyle = ctx.fillStyle = hot ? c.hot : c.muted; ctx.lineWidth = hot ? 3 : 1.6; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(angle - 0.4) * 9, ey - Math.sin(angle - 0.4) * 9); ctx.lineTo(ex - Math.cos(angle + 0.4) * 9, ey - Math.sin(angle + 0.4) * 9); ctx.fill();
          };
          for (const [name, part] of Object.entries(PARTS)) for (const need of part.needs) {
            if (bad === 'missing' && (name === 'SaveFiles' || need === 'SaveFiles')) { if (name === 'SettingsPresenter') arrow(name, need, true); continue; }
            arrow(name, need, bad === 'loop' && name === 'SaveFiles' && need === 'GameSettings', bad === 'loop' && name === 'SaveFiles' && need === 'GameSettings' ? -14 : 0);
          }
          if (bad === 'loop') arrow('GameSettings', 'SaveFiles', true, 14);
          for (const name of Object.keys(PARTS)) {
            const x = X(name), y = Y(name), lost = bad === 'missing' && name === 'SaveFiles', amount = made[name] || 0, index = order.indexOf(name);
            ctx.beginPath(); ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 7); ctx.fillStyle = c.page; ctx.fill();
            if (amount) { ctx.globalAlpha = amount; ctx.fillStyle = PARTS[name].given ? c.soft : c.warm; ctx.fill(); ctx.globalAlpha = 1; }
            ctx.setLineDash(lost ? [5, 4] : []); ctx.strokeStyle = lost ? c.hot : amount ? c.ink : c.line; ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
            kit.text(ctx, lost ? '（登録なし）' : name, x, y + 1, { align: 'center', size, weight: amount ? 700 : 400, color: lost ? c.accent : c.ink });
            if (index >= 0) { ctx.fillStyle = c.hot; ctx.beginPath(); ctx.arc(x - bw / 2, y - bh / 2, 11, 0, 7); ctx.fill(); kit.text(ctx, String(index + 1), x - bw / 2, y - bh / 2 + 1, { align: 'center', size: 13, weight: 700, color: '#10233f' }); }
          }
          const note = ['矢印は「必要としている」向き。', '青は外から渡した物、橙はコンテナが作った物。'];
          (narrow ? note : [note.join('')]).forEach((line, i) => kit.text(ctx, line, 12, h - (narrow ? 34 - i * 18 : 22), { size: narrow ? 12 : 13, color: c.muted }));
        },
      };
    },
  });
}
