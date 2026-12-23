/* 教具：直尺、量角器、三角板、圓規。浮在畫面上，可以拖曳、旋轉（兩指轉，或拖旁邊的圓點）。
 * 筆從直尺、三角板、量角器的邊旁邊下筆，就會沿著那條邊畫直線。圓規拖筆尖畫圓弧。
 * 教具只在這台螢幕上，畫出來的線跟一般筆跡一樣會同步、存進筆記。 */
import { Ink } from './ink.js';

const NS = 'http://www.w3.org/2000/svg';
const cm = () => Math.max(34, Math.min(innerWidth, innerHeight) / 18);   // 畫面上 1 公分幾像素
const deg = r => r * 180 / Math.PI;
const rad = d => d * Math.PI / 180;
const norm180 = a => { let d = ((deg(a) % 360) + 360) % 360; if (d > 180) d -= 360; return d; };

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

const FILL = 'rgba(255, 249, 232, 0.78)', EDGE = '#2B2A27', TICK = '#2B2A27';

/* ---------- 每種教具的形狀（本地座標，原點是旋轉中心） ---------- */
function ruler(g, u) {
  const L = 15 * u, H = 1.7 * u;
  svgEl('rect', { x: 0, y: 0, width: L, height: H, rx: 4, fill: FILL, stroke: EDGE, 'stroke-width': 1.5 }, g);
  for (let mm = 0; mm <= 150; mm++) {
    const x = mm / 10 * u, len = mm % 10 === 0 ? 0.55 * u : mm % 5 === 0 ? 0.38 * u : 0.22 * u;
    svgEl('line', { x1: x, y1: 0, x2: x, y2: len, stroke: TICK, 'stroke-width': mm % 10 === 0 ? 1.4 : 0.9 }, g);
    if (mm % 10 === 0) {
      const t = svgEl('text', { x, y: 0.95 * u, 'text-anchor': 'middle', 'font-size': 0.36 * u, fill: TICK }, g);
      t.textContent = mm / 10;
    }
  }
  const t = svgEl('text', { x: L - 0.3 * u, y: H - 0.25 * u, 'text-anchor': 'end', 'font-size': 0.28 * u, fill: '#6B665D' }, g);
  t.textContent = 'cm';
  return { w: L, h: H, edges: [[[0, 0], [L, 0], -1], [[0, H], [L, H], 1]], knob: [L + 0.7 * u, H / 2], close: [-0.6 * u, H / 2] };
}

function protractor(g, u) {
  const R = 5.5 * u, B = 0.7 * u;
  svgEl('path', { d: `M ${-R} ${B} L ${-R} 0 A ${R} ${R} 0 0 1 ${R} 0 L ${R} ${B} Z`, fill: FILL, stroke: EDGE, 'stroke-width': 1.5 }, g);
  for (let a = 0; a <= 180; a++) {
    const len = a % 10 === 0 ? 0.6 * u : a % 5 === 0 ? 0.4 * u : 0.22 * u;
    const c = Math.cos(rad(180 - a)), s = -Math.sin(rad(180 - a));
    svgEl('line', { x1: c * R, y1: s * R, x2: c * (R - len), y2: s * (R - len), stroke: TICK, 'stroke-width': a % 10 === 0 ? 1.3 : 0.8 }, g);
    if (a % 10 === 0) {
      const r1 = R - 1.0 * u, r2 = R - 1.55 * u;
      const t1 = svgEl('text', { x: c * r1, y: s * r1 + 0.13 * u, 'text-anchor': 'middle', 'font-size': 0.32 * u, fill: TICK }, g);
      t1.textContent = a;
      const t2 = svgEl('text', { x: c * r2, y: s * r2 + 0.11 * u, 'text-anchor': 'middle', 'font-size': 0.26 * u, fill: '#B5652A' }, g);
      t2.textContent = 180 - a;
    }
  }
  svgEl('line', { x1: -R, y1: 0, x2: R, y2: 0, stroke: TICK, 'stroke-width': 1 }, g);
  svgEl('line', { x1: 0, y1: -0.5 * u, x2: 0, y2: B, stroke: TICK, 'stroke-width': 1.2 }, g);
  svgEl('circle', { cx: 0, cy: 0, r: 3, fill: '#E07A35' }, g);
  return { edges: [[[-R, B], [R, B], 1]], knob: [R + 0.7 * u, B / 2], close: [-R - 0.6 * u, B / 2] };
}

