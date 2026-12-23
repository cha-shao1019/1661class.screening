// 批註層：筆跡座標以「檔案頁面」為基準（0–1），所以畫面縮放、換裝置都會黏在同一個位置。
import { uid } from './store.js';

export function drawStroke(ctx, s, w, h) {
  const p = s.pts;
  if (!p || p.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color;
  ctx.globalAlpha = s.alpha != null ? s.alpha : (s.tool === 'hl' ? 0.35 : 1);
  ctx.lineWidth = Math.max(1, s.size * w / 1000);
  if (s.dash) ctx.setLineDash([ctx.lineWidth * 2.2, ctx.lineWidth * 1.8]);
  const X = i => p[i] * w, Y = i => p[i + 1] * h;
  ctx.beginPath();
  ctx.moveTo(X(0), Y(0));
  if (p.length === 2) ctx.lineTo(X(0) + 0.1, Y(0));
  if (s.exact) {
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(X(i), Y(i));
  } else {
    for (let i = 2; i < p.length - 2; i += 2) {
      ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2);
    }
    if (p.length > 2) ctx.lineTo(X(p.length - 2), Y(p.length - 2));
  }
  ctx.stroke();
  ctx.restore();
}

/* ---------- 形狀辨識：畫完停住不放，就變成直線、圓、方形或三角形 ---------- */
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  if (!L) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1];
  let dmax = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], a, b); if (d > dmax) { dmax = d; idx = i; } }
  if (dmax <= eps) return [a, b];
  return simplify(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplify(pts.slice(idx), eps));
}
const CIRCLE = Array.from({ length: 49 }, (_, i) => {
  const t = (i / 48) * Math.PI * 2;
  return [0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t)];
});

/** P：畫素座標的點。回傳 { unit, A, B } 或 null。unit 是以 A→B 為範圍的 0–1 座標 */
export function recognize(P) {
  if (P.length < 4) return null;
  let L = 0;
  for (let i = 1; i < P.length; i++) L += dist(P[i - 1], P[i]);
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const bw = maxX - minX, bh = maxY - minY, diag = Math.hypot(bw, bh);
  if (diag < 24) return null;
  const start = P[0], end = P[P.length - 1];
  if (dist(start, end) / L > 0.9) return { kind: 'line', unit: [[0, 0], [1, 1]], A: start, B: end };
  if (dist(start, end) > 0.3 * diag) return null;

  // 最靠近筆尖的角跟著筆走，對角固定（另一隻手的手指可以拉它）
  const corners = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
  const bi = corners.reduce((best, c, i) => (dist(c, end) < dist(corners[best], end) ? i : best), 0);
  const B = corners[bi], A = corners[(bi + 2) % 4];
  const toUnit = v => [(v[0] - A[0]) / ((B[0] - A[0]) || 1), (v[1] - A[1]) / ((B[1] - A[1]) || 1)];

  const ring = simplify(P.concat([P[0]]), diag * 0.1);
  if (ring.length - 1 === 3) {
    const tri = ring.slice(0, 3).map(toUnit);
    return { kind: 'triangle', unit: tri.concat([tri[0]]), A, B };
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = bw / 2 || 1, ry = bh / 2 || 1;
  let eErr = 0, rErr = 0;
  for (const p of P) {
    eErr += Math.abs(Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry) - 1);
    rErr += Math.min(p[0] - minX, maxX - p[0], p[1] - minY, maxY - p[1]) / Math.min(rx, ry);
  }
  eErr /= P.length; rErr /= P.length;
  if (Math.min(eErr, rErr) > 0.3) return null;
  if (rErr < eErr) return { kind: 'rect', unit: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([u, v]) => toUnit([minX + u * bw, minY + v * bh])), A, B };
  return { kind: 'ellipse', unit: CIRCLE.map(([u, v]) => toUnit([minX + u * bw, minY + v * bh])), A, B };
}

