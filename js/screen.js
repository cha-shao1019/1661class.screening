import './guard.js';
import { openRoom, newCode, registerAlias, removeShare, removeShareOnDisconnect, sweepShares, mode, publicUrl } from './channel.js';
import { qrMatrix } from '../vendor/qrcode/qrcode.mjs';
import { store, nowClass, classLabel, toast } from './store.js';
import { icon } from './icons.js';
import { toolOptions, enableLongPressTips, watchPen, bindPageKeys, tapHandler } from './ui.js';
import { makeSession, currentFile, fileAt } from './session.js';
import { capturable, captureFile } from './capture.js';
import { Pane } from './pane.js';
import { CastReceiver, snapshotFile } from './cast.js';
import { initLesson, setRoom, setState, uploadFiles, renderFiles, fileListClick, askDownload, endClass } from './lesson.js';
import { ACCEPT } from './files.js';
import { Instruments } from './instruments.js';
import { Widgets } from './widgets.js';
import { inApp, call, refreshApp, appState, onAppEvent } from './appbridge.js';
import { APPS } from './apps.js';

const $ = id => document.getElementById(id);

let code = store.get('screenCode');
if (!code) { code = newCode(); store.set('screenCode', code); }
const alias = store.get('alias', '');
if (alias) registerAlias(alias, code).catch(() => {});

$('idleName').textContent = alias || '這台屏幕';
$('idleCode').textContent = code.slice(0, 3) + ' ' + code.slice(3);
const tick = () => { $('idleClass').textContent = classLabel(nowClass()); };
tick(); setInterval(tick, 30000);
$('idleFs').onclick = () => document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});

let S = {};
let room;
const session = makeSession({ update: u => room.update(u) }, () => S);

/* ---------- 兩個畫面位置，共用一組筆 ---------- */
const pen = { tool: null, color: '#F2994A', size: 5, alpha: 1, hlAlpha: 0.35, dash: false, penOnly: store.get('penOnly', false) };
let focus = 'current';
const setFocus = slot => {
  if (slot === focus) return;
  focus = slot;
  for (const p of panes) p.el.classList.toggle('focus', p.slot === focus);
  if (S) render(S);
};
const panes = ['current', 'side'].map(slot => new Pane($('stage'), slot, {
  session, onFocus: setFocus, onTap: tapHandler(session)
}));
const paneOf = slot => panes.find(p => p.slot === slot);
const next = () => { if (!paneOf(focus).step(1)) session.go(1, focus); };
const prev = () => { if (!paneOf(focus).step(-1)) session.go(-1, focus); };
bindPageKeys({ next, prev, black: () => session.toggleBlackout() });
watchPen();
panes[0].el.classList.add('focus');
const syncPen = () => panes.forEach(p => p.setPen(pen));
syncPen();

/* ---------- 工具列 ---------- */
const dock = $('dock'), pop = $('pop');
let collapsed = store.get('dockCollapsed', true);
let side = store.get('dockSide', 'right');
let popKind = null;

const TOOLS = [
  ['pointer', null, '操作檔案'],
  ['pen', 'pen', '畫筆'],
  ['highlighter', 'hl', '螢光筆'],
  ['eraser', 'eraser', '橡皮擦']
];

