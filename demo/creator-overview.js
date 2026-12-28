// 目玉の図。スマートフォンの画面の中で、実際に顔を作れる。項目、量子化、共有コードは C# と同じもの。
{
  const figure = document.getElementById('demo-creator-overview');
  const { element: el, clamp } = DemoKit;
  const F = DemoFace;
  const STORE = 'openworld-creator-code';

  const CSS = `
  .cc { display: grid; gap: 1.25rem; padding: 1rem; background: var(--panel-strong); border-radius: .5rem; }
  .cc *, .cc { min-width: 0; }
  .cc-phone { width: 100%; max-width: 25rem; margin: 0 auto; border: 3px solid var(--ink); border-radius: 1.6rem; overflow: hidden; background: var(--page); display: grid; }
  .cc-stage { position: relative; }
  .cc-stage canvas { display: block; width: 100%; touch-action: pan-y; }
  .cc-over { position: absolute; display: flex; gap: .4rem; }
  .cc-over button { background: var(--page); border-radius: 2rem; padding: .2rem .9rem; font-size: .85rem; }
  .cc-over button:disabled { opacity: .45; cursor: default; }
  .cc-tabs, .cc-chips { display: flex; overflow-x: auto; scrollbar-width: none; }
  .cc-tabs { border-block: 1px solid var(--line); }
  .cc-tabs button { flex: 1 0 auto; border: 0; border-radius: 0; background: transparent; padding: .3rem .6rem; font-weight: 500; }
  .cc .cc-tabs button[aria-selected="true"] { background: transparent; color: var(--accent); box-shadow: inset 0 -3px var(--accent-fill); font-weight: 700; }
  .cc-chips { gap: .4rem; padding: .6rem .8rem 0; }
  .cc-chips button { flex: none; border-radius: 2rem; padding: .2rem 1rem; }
  .cc-panel { height: 17.5rem; overflow-y: auto; padding: .6rem .8rem 1rem; display: grid; gap: .5rem; align-content: start; grid-auto-rows: max-content; }
  .cc-row { display: flex; align-items: center; gap: .5rem; }
  .cc-row > span { flex: none; font-size: .85rem; color: var(--muted); }
  .cc-strip { display: flex; gap: .35rem; overflow-x: auto; padding: 2px; scrollbar-width: thin; }
  .cc .cc-strip button { flex: none; width: 4.1rem; min-height: 4.2rem; padding: .15rem; display: grid; place-items: center; gap: 0; font-size: .68rem; line-height: 1.3; background: var(--page); color: var(--ink); }
  .cc .cc-strip button[aria-pressed="true"] { outline: 3px solid var(--accent-fill); outline-offset: -2px; background: var(--page); color: var(--ink); border-color: transparent; }
  .cc-strip svg, .cc .cc-strip canvas { width: 3.7rem; height: 3rem; color: var(--ink); border-radius: .25rem; }
  .demo .cc-slider.range { display: grid; flex: none; max-width: none; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0 .6rem; align-items: center; font-size: .9rem; line-height: 1.5; }
  .cc-slider output { font-variant-numeric: tabular-nums; font-weight: 700; }
  .cc-slider input { grid-column: 1 / -1; }
  .cc .cc-slider button { min-height: 1.9rem; padding: 0 .6rem; font-size: .78rem; visibility: hidden; }
  .cc .cc-slider.changed button { visibility: visible; }
  .cc-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr)); gap: .35rem; }
  .cc .cc-swatches button { min-height: 2.75rem; padding: 0; border-radius: .35rem; border: 1px solid var(--line); }
  .cc .cc-swatches button[aria-pressed="true"] { outline: 3px solid var(--accent-fill); outline-offset: 1px; }
  .cc-side { display: grid; gap: .9rem; align-content: start; }
  .cc-side h4 { margin: 0; font-size: 1rem; line-height: 1.5; }
  .cc-side p { margin: 0; font-size: .9rem; line-height: 1.7; }
  .cc-code { font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: .82rem; line-height: 1.7; background: var(--page); border: 1px solid var(--line); border-radius: .35rem; padding: .6rem .75rem; overflow-wrap: anywhere; user-select: all; }
  .cc-bars { display: flex; height: 1.6rem; gap: 2px; }
  .cc-bars i { display: block; background: var(--page); border: 1px solid var(--line); border-radius: 2px; }
  .cc-bars i.on { background: var(--accent-fill); border-color: transparent; }
  .cc-buttons { display: flex; flex-wrap: wrap; gap: .5rem; }
  .cc-side input { font: inherit; font-size: 1rem; width: 100%; min-height: 2.75rem; padding: .3rem .75rem; color: var(--ink); background: var(--page); border: 1px solid var(--line); border-radius: .35rem; }
  .cc-list { margin: 0; padding: 0; list-style: none; font-size: .88rem; display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: 0 1rem; }
  .cc-list li { display: flex; justify-content: space-between; border-bottom: 1px solid var(--line); margin: 0; padding: .15rem 0; }
  .cc-list b { font-variant-numeric: tabular-nums; }
  @media (min-width: 62rem) { .cc { grid-template-columns: 25rem minmax(0, 1fr); gap: 1.75rem; padding: 1.5rem; } }
  `;

  // ---- 始まりの顔 ----------------------------------------------------------
  const wear = (recipe, slot, kind, values = {}) => {
    const place = F.STAMPS[kind]?.place;
    recipe[`Makeup${slot}`] = kind;
    if (place) [recipe[`M${slot}X`], recipe[`M${slot}Y`], recipe[`M${slot}Size`], recipe[`M${slot}IsSymmetric`]] = place;
    for (const key in values) recipe[`M${slot}${key}`] = values[key];
  };
  const make = (values, dress) => { const r = Object.assign(F.createRecipe(), values); dress?.(r); return r; };
  const PRESETS = [
    ['旅人', make({ Hair: 1, HairAccentRatio: 42, HairAccentSmooth: 70, HairAccentLight: 11 }, (r) => wear(r, 0, 5, { Opacity: 45, Light: 12 }))],
    ['剣士', make({ Hair: 2, EyeA: 1, EyeB: 6, EyeBlend: 40, OutlineA: 3, OutlineB: 0, OutlineBlend: 55, HairHue: 52, HairLight: 4, HairChroma: 3, BrowLight: 3, BrowHue: 52, Brow: 3, IrisLeftHue: 15, IrisLeftLight: 11, MouthA: 1, NoseA: 1, BodyHeight: 14, Muscle: 7 }, (r) => wear(r, 0, 10, { Light: 7, Chroma: 5, Opacity: 60 }))],
    ['歌い手', make({ Hair: 4, EyeA: 2, EyeB: 7, EyeBlend: 45, HairHue: 60, HairChroma: 1, HairLight: 13, HairAccentHue: 66, HairAccentChroma: 7, HairAccentLight: 11, HairAccentRatio: 58, HairAccentSmooth: 90, BrowLight: 9, BrowHue: 60, BrowChroma: 1, IrisLeftHue: 60, IrisLeftLight: 9 }, (r) => { wear(r, 0, 3, { Hue: 66, Opacity: 60, Light: 11 }); wear(r, 1, 1, { X: 65, Y: 48, Light: 2, Chroma: 2 }); })],
    ['職人', make({ Hair: 8, Beard: 1, Mustache: 1, OutlineA: 4, OutlineB: 7, OutlineBlend: 35, EyeA: 8, EyeB: 6, EyeBlend: 55, SkinHue: 40, SkinChroma: 7, SkinLight: 10, HairLight: 3, BrowLight: 3, BeardLight: 3, Brow: 5, IrisLeftHue: 12, IrisLeftLight: 7, NoseA: 6, MouthA: 1, Muscle: 9, BodyGirth: 72, BodyHeight: 13 })],
    ['星読み', make({ Hair: 3, EyeA: 7, EyeB: 0, EyeBlend: 30, OutlineA: 8, HairHue: 54, HairChroma: 6, HairLight: 7, HairAccentHue: 40, HairAccentLight: 12, HairAccentRatio: 30, BrowHue: 54, BrowLight: 5, IrisLeftHue: 17, IrisLeftLight: 12, IrisLeftChroma: 9, EyeHighlight: 4, BodyHeight: 3 }, (r) => { wear(r, 0, 9, { Hue: 17, Light: 13, Metal: 7, Emission: 6 }); wear(r, 1, 8, { Hue: 17, Light: 13, Metal: 7, Emission: 6, Size: 12, X: 74, Y: 60 }); })],
    ['獣使い', make({ Hair: 7, EyeA: 5, SkinHue: 40, SkinChroma: 9, SkinLight: 8, HairHue: 14, HairChroma: 3, HairLight: 12, HairAccentHue: 8, HairAccentLight: 6, HairAccentRatio: 35, HairAccentSmooth: 20, BrowLight: 9, IrisLeftHue: 22, IrisLeftLight: 11, IsRightEyeSeparate: 1, IrisRightHue: 44, IrisRightLight: 11, MouthA: 6, NoseA: 5 }, (r) => wear(r, 0, 6, { Hue: 12, Light: 14, Chroma: 3, Opacity: 90 }))],
  ];

  // ---- 画面の分類 ----------------------------------------------------------
  const LABELS = {
    FaceLength: '顔の長さ', CheekWidth: '頬の幅', JawWidth: 'えらの幅', ChinLength: 'あごの長さ', ChinWidth: 'あごの幅',
    EyeSize: '大きさ', EyeWidth: '横幅', EyeHeight: '縦の長さ', EyeSpacing: '左右の間隔', EyeDepth: '奥行き', EyeRotation: '傾き', EyeInner: '目頭の高さ', EyeOuter: '目尻の高さ', EyeUpperLid: '上まぶた', EyeLowerLid: '下まぶた',
    IrisLeftSize: '瞳の大きさ', IrisRightSize: '右の瞳の大きさ',
    BrowHeight: '高さ', BrowSpacing: '左右の間隔', BrowWidth: '横幅', BrowAngle: '傾き', BrowThickness: '太さ', BrowOpacity: '濃さ', LashLength: 'まつげの長さ', LashDensity: 'まつげの濃さ',
    NoseHeight: '高さ', NoseWidth: '幅', NoseDepth: '奥行き', NoseAngle: '先の向き', NostrilWidth: '小鼻',
    MouthHeight: '高さ', MouthWidth: '幅', MouthDepth: '奥行き', LipThickness: '唇の厚み', MouthCorner: '口角',
    HairFrontLength: '前髪の長さ', HairBackLength: '後ろ髪の長さ', HairAccentRatio: '2色目の割合', HairAccentSmooth: '境目のなめらかさ',
    BodyHeight: '身長', HeadSize: '頭の大きさ', LegLength: '脚の長さ', BodyGirth: '体の太さ', Muscle: '筋肉', SkinTextureAmount: '質感の強さ', WrinkleAmount: 'しわの深さ',
    Opacity: '濃さ', X: '横の位置', Y: '縦の位置', Size: '大きさ', Angle: '角度', Gloss: 'つや', Metal: '金属', Relief: '立体', Emission: '発光',
  };
  const nameOf = (key) => { const m = /^M(\d)(.+)$/.exec(key); return m ? `化粧${Number(m[1]) + 1} ${LABELS[m[2]] || { Hue: '色相', Chroma: '鮮やかさ', Light: '明るさ', Flip: '反転', IsSymmetric: '左右対称' }[m[2]]}` : LABELS[key]; };
  const slider = (...keys) => ({ kind: 'sliders', keys });
  const makeup = (slot) => [`枠${slot + 1}`, [{ kind: 'stamps', slot }, { kind: 'color', key: `M${slot}`, palette: 'makeup' }, slider(...['Opacity', 'X', 'Y', 'Size', 'Angle'].map((n) => `M${slot}${n}`)), { kind: 'flip', slot }, slider(...['Gloss', 'Metal', 'Relief', 'Emission'].map((n) => `M${slot}${n}`))]];
  const TABS = [
    ['はじめ', 'bust', [['始まりの顔', [{ kind: 'presets' }]], ['肌の色', [{ kind: 'color', key: 'Skin', palette: 'skin' }]], ['質感', [{ kind: 'list', key: 'SkinTexture', names: ['なめらか', '毛穴', 'ざらつき', '細かい粒', 'まだら', '荒れ'] }, slider('SkinTextureAmount'), { kind: 'list', key: 'Wrinkle', names: ['ほうれい線', '目の下', '両方', '額も'] }, slider('WrinkleAmount')]]]],
    ['輪郭', 'face', [['形', [{ kind: 'shapes', key: 'Outline', list: F.OUTLINES, icon: 'outline' }]], ['調整', [slider('FaceLength', 'CheekWidth', 'JawWidth', 'ChinLength', 'ChinWidth')]]]],
    ['目', 'eyes', [['形', [{ kind: 'shapes', key: 'Eye', list: F.EYES, icon: 'eye' }]], ['調整', [slider('EyeSize', 'EyeWidth', 'EyeHeight', 'EyeSpacing', 'EyeRotation', 'EyeInner', 'EyeOuter', 'EyeUpperLid', 'EyeLowerLid', 'EyeDepth')]], ['瞳の色', [{ kind: 'color', key: 'IrisLeft', palette: 'iris' }, slider('IrisLeftSize'), { kind: 'separate' }]], ['瞳の光', [{ kind: 'list', key: 'EyeHighlight', names: F.HIGHLIGHTS }]]]],
    ['眉', 'eyes', [['形', [{ kind: 'list', key: 'Brow', names: F.BROWS.map((b) => b.name), icon: 'brow' }, slider('BrowHeight', 'BrowSpacing', 'BrowWidth', 'BrowAngle', 'BrowThickness', 'BrowOpacity')]], ['色', [{ kind: 'color', key: 'Brow', palette: 'hair' }]], ['まつげ', [slider('LashLength', 'LashDensity'), { kind: 'color', key: 'Lash', palette: 'hair' }]]]],
    ['鼻', 'lower', [['形', [{ kind: 'shapes', key: 'Nose', list: F.NOSES }]], ['調整', [slider('NoseHeight', 'NoseWidth', 'NoseDepth', 'NoseAngle', 'NostrilWidth')]]]],
    ['口', 'lower', [['形', [{ kind: 'shapes', key: 'Mouth', list: F.MOUTHS }]], ['調整', [slider('MouthHeight', 'MouthWidth', 'LipThickness', 'MouthCorner')]], ['ひげ', [{ kind: 'list', key: 'Beard', names: ['なし', ...F.BEARDS.slice(1).map((b) => b.name)] }, { kind: 'list', key: 'Mustache', names: ['なし', ...F.MUSTACHES.slice(1).map((b) => b.name)] }, { kind: 'color', key: 'Beard', palette: 'hair' }]]]],
    ['髪', 'bust', [['髪型', [{ kind: 'list', key: 'Hair', names: ['なし', ...F.HAIRS.slice(1).map((h) => h.name)] }, slider('HairFrontLength', 'HairBackLength')]], ['色', [{ kind: 'color', key: 'Hair', palette: 'hair' }]], ['2色目', [slider('HairAccentRatio', 'HairAccentSmooth'), { kind: 'color', key: 'HairAccent', palette: 'hair' }]]]],
    ['化粧', 'face', [makeup(0), makeup(1), makeup(2)]],
    ['体', 'body', [['体形', [slider('BodyHeight', 'HeadSize', 'LegLength', 'BodyGirth', 'Muscle')]]]],
  ];
  // どこを見せるか。選んだ分類に合わせてカメラが寄る（中心の y、倍率）
  const CAMERAS = { bust: [8, 0.86], face: [14, 1.3], eyes: [4, 1.85], lower: [46, 1.75], body: [0, 1] };
  const PALETTES = {
    skin: [[38, 3, 14], [36, 4, 14], [40, 4, 13], [38, 6, 13], [40, 7, 12], [40, 8, 11], [41, 9, 9], [40, 9, 8], [38, 8, 6], [36, 7, 5], [36, 5, 3], [20, 4, 13]],
    iris: [[43, 7, 9], [48, 9, 9], [52, 10, 8], [58, 10, 8], [66, 9, 9], [2, 10, 9], [8, 11, 10], [15, 10, 11], [20, 10, 12], [28, 9, 10], [34, 8, 10], [12, 4, 7], [54, 1, 9]],
    hair: [[11, 4, 6], [11, 2, 3], [54, 2, 2], [60, 1, 13], [14, 4, 12], [16, 7, 13], [8, 9, 10], [5, 10, 8], [71, 9, 10], [66, 7, 11], [60, 9, 8], [52, 9, 8], [44, 8, 11], [32, 7, 10]],
    makeup: [[4, 9, 11], [4, 12, 9], [2, 5, 8], [70, 9, 11], [64, 9, 9], [54, 10, 7], [44, 8, 11], [30, 8, 11], [17, 8, 13], [10, 10, 11], [8, 5, 5], [11, 1, 15], [11, 1, 1]],
  };

  if (figure) {
    let recipe = PRESETS[0][1], start = recipe, isRestored = false;
    try { const saved = localStorage.getItem(STORE), read = saved && F.decode(saved); if (read?.recipe) { recipe = read.recipe; isRestored = true; } } catch { /* 保存できない場所でも図は動く */ }
    recipe = { ...recipe };
    const history = { items: [{ ...recipe }], at: 0, key: '' };
    let tab = 0, page = 0, light = 'day', mood = 'calm', isComparing = false, blink = 0, gaze = { x: 0, y: 0 }, camera = [...CAMERAS.bust], message = '';

    figure.prepend(el('style', { textContent: CSS }));
    const canvas = el('canvas', {}); canvas.setAttribute('role', 'img');
    const button = (label, action, attributes = {}) => { const b = el('button', { type: 'button', textContent: label, ...attributes }); b.addEventListener('click', action); return b; };
    const lightButton = button('', () => { const keys = Object.keys(F.LIGHTS); light = keys[(keys.indexOf(light) + 1) % keys.length]; update(); });
    const moodButton = button('', () => { const keys = Object.keys(F.MOODS); mood = keys[(keys.indexOf(mood) + 1) % keys.length]; update(); });
    const undo = button('戻す', () => travel(-1)), redo = button('進む', () => travel(1));
    const compare = button('長押しで比べる', () => {});
    const hold = (on) => (event) => { if (event.type === 'keydown' && event.key !== ' ' && event.key !== 'Enter') return; isComparing = on; draw(); };
    compare.addEventListener('pointerdown', hold(true)); compare.addEventListener('keydown', hold(true));
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) compare.addEventListener(type, hold(false));
    compare.addEventListener('contextmenu', (event) => event.preventDefault());
    const over = (style, ...children) => { const box = el('div', { className: 'cc-over' }, ...children); box.style.cssText = style; return box; };
    const stage = el('div', { className: 'cc-stage' }, canvas, over('left:.6rem;top:.6rem', lightButton), over('right:.6rem;top:.6rem', moodButton), over('left:.6rem;bottom:.6rem', undo, redo), over('right:.6rem;bottom:.6rem', compare));
    const tabs = el('div', { className: 'cc-tabs', role: 'tablist' }), chips = el('div', { className: 'cc-chips' }), panel = el('div', { className: 'cc-panel' });
    tabs.setAttribute('role', 'tablist');
    const phone = el('div', { className: 'cc-phone' }, stage, tabs, chips, panel);
    const code = el('div', { className: 'cc-code' }), count = el('p'), bars = el('div', { className: 'cc-bars' }), list = el('ul', { className: 'cc-list' }), notice = el('p');
    notice.setAttribute('aria-live', 'polite');
    const input = el('input', { type: 'text', placeholder: 'もらったコードを貼り付ける', autocomplete: 'off', spellcheck: false }); input.setAttribute('aria-label', '共有コード');
    const read = () => {
      const result = F.decode(input.value);
      if (result.error) { message = result.error; update(); return; }
      recipe = result.recipe; message = 'コードから顔を作りました。'; push(); update(true);
    };
    const side = el('div', { className: 'cc-side' },
      el('div', { className: 'cc-buttons' }, button('おまかせ', () => { recipe = randomFace(); message = '範囲の中から作りました。気に入らなければ「戻す」で戻れます。'; push(); update(true); }), button('最初の顔に戻す', () => { recipe = { ...start }; message = '最初の顔に戻しました。'; push(); update(true); })),
      el('h4', { textContent: 'この顔の共有コード' }), code, count, bars,
      el('div', { className: 'cc-buttons' }, button('コピー', async () => { try { await navigator.clipboard.writeText(F.encode(recipe)); message = 'コピーしました。別の端末のこの図に貼り付けると、同じ顔になります。'; } catch { getSelection().selectAllChildren(code); message = 'コピーできない環境です。選択した文字を手で写してください。'; } update(); })),
      input,
      el('div', { className: 'cc-buttons' }, button('コードを読み込む', read), button('わざと1文字まちがえる', () => { const text = F.encode(recipe), i = 3 + Math.floor(Math.random() * (text.length - 5)); input.value = F.formatCode(text.slice(0, i) + (text[i] === 'K' ? 'M' : 'K') + text.slice(i + 1)); read(); })),
      notice, el('h4', { textContent: '標準から動かした項目' }), list);
    figure.prepend(el('div', { className: 'cc' }, phone, side));

    // ---- 値の変更と履歴 ----------------------------------------------------
    const push = (key = '') => {
      // 同じつまみを動かし続けた間は、1回分の履歴にまとめる
      if (key && key === history.key && history.at > 0) history.items[history.at] = { ...recipe };
      else { history.items.length = history.at + 1; history.items.push({ ...recipe }); if (history.items.length > 60) history.items.shift(); history.at = history.items.length - 1; }
      history.key = key;
      try { localStorage.setItem(STORE, F.encode(recipe)); } catch { /* 保存できなくても続ける */ }
    };
    const travel = (step) => { history.at = clamp(history.at + step, 0, history.items.length - 1); history.key = ''; recipe = { ...history.items[history.at] }; message = ''; update(true); };
    const change = (key, value, isContinuous = false) => { F.setValue(recipe, key, value); message = ''; push(isContinuous ? key : ''); update(!isContinuous); };
    const randomFace = () => {
      const r = Math.random, middle = (spread) => 50 + (r() + r() + r() - 1.5) * spread, any = (a) => a[Math.floor(r() * a.length)], next = F.createRecipe();
      const put = (key, [h, c, l]) => { F.setValue(next, `${key}Hue`, h + r() * 4 - 2); F.setValue(next, `${key}Chroma`, c + r() * 2 - 1); F.setValue(next, `${key}Light`, l + r() * 1.4 - 0.7); };
      for (const f of F.FIELDS) if (f.steps === 101 && !f.isPart && f.initial === 50) F.setValue(next, f.key, middle(26));
      for (const key of ['Outline', 'Eye', 'Nose', 'Mouth']) { next[`${key}A`] = Math.floor(r() * 9); next[`${key}B`] = Math.floor(r() * 9); F.setValue(next, `${key}Blend`, r() * 100); }
      const hair = any(PALETTES.hair); put('Skin', any(PALETTES.skin.slice(0, 11))); put('Hair', hair); put('Brow', [hair[0], hair[1], Math.max(2, hair[2] - 3)]); put('IrisLeft', any(PALETTES.iris)); put('HairAccent', any(PALETTES.hair));
      next.Hair = 1 + Math.floor(r() * 8); next.Brow = Math.floor(r() * F.BROWS.length); next.HairAccentRatio = r() < 0.5 ? 0 : Math.round(20 + r() * 50); next.EyeHighlight = r() < 0.6 ? 0 : Math.floor(r() * 7);
      if (r() < 0.25) { next.IsRightEyeSeparate = 1; put('IrisRight', any(PALETTES.iris)); }
      if (r() < 0.75) { const kind = 1 + Math.floor(r() * (F.STAMPS.length - 1)); wear(next, 0, kind); put('M0', kind < 3 ? [10, 5, 4] : any(PALETTES.makeup)); }
      next.BodyHeight = Math.floor(3 + r() * 14); next.Muscle = Math.floor(r() * 10);
      return next;
    };

    // ---- 操作の部品 --------------------------------------------------------
    const path = (points, close) => { let d = ''; const spy = { moveTo: (x, y) => { d += `M${x.toFixed(1)} ${y.toFixed(1)}`; }, bezierCurveTo: (...v) => { d += `C${v.map((n) => n.toFixed(1)).join(' ')}`; } }; F.curve(spy, points); return d + (close ? 'Z' : ''); };
    const icons = {
      outline: (p) => `<svg viewBox="-100 -150 200 270"><path d="M-86 -40C-86 -150 86 -150 86 -40${path([p[0], ...p.slice(1), ...F.mirror(p).slice(1)]).replace(/^M[^C]+/, '')}" fill="none" stroke="currentColor" stroke-width="8"/></svg>`,
      eye: (p) => `<svg viewBox="-38 -32 80 62"><ellipse cx="1" cy="0" rx="14" ry="${((p[6][1] - p[2][1]) / 2).toFixed(1)}" fill="currentColor" opacity=".35"/><path d="${path([p[0], p[1], p[2], p[3], p[4], p[8]])}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="${path(p.slice(4, 8))}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
      brow: (b) => `<svg viewBox="-28 -16 56 32"><path d="${path(b.points)}" fill="none" stroke="currentColor" stroke-width="${b.widths[1]}" stroke-linecap="round"/></svg>`,
    };
    const refreshers = [];
    /** 選ぶ前に結果が見えるよう、候補を今の顔に当てはめて小さく描く */
    const thumb = (values, [y, zoom], options = {}) => {
      const c = el('canvas', { width: 124, height: 100 }), x = c.getContext('2d');
      const r = { ...recipe, ...values };
      if (options.stamp) { x.translate(62, 50); x.scale(34, 34); x.beginPath(); options.stamp.draw(x); x.fillStyle = getComputedStyle(figure).color; x.fill(); }
      else F.drawPortrait(x, r, { x: 62, y: 50 - y * 0.4 * zoom, scale: 0.4 * zoom }, { onlyFace: options.onlyFace });
      return c;
    };
    const sliderRow = (key, label) => {
      const f = F.field[key], signedLook = f.initial === 50 && f.steps === 101;
      const out = el('output'), range = el('input', { type: 'range', min: 0, max: f.steps - 1, step: 1, value: recipe[key] });
      range.setAttribute('aria-label', label || nameOf(key));
      const row = el('div', { className: 'cc-slider range' }, el('span', { textContent: label || nameOf(key) }), button('標準へ', () => change(key, f.initial)), out, range);
      const show = () => { range.value = recipe[key]; out.textContent = signedLook ? (recipe[key] > 50 ? '+' : '') + (recipe[key] - 50) : key === 'BodyHeight' ? `${Math.round(F.bodyOf(recipe).height)}cm` : key.endsWith('Angle') && key[0] === 'M' ? `${recipe[key] * 5}°` : recipe[key]; row.classList.toggle('changed', recipe[key] !== f.initial); };
      range.addEventListener('input', () => change(key, Number(range.value), true));
      range.addEventListener('change', () => { history.key = ''; });
      refreshers.push(show); show();
      return row;
    };
    const strip = (entries, get, set, label) => {
      const box = el('div', { className: 'cc-strip', role: 'group' }); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
      const buttons = entries.map(([name, icon], i) => { const b = button('', () => set(i)); if (typeof icon === 'string') b.innerHTML = icon; else if (icon) b.append(icon); b.append(name); if (!entries.some((e) => e[1])) b.style.minHeight = '2.75rem'; box.append(b); return b; });
      const show = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === get())));
      refreshers.push(show); show();
      requestAnimationFrame(() => { const b = buttons[get()]; if (b) box.scrollLeft = b.offsetLeft - box.offsetLeft - 60; });
      return box;
    };
    const colorBlock = (key, palette) => {
      const swatches = el('div', { className: 'cc-swatches' }), range = key === 'Skin' ? F.RANGES.Skin : F.RANGES.Free;
      const buttons = PALETTES[palette].map(([h, c, l]) => { const b = button('', () => { recipe[`${key}Hue`] = h; recipe[`${key}Chroma`] = c; change(`${key}Light`, l); }); b.style.background = F.css(F.pick(range, h, c, l)); b.setAttribute('aria-label', `色相${h} 鮮やかさ${c} 明るさ${l}`); swatches.append(b); return [b, h, c, l]; });
      const show = () => buttons.forEach(([b, h, c, l]) => b.setAttribute('aria-pressed', String(recipe[`${key}Hue`] === h && recipe[`${key}Chroma`] === c && recipe[`${key}Light`] === l)));
      refreshers.push(show); show();
      return [swatches, sliderRow(`${key}Hue`, '色相'), sliderRow(`${key}Chroma`, '鮮やかさ'), sliderRow(`${key}Light`, '明るさ')];
    };
    const build = {
      presets: () => [strip(PRESETS.map(([name, r]) => [name, thumb(r, [-20, 0.72])]), () => PRESETS.findIndex(([, r]) => F.encode(r) === F.encode(recipe)), (i) => { recipe = { ...PRESETS[i][1] }; start = PRESETS[i][1]; message = ''; push(); update(true); }, '始まりの顔'), el('p', { textContent: 'ここから始めて、気になる所だけを変えます。上の分類を選ぶと、カメラがその部分に寄ります。', style: 'font-size:.9rem;margin:0;line-height:1.7' })],
      shapes: ({ key, list, icon }) => {
        const near = { Nose: [48, 2.6], Mouth: [72, 2.4] }[key];
        const entries = () => list.map(([name, p], i) => [name, icon ? icons[icon](p) : thumb({ [`${key}A`]: i, [`${key}Blend`]: 0 }, near)]);
        return [el('div', { className: 'cc-row' }, el('span', { textContent: '形1' }), strip(entries(), () => recipe[`${key}A`], (i) => change(`${key}A`, i), '1つ目の形')), el('div', { className: 'cc-row' }, el('span', { textContent: '形2' }), strip(entries(), () => recipe[`${key}B`], (i) => change(`${key}B`, i), '2つ目の形')), sliderRow(`${key}Blend`, '形1 から 形2 へ混ぜる')];
      },
      sliders: ({ keys }) => keys.map((key) => sliderRow(key)),
      list: ({ key, names, icon }) => [strip(names.map((name, i) => [name, icon ? icons[icon](F.BROWS[i]) : key === 'Hair' ? thumb({ Hair: i }, [-20, 0.72]) : key === 'EyeHighlight' ? thumb({ EyeHighlight: i }, [8, 1.6], {}) : (key === 'Beard' || key === 'Mustache') ? thumb({ [key]: i }, [72, 1.6]) : null]), () => recipe[key], (i) => change(key, i), nameOf(key) || '種類')],
      stamps: ({ slot }) => [strip(F.STAMPS.map((s) => [s ? s.name : 'なし', s ? thumb({}, [0, 1], { stamp: s }) : null]), () => recipe[`Makeup${slot}`], (i) => { wear(recipe, slot, i); change(`Makeup${slot}`, i); }, '柄')],
      color: ({ key, palette }) => colorBlock(key, palette),
      flip: ({ slot }) => {
        const toggle = (label, get, set) => { const b = button(label, () => set()); const show = () => b.setAttribute('aria-pressed', String(!!get())); refreshers.push(show); show(); return b; };
        const flip = `M${slot}Flip`, both = `M${slot}IsSymmetric`;
        return [el('div', { className: 'cc-buttons' }, toggle('左右対称', () => recipe[both], () => change(both, 1 - recipe[both])), toggle('左右反転', () => recipe[flip] & 1, () => change(flip, recipe[flip] ^ 1)), toggle('上下反転', () => recipe[flip] & 2, () => change(flip, recipe[flip] ^ 2)))];
      },
      separate: () => {
        const box = el('div', { style: 'display:grid;gap:.5rem' }), key = 'IsRightEyeSeparate';
        const b = button('左右で違う色にする', () => { if (!recipe[key]) for (const n of ['Hue', 'Chroma', 'Light']) recipe[`IrisRight${n}`] = recipe[`IrisLeft${n}`]; change(key, 1 - recipe[key]); });
        b.setAttribute('aria-pressed', String(!!recipe[key])); box.append(b);
        if (recipe[key]) box.append(el('span', { textContent: '右目（画面では左側）の色', style: 'font-size:.9rem;font-weight:700' }), ...colorBlock('IrisRight', 'iris'), sliderRow('IrisRightSize'));
        return [box];
      },
    };
    const showPanel = () => {
      refreshers.length = 0;
      const pages = TABS[tab][2];
      chips.replaceChildren(...pages.map(([name], i) => { const b = button(name, () => { page = i; showPanel(); panel.scrollTop = 0; }); b.setAttribute('aria-pressed', String(i === page)); return b; }));
      chips.style.display = pages.length > 1 ? '' : 'none';
      panel.replaceChildren(...pages[page][1].flatMap((item) => build[item.kind](item)));
    };
    const showTabs = () => tabs.replaceChildren(...TABS.map(([name], i) => { const b = button(name, () => { tab = i; page = 0; showTabs(); showPanel(); panel.scrollTop = 0; draw(); b.focus?.(); }, { role: 'tab' }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(i === tab)); return b; }));

    // ---- 描画 --------------------------------------------------------------
    const ctx = canvas.getContext('2d');
    let width = 0, height = 0, frame = 0, isVisible = false;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const paint = () => {
      frame = 0;
      if (!width) return;
      const mode = TABS[tab][1], goal = CAMERAS[mode], shown = isComparing ? start : recipe;
      const speed = calm.matches ? 1 : 0.22;
      camera = camera.map((v, i) => v + (goal[i] - v) * speed);
      const isMoving = Math.abs(camera[0] - goal[0]) > 0.2 || Math.abs(camera[1] - goal[1]) > 0.004;
      F.drawSky(ctx, width, height, light);
      const options = { light, mood: blink > 0 && mood === 'calm' ? 'closed' : mood, look: gaze, frontAlpha: TABS[tab][0] === '化粧' ? 0.25 : undefined };
      if (mode === 'body') {
        const scale = height / 214, ground = height - 18;
        ctx.fillStyle = 'rgba(16,35,63,.10)'; ctx.fillRect(0, ground, width, height - ground);
        ctx.strokeStyle = light === 'night' ? 'rgba(255,255,255,.35)' : 'rgba(16,35,63,.3)'; ctx.fillStyle = light === 'night' ? '#e3ecf7' : '#10233f'; ctx.font = '12px "Noto Sans JP", sans-serif'; ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
        for (const cm of [100, 150]) { ctx.beginPath(); ctx.moveTo(width * 0.12, ground - cm * scale); ctx.lineTo(width * 0.88, ground - cm * scale); ctx.stroke(); ctx.fillText(`${cm}cm`, width * 0.12, ground - cm * scale - 9); }
        const b = F.drawBody(ctx, shown, { x: width / 2, y: ground, scale }, options);
        ctx.font = '700 14px "Noto Sans JP", sans-serif'; ctx.fillText(`${b.heads.toFixed(1)}頭身`, width * 0.72, ground - b.height * scale + 10);
      } else {
        const scale = Math.min(width / 268, height / 322) * camera[1];
        F.drawPortrait(ctx, shown, { x: width / 2, y: height * 0.5 - camera[0] * scale, scale }, options);
      }
      if (isMoving && isVisible) draw();
    };
    function draw() { if (!frame) frame = requestAnimationFrame(paint); }
    const resize = () => {
      const next = stage.clientWidth; if (!next || next === width) return;
      width = next; height = Math.round(width * 1.06);
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = width * ratio; canvas.height = height * ratio; canvas.style.height = `${height}px`; ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paint();
    };
    const lookAt = (event) => { const r = canvas.getBoundingClientRect(); gaze = { x: clamp((event.clientX - r.left) / r.width * 2 - 1, -1, 1) * 0.9, y: clamp((event.clientY - r.top) / r.height * 2 - 0.9, -1, 1) * 0.7 }; draw(); };
    canvas.addEventListener('pointermove', lookAt); canvas.addEventListener('pointerdown', lookAt);
    canvas.addEventListener('pointerleave', () => { gaze = { x: 0, y: 0 }; draw(); });
    const groups = [...new Set(F.FIELDS.map((f) => f.group))].map((name) => F.FIELDS.filter((f) => f.group === name));
    function update(isStructural = false) {
      if (isStructural) showPanel(); else refreshers.forEach((show) => show());
      const text = F.encode(recipe), changed = F.FIELDS.filter((f) => recipe[f.key] !== f.initial), on = groups.filter((g) => g.some((f) => recipe[f.key] !== f.initial));
      code.textContent = F.formatCode(text);
      count.textContent = `${text.length}文字。${F.FIELDS.length}項目のうち${changed.length}項目が標準と違い、下の帯で色の付いた${on.length}まとまりだけを書いています。`;
      bars.replaceChildren(...groups.map((g) => { const i = el('i', { className: on.includes(g) ? 'on' : '' }); i.style.flex = String(g.reduce((sum, f) => sum + f.bits, 0)); return i; }));
      list.replaceChildren(...changed.filter((f) => nameOf(f.key) && !/^M\d/.test(f.key)).slice(-10).map((f) => el('li', {}, nameOf(f.key), el('b', { textContent: f.initial === 50 ? (recipe[f.key] > 50 ? '+' : '') + (recipe[f.key] - 50) : recipe[f.key] }))));
      if (!list.children.length) list.append(el('li', { textContent: 'つまみはまだ動かしていません' }));
      lightButton.textContent = `光: ${F.LIGHTS[light].name}`; moodButton.textContent = `表情: ${F.MOODS[mood].name}`;
      undo.disabled = history.at === 0; redo.disabled = history.at === history.items.length - 1;
      notice.textContent = message;
      canvas.setAttribute('aria-label', `作っている顔。${F.LIGHTS[light].name}の光、${F.MOODS[mood].name}の表情`);
      draw();
    }
    if (isRestored) message = '前回の顔を開きました。';
    showTabs(); update(true); resize();
    new ResizeObserver(resize).observe(stage);
    document.fonts?.ready.then(draw);
    let timer = 0;
    const wink = () => { timer = setTimeout(() => { if (!isVisible || calm.matches) return wink(); blink = 1; draw(); setTimeout(() => { blink = 0; draw(); wink(); }, 120); }, 2600 + Math.random() * 2600); };
    new IntersectionObserver(([entry]) => { isVisible = entry.isIntersecting; if (isVisible) draw(); }).observe(stage);
    wink();
  }
}
