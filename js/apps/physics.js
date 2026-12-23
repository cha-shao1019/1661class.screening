/* 物理模擬：拋體運動、簡諧運動（彈簧）、波的疊加、透鏡成像。參數會同步，動畫各自在畫面上跑。 */
import { CanvasApp, range, btn, text, arrowTo } from '../appkit.js';

const SIMS = { proj: '拋體運動', shm: '簡諧運動', wave: '波的疊加', lens: '透鏡成像' };
const DEF = {
  sim: 'proj',
  v0: 20, ang: 45, g: 9.8, h0: 0, comps: true,
  k: 20, m: 1, A: 0.5, energy: true,
  A1: 1, A2: 1, L1: 4, L2: 4, dir: 'same',
  f: 10, u: 25, ho: 4, lensType: 'convex'
};

export const PHYSICS = { label: '物理模擬', field: 'phy', initial: () => ({ ...DEF }), draw: (ctx, w, h, s) => drawSim(ctx, w, h, { ...DEF, ...(s || {}) }, null) };

/* ---------- 拋體 ---------- */
function proj(p) {
  const th = p.ang * Math.PI / 180, vx = p.v0 * Math.cos(th), vy = p.v0 * Math.sin(th), g = p.g, h0 = p.h0;
  const T = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
  return { vx, vy, g, h0, T, R: vx * T, H: h0 + vy * vy / (2 * g), at: t => [vx * t, h0 + vy * t - g * t * t / 2] };
}

function drawProj(ctx, w, h, p, t, trails) {
  const P = proj(p);
  const span = Math.max(P.R, 10) * 1.1, hspan = Math.max(P.H, 5) * 1.25;
  const pad = 70, s = Math.min((w - pad * 2) / span, (h - pad * 2 - 60) / hspan);
  const X = x => pad + x * s, Y = y => h - pad - y * s;
  // 地面、刻度
  ctx.strokeStyle = '#6B665D'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad - 20, Y(0)); ctx.lineTo(w - pad / 2, Y(0)); ctx.stroke();
  const step = span > 60 ? 10 : span > 25 ? 5 : 2;
  for (let x = 0; x <= span; x += step) { ctx.beginPath(); ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(0) + 6); ctx.stroke(); text(ctx, x + ' m', X(x), Y(0) + 18, { size: 13, align: 'center', color: '#8A857C' }); }
  if (P.h0) { ctx.fillStyle = '#E4DCCB'; ctx.fillRect(X(-1.2), Y(P.h0), 1.2 * s, P.h0 * s); }
  for (const [i, tr] of (trails || []).entries()) drawPath(ctx, proj(tr), X, Y, ['#C9BFAE', '#B9CBD6', '#D6C3E0'][i % 3], [4, 6]);
  drawPath(ctx, P, X, Y, '#E07A35', [6, 6]);
  const tt = t == null ? P.T * 0.42 : Math.min(t, P.T);
  const [x, y] = P.at(tt), vyt = P.vy - P.g * tt;
  // 最高點、落點
  const tH = P.vy / P.g;
  if (tH > 0) { const [hx, hy] = P.at(tH); ctx.setLineDash([3, 5]); ctx.strokeStyle = '#9A958B'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(hx), Y(hy)); ctx.lineTo(X(hx), Y(0)); ctx.stroke(); ctx.setLineDash([]); text(ctx, `H = ${P.H.toFixed(2)} m`, X(hx) + 8, Y(hy) - 14, { size: 15, color: '#6B665D' }); }
  text(ctx, `R = ${P.R.toFixed(2)} m`, X(P.R), Y(0) - 16, { size: 15, align: 'center', color: '#6B665D' });
  const k = 3.2;
  if (p.comps) {
    arrowTo(ctx, X(x), Y(y), X(x) + P.vx * k, Y(y), '#2F6FDE', 3);
    arrowTo(ctx, X(x), Y(y), X(x), Y(y) - vyt * k, '#2B8A3E', 3);
    text(ctx, `vx = ${P.vx.toFixed(1)}`, X(x) + P.vx * k + 6, Y(y) + 12, { size: 14, color: '#2F6FDE' });
    text(ctx, `vy = ${vyt.toFixed(1)}`, X(x) + 8, Y(y) - vyt * k - 6, { size: 14, color: '#2B8A3E' });
  }
  arrowTo(ctx, X(x), Y(y), X(x) + P.vx * k, Y(y) - vyt * k, '#C2255C', 3.5);
  ctx.fillStyle = '#2B2A27'; ctx.beginPath(); ctx.arc(X(x), Y(y), 9, 0, 2 * Math.PI); ctx.fill();
  const lines = [`t = ${tt.toFixed(2)} s`, `飛行時間 ${P.T.toFixed(2)} s`, `最大高度 ${P.H.toFixed(2)} m`, `水平射程 ${P.R.toFixed(2)} m`];
  lines.forEach((l, i) => text(ctx, l, w - 24, 28 + i * 26, { size: 17, align: 'right', bold: i === 0 }));
}
function drawPath(ctx, P, X, Y, color, dash) {
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.setLineDash(dash); ctx.beginPath();
  for (let i = 0; i <= 120; i++) { const [x, y] = P.at(P.T * i / 120); if (i) ctx.lineTo(X(x), Y(y)); else ctx.moveTo(X(x), Y(y)); }
  ctx.stroke(); ctx.setLineDash([]);
}

