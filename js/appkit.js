/* 各科工具頁面的共用骨架：一張畫布＋一條控制列，狀態一改就畫、並（節流）送到房間。 */
export class CanvasApp {
  constructor(el, state, onChange, defaults) {
    this.el = el; this.onChange = onChange;
    this.p = { ...defaults, ...(state || {}) };
    this.canvas = document.createElement('canvas');
    el.appendChild(this.canvas);
    this.bar = document.createElement('div');
    this.bar.className = 'app-bar';
    el.appendChild(this.bar);
    this.bar.addEventListener('pointerdown', e => e.stopPropagation());
    this.bar.addEventListener('keydown', e => e.stopPropagation());
    this.bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.onButton(b, e); });
    this.bar.addEventListener('input', e => { const t = e.target; if (t.dataset.k) { this.change({ [t.dataset.k]: t.type === 'range' || t.type === 'number' ? +t.value : t.value }, false); this.onInput && this.onInput(t); } });
    this.bar.addEventListener('change', () => this.renderBar());
    this.canvas.addEventListener('pointerdown', e => { e.stopPropagation(); this.onPointer && this.onPointer('down', e); });
    this.canvas.addEventListener('pointermove', e => this.onPointer && this.onPointer('move', e));
    this.canvas.addEventListener('pointerup', e => this.onPointer && this.onPointer('up', e));
    new ResizeObserver(() => this.draw()).observe(el);
  }
  start() { this.renderBar(); this.draw(); }
  set(state) {
    if (!state || performance.now() - (this.localAt || 0) < 700) return;
    this.p = { ...this.p, ...state };
    this.renderBar(); this.draw();
  }
  change(patch, bar = true) {
    Object.assign(this.p, patch);
    this.localAt = performance.now();
    if (bar) this.renderBar();
    this.draw();
    clearTimeout(this.sendT);
    const send = () => { this.sentAt = performance.now(); this.onChange && this.onChange(JSON.parse(JSON.stringify(this.p))); };
    if (performance.now() - (this.sentAt || 0) > 120) send(); else this.sendT = setTimeout(send, 120);
  }
  ctx() {
    const r = this.el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return null;
    this.w = r.width; this.h = r.height;
    if (this.canvas.width !== Math.round(r.width * d) || this.canvas.height !== Math.round(r.height * d)) {
      this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d);
    }
    const c = this.canvas.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    return c;
  }
  draw() {}
  renderBar() {}
  onButton() {}
  local(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  /** 持續動畫（只在畫面上跑，不同步時間） */
  loop(on) {
    cancelAnimationFrame(this.raf);
    if (!on) return;
    let last = performance.now();
    const step = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; this.tick && this.tick(dt); this.draw(); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
}

export const range = (k, label, v, min, max, step, unit = '') => {
  const n = Number.isFinite(+v) ? +v : min;   // 同步來的數值先轉成數字，避免被塞進奇怪的內容
  return `<label class="ab-range">${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${n}"><b>${+n.toFixed(2)}${unit}</b></label>`;
};
export const btn = (attrs, label, on = false) => `<button type="button" ${attrs} aria-pressed="${on}">${label}</button>`;

/** 共用的字 */
export function text(ctx, s, x, y, { size = 18, color = '#2B2A27', align = 'left', base = 'middle', bold = false, halo = false } = {}) {
  ctx.font = `${bold ? 700 : 400} ${size}px "Noto Sans TC", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = base;
  if (halo) { ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(253,251,247,.9)'; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
export function arrowTo(ctx, x0, y0, x1, y1, color, w = 3) {
  const L = Math.hypot(x1 - x0, y1 - y0); if (L < 2) return;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hl = Math.min(14, L * 0.4), hw = hl * 0.55;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); ctx.closePath(); ctx.fill();
}
