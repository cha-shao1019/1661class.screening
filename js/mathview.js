/* 數學繪圖板的畫面：左邊代數清單（輸入指令、滑桿），右邊是圖。2D 可以拖點、平移縮放；3D 用手指轉。 */
import { compute, describe, drawMath, defaultMath, view2d, HELP } from './mathboard.js';

const EXAMPLES = {
  '3d': [
    ['空間向量', ['A=(2, 1, 3)', 'B=(-1, 3, 1)', 'u=AB', 'v=(1, 2, -2)', 'n=u×v', 'u·v', 'θ=angle(u, v)']],
    ['點到平面', ['E: x + 2y + 2z = 6', 'A=(4, 3, 5)', 'Q=foot(A, E)', 'segment(A, Q)', 'd=distance(A, E)']],
    ['三角形面積', ['A=(1, 0, 0)', 'B=(0, 2, 0)', 'C=(0, 0, 3)', 'polygon(A, B, C)', 'n=AB×AC', 'S=|n|/2']],
    ['兩平面交線', ['E: x + y + z = 3', 'F: x - y + 2z = 2', 'L=intersect(E, F)', 'θ=angle(E, F)']],
    ['直線與平面', ['E: 2x - y + z = 4', 'A=(0, 0, 0)', 'u=(1, 1, 1)', 'L=line(A, u)', 'P=intersect(L, E)']],
    ['球與曲面', ['S: x^2 + y^2 + z^2 = 9', 'E: z = 1', 'z=(x^2 - y^2)/4']]
  ],
  '2d': [
    ['二次函數', ['a=1', 'b=-2', 'c=-1', 'f(x)=a x^2 + b x + c', 'V=(-b/(2a), f(-b/(2a)))']],
    ['三角函數', ['a=1', 'k=1', 'f(x)=a sin(k x)', 'g(x)=cos(x)']],
    ['切線', ['f(x)=x^3 - 3x', 'a=1.5', 'P=(a, f(a))', 'T=tangent(a, f)', "m=f'(a)"]],
    ['圓與直線', ['c: x^2 + y^2 = 25', 'm=1', 'L: y = m x + 1', 'P=intersect(L, c)']],
    ['圓錐曲線', ['x^2/9 + y^2/4 = 1', 'x^2/4 - y^2 = 1', 'y^2 = 4x']],
    ['向量', ['u=(3, 1)', 'v=(1, 2)', 'w=u+v', 'θ=angle(u, v)', 'u·v']],
    ['參數曲線', ['curve(2cos(t), 2sin(t), t, 0, 2pi)', 'curve(t cos(t)/3, t sin(t)/3, t, 0, 12)']]
  ]
};
const KEYS = ['(', ')', ',', '=', '^', '√', 'π', '×', '·', '|', '°', ':'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class MathView {
  constructor(el, state, onChange) {
    this.el = el; this.onChange = onChange;
    this.p = { ...defaultMath(state && state.mode), ...(state || {}) };
    if (!Array.isArray(this.p.lines)) this.p.lines = Object.values(this.p.lines || {});
    this.editing = -1; this.open = true; this.help = false;
    this.canvas = document.createElement('canvas');
    el.appendChild(this.canvas);
    this.panel = document.createElement('div');
    this.panel.className = 'mb-panel';
    el.appendChild(this.panel);
    this.#bindCanvas();
    this.#bindPanel();
    new ResizeObserver(() => this.draw()).observe(el);
    this.renderPanel();
    this.draw();
  }

  set(state) {
    if (!state || performance.now() - (this.localAt || 0) < 700) return;
    this.p = { ...this.p, ...state };
    if (this.p.lines && !Array.isArray(this.p.lines)) this.p.lines = Object.values(this.p.lines);
    this.renderPanel(); this.draw();
  }

  draw() {
    const r = this.el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d);
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    // 圖的中心放在代數清單右邊的空白處
    this.padL = this.open && this.panel.offsetWidth ? this.panel.getBoundingClientRect().width + 10 : 0;
    this.res = drawMath(ctx, r.width, r.height, this.p, compute(this.p), this.editing >= 0 ? this.editing : this.hover, this.padL);
  }

  #change(patch, panel = true) {
    Object.assign(this.p, patch);
    this.localAt = performance.now();
    this.draw();
    if (panel) this.renderPanel(); else this.#refreshValues();
    clearTimeout(this.sendT);
    const send = () => { this.sentAt = performance.now(); this.onChange && this.onChange(JSON.parse(JSON.stringify(this.p))); };
    if (performance.now() - (this.sentAt || 0) > 100) send(); else this.sendT = setTimeout(send, 100);
  }

  /* ---------- 代數清單 ---------- */
  renderPanel() {
    const p = this.p, is3 = p.mode === '3d';
    this.panel.classList.toggle('closed', !this.open);
    if (!this.open) { this.panel.innerHTML = '<button type="button" class="mb-open" data-a="open">代數清單</button>'; return; }
    const res = compute(p);
    const rows = res.objs.map(o => {
      const d = describe(o, res.mode);
      const slider = o.slider && !o.err ? this.#sliderHtml(o) : '';
      return `<li class="mb-row${o.i === this.editing ? ' editing' : ''}${o.err ? ' bad' : ''}" data-i="${o.i}">
        <button type="button" class="mb-dot" data-a="hide" style="--c:${/^#[0-9a-fA-F]{3,8}$/.test(o.color) ? o.color : '#2F6FDE'}" aria-pressed="${!o.hide}" aria-label="${o.hide ? '顯示' : '隱藏'}"></button>
        <button type="button" class="mb-src" data-a="edit">${esc(o.src)}<span class="mb-val">${d.err ? '⚠ ' + esc(d.err) : d.text ? '＝ ' + esc(d.text) : ''}</span></button>
        <button type="button" class="mb-del" data-a="del" aria-label="刪除">×</button>
        ${slider}
      </li>`;
    }).join('');
    const ex = EXAMPLES[is3 ? '3d' : '2d'];
    this.panel.innerHTML = `
      <div class="mb-top">
        <div class="mb-seg"><button type="button" data-a="m2" aria-pressed="${!is3}">平面</button><button type="button" data-a="m3" aria-pressed="${is3}">空間</button></div>
        <button type="button" data-a="grid" aria-pressed="${p.grid !== false}">格線</button>
        ${is3 ? `<button type="button" data-a="guides" aria-pressed="${p.guides !== false}">輔助線</button>` : ''}
        <button type="button" data-a="home">重設視角</button>
        <button type="button" data-a="close" class="mb-x" aria-label="收起">收起</button>
      </div>
      <form class="mb-input" data-a="form">
        <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${is3 ? '例：A=(1, 2, 3)　u=AB　E: x+y+z=3' : '例：f(x)=x^2　A=(1, 2)　c: x^2+y^2=9'}" value="${this.editing >= 0 ? esc((p.lines[this.editing] || {}).s || '') : ''}">
        <button type="submit">${this.editing >= 0 ? '更新' : '加入'}</button>
      </form>
      <div class="mb-keys">${KEYS.map(k => `<button type="button" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <ul class="mb-list">${rows}</ul>
      <div class="mb-more">
        <details><summary>範例</summary><div class="mb-ex">${ex.map(([t], i) => `<button type="button" data-ex="${i}">${t}</button>`).join('')}</div></details>
        <details${this.help ? ' open' : ''}><summary>指令說明</summary><dl class="mb-help">${HELP.map(([t, d]) => `<dt>${t}</dt><dd>${esc(d)}</dd>`).join('')}</dl></details>
        <button type="button" data-a="clear" class="mb-clear">全部清除</button>
      </div>`;
    this.input = this.panel.querySelector('input');
  }

  #sliderHtml(o) {
    const cfg = (this.p.sliders && this.p.sliders[o.name]) || o.sliderCfg || {};
    const v = o.number, span = Math.max(5, Math.ceil(Math.abs(v) * 2));
    const num = (x, d) => Number.isFinite(+x) && x !== null && x !== '' ? +x : d;
    const min = num(cfg.min, Math.min(-span, Math.floor(v))), max = num(cfg.max, Math.max(span, Math.ceil(v))), step = num(cfg.step, 0.1);
    return `<div class="mb-slider"><button type="button" data-a="play" aria-label="播放">${this.playing === o.i ? '❚❚' : '▶'}</button>
      <input type="range" data-s="${o.i}" min="${min}" max="${max}" step="${step}" value="${v}"><span>${min}～${max}</span></div>`;
  }

  #refreshValues() {
    if (!this.open) return;
    const res = compute(this.p);
    for (const o of res.objs) {
      const row = this.panel.querySelector(`.mb-row[data-i="${o.i}"]`);
      if (!row) continue;
      const d = describe(o, res.mode);
      const src = row.querySelector('.mb-src');
      src.firstChild.textContent = o.src;
      src.querySelector('.mb-val').textContent = d.err ? '⚠ ' + d.err : d.text ? '＝ ' + d.text : '';
    }
  }

  #setLine(i, s) {
    const lines = this.p.lines.slice();
    lines[i] = { ...lines[i], s };
    return lines;
  }

  #bindPanel() {
    const P = this.panel;
    P.addEventListener('pointerdown', e => e.stopPropagation());
    P.addEventListener('wheel', e => e.stopPropagation());
    P.addEventListener('keydown', e => e.stopPropagation());
    P.addEventListener('submit', e => {
      e.preventDefault();
      const s = this.input.value.trim();
      if (!s) return;
      const lines = this.p.lines.slice();
      if (this.editing >= 0) lines[this.editing] = { ...lines[this.editing], s };
      else lines.push({ s });
      this.editing = -1;
      this.#change({ lines });
      this.input.focus();
    });
    P.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.k) { this.#insert(b.dataset.k); return; }
      if (b.dataset.ex != null) {
        const ex = EXAMPLES[this.p.mode === '3d' ? '3d' : '2d'][+b.dataset.ex];
        this.editing = -1;
        this.#change({ lines: ex[1].map(s => ({ s })) });
        return;
      }
      const a = b.dataset.a, row = b.closest('.mb-row'), i = row ? +row.dataset.i : -1;
      if (a === 'open') { this.open = true; this.renderPanel(); this.draw(); }
      else if (a === 'close') { this.open = false; this.renderPanel(); this.draw(); }
      else if (a === 'm2' || a === 'm3') {
        const mode = a === 'm3' ? '3d' : '2d';
        if (mode === this.p.mode) return;
        // 切換時，清單裡沒東西就放範例
        const keep = this.p.lines && this.p.lines.length;
        this.editing = -1;
        this.#change({ ...defaultMath(mode), ...(keep ? { lines: this.p.lines } : {}), mode });
      }
      else if (a === 'grid') this.#change({ grid: this.p.grid === false });
      else if (a === 'guides') this.#change({ guides: this.p.guides === false });
      else if (a === 'home') { const d = defaultMath(this.p.mode); this.#change(this.p.mode === '3d' ? { az: d.az, el: d.el, zoom: 1 } : { cx: 0, cy: 0, scale: 50 }); }
      else if (a === 'clear') { this.editing = -1; this.#change({ lines: [] }); }
      else if (a === 'hide') { const lines = this.p.lines.slice(); lines[i] = { ...lines[i], hide: !lines[i].hide }; this.#change({ lines }); }
      else if (a === 'del') { const lines = this.p.lines.filter((_, k) => k !== i); if (this.editing === i) this.editing = -1; this.#change({ lines }); }
      else if (a === 'edit') { this.editing = this.editing === i ? -1 : i; this.renderPanel(); this.draw(); if (this.editing >= 0) this.input.focus(); }
      else if (a === 'play') this.#play(i);
    });
    P.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.s == null) return;
      const i = +t.dataset.s, name = (compute(this.p).objs[i] || {}).name;
      if (!name) return;
      this.#change({ lines: this.#setLine(i, `${name}=${+(+t.value).toFixed(3)}`) }, false);
    });
    P.addEventListener('change', e => { if (e.target.dataset.s != null) this.renderPanel(); });
    P.addEventListener('toggle', e => { if (e.target.tagName === 'DETAILS' && e.target.querySelector('.mb-help')) this.help = e.target.open; }, true);
  }

  #insert(k) {
    const inp = this.input;
    const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
    const text = k === '√' ? '√(' : k;
    inp.value = inp.value.slice(0, a) + text + inp.value.slice(b);
    inp.focus();
    inp.setSelectionRange(a + text.length, a + text.length);
  }

  /** 滑桿自動來回播放 */
  #play(i) {
    cancelAnimationFrame(this.anim);
    if (this.playing === i) { this.playing = null; this.renderPanel(); return; }
    this.playing = i;
    const row = this.panel.querySelector(`input[data-s="${i}"]`);
    const min = row ? +row.min : -5, max = row ? +row.max : 5;
    let dir = 1, last = performance.now();
    const step = now => {
      if (this.playing !== i) return;
      const o = compute(this.p).objs[i];
      if (!o || !o.slider) { this.playing = null; return; }
      let v = o.number + dir * (max - min) * (now - last) / 4000;
      last = now;
      if (v > max) { v = max; dir = -1; } else if (v < min) { v = min; dir = 1; }
      this.#change({ lines: this.#setLine(i, `${o.name}=${+v.toFixed(3)}`) }, false);
      const r = this.panel.querySelector(`input[data-s="${i}"]`);
      if (r) r.value = v;
      this.anim = requestAnimationFrame(step);
    };
    this.renderPanel();
    this.anim = requestAnimationFrame(step);
  }

  /* ---------- 圖：拖點、平移、縮放、旋轉 ---------- */
  #bindCanvas() {
    const c = this.canvas, ptrs = new Map();
    let g = null;
    const local = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', e => {
      e.stopPropagation();
      c.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, local(e));
      const P = [...ptrs.values()];
      if (P.length === 1) {
        const hit = this.p.mode !== '3d' ? this.#hitPoint(P[0]) : null;
        g = hit ? { kind: 'drag', o: hit } : { kind: this.p.mode === '3d' ? 'rot' : 'pan', p0: P[0], s: { ...this.p } };
      } else if (P.length === 2) {
        const d0 = Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]) || 1;
        g = { kind: 'pinch', d0, m0: [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2], s: { ...this.p } };
      }
    });
    c.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) { this.#hover(local(e)); return; }
      ptrs.set(e.pointerId, local(e));
      const P = [...ptrs.values()];
      if (!g) return;
      if (g.kind === 'drag') {
        const V = view2d(this.p, this.w, this.h, this.padL), q = P[0];
        const r = x => Math.round(x * 10) / 10;
        this.#change({ lines: this.#setLine(g.o.i, `${g.o.name}=(${r(V.x(q[0]))}, ${r(V.y(q[1]))})`) }, false);
      } else if (g.kind === 'pan') {
        const V = view2d(g.s, this.w, this.h, this.padL);
        this.#change({ cx: g.s.cx - (P[0][0] - g.p0[0]) / V.s, cy: (g.s.cy || 0) + (P[0][1] - g.p0[1]) / V.s }, false);
      } else if (g.kind === 'rot') {
        const dx = P[0][0] - g.p0[0], dy = P[0][1] - g.p0[1];
        this.#change({ az: (g.s.az ?? 0.55) - dx * 0.008, el: Math.max(-1.45, Math.min(1.45, (g.s.el ?? 0.42) + dy * 0.008)) }, false);
      } else if (g.kind === 'pinch' && P.length >= 2) {
        const d = Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]), k = d / g.d0;
        if (this.p.mode === '3d') this.#change({ zoom: Math.max(0.3, Math.min(5, (g.s.zoom || 1) * k)) }, false);
        else this.#zoom2d(g.s, k, g.m0, [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2]);
      }
    });
    const up = e => {
      if (!ptrs.delete(e.pointerId)) return;
      if (g && g.kind === 'drag') this.renderPanel();
      g = null;
      if (ptrs.size === 1) { const P = [...ptrs.values()]; g = { kind: this.p.mode === '3d' ? 'rot' : 'pan', p0: P[0], s: { ...this.p } }; }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      e.preventDefault(); e.stopPropagation();
      const k = Math.exp(-e.deltaY * 0.0015);
      if (this.p.mode === '3d') this.#change({ zoom: Math.max(0.3, Math.min(5, (this.p.zoom || 1) * k)) }, false);
      else { const m = local(e); this.#zoom2d({ ...this.p }, k, m, m); }
    }, { passive: false });
  }

  /** 縮放時，手指（游標）底下的那一點不動 */
  #zoom2d(s, k, m0, m1) {
    const V0 = view2d(s, this.w, this.h, this.padL);
    const wx = V0.x(m0[0]), wy = V0.y(m0[1]);
    const scale = Math.max(4, Math.min(2000, (s.scale || 50) * k));
    const sPx = scale * Math.min(this.w - this.padL, this.h) / 900;
    this.#change({ scale, cx: wx - (m1[0] - this.padL - (this.w - this.padL) / 2) / sPx, cy: wy + (m1[1] - this.h / 2) / sPx }, false);
  }

  #hitPoint(q) {
    if (!this.res) return null;
    const V = view2d(this.p, this.w, this.h, this.padL);
    let best = null, bd = 22;
    for (const o of this.res.objs) {
      if (o.hide || !o.geom || o.geom.g !== 'point' || !o.geom.free || !o.name) continue;
      const d = Math.hypot(V.X(o.geom.p[0]) - q[0], V.Y(o.geom.p[1]) - q[1]);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  #hover(q) {
    if (this.p.mode === '3d') return;
    const h = this.#hitPoint(q);
    this.canvas.style.cursor = h ? 'move' : 'grab';
  }
}
