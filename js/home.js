import './guard.js';
import { resolveCode, mode } from './channel.js';
import { store } from './store.js';

const $ = id => document.getElementById(id);
$('modeNote').hidden = mode === 'cloud';

$('rolePresent').onclick = () => {
  const open = $('pair').hidden;
  $('pair').hidden = !open;
  $('rolePresent').setAttribute('aria-expanded', String(open));
  if (open) $('codeInput').focus();
};

const recent = store.get('recent', []);
$('recent').innerHTML = recent.map((r, i) => `<li><button type="button" data-i="${i}"></button></li>`).join('');
$('recent').querySelectorAll('button').forEach(b => { b.textContent = recent[+b.dataset.i].label; });
$('recent').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) go(recent[+b.dataset.i].code, recent[+b.dataset.i].label);
});

function go(code, label) {
  const list = [{ code, label }, ...recent.filter(r => r.code !== code)].slice(0, 4);
  store.set('recent', list);
  location.href = 'present.html?room=' + code;
}

$('pair').addEventListener('submit', async e => {
  e.preventDefault();
  const v = $('codeInput').value.trim();
  $('pairError').textContent = '';
  try {
    const code = await resolveCode(v);
    if (!code) { $('pairError').textContent = `找不到「${v}」。請確認屏幕上顯示的 6 碼編號。`; return; }
    go(code, /^\d[\d\s-]*$/.test(v) ? code : v);
  } catch (err) {
    $('pairError').textContent = '連線失敗：' + err.message;
  }
});
