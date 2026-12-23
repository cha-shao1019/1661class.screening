// 兩端共用的課堂操作：寫入筆跡、擦除、復原、翻頁、白板頁、黑屏、並排
// 畫面有兩個位置（slot）：'current' 是主畫面，'side' 是並排時的右邊。
import { uid } from './store.js';

export const pk = p => 'p' + p;

export function fileAt(st, slot = 'current') {
  const c = st[slot];
  const f = c && st.files && st.files[c.fileId];
  return f ? { id: c.fileId, ...f } : null;
}
export const currentFile = st => fileAt(st, 'current');

export function strokesFor(st, fileId, page) {
  const o = st.strokes && st.strokes[fileId] && st.strokes[fileId][pk(page)];
  return o ? Object.values(o).filter(Boolean).sort((a, b) => a.ts - b.ts) : [];
}

// 房間裡的資料別台也寫得進來：編號、名稱、網址都先檢查過才用
const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const SAFE_URL = /^(rtdb:[A-Za-z0-9_]{1,60}|https:\/\/[^\s"'<>]{1,2000}|blob:[^\s"'<>]{1,300}|)$/;
export function fileList(st) {
  return Object.entries(st.files || {})
    .filter(([id, f]) => SAFE_ID.test(id) && f && typeof f === 'object')
    .map(([id, f]) => ({ ...f, id, name: String(f.name || '檔案').slice(0, 120), url: SAFE_URL.test(String(f.url || '')) ? f.url || '' : '' }))
    .sort((a, b) => (a.added || 0) - (b.added || 0));
}

/** 別台裝置正在寫、還沒放開的筆跡 */
export function liveFor(st, fileId, page, myCid) {
  return Object.entries(st.live || {})
    .filter(([k, v]) => k !== myCid && v && v.fileId === fileId && v.page === page && v.s)
    .map(([, v]) => v.s);
}

export function makeSession(room, getState) {
  // 這台裝置做過的動作，用來復原與重做。每筆是 { items: [{ path, s }], add: true/false }
  const past = [], future = [];
  const cid = uid();
  const apply = (items, add) => {
    const u = {};
    for (const { path, s } of items) u[path] = add ? s : null;
    room.update(u);
  };
  const record = a => { past.push(a); if (past.length > 200) past.shift(); future.length = 0; };
  const here = slot => {
    const st = getState();
    const c = st[slot] || {};
    return { st, fileId: c.fileId, page: c.page || 0 };
  };
  const self = {
    room,
    cid,
    live(s, slot = 'current') {
      if (!s) { room.update({ [`live/${cid}`]: null }); return; }
      const { fileId, page } = here(slot);
      if (!fileId) return;
      room.update({ [`live/${cid}`]: { fileId, page, s: JSON.parse(JSON.stringify(s)) } });
    },
    commit(s, slot = 'current') {
      const { fileId, page } = here(slot);
      if (!fileId) return;
      const path = `strokes/${fileId}/${pk(page)}/${s.id}`;
      const clean = JSON.parse(JSON.stringify(s));
      record({ items: [{ path, s: clean }], add: true });
      room.update({ [path]: clean, [`live/${cid}`]: null });
    },
    erase(ids, slot = 'current') {
      const { st, fileId, page } = here(slot);
      const byId = (st.strokes && st.strokes[fileId] && st.strokes[fileId][pk(page)]) || {};
      const items = ids.filter(id => byId[id]).map(id => ({ path: `strokes/${fileId}/${pk(page)}/${id}`, s: byId[id] }));
      if (!items.length) return;
      record({ items, add: false });
      apply(items, false);
    },
    clear(slot = 'current') {
      const { st, fileId, page } = here(slot);
      if (!fileId) return;
      const byId = (st.strokes && st.strokes[fileId] && st.strokes[fileId][pk(page)]) || {};
      const items = Object.entries(byId).filter(([, v]) => v).map(([id, v]) => ({ path: `strokes/${fileId}/${pk(page)}/${id}`, s: v }));
      if (!items.length) return;
      record({ items, add: false });
      apply(items, false);
    },
    undo() {
      const a = past.pop();
      if (!a) return false;
      future.push(a);
      apply(a.items, !a.add);
      return true;
    },
    redo() {
      const a = future.pop();
      if (!a) return false;
      past.push(a);
      apply(a.items, a.add);
      return true;
    },
    /** 縮放、捲動的位置，兩邊同步 */
    view(v, slot = 'current') {
      room.update({ [`view/${slot}`]: v ? { z: +v.z.toFixed(4), x: +v.x.toFixed(4), y: +v.y.toFixed(4) } : null });
    },
    go(delta, slot = 'current') {
      const { st, fileId, page } = here(slot);
      const f = fileId && st.files && st.files[fileId];
      if (!f) return;
      const pages = f.pages || 1;
      const next = page + delta;
      if (next < 0) return;
      const u = {};
      if (next >= pages) {
        if (f.kind !== 'board') return;
        u[`files/${fileId}/pages`] = next + 1;
      }
      u[`${slot}/page`] = next;
      u[`view/${slot}`] = null;
      room.update(u);
    },
    open(fileId, page = 0, slot = 'current') {
      const st = getState();
      const other = slot === 'current' ? 'side' : 'current';
      const u = { [slot]: { fileId, page }, [`view/${slot}`]: null };
      // 同一份檔案不放兩邊：和另一邊對調
      if (st[other] && st[other].fileId === fileId) u[other] = st[slot] || null;
      room.update(u);
    },
    /** bg：'grid' 方格紙、'axes' 座標紙，不給就是白紙 */
    addBoard(slot = 'current', bg = null) {
      const st = getState();
      const base = bg === 'grid' ? '方格紙' : bg === 'axes' ? '座標紙' : '白板';
      const n = Object.values(st.files || {}).filter(f => f.kind === 'board' && (f.bg || null) === bg).length + 1;
      const id = uid();
      room.update({
        [`files/${id}`]: { name: n > 1 ? `${base} ${n}` : base, kind: 'board', url: '', pages: 1, added: Date.now(), ...(bg ? { bg } : {}) },
        [slot]: { fileId: id, page: 0 },
        [`view/${slot}`]: null
      });
    },
    /** 新增一頁會動的頁面（立體圖形、數學繪圖、各科工具）；def 來自 apps.js */
    addApp(kind, def, slot = 'current', state = def.initial()) {
      const st = getState();
      const n = Object.values(st.files || {}).filter(f => f.kind === kind).length + 1;
      const id = uid();
      room.update({
        [`files/${id}`]: { name: n > 1 ? `${def.label} ${n}` : def.label, kind, url: '', pages: 1, added: Date.now(), [def.field]: state },
        [slot]: { fileId: id, page: 0 },
        [`view/${slot}`]: null
      });
    },
    /** 開或關並排。打開時，右邊放清單裡下一份檔案；沒有其他檔案就放一張白板 */
    toggleSplit() {
      const st = getState();
      if (st.side) { room.update({ side: null, 'view/side': null }); return false; }
      if (!st.current) return false;
      const other = fileList(st).find(f => f.id !== st.current.fileId);
      if (other) room.update({ side: { fileId: other.id, page: 0 } });
      else self.addBoard('side');
      return true;
    },
    /** 分享螢幕時截圖：把截圖當成一張圖片頁放上去，畫面先停在這張 */
    addSnapshot(file, url) {
      const id = uid();
      room.update({
        [`files/${id}`]: { name: file.name, kind: 'image', url, size: file.size, pages: 1, added: Date.now() },
        current: { fileId: id, page: 0 },
        'view/current': null,
        'cast/state': 'paused'
      });
    },
    /** 截下 HTML／影片：變成一張圖片頁放在原本那一邊，記住從哪個檔案來，切回「操作」就回去 */
    addCapture(file, url, slot, fromId) {
      const id = uid();
      room.update({
        [`files/${id}`]: { name: file.name, kind: 'image', url, size: file.size, pages: 1, added: Date.now(), from: fromId },
        [slot]: { fileId: id, page: 0 },
        [`view/${slot}`]: null
      });
    },
    /** 截圖頁寫完，回到原本的動畫或影片 */
    backFromCapture(slot) {
      const st = getState();
      const f = fileAt(st, slot);
      if (!f || !f.from || !(st.files && st.files[f.from])) return false;
      room.update({ [slot]: { fileId: f.from, page: 0 }, [`view/${slot}`]: null });
      return true;
    },
    /** 遙控器那邊按截圖：請放映端截（大屏上的才是大家看到的畫面） */
    askCapture(slot) {
      room.update({ 'control/capture': { slot, at: Date.now() } });
    },
    resumeCast() {
      room.update({ 'cast/state': 'live' });
    },
    toggleBlackout() {
      const st = getState();
      room.update({ 'control/blackout': !(st.control && st.control.blackout) });
    },
    media(m, fileId) {
      if (fileId) room.update({ media: { ...m, fileId } });
    }
  };
  return self;
}