/* ---------- 簡諧運動 ---------- */
function drawShm(ctx, w, h, p, t) {
  const om = Math.sqrt(p.k / p.m), T = 2 * Math.PI / om, tt = t == null ? T * 0.15 : t;
  const x = p.A * Math.cos(om * tt), v = -p.A * om * Math.sin(om * tt), a = -om * om * x;
  const top = 60, wallX = 70, eqX = w * 0.42, sc = (w * 0.42 - 120) / Math.max(p.A, 0.1) * 0.8, yb = top + 90;
  // 牆、地面、平衡位置
  ctx.fillStyle = '#D9D0C1'; ctx.fillRect(wallX - 16, top, 16, 130);
  ctx.strokeStyle = '#6B665D'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(wallX - 16, top + 130); ctx.lineTo(w * 0.86, top + 130); ctx.stroke();
  ctx.setLineDash([4, 5]); ctx.strokeStyle = '#9A958B'; ctx.beginPath(); ctx.moveTo(eqX, top - 10); ctx.lineTo(eqX, top + 140); ctx.stroke(); ctx.setLineDash([]);
  text(ctx, '平衡位置', eqX, top - 22, { size: 13, align: 'center', color: '#8A857C' });
  const bx = eqX + x * sc, bw = 70;
  // 彈簧
  ctx.strokeStyle = '#4A4740'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(wallX, yb);
  const n = 16, L = bx - bw / 2 - wallX;
  for (let i = 1; i < n; i++) ctx.lineTo(wallX + L * i / n, yb + (i % 2 ? -16 : 16));
  ctx.lineTo(bx - bw / 2, yb); ctx.stroke();
  ctx.fillStyle = '#E07A35'; ctx.beginPath(); ctx.roundRect(bx - bw / 2, yb - 38, bw, 76, 8); ctx.fill();
  text(ctx, `${p.m} kg`, bx, yb, { size: 15, align: 'center', bold: true });
  arrowTo(ctx, bx, yb - 52, bx + v * sc * 0.25, yb - 52, '#2F6FDE', 3);
  arrowTo(ctx, bx, yb + 52, bx + a * sc * 0.04, yb + 52, '#C2255C', 3);
  text(ctx, 'v', bx + v * sc * 0.25 + (v >= 0 ? 8 : -16), yb - 52, { size: 15, color: '#2F6FDE', bold: true });
  text(ctx, 'a', bx + a * sc * 0.04 + (a >= 0 ? 8 : -16), yb + 52, { size: 15, color: '#C2255C', bold: true });
  // 數值
  const info = [`週期 T = 2π√(m/k) = ${T.toFixed(2)} s`, `x = ${x.toFixed(2)} m`, `v = ${v.toFixed(2)} m/s`, `a = ${a.toFixed(2)} m/s²`];
  info.forEach((l, i) => text(ctx, l, w - 24, 30 + i * 26, { size: 17, align: 'right', bold: i === 0 }));
  // 能量長條
  if (p.energy) {
    const E = 0.5 * p.k * p.A * p.A, K = 0.5 * p.m * v * v, U = 0.5 * p.k * x * x, bx0 = w - 240, by = 150, bh = 120;
    [['動能', K, '#2F6FDE'], ['位能', U, '#2B8A3E'], ['總能', E, '#2B2A27']].forEach(([n, val, col], i) => {
      const hh = E ? val / E * bh : 0;
      ctx.fillStyle = col; ctx.fillRect(bx0 + i * 70, by + bh - hh, 44, hh);
      ctx.strokeStyle = '#C9C2B4'; ctx.lineWidth = 1; ctx.strokeRect(bx0 + i * 70, by, 44, bh);
      text(ctx, n, bx0 + i * 70 + 22, by + bh + 16, { size: 14, align: 'center' });
    });
  }
  // x-t 圖
  const gy = top + 230, gh = h - gy - 40, gw = w - 140, gx = 90;
  ctx.strokeStyle = '#3F3D38'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(gx, gy + gh / 2); ctx.lineTo(gx + gw, gy + gh / 2); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + gh); ctx.stroke();
  text(ctx, 'x', gx - 16, gy + 6, { size: 15, bold: true }); text(ctx, 't', gx + gw + 10, gy + gh / 2, { size: 15, bold: true });
  const span = Math.max(3 * T, 4), ys = gh / 2 / Math.max(p.A, 0.1) * 0.85;
  ctx.strokeStyle = '#E07A35'; ctx.lineWidth = 2.5; ctx.beginPath();
  const t0 = Math.max(0, tt - span);
  for (let i = 0; i <= 300; i++) { const ti = t0 + span * i / 300; if (ti > tt) break; const xi = p.A * Math.cos(om * ti); const px = gx + (ti - t0) / span * gw, py = gy + gh / 2 - xi * ys; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke();
}

