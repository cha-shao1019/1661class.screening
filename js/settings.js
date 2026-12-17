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
