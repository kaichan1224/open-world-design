import { startStage } from './stage.js';
import { avatarGLB } from './export.js';
import { symbol } from './symbols.js';

const $ = id => document.getElementById(id);
const each = (parent, callback) => Array.from(parent.children).forEach(callback);
const press = (button, active) => button.setAttribute('aria-pressed', String(active));
const select = (parent, index) => each(parent,(button,i) => press(button,i === index));
const pad = n => String(n).padStart(2,'0');
const categories = {
  'ベース': ['grid','Base'],
  '素体': ['body','Body'],
  '輪郭': ['outline','Face'],
  '目元': ['eye','Eyes'],
  '鼻と口': ['profile','Nose & lips'],
  '髪と服': ['coat','Hair & style']
};
function button(text, action) {
  const item = document.createElement('button');
  item.textContent = text;
  item.onclick = action;
  return item;
}
function label(parent, className, text) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  parent.append(el);
}
let toast;
function notify(message) {
  clearTimeout(toast);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toast = setTimeout(() => $('toast').hidden = true,2600);
}

// HR1 is shared with Unity. Reject a wrong version, truncated code or unknown choice.
const encode = values => 'HR1-' + values.map(n => n.toString(16).padStart(2,'0')).join('').toUpperCase();
function decode(code, fields) {
  code = (code ?? '').trim().toUpperCase();
  if (!/^HR1-[\dA-F]+$/.test(code) || code.length !== 4 + fields.length * 2) return null;
  const values = code.slice(4).match(/../g).map(hex => parseInt(hex,16));
  return values.every((n,i) => n <= fields[i].max) ? values : null;
}
function load(key, fields) {
  try { return decode(localStorage.getItem('harbor.atelier.'+key),fields) }
  catch { return null }
}
function persist(key,values) {
  try {
    localStorage.setItem('harbor.atelier.'+key,encode(values));
    return true;
  } catch { return false }
}

