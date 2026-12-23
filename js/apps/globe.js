/* 地球儀：經緯線、赤道、回歸線、極圈，依日期畫出晝夜，選一個緯度看晝長和正午太陽仰角。手指拖曳旋轉。 */
import { CanvasApp, range, btn, text } from '../appkit.js';

const TILT = 23.44;
const MONTHS = [['3/21', 80, '春分'], ['6/21', 172, '夏至'], ['9/23', 266, '秋分'], ['12/22', 356, '冬至']];
export const GLOBE = { label: '地球儀', field: 'globe', initial: () => ({ day: 172, lat: 23.5, lon: 121, rot: -0.35, tilt: 0.3, labels: true }), draw: (ctx, w, h, s) => drawGlobe(ctx, w, h, { ...GLOBE.initial(), ...(s || {}) }) };

const decl = day => TILT * Math.sin(2 * Math.PI * (284 + day) / 365);
const dateOf = day => { const d = new Date(2026, 0, 1); d.setDate(day); return `${d.getMonth() + 1}/${d.getDate()}`; };
export function dayLength(lat, dec) {
  const x = -Math.tan(lat * Math.PI / 180) * Math.tan(dec * Math.PI / 180);
  if (x <= -1) return 24;
  if (x >= 1) return 0;
  return 2 * Math.acos(x) * 180 / Math.PI / 15;
}

function drawGlobe(ctx, w, h, p) {
  ctx.fillStyle = '#0F1B2D'; ctx.fillRect(0, 0, w, h);
  const R = Math.min(w * 0.36, h * 0.42), cx = w * 0.4, cy = h * 0.5;
  const dec = decl(p.day) * Math.PI / 180;
  // 太陽從右邊照過來；地軸傾斜以「太陽赤緯」表現：太陽方向在地球座標裡
  const sun = [Math.cos(dec), Math.sin(dec), 0];   // x 往右（朝太陽）、y 是地軸
  // 觀看：先繞地軸轉 rot，再上下傾 tilt
  const cr = Math.cos(p.rot), sr = Math.sin(p.rot), ct = Math.cos(p.tilt), st = Math.sin(p.tilt);
  const view = ([x, y, z]) => { const x1 = x * cr + z * sr, z1 = -x * sr + z * cr; return [x1, y * ct - z1 * st, y * st + z1 * ct]; };
  const sph = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)]; };
  const P = q => { const v = view(q); return [cx + v[0] * R, cy - v[1] * R, v[2]]; };
  // 太陽光
  ctx.fillStyle = 'rgba(255, 214, 120, 0.15)';
  for (let i = -3; i <= 3; i++) { const y = cy + i * R * 0.28; ctx.fillRect(cx + R * 1.1, y - 2, w - cx - R * 1.1, 4); }
  text(ctx, '☀ 太陽光', w - 20, cy - R - 10, { size: 18, align: 'right', color: '#FFD678' });
  // 地球：用像素算晝夜（球面上每一點和太陽方向的內積）。先在小畫布上算，再放大貼上，轉動才不會卡
  const G = Math.min(420, Math.ceil(2 * R)), off = document.createElement('canvas');
  off.width = off.height = G;
  const octx = off.getContext('2d'), img = octx.createImageData(G, G), d = img.data;
  const iv = ([x1, y1, z1]) => { const y = y1 * ct + z1 * st, z1b = -y1 * st + z1 * ct; return [x1 * cr - z1b * sr, y, x1 * sr + z1b * cr]; };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i + 0.5) / G * 2 - 1, y = 1 - (j + 0.5) / G * 2, r2 = x * x + y * y;
    if (r2 > 1) continue;
    const q = iv([x, y, Math.sqrt(1 - r2)]);
    const lit = q[0] * sun[0] + q[1] * sun[1] + q[2] * sun[2];
    const shade = lit > 0 ? 0.55 + 0.45 * lit : 0.18;
    const k = (j * G + i) * 4;
    d[k] = 70 * shade + 20; d[k + 1] = 140 * shade + 25; d[k + 2] = 210 * shade + 30; d[k + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.clip();
  ctx.imageSmoothingEnabled = true; ctx.drawImage(off, cx - R, cy - R, 2 * R, 2 * R); ctx.restore();
  // 經緯線（只畫看得到的一面）
  const curve = (pts, col, lw, dash = []) => {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash); ctx.beginPath(); let pen = false;
    for (const q of pts) { const s = P(q); if (s[2] < 0) { pen = false; continue; } if (pen) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); pen = true; }
    ctx.stroke(); ctx.setLineDash([]);
  };
  for (let lat = -60; lat <= 60; lat += 30) curve(Array.from({ length: 181 }, (_, i) => sph(lat, i * 2)), 'rgba(255,255,255,0.25)', 1);
  for (let lon = 0; lon < 360; lon += 30) curve(Array.from({ length: 91 }, (_, i) => sph(-90 + i * 2, lon)), 'rgba(255,255,255,0.25)', 1);
  const special = [[0, '赤道', '#FFFFFF', 2.2], [TILT, '北回歸線', '#FFB703', 1.6], [-TILT, '南回歸線', '#FFB703', 1.6], [90 - TILT, '北極圈', '#8ECAE6', 1.6], [-(90 - TILT), '南極圈', '#8ECAE6', 1.6]];
  for (const [lat, name, col, lw] of special) {
    curve(Array.from({ length: 181 }, (_, i) => sph(lat, i * 2)), col, lw, lat ? [6, 5] : []);
    if (p.labels) {
      // 標在看得到、最右邊的位置
      let best = null; for (let i = 0; i < 180; i++) { const s = P(sph(lat, i * 2)); if (s[2] > 0.1 && (!best || s[0] > best[0])) best = s; }
      if (best) text(ctx, name, best[0] + 6, best[1], { size: 13, color: col, halo: false });
    }
  }
  // 選的緯度：亮的部分、暗的部分
  const dl = dayLength(p.lat, decl(p.day));
  curve(Array.from({ length: 361 }, (_, i) => sph(p.lat, i)), '#FF6B6B', 3);
  const here = P(sph(p.lat, p.lon || 121));
  if (here[2] > 0) { ctx.fillStyle = '#FF6B6B'; ctx.beginPath(); ctx.arc(here[0], here[1], 6, 0, 2 * Math.PI); ctx.fill(); }
  // 地軸
  const N = P([0, 1.25, 0]), S = P([0, -1.25, 0]);
  ctx.strokeStyle = '#E9E3D5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(S[0], S[1]); ctx.lineTo(N[0], N[1]); ctx.stroke();
  text(ctx, 'N', N[0] + 8, N[1], { size: 16, color: '#E9E3D5', bold: true });
  // 資訊
  const sx = w * 0.79, dd = decl(p.day);
  const noon = 90 - Math.abs(p.lat - dd);
  const lines = [[`${dateOf(p.day)}`, 24, true], [`太陽直射 ${Math.abs(dd).toFixed(1)}°${dd >= 0 ? 'N' : 'S'}`, 18], [`緯度 ${Math.abs(p.lat).toFixed(1)}°${p.lat >= 0 ? 'N' : 'S'}`, 18],
    [`晝長 ${Math.floor(dl)} 時 ${Math.round((dl % 1) * 60)} 分`, 18], [`夜長 ${Math.floor(24 - dl)} 時 ${Math.round(((24 - dl) % 1) * 60)} 分`, 18], [`正午太陽仰角 ${noon > 0 ? noon.toFixed(1) + '°' : '太陽不升起'}`, 18]];
  let y = h * 0.2;
  for (const [s, size, bold] of lines) { text(ctx, s, sx, y, { size, color: '#F3EFE6', bold, align: 'left' }); y += size + 16; }
}

