// 批註層：筆跡座標以「檔案頁面」為基準（0–1），所以畫面縮放、換裝置都會黏在同一個位置。
import { uid } from './store.js';

export function drawStroke(ctx, s, w, h) {
  const p = s.pts;
  if (!p || p.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color;
  ctx.globalAlpha = s.tool === 'hl' ? 0.35 : 1;
  ctx.lineWidth = Math.max(1, s.size * w / 1000);
  if (s.dash) ctx.setLineDash([ctx.lineWidth * 2.2, ctx.lineWidth * 1.8]);
  const X = i => p[i] * w, Y = i => p[i + 1] * h;
  ctx.beginPath();
  ctx.moveTo(X(0), Y(0));
  if (p.length === 2) ctx.lineTo(X(0) + 0.1, Y(0));
  for (let i = 2; i < p.length - 2; i += 2) {
    ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2);
  }
  if (p.length > 2) ctx.lineTo(X(p.length - 2), Y(p.length - 2));
  ctx.stroke();
  ctx.restore();
}

export class Ink {
  constructor(host, { onCommit, onErase, onPen, onLive } = {}) {
    this.base = this.#canvas('ink');
    this.live = this.#canvas('ink ink-live');
    host.append(this.base, this.live);
    Object.assign(this, { onCommit, onErase, onPen, onLive });
    this.strokes = [];
    this.remote = [];
    this.hidden = new Set();
    this.color = '#F2994A';
    this.size = 5;
    this.penOnly = false;
    this.w = this.h = 1;
    this.d = 1;
    this.setTool(null);
    this.live.addEventListener('pointerdown', e => this.#down(e));
    this.live.addEventListener('pointermove', e => this.#move(e));
    this.live.addEventListener('pointerup', e => this.#up(e));
    this.live.addEventListener('pointercancel', e => this.#up(e));
  }

  #canvas(cls) { const c = document.createElement('canvas'); c.className = cls; return c; }

  setTool(t) {
    this.tool = t;
    this.live.style.pointerEvents = t ? 'auto' : 'none';
    this.live.style.cursor = t === 'eraser' ? 'cell' : 'crosshair';
  }

  resize(w, h) {
    this.d = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [this.base, this.live]) {
      c.width = Math.max(1, Math.round(w * this.d));
      c.height = Math.max(1, Math.round(h * this.d));
    }
    this.w = w; this.h = h;
    this.redraw();
  }

  /** list：已完成的筆跡；remote：別台裝置正在寫、還沒放開的筆跡 */
  setStrokes(list, remote = []) {
    this.strokes = list;
    this.remote = remote;
    this.hidden.clear();
    this.redraw();
  }

  redraw() {
    const ctx = this.base.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.setTransform(this.d, 0, 0, this.d, 0, 0);
    for (const s of this.strokes) if (!this.hidden.has(s.id)) drawStroke(ctx, s, this.w, this.h);
    for (const s of this.remote) drawStroke(ctx, s, this.w, this.h);
  }

  #pt(ev) {
    const r = this.live.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
    return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
  }

  #down(e) {
    if (!this.tool || e.button > 0) return;
    if (e.pointerType === 'pen' && !this.sawPen) { this.sawPen = true; this.onPen && this.onPen(); }
    if (this.penOnly && e.pointerType === 'touch') return;
    e.preventDefault();
    try { this.live.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    this.cur = {
      id: uid(), tool: this.tool, color: this.color, ts: Date.now(),
      size: this.tool === 'hl' ? this.size * 3.5 : this.size,
      dash: this.tool === 'pen' && this.dash ? true : undefined,
      pts: []
    };
    this.erased = new Set();
    this.#add(e);
  }

  #move(e) {
    if (!this.cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) this.#add(ev);
  }

  #add(ev) {
    const [x, y] = this.#pt(ev);
    if (this.cur.tool === 'eraser') { this.#erase(x, y); return; }
    const p = this.cur.pts;
    const n = p.length;
    if (n >= 2 && Math.abs(p[n - 2] - x) * this.w < 1.2 && Math.abs(p[n - 1] - y) * this.h < 1.2) return;
    p.push(x, y);
    const ctx = this.live.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
    ctx.setTransform(this.d, 0, 0, this.d, 0, 0);
    drawStroke(ctx, this.cur, this.w, this.h);
    // 寫的過程中，大約每 50 毫秒把目前這一筆送出去，另一台就能跟著畫
    const now = performance.now();
    if (this.onLive && now - (this.lastLive || 0) > 50) {
      this.lastLive = now;
      clearTimeout(this.liveTimer);
      this.onLive(this.cur);
    } else if (this.onLive) {
      clearTimeout(this.liveTimer);
      const cur = this.cur;
      this.liveTimer = setTimeout(() => { if (this.cur === cur) { this.lastLive = performance.now(); this.onLive(cur); } }, 50);
    }
  }

  #erase(x, y) {
    const r = 14 / this.w;
    for (const s of this.strokes) {
      if (this.hidden.has(s.id)) continue;
      const p = s.pts;
      const tol = r + (s.size / 1000) / 2;
      for (let i = 0; i < p.length; i += 2) {
        const dx = p[i] - x, dy = (p[i + 1] - y) * this.h / this.w;
        if (dx * dx + dy * dy < tol * tol) { this.hidden.add(s.id); this.erased.add(s.id); this.redraw(); break; }
      }
    }
  }

  #up() {
    const s = this.cur;
    this.cur = null;
    if (!s) return;
    const ctx = this.live.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
    if (s.tool === 'eraser') {
      if (this.erased.size && this.onErase) this.onErase([...this.erased]);
      return;
    }
    clearTimeout(this.liveTimer);
    if (s.pts.length < 2) { this.onLive && this.onLive(null); return; }
    this.strokes = [...this.strokes, s];
    this.redraw();
    this.onCommit && this.onCommit(s);
  }
}
