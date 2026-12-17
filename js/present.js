import { openRoom, saveArchive, mode } from './channel.js';
import { store, uid, nowClass, classLabel, toast } from './store.js';
import { Viewer, renderPageCanvas } from './viewer.js';
import { Ink, drawStroke } from './ink.js';
import { icon } from './icons.js';
import { toolOptions, enableLongPressTips } from './ui.js';
import { checkFile, ACCEPT } from './files.js';
import { makeSession, currentFile, strokesFor, fileList, pk } from './session.js';

const $ = id => document.getElementById(id);
const code = new URLSearchParams(location.search).get('room');
if (!/^\d{6}$/.test(code || '')) { location.replace('index.html'); throw new Error('缺少連線編號'); }

const myName = store.get('alias', '') || '老師的裝置';
$('roomCode').textContent = code.slice(0, 3) + ' ' + code.slice(3);
const tick = () => { $('classNow').textContent = classLabel(nowClass()); };
tick(); setInterval(tick, 30000);

let S = {};
let room;
const session = makeSession({ update: u => room.update(u) }, () => S);

const viewer = new Viewer($('preview'), {
  muted: true,
  onLayout: (w, h) => ink.resize(w, h),
  onPages: n => { const f = currentFile(S); if (f && f.pages !== n) room.update({ [`files/${f.id}/pages`]: n }); },
  onMedia: m => session.media(m)
});
const ink = new Ink(viewer.sheet, {
  onCommit: s => session.commit(s),
  onErase: ids => session.erase(ids),
  onPen: () => toast('偵測到電子筆')
});
ink.penOnly = store.get('penOnly', false);

/* ---------- 工具（大圖示，點畫筆／螢光筆才展開第二層） ---------- */
const TOOLS = [
  ['pointer', 'tool', '', '操作'], ['pen', 'tool', 'pen', '畫筆'], ['highlighter', 'tool', 'hl', '螢光筆'],
  ['eraser', 'tool', 'eraser', '橡皮擦'], ['undo', 'act', 'undo', '復原'], ['trash', 'act', 'clear', '清除本頁'],
  ['board', 'act', 'board', '白板頁'], ['blackout', 'act', 'black', '黑屏'], ['download', 'act', 'download', '下載筆記']
];
let optsOpen = false;
function renderTools() {
  const blk = !!(S.control && S.control.blackout);
  $('toolGrid').innerHTML = TOOLS.map(([ic, type, val, label]) => {
    const on = type === 'tool' ? (ink.tool || '') === val : (val === 'black' && blk);
    return `<button type="button" data-${type}="${val}" aria-pressed="${on}">${icon(ic, 26)}<span>${label}</span></button>`;
  }).join('');
  const box = $('toolOpts');
  box.hidden = !optsOpen;
  box.innerHTML = '';
  if (optsOpen) box.appendChild(toolOptions(ink, renderTools));
}
$('toolGrid').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('tool' in b.dataset) {
    const t = b.dataset.tool || null;
    const same = ink.tool === t;
    ink.setTool(t);
    optsOpen = (t === 'pen' || t === 'hl') && !(same && optsOpen);
    renderTools();
    return;
  }
  const a = b.dataset.act;
  if (a === 'undo') session.undo();
  if (a === 'clear') session.clear();
  if (a === 'board') session.addBoard();
  if (a === 'black') session.toggleBlackout();
  if (a === 'download') downloadNotes();
});
enableLongPressTips(document);

/* ---------- 翻頁 ---------- */
$('prevBtn').onclick = () => session.go(-1);
$('nextBtn').onclick = () => session.go(1);
$('pageRange').onchange = e => { const f = currentFile(S); if (f) session.open(f.id, +e.target.value - 1); };
document.addEventListener('keydown', e => {
  if (e.target.closest('textarea, input')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); session.go(1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); session.go(-1); }
});

/* ---------- 備註（只存在投影端看得到的位置） ---------- */
let noteTimer;
$('notes').addEventListener('input', () => {
  const f = currentFile(S);
  if (!f) return;
  const page = S.current.page || 0;
  const val = $('notes').value;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => room.update({ [`notes/${f.id}/${pk(page)}`]: val || null }), 500);
});

/* ---------- 檔案 ---------- */
const KIND = { pdf: 'PDF', image: '圖片', video: '影片', audio: '音訊', html: '網頁', board: '白板' };
$('fileInput').accept = ACCEPT;
$('fileInput').addEventListener('change', async e => {
  const list = [...e.target.files];
  e.target.value = '';
  for (const file of list) {
    const r = await checkFile(file);
    if (!r.ok) { toast(`${file.name}：${r.reason}`, 5000); continue; }
    try {
      toast(`上傳中：${file.name}`, 60000);
      const url = await room.upload(file);
      const id = uid();
      const u = { [`files/${id}`]: { name: file.name, kind: r.kind, url, size: file.size, pages: 1, added: Date.now() } };
      if (!currentFile(S)) u.current = { fileId: id, page: 0 };
      await room.update(u);
      toast(`已加入：${file.name}`);
    } catch (err) {
      toast(`上傳失敗：${err.message}`, 6000);
    }
  }
});