export class Ink {
  /** 教具（直尺、三角板…）：筆從邊緣旁邊下筆就沿著那條邊畫直線。{ begin(x, y) → 邊或 null, map(邊, x, y) → [x, y] }，座標是螢幕座標 */
  static guide = null;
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
    this.alpha = 1;
    this.hlAlpha = 0.35;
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
    this.d = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(w, h, 1));
    for (const c of [this.base, this.live]) {
      c.width = Math.max(1, Math.round(w * this.d));
      c.height = Math.max(1, Math.round(h * this.d));
    }
    this.w = w; this.h = h;
    this.redraw();
    if (this.cur) this.#drawLive();
  }

  /** list：已完成的筆跡；remote：別台裝置正在寫、還沒放開的筆跡 */
  setStrokes(list, remote = []) {
    this.strokes = list;
    this.remote = remote;
    if (!this.cur) this.hidden.clear();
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

  /** 正在寫的那一筆是哪一種輸入（pen / touch / mouse），沒有在寫回傳 null */
  get activeType() { return this.cur ? this.curType : null; }
  /** 停住變成形狀後、還沒放開 */
  get holding() { return !!this.held; }

  /** 放棄正在寫的這一筆（例如第二根手指放上來，改成縮放） */
  cancel() {
    if (!this.cur) return;
    const sent = !!this.lastLive;
    this.cur = null;
    this.held = null;
    clearTimeout(this.holdTimer);
    clearTimeout(this.liveTimer);
    this.#clearLive();
    if (this.hidden.size) { this.hidden.clear(); this.redraw(); }
    if (sent && this.onLive) this.onLive(null);
  }

  #clearLive() {
    const ctx = this.live.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
  }

  #drawLive() {
    this.#clearLive();
    const ctx = this.live.getContext('2d');
    ctx.setTransform(this.d, 0, 0, this.d, 0, 0);
    drawStroke(ctx, this.cur, this.w, this.h);
  }

  #sendLive() {
    // 寫的過程中，大約每 50 毫秒把目前這一筆送出去，另一台就能跟著畫
    if (!this.onLive) return;
    const now = performance.now();
    clearTimeout(this.liveTimer);
    if (now - (this.lastLive || 0) > 50) { this.lastLive = now; this.onLive(this.cur); return; }
    const cur = this.cur;
    this.liveTimer = setTimeout(() => { if (this.cur === cur) { this.lastLive = performance.now(); this.onLive(cur); } }, 50);
  }

  #client(ev) {
    return this.snap ? Ink.guide.map(this.snap, ev.clientX, ev.clientY) : [ev.clientX, ev.clientY];
  }

  #norm(ev) {
    const r = this.live.getBoundingClientRect();
    const [cx, cy] = this.#client(ev);
    const x = Math.min(1, Math.max(0, (cx - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (cy - r.top) / r.height));
    return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
  }

  #px(ev) {
    const r = this.live.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * this.w, (ev.clientY - r.top) / r.height * this.h];
  }

  #down(e) {
    // 多指手勢進行中（縮放、兩指點一下），手指不寫字
    if (!this.tool || e.button > 0 || this.suspended) return;
    if (this.cur) {
      // 已經在寫：形狀停住時，另一隻手的手指可以拉另一個角
      if (this.held && this.held.anchorId == null && e.pointerId !== this.ptr) {
        this.held.anchorId = e.pointerId;
        this.held.f0 = this.#px(e);
        this.held.A0 = this.held.A.slice();
        try { this.live.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
      }
      return;
    }
    if (e.pointerType === 'pen' && !this.sawPen) { this.sawPen = true; this.onPen && this.onPen(); }
    if (this.penOnly && e.pointerType === 'touch') return;
    e.preventDefault();
    try { this.live.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    this.ptr = e.pointerId;
    this.curType = e.pointerType;
    this.lastLive = 0;
    this.held = null;
    this.cur = {
      id: uid(), tool: this.tool, color: this.color, ts: Date.now(),
      size: this.tool === 'hl' ? this.size * 3.5 : this.size,
      pts: []
    };
    if (this.tool === 'pen' && this.dash) this.cur.dash = true;
    if (this.tool === 'pen' || this.tool === 'hl') this.cur.alpha = this.tool === 'hl' ? this.hlAlpha : this.alpha;
    this.snap = (this.tool === 'pen' || this.tool === 'hl') && Ink.guide ? Ink.guide.begin(e.clientX, e.clientY) : null;
    if (this.snap) this.cur.exact = true;
    this.erased = new Set();
    this.holdRef = null;
    this.#add(e);
  }

  #move(e) {
    if (!this.cur) return;
    if (this.held) {
      // 跟著手指移動的「距離」拉伸，不會一放上去就跳位
      const h = this.held, q = this.#px(e);
      if (e.pointerId === this.ptr) h.B = [h.B0[0] + q[0] - h.p0[0], h.B0[1] + q[1] - h.p0[1]];
      else if (e.pointerId === h.anchorId) h.A = [h.A0[0] + q[0] - h.f0[0], h.A0[1] + q[1] - h.f0[1]];
      else return;
      this.#buildShape();
      return;
    }
    if (e.pointerId !== this.ptr) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) this.#add(ev);
  }

  #add(ev) {
    const [x, y] = this.#norm(ev);
    if (this.cur.tool === 'eraser') { this.#erase(x, y); return; }
    const p = this.cur.pts;
    const n = p.length;
    // 貼著教具畫：只留起點和現在這一點，永遠是直線
    if (this.snap) { if (n >= 4) p.length = 2; p.push(x, y); this.#drawLive(); this.#sendLive(); return; }
    if (n >= 2 && Math.abs(p[n - 2] - x) * this.w < 1.2 && Math.abs(p[n - 1] - y) * this.h < 1.2) return;
    p.push(x, y);
    this.#drawLive();
    this.#sendLive();
    // 筆停住超過 0.5 秒（移動不到 6 像素）就試著變成形狀
    const px = [x * this.w, y * this.h];
    if (!this.holdRef || dist(px, this.holdRef) > 6) {
      this.holdRef = px;
      clearTimeout(this.holdTimer);
      const cur = this.cur;
      this.holdTimer = setTimeout(() => { if (this.cur === cur && !this.held) this.#toShape(); }, 500);
    }
  }

  #toShape() {
    const p = this.cur.pts, P = [];
    for (let i = 0; i < p.length; i += 2) P.push([p[i] * this.w, p[i + 1] * this.h]);
    const shape = recognize(P);
    if (!shape) return;
    const n = p.length;
    this.held = { unit: shape.unit, A: shape.A, B: shape.B, B0: shape.B.slice(), p0: [p[n - 2] * this.w, p[n - 1] * this.h], anchorId: null };
    this.#buildShape();
    if (navigator.vibrate) navigator.vibrate(12);
  }

  #buildShape() {
    const { unit, A, B } = this.held;
    const pts = [];
    for (const [u, v] of unit) {
      const x = (A[0] + u * (B[0] - A[0])) / this.w, y = (A[1] + v * (B[1] - A[1])) / this.h;
      pts.push(Math.round(Math.min(1, Math.max(0, x)) * 10000) / 10000, Math.round(Math.min(1, Math.max(0, y)) * 10000) / 10000);
    }
    this.cur.pts = pts;
    this.cur.exact = true;
    this.#drawLive();
    this.#sendLive();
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

  /** 用目前的筆畫一條路徑（圓規用），pts 是螢幕座標 [[x, y], …] */
  commitPath(pts) {
    if (pts.length < 2) return;
    const r = this.live.getBoundingClientRect();
    const q = [];
    for (const [cx, cy] of pts) q.push(Math.round(Math.min(1, Math.max(0, (cx - r.left) / r.width)) * 10000) / 10000, Math.round(Math.min(1, Math.max(0, (cy - r.top) / r.height)) * 10000) / 10000);
    const tool = this.tool === 'hl' ? 'hl' : 'pen';
    const s = { id: uid(), tool, color: this.color, ts: Date.now(), size: tool === 'hl' ? this.size * 3.5 : this.size, pts: q, exact: true, alpha: tool === 'hl' ? this.hlAlpha : this.alpha };
    this.strokes = [...this.strokes, s];
    this.redraw();
    this.onCommit && this.onCommit(s);
  }

  /** 圓規畫到一半：先畫在暫時的那層，放開才存 */
  previewPath(pts) {
    this.#clearLive();
    if (pts.length < 2) return;
    const r = this.live.getBoundingClientRect();
    const q = [];
    for (const [cx, cy] of pts) q.push((cx - r.left) / r.width, (cy - r.top) / r.height);
    const ctx = this.live.getContext('2d');
    ctx.setTransform(this.d, 0, 0, this.d, 0, 0);
    drawStroke(ctx, { tool: 'pen', color: this.color, size: this.size, pts: q, exact: true, alpha: this.alpha }, this.w, this.h);
  }

  #up(e) {
    if (this.held && e.pointerId === this.held.anchorId) { this.held.anchorId = null; return; }
    if (e.pointerId !== this.ptr) return;
    const s = this.cur;
    this.cur = null;
    this.held = null;
    this.snap = null;
    clearTimeout(this.holdTimer);
    if (!s) return;
    this.#clearLive();
    if (s.tool === 'eraser') {
      if (this.erased.size && this.onErase) this.onErase([...this.erased]);
      return;
    }
    clearTimeout(this.liveTimer);
    if (s.pts.length < 2) { if (this.lastLive && this.onLive) this.onLive(null); return; }
    this.strokes = [...this.strokes, s];
    this.redraw();
    this.onCommit && this.onCommit(s);
  }
}