function editor(stage, fields, presets) {
  let baseline = load('saved',fields) ?? presets[0].values;
  const history = [load('draft',fields) ?? baseline];
  let cursor = 0, comparing = false, active = '';
  const images = stage.thumbnails(presets);
  const display = new Map();
  const current = () => history[cursor];
  function refresh(values = current()) {
    stage.apply(comparing ? baseline : values);
    $('compareFlag').hidden = !comparing;
    press($('compare'),comparing);
    $('undo').disabled = cursor === 0;
    $('redo').disabled = cursor === history.length - 1;
    const code = encode(values);
    $('compare').disabled = $('reset').disabled = code === encode(baseline);
    select($('presets'),presets.findIndex(p => encode(p.values) === code));
    display.forEach((draw,index) => draw(values[index]));
  }
  function saveDraft() {
    persist('draft',current());
    comparing = false;
    refresh();
  }
  function commit(values) {
    if (encode(values) !== encode(current())) {
      history.splice(cursor+1);
      history.push(values);
      if (history.length > 100) history.shift();
      cursor = history.length - 1;
    }
    saveDraft();
  }
  function change(i,n) {
    const next = current().slice();
    next[i] = n;
    return next;
  }

  function fieldControl(field,index) {
    const root = document.createElement('div');
    root.className = 'field';
    const row = document.createElement('div');
    row.className = 'row';
    const title = document.createElement('label');
    title.textContent = field.label;
    title.id = 'label-' + field.id;
    const value = document.createElement('output');
    row.append(title,value);
    root.append(row);
    if (field.type === 'morph') {
      const input = document.createElement('input');
      input.type = 'range';
      input.id = title.htmlFor = 'value-' + field.id;
      input.min = 0;
      input.max = field.max;
      input.oninput = () => {
        comparing = false;
        refresh(change(index,input.valueAsNumber));
      };
      input.onchange = () => commit(change(index,input.valueAsNumber));
      root.append(input);
      display.set(index,n => {
        input.value = n;
        input.style.setProperty('--value',n / field.max * 100 + '%');
        value.value = n;
      });
    } else {
      const choices = document.createElement('div');
      choices.className = 'options';
      choices.setAttribute('role','group');
      choices.setAttribute('aria-labelledby',title.id);
      (field.colors ?? field.options).forEach((name,i) => {
        const item = button(field.colors ? '' : name, () => {
          commit(change(index,i));
          if (field.id === 'outfit' || field.id === 'cloth') setShot(2);
          if (field.id === 'style' || field.id === 'hair') setShot(0,field.group);
        });
        if (field.colors) {
          item.className = 'color';
          item.style.setProperty('--color',name);
          item.title = field.label + ' ' + pad(i+1) + ' ' + name;
          item.setAttribute('aria-label',item.title);
        }
        choices.append(item);
      });
      root.append(choices);
      display.set(index,n => {
        select(choices,n);
        value.value = field.colors ? pad(n+1) + ' / ' + pad(field.max+1) : '';
      });
    }
    return root;
  }

  const groups = ['ベース',...new Set(fields.map(f => f.group))];
  function setShot(index, group) {
    stage.frameShot(index,group);
    select($('framing'),index);
  }
  function edit(group) {
    if (group === active) return;
    active = group;
    const i = groups.indexOf(group);
    const base = i === 0;
    select($('categories'),i);
    $('chapter').textContent = pad(i+1) + ' / ' + categories[group][1];
    $('section').textContent = base ? 'ベースを選ぶ' : group;
    $('base').hidden = !base;
    $('controls').hidden = base;
    $('controls').replaceChildren();
    display.clear();
    fields.forEach((field,i) => {
      if (field.group === group) $('controls').append(fieldControl(field,i));
    });
    $('scroll').scrollTop = 0;
    setShot(group === '素体' ? 2 : 0,group);
    refresh();
  }
  groups.forEach(group => {
    const item = button(group,() => edit(group));
    item.prepend(symbol(categories[group][0]));
    $('categories').append(item);
  });
  presets.forEach((preset,i) => {
    const item = button('',() => commit(preset.values));
    item.className = 'preset';
    const image = new Image();
    image.alt = '';
    image.src = images[i];
    item.append(image,symbol('check'));
    label(item,'number',pad(i+1));
    label(item,'name',preset.name);
    $('presets').append(item);
  });
  $('shuffle').onclick = () => commit(fields.map(field => {
    const t = field.type === 'morph' ? (Math.random()+Math.random())/2 : Math.random();
    return Math.floor(t*(field.max+1));
  }));
  $('reset').onclick = () => commit(baseline);
  $('undo').onclick = () => { if (cursor > 0) { cursor--; saveDraft() } };
  $('redo').onclick = () => { if (cursor+1 < history.length) { cursor++; saveDraft() } };
  $('compare').onclick = () => { comparing = !comparing; refresh() };
  $('save').onclick = () => {
    if (!persist('saved',current())) {
      notify('この端末には保存できません。共有コードをコピーしてください。');
      return;
    }
    baseline = current();
    saveDraft();
    notify('このブラウザに外見を保存しました');
  };
  $('share').onclick = () => {
    $('message').textContent = '';
    $('code').value = encode(current());
    $('exchange').showModal();
  };
  $('close').onclick = () => $('exchange').close();
  $('code').oninput = () => $('message').textContent = '';
  $('code').onfocus = () => $('code').select();
  $('read').onclick = () => {
    const next = decode($('code').value,fields);
    if (!next) {
      $('message').textContent = 'コードの形式、長さ、または値が正しくありません。';
      return;
    }
    commit(next);
    $('exchange').close();
    notify('外見を読み込みました');
  };
  $('export').onclick = () => {
    const next = decode($('code').value,fields);
    if (!next) { $('message').textContent = 'コードが正しくありません。'; return }
    try {
      const link = document.createElement('a');
      const url = URL.createObjectURL(avatarGLB(stage.packed,fields,next));
      link.download = 'Harbor-' + encode(next) + '.glb';
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),30000);
      $('message').textContent = '骨と形状を含むモデルを書き出しました。';
    } catch {
      $('message').textContent = '書き出せませんでした。共有コードを控えてください。';
    }
  };
  $('copy').onclick = async () => {
    const next = decode($('code').value,fields);
    if (!next) { $('message').textContent = 'コードが正しくありません。'; return }
    try {
      await navigator.clipboard.writeText(encode(next));
      $('message').textContent = 'コピーしました';
    } catch {
      $('code').select();
      $('message').textContent = '選択したコードをコピーしてください。';
    }
  };
  document.addEventListener('keydown',event => {
    if ($('exchange').open) return;
    if (event.key === 'Escape' && comparing) $('compare').click();
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      $(event.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    }
  });
  each($('framing'),(b,i) => b.onclick = () => setShot(i));
  each($('light'),(b,i) => b.onclick = () => {
    $('stage').dataset.mood = i;
    select($('light'),i);
    stage.mood(i);
  });
  $('front').onclick = stage.front;
  $('smile').hidden = !stage.canSmile;
  $('smile').onclick = () => {
    const smile = $('smile').getAttribute('aria-pressed') !== 'true';
    press($('smile'),smile);
    stage.smile(smile ? .75 : 0);
  };
  $('capture').onclick = () => {
    const link = document.createElement('a');
    link.download = 'Harbor-Relay.png';
    link.href = stage.capture();
    link.click();
  };
  edit(groups[0]);
}

function failure(message) {
  $('loading').hidden = false;
  $('progress').textContent = message;
  document.querySelector('progress').hidden = true;
  $('retry').hidden = false;
  $('retry').onclick = () => location.reload();
}
async function main() {
  document.querySelectorAll('[data-icon]').forEach(item => item.prepend(symbol(item.dataset.icon)));
  $('panel').inert = true;
  const response = await fetch('./look.json');
  if (!response.ok) throw new Error('look.json ' + response.status);
  const config = await response.json();
  if (config.version !== 1) throw new Error('Unsupported catalog version');
  const stage = await startStage($('portrait'),config.fields,e => {
    if (e.lengthComputable) document.querySelector('progress').value = e.loaded/e.total*100;
    if (e.loaded === e.total) $('progress').textContent = 'プレビューを準備しています';
  });
  editor(stage,config.fields,config.presets);
  $('portrait').addEventListener('webglcontextlost',()=>failure('描画が中断されました。ページを再読み込みしてください。'));
  $('panel').inert = false;
  $('loading').hidden = true;
}
main().catch(error => {
  console.error(error);
  failure('3Dモデルを開けません。通信状況と WebGL 2 の設定を確認してください。');
});
