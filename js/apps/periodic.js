/* 週期表：點元素看詳細資料（原子量、類別、電子組態、電子殼層），可以只亮某一類。 */
import { CanvasApp, btn, text } from '../appkit.js';

const RAW = `H 氫 1.008|He 氦 4.003|Li 鋰 6.94|Be 鈹 9.012|B 硼 10.81|C 碳 12.01|N 氮 14.01|O 氧 16.00|F 氟 19.00|Ne 氖 20.18|Na 鈉 22.99|Mg 鎂 24.31|Al 鋁 26.98|Si 矽 28.09|P 磷 30.97|S 硫 32.06|Cl 氯 35.45|Ar 氬 39.95|K 鉀 39.10|Ca 鈣 40.08|Sc 鈧 44.96|Ti 鈦 47.87|V 釩 50.94|Cr 鉻 52.00|Mn 錳 54.94|Fe 鐵 55.85|Co 鈷 58.93|Ni 鎳 58.69|Cu 銅 63.55|Zn 鋅 65.38|Ga 鎵 69.72|Ge 鍺 72.63|As 砷 74.92|Se 硒 78.97|Br 溴 79.90|Kr 氪 83.80|Rb 銣 85.47|Sr 鍶 87.62|Y 釔 88.91|Zr 鋯 91.22|Nb 鈮 92.91|Mo 鉬 95.95|Tc 鎝 [98]|Ru 釕 101.1|Rh 銠 102.9|Pd 鈀 106.4|Ag 銀 107.9|Cd 鎘 112.4|In 銦 114.8|Sn 錫 118.7|Sb 銻 121.8|Te 碲 127.6|I 碘 126.9|Xe 氙 131.3|Cs 銫 132.9|Ba 鋇 137.3|La 鑭 138.9|Ce 鈰 140.1|Pr 鐠 140.9|Nd 釹 144.2|Pm 鉕 [145]|Sm 釤 150.4|Eu 銪 152.0|Gd 釓 157.3|Tb 鋱 158.9|Dy 鏑 162.5|Ho 鈥 164.9|Er 鉺 167.3|Tm 銩 168.9|Yb 鐿 173.0|Lu 鎦 175.0|Hf 鉿 178.5|Ta 鉭 180.9|W 鎢 183.8|Re 錸 186.2|Os 鋨 190.2|Ir 銥 192.2|Pt 鉑 195.1|Au 金 197.0|Hg 汞 200.6|Tl 鉈 204.4|Pb 鉛 207.2|Bi 鉍 209.0|Po 釙 [209]|At 砈 [210]|Rn 氡 [222]|Fr 鍅 [223]|Ra 鐳 [226]|Ac 錒 [227]|Th 釷 232.0|Pa 鏷 231.0|U 鈾 238.0|Np 錼 [237]|Pu 鈽 [244]|Am 鋂 [243]|Cm 鋦 [247]|Bk 鉳 [247]|Cf 鉲 [251]|Es 鑀 [252]|Fm 鐨 [257]|Md 鍆 [258]|No 鍩 [259]|Lr 鐒 [262]|Rf 鑪 [267]|Db 𨧀 [268]|Sg 𨭎 [269]|Bh 𨨏 [270]|Hs 𨭆 [277]|Mt 䥑 [278]|Ds 鐽 [281]|Rg 錀 [282]|Cn 鎶 [285]|Nh 鉨 [286]|Fl 鈇 [289]|Mc 鏌 [290]|Lv 鉝 [293]|Ts 鿬 [294]|Og 鿫 [294]`;

const CATS = {
  am: ['鹼金屬', '#F4A261'], ae: ['鹼土金屬', '#F6C177'], tm: ['過渡金屬', '#E9C46A'], pt: ['其他金屬', '#B8D8BA'],
  md: ['類金屬', '#9CC5A1'], nm: ['非金屬', '#8ECAE6'], hl: ['鹵素', '#A0C4FF'], ng: ['惰性氣體', '#CDB4DB'],
  la: ['鑭系', '#FFB4A2'], ac: ['錒系', '#F4ACB7']
};
const SET = (s, c) => s.split(',').map(Number).forEach(z => { CAT[z] = c; });
const CAT = {};
SET('1,6,7,8,15,16,34', 'nm'); SET('2,10,18,36,54,86,118', 'ng'); SET('3,11,19,37,55,87', 'am'); SET('4,12,20,38,56,88', 'ae');
SET('5,14,32,33,51,52', 'md'); SET('9,17,35,53,85,117', 'hl'); SET('13,31,49,50,81,82,83,84,113,114,115,116', 'pt');
for (let z = 21; z <= 30; z++) CAT[z] = 'tm'; for (let z = 39; z <= 48; z++) CAT[z] = 'tm'; for (let z = 72; z <= 80; z++) CAT[z] = 'tm'; for (let z = 104; z <= 112; z++) CAT[z] = 'tm';
for (let z = 57; z <= 71; z++) CAT[z] = 'la'; for (let z = 89; z <= 103; z++) CAT[z] = 'ac';

