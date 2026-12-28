// 動く図の共通部品。描画の大きさ、色、つまみ、指の操作、画面外での停止を引き受ける。
// 各図は DemoKit.mount(名前, 設定) を1回呼び、step と draw だけを書く。
const DemoKit = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const NAMES = {
    page: '--page', panel: '--panel', strong: '--panel-strong', ink: '--ink', muted: '--muted', line: '--line',
    accent: '--accent', hot: '--accent-fill', soft: '--fig-soft', warm: '--fig-warm', fill: '--fig-fill',
    skyTop: '--sky-top', skyLow: '--sky-low', hillFar: '--hill-far', hillMid: '--hill-mid', hillNear: '--hill-near',
    groundFar: '--ground-far', groundNear: '--ground-near', grass: '--grass', cloud: '--cloud',
    wood: '--demo-wood', stone: '--demo-stone', metal: '--demo-metal', glass: '--demo-glass', water: '--demo-water',
    skin: '--demo-skin', cloth: '--demo-cloth', hair: '--demo-hair',
  };
  const readColors = () => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [key, style.getPropertyValue(name).trim()]));
  };
  const element = (tag, attributes = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key in node && key !== 'list') node[key] = value; else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  };

  function buildControls(id, specs, values, listeners) {
    const box = element('div', { className: 'controls' });
    const refresh = {};
    const emit = (key) => (listeners[key] || []).forEach((listener) => listener(values[key]));
    for (const spec of specs) {
      const inputId = `demo-${id}-${spec.id}`;
      if (spec.type === 'button') {
        const button = element('button', { type: 'button', id: inputId, textContent: spec.label });
        button.addEventListener('click', () => emit(spec.id));
        box.append(button);
        continue;
      }
      values[spec.id] = spec.value;
      if (spec.type === 'range') {
        const format = spec.format || ((v) => `${v}${spec.unit || ''}`);
        const output = element('output', { htmlFor: inputId, textContent: format(spec.value) });
        const input = element('input', {
          type: 'range', id: inputId, min: spec.min, max: spec.max, step: spec.step ?? 'any', value: spec.value,
        });
        refresh[spec.id] = () => { input.value = values[spec.id]; output.textContent = format(values[spec.id]); };
        input.addEventListener('input', () => {
          values[spec.id] = Number(input.value);
          output.textContent = format(values[spec.id]);
          emit(spec.id);
        });
        box.append(element('label', { className: 'range', htmlFor: inputId }, element('span', { textContent: spec.label }), output, input));
      } else if (spec.type === 'toggle') {
        const input = element('input', { type: 'checkbox', id: inputId, checked: spec.value });
        refresh[spec.id] = () => { input.checked = values[spec.id]; };
        input.addEventListener('change', () => { values[spec.id] = input.checked; emit(spec.id); });
        box.append(element('label', { className: 'toggle', htmlFor: inputId }, input, element('span', { textContent: spec.label })));
      } else if (spec.type === 'choice') {
        const group = element('div', { className: 'choice', role: 'group' });
        group.setAttribute('aria-label', spec.label);
        const buttons = spec.options.map(([value, label]) => {
          const button = element('button', { type: 'button', textContent: label });
          button.addEventListener('click', () => { values[spec.id] = value; refresh[spec.id](); emit(spec.id); });
          return [value, button];
        });
        refresh[spec.id] = () => buttons.forEach(([value, button]) => button.setAttribute('aria-pressed', value === values[spec.id]));
        refresh[spec.id]();
        group.append(...buttons.map(([, button]) => button));
        box.append(element('div', { className: 'choice-row' }, element('span', { textContent: spec.label }), group));
      }
    }
    return { box, refresh };
  }

  /**
   * @param {string} id            図の名前。<figure class="demo" id="demo-名前"> に差し込む
   * @param {object} options
   *   label      図の説明（読み上げ用）
   *   height     (幅) => 高さ。CSS の画素
   *   controls   [{ id, type: 'range'|'toggle'|'choice'|'button', label, ... }]
   *   grab       (x, y) => boolean。true を返した場所だけ指の操作を受け取り、それ以外はページが動く。省くと常に受け取る
   *   create     (kit) => ({ step(dt), draw(ctx, w, h), down(p), move(p), up(p), resize(w, h) })
   * kit: values, colors, width, height, on(id, 関数), set(id, 値), status(文章), text(ctx, 文字, x, y, 設定), redraw()
   */
  function mount(id, options) {
    const figure = document.getElementById(`demo-${id}`);
    if (!figure) return null;
    const canvas = element('canvas', { role: 'img' });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', options.label);
    const status = element('p', { className: 'status' });
    status.setAttribute('aria-live', 'polite');
    const values = {};
    const listeners = {};
    const { box, refresh } = buildControls(id, options.controls || [], values, listeners);
    const play = element('button', { type: 'button', className: 'play' });
    const stage = element('div', { className: 'stage' }, canvas, play);
    figure.prepend(stage, box, status);

    const context = canvas.getContext('2d');
    const kit = {
      values, colors: readColors(), width: 0, height: 0, time: 0,
      on: (key, listener) => (listeners[key] ||= []).push(listener),
      set: (key, value) => { values[key] = value; refresh[key]?.(); },
      status: (message) => { if (status.textContent !== message) status.textContent = message; },
      redraw: () => { dirty = true; schedule(); },
      text(ctx, content, x, y, { size = 14, color, align = 'left', weight = 400, halo } = {}) {
        ctx.font = `${weight} ${size}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
        ctx.textAlign = align; ctx.textBaseline = 'middle';
        if (halo) { ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.strokeText(content, x, y); }
        ctx.fillStyle = color || kit.colors.ink;
        ctx.fillText(content, x, y);
      },
    };
    let dirty = true, running = !calm.matches, visible = false, frame = 0, last = 0, held = false;
    const scene = options.create(kit);

    const resize = () => {
      const width = stage.clientWidth;
      if (!width) return;
      const height = Math.round((options.height || ((w) => Math.min(460, Math.max(280, w * 0.56))))(width));
      const ratio = Math.min(devicePixelRatio || 1, 2);
      if (kit.width === width && kit.height === height && canvas.width === Math.round(width * ratio)) return;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      kit.width = width; kit.height = height;
      scene.resize?.(width, height);
      kit.redraw();
    };
    const paint = () => { context.clearRect(0, 0, kit.width, kit.height); scene.draw(context, kit.width, kit.height); dirty = false; };
    const tick = (now) => {
      frame = 0;
      const elapsed = Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      if ((running || held) && scene.step) { kit.time += elapsed; scene.step(elapsed); dirty = true; }
      if (dirty && kit.width) paint();
      if (visible && (running || held)) schedule(); else last = 0;
    };
    function schedule() { if (!frame) frame = requestAnimationFrame(tick); }
    const showPlay = () => {
      play.hidden = !scene.step;
      play.textContent = running ? '止める' : '動かす';
    };
    play.addEventListener('click', () => { running = !running; showPlay(); schedule(); });
    showPlay();

    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    if (scene.down || scene.move) {
      const accepts = (p) => !options.grab || options.grab(p.x, p.y);
      // 指で触った場所が操作の対象でなければ、ページのスクロールに譲る
      canvas.addEventListener('touchstart', (event) => {
        const touch = event.changedTouches[0];
        if (accepts(point(touch))) event.preventDefault();
      }, { passive: false });
      canvas.addEventListener('pointerdown', (event) => {
        const p = point(event);
        if (!accepts(p)) return;
        held = true;
        try { canvas.setPointerCapture(event.pointerId); } catch { /* 捕まえられなくても操作は続けられる */ }
        scene.down?.(p); kit.redraw();
      });
      canvas.addEventListener('pointermove', (event) => {
        const p = point(event);
        canvas.style.cursor = held ? 'grabbing' : accepts(p) ? 'grab' : 'default';
        if (held) { scene.move?.(p); kit.redraw(); } else if (scene.hover) { scene.hover(p); kit.redraw(); }
      });
      const release = () => { if (!held) return; held = false; scene.up?.(); kit.redraw(); };
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', release);
    }
    for (const spec of options.controls || []) kit.on(spec.id, () => kit.redraw());
    const recolor = () => { kit.colors = readColors(); scene.recolor?.(); kit.redraw(); };
    new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
    calm.addEventListener('change', () => { running = !calm.matches; showPlay(); schedule(); });
    new ResizeObserver(resize).observe(stage);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) schedule(); }).observe(stage);
    document.fonts?.ready.then(() => kit.redraw());
    resize();
    return kit;
  }

  // 図でよく使う計算
  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  /** 2本の骨で目標に届かせる。C# の TwoBoneIk と同じ余弦定理。bend は曲がる向き（1 か -1） */
  const twoBone = (root, target, upper, lower, bend) => {
    const dx = target.x - root.x, dy = target.y - root.y;
    const reach = clamp(Math.hypot(dx, dy), Math.abs(upper - lower) + 0.001, upper + lower - 0.001);
    const angle = Math.atan2(dy, dx) + bend * Math.acos(clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
    const middle = { x: root.x + Math.cos(angle) * upper, y: root.y + Math.sin(angle) * upper };
    const scale = reach / (Math.hypot(dx, dy) || 1);
    return { middle, end: { x: root.x + dx * scale, y: root.y + dy * scale } };
  };
  /** 種を決めた乱数。同じ種なら、いつも同じ図になる */
  const random = (seed) => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { mount, clamp, lerp, twoBone, random, element };
})();