function renderDock() {
  dock.classList.toggle('collapsed', collapsed);
  dock.classList.toggle('left', side === 'left');
  pop.classList.toggle('left', side === 'left');
  const t = TOOLS.find(x => x[1] === pen.tool) || TOOLS[0];
  dock.innerHTML = `
    <button type="button" class="main" data-act="toggle" aria-expanded="${!collapsed}" data-label="${collapsed ? '展開工具' : '收合'}" style="--c:${pen.color}">
      ${collapsed ? `${icon(t[0], 26)}${pen.tool && pen.tool !== 'eraser' ? '<span class="ring"></span>' : ''}` : icon('close', 26)}
    </button>
    <button type="button" data-act="more" data-label="更多" aria-pressed="${popKind === 'more'}">${icon('more', 26)}</button>
    <span class="sep"></span>
    <button type="button" data-act="next" data-label="下一頁">${icon('next', 28)}</button>
    <button type="button" data-act="prev" data-label="上一頁">${icon('prev', 28)}</button>
    <span class="sep"></span>
    <button type="button" data-act="redo" data-label="重做">${icon('redo', 26)}</button>
    <button type="button" data-act="undo" data-label="復原">${icon('undo', 26)}</button>
    ${capturable(S && fileAt(S, focus)) ? `<button type="button" data-act="capture" data-label="截圖寫筆記">${icon('snap', 26)}</button>` : ''}
    ${TOOLS.slice().reverse().map(([ic, tool, label]) =>
      `<button type="button" data-tool="${tool || ''}" data-label="${label}" aria-pressed="${pen.tool === tool}">${icon(ic, 26)}</button>`).join('')}
  `;
  dock.querySelectorAll('[data-label]').forEach(b => { if (side === 'left') b.dataset.tip = 'left'; });
}

function openPop(kind) {
  popKind = kind;
  pop.innerHTML = '';
  if (!kind) { pop.hidden = true; renderDock(); return; }
  if (kind === 'opts') {
    pop.appendChild(toolOptions(pen, () => { syncPen(); renderDock(); }));
  } else {
    const blk = !!(S.control && S.control.blackout);
    pop.innerHTML = `<div class="grid">
      <button type="button" data-m="split" aria-pressed="${!!S.side}">${icon('split', 30)}並排</button>
      ${S.cast ? (S.cast.state === 'paused'
        ? `<button type="button" data-m="resume">${icon('play', 30)}繼續分享</button>`
        : `<button type="button" data-m="snap">${icon('snap', 30)}截圖寫筆記</button>`) : ''}
      <button type="button" data-m="fit">${icon('fitpage', 30)}整頁</button>
      <button type="button" data-m="board">${icon('board', 30)}白板頁</button>
      <button type="button" data-m="clear">${icon('trash', 30)}清除本頁</button>
      <button type="button" data-m="black" aria-pressed="${blk}">${icon('blackout', 30)}黑屏</button>
      <button type="button" data-m="fs">${icon('fullscreen', 30)}全螢幕</button>
      <button type="button" data-m="side">${icon('swap', 30)}換邊</button>
      <button type="button" data-m="pen" aria-pressed="${pen.penOnly}">${icon('stylus', 30)}只用筆寫</button>
    </div>`;
    pop.querySelectorAll('[data-m]').forEach(b => b.onclick = () => more(b.dataset.m));
  }
  pop.hidden = false;
  renderDock();
}

function more(m) {
  if (m === 'snap') { snapshot(); openPop(null); return; }
  if (m === 'resume') session.resumeCast();
  if (m === 'split') session.toggleSplit();
  if (m === 'fit') paneOf(focus).fitPage();
  if (m === 'board') session.addBoard(S.side ? focus : 'current');
  if (m === 'clear') session.clear(focus);
  if (m === 'black') session.toggleBlackout();
  if (m === 'fs') {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  }
  if (m === 'side') { side = side === 'right' ? 'left' : 'right'; store.set('dockSide', side); }
  if (m === 'pen') { pen.penOnly = !pen.penOnly; store.set('penOnly', pen.penOnly); syncPen(); }
  openPop(m === 'pen' || m === 'black' ? 'more' : null);
}

