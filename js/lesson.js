/* 一堂課的共用功能：上傳、檔案清單、匯出筆記、結束放映。投影端和放映端都用。 */
import { estimate, fmtSize } from './compress.js';
import { inApp, call } from './appbridge.js';
import { myClassNow } from './auth.js';
import { report } from './guard.js';
import { uploadLimit, explainError, saveArchive, mode, shareNotes, sweepShares, agentAge, uploadRaw, queueConvert, queueExport, watchExport, resolveUrl } from './channel.js';
import { store, uid, nowClass, toast } from './store.js';
import { renderPageCanvas, loadPdf } from './viewer.js';
import { drawStroke } from './ink.js';
import { icon } from './icons.js';
import { checkFile } from './files.js';
import { APPS } from './apps.js';
import { currentFile, strokesFor, fileList, pk } from './session.js';

const $ = id => document.getElementById(id);
let S = {}, room = null, code = '', session = null;
const hooks = { getFocus: () => 'current', setFocus() {}, beforeEnd: async () => {}, afterEnd() {} };

const DIALOGS = `<dialog id="dlDlg">
  <form method="dialog">
    <h2>下載這堂課的筆記</h2>
    <p>PDF：每一頁連同筆記，方便列印。<br>PowerPoint：從簡報轉來的檔案，總電腦開著時會是原本那份簡報加上筆記，還能繼續編輯；沒開時是圖片版。</p>
    <div class="dlg-actions">
      <button value="cancel" class="ghost">取消</button>
      <button value="pdf" class="ghost">PDF</button>
      <button value="ppt" class="primary">PowerPoint</button>
    </div>
  </form>
</dialog>

<dialog id="upDlg" class="up-dlg">
  <form method="dialog">
    <h2>上傳檔案</h2>
    <p class="up-limit" id="upLimit"></p>
    <ul class="up-list" id="upList"></ul>
    <label class="switch"><input type="checkbox" id="upZip" checked>壓縮後上傳（建議）</label>
    <p class="up-sum" id="upSum"></p>
    <div class="dlg-actions">
      <button value="cancel" class="ghost">取消</button>
      <button value="ok" class="primary" id="upGo">上傳</button>
    </div>
  </form>
</dialog>
<dialog id="pptDlg">
  <form method="dialog">
    <h2>上傳 PowerPoint</h2>
    <p id="pptName"></p>
    <ul class="ppt-list">
      <li>會交給總電腦用 PowerPoint 轉成 PDF，通常十幾秒，版面跟原檔一樣。</li>
      <li>動畫和換場效果會變成靜態頁，隱藏的投影片不會出現。</li>
      <li>每一頁的備忘稿會放進下方「備註」，只有你看得到，大屏不會顯示。</li>
    </ul>
    <label class="switch"><input type="checkbox" id="pptQuiet">下次不用再提醒</label>
    <div class="dlg-actions">
      <button value="cancel" class="ghost">取消</button>
      <button value="ok" class="primary">上傳並轉檔</button>
    </div>
  </form>
</dialog>

<dialog id="endDlg">
  <form method="dialog" novalidate>
    <h2>結束這堂課的放映？</h2>
    <p id="endInfo"></p>
    <div class="share">
      <label class="switch"><input type="checkbox" id="shareOn">給學生掃 QR code 下載筆記</label>
      <div class="share-opts" id="shareOpts" hidden>
        <label class="radio"><input type="radio" name="shareFor" value="min" checked>
          <input type="number" id="shareMin" value="10" min="1" max="240" inputmode="numeric" aria-label="分鐘數">分鐘後失效</label>
        <label class="radio"><input type="radio" name="shareFor" value="screen">直到放映端關閉</label>
        <label class="radio"><input type="checkbox" id="shareAll">連沒寫筆記的頁面一起給</label>
      </div>
    </div>
    <div class="fmt">
      <span>筆記格式（老師下載和學生 QR code 都用這個）</span>
      <label class="radio"><input type="radio" name="endFmt" value="pdf" checked>PDF</label>
      <label class="radio"><input type="radio" name="endFmt" value="ppt">PowerPoint</label>
    </div>
    <div class="dlg-actions">
      <button value="cancel" class="ghost">繼續上課</button>
      <button value="end" class="ghost">結束，不下載</button>
      <button value="download" class="primary">下載筆記並結束</button>
    </div>
  </form>
</dialog>`;

/** 開始：放對話框、記住房間；之後每次房間更新都要呼叫 setState */
export function initLesson(opts) {
  code = opts.code; session = opts.session;
  Object.assign(hooks, opts.hooks || {});
  if (!document.getElementById('endDlg')) document.body.insertAdjacentHTML('beforeend', DIALOGS);
  bindEnd();
}
export function setRoom(r) { room = r; }
export function setState(st) { S = st; }

