import { openRoom, saveArchive, mode, shareNotes, sweepShares, agentAge, uploadRaw, queueConvert, queueExport, watchExport, resolveUrl } from './channel.js';
import { store, uid, nowClass, classLabel, toast } from './store.js';
import { renderPageCanvas, loadPdf } from './viewer.js';
import { drawStroke } from './ink.js';
import { icon } from './icons.js';
import { toolOptions, enableLongPressTips, watchPen, bindPageKeys, tapHandler } from './ui.js';
import { checkFile, ACCEPT } from './files.js';
import { makeSession, currentFile, fileAt, strokesFor, fileList, pk } from './session.js';
import { Pane } from './pane.js';
import { capturable } from './capture.js';
import { CastSender, canShareScreen, snapshotFile } from './cast.js';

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

/* ---------- 即時畫面：兩個位置，共用一組筆 ---------- */
const pen = { tool: null, color: '#F2994A', size: 5, alpha: 1, hlAlpha: 0.35, dash: false, penOnly: store.get('penOnly', false) };
let focus = 'current';
function setFocus(slot) {
  if (slot === focus) return;
  focus = slot;
  render(S);
}
const panes = ['current', 'side'].map(slot => new Pane($('panes'), slot, {
  session, muted: true, onFocus: setFocus, onTap: tapHandler(session)
}));
const paneOf = slot => panes.find(p => p.slot === slot);
watchPen();
const syncPen = () => panes.forEach(p => p.setPen(pen));
syncPen();

/* ---------- 工具（大圖示，點畫筆／螢光筆才展開第二層） ---------- */
const TOOLS = [
  ['pointer', 'tool', '', '操作'], ['pen', 'tool', 'pen', '畫筆'], ['highlighter', 'tool', 'hl', '螢光筆'],
  ['eraser', 'tool', 'eraser', '橡皮擦'], ['undo', 'act', 'undo', '復原'], ['redo', 'act', 'redo', '重做'],
  ['trash', 'act', 'clear', '清除本頁'], ['fitpage', 'act', 'fit', '整頁'],
  ['split', 'act', 'split', '並排'], ['board', 'act', 'board', '白板頁'], ['blackout', 'act', 'black', '黑屏'],
  ['download', 'act', 'download', '下載筆記']
];
/** 分享螢幕的按鈕：沒在分享時一顆，分享中多一顆「截圖寫筆記」或「繼續分享」 */
function tools() {
  // 手機、平板的瀏覽器不能分享螢幕，就不顯示這顆
  const list = canShareScreen() ? [['cast', 'act', 'cast', '分享螢幕'], ...TOOLS] : [...TOOLS];
  if (S.cast && sender.live) list.splice(1, 0, S.cast.state === 'paused' ? ['play', 'act', 'resume', '繼續分享'] : ['snap', 'act', 'snap', '截圖寫筆記']);
  // 動畫、影片很難直接寫筆記：跟畫筆放一起，按了就由大屏截圖
  else if (capturable(fileAt(S, focus))) list.splice(list.findIndex(x => x[2] === 'pen'), 0, ['snap', 'act', 'capture', '截圖寫筆記']);
  return list;
}
let optsOpen = false;
function renderTools() {
  const blk = !!(S.control && S.control.blackout);
  $('toolGrid').innerHTML = tools().map(([ic, type, val, label]) => {
    const on = type === 'tool' ? (pen.tool || '') === val : (val === 'black' && blk) || (val === 'split' && !!S.side) || (val === 'cast' && sender.live);
    return `<button type="button" data-${type}="${val}" aria-pressed="${on}">${icon(ic, 26)}<span>${label}</span></button>`;
  }).join('');
  const box = $('toolOpts');
  box.hidden = !optsOpen;
  box.innerHTML = '';
  if (optsOpen) box.appendChild(toolOptions(pen, () => { syncPen(); renderTools(); }));
}
$('toolGrid').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('tool' in b.dataset) {
    const t = b.dataset.tool || null;
    const same = pen.tool === t;
    pen.tool = t;
    syncPen();
    // 分享螢幕中拿起筆：先截圖，在截圖上寫
    if ((t === 'pen' || t === 'hl') && sender.live && S.cast && S.cast.state === 'live') snapshot();
    // 切回「操作」：寫完了，背景恢復成即時畫面（截圖連同筆記已經留在檔案裡）
    if (!t && S.cast && S.cast.state === 'paused') session.resumeCast();
    if (!t) session.backFromCapture(focus);
    optsOpen = (t === 'pen' || t === 'hl') && !(same && optsOpen);
    renderTools();
    return;
  }
  const a = b.dataset.act;
  if (a === 'undo') session.undo();
  if (a === 'redo') session.redo();
  if (a === 'fit') paneOf(focus).fitPage();
  if (a === 'clear') session.clear(focus);
  if (a === 'split') { if (!S.side) focus = 'side'; session.toggleSplit(); }
  if (a === 'board') session.addBoard(S.side ? focus : 'current');
  if (a === 'black') session.toggleBlackout();
  if (a === 'download') askDownload();
  if (a === 'cast') toggleCast();
  if (a === 'snap') snapshot();
  if (a === 'capture') { session.askCapture(focus); pen.tool = 'pen'; syncPen(); renderTools(); toast('請大屏截圖中…'); }
  if (a === 'resume') session.resumeCast();
});
enableLongPressTips(document);