dock.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.act === 'toggle') { collapsed = !collapsed; store.set('dockCollapsed', collapsed); openPop(null); return; }
  if (b.dataset.act === 'more') { openPop(popKind === 'more' ? null : 'more'); return; }
  if (b.dataset.act === 'prev') { session.go(-1, focus); return; }
  if (b.dataset.act === 'next') { session.go(1, focus); return; }
  if (b.dataset.act === 'undo') { session.undo(); return; }
  if (b.dataset.act === 'redo') { session.redo(); return; }
  if (b.dataset.act === 'capture') { capture(focus, true); return; }
  if ('tool' in b.dataset) {
    const tool = b.dataset.tool || null;
    const same = pen.tool === tool;
    pen.tool = tool;
    syncPen();
    // 分享螢幕中拿起筆：先截圖，在截圖上寫
    if ((tool === 'pen' || tool === 'hl') && S.cast && S.cast.state === 'live') snapshot();
    // 切回「操作」：寫完了，背景恢復成即時畫面（截圖連同筆記已經留在檔案裡）
    if (!tool && S.cast && S.cast.state === 'paused') session.resumeCast();
    // 截圖頁寫完切回「操作」：回到原本的動畫或影片
    if (!tool) session.backFromCapture(focus);
    const hasOpts = tool === 'pen' || tool === 'hl';
    openPop(hasOpts && !(same && popKind === 'opts') ? 'opts' : null);
  }
});
$('stage').addEventListener('pointerdown', () => { if (popKind) openPop(null); });
enableLongPressTips(dock);