export const ELEMENTS = RAW.split('|').map((s, i) => { const [sym, name, mass] = s.split(' '); const z = i + 1; return { z, sym, name, mass, cat: CAT[z], ...pos(z) }; });

/** 在表上的位置：col 1–18、row 1–7；鑭系、錒系放在下面第 9、10 列 */
function pos(z) {
  if (z === 1) return { col: 1, row: 1 };
  if (z === 2) return { col: 18, row: 1 };
  const block = (start, row) => {
    const k = z - start;
    if (k < 2) return { col: k + 1, row };
    return { col: k + 11, row };
  };
  if (z <= 10) return block(3, 2);
  if (z <= 18) return block(11, 3);
  if (z <= 36) return { col: z - 18, row: 4 };
  if (z <= 54) return { col: z - 36, row: 5 };
  if (z <= 56) return { col: z - 54, row: 6 };
  if (z <= 71) return { col: z - 54, row: 9, fblock: true };
  if (z <= 86) return { col: z - 68, row: 6 };
  if (z <= 88) return { col: z - 86, row: 7 };
  if (z <= 103) return { col: z - 86, row: 10, fblock: true };
  return { col: z - 100, row: 7 };
}

/* 電子組態：依 Madelung 規則填，加上常見的例外 */
const ORB = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'];
const CAP = { s: 2, p: 6, d: 10, f: 14 };
const EXC = { 24: { '4s': 1, '3d': 5 }, 29: { '4s': 1, '3d': 10 }, 41: { '5s': 1, '4d': 4 }, 42: { '5s': 1, '4d': 5 }, 44: { '5s': 1, '4d': 7 }, 45: { '5s': 1, '4d': 8 }, 46: { '5s': 0, '4d': 10 }, 47: { '5s': 1, '4d': 10 }, 57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 }, 64: { '4f': 7, '5d': 1 }, 78: { '6s': 1, '5d': 9 }, 79: { '6s': 1, '5d': 10 }, 89: { '5f': 0, '6d': 1 }, 90: { '5f': 0, '6d': 2 }, 91: { '5f': 2, '6d': 1 }, 92: { '5f': 3, '6d': 1 }, 93: { '5f': 4, '6d': 1 }, 96: { '5f': 7, '6d': 1 } };
const SUP = n => String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
function fill(z) {
  const occ = {};
  let left = z;
  for (const o of ORB) { const n = Math.min(left, CAP[o[1]]); occ[o] = n; left -= n; if (!left) break; }
  if (EXC[z]) Object.assign(occ, EXC[z]);
  return occ;
}
const NOBLE = [[86, 'Rn'], [54, 'Xe'], [36, 'Kr'], [18, 'Ar'], [10, 'Ne'], [2, 'He']];
export function config(z) {
  const occ = fill(z);
  const core = NOBLE.find(([n]) => n < z);
  const coreOcc = core ? fill(core[0]) : {};
  const order = Object.keys(occ).filter(o => occ[o] > 0 && occ[o] !== coreOcc[o]).sort((a, b) => (+a[0] - +b[0]) || ('spdf'.indexOf(a[1]) - 'spdf'.indexOf(b[1])));
  return (core ? `[${core[1]}] ` : '') + order.map(o => o + SUP(occ[o])).join(' ');
}
export function shells(z) {
  const occ = fill(z), sh = [];
  for (const o in occ) { const n = +o[0]; sh[n - 1] = (sh[n - 1] || 0) + occ[o]; }
  return sh.filter(x => x != null).join(', ');
}

export const PERIODIC = { label: '週期表', field: 'pt', initial: () => ({ sel: 6, only: '' }), draw: (ctx, w, h, s) => drawTable(ctx, w, h, s || {}) };

function layout(w, h) {
  // 下面留給分類按鈕
  const H = h - 74, cw = Math.min(w / 18.6, H / 10.1), x0 = (w - cw * 18) / 2, y0 = (H - cw * 9.6) / 2 + cw * 0.3;
  const at = (col, row) => [x0 + (col - 1) * cw, y0 + (row - 1) * cw - (row >= 9 ? cw * 0.7 : 0)];
  return { cw, x0, y0, at };
}

