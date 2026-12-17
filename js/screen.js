import { openRoom, newCode, registerAlias } from './channel.js';
import { store, nowClass, classLabel, toast } from './store.js';
import { Viewer } from './viewer.js';
import { Ink } from './ink.js';
import { icon } from './icons.js';
import { toolOptions, enableLongPressTips } from './ui.js';
import { makeSession, currentFile, strokesFor } from './session.js';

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

const viewer = new Viewer($('stage'), {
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
  const t = TOOLS.find(x => x[1] === ink.tool) || TOOLS[0];
  dock.innerHTML = `
    <button type="button" class="main" data-act="toggle" aria-expanded="${!collapsed}" data-label="${collapsed ? '展開工具' : '收合'}" style="--c:${ink.color}">
      ${collapsed ? `${icon(t[0], 26)}${ink.tool && ink.tool !== 'eraser' ? '<span class="ring"></span>' : ''}` : icon('close', 26)}
    </button>
    <button type="button" data-act="more" data-label="更多" aria-pressed="${popKind === 'more'}">${icon('more', 26)}</button>
    <span class="sep"></span>
    <button type="button" data-act="next" data-label="下一頁">${icon('next', 28)}</button>
    <button type="button" data-act="prev" data-label="上一頁">${icon('prev', 28)}</button>
    <span class="sep"></span>
    <button type="button" data-act="undo" data-label="復原">${icon('undo', 26)}</button>
    ${TOOLS.slice().reverse().map(([ic, tool, label]) =>
      `<button type="button" data-tool="${tool || ''}" data-label="${label}" aria-pressed="${ink.tool === tool}">${icon(ic, 26)}</button>`).join('')}
  `;
  dock.querySelectorAll('[data-label]').forEach(b => { if (side === 'left') b.dataset.tip = 'left'; });
}

function openPop(kind) {
  popKind = kind;
  pop.innerHTML = '';
  if (!kind) { pop.hidden = true; renderDock(); return; }
  if (kind === 'opts') {
    const o = toolOptions(ink, () => renderDock());
    pop.appendChild(o);
  } else {
    const blk = !!(S.control && S.control.blackout);
    pop.innerHTML = `<div class="grid">
      <button type="button" data-m="board">${icon('board', 30)}白板頁</button>
      <button type="button" data-m="clear">${icon('trash', 30)}清除本頁</button>
      <button type="button" data-m="black" aria-pressed="${blk}">${icon('blackout', 30)}黑屏</button>
      <button type="button" data-m="fs">${icon('fullscreen', 30)}全螢幕</button>
      <button type="button" data-m="side">${icon('swap', 30)}換邊</button>
      <button type="button" data-m="pen" aria-pressed="${ink.penOnly}">${icon('stylus', 30)}只用筆寫</button>
    </div>`;
    pop.querySelectorAll('[data-m]').forEach(b => b.onclick = () => more(b.dataset.m));
  }
  pop.hidden = false;
  renderDock();
}

function more(m) {
  if (m === 'board') session.addBoard();
  if (m === 'clear') session.clear();
  if (m === 'black') session.toggleBlackout();
  if (m === 'fs') {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  }
  if (m === 'side') { side = side === 'right' ? 'left' : 'right'; store.set('dockSide', side); }
  if (m === 'pen') { ink.penOnly = !ink.penOnly; store.set('penOnly', ink.penOnly); }
  openPop(m === 'pen' || m === 'black' ? 'more' : null);
}

dock.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.act === 'toggle') { collapsed = !collapsed; store.set('dockCollapsed', collapsed); openPop(null); return; }
  if (b.dataset.act === 'more') { openPop(popKind === 'more' ? null : 'more'); return; }
  if (b.dataset.act === 'prev') { session.go(-1); return; }
  if (b.dataset.act === 'next') { session.go(1); return; }
  if (b.dataset.act === 'undo') { session.undo(); return; }
  if ('tool' in b.dataset) {
    const tool = b.dataset.tool || null;
    const same = ink.tool === tool;
    ink.setTool(tool);
    const hasOpts = tool === 'pen' || tool === 'hl';
    openPop(hasOpts && !(same && popKind === 'opts') ? 'opts' : null);
  }
});
$('stage').addEventListener('pointerdown', () => { if (popKind) openPop(null); });
enableLongPressTips(dock);

/* ---------- 同步 ---------- */
let lastPresenter;
function render(st) {
  S = st;
  const f = currentFile(st);
  $('idle').hidden = !!f;
  dock.hidden = !f;
  if (!f && popKind) openPop(null);
  $('blackout').hidden = !(st.control && st.control.blackout);
  viewer.show(f, (st.current && st.current.page) || 0).then(() => {
    if (f && st.media && st.media.fileId === f.id) viewer.syncMedia(st.media);
  });
  ink.setStrokes(f ? strokesFor(st, f.id, st.current.page || 0) : []);
  const who = st.meta && st.meta.presenter;
  const at = who ? who.at : 0;
  if (lastPresenter !== undefined && at && at !== lastPresenter) toast(`${who.name || '投影端'} 已連線`);
  lastPresenter = at;
}

openRoom(code, render).then(r => {
  room = r;
  room.update({ 'meta/screen': { alias: alias || '', at: Date.now() } });
}).catch(err => toast('連線失敗：' + err.message, 6000));

renderDock();