function renderFiles() {
  const cur = currentFile(S);
  const list = fileList(S);
  $('fileList').innerHTML = list.length ? list.map(f => `
    <li class="${cur && cur.id === f.id ? 'on' : ''}">
      <button type="button" class="open" data-open="${f.id}">
        <span class="kind">${KIND[f.kind] || ''}</span><span class="name"></span>
      </button>
      <button type="button" class="del" data-del="${f.id}" aria-label="移除 ${f.kind === 'board' ? '白板' : '檔案'}">${icon('close', 18)}</button>
    </li>`).join('') : '<li class="hint">PDF、圖片、影片、音訊、HTML 都可以。簡報請先另存成 PDF。</li>';
  // 檔名用 textContent 放進去，避免檔名裡的符號被當成 HTML
  $('fileList').querySelectorAll('[data-open]').forEach(b => { b.querySelector('.name').textContent = list.find(f => f.id === b.dataset.open).name; });
}
$('fileList').addEventListener('click', e => {
  const o = e.target.closest('[data-open]');
  if (o) { session.open(o.dataset.open); return; }
  const d = e.target.closest('[data-del]');
  if (d) {
    const id = d.dataset.del;
    const u = { [`files/${id}`]: null, [`strokes/${id}`]: null, [`notes/${id}`]: null };
    if (S.current && S.current.fileId === id) u.current = null;
    room.update(u);
  }
});

/* ---------- 同步 ---------- */
function render(st) {
  S = st;
  const f = currentFile(st);
  const page = (st.current && st.current.page) || 0;
  $('empty').hidden = !!f;
  viewer.show(f, page).then(() => { if (f && st.media && st.media.fileId === f.id) viewer.syncMedia(st.media); });
  ink.setStrokes(f ? strokesFor(st, f.id, page) : []);
  const pages = f ? f.pages || 1 : 1;
  $('pageLabel').textContent = f ? `${page + 1} / ${pages}` : '';
  $('prevBtn').disabled = !f || page <= 0;
  $('nextBtn').disabled = !f || (page >= pages - 1 && f.kind !== 'board');
  $('pageRange').max = pages; $('pageRange').value = page + 1; $('pageRange').disabled = !f || pages < 2;
  const note = f && st.notes && st.notes[f.id] && st.notes[f.id][pk(page)];
  if (document.activeElement !== $('notes')) $('notes').value = note || '';
  $('notes').disabled = !f;
  $('screenName').textContent = (st.meta && st.meta.screen && st.meta.screen.alias) || '屏幕';
  renderFiles();
  renderTools();
}

openRoom(code, render).then(r => {
  room = r;
  room.update({ 'meta/presenter': { name: myName, at: Date.now() } });
}).catch(err => toast('連線失敗：' + err.message, 6000));

/* ---------- 匯出筆記、結束放映 ---------- */
async function buildNotesPdf() {
  const { PDFDocument } = await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  const out = await PDFDocument.create();
  for (const f of fileList(S)) {
    const byPage = (S.strokes && S.strokes[f.id]) || {};
    const pages = Object.keys(byPage).map(k => +k.slice(1)).sort((a, b) => a - b);
    for (const p of pages) {
      const strokes = strokesFor(S, f.id, p);
      if (!strokes.length) continue;
      let c;
      try { c = await renderPageCanvas(f, p); } catch { continue; }
      const ctx = c.getContext('2d');
      for (const s of strokes) drawStroke(ctx, s, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      const img = await out.embedJpg(await blob.arrayBuffer());
      const w = 842, h = w * c.height / c.width;
      out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    }
  }
  return out.getPageCount() ? out.save() : null;
}

function notesName() {
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const c = nowClass();
  const where = (S.meta && S.meta.screen && S.meta.screen.alias) || code;
  return `${ymd}_${where}${c ? `_第${c.period}節${c.subject ? '_' + c.subject : ''}` : ''}.pdf`;
}

function save(bytes, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function downloadNotes() {
  toast('正在整理筆記…', 30000);
  const bytes = await buildNotesPdf();
  if (!bytes) { toast('這堂課還沒有任何筆記'); return; }
  save(bytes, notesName());
  toast('筆記已下載');
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

$('endBtn').onclick = () => {
  $('endInfo').textContent = mode === 'cloud'
    ? '有筆記的頁面會整理成一份 PDF，送到總電腦的「課堂筆記」資料夾。總電腦關機時會先放在雲端，開機後再存進去。'
    : '有筆記的頁面會整理成一份 PDF。目前是單機示範模式，不會送到總電腦。';
  $('endDlg').showModal();
};
$('endDlg').addEventListener('close', async () => {
  const v = $('endDlg').returnValue;
  if (v !== 'end' && v !== 'download') return;
  let bytes = null;
  try { bytes = await buildNotesPdf(); } catch (err) { toast('整理筆記失敗：' + err.message, 6000); }
  if (bytes && v === 'download') save(bytes, notesName());
  if (bytes && mode === 'cloud') {
    if (bytes.length < 9 * 1024 * 1024) {
      await saveArchive({ name: notesName(), pdf: toBase64(bytes), at: Date.now() }).catch(() => toast('送到總電腦失敗，請先下載保存', 6000));
    } else {
      toast('筆記超過 9 MB，無法送到總電腦，請下載保存', 6000);
      if (v !== 'download') save(bytes, notesName());
    }
  }
  await room.update({ current: null, media: null, control: null, files: null, strokes: null, notes: null, 'meta/presenter': null });
  location.href = 'index.html';
});