/* ---------- 翻頁（跟著目前選取的那一邊） ---------- */
$('prevBtn').onclick = () => session.go(-1, focus);
$('nextBtn').onclick = () => session.go(1, focus);
$('pageRange').onchange = e => { const f = fileAt(S, focus); if (f) session.open(f.id, +e.target.value - 1, focus); };
bindPageKeys({
  next: () => { if (!paneOf(focus).step(1)) session.go(1, focus); },
  prev: () => { if (!paneOf(focus).step(-1)) session.go(-1, focus); },
  black: () => session.toggleBlackout()
});

/* ---------- 備註（只有投影端看得到） ---------- */
let noteTimer;
$('notes').addEventListener('input', () => {
  const f = fileAt(S, focus);
  if (!f) return;
  const page = S[focus].page || 0;
  const val = $('notes').value;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => room.update({ [`notes/${f.id}/${pk(page)}`]: val || null }), 500);
});

/* ---------- 檔案 ---------- */
const KIND = { pdf: 'PDF', image: '圖片', video: '影片', audio: '音訊', html: '網頁', board: '白板', converting: '轉檔中', error: '失敗' };
$('fileInput').accept = ACCEPT;
$('fileInput').addEventListener('change', async e => {
  const list = [...e.target.files];
  e.target.value = '';
  for (const file of list) {
    const r = await checkFile(file);
    if (!r.ok) { toast(`${file.name}：${r.reason}`, 5000); continue; }
    if (r.kind === 'pptx') { await uploadPpt(file); continue; }
    try {
      toast(`上傳中：${file.name}`, 60000);
      const url = await room.upload(file, p => toast(`上傳中：${file.name}　${Math.round(p * 100)}%`, 60000));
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

/** PowerPoint：上傳原始檔，交給總電腦用 PowerPoint 轉成 PDF，備忘稿會放進備註 */
/** 上傳 PowerPoint 前先說明會發生什麼事；回傳 true 表示要繼續 */
function confirmPpt(file) {
  if (store.get('pptQuiet', false)) return Promise.resolve(true);
  return new Promise(resolve => {
    const dlg = $('pptDlg');
    $('pptName').textContent = file.name;
    $('pptQuiet').checked = false;
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'ok';
      if (ok && $('pptQuiet').checked) store.set('pptQuiet', true);
      resolve(ok);
    }, { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}

async function uploadPpt(file) {
  if (mode !== 'cloud') { toast('單機示範模式不能轉 PowerPoint，請先另存成 PDF', 6000); return; }
  if (!(await confirmPpt(file))) return;
  try {
    const age = await agentAge();
    if (age == null || age > 60000) {
      toast('總電腦沒有開著，或轉檔小程式沒啟動。請先把簡報另存成 PDF 再上傳', 8000);
      return;
    }
    toast(`上傳中：${file.name}`, 60000);
    const src = await uploadRaw(code, file, p => toast(`上傳中：${file.name}　${Math.round(p * 100)}%`, 60000));
    const fid = uid();
    const u = { [`files/${fid}`]: { name: file.name.replace(/\.pptx?$/i, '.pdf'), kind: 'converting', pages: 1, added: Date.now() } };
    if (!currentFile(S)) u.current = { fileId: fid, page: 0 };
    await room.update(u);
    await queueConvert({ code, fid, src, name: file.name, at: Date.now() });
    toast('已交給總電腦轉檔，通常十幾秒');
  } catch (err) {
    toast(`上傳失敗：${err.message}`, 6000);
  }
}

function renderFiles() {
  const cur = S.current && S.current.fileId;
  const sid = S.side && S.side.fileId;
  const list = fileList(S);
  $('fileList').innerHTML = list.length ? list.map(f => `
    <li class="${f.id === cur ? 'on' : ''}${f.id === sid ? ' on-side' : ''}">
      <button type="button" class="open" data-open="${f.id}">
        <span class="kind">${KIND[f.kind] || ''}</span><span class="name"></span>${f.id === sid ? '<span class="where">右</span>' : f.id === cur && sid ? '<span class="where">左</span>' : ''}
      </button>
      ${cur && f.id !== cur && f.id !== sid ? `<button type="button" class="row-act" data-side="${f.id}" aria-label="放在右邊並排" data-label="放在右邊並排" data-tip="top">${icon('split', 18)}</button>` : ''}
      <button type="button" class="row-act del" data-del="${f.id}" aria-label="移除">${icon('close', 18)}</button>
    </li>`).join('') : '<li class="hint">PDF、圖片、影片、音訊、HTML 都可以。簡報請先另存成 PDF。</li>';
  // 檔名用 textContent 放進去，避免檔名裡的符號被當成 HTML
  $('fileList').querySelectorAll('[data-open]').forEach(b => { b.querySelector('.name').textContent = list.find(f => f.id === b.dataset.open).name; });
}
$('fileList').addEventListener('click', e => {
  const o = e.target.closest('[data-open]');
  if (o) { session.open(o.dataset.open, 0, S.side ? focus : 'current'); return; }
  const s = e.target.closest('[data-side]');
  if (s) { focus = 'side'; session.open(s.dataset.side, 0, 'side'); return; }
  const d = e.target.closest('[data-del]');
  if (d) {
    const id = d.dataset.del;
    const gone = S.files && S.files[id];
    if (gone) { room.removeBlob(gone.url); if (gone.pptSrc) room.removeBlob(gone.pptSrc); }
    const u = { [`files/${id}`]: null, [`strokes/${id}`]: null, [`notes/${id}`]: null };
    if (S.side && S.side.fileId === id) u.side = null;
    if (S.current && S.current.fileId === id) { u.current = S.side || null; u.side = null; }
    room.update(u);
  }
});

/* ---------- 同步 ---------- */
function render(st) {
  S = st;
  // 分享螢幕：自己在分享就把房間資訊交給連線程式；房間說在分享、但這頁不是分享者（例如重新整理過），就把它清掉
  if (sender.live) sender.handle(st);
  else if (st.cast && room && !cleared) { cleared = true; room.update({ cast: null, rtc: null }); }
  const casting = !!(sender.live && st.cast && st.cast.state === 'live');
  $('castVideo').hidden = !casting;
  if (casting && $('castVideo').srcObject !== sender.stream) $('castVideo').srcObject = sender.stream;
  const split = !!(currentFile(st) && st.side);
  if (!split) focus = 'current';
  $('panes').classList.toggle('split', split);
  panes[0].render(st);
  panes[1].render(split ? st : { ...st, side: null });
  for (const p of panes) p.el.classList.toggle('focus', p.slot === focus);

  const f = fileAt(st, focus);
  const page = (st[focus] && st[focus].page) || 0;
  $('empty').hidden = !!currentFile(st);
  const pages = f ? f.pages || 1 : 1;
  $('pageLabel').textContent = f ? `${split ? (focus === 'side' ? '右 ' : '左 ') : ''}${page + 1} / ${pages}` : '';
  $('prevBtn').disabled = !f || page <= 0;
  $('nextBtn').disabled = !f || (page >= pages - 1 && f.kind !== 'board');
  $('pageRange').max = pages; $('pageRange').value = page + 1; $('pageRange').disabled = !f || pages < 2;
  const note = f && st.notes && st.notes[f.id] && st.notes[f.id][pk(page)];
  if (document.activeElement !== $('notes')) $('notes').value = note || '';
  $('notes').disabled = !f;
  $('screenName').textContent = (st.meta && st.meta.screen && st.meta.screen.alias) || '屏幕';
  // 對方寫字時每 0.05 秒就會更新一次，清單和工具沒變就不重畫，免得打斷正在拖的滑桿
  const fsig = JSON.stringify([fileList(st).map(x => [x.id, x.name, x.kind]), st.current && st.current.fileId, st.side && st.side.fileId]);
  if (fsig !== lastFiles) { lastFiles = fsig; renderFiles(); }
  const tsig = JSON.stringify([!!(st.control && st.control.blackout), !!st.side, st.cast ? st.cast.state : null, sender.live, capturable(fileAt(st, focus))]);
  if (tsig !== lastTools) { lastTools = tsig; renderTools(); }
}
let lastFiles, lastTools, cleared = false;

/* ---------- 分享螢幕（電腦） ---------- */
const sender = new CastSender({ update: u => room.update(u), onDisconnectRemove: p => room.onDisconnectRemove(p) }, {
  onEnd: () => { sender.stop(); toast('已停止分享螢幕'); render(S); }
});
async function toggleCast() {
  if (sender.live) { sender.stop(); render(S); return; }
  if (!canShareScreen()) { toast('手機和平板的瀏覽器不能分享螢幕，請用電腦的 Chrome 或 Edge', 6000); return; }
  try {
    await sender.start();
    toast('開始分享螢幕');
  } catch (err) {
    if (err && err.name !== 'NotAllowedError') toast('沒辦法分享螢幕：' + err.message, 6000);
  }
  render(S);
}
async function snapshot() {
  try {
    toast('截圖中…', 30000);
    const file = await snapshotFile($('castVideo'));
    const url = await room.upload(file);
    session.addSnapshot(file, url);
    toast('已截圖，寫完按「繼續分享」');
  } catch (err) { toast('截圖失敗：' + err.message, 6000); }
}

openRoom(code, render).then(r => {
  room = r;
  room.onDisconnectRemove(`live/${session.cid}`);
  room.update({ 'meta/presenter': { name: myName, at: Date.now() } });
}).catch(err => toast('連線失敗：' + err.message, 6000));

/* ---------- 匯出筆記、結束放映 ---------- */
/** all＝true 時，PDF、圖片、白板的每一頁都放進去（有沒有筆記都一樣） */
async function buildNotesPdf(all = false) {
  const { PDFDocument } = await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  const out = await PDFDocument.create();
  for (const f of fileList(S)) {
    const byPage = (S.strokes && S.strokes[f.id]) || {};
    let pages = Object.keys(byPage).map(k => +k.slice(1));
    if (all && ['pdf', 'image', 'board'].includes(f.kind)) pages = pages.concat(Array.from({ length: f.kind === 'image' ? 1 : f.pages || 1 }, (_, i) => i));
    pages = [...new Set(pages)].sort((a, b) => a - b);
    for (const p of pages) {
      const strokes = strokesFor(S, f.id, p);
      if (!strokes.length && !all) continue;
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

/** 檔名：日期_時間_屏幕_節次_科目_第一份檔案，例如 2026-12-17_1032_三年二班大屏_第3節_地理_第三章講義.pdf */
let notesNameCache = null;
function notesName() {
  if (notesNameCache) return notesNameCache;
  const d = new Date();
  const two = n => String(n).padStart(2, '0');
  const parts = [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}${two(d.getMinutes())}`];
  parts.push((S.meta && S.meta.screen && S.meta.screen.alias) || code);
  const c = nowClass();
  if (c) { parts.push(`第${c.period}節`); if (c.subject) parts.push(c.subject); }
  const first = fileList(S).find(f => f.kind !== 'board');
  if (first) parts.push(first.name.replace(/\.[^.]+$/, '').slice(0, 30));
  notesNameCache = parts.map(p => String(p).replace(/[\\/:*?"<>|#&]+/g, ' ').trim()).filter(Boolean).join('_') + '.pdf';
  setTimeout(() => { notesNameCache = null; }, 5000);
  return notesNameCache;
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

/* ---------- 下載成 PowerPoint ---------- */
function askDownload() {
  const dlg = $('dlDlg');
  dlg.returnValue = '';
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'pdf') downloadNotes();
    if (dlg.returnValue === 'ppt') downloadPpt();
  }, { once: true });
  dlg.showModal();
}

function loadScript(src) {
  return new Promise((ok, fail) => {
    if (document.querySelector(`script[src="${src}"]`)) { ok(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error('載入失敗：' + src));
    document.head.appendChild(s);
  });
}

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const inkPages = f => Object.keys((S.strokes && S.strokes[f.id]) || {}).map(k => +k.slice(1)).filter(p => strokesFor(S, f.id, p).length).sort((a, b) => a - b);
const stem = name => String(name || '筆記').replace(/\.[^.]+$/, '');

/** 只有筆跡、背景透明的一張圖（疊回原始簡報用） */
async function overlayPng(f, page) {
  const doc = await loadPdf(f.url);
  const v = (await doc.getPage(page + 1)).getViewport({ scale: 1 });
  const c = document.createElement('canvas');
  c.width = 1920; c.height = Math.round(1920 * v.height / v.width);
  const ctx = c.getContext('2d');
  for (const s of strokesFor(S, f.id, page)) drawStroke(ctx, s, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/png'));
}

/** B：請總電腦把筆記疊回原本的簡報。成功回傳 true */
async function exportViaDesktop(f) {
  try {
    toast(`總電腦正在把筆記放回「${stem(f.name)}」…`, 200000);
    const overlays = {};
    for (const p of inkPages(f)) {
      const png = await overlayPng(f, p);
      overlays['p' + p] = await uploadRaw(code, new File([png], `p${p}.png`, { type: 'image/png' }));
    }
    const id = await queueExport({ code, fid: f.id, src: f.pptSrc, name: stem(f.name), overlays, at: Date.now() });
    const res = await new Promise(resolve => {
      let off = null, done = false;
      const finish = v => { if (done) return; done = true; clearTimeout(timer); if (off) off(); resolve(v); };
      const timer = setTimeout(() => finish(null), 200000);
      watchExport(id, v => { if (v && (v.status === 'done' || v.status === 'error')) finish(v); }).then(o => { off = o; if (done) o(); });
    });
    if (!res || res.status !== 'done') {
      toast(res && res.error ? `總電腦處理失敗：${res.error}，改給圖片版` : '總電腦沒有回應，改給圖片版', 6000);
      return null;
    }
    const blob = await (await fetch(await resolveUrl(res.url))).blob();
    return { blob, name: res.name || stem(f.name) + '_上課筆記.pptx' };
  } catch (err) {
    toast('總電腦處理失敗：' + err.message + '，改給圖片版', 6000);
    return null;
  }
}

/** A：在瀏覽器裡做圖片版 PowerPoint，每頁是畫面＋筆記，備忘稿也放進去 */
async function buildPptxA(list) {
  await loadScript('vendor/pptxgenjs/pptxgen.bundle.js');
  const pptx = new window.PptxGenJS();
  pptx.title = '上課筆記';
  pptx.author = '浪達投影';
  let W = 10, H = 5.625, laid = false;
  for (const { f, all } of list) {
    let pages = inkPages(f);
    if (all) pages = Array.from({ length: f.kind === 'image' ? 1 : f.pages || 1 }, (_, i) => i);
    for (const p of pages) {
      let c;
      try { c = await renderPageCanvas(f, p); } catch { continue; }
      const ctx = c.getContext('2d');
      for (const s of strokesFor(S, f.id, p)) drawStroke(ctx, s, c.width, c.height);
      const r = c.width / c.height;
      if (!laid) { H = +(W / r).toFixed(3); pptx.defineLayout({ name: 'LANGDA', width: W, height: H }); pptx.layout = 'LANGDA'; laid = true; }
      let iw = W, ih = W / r;
      if (ih > H) { ih = H; iw = H * r; }
      const slide = pptx.addSlide();
      slide.addImage({ data: c.toDataURL('image/jpeg', 0.88), x: (W - iw) / 2, y: (H - ih) / 2, w: iw, h: ih });
      const note = S.notes && S.notes[f.id] && S.notes[f.id]['p' + p];
      if (note) slide.addNotes(String(note));
    }
  }
  if (!laid) return null;
  return pptx.write({ outputType: 'blob' });
}

/** 做出這堂課的 PowerPoint，回傳 [{ blob, name }]；從簡報來的檔案優先用 B，不行就用 A */
let lastPptNote = '';
async function makePptOutputs() {
  const files = fileList(S);
  const fromPpt = files.filter(f => f.kind === 'pdf' && f.pptSrc);
  let desktop = false;
  if (fromPpt.length && mode === 'cloud') {
    try { const age = await agentAge(); desktop = age != null && age < 60000; } catch { /* 略過 */ }
  }
  const outs = [], forA = [];
  for (const f of fromPpt) {
    const b = desktop ? await exportViaDesktop(f) : null;
    if (b) outs.push(b); else forA.push({ f, all: true });
  }
  for (const f of files) if (!f.pptSrc && inkPages(f).length) forA.push({ f, all: false });
  if (forA.length) {
    toast('正在做成 PowerPoint…', 120000);
    const blob = await buildPptxA(forA);
    if (blob) outs.push({ blob, name: notesName().replace(/\.pdf$/, '.pptx') });
  }
  lastPptNote = fromPpt.length && !desktop ? '（總電腦沒開，投影片是圖片版）' : '';
  return outs;
}

/** 給學生的只能是一個檔：剛好一份就用它，不然把全部做成一份圖片版 */
async function oneStudentPpt(outs) {
  if (outs.length === 1) return outs[0];
  const files = fileList(S);
  const list = files.filter(f => f.kind === 'pdf' && f.pptSrc).map(f => ({ f, all: true }))
    .concat(files.filter(f => !f.pptSrc && inkPages(f).length).map(f => ({ f, all: false })));
  if (!list.length) return null;
  const blob = await buildPptxA(list);
  return blob ? { blob, name: notesName().replace(/\.pdf$/, '.pptx') } : null;
}

async function downloadPpt() {
  try {
    const outs = await makePptOutputs();
    if (!outs.length) { toast('這堂課還沒有任何筆記'); return []; }
    for (const o of outs) saveBlob(o.blob, o.name);
    toast('PowerPoint 已下載' + lastPptNote);
    return outs;
  } catch (err) {
    toast('做成 PowerPoint 失敗：' + err.message, 6000);
    return [];
  }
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
  $('shareOn').checked = false;
  $('shareOpts').hidden = true;
  $('endDlg').showModal();
};
$('shareOn').onchange = () => { $('shareOpts').hidden = !$('shareOn').checked; };
$('shareMin').onfocus = () => { document.querySelector('[name=shareFor][value=min]').checked = true; };
sweepShares().catch(() => {});
$('endDlg').addEventListener('close', async () => {
  const v = $('endDlg').returnValue;
  if (v !== 'end' && v !== 'download') return;
  let bytes = null;
  try { bytes = await buildNotesPdf(); } catch (err) { toast('整理筆記失敗：' + err.message, 6000); }
  const fmt = document.querySelector('[name=endFmt]:checked').value;
  let pptOuts = null;
  if (v === 'download') {
    if (fmt === 'ppt') pptOuts = await downloadPpt();
    else if (bytes) save(bytes, notesName());
  }
  if (bytes && mode === 'cloud') {
    if (bytes.length < 9 * 1024 * 1024) {
      await saveArchive({ name: notesName(), pdf: toBase64(bytes), at: Date.now() }).catch(() => toast('送到總電腦失敗，請先下載保存', 6000));
    } else {
      toast('筆記超過 9 MB，無法送到總電腦，請下載保存', 6000);
      if (v !== 'download') save(bytes, notesName());
    }
  }
  // 給學生下載：在放映端顯示 QR code
  let share = null;
  if ($('shareOn').checked) {
    const minutes = document.querySelector('[name=shareFor]:checked').value === 'min' ? Math.max(1, Math.min(240, +$('shareMin').value || 10)) : null;
    try {
      // 學生拿到的格式跟老師選的一樣
      let forStudents = null, name = notesName(), type = 'application/pdf';
      if (mode !== 'cloud') { /* 下面提示 */ }
      else if (fmt === 'ppt') {
        const one = await oneStudentPpt(pptOuts || await makePptOutputs());
        if (one) { forStudents = one.blob; name = one.name; type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'; }
      } else forStudents = $('shareAll').checked ? await buildNotesPdf(true) : bytes;
      if (mode !== 'cloud') toast('單機示範模式不能讓學生下載', 5000);
      else if (!forStudents) toast('這堂課沒有筆記，沒有產生 QR code', 5000);
      else {
        toast('正在準備 QR code…', 60000);
        const id = await shareNotes(code, forStudents, name, minutes, p => toast(`正在準備 QR code　${Math.round(p * 100)}%`, 60000), type);
        share = { id, name, expires: minutes ? Date.now() + minutes * 60000 : null };
      }
    } catch (err) { toast('產生 QR code 失敗：' + err.message, 6000); }
  }
  for (const f of fileList(S)) { room.removeBlob(f.url); if (f.pptSrc) room.removeBlob(f.pptSrc); }
  if (sender.live) sender.stop();
  await room.update({ share, cast: null, rtc: null, live: null, current: null, side: null, media: null, control: null, files: null, strokes: null, notes: null, 'meta/presenter': null });
  location.href = 'index.html';
});