/* ---------- 檔案 ---------- */
const KIND = { pdf: 'PDF', image: '圖片', video: '影片', audio: '音訊', html: '網頁', board: '白板', solid: '立體', math: '數學', periodic: '化學', physics: '物理', globe: '地理', prob: '數學', converting: '轉檔中', error: '失敗' };
/** 上傳本機檔案（投影端、放映端都用這個） */
export async function uploadFiles(list) {
  if (!list.length) return;
  toast('檢查檔案中…', 20000);
  // 先檢查格式、估計壓縮後大小，列出來讓老師決定
  const items = [];
  for (const file of list) {
    const r = await checkFile(file);
    const it = { file, r, est: null };
    if (r.ok && r.kind !== 'pptx') it.est = await estimate(file, r.kind);
    if (!r.ok) report('file-rejected', `${file.name}：${r.reason}`);
    items.push(it);
  }
  toast('', 1);
  const go = await askUpload(items);
  if (!go) return;
  for (const it of items) {
    const { file, r, est } = it;
    if (!r.ok || it.tooBig) continue;
    if (r.kind === 'pptx') { await uploadPpt(file); continue; }
    try {
      const zip = go.zip && est && est.est < est.orig;
      const body = zip && est.file ? est.file : file;
      toast(`上傳中：${file.name}`, 60000);
      const url = await room.upload(body, p => toast(`上傳中：${file.name}　${Math.round(p * 100)}%`, 60000), { gzip: zip && est.gzip });
      const id = uid();
      const u = { [`files/${id}`]: { name: file.name, kind: r.kind, url, size: body.size, pages: 1, added: Date.now() } };
      if (!currentFile(S)) u.current = { fileId: id, page: 0 };
      await room.update(u);
      toast(`已加入：${file.name}`);
    } catch (err) {
      toast(`${file.name} 沒有上傳：${explainError(err)}`, 7000);
    }
  }
}

