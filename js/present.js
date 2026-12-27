import './guard.js';
import { onUser } from './auth.js';
import { openRoom, mode } from './channel.js';
import { initLesson, setRoom, setState, uploadFiles, renderFiles, fileListClick, askDownload, endClass } from './lesson.js';
import { store, nowClass, classLabel, toast } from './store.js';
import { icon } from './icons.js';
import { toolOptions, enableLongPressTips, watchPen, bindPageKeys, tapHandler } from './ui.js';
import { ACCEPT } from './files.js';
import { makeSession, currentFile, fileAt, fileList, pk } from './session.js';
import { Pane } from './pane.js';
import { capturable } from './capture.js';
import { CastSender, canShareScreen, snapshotFile } from './cast.js';
import { canAppCast, startAppCast, stopAppCast } from './appcast.js';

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
  const list = canShareScreen() || canAppCast() ? [['cast', 'act', 'cast', '分享螢幕'], ...TOOLS] : [...TOOLS];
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
$('fileInput').accept = ACCEPT;
$('fileInput').addEventListener('change', e => { const list = [...e.target.files]; e.target.value = ''; uploadFiles(list); });
$('fileList').addEventListener('click', fileListClick);
$('endBtn').onclick = endClass;

/* ---------- 同步 ---------- */
function render(st) {
  S = st;
  setState(st);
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
  if (fsig !== lastFiles) { lastFiles = fsig; renderFiles($('fileList')); }
  const tsig = JSON.stringify([!!(st.control && st.control.blackout), !!st.side, st.cast ? st.cast.state : null, sender.live, capturable(fileAt(st, focus))]);
  if (tsig !== lastTools) { lastTools = tsig; renderTools(); }
}
let lastFiles, lastTools, cleared = false;

/* ---------- 分享螢幕（電腦） ---------- */
const sender = new CastSender({ update: u => room.update(u), onDisconnectRemove: p => room.onDisconnectRemove(p) }, {
  onEnd: () => { stopCast(); toast('已停止分享螢幕'); render(S); }
});
function stopCast() { if (canAppCast()) stopAppCast(); sender.stop(); }
async function toggleCast() {
  if (sender.live) { stopCast(); render(S); return; }
  if (!canShareScreen() && !canAppCast()) { toast('手機和平板的瀏覽器不能分享螢幕，請裝浪達投影 App，或用電腦的 Chrome 或 Edge', 6000); return; }
  try {
    if (canAppCast()) {
      // App：系統會先跳出「開始錄製或投放」的提醒
      const stream = await startAppCast(() => { sender.stop(); toast('已停止分享螢幕'); render(S); });
      await sender.start(stream);
    } else await sender.start();
    // 電腦分享時沒有勾到聲音：提醒怎麼選才有聲音
    const noAudio = !canAppCast() && sender.stream && !sender.stream.getAudioTracks().length;
    toast(canAppCast() ? '開始分享螢幕，可以切到其他 App 了'
      : noAudio ? '開始分享螢幕，但這次沒有聲音。要聲音的話：停止後重新分享，選「分頁」或「整個螢幕」，並勾選「分享音訊」（只分享單一視窗時沒有聲音）'
      : '開始分享螢幕（含聲音）', noAudio ? 9000 : 2500);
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

initLesson({ code, session, hooks: {
  getFocus: () => focus, setFocus: s => { focus = s; },
  beforeEnd: async () => { if (sender.live) stopCast(); },
  afterEnd: () => { location.href = 'index.html'; }
} });
openRoom(code, render).then(r => {
  room = r;
  setRoom(r);
  room.onDisconnectRemove(`live/${session.cid}`);
  room.update({ 'meta/presenter': { name: myName, at: Date.now() } });
}).catch(err => toast('連線失敗：' + err.message, 6000));


// 老師有登入過：取得班級課表（筆記檔名會帶上班級）
if (mode === 'cloud') onUser(() => {});