export class GlobeView extends CanvasApp {
  constructor(el, state, onChange) { super(el, state, onChange, GLOBE.initial()); this.start(); }
  draw() { const c = this.ctx(); if (c) drawGlobe(c, this.w, this.h, this.p); }
  renderBar() {
    const p = this.p;
    this.bar.innerHTML = `<div class="ab-row">${MONTHS.map(([, d, n]) => btn(`data-day="${d}"`, n, p.day === d)).join('')}
      ${btn('data-lat="23.5"', '臺灣（北回歸線）', p.lat === 23.5)}${btn('data-lat="66.5"', '北極圈', p.lat === 66.5)}${btn('data-lat="0"', '赤道', p.lat === 0)}${btn('data-a="labels"', '標示', p.labels)}</div>
      <div class="ab-row">${range('day', '日期', p.day, 1, 365, 1)}${range('lat', '緯度', p.lat, -90, 90, 0.5, '°')}</div>`;
  }
  onInput(t) { const b = t.parentElement.querySelector('b'); if (b) b.textContent = t.dataset.k === 'day' ? dateOf(+t.value) : t.value + '°'; }
  onButton(b) {
    if (b.dataset.day) this.change({ day: +b.dataset.day });
    else if (b.dataset.lat) this.change({ lat: +b.dataset.lat });
    else if (b.dataset.a === 'labels') this.change({ labels: !this.p.labels });
  }
  onPointer(kind, e) {
    if (kind === 'down') { this.canvas.setPointerCapture(e.pointerId); this.g = { x: e.clientX, y: e.clientY, rot: this.p.rot, tilt: this.p.tilt }; }
    else if (kind === 'move' && this.g) this.change({ rot: this.g.rot + (e.clientX - this.g.x) * 0.008, tilt: Math.max(-1.2, Math.min(1.2, this.g.tilt + (e.clientY - this.g.y) * 0.006)) }, false);
    else if (kind === 'up') this.g = null;
  }
}
GLOBE.View = GlobeView;
