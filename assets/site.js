// コードのコピーと、確認項目の保存だけを担当する。なくても本文はすべて読める。
document.querySelectorAll('.code button').forEach((button) => {
  button.addEventListener('click', async () => {
    const code = button.closest('.code').querySelector('code').textContent;
    try {
      await navigator.clipboard.writeText(code);
      button.textContent = 'コピーしました';
    } catch {
      button.textContent = 'コピーできませんでした';
    }
    setTimeout(() => { button.textContent = 'コピー'; }, 1600);
  });
});

const page = document.body.dataset.page;
document.querySelectorAll('.checklist input').forEach((box, index) => {
  const key = `openworld:${page}:${index}`;
  try {
    box.checked = localStorage.getItem(key) === '1';
    box.addEventListener('change', () => localStorage.setItem(key, box.checked ? '1' : '0'));
  } catch {
    // 保存できない環境では、その場のチェックだけができる
  }
});