function setSquare(g, u, kind) {
  const a = kind === 45 ? 10 * u : 6 * u;        // 直立的那一邊
  const b = kind === 45 ? 10 * u : 6 * Math.sqrt(3) * u;  // 水平的那一邊
  svgEl('path', { d: `M 0 0 L ${b} 0 L 0 ${-a} Z`, fill: FILL, stroke: EDGE, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, g);
  // 中間挖空，看得到底下的內容
  const k = 0.42, ox = 1.3 * u, oy = -1.3 * u;
  svgEl('path', { d: `M ${ox} ${oy} L ${ox + b * k} ${oy} L ${ox} ${oy - a * k} Z`, fill: 'rgba(239, 234, 224, 0.25)', stroke: EDGE, 'stroke-width': 1 }, g);
  for (let mm = 0; mm <= Math.floor(b / u * 10); mm++) {
    const x = mm / 10 * u, len = mm % 10 === 0 ? 0.45 * u : mm % 5 === 0 ? 0.3 * u : 0.17 * u;
    if (x > b - 0.4 * u) break;
    svgEl('line', { x1: x, y1: 0, x2: x, y2: -len, stroke: TICK, 'stroke-width': mm % 10 === 0 ? 1.2 : 0.8 }, g);
    if (mm % 10 === 0 && mm) { const t = svgEl('text', { x, y: -0.7 * u, 'text-anchor': 'middle', 'font-size': 0.3 * u, fill: TICK }, g); t.textContent = mm / 10; }
  }
  for (let mm = 0; mm <= Math.floor(a / u * 10); mm++) {
    const y = -mm / 10 * u, len = mm % 10 === 0 ? 0.45 * u : mm % 5 === 0 ? 0.3 * u : 0.17 * u;
    if (-y > a - 0.4 * u) break;
    svgEl('line', { x1: 0, y1: y, x2: len, y2: y, stroke: TICK, 'stroke-width': mm % 10 === 0 ? 1.2 : 0.8 }, g);
    if (mm % 10 === 0 && mm) { const t = svgEl('text', { x: 0.6 * u, y: y + 0.11 * u, 'font-size': 0.3 * u, fill: TICK }, g); t.textContent = mm / 10; }
  }
  const lab = svgEl('text', { x: b * 0.62, y: -0.25 * u - a * 0.2, 'font-size': 0.34 * u, fill: '#6B665D' }, g);
  lab.textContent = kind === 45 ? '45°' : '30°';
  const lab2 = svgEl('text', { x: 0.25 * u, y: -a + 1.6 * u, 'font-size': 0.34 * u, fill: '#6B665D' }, g);
  lab2.textContent = kind === 45 ? '45°' : '60°';
  return { edges: [[[0, 0], [b, 0], 1], [[0, 0], [0, -a], -1], [[b, 0], [0, -a], -1]], knob: [b + 0.7 * u, 0], close: [-0.6 * u, 0.4 * u] };
}

const KINDS = {
  ruler: { label: '直尺', draw: ruler },
  protractor: { label: '量角器', draw: protractor },
  square45: { label: '三角板 45°', draw: (g, u) => setSquare(g, u, 45) },
  square30: { label: '三角板 30°', draw: (g, u) => setSquare(g, u, 30) }
};

/* ---------- 一個可以拖、轉的教具 ---------- */
class Tool {
  constructor(host, kind, mgr) {
    this.kind = kind; this.mgr = mgr;
    const u = this.u = cm();
    this.x = innerWidth / 2 - (kind === 'ruler' ? 7.5 * u : 0);
    this.y = innerHeight / 2 + (kind.startsWith('square') ? 3 * u : 0);
    this.a = 0;
    this.svg = svgEl('svg', { class: 'inst' });
    this.svg.style.overflow = 'visible';
    this.g = svgEl('g', {}, this.svg);
    const shape = KINDS[kind].draw(this.g, u);
    this.edges = shape.edges;
    // 旋轉圓點、關閉
    this.knob = svgEl('circle', { cx: shape.knob[0], cy: shape.knob[1], r: 0.42 * u, class: 'inst-knob' }, this.g);
    const cg = svgEl('g', { class: 'inst-close', transform: `translate(${shape.close[0]} ${shape.close[1]})` }, this.g);
    svgEl('circle', { r: 0.42 * u }, cg);
    svgEl('path', { d: `M ${-0.15 * u} ${-0.15 * u} L ${0.15 * u} ${0.15 * u} M ${0.15 * u} ${-0.15 * u} L ${-0.15 * u} ${0.15 * u}` }, cg);
    cg.addEventListener('pointerdown', e => { e.stopPropagation(); mgr.remove(this); });
    this.badge = document.createElement('div');
    this.badge.className = 'inst-badge';
    this.badge.hidden = true;
    host.appendChild(this.svg);
    host.appendChild(this.badge);
    this.ptrs = new Map();
    this.svg.addEventListener('pointerdown', e => this.#down(e));
    window.addEventListener('pointermove', e => this.#move(e));
    window.addEventListener('pointerup', e => this.#up(e));
    window.addEventListener('pointercancel', e => this.#up(e));
    this.place();
  }

  place() {
    this.svg.style.transform = `translate(${this.x}px, ${this.y}px) rotate(${deg(this.a)}deg)`;
  }

  toClient([lx, ly]) {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    return [this.x + lx * c - ly * s, this.y + lx * s + ly * c];
  }

  #down(e) {
    e.stopPropagation(); e.preventDefault();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    this.ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    this.mgr.front(this);
    this.turning = e.target === this.knob;
    this.#start();
  }
  #start() {
    const P = [...this.ptrs.values()];
    this.s = { x: this.x, y: this.y, a: this.a, P: P.map(p => p.slice()) };
    if (this.turning) this.s.k = Math.atan2(P[0][1] - this.y, P[0][0] - this.x);
  }
  #move(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    const P = [...this.ptrs.values()], s = this.s;
    if (this.turning) {
      this.a = this.#snap(s.a + Math.atan2(P[0][1] - this.y, P[0][0] - this.x) - s.k);
      this.#showAngle();
    } else if (P.length >= 2 && s.P.length >= 2) {
      // 兩指：一起移動和旋轉
      const [a0, b0] = s.P, [a1, b1] = P;
      const ang0 = Math.atan2(b0[1] - a0[1], b0[0] - a0[0]), ang1 = Math.atan2(b1[1] - a1[1], b1[0] - a1[0]);
      const m0 = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2], m1 = [(a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2];
      const da = this.#snap(s.a + ang1 - ang0) - s.a;
      const c = Math.cos(da), sn = Math.sin(da), rx = s.x - m0[0], ry = s.y - m0[1];
      this.x = m1[0] + rx * c - ry * sn; this.y = m1[1] + rx * sn + ry * c;
      this.a = s.a + da;
      this.#showAngle();
    } else {
      this.x = s.x + P[0][0] - s.P[0][0];
      this.y = s.y + P[0][1] - s.P[0][1];
    }
    this.place();
  }
  #up(e) {
    if (!this.ptrs.delete(e.pointerId)) return;
    this.turning = false;
    if (this.ptrs.size) this.#start();
    else this.badge.hidden = true;
  }
  /** 轉到 15° 的倍數附近時吸過去 */
  #snap(a) {
    const d = deg(a), n = Math.round(d / 15) * 15;
    return Math.abs(d - n) < 2 ? rad(n) : a;
  }
  #showAngle() {
    this.badge.hidden = false;
    let d = Math.round(norm180(this.a));
    this.badge.textContent = `${Math.abs(d)}°`;
    this.badge.style.transform = `translate(${this.x + 14}px, ${this.y - 46}px)`;
  }

  remove() { this.svg.remove(); this.badge.remove(); }
}

