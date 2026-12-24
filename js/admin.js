import './guard.js';
import { report } from './guard.js';
import { onUser, isAdmin, adminList, adminUpdate, adminRemove } from './auth.js';

const $ = id => document.getElementById(id);
const STATUS = { open: '等待中', doing: '處理中', done: '已完成', declined: '暫不考慮' };
const TYPES = { 'blocked-tamper': '已擋下：插入程式', 'blocked-framed': '已擋下：被嵌入', 'blocked-denied': '已擋下：連續被拒絕', devtools: '開發人員工具', tamper: '網頁被插入程式', framed: '被嵌入其他網站', denied: '被伺服器拒絕的寫入', 'admin-denied': '非管理員嘗試進後台', 'file-rejected': '可疑或不支援的檔案' };
const HIGH = new Set(['tamper', 'framed', 'admin-denied', 'denied', 'blocked-tamper', 'blocked-framed', 'blocked-denied']);
const when = t => t ? new Date(t).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'medium' }) : '';
const flash = t => { $('saved').textContent = t; clearTimeout(flash.t); flash.t = setTimeout(() => { $('saved').textContent = ''; }, 2400); };

let wishes = [], events = [], wishF = 'open', secF = '';

onUser(async u => {
  if (!u) { $('msg').textContent = '請先在「設定」用管理員帳號登入。'; $('panel').hidden = true; return; }
  if (!isAdmin(u)) {
    // 介面擋住只是提醒；真正的保護是資料庫規則
    $('msg').textContent = '這個帳號沒有後台權限。';
    report('admin-denied', u.email || '');
    return;
  }
  $('msg').hidden = true; $('panel').hidden = false;
  await Promise.all([loadWishes(), loadEvents()]);
});

document.querySelector('.adm-tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  for (const x of document.querySelectorAll('[data-tab]')) x.setAttribute('aria-selected', x === b);
  $('tab-wishes').hidden = b.dataset.tab !== 'wishes';
  $('tab-security').hidden = b.dataset.tab !== 'security';
});

/* ---------- 願望 ---------- */
async function loadWishes() {
  try { wishes = await adminList('wishes', 500); } catch { $('wishes').innerHTML = '<li>讀不到願望清單（資料庫規則還沒更新？）</li>'; return; }
  const open = wishes.filter(w => (w.status || 'open') === 'open').length;
  $('wishCount').textContent = open ? String(open) : '';
  renderWishes();
}
function renderWishes() {
  const f = $('wishFilter');
  f.innerHTML = '';
  for (const [k, n] of [['', '全部'], ...Object.entries(STATUS)]) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = `${n}（${wishes.filter(w => !k || (w.status || 'open') === k).length}）`;
    b.setAttribute('aria-pressed', wishF === k);
    b.onclick = () => { wishF = k; renderWishes(); };
    f.appendChild(b);
  }
  const ul = $('wishes');
  ul.innerHTML = '';
  const list = wishes.filter(w => !wishF || (w.status || 'open') === wishF);
  if (!list.length) { ul.innerHTML = '<li>沒有資料。</li>'; return; }
  for (const w of list) {
    const li = document.createElement('li');
    li.innerHTML = `<div class="adm-who"><span class="n"></span><span class="m"></span><span class="t"></span></div><p class="adm-text"></p>
      <div class="adm-edit"><select aria-label="狀態">${Object.entries(STATUS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
      <textarea placeholder="回覆（老師會在設定頁看到）" maxlength="1000"></textarea>
      <button type="button" class="g-btn">儲存</button></div>`;
    li.querySelector('.n').textContent = w.name || '老師';
    li.querySelector('.m').textContent = w.email || '';
    li.querySelector('.t').textContent = when(w.at);
    li.querySelector('.adm-text').textContent = w.text || '';
    li.querySelector('select').value = STATUS[w.status] ? w.status : 'open';
    li.querySelector('textarea').value = w.reply || '';
    li.querySelector('.g-btn').onclick = async () => {
      try {
        await adminUpdate('wishes/' + w.id, { status: li.querySelector('select').value, reply: li.querySelector('textarea').value.trim().slice(0, 1000), replyAt: Date.now() });
        flash('已儲存'); loadWishes();
      } catch { flash('儲存失敗'); }
    };
    ul.appendChild(li);
  }
}

/* ---------- 資安報告 ---------- */
async function loadEvents() {
  try { events = await adminList('security', 500); } catch { $('security').innerHTML = '<li>讀不到資安報告（資料庫規則還沒更新？）</li>'; return; }
  const day = Date.now() - 864e5;
  const recentHigh = events.filter(e => e.at > day && HIGH.has(e.type)).length;
  $('secCount').textContent = recentHigh ? String(recentHigh) : '';
  renderEvents();
}
function renderEvents() {
  const week = Date.now() - 7 * 864e5;
  const counts = {};
  for (const e of events) if (e.at > week) counts[e.type] = (counts[e.type] || 0) + 1;
  $('secSum').innerHTML = '';
  for (const [k, n] of Object.entries(TYPES)) {
    const d = document.createElement('div');
    d.innerHTML = '<b></b><span></span>';
    d.querySelector('b').textContent = counts[k] || 0;
    d.querySelector('span').textContent = n + '（7 天）';
    $('secSum').appendChild(d);
  }
  const f = $('secFilter');
  f.innerHTML = '';
  for (const [k, n] of [['', '全部'], ...Object.entries(TYPES)]) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = n;
    b.setAttribute('aria-pressed', secF === k);
    b.onclick = () => { secF = k; renderEvents(); };
    f.appendChild(b);
  }
  const ul = $('security');
  ul.innerHTML = '';
  const list = events.filter(e => !secF || e.type === secF);
  if (!list.length) { ul.innerHTML = '<li>沒有紀錄。</li>'; return; }
  for (const e of list) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="t"></span><div class="adm-who"><span class="w"></span><span class="p"></span><span class="r"></span><span class="u"></span></div><p class="d"></p>';
    const t = li.querySelector('.t');
    t.textContent = TYPES[e.type] || e.type;
    if (HIGH.has(e.type)) t.classList.add('hi');
    li.querySelector('.w').textContent = when(e.at);
    li.querySelector('.p').textContent = e.page || '';
    li.querySelector('.r').textContent = e.room ? '房間 ' + e.room : '';
    li.querySelector('.u').textContent = e.who || '未登入';
    li.querySelector('.d').textContent = [e.detail, e.ua].filter(Boolean).join('\n');
    ul.appendChild(li);
  }
}
$('secOld').onclick = async () => {
  const old = events.filter(e => e.at < Date.now() - 30 * 864e5);
  if (!old.length) { flash('沒有 30 天前的紀錄'); return; }
  try { await Promise.all(old.map(e => adminRemove('security/' + e.id))); flash(`已刪除 ${old.length} 筆`); loadEvents(); } catch { flash('刪除失敗'); }
};
