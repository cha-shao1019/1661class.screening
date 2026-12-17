// 兩端共用的課堂操作：寫入筆跡、擦除、復原、翻頁、白板頁、黑屏
import { uid } from './store.js';

export const pk = p => 'p' + p;

export function currentFile(st) {
  const c = st.current;
  const f = c && st.files && st.files[c.fileId];
  return f ? { id: c.fileId, ...f } : null;
}

export function strokesFor(st, fileId, page) {
  const o = st.strokes && st.strokes[fileId] && st.strokes[fileId][pk(page)];
  return o ? Object.values(o).filter(Boolean).sort((a, b) => a.ts - b.ts) : [];
}

export function fileList(st) {
  return Object.entries(st.files || {}).map(([id, f]) => ({ id, ...f })).sort((a, b) => (a.added || 0) - (b.added || 0));
}

export function makeSession(room, getState) {
  const mine = [];
  const here = () => {
    const st = getState();
    return { st, fileId: st.current && st.current.fileId, page: (st.current && st.current.page) || 0 };
  };
  return {
    commit(s) {
      const { fileId, page } = here();
      if (!fileId) return;
      const path = `strokes/${fileId}/${pk(page)}/${s.id}`;
      mine.push(path);
      room.update({ [path]: JSON.parse(JSON.stringify(s)) });
    },
    erase(ids) {
      const { fileId, page } = here();
      const u = {};
      for (const id of ids) u[`strokes/${fileId}/${pk(page)}/${id}`] = null;
      room.update(u);
    },
    undo() {
      const p = mine.pop();
      if (p) room.update({ [p]: null });
    },
    clear() {
      const { fileId, page } = here();
      if (fileId) room.update({ [`strokes/${fileId}/${pk(page)}`]: null });
    },
    go(delta) {
      const { st, fileId, page } = here();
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
      u['current/page'] = next;
      room.update(u);
    },
    open(fileId, page = 0) {
      room.update({ current: { fileId, page } });
    },
    addBoard() {
      const st = getState();
      const n = Object.values(st.files || {}).filter(f => f.kind === 'board').length + 1;
      const id = uid();
      room.update({
        [`files/${id}`]: { name: n > 1 ? `白板 ${n}` : '白板', kind: 'board', url: '', pages: 1, added: Date.now() },
        current: { fileId: id, page: 0 }
      });
    },
    toggleBlackout() {
      const st = getState();
      room.update({ 'control/blackout': !(st.control && st.control.blackout) });
    },
    media(m) {
      const { fileId } = here();
      if (fileId) room.update({ media: { ...m, fileId } });
    }
  };
}