/** 上傳前的清單：大小、壓縮後大約多大、能不能放 */
function askUpload(items) {
  return new Promise(resolve => {
    const dlg = $('upDlg'), lim = uploadLimit();
    $('upLimit').textContent = lim.text;
    const render = () => {
      const zip = $('upZip').checked;
      let total = 0, n = 0;
      $('upList').innerHTML = items.map(it => {
        const { file, r, est } = it;
        const size = est ? (zip ? est.est : est.orig) : file.size;
        it.tooBig = r.ok && r.kind !== 'pptx' && size > (lim.maybe || lim.bytes);
        const warnBig = r.ok && !it.tooBig && size > lim.bytes;
        let line, cls = '';
        if (!r.ok) { line = esc(r.reason); cls = 'bad'; }
        else if (r.kind === 'pptx') { line = `${fmtSize(file.size)}・會交給總電腦轉成 PDF`; }
        else {
          const saved = est && est.est < est.orig ? `→ 壓縮後約 ${fmtSize(est.est)}（少 ${Math.round((1 - est.est / est.orig) * 100)}%，${esc(est.method)}）` : `・${esc((est && est.note) || '不需要壓縮')}`;
          line = `${fmtSize(file.size)} ${saved}`;
          if (it.tooBig) { line += `<br><b>太大，沒辦法上傳：</b>超過上限 ${fmtSize(lim.maybe || lim.bytes)}。${r.kind === 'video' ? '請先把影片轉成較小的檔案（例如 720p）。' : r.kind === 'pdf' ? '可以先把 PDF 分成幾份。' : ''}`; cls = 'bad'; }
          else if (warnBig) { line += `<br>超過 ${fmtSize(lim.bytes)}，只有 Firebase Storage 有開時才放得上去`; cls = 'warn'; }
        }
        if (r.ok && !it.tooBig) { total += size; n++; }
        return `<li class="${cls}"><span class="up-name">${esc(file.name)}</span><span class="up-info">${line}</span></li>`;
      }).join('');
      $('upSum').textContent = n ? `共 ${n} 個檔案，約 ${fmtSize(total)}` : '沒有可以上傳的檔案';
      $('upGo').disabled = !n;
      $('upZip').closest('label').hidden = !items.some(it => it.est && it.est.est < it.est.orig);
    };
    $('upZip').onchange = render;
    render();
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? { zip: $('upZip').checked } : null), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

/** 檔案清單：畫在 el 裡 */
export function renderFiles(el) {
  const cur = S.current && S.current.fileId;
  const sid = S.side && S.side.fileId;
  const list = fileList(S);
  el.innerHTML = list.length ? list.map(f => `
    <li class="${f.id === cur ? 'on' : ''}${f.id === sid ? ' on-side' : ''}">
      <button type="button" class="open" data-open="${f.id}">
        <span class="kind">${KIND[f.kind] || ''}</span><span class="name"></span>${f.id === sid ? '<span class="where">右</span>' : f.id === cur && sid ? '<span class="where">左</span>' : ''}
      </button>
      ${cur && f.id !== cur && f.id !== sid ? `<button type="button" class="row-act" data-side="${f.id}" aria-label="放在右邊並排" data-label="放在右邊並排" data-tip="top">${icon('split', 18)}</button>` : ''}
      <button type="button" class="row-act del" data-del="${f.id}" aria-label="移除">${icon('close', 18)}</button>
    </li>`).join('') : '<li class="hint">PDF、圖片、影片、音訊、HTML 都可以。簡報請先另存成 PDF。</li>';
  // 檔名用 textContent 放進去，避免檔名裡的符號被當成 HTML
  el.querySelectorAll('[data-open]').forEach(b => { b.querySelector('.name').textContent = list.find(f => f.id === b.dataset.open).name; });
}
/** 檔案清單的點擊 */
export function fileListClick(e) {
  const focus = hooks.getFocus();
  const o = e.target.closest('[data-open]');
  if (o) { session.open(o.dataset.open, 0, S.side ? focus : 'current'); return; }
  const s = e.target.closest('[data-side]');
  if (s) { hooks.setFocus('side'); session.open(s.dataset.side, 0, 'side'); return; }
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
}

/* ---------- 匯出筆記、結束放映 ---------- */
/** all＝true 時，PDF、圖片、白板的每一頁都放進去（有沒有筆記都一樣） */
export async function buildNotesPdf(all = false) {
  const { PDFDocument } = await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  const out = await PDFDocument.create();
  for (const f of fileList(S)) {
    const byPage = (S.strokes && S.strokes[f.id]) || {};
    let pages = Object.keys(byPage).map(k => +k.slice(1));
    if (all && (['pdf', 'image', 'board'].includes(f.kind) || APPS[f.kind])) pages = pages.concat(Array.from({ length: f.kind === 'image' ? 1 : f.pages || 1 }, (_, i) => i));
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
export function notesName() {
  if (notesNameCache) return notesNameCache;
  const d = new Date();
  const two = n => String(n).padStart(2, '0');
  const parts = [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}${two(d.getMinutes())}`];
  parts.push((S.meta && S.meta.screen && S.meta.screen.alias) || code);
  const c = nowClass();
  if (c) { parts.push(`第${c.period}節`); if (c.subject) parts.push(c.subject); }
  // 老師有登入、填過班級課表：加上班級
  const cls = myClassNow();
  if (cls) parts.push(cls);
  const first = fileList(S).find(f => f.kind !== 'board' && !APPS[f.kind]);
  if (first) parts.push(first.name.replace(/\.[^.]+$/, '').slice(0, 30));
  notesNameCache = parts.map(p => String(p).replace(/[\\/:*?"<>|#&]+/g, ' ').trim()).filter(Boolean).join('_') + '.pdf';
  setTimeout(() => { notesNameCache = null; }, 5000);
  return notesNameCache;
}

function save(bytes, name) {
  saveBlob(new Blob([bytes], { type: 'application/pdf' }), name);
}

export async function downloadNotes() {
  toast('正在整理筆記…', 30000);
  const bytes = await buildNotesPdf();
  if (!bytes) { toast('這堂課還沒有任何筆記'); return; }
  save(bytes, notesName());
  toast('筆記已下載');
}

/* ---------- 下載成 PowerPoint ---------- */
export function askDownload() {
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
  // 安卓 App 裡的網頁不能直接下載，交給 App 存到「下載」資料夾
  if (inApp) {
    const r = new FileReader();
    r.onload = async () => {
      const res = await call('saveFile', { name, mime: blob.type || 'application/octet-stream', data: String(r.result).split(',')[1] || '' });
      toast(res.ok ? `已存到「下載／浪達投影」：${name}` : '存檔失敗', 5000);
    };
    r.readAsDataURL(blob);
    return;
  }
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
      if (!laid) { H = +(W / r).toFixed(3); pptx.defineLayout({ name: 'LONEDUCK', width: W, height: H }); pptx.layout = 'LONEDUCK'; laid = true; }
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

export async function downloadPpt() {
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

/** 結束這堂課 */
export function endClass() {
  $('endInfo').textContent = mode === 'cloud'
    ? '有筆記的頁面會整理成一份 PDF，送到總電腦的「課堂筆記」資料夾。總電腦關機時會先放在雲端，開機後再存進去。'
    : '有筆記的頁面會整理成一份 PDF。目前是單機示範模式，不會送到總電腦。';
  $('shareOn').checked = false;
  $('shareOpts').hidden = true;
  $('endDlg').showModal();
}
function bindEnd() {
$('shareOn').onchange = () => { $('shareOpts').hidden = !$('shareOn').checked; };
$('shareMin').onfocus = () => { document.querySelector('[name=shareFor][value=min]').checked = true; };
sweepShares(code).catch(() => {});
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
  await hooks.beforeEnd();
  await room.update({ share, cast: null, rtc: null, live: null, current: null, side: null, media: null, control: null, files: null, strokes: null, notes: null, 'meta/presenter': null });
  hooks.afterEnd(share);
});
}