/* ---------- 波 ---------- */
function drawWave(ctx, w, h, p, t) {
  const tt = t == null ? 0.6 : t, v = 2;   // 波速 2 單位/秒
  const gx = 60, gw = w - 120, cy = h * 0.45, span = 16, sx = gw / span, A = Math.max(p.A1 + p.A2, 1), sy = h * 0.32 / A;
  const k1 = 2 * Math.PI / p.L1, k2 = 2 * Math.PI / p.L2, w1 = k1 * v, w2 = k2 * v;
  const y1 = x => p.A1 * Math.sin(k1 * x - w1 * tt);
  const y2 = x => p.dir === 'same' ? p.A2 * Math.sin(k2 * x - w2 * tt) : p.A2 * Math.sin(k2 * x + w2 * tt);
  ctx.strokeStyle = '#C9C2B4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx, cy); ctx.lineTo(gx + gw, cy); ctx.stroke();
  const plot = (f, col, wd, dash = []) => { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash); ctx.beginPath(); for (let i = 0; i <= 600; i++) { const x = span * i / 600, y = f(x); if (i) ctx.lineTo(gx + x * sx, cy - y * sy); else ctx.moveTo(gx + x * sx, cy - y * sy); } ctx.stroke(); ctx.setLineDash([]); };
  plot(y1, '#2F6FDE', 2, [6, 5]); plot(y2, '#2B8A3E', 2, [6, 5]); plot(x => y1(x) + y2(x), '#C2255C', 3.5);
  const legend = [['波 1', '#2F6FDE'], ['波 2', '#2B8A3E'], ['合成波', '#C2255C']];
  legend.forEach(([n, c], i) => { ctx.fillStyle = c; ctx.fillRect(gx + i * 120, 24, 26, 5); text(ctx, n, gx + i * 120 + 34, 27, { size: 15 }); });
  if (p.dir === 'opp' && p.L1 === p.L2 && p.A1 === p.A2) {
    // 駐波：標出波節
    for (let x = 0; x <= span; x += p.L1 / 2) { ctx.fillStyle = '#2B2A27'; ctx.beginPath(); ctx.arc(gx + x * sx, cy, 5, 0, 2 * Math.PI); ctx.fill(); }
    text(ctx, '駐波：黑點是波節（永遠不動）', w - 24, 27, { size: 16, align: 'right' });
  } else text(ctx, p.dir === 'same' ? '同方向前進' : '相反方向前進', w - 24, 27, { size: 16, align: 'right' });
}

