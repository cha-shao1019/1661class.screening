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

export function fileList(st) {
  return Object.entries(st.files || {}).map(([id, f]) => ({ id, ...f })).sort((a, b) => (a.added || 0) - (b.added || 0));
}

/** 別台裝置正在寫、還沒放開的筆跡 */
export function liveFor(st, fileId, page, myCid) {
  return Object.entries(st.live || {})
    .filter(([k, v]) => k !== myCid && v && v.fileId === fileId && v.page === page && v.s)
    .map(([, v]) => v.s);
}

export function makeSession(room, getState) {
  const mine = [];
  const cid = uid();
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
      mine.push(path);
      room.update({ [path]: JSON.parse(JSON.stringify(s)), [`live/${cid}`]: null });
    },
    erase(ids, slot = 'current') {
      const { fileId, page } = here(slot);
      const u = {};
      for (const id of ids) u[`strokes/${fileId}/${pk(page)}/${id}`] = null;
      room.update(u);
    },
    undo() {
      const p = mine.pop();
      if (p) room.update({ [p]: null });
    },
    clear(slot = 'current') {
      const { fileId, page } = here(slot);
      if (fileId) room.update({ [`strokes/${fileId}/${pk(page)}`]: null });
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
      room.update(u);
    },
    open(fileId, page = 0, slot = 'current') {
      const st = getState();
      const other = slot === 'current' ? 'side' : 'current';
      const u = { [slot]: { fileId, page } };
      // 同一份檔案不放兩邊：和另一邊對調
      if (st[other] && st[other].fileId === fileId) u[other] = st[slot] || null;
      room.update(u);
    },
    addBoard(slot = 'current') {
      const st = getState();
      const n = Object.values(st.files || {}).filter(f => f.kind === 'board').length + 1;
      const id = uid();
      room.update({
        [`files/${id}`]: { name: n > 1 ? `白板 ${n}` : '白板', kind: 'board', url: '', pages: 1, added: Date.now() },
        [slot]: { fileId: id, page: 0 }
      });
    },
    /** 開或關並排。打開時，右邊放清單裡下一份檔案；沒有其他檔案就放一張白板 */
    toggleSplit() {
      const st = getState();
      if (st.side) { room.update({ side: null }); return false; }
      if (!st.current) return false;
      const other = fileList(st).find(f => f.id !== st.current.fileId);
      if (other) room.update({ side: { fileId: other.id, page: 0 } });
      else self.addBoard('side');
      return true;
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
