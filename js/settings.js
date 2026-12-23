import './guard.js';
import { inApp, refreshApp } from './appbridge.js';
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
if (inApp) refreshApp().then(({ version: v }) => {
  document.getElementById('appVer').hidden = false;
  document.getElementById('appVer').textContent = `正在使用 App${v ? '（' + v + '）' : ''}。要更新就重新下載安裝。`;
  document.getElementById('apkLink').textContent = '下載最新版';
});

/* ---------- 老師帳號（選用） ---------- */
import { onUser, signIn, signOut, isAdmin, getMine, setMine, savePersonal, applyPersonal, addWish, myWishes, removeWish } from './auth.js';
import { mode } from './channel.js';

const acctMsg = t => { $('acctMsg').hidden = !t; $('acctMsg').textContent = t || ''; };
if (mode !== 'cloud') { $('gIn').disabled = true; acctMsg('單機示範模式不能登入。'); }
$('gIn').onclick = async () => {
  acctMsg('');
  try { await signIn(); } catch (e) { acctMsg(e.message || '登入失敗，請再試一次'); }
};
$('gOut').onclick = () => signOut();
$('pSave').onclick = async () => { try { await savePersonal(); flashMsg('設定已存到帳號'); } catch (e) { flashMsg('儲存失敗：' + (e.message || '')); } };
$('pApply').onclick = async () => { try { flashMsg((await applyPersonal()) ? '已套用，重新整理後生效' : '帳號裡還沒有存設定'); } catch (e) { flashMsg('套用失敗：' + (e.message || '')); } };
function flashMsg(t) { $('saved').textContent = t; clearTimeout(flashMsg.t); flashMsg.t = setTimeout(() => { $('saved').textContent = ''; }, 2600); }

onUser(async u => {
  $('acctOut').hidden = !!u; $('acctIn').hidden = !u;
  $('classSet').hidden = !u; $('wishSet').hidden = !u;
  $('adminLink').hidden = !isAdmin(u);
  if (!u) return;
  $('acctName').textContent = u.displayName || '老師';
  $('acctMail').textContent = u.email || '';
  renderClasses(await getMine('classes').catch(() => null));
  renderWishes();
});

/* 班級課表：9 節 × 5 天 */
function renderClasses(grid) {
  const g = Array.from({ length: 9 }, (_, i) => Array.from({ length: 5 }, (_, d) => (grid && grid[i] && grid[i][d]) || ''));
  const tb = $('classes');
  tb.innerHTML = '';
  g.forEach((row, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="t">第 ${i + 1} 節</td>` + row.map((_, d) => `<td><input type="text" maxlength="12" data-p="${i}" data-d="${d}" aria-label="星期${'一二三四五'[d]} 第 ${i + 1} 節的班級"></td>`).join('');
    tr.querySelectorAll('input').forEach(inp => { inp.value = row[+inp.dataset.d]; });
    tb.appendChild(tr);
  });
  tb.onchange = async e => {
    const t = e.target;
    g[+t.dataset.p][+t.dataset.d] = t.value.trim().slice(0, 12);
    store.set('myClasses', g);
    try { await setMine('classes', g); flash(); } catch { flashMsg('沒有存到帳號，請確認網路'); }
  };
}

/* 願望清單 */
const STATUS = { open: '等待中', doing: '處理中', done: '已完成', declined: '暫不考慮' };
async function renderWishes() {
  const ul = $('wishList');
  let list = [];
  try { list = await myWishes(); } catch { ul.innerHTML = '<li>讀不到願望清單，請確認網路。</li>'; return; }
  ul.innerHTML = '';
  for (const w of list) {
    const li = document.createElement('li');
    li.innerHTML = '<p class="w-text"></p><p class="w-meta"><span class="w-status"></span><span class="w-time"></span><button type="button" class="w-del">刪除</button></p>';
    li.querySelector('.w-text').textContent = w.text;
    const st = li.querySelector('.w-status');
    st.textContent = STATUS[w.status] || '等待中';
    if (w.status === 'done') st.classList.add('done');
    li.querySelector('.w-time').textContent = new Date(w.at).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });
    if (w.reply) { const r = document.createElement('p'); r.className = 'w-reply'; r.textContent = '回覆：' + w.reply; li.appendChild(r); }
    li.querySelector('.w-del').onclick = async () => { await removeWish(w.id); renderWishes(); };
    ul.appendChild(li);
  }
  if (!list.length) ul.innerHTML = '<li class="w-empty">還沒有願望。</li>';
}
$('wishForm').addEventListener('submit', async e => {
  e.preventDefault();
  const t = $('wishText').value.trim();
  if (!t) return;
  try { await addWish(t); $('wishText').value = ''; flashMsg('已送出'); renderWishes(); } catch (err) { flashMsg('送出失敗：' + (err.message || '')); }
});