function drawTable(ctx, w, h, s) {
  ctx.fillStyle = '#FDFBF7'; ctx.fillRect(0, 0, w, h);
  const L = layout(w, h), cw = L.cw;
  for (const e of ELEMENTS) {
    const [x, y] = L.at(e.col, e.row);
    const dim = s.only && s.only !== e.cat;
    const on = e.z === s.sel;
    ctx.globalAlpha = dim ? 0.22 : 1;
    ctx.fillStyle = CATS[e.cat][1];
    ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, cw - 3, cw - 3, cw * 0.08); ctx.fill();
    if (on) { ctx.lineWidth = 3; ctx.strokeStyle = '#2B2A27'; ctx.stroke(); }
    text(ctx, String(e.z), x + cw * 0.1, y + cw * 0.16, { size: cw * 0.17, color: '#3F3D38' });
    text(ctx, e.sym, x + cw / 2, y + cw * 0.47, { size: cw * 0.34, bold: true, align: 'center' });
    text(ctx, e.name, x + cw / 2, y + cw * 0.79, { size: cw * 0.2, align: 'center', color: '#3F3D38' });
    ctx.globalAlpha = 1;
  }
  // 第 3 族的鑭系、錒系位置
  for (const [row, label] of [[6, '57–71'], [7, '89–103']]) {
    const [x, y] = L.at(3, row);
    ctx.setLineDash([4, 4]); ctx.strokeStyle = '#B5AFA3'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 2, y + 2, cw - 4, cw - 4); ctx.setLineDash([]);
    text(ctx, label, x + cw / 2, y + cw / 2, { size: cw * 0.17, align: 'center', color: '#8A857C' });
  }
  // 族、週期編號
  for (let g = 1; g <= 18; g++) { const [x] = L.at(g, 1); text(ctx, String(g), x + cw / 2, L.y0 - cw * 0.18, { size: cw * 0.17, align: 'center', color: '#9A958B' }); }
  for (let p = 1; p <= 7; p++) { const [, y] = L.at(1, p); text(ctx, String(p), L.x0 - cw * 0.2, y + cw / 2, { size: cw * 0.17, align: 'center', color: '#9A958B' }); }
  // 詳細資料放在上面中間的空位（第 3–12 族、第 1–3 週期）
  const e = ELEMENTS[(s.sel || 1) - 1];
  if (e) {
    const [x, y] = L.at(3, 1), bw = cw * 10, bh = cw * 2.8;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = CATS[e.cat][1]; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(x + cw * 0.2, y + 4, bw - cw * 0.4, bh, 10); ctx.fill(); ctx.stroke();
    const tx = x + cw * 0.5;
    text(ctx, e.sym, tx, y + bh * 0.42, { size: cw * 1.1, bold: true });
    const sx = tx + cw * 1.55;
    text(ctx, `${e.z}　${e.name}`, sx, y + cw * 0.55, { size: cw * 0.42, bold: true });
    text(ctx, `${CATS[e.cat][0]}　第 ${e.row >= 9 ? (e.row === 9 ? 6 : 7) : e.row} 週期${e.fblock ? '' : `　第 ${e.col} 族`}`, sx, y + cw * 1.08, { size: cw * 0.25, color: '#4A4740' });
    text(ctx, `原子量 ${e.mass}`, sx, y + cw * 1.5, { size: cw * 0.25, color: '#4A4740' });
    text(ctx, `電子組態 ${config(e.z)}`, sx, y + cw * 1.92, { size: cw * 0.25, color: '#4A4740' });
    text(ctx, `各層電子數 ${shells(e.z)}`, sx, y + cw * 2.34, { size: cw * 0.25, color: '#4A4740' });
  }
  return L;
}

export class PeriodicView extends CanvasApp {
  constructor(el, state, onChange) { super(el, state, onChange, PERIODIC.initial()); this.start(); }
  draw() { const c = this.ctx(); if (c) this.L = drawTable(c, this.w, this.h, this.p); }
  renderBar() {
    this.bar.innerHTML = `<div class="ab-row">${btn('data-only=""', '全部', !this.p.only)}${Object.entries(CATS).map(([k, [n, col]]) => btn(`data-only="${k}" style="--chip:${col}"`, n, this.p.only === k)).join('')}</div>`;
  }
  onButton(b) { if ('only' in b.dataset) this.change({ only: this.p.only === b.dataset.only ? '' : b.dataset.only }); }
  onPointer(kind, e) {
    if (kind !== 'down' || !this.L) return;
    const [x, y] = this.local(e), { cw, at } = this.L;
    const hit = ELEMENTS.find(el => { const [ex, ey] = at(el.col, el.row); return x >= ex && x < ex + cw && y >= ey && y < ey + cw; });
    if (hit) this.change({ sel: hit.z }, false);
  }
}
PERIODIC.View = PeriodicView;
