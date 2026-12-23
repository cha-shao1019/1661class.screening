/* 機率模擬：擲骰子（點數和）或丟硬幣（正面個數），次數越多，長條越接近理論值。 */
import { CanvasApp, btn, text } from '../appkit.js';

export const PROB = { label: '機率模擬', field: 'prob', initial: () => ({ kind: 'dice', n: 2, counts: {}, trials: 0, last: [] }), draw: (ctx, w, h, s) => drawProb(ctx, w, h, { ...PROB.initial(), ...(s || {}) }) };

function outcomes(p) {
  // 每個結果的理論機率
  const faces = p.kind === 'dice' ? 6 : 2;
  let dist = { 0: 1 };
  for (let i = 0; i < p.n; i++) {
    const nd = {};
    for (const k in dist) for (let f = 0; f < faces; f++) { const v = +k + (p.kind === 'dice' ? f + 1 : f); nd[v] = (nd[v] || 0) + dist[k] / faces; }
    dist = nd;
  }
  return dist;
}

function drawProb(ctx, w, h, p) {
  ctx.fillStyle = '#FDFBF7'; ctx.fillRect(0, 0, w, h);
  const dist = outcomes(p), keys = Object.keys(dist).map(Number).sort((a, b) => a - b);
  const gx = 80, gy = 150, gw = w - 160, gh = h - gy - 90;
  const maxP = Math.max(...keys.map(k => Math.max(dist[k], p.trials ? (p.counts[k] || 0) / p.trials : 0))) * 1.15;
  const bw = gw / keys.length;
  ctx.strokeStyle = '#3F3D38'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + gh); ctx.lineTo(gx + gw, gy + gh); ctx.stroke();
  for (let t = 0; t <= 4; t++) { const v = maxP * t / 4, y = gy + gh - gh * t / 4; text(ctx, (v * 100).toFixed(0) + '%', gx - 10, y, { size: 13, align: 'right', color: '#8A857C' }); ctx.strokeStyle = '#ECE7DD'; ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gw, y); ctx.stroke(); }
  keys.forEach((k, i) => {
    const x = gx + i * bw, obs = p.trials ? (p.counts[k] || 0) / p.trials : 0;
    ctx.fillStyle = '#F2994A'; const hh = obs / maxP * gh; ctx.fillRect(x + bw * 0.15, gy + gh - hh, bw * 0.7, hh);
    const ty = gy + gh - dist[k] / maxP * gh;
    ctx.strokeStyle = '#2F6FDE'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + bw * 0.08, ty); ctx.lineTo(x + bw * 0.92, ty); ctx.stroke();
    text(ctx, String(k), x + bw / 2, gy + gh + 18, { size: Math.min(16, bw * 0.5), align: 'center' });
  });
  text(ctx, p.kind === 'dice' ? `${p.n} 顆骰子的點數和` : `${p.n} 枚硬幣的正面數`, gx, 40, { size: 22, bold: true });
  text(ctx, `已試 ${p.trials} 次`, gx, 74, { size: 17, color: '#4A4740' });
  ctx.fillStyle = '#F2994A'; ctx.fillRect(gx + 160, 66, 22, 14); text(ctx, '實際比例', gx + 188, 74, { size: 15 });
  ctx.fillStyle = '#2F6FDE'; ctx.fillRect(gx + 290, 71, 22, 4); text(ctx, '理論機率', gx + 318, 74, { size: 15 });
  // 最後一次的結果
  const last = p.last || [];
  last.forEach((v, i) => {
    const x = w - 80 - (last.length - 1 - i) * 66, y = 50;
    if (p.kind === 'dice') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2B2A27'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 26, y - 26, 52, 52, 9); ctx.fill(); ctx.stroke();
      const pip = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[v];
      ctx.fillStyle = v === 1 ? '#C2255C' : '#2B2A27';
      for (const [a, b] of pip) { ctx.beginPath(); ctx.arc(x + a * 13, y + b * 13, v === 1 ? 7 : 5, 0, 2 * Math.PI); ctx.fill(); }
    } else {
      ctx.fillStyle = v ? '#E9C46A' : '#C9C2B4'; ctx.beginPath(); ctx.arc(x, y, 26, 0, 2 * Math.PI); ctx.fill();
      text(ctx, v ? '正' : '反', x, y, { size: 20, align: 'center', bold: true });
    }
  });
}

export class ProbView extends CanvasApp {
  constructor(el, state, onChange) { super(el, state, onChange, PROB.initial()); this.start(); }
  draw() { const c = this.ctx(); if (c) drawProb(c, this.w, this.h, this.p); }
  renderBar() {
    const p = this.p, max = p.kind === 'dice' ? 4 : 10;
    this.bar.innerHTML = `<div class="ab-row">${btn('data-kind="dice"', '骰子', p.kind === 'dice')}${btn('data-kind="coin"', '硬幣', p.kind === 'coin')}
      <span class="ab-lab">個數</span>${Array.from({ length: max }, (_, i) => btn(`data-n="${i + 1}"`, String(i + 1), p.n === i + 1)).join('')}</div>
      <div class="ab-row">${[1, 10, 100, 1000].map(k => btn(`data-roll="${k}"`, `擲 ${k} 次`)).join('')}${btn('data-a="reset"', '重來')}</div>`;
  }
  onButton(b) {
    const d = b.dataset;
    if (d.kind) this.change({ kind: d.kind, n: d.kind === 'dice' ? 2 : 3, counts: {}, trials: 0, last: [] });
    else if (d.n) this.change({ n: +d.n, counts: {}, trials: 0, last: [] });
    else if (d.a === 'reset') this.change({ counts: {}, trials: 0, last: [] });
    else if (d.roll) {
      const counts = { ...this.p.counts }, k = +d.roll;
      let last = [];
      for (let t = 0; t < k; t++) {
        last = Array.from({ length: this.p.n }, () => this.p.kind === 'dice' ? 1 + Math.floor(Math.random() * 6) : Math.random() < 0.5 ? 1 : 0);
        const s = last.reduce((a, b) => a + b, 0);
        counts[s] = (counts[s] || 0) + 1;
      }
      this.change({ counts, trials: this.p.trials + k, last }, false);
    }
  }
}
PROB.View = ProbView;
