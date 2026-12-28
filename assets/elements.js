// 要素分解の一覧。表そのものは HTML に書いてあり、ここは絞り込みと、済んだ印の保存だけを担当する。
{
  const root = document.getElementById('elements');
  const rows = [...root.querySelectorAll('tbody tr')];
  const search = document.getElementById('el-search');
  const hide = document.getElementById('el-hide');
  const count = document.getElementById('el-count');
  const picked = { area: '', stage: '', size: '' };
  const KEY = 'openworld:elements';
  let done = new Set();
  try { done = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* 保存できない環境では、その場の印だけになる */ }

  const apply = () => {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      const text = row.dataset.text;
      const match = Object.entries(picked).every(([key, value]) => !value || row.dataset[key] === value)
        && words.every((word) => text.includes(word)) && !(hide.checked && done.has(row.id));
      row.hidden = !match;
      shown += match;
    }
    root.querySelectorAll('section').forEach((section) => { section.hidden = !section.querySelector('tbody tr:not([hidden])'); });
    root.querySelectorAll('.group').forEach((group) => { group.hidden = !group.querySelector('tbody tr:not([hidden])'); });
    count.textContent = `${rows.length}件のうち${shown}件を表示。済んだもの ${rows.filter((row) => done.has(row.id)).length}件`;
  };
  document.querySelectorAll('#el-filter [data-key]').forEach((button) => {
    button.addEventListener('click', () => {
      picked[button.dataset.key] = button.dataset.value;
      document.querySelectorAll(`#el-filter [data-key="${button.dataset.key}"]`).forEach((other) => other.setAttribute('aria-pressed', other === button));
      apply();
    });
  });
  for (const row of rows) {
    const box = row.querySelector('input');
    box.checked = done.has(row.id);
    box.addEventListener('change', () => {
      if (box.checked) done.add(row.id); else done.delete(row.id);
      try { localStorage.setItem(KEY, JSON.stringify([...done])); } catch { /* 上と同じ */ }
      apply();
    });
  }
  // 「先に要るもの」の番号を押したとき、絞り込みで隠れていたら全部を表示してから移動する
  root.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#el-"]');
    if (!link || !document.getElementById(link.hash.slice(1))?.hidden) return;
    document.querySelectorAll('#el-filter [data-value=""]').forEach((button) => button.click());
    search.value = ''; hide.checked = false; apply();
  });
  search.addEventListener('input', apply);
  hide.addEventListener('change', apply);
  document.getElementById('el-filter').hidden = false;
  apply();
}
