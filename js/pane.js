// 一個畫面位置：檔案顯示 + 批註層。並排時會有兩個。
import { Viewer } from './viewer.js';
import { Ink } from './ink.js';
import { fileAt, strokesFor, liveFor } from './session.js';

export class Pane {
  constructor(host, slot, { session, muted = false, onFocus, onPen }) {
    this.slot = slot;
    this.el = document.createElement('div');
    this.el.className = 'pane pane-' + slot;
    host.appendChild(this.el);
    this.viewer = new Viewer(this.el, {
      muted,
      onLayout: (w, h) => this.ink.resize(w, h),
      onPages: n => { const f = this.file; if (f && f.pages !== n) session.room.update({ [`files/${f.id}/pages`]: n }); },
      onMedia: m => session.media(m, this.file && this.file.id)
    });
    this.ink = new Ink(this.viewer.sheet, {
      onCommit: s => session.commit(s, slot),
      onErase: ids => session.erase(ids, slot),
      onLive: st => session.live(st, slot),
      onPen
    });
    this.session = session;
    this.el.addEventListener('pointerdown', () => onFocus && onFocus(slot), true);
  }

  /** 讓兩個畫面用同一組筆的設定 */
  setPen(pen) {
    Object.assign(this.ink, { color: pen.color, size: pen.size, dash: pen.dash, penOnly: pen.penOnly });
    this.ink.setTool(pen.tool);
  }

  render(st) {
    const f = fileAt(st, this.slot);
    const page = (st[this.slot] && st[this.slot].page) || 0;
    this.file = f;
    this.el.hidden = !f;
    this.viewer.show(f, page).then(() => {
      if (f && st.media && st.media.fileId === f.id) this.viewer.syncMedia(st.media);
    });
    this.ink.setStrokes(f ? strokesFor(st, f.id, page) : [], f ? liveFor(st, f.id, page, this.session.cid) : []);
  }
}