/* ---------- 下課後的 QR code ---------- */
let shareId = null, shareTimer;
function qrSvg(text) {
  const m = qrMatrix(text);
  const n = m.length, q = 2;
  let d = '';
  m.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  $('qrSvg').setAttribute('viewBox', `0 0 ${n + q * 2} ${n + q * 2}`);
  $('qrSvg').innerHTML = `<path d="${d}" fill="#1C1D1F" shape-rendering="crispEdges"/>`;
}
function stopShare() {
  const id = shareId;
  shareId = null;
  clearInterval(shareTimer);
  $('shareQr').hidden = true;
  if (id) { removeShare(id).catch(() => {}); room.update({ share: null }); }
}
function showShare(sh) {
  if (!sh || !sh.id) { if (shareId) { shareId = null; clearInterval(shareTimer); $('shareQr').hidden = true; } return; }
  if (sh.id === shareId) return;
  shareId = sh.id;
  const url = publicUrl('get.html?f=' + sh.id);
  qrSvg(url);
  $('qrName').textContent = sh.name || '';
  $('shareQr').hidden = false;
  if (!sh.expires) {
    $('qrTime').textContent = '這台屏幕關閉前都能下載';
    removeShareOnDisconnect(code, sh.id).catch(() => {});
  } else {
    const tick = () => {
      const left = Math.max(0, sh.expires - Date.now());
      $('qrTime').textContent = `還可以下載 ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
      if (!left) stopShare();
    };
    tick();
    clearInterval(shareTimer);
    shareTimer = setInterval(tick, 1000);
  }
}
$('qrClose').onclick = stopShare;
if (mode === 'cloud') sweepShares(code).catch(() => {});

/* ---------- 分享螢幕：接收老師電腦的畫面 ---------- */
let soundLocked = false;
const receiver = new CastReceiver({ update: u => room.update(u) }, $('castVideo'), {
  // 瀏覽器不讓網頁自己出聲：畫面上放一顆明顯的按鈕，點了才開聲音（點畫面任何地方也可以）
  onNeedSound: () => { soundLocked = true; $('soundBtn').hidden = false; }
});
function unlockSound() {
  const v = $('castVideo');
  if (soundLocked && v.srcObject) { v.muted = false; v.play().catch(() => {}); soundLocked = false; }
  $('soundBtn').hidden = true;
}
document.addEventListener('pointerdown', unlockSound, true);
$('soundBtn').addEventListener('click', unlockSound);
async function snapshot() {
  try {
    toast('截圖中…', 30000);
    const file = await snapshotFile($('castVideo'));
    const url = await room.upload(file);
    session.addSnapshot(file, url);
    toast('已截圖，可以開始寫');
  } catch (err) { toast('截圖失敗：' + err.message, 6000); }
}

/** 截下 HTML 或影片的畫面，換成圖片頁；自己按的話順便拿起畫筆 */
let capturing = false;
async function capture(slot, pickPen) {
  const f = fileAt(S, slot), el = paneOf(slot) && paneOf(slot).viewer.mediaEl;
  if (capturing || !capturable(f) || !el) return;
  capturing = true;
  try {
    toast('截圖中…', 30000);
    const file = await captureFile(el, f);
    const url = await room.upload(file);
    session.addCapture(file, url, slot, f.id);
    if (pickPen) { pen.tool = 'pen'; syncPen(); }
    toast('已截圖，寫完切回「操作」就回到原本的畫面');
  } catch (err) { toast('截圖失敗：' + err.message, 6000); }
  capturing = false;
}
let lastCaptureAsk = Date.now();
let lastCanCap = false;

/* ---------- 同步 ---------- */
let lastPresenter;
function render(st) {
  S = st;
  setState(st);
  if (!$('menu').hidden) renderFiles($('menuFiles'));
  const f = currentFile(st);
  if (room) receiver.handle(st);
  const ask = st.control && st.control.capture;
  if (ask && ask.at > lastCaptureAsk) { lastCaptureAsk = ask.at; setTimeout(() => capture(ask.slot || 'current', false), 0); }
  const casting = !!(st.cast && st.cast.state === 'live');
  $('castVideo').hidden = !casting;
  if (!casting) $('soundBtn').hidden = true;
  $('idle').hidden = !!f || casting;
  dock.hidden = !f && !casting;
  if (!f && !casting && popKind) openPop(null);
  const split = !!(f && st.side);
  $('stage').classList.toggle('split', split);
  if (!split && focus !== 'current') setFocus('current');
  $('blackout').hidden = !(st.control && st.control.blackout);
  const canCap = capturable(fileAt(st, focus));
  if (canCap !== lastCanCap) { lastCanCap = canCap; renderDock(); }
  showShare(f || casting ? null : st.share);
  panes[0].render(st);
  panes[1].render(split ? st : { ...st, side: null });
  const who = st.meta && st.meta.presenter;
  const at = who ? who.at : 0;
  if (lastPresenter !== undefined && at && at !== lastPresenter) toast(`${who.name || '投影端'} 已連線`);
  lastPresenter = at;
}

/* ---------- 左上角選單：放映端自己就能上課 ---------- */
const insts = new Instruments($('instLayer'), {
  inkAt: (x, y) => {
    const hit = panes.find(p => !p.el.hidden && (r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)(p.viewer.sheet.getBoundingClientRect()));
    return (hit || paneOf(focus)).ink;
  },
  onChange: () => { if (!$('menu').hidden) renderMenu(); }
});
const widgets = new Widgets($('instLayer'), { onChange: () => { if (!$('menu').hidden) renderMenu(); } });
$('menuBtn').innerHTML = icon('menu', 28);
$('screenFile').accept = ACCEPT;
$('screenFile').addEventListener('change', e => { const list = [...e.target.files]; e.target.value = ''; closeMenu(); uploadFiles(list); });
const PAGES = [['board', '白板', null], ['grid', '方格紙', 'grid'], ['axes', '座標紙', 'axes']];
const SUBJECTS = [['graph', '數學繪圖', 'app:math'], ['cube', '立體圖形', 'app:solid'], ['table', '週期表', 'app:periodic'], ['atom', '物理模擬', 'app:physics'], ['globe', '地球儀', 'app:globe'], ['dice', '機率模擬', 'app:prob']];
const CLASS_TOOLS = [['timer', '計時器'], ['stopwatch', '碼表'], ['picker', '抽號'], ['groups', '分組'], ['score', '計分板']];
const INSTS = [['ruler', '直尺'], ['protractor', '量角器'], ['square45', '三角板 45°'], ['square30', '三角板 30°'], ['compass', '圓規']];
// 在安卓 App 裡才有：截整個螢幕、錄影、側邊按鈕
const app = inApp ? { isRecording: () => !!appState().recording, edgeEnabled: () => !!appState().edge } : null;
if (inApp) refreshApp();
function renderMenu() {
  const m = $('menu');
  const tile = (attrs, ic, label, on = false) => `<button type="button" ${attrs} aria-pressed="${on}">${icon(ic, 30)}<span>${label}</span></button>`;
  m.innerHTML = `
    <header class="menu-head"><span class="menu-brand">浪達投影</span><span class="menu-code">連線編號 <b>${code.slice(0, 3)} ${code.slice(3)}</b></span></header>
    <section><h3>檔案</h3>
      <button type="button" class="menu-upload" data-m="upload">${icon('upload', 24)}上傳這台裝置上的檔案</button>
      <ul class="menu-files" id="menuFiles"></ul>
    </section>
    <section><h3>新增頁面</h3><div class="grid">${PAGES.map(([ic, label, bg]) => tile(`data-page="${bg || ''}"`, ic, label)).join('')}</div></section>
    <section><h3>數學與自然</h3><div class="grid">${SUBJECTS.map(([ic, label, bg]) => tile(`data-page="${bg}"`, ic, label)).join('')}</div></section>
    <section><h3>課堂工具</h3><div class="grid">${CLASS_TOOLS.map(([k, label]) => tile(`data-widget="${k}"`, k, label, widgets.has(k))).join('')}</div></section>
    <section><h3>教具</h3><div class="grid">${INSTS.map(([k, label]) => tile(`data-inst="${k}"`, k, label, insts.has(k))).join('')}</div></section>
    ${app ? `<section><h3>這台大屏</h3><div class="grid">
      ${tile('data-app="shot"', 'snap', '截整個螢幕')}
      ${tile('data-app="rec"', app.isRecording() ? 'stop' : 'play', app.isRecording() ? '停止錄影' : '螢幕錄影', app.isRecording())}
      ${tile('data-app="edge"', 'menu', app.edgeEnabled() ? '側邊按鈕：已開' : '側邊按鈕', app.edgeEnabled())}
    </div></section>` : ''}
    <section><h3>這堂課</h3><div class="grid">
      ${tile('data-m="download"', 'download', '下載筆記')}
      ${tile('data-m="end"', 'end', '結束這堂課')}
      ${tile('data-m="fs"', 'fullscreen', '全螢幕')}
    </div></section>
    <a class="menu-set" href="settings.html">${icon('settings', 20)}設定</a>`;
  renderFiles($('menuFiles'));
}
function openMenu() {
  renderMenu();
  $('menu').hidden = false;
  $('menuBtn').setAttribute('aria-expanded', 'true');
  if (popKind) openPop(null);
}
function closeMenu() {
  $('menu').hidden = true;
  $('menuBtn').setAttribute('aria-expanded', 'false');
}
$('menuBtn').onclick = () => ($('menu').hidden ? openMenu() : closeMenu());
$('idleOpen').onclick = openMenu;
$('stage').addEventListener('pointerdown', () => { if (!$('menu').hidden) closeMenu(); });
$('menu').addEventListener('click', e => {
  if (e.target.closest('#menuFiles')) { fileListClick(e); if (e.target.closest('[data-open]')) closeMenu(); return; }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.m === 'upload') { $('screenFile').click(); return; }
  if (b.dataset.m === 'download') { closeMenu(); askDownload(); return; }
  if (b.dataset.m === 'end') { closeMenu(); endClass(); return; }
  if (b.dataset.m === 'fs') { closeMenu(); toggleFs(); return; }
  if ('page' in b.dataset) {
    closeMenu();
    const slot = S.side ? focus : 'current';
    const pg = b.dataset.page;
    if (pg.startsWith('app:')) session.addApp(pg.slice(4), APPS[pg.slice(4)], slot);
    else session.addBoard(slot, b.dataset.page || null);
    return;
  }
  if (b.dataset.inst) { insts.toggle(b.dataset.inst); closeMenu(); }
  if (b.dataset.widget) { widgets.toggle(b.dataset.widget); closeMenu(); }
  if (b.dataset.app && app) {
    closeMenu();
    appAction(b.dataset.app);
  }
});
/** App 截好整個螢幕（或從側邊按鈕截圖後打開 App）：變成一張圖片頁，拿起畫筆 */
window.loneduckOnCapture = async b64 => {
  try {
    const blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob();
    const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    const file = new File([blob], `螢幕截圖_${hm}.jpg`, { type: 'image/jpeg' });
    toast('截圖上傳中…', 30000);
    const url = await room.upload(file);
    session.addCapture(file, url, S.side ? focus : 'current', null);
    pen.tool = 'pen'; syncPen(); renderDock();
    toast('已加入截圖，可以直接寫');
  } catch (err) { toast('截圖加入失敗：' + err.message, 6000); }
};
window.toastFromApp = msg => toast(msg, 5000);
onAppEvent(async d => {
  if (d.event !== 'record') return;
  await refreshApp();
  toast(d.state === 'saved' ? `錄影已存到「影片／浪達投影」：${d.name}` : d.state === 'start' ? '開始錄影' : '錄影失敗：' + d.name, 6000);
  if (!$('menu').hidden) renderMenu();
});

/** App 的功能：第一次用之前先說明系統會跳出的警告 */
const APP_NOTE = {
  shot: ['截整個螢幕', 'Android 會跳出「開始錄製或投放」的提醒，這是系統規定的正常畫面。浪達投影只截你按下的那一張，截完就停止，不會在背景繼續錄。'],
  rec: ['螢幕錄影', 'Android 會跳出「開始錄製或投放」的提醒，這是系統規定的正常畫面。錄影期間通知列會一直顯示，按「停止錄影」就結束，影片只存在這台裝置的「影片／浪達投影」，不會上傳。'],
  edge: ['側邊按鈕', '這個按鈕用的是 Android 的「無障礙」權限，系統會警告這類權限可以看到螢幕內容。浪達投影只用它做兩件事：在螢幕邊放小按鈕、在你按「截圖寫筆記」時截一張圖；不讀取畫面上的文字，也不記錄你的操作。不想用了，隨時可以到「設定 › 無障礙」關掉。']
};
async function appAction(kind) {
  const seen = store.get('appNote', {});
  if (!seen[kind]) {
    const [title, body] = APP_NOTE[kind];
    if (!(await confirmBox(title, body))) return;
    store.set('appNote', { ...seen, [kind]: true });
  }
  if (kind === 'shot') call('captureScreen');
  if (kind === 'rec') call(app.isRecording() ? 'stopRecording' : 'startRecording');
  if (kind === 'edge') call('openAccessibility');
}
function confirmBox(title, body) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = '<form method="dialog"><h2></h2><p></p><div class="dlg-actions"><button value="cancel" class="ghost">取消</button><button value="ok" class="primary">我知道了，繼續</button></div></form>';
    d.querySelector('h2').textContent = title;
    d.querySelector('p').textContent = body;
    document.body.appendChild(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok'); d.remove(); }, { once: true });
    d.showModal();
  });
}
function toggleFs() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}

initLesson({ code, session, hooks: {
  getFocus: () => focus, setFocus,
  // 放映端結束：留在這一頁，回到待機畫面（有 QR code 就顯示）
  afterEnd: () => { closeMenu(); insts.clear(); }
} });

openRoom(code, render).then(r => {
  room = r;
  setRoom(r);
  room.onDisconnectRemove(`live/${session.cid}`);
  room.update({ 'meta/screen': { alias: alias || '', at: Date.now() } });
}).catch(err => toast('連線失敗：' + err.message, 6000));

renderDock();