/* ---------- 透鏡 ---------- */
function drawLens(ctx, w, h, p) {
  const f = p.lensType === 'convex' ? Math.abs(p.f) : -Math.abs(p.f), u = p.u, ho = p.ho;
  const cx = w * 0.5, cy = h * 0.52, s = Math.min(w / (Math.max(u, Math.abs(f) * 2) * 2.6), 14);
  const X = x => cx + x * s, Y = y => cy - y * s;
  const v = Math.abs(u - f) < 1e-6 ? Infinity : u * f / (u - f), m = -v / u, hi = m * ho;
  ctx.strokeStyle = '#6B665D'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(20, cy); ctx.lineTo(w - 20, cy); ctx.stroke();
  // 透鏡
  ctx.strokeStyle = '#2F6FDE'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy - h * 0.36); ctx.lineTo(cx, cy + h * 0.36); ctx.stroke();
  const tip = (y, up) => { ctx.beginPath(); const d = (f > 0) === up ? -12 : 12; ctx.moveTo(cx - 10, y + d); ctx.lineTo(cx, y); ctx.lineTo(cx + 10, y + d); ctx.stroke(); };
  tip(cy - h * 0.36, true); tip(cy + h * 0.36, false);
  for (const k of [-2, -1, 1, 2]) { const x = X(k * Math.abs(f)); ctx.fillStyle = '#2B2A27'; ctx.beginPath(); ctx.arc(x, cy, 4, 0, 2 * Math.PI); ctx.fill(); text(ctx, Math.abs(k) === 1 ? 'F' : '2F', x, cy + 18, { size: 14, align: 'center' }); }
  // 物體（左邊）
  arrowTo(ctx, X(-u), cy, X(-u), Y(ho), '#E07A35', 4);
  text(ctx, '物', X(-u), Y(ho) - 14, { size: 15, align: 'center', bold: true });
  // 三條主要光線
  const ray = (pts, dashedFrom) => {
    ctx.strokeStyle = '#D9480F'; ctx.lineWidth = 1.8; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); ctx.stroke();
    if (dashedFrom) { ctx.setLineDash([5, 5]); ctx.strokeStyle = '#D9480F88'; ctx.beginPath(); ctx.moveTo(X(dashedFrom[0][0]), Y(dashedFrom[0][1])); ctx.lineTo(X(dashedFrom[1][0]), Y(dashedFrom[1][1])); ctx.stroke(); ctx.setLineDash([]); }
  };
  const far = (w / s) * 0.6;
  // 1. 平行主軸 → 經過（或反向延長過）焦點
  const slope1 = -ho / f;
  ray([[-u, ho], [0, ho], [far, ho + slope1 * far]], f < 0 || !isFinite(v) || v < 0 ? [[0, ho], [-far, ho - slope1 * far]] : null);
  // 2. 經過光心直走
  const slope2 = -ho / u;
  ray([[-u, ho], [far, ho + slope2 * (far + u)]], v < 0 ? [[-u, ho], [-far, ho + slope2 * (-far + u)]] : null);
  // 3. 經過（或朝向）焦點 → 平行主軸
  if (Math.abs(u - f) > 1e-6) {
    const y3 = ho * f / (f - u);   // 打到透鏡的高度
    ray([[-u, ho], [0, y3], [far, y3]], v < 0 ? [[0, y3], [-far, y3]] : null);
  }
  // 像
  if (isFinite(v) && Math.abs(v) < far * 1.5) {
    ctx.save(); if (v < 0) ctx.setLineDash([6, 5]);
    arrowTo(ctx, X(v), cy, X(v), Y(hi), '#7048E8', 4); ctx.restore();
    text(ctx, '像', X(v), Y(hi) + (hi > 0 ? -14 : 16), { size: 15, align: 'center', bold: true, color: '#7048E8' });
  }
  const kind = !isFinite(v) ? '不成像（物在焦點上）' : `${v > 0 ? '實像、倒立' : '虛像、正立'}、${Math.abs(m) > 1 ? '放大' : Math.abs(m) < 1 ? '縮小' : '等大'}`;
  const lines = [`焦距 f = ${f.toFixed(1)} cm`, `物距 p = ${u.toFixed(1)} cm`, `像距 q = ${isFinite(v) ? v.toFixed(1) : '∞'} cm`, `放大率 m = ${isFinite(m) ? m.toFixed(2) : '∞'}`, kind];
  lines.forEach((l, i) => text(ctx, l, w - 24, 30 + i * 26, { size: 17, align: 'right', bold: i === 4 }));
  text(ctx, '1/p + 1/q = 1/f', 24, 30, { size: 17, color: '#6B665D' });
}

function drawSim(ctx, w, h, p, t, trails) {
  ctx.fillStyle = '#FDFBF7'; ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p.sim === 'shm') drawShm(ctx, w, h, p, t);
  else if (p.sim === 'wave') drawWave(ctx, w, h, p, t);
  else if (p.sim === 'lens') drawLens(ctx, w, h, p);
  else drawProj(ctx, w, h, p, t, trails);
}

