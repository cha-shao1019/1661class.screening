import { store, schedule, nowClass } from './store.js';
import { newCode, registerAlias } from './channel.js';

const $ = id => document.getElementById(id);
let code = store.get('screenCode');
if (!code) { code = newCode(); store.set('screenCode', code); }
$('code').textContent = code.slice(0, 3) + ' ' + code.slice(3);

const flash = () => { $('saved').textContent = '已儲存'; clearTimeout(flash.t); flash.t = setTimeout(() => { $('saved').textContent = ''; }, 1500); };

$('alias').value = store.get('alias', '');
$('alias').addEventListener('change', () => {
  const v = $('alias').value.trim();
  store.set('alias', v);
  if (v) registerAlias(v, code).catch(() => {});
  flash();
});

for (const [id, def] of [['tap2Undo', true], ['tap3Redo', true]]) {
  $(id).checked = store.get(id, def);
  $(id).addEventListener('change', () => { store.set(id, $(id).checked); flash(); });
}

$('penOnly').checked = store.get('penOnly', false);
$('penOnly').addEventListener('change', () => { store.set('penOnly', $('penOnly').checked); flash(); });

const s = schedule();
const now = nowClass();
const tb = $('sched');
s.periods.forEach(([a, b], i) => {
  const tr = document.createElement('tr');
  if (now && now.period === i + 1) tr.className = 'now';
  tr.innerHTML = `<td class="t"><input type="text" inputmode="numeric" maxlength="5" pattern="[0-2][0-9]:[0-5][0-9]" value="${a}" data-p="${i}" data-k="0" aria-label="第 ${i + 1} 節開始"></td>
    <td class="t"><input type="text" inputmode="numeric" maxlength="5" pattern="[0-2][0-9]:[0-5][0-9]" value="${b}" data-p="${i}" data-k="1" aria-label="第 ${i + 1} 節結束"></td>
    ${[0, 1, 2, 3, 4].map(d => `<td><input type="text" data-p="${i}" data-d="${d}" aria-label="星期${'一二三四五'[d]} 第 ${i + 1} 節"></td>`).join('')}`;
  tr.querySelectorAll('[data-d]').forEach(inp => { inp.value = s.subjects[i][+inp.dataset.d] || ''; });
  tb.appendChild(tr);
});
tb.addEventListener('change', e => {
  const t = e.target;
  const i = +t.dataset.p;
  if ('k' in t.dataset) {
    const m = t.value.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) { t.value = s.periods[i][+t.dataset.k]; return; }
    t.value = m[1].padStart(2, '0') + ':' + m[2];
    s.periods[i][+t.dataset.k] = t.value;
  }
  else s.subjects[i][+t.dataset.d] = t.value.trim();
  store.set('schedule', s);
  flash();
});

/* 電子筆測試區：顯示收到的是筆、手指還是滑鼠，以及筆的壓力 */
const pad = $('pad');
const KIND = { pen: '電子筆', touch: '手指', mouse: '滑鼠' };
let drawing = false, last = null;
function fit() {
  const r = pad.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
  pad.width = r.width * d; pad.height = r.height * d;
  pad.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
}
fit();
new ResizeObserver(fit).observe(pad);
pad.addEventListener('pointerdown', e => {
  drawing = true; last = [e.offsetX, e.offsetY];
  try { pad.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
  $('padHint').hidden = true;
  const isPen = e.pointerType === 'pen';
  $('padResult').className = 'pad-result' + (isPen ? ' ok' : '');
  $('padResult').textContent = isPen
    ? `收到電子筆，壓力 ${e.pressure.toFixed(2)}，可以正常使用`
    : `收到的是${KIND[e.pointerType] || e.pointerType}。如果你用的是筆，這個瀏覽器沒把它當成筆，試試 Chrome 或三星網際網路`;
});
pad.addEventListener('pointermove', e => {
  if (!drawing) return;
  const ctx = pad.getContext('2d');
  ctx.strokeStyle = '#F2994A'; ctx.lineCap = 'round';
  ctx.lineWidth = e.pointerType === 'pen' ? 1 + e.pressure * 6 : 3;
  ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(e.offsetX, e.offsetY); ctx.stroke();
  last = [e.offsetX, e.offsetY];
  if (e.pointerType === 'pen') $('padResult').textContent = `收到電子筆，壓力 ${e.pressure.toFixed(2)}，可以正常使用`;
});
for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, () => { drawing = false; });

/* 已經在 App 裡：不用再下載，顯示版本 */
if (window.LangdaApp) {
  const v = window.LangdaApp.version ? window.LangdaApp.version() : '';
  document.getElementById('appVer').hidden = false;
  document.getElementById('appVer').textContent = `正在使用 App${v ? '（' + v + '）' : ''}。要更新就重新下載安裝。`;
  document.getElementById('apkLink').textContent = '下載最新版';
}