/* ---------- 圓規 ---------- */
class Compass {
  constructor(host, mgr) {
    this.mgr = mgr; this.kind = 'compass';
    const u = this.u = cm();
    this.cx = innerWidth / 2; this.cy = innerHeight / 2;
    this.r = 4 * u; this.a = 0;
    this.svg = svgEl('svg', { class: 'inst compass' });
    this.svg.style.overflow = 'visible';
    this.legs = svgEl('path', { class: 'compass-legs' }, this.svg);
    this.arc = svgEl('circle', { class: 'compass-ring' }, this.svg);
    this.pin = svgEl('circle', { r: 0.5 * u, class: 'compass-pin' }, this.svg);
    this.hinge = svgEl('circle', { r: 0.5 * u, class: 'compass-hinge' }, this.svg);
    this.tip = svgEl('circle', { r: 0.55 * u, class: 'compass-tip' }, this.svg);
    const cg = svgEl('g', { class: 'inst-close' }, this.svg);
    svgEl('circle', { r: 0.42 * u }, cg);
    svgEl('path', { d: `M ${-0.15 * u} ${-0.15 * u} L ${0.15 * u} ${0.15 * u} M ${0.15 * u} ${-0.15 * u} L ${-0.15 * u} ${0.15 * u}` }, cg);
    this.closeG = cg;
    cg.addEventListener('pointerdown', e => { e.stopPropagation(); mgr.remove(this); });
    this.badge = document.createElement('div');
    this.badge.className = 'inst-badge';
    host.appendChild(this.svg); host.appendChild(this.badge);
    for (const [el, mode] of [[this.pin, 'move'], [this.hinge, 'size'], [this.tip, 'draw'], [this.legs, 'move']]) {
      el.addEventListener('pointerdown', e => this.#down(e, mode));
    }
    window.addEventListener('pointermove', e => this.#move(e));
    window.addEventListener('pointerup', e => this.#up(e));
    window.addEventListener('pointercancel', e => this.#up(e));
    this.place();
  }
  get tipXY() { return [this.cx + this.r * Math.cos(this.a), this.cy + this.r * Math.sin(this.a)]; }
  place() {
    const u = this.u, [tx, ty] = this.tipXY;
    // 鉸鏈在兩腳中間往外抬，看起來像圓規
    const mx = (this.cx + tx) / 2, my = (this.cy + ty) / 2, lift = Math.max(1.5 * u, this.r * 0.55);
    const hx = mx + Math.sin(this.a) * lift, hy = my - Math.cos(this.a) * lift;
    this.legs.setAttribute('d', `M ${this.cx} ${this.cy} L ${hx} ${hy} L ${tx} ${ty}`);
    this.arc.setAttribute('cx', this.cx); this.arc.setAttribute('cy', this.cy); this.arc.setAttribute('r', this.r);
    this.pin.setAttribute('cx', this.cx); this.pin.setAttribute('cy', this.cy);
    this.hinge.setAttribute('cx', hx); this.hinge.setAttribute('cy', hy);
    this.tip.setAttribute('cx', tx); this.tip.setAttribute('cy', ty);
    this.closeG.setAttribute('transform', `translate(${hx + 1.1 * u} ${hy})`);
    this.badge.textContent = `半徑 ${(this.r / u).toFixed(1)} cm`;
    this.badge.style.transform = `translate(${hx - 30}px, ${hy - 1.3 * u - 30}px)`;
  }
  #down(e, mode) {
    e.stopPropagation(); e.preventDefault();
    if (this.ptr != null) return;
    try { e.target.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    this.ptr = e.pointerId; this.mode = mode;
    this.mgr.front(this);
    this.s = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy };
    if (mode === 'draw') {
      this.ink = this.mgr.inkAt(this.cx, this.cy);
      this.pts = [this.tipXY];
      this.last = this.a;
    }
  }
  #move(e) {
    if (e.pointerId !== this.ptr) return;
    if (this.mode === 'move') {
      this.cx = this.s.cx + e.clientX - this.s.x; this.cy = this.s.cy + e.clientY - this.s.y;
    } else if (this.mode === 'size') {
      // 拖鉸鏈：筆尖跟著改變距離（半徑），不會畫線
      const dx = e.clientX - this.cx, dy = e.clientY - this.cy;
      this.r = Math.max(0.5 * this.u, Math.min(Math.max(innerWidth, innerHeight), Math.hypot(dx, dy) * 1.25));
      this.r = Math.round(this.r / this.u * 10) / 10 * this.u;   // 0.1 cm 一格
    } else {
      // 拖筆尖：繞著針腳轉，沿路畫出圓弧（角度累加，轉超過一圈也連得起來）
      let a = Math.atan2(e.clientY - this.cy, e.clientX - this.cx);
      while (a - this.last > Math.PI) a -= 2 * Math.PI;
      while (a - this.last < -Math.PI) a += 2 * Math.PI;
      const step = rad(2) * Math.sign(a - this.last);
      for (let t = this.last + step; step && Math.abs(a - t) > Math.abs(step) / 2 && Math.abs(t - this.last) <= Math.abs(a - this.last); t += step) {
        this.pts.push([this.cx + this.r * Math.cos(t), this.cy + this.r * Math.sin(t)]);
      }
      this.a = a; this.last = a;
      this.pts.push(this.tipXY);
      if (this.ink) this.ink.previewPath(this.pts);
    }
    this.place();
  }
  #up(e) {
    if (e.pointerId !== this.ptr) return;
    this.ptr = null;
    if (this.mode === 'draw' && this.ink) {
      if (this.pts.length > 2) this.ink.commitPath(this.pts); else this.ink.previewPath([]);
    }
    this.ink = null;
  }
  remove() { this.svg.remove(); this.badge.remove(); }
}

/* ---------- 管理所有教具 ---------- */
export class Instruments {
  /** inkAt(x, y)：那個位置底下是哪一個畫面的批註層 */
  constructor(host, { inkAt, onChange } = {}) {
    this.host = host; this.inkAt = inkAt; this.onChange = onChange;
    this.list = [];
    Ink.guide = {
      begin: (x, y) => this.#nearEdge(x, y),
      map: (h, x, y) => this.#project(h, x, y)
    };
  }
  get labels() { return { ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label])), compass: '圓規' }; }
  has(kind) { return this.list.some(t => t.kind === kind); }
  /** 同一種教具按一次拿出來、再按一次收起來 */
  toggle(kind) {
    const t = this.list.find(x => x.kind === kind);
    if (t) this.remove(t);
    else { this.list.push(kind === 'compass' ? new Compass(this.host, this) : new Tool(this.host, kind, this)); this.onChange && this.onChange(); }
  }
  remove(t) {
    t.remove();
    this.list = this.list.filter(x => x !== t);
    this.onChange && this.onChange();
  }
  clear() { for (const t of this.list) t.remove(); this.list = []; this.onChange && this.onChange(); }
  front(t) { this.host.appendChild(t.svg); this.host.appendChild(t.badge); }

  #nearEdge(x, y) {
    let best = null;
    for (const t of this.list) {
      if (!t.edges) continue;
      for (const [p, q, side] of t.edges) {
        const A = t.toClient(p), B = t.toClient(q);
        const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
        const k = ((x - A[0]) * dx + (y - A[1]) * dy) / L2;
        if (k < -0.02 || k > 1.02) continue;
        const d = Math.abs((x - A[0]) * dy - (y - A[1]) * dx) / Math.sqrt(L2);
        if (d < 34 && (!best || d < best.d)) best = { d, A, B, t };
      }
    }
    return best;
  }
  #project(h, x, y) {
    const { A, B } = h;
    const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
    const k = Math.max(-0.02, Math.min(1.02, ((x - A[0]) * dx + (y - A[1]) * dy) / L2));
    // 線畫在邊的外側一點點，跟真的沿著尺畫一樣
    const L = Math.sqrt(L2), nx = -dy / L, ny = dx / L;
    // 下筆時在邊的哪一側，整條線就畫在那一側
    if (h.side == null) h.side = ((x - A[0]) * nx + (y - A[1]) * ny) >= 0 ? 1 : -1;
    return [A[0] + k * dx + nx * 3 * h.side, A[1] + k * dy + ny * 3 * h.side];
  }
}