export class PhysicsView extends CanvasApp {
  constructor(el, state, onChange) {
    super(el, state, onChange, PHYSICS.initial());
    this.t = 0; this.trails = []; this.playing = true;
    this.start();
    this.loop(true);
  }
  tick(dt) {
    if (!this.playing) return;
    this.t += dt;
    if (this.p.sim === 'proj') { const P = proj(this.p); if (this.t > P.T + 1.2) this.t = 0; }
  }
  draw() { const c = this.ctx(); if (c) drawSim(c, this.w, this.h, this.p, this.p.sim === 'lens' ? null : this.t, this.trails); }
  renderBar() {
    const p = this.p;
    let ctl = '';
    if (p.sim === 'proj') ctl = range('v0', '初速', p.v0, 1, 40, 1, ' m/s') + range('ang', '仰角', p.ang, 0, 90, 1, '°') + range('h0', '高度', p.h0, 0, 30, 1, ' m') +
      btn('data-g="9.8"', '地球', p.g === 9.8) + btn('data-g="1.62"', '月球', p.g === 1.62) + btn('data-a="comps"', '速度分量', p.comps) + btn('data-a="trail"', '留下這條軌跡') + btn('data-a="clear"', '清除軌跡');
    if (p.sim === 'shm') ctl = range('k', '彈力常數 k', p.k, 1, 100, 1, ' N/m') + range('m', '質量', p.m, 0.2, 5, 0.1, ' kg') + range('A', '振幅', p.A, 0.1, 1, 0.05, ' m') + btn('data-a="energy"', '能量', p.energy);
    if (p.sim === 'wave') ctl = range('A1', '振幅 1', p.A1, 0, 2, 0.1) + range('L1', '波長 1', p.L1, 1, 10, 0.5) + range('A2', '振幅 2', p.A2, 0, 2, 0.1) + range('L2', '波長 2', p.L2, 1, 10, 0.5) +
      btn('data-dir="same"', '同方向', p.dir === 'same') + btn('data-dir="opp"', '相反方向（駐波）', p.dir === 'opp');
    if (p.sim === 'lens') ctl = btn('data-lt="convex"', '凸透鏡', p.lensType === 'convex') + btn('data-lt="concave"', '凹透鏡', p.lensType === 'concave') +
      range('f', '焦距', p.f, 3, 30, 0.5, ' cm') + range('u', '物距', p.u, 1, 60, 0.5, ' cm') + range('ho', '物高', p.ho, 1, 10, 0.5, ' cm');
    this.bar.innerHTML = `<div class="ab-row">${Object.entries(SIMS).map(([k, n]) => btn(`data-sim="${k}"`, n, p.sim === k)).join('')}
      ${p.sim !== 'lens' ? btn('data-a="play"', this.playing ? '暫停' : '播放') + btn('data-a="reset"', '從頭') : ''}</div><div class="ab-row">${ctl}</div>`;
  }
  onInput(t) { const b = t.parentElement.querySelector('b'); if (b) b.textContent = +(+t.value).toFixed(2) + (t.parentElement.textContent.match(/(m\/s|°| m| kg| N\/m| cm)$/) || [''])[0]; if (this.p.sim === 'proj') this.t = 0; }
  onButton(b) {
    const d = b.dataset;
    if (d.sim) { this.t = 0; this.change({ sim: d.sim }); }
    else if (d.g) { this.t = 0; this.change({ g: +d.g }); }
    else if (d.dir) this.change({ dir: d.dir });
    else if (d.lt) this.change({ lensType: d.lt });
    else if (d.a === 'comps' || d.a === 'energy') this.change({ [d.a]: !this.p[d.a] });
    else if (d.a === 'play') { this.playing = !this.playing; this.renderBar(); }
    else if (d.a === 'reset') { this.t = 0; this.playing = true; this.renderBar(); }
    else if (d.a === 'trail') { this.trails.push({ ...this.p }); if (this.trails.length > 6) this.trails.shift(); }
    else if (d.a === 'clear') this.trails = [];
  }
  onPointer(kind, e) {
    // 透鏡：拖物體改變物距
    if (this.p.sim !== 'lens') return;
    const [x] = this.local(e);
    if (kind === 'down') this.dragging = true;
    if (kind === 'up') { this.dragging = false; this.renderBar(); }
    if (this.dragging && kind !== 'up') {
      const f = Math.abs(this.p.f), s = Math.min(this.w / (Math.max(this.p.u, f * 2) * 2.6), 14);
      const u = Math.max(1, Math.min(60, Math.round((this.w * 0.5 - x) / s * 2) / 2));
      this.change({ u }, false);
    }
  }
}
PHYSICS.View = PhysicsView;
