// 一個畫面位置：檔案顯示 + 批註層 + 縮放捲動手勢。並排時會有兩個。
import { Viewer } from './viewer.js';
import { Ink } from './ink.js';
import { APPS } from './apps.js';
import { fileAt, strokesFor, liveFor } from './session.js';

export class Pane {
  constructor(host, slot, { session, muted = false, onFocus, onPen, onTap }) {
    this.slot = slot;
    this.session = session;
    this.onTap = onTap;
    this.el = document.createElement('div');
    this.el.className = 'pane pane-' + slot;
    host.appendChild(this.el);
    this.viewer = new Viewer(this.el, {
      muted,
      onLayout: (w, h) => this.ink.resize(w, h),
      onPages: n => { const f = this.file; if (f && f.pages !== n) session.room.update({ [`files/${f.id}/pages`]: n }); },
      onMedia: m => session.media(m, this.file && this.file.id),
      onApp: (id, field, s) => session.room.update({ [`files/${id}/${field}`]: s })
    });
    this.ink = new Ink(this.viewer.sheet, {
      onCommit: s => session.commit(s, slot),
      onErase: ids => session.erase(ids, slot),
      onLive: s => session.live(s, slot),
      onPen
    });
    this.ptrs = new Map();
    this.el.addEventListener('pointerdown', e => { onFocus && onFocus(slot); this.#down(e); }, true);
    window.addEventListener('pointermove', e => this.#move(e), true);
    window.addEventListener('pointerup', e => this.#up(e), true);
    window.addEventListener('pointercancel', e => this.#up(e), true);
    this.el.addEventListener('wheel', e => this.#wheel(e), { passive: false });
  }

  /** 讓兩個畫面用同一組筆的設定 */
  setPen(pen) {
    Object.assign(this.ink, { color: pen.color, size: pen.size, dash: pen.dash, penOnly: pen.penOnly, alpha: pen.alpha, hlAlpha: pen.hlAlpha });
    this.ink.setTool(pen.tool);
  }

  render(st) {
    const f = fileAt(st, this.slot);
    const page = (st[this.slot] && st[this.slot].page) || 0;
    this.file = f;
    this.el.hidden = !f;
    // 自己正在拖的時候，不理會同步回來的位置，免得跳動
    const v = (st.view && st.view[this.slot]) || null;
    const vj = JSON.stringify(v);
    if (!this.g && vj !== this.lastView) { this.lastView = vj; this.viewer.view = v; this.viewer.layout(); }
    this.viewer.show(f, page).then(() => {
      if (f && st.media && st.media.fileId === f.id) this.viewer.syncMedia(st.media);
    });
    this.ink.setStrokes(f ? strokesFor(st, f.id, page) : [], f ? liveFor(st, f.id, page, this.session.cid) : []);
  }

  /** 翻頁鍵：檔案比畫面長時先捲動，捲到底才翻頁。有捲動就回傳 true */
  step(dir) {
    const v = this.viewer.step(dir);
    if (!v) return false;
    this.#send(v, true);
    return true;
  }

  /** 回到整頁顯示 */
  fitPage() {
    if (!this.viewer.eff) return;
    this.viewer.setView({ page: true });
    this.#send(this.viewer.eff, true);
  }

  /* ---------- 手勢：兩指縮放與移動；操作模式或「只用筆寫」時單指拖曳捲動；兩指、三指點一下 ---------- */
  #canPan(e) {
    if (!this.ink.tool) return true;
    return e.pointerType === 'touch' && this.ink.penOnly;
  }

  #down(e) {
    // 立體圖形在「操作」時用手指轉，不拿來捲動
    if (this.file && APPS[this.file.kind] && !this.ink.tool) return;
    const track = e.pointerType === 'touch' || !this.ink.tool;
    if (!track) return;
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    const n = this.ptrs.size;
    if (n === 1) this.tap = { t0: performance.now(), max: 1, moved: false };
    else if (this.tap) this.tap.max = Math.max(this.tap.max, n);
    if (n >= 2) {
      if (this.ink.holding || this.ink.activeType === 'pen') return;
      this.ink.cancel();
      this.ink.suspended = true;
      this.#startMulti();
    } else {
      this.g = null;
      this.single = this.#canPan(e) ? e.pointerId : null;
    }
  }

  #local(x, y) {
    const r = this.el.getBoundingClientRect();
    return [x - r.left, y - r.top];
  }

  #startMulti() {
    if (!this.viewer.eff) return;
    const [a, b] = [...this.ptrs.values()];
    const c = this.#local((a.x + b.x) / 2, (a.y + b.y) / 2);
    this.g = { kind: 'multi', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: this.viewer.eff.z, D: this.viewer.docAt(c[0], c[1]) };
  }

  #move(e) {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (this.tap && Math.hypot(p.x - p.x0, p.y - p.y0) > 10) this.tap.moved = true;
    if (!this.viewer.eff || this.viewer.sheet.hidden) return;
    if (this.g && this.g.kind === 'multi' && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const c = this.#local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const z = this.g.z0 * Math.hypot(a.x - b.x, a.y - b.y) / this.g.d0;
      this.#apply(this.viewer.viewAt(this.g.D, c[0], c[1], z));
      return;
    }
    if (this.ptrs.size === 1 && this.single === e.pointerId) {
      if (!this.g) {
        if (Math.hypot(p.x - p.x0, p.y - p.y0) < 6) return;
        const s = this.#local(p.x0, p.y0);
        this.g = { kind: 'pan', z0: this.viewer.eff.z, D: this.viewer.docAt(s[0], s[1]) };
      }
      const c = this.#local(p.x, p.y);
      this.#apply(this.viewer.viewAt(this.g.D, c[0], c[1], this.g.z0));
    }
  }

  #up(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size === 0) {
      this.ink.suspended = false;
      const t = this.tap;
      if (t && !t.moved && t.max >= 2 && performance.now() - t.t0 < 350 && this.onTap) this.onTap(t.max);
      this.tap = null;
      if (this.g) { this.g = null; this.#send(this.viewer.eff, true); }
      this.single = null;
      return;
    }
    // 還有手指在螢幕上：用剩下的手指重新開始
    if (this.ptrs.size >= 2) this.#startMulti();
    else { this.g = null; this.single = null; }
  }

  #wheel(e) {
    const v = this.viewer;
    if (!v.eff || v.sheet.hidden) return;
    const c = this.#local(e.clientX, e.clientY);
    if (e.ctrlKey) {
      e.preventDefault();
      this.#apply(v.viewAt(v.docAt(c[0], c[1]), c[0], c[1], v.eff.z * Math.exp(-e.deltaY * 0.01)));
    } else if (v.h > v.ph + 1 || v.w > v.pw + 1) {
      e.preventDefault();
      this.#apply({ z: v.eff.z, x: v.eff.x + e.deltaX / v.w, y: v.eff.y + e.deltaY / v.h });
    }
  }

  #apply(view) {
    this.viewer.setView(view);
    this.#send(this.viewer.eff);
  }

  #send(v, now) {
    if (!v) return;
    this.lastView = JSON.stringify({ z: +v.z.toFixed(4), x: +v.x.toFixed(4), y: +v.y.toFixed(4) });
    clearTimeout(this.st);
    const go = () => { this.lastSent = performance.now(); this.session.view(v, this.slot); };
    if (now || performance.now() - (this.lastSent || 0) > 80) go();
    else this.st = setTimeout(go, 80);
  }
}
