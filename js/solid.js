/* 立體圖形頁：可以旋轉的立體、看不到的邊畫虛線、標頂點與長度、展開圖動畫、截面。
 * 參數存在房間的 files/{id}/solid，投影端和放映端看到的一樣；匯出筆記時也用同一套畫法。 */

export const SHAPES = {
  cube: { label: '正方體', dims: [['a', '邊長', 4]] },
  cuboid: { label: '長方體', dims: [['a', '長', 5], ['b', '寬', 3], ['c', '高', 3]] },
  prism: { label: '三角柱', dims: [['a', '底邊', 4], ['c', '高', 5]] },
  pyramid: { label: '四角錐', dims: [['a', '底邊', 4], ['c', '高', 4]] },
  tetra: { label: '正四面體', dims: [['a', '邊長', 5]] },
  cylinder: { label: '圓柱', dims: [['a', '半徑', 2], ['c', '高', 5]] },
  cone: { label: '圓錐', dims: [['a', '半徑', 2.5], ['c', '高', 5]] },
  sphere: { label: '球', dims: [['a', '半徑', 3]] }
};
export const SECTIONS = { off: '關', h: '水平', v: '直立', o: '斜切' };

export function defaultSolid(shape = 'cube') {
  const p = { shape, rx: 0.42, ry: 0.62, unfold: 0, section: 'off', cut: 0.5, labels: true, lengths: false };
  for (const [k, , v] of SHAPES[shape].dims) p[k] = v;
  return p;
}

/* ---------- 小型向量、矩陣 ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];   // 3x4，[R | t]
function mmul(A, B) {   // A∘B
  const r = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) r[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j];
    r[i * 4 + 3] = A[i * 4] * B[3] + A[i * 4 + 1] * B[7] + A[i * 4 + 2] * B[11] + A[i * 4 + 3];
  }
  return r;
}
const apply = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
const applyR = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[4] * p[0] + M[5] * p[1] + M[6] * p[2], M[8] * p[0] + M[9] * p[1] + M[10] * p[2]];
/** 繞著通過 p、方向 e 的直線轉 t */
function rotAbout(p, e, t) {
  const [x, y, z] = e, c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  const R = [x * x * C + c, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, y * y * C + c, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, z * z * C + c];
  const Rp = [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
  return [R[0], R[1], R[2], p[0] - Rp[0], R[3], R[4], R[5], p[1] - Rp[1], R[6], R[7], R[8], p[2] - Rp[2]];
}

/* ---------- 各種立體的網格 ---------- */
const ring = (n, r, y, off = 0) => Array.from({ length: n }, (_, i) => { const t = off + i / n * 2 * Math.PI; return [r * Math.cos(t), y, -r * Math.sin(t)]; });

function build(p) {
  const a = +p.a || 4, b = +p.b || 3, c = +p.c || 4;
  let V, F, names = null, tree = null, dims = [], curved = false;
  if (p.shape === 'cube' || p.shape === 'cuboid') {
    const X = p.shape === 'cube' ? a / 2 : a / 2, Y = p.shape === 'cube' ? a / 2 : c / 2, Z = p.shape === 'cube' ? a / 2 : b / 2;
    V = [[-X, -Y, Z], [X, -Y, Z], [X, -Y, -Z], [-X, -Y, -Z], [-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z]];
    F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    names = 'ABCDEFGH';
    dims = p.shape === 'cube' ? [[0, 1, a]] : [[0, 1, a], [1, 2, b], [1, 5, c]];
  } else if (p.shape === 'prism') {
    const r = a / Math.sqrt(3), B = ring(3, r, -c / 2, Math.PI / 2 + Math.PI / 3), T = ring(3, r, c / 2, Math.PI / 2 + Math.PI / 3);
    V = [...B, ...T];
    F = [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]];
    names = 'ABCDEF';
    dims = [[0, 1, a], [1, 4, c]];
  } else if (p.shape === 'pyramid') {
    const X = a / 2;
    V = [[-X, -c / 2, X], [X, -c / 2, X], [X, -c / 2, -X], [-X, -c / 2, -X], [0, c / 2, 0]];
    F = [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
    names = 'ABCDE';
    dims = [[0, 1, a], { from: [0, -c / 2, 0], to: [0, c / 2, 0], t: c }];
  } else if (p.shape === 'tetra') {
    const r = a / Math.sqrt(3), h = a * Math.sqrt(2 / 3);
    V = [...ring(3, r, -h / 3, Math.PI / 2 + Math.PI / 3), [0, h * 2 / 3, 0]];
    F = [[0, 1, 2], [0, 1, 3], [1, 2, 3], [2, 0, 3]];
    names = 'ABCD';
    dims = [[0, 1, a]];
  } else if (p.shape === 'cylinder' || p.shape === 'cone') {
    const n = 40, cone = p.shape === 'cone';
    V = cone ? [...ring(n, a, -c / 2, Math.PI / 2), [0, c / 2, 0]] : [...ring(n, a, -c / 2, Math.PI / 2), ...ring(n, a, c / 2, Math.PI / 2)];
    const base = Array.from({ length: n }, (_, i) => i);
    F = [base];
    if (!cone) F.push(base.map(i => i + n));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      F.push(cone ? [i, j, n] : [i, j, j + n, i + n]);
    }
    // 展開：側面一片接一片攤開（長方形、扇形），上底接在第一片側面
    // 從中間那一片往兩邊攤，底面、上底接在中間，展開圖左右對稱
    const s0 = cone ? 1 : 2, mid = s0 + Math.floor(n / 2);
    tree = new Array(F.length).fill(-1);
    tree[mid] = 0;
    for (let k = mid + 1; k < F.length; k++) tree[k] = k - 1;
    for (let k = mid - 1; k >= s0; k--) tree[k] = k + 1;
    if (!cone) tree[1] = mid;
    curved = true;
    dims = [{ from: [0, -c / 2, 0], to: [a, -c / 2, 0], t: a, tag: 'r' }, { from: cone ? [0, -c / 2, 0] : [a, -c / 2, 0], to: cone ? [0, c / 2, 0] : [a, c / 2, 0], t: c, tag: 'h' }];
  } else {
    const nu = 28, nv = 14;
    V = [[0, a, 0]];
    for (let j = 1; j < nv; j++) {
      const ph = j / nv * Math.PI;
      for (let i = 0; i < nu; i++) { const th = i / nu * 2 * Math.PI; V.push([a * Math.sin(ph) * Math.cos(th), a * Math.cos(ph), -a * Math.sin(ph) * Math.sin(th)]); }
    }
    V.push([0, -a, 0]);
    const at = (j, i) => 1 + (j - 1) * nu + (i % nu);
    F = [];
    for (let i = 0; i < nu; i++) F.push([0, at(1, i), at(1, i + 1)]);
    for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) F.push([at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i + 1)]);
    for (let i = 0; i < nu; i++) F.push([V.length - 1, at(nv - 1, i + 1), at(nv - 1, i)]);
    curved = true;
    dims = [{ from: [0, 0, 0], to: [a, 0, 0], t: a, tag: 'r' }];
  }
  // 每個面都讓法向量朝外（逆時針）
  const ctr = mul(V.reduce(add, [0, 0, 0]), 1 / V.length);
  F = F.map(f => {
    const n = newell(f.map(i => V[i]));
    const fc = mul(f.map(i => V[i]).reduce(add, [0, 0, 0]), 1 / f.length);
    return dot(n, sub(fc, ctr)) < 0 ? f.slice().reverse() : f;
  });
  return { V, F, names, tree, dims, curved, size: Math.max(...V.map(len)) };
}

function newell(P) {
  const n = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return unit(n);
}

const ekey = (i, j) => i < j ? i + '_' + j : j + '_' + i;

/** 邊：哪兩個面共用；兩面夾角大於 20° 的是「真的邊」 */
function edgesOf(mesh) {
  const E = new Map();
  mesh.F.forEach((f, fi) => f.forEach((v, k) => {
    const w = f[(k + 1) % f.length], key = ekey(v, w);
    if (!E.has(key)) E.set(key, { i: v, j: w, faces: [] });
    E.get(key).faces.push(fi);
  }));
  const N = mesh.F.map(f => newell(f.map(i => mesh.V[i])));
  for (const e of E.values()) e.feature = e.faces.length < 2 || dot(N[e.faces[0]], N[e.faces[1]]) < Math.cos(20 * Math.PI / 180);
  return { E, N };
}

/** 展開：每個面相對原位置的變換。沒有指定就從最下面那一面開始用廣度優先接起來 */
function unfoldMats(mesh, E, N, t) {
  const nF = mesh.F.length;
  let parent = mesh.tree;
  if (!parent) {
    parent = new Array(nF).fill(-2);
    const ys = mesh.F.map(f => f.reduce((s, i) => s + mesh.V[i][1], 0) / f.length);
    const root = ys.indexOf(Math.min(...ys));
    parent[root] = -1;
    const q = [root];
    while (q.length) {
      const f = q.shift();
      for (const e of E.values()) {
        if (!e.faces.includes(f)) continue;
        const g = e.faces.find(x => x !== f);
        if (g != null && parent[g] === -2) { parent[g] = f; q.push(g); }
      }
    }
  }
  const M = new Array(nF).fill(null);
  const get = f => {
    if (M[f]) return M[f];
    if (parent[f] < 0) return (M[f] = I());
    const pf = parent[f], shared = mesh.F[f].filter(v => mesh.F[pf].includes(v));
    const u = mesh.V[shared[0]], w = mesh.V[shared[1]], ax = unit(sub(w, u));
    const th = Math.atan2(dot(cross(N[f], N[pf]), ax), dot(N[f], N[pf]));
    return (M[f] = mmul(get(pf), rotAbout(u, ax, th * t)));
  };
  for (let f = 0; f < nF; f++) get(f);
  return M;
}

/* ---------- 畫 ---------- */
const easeIO = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

/** 把立體畫進 ctx（w × h 的區域） */
export function drawSolid(ctx, w, h, p) {
  const mesh = build(p);
  const { E, N } = edgesOf(mesh);
  const t = p.shape === 'sphere' ? 0 : easeIO(Math.max(0, Math.min(1, +p.unfold || 0)));
  const M = t > 0 ? unfoldMats(mesh, E, N, t) : null;
  // 展開時鏡頭慢慢轉到從上往下看
  const rx = (+p.rx || 0) + (1.25 - (+p.rx || 0)) * t * 0.85, ry = +p.ry || 0;
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  const view = q => { const x1 = q[0] * cy + q[2] * sy, z1 = -q[0] * sy + q[2] * cy; return [x1, q[1] * cx - z1 * sx, q[1] * sx + z1 * cx]; };
  const spread = t > 0 ? 1 + t * 1.6 : 1;
  const k = Math.min(w, h) * 0.3 / (mesh.size * spread);
  const D = mesh.size * 7;
  const proj = q => { const v = view(q), f = D / (D - v[2]); return [w * 0.54 + v[0] * k * f, h * 0.46 - v[1] * k * f, v[2]]; };
  // 展開時整體往中間移：用所有面的中心算
  let shift = [0, 0];
  const faceV = mesh.F.map((f, fi) => f.map(i => M ? apply(M[fi], mesh.V[i]) : mesh.V[i]));
  if (M) {
    const all = faceV.flat().map(proj);
    const xs = all.map(q => q[0]), ys = all.map(q => q[1]);
    shift = [w * 0.54 - (Math.min(...xs) + Math.max(...xs)) / 2, h * 0.46 - (Math.min(...ys) + Math.max(...ys)) / 2];
  }
  const P2 = q => { const r = proj(q); return [r[0] + shift[0], r[1] + shift[1], r[2]]; };

  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const light = unit([-0.4, 0.75, 0.6]);
  const faces = faceV.map((pts, fi) => {
    const s = pts.map(P2);
    let area = 0;
    for (let i = 0; i < s.length; i++) { const a = s[i], b = s[(i + 1) % s.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const n = M ? applyR(M[fi], N[fi]) : N[fi];
    return { fi, s, z: s.reduce((m, q) => m + q[2], 0) / s.length, front: area < 0, shade: Math.abs(dot(unit(view(n)), light)) };
  });
  faces.sort((a, b) => a.z - b.z);
  const lw = Math.max(1.6, Math.min(w, h) / 380);
  for (const f of faces) {
    ctx.beginPath();
    f.s.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    const l = 0.55 + 0.45 * f.shade;
    ctx.fillStyle = `rgba(${Math.round(150 + 90 * l)}, ${Math.round(190 + 55 * l)}, ${Math.round(215 + 35 * l)}, ${mesh.curved && !M ? 0.82 : 0.55})`;
    ctx.fill();
    if (M && !mesh.curved) { ctx.strokeStyle = '#2B2A27'; ctx.lineWidth = lw; ctx.stroke(); }
  }
  if (M) {
    // 曲面展開：只描外框，不描每一小片
    if (mesh.curved) {
      ctx.strokeStyle = '#2B2A27'; ctx.lineWidth = lw;
      for (const e of E.values()) {
        const [f1, f2] = e.faces;
        const a1 = faceV[f1][mesh.F[f1].indexOf(e.i)], b1 = faceV[f1][mesh.F[f1].indexOf(e.j)];
        const a2 = f2 != null ? faceV[f2][mesh.F[f2].indexOf(e.i)] : null, b2 = f2 != null ? faceV[f2][mesh.F[f2].indexOf(e.j)] : null;
        const split = !a2 || len(sub(a1, a2)) + len(sub(b1, b2)) > mesh.size * 1e-3;
        if (!split && !e.feature) continue;
        for (const [A, B] of split && a2 ? [[a1, b1], [a2, b2]] : [[a1, b1]]) {
          const pa = P2(A), pb = P2(B);
          ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
        }
      }
    }
  } else {
    // 邊：看得到的實線，看不到的虛線；曲面只畫輪廓線
    const front = new Array(mesh.F.length);
    for (const f of faces) front[f.fi] = f.front;
    const S = mesh.V.map(P2);
    for (const e of E.values()) {
      const vis = e.faces.some(fi => front[fi]);
      const sil = e.faces.length === 2 && front[e.faces[0]] !== front[e.faces[1]];
      if (!e.feature && !sil) continue;
      ctx.beginPath(); ctx.moveTo(S[e.i][0], S[e.i][1]); ctx.lineTo(S[e.j][0], S[e.j][1]);
      ctx.strokeStyle = vis ? '#2B2A27' : 'rgba(43, 42, 39, 0.55)';
      ctx.lineWidth = vis ? lw * 1.3 : lw;
      ctx.setLineDash(vis ? [] : [lw * 4, lw * 3.5]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (p.section && p.section !== 'off') drawSection(ctx, mesh, E, p, P2, lw);
    if (p.lengths) drawDims(ctx, mesh, P2, lw, w, h);
    if (p.labels && mesh.names) {
      const ctr = [0, 0, 0];
      ctx.font = `700 ${Math.round(Math.min(w, h) / 24)}px "Noto Sans TC", sans-serif`;
      ctx.fillStyle = '#2B2A27'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      mesh.V.forEach((v, i) => {
        const out = P2(add(v, mul(unit(sub(v, ctr)), mesh.size * 0.14)));
        ctx.fillText(mesh.names[i], out[0], out[1]);
      });
    }
  }
  ctx.restore();
}

function drawSection(ctx, mesh, E, p, P2, lw) {
  const cut = Math.max(0, Math.min(1, +p.cut || 0.5));
  const n = p.section === 'h' ? [0, 1, 0] : p.section === 'v' ? [1, 0, 0] : unit([0.55, 1, 0.35]);
  // 平面在立體的範圍內移動
  const ds = mesh.V.map(v => dot(v, n));
  const lo = Math.min(...ds), hi = Math.max(...ds);
  const d = lo + (hi - lo) * (0.02 + 0.96 * cut);
  const pts = [];
  for (const e of E.values()) {
    const A = mesh.V[e.i], B = mesh.V[e.j], da = dot(A, n) - d, db = dot(B, n) - d;
    if (da === 0) pts.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) pts.push(add(A, mul(sub(B, A), da / (da - db))));
  }
  if (pts.length < 3) return;
  // 在平面上排成一圈（凸多邊形）
  const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u);
  const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
  pts.sort((a, b) => Math.atan2(dot(sub(a, c), v), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), v), dot(sub(b, c), u)));
  const S = pts.map(P2);
  ctx.beginPath();
  S.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = 'rgba(242, 153, 74, 0.55)';
  ctx.fill();
  ctx.strokeStyle = '#C8621A'; ctx.lineWidth = lw * 1.4; ctx.stroke();
}

function drawDims(ctx, mesh, P2, lw, w, h) {
  ctx.font = `700 ${Math.round(Math.min(w, h) / 28)}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const C = [0, 0, 0];
  for (const d of mesh.dims) {
    let A, B, txt;
    if (Array.isArray(d)) { A = mesh.V[d[0]]; B = mesh.V[d[1]]; txt = fmt(d[2]); }
    else {
      A = d.from; B = d.to; txt = (d.tag ? d.tag + ' = ' : '') + fmt(d.t);
      const a = P2(A), b = P2(B);
      ctx.strokeStyle = '#C8621A'; ctx.lineWidth = lw * 1.2; ctx.setLineDash([lw * 3, lw * 2.5]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
    }
    const m = mul(add(A, B), 0.5), out = add(m, mul(unit(sub(m, C)), mesh.size * 0.16));
    const q = P2(Array.isArray(d) ? out : add(m, [0, mesh.size * 0.06, 0]));
    const tw = ctx.measureText(txt).width + 14, th = Math.min(w, h) / 22;
    ctx.fillStyle = 'rgba(255, 250, 240, 0.9)';
    ctx.fillRect(q[0] - tw / 2, q[1] - th / 2, tw, th);
    ctx.fillStyle = '#B5521A';
    ctx.fillText(txt, q[0], q[1]);
  }
}
const fmt = x => String(Math.round(x * 10) / 10);

/* ---------- 頁面上的元件：畫布＋控制列 ---------- */
export class SolidView {
  /** onChange(參數)：自己改了參數，送到房間 */
  constructor(el, params, onChange) {
    this.el = el; this.onChange = onChange;
    this.p = { ...defaultSolid(params && params.shape), ...(params || {}) };
    this.canvas = document.createElement('canvas');
    el.appendChild(this.canvas);
    this.bar = document.createElement('div');
    this.bar.className = 'solid-bar';
    el.appendChild(this.bar);
    this.#bindDrag();
    new ResizeObserver(() => this.draw()).observe(el);
    this.renderBar();
    this.draw();
  }
  set(params) {
    if (!params || performance.now() - (this.localAt || 0) < 600) return;
    this.p = { ...this.p, ...params };
    this.renderBar(); this.draw();
  }
  draw() {
    const r = this.el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d);
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#FDFBF7'; ctx.fillRect(0, 0, r.width, r.height);
    drawSolid(ctx, r.width, r.height, this.p);
  }
  #change(patch, bar = true) {
    Object.assign(this.p, patch);
    this.localAt = performance.now();
    this.draw();
    if (bar) this.renderBar();
    clearTimeout(this.sendT);
    const now = performance.now();
    if (now - (this.sentAt || 0) > 90) { this.sentAt = now; this.onChange && this.onChange({ ...this.p }); }
    else this.sendT = setTimeout(() => { this.sentAt = performance.now(); this.onChange && this.onChange({ ...this.p }); }, 90);
  }
  #bindDrag() {
    let s = null;
    this.canvas.addEventListener('pointerdown', e => {
      e.stopPropagation();
      this.canvas.setPointerCapture(e.pointerId);
      s = { x: e.clientX, y: e.clientY, rx: this.p.rx, ry: this.p.ry, id: e.pointerId };
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!s || e.pointerId !== s.id) return;
      const k = 0.008;
      this.#change({ ry: s.ry + (e.clientX - s.x) * k, rx: Math.max(-1.5, Math.min(1.5, s.rx - (e.clientY - s.y) * k)) }, false);
    });
    const up = e => { if (s && e.pointerId === s.id) s = null; };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
  }
  renderBar() {
    if (!SHAPES[this.p.shape]) this.p.shape = 'cube';
    const p = this.p, sh = SHAPES[p.shape];
    if (this.barOpen == null) this.barOpen = true;
    this.bar.classList.toggle('closed', !this.barOpen);
    this.bar.innerHTML = this.barOpen ? `
      <div class="sb-row">${Object.entries(SHAPES).map(([k, v]) => `<button type="button" data-shape="${k}" aria-pressed="${k === p.shape}">${v.label}</button>`).join('')}</div>
      <div class="sb-row">
        ${sh.dims.map(([k, label]) => `<label class="sb-range">${label}<input type="range" min="1" max="8" step="0.5" value="${+p[k] || 1}" data-dim="${k}"><b>${+p[k] || 1}</b></label>`).join('')}
      </div>
      <div class="sb-row">
        ${mesh_hasNames(p.shape) ? `<button type="button" data-flag="labels" aria-pressed="${!!p.labels}">頂點</button>` : ''}
        <button type="button" data-flag="lengths" aria-pressed="${!!p.lengths}">長度</button>
        ${p.shape !== 'sphere' ? `<button type="button" data-act="unfold" aria-pressed="${p.unfold > 0.5}">${p.unfold > 0.5 ? '摺回去' : '展開圖'}</button>
        <label class="sb-range">展開<input type="range" min="0" max="1" step="0.01" value="${+p.unfold || 0}" data-dim="unfold"></label>` : ''}
      </div>
      <div class="sb-row">
        <span class="sb-lab">截面</span>${Object.entries(SECTIONS).map(([k, v]) => `<button type="button" data-sec="${k}" aria-pressed="${(p.section || 'off') === k}">${v}</button>`).join('')}
        ${p.section && p.section !== 'off' ? `<label class="sb-range">位置<input type="range" min="0" max="1" step="0.01" value="${+p.cut || 0.5}" data-dim="cut"></label>` : ''}
      </div>
      <button type="button" class="sb-toggle" data-act="bar" aria-label="收起控制列">收起</button>` :
      '<button type="button" class="sb-toggle" data-act="bar" aria-label="打開控制列">調整</button>';
    this.bar.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.shape) this.#change({ ...defaultSolid(b.dataset.shape), rx: p.rx, ry: p.ry, labels: p.labels, lengths: p.lengths });
      else if (b.dataset.flag) this.#change({ [b.dataset.flag]: !p[b.dataset.flag] });
      else if (b.dataset.sec) this.#change({ section: b.dataset.sec, unfold: 0 });
      else if (b.dataset.act === 'bar') { this.barOpen = !this.barOpen; this.renderBar(); }
      else if (b.dataset.act === 'unfold') this.#animate(p.unfold > 0.5 ? 0 : 1);
    };
    this.bar.oninput = e => {
      const k = e.target.dataset.dim;
      if (!k) return;
      const v = +e.target.value;
      const patch = { [k]: v };
      if (k === 'unfold' && v > 0) patch.section = 'off';
      this.#change(patch, false);
      const out = e.target.parentElement.querySelector('b');
      if (out) out.textContent = v;
    };
    this.bar.onchange = () => this.renderBar();
    this.bar.addEventListener('pointerdown', e => e.stopPropagation());
  }
  #animate(to) {
    cancelAnimationFrame(this.anim);
    const from = this.p.unfold, t0 = performance.now(), dur = 2200 * Math.abs(to - from) + 200;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      this.#change({ unfold: from + (to - from) * k, section: 'off' }, k === 1);
      if (k < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }
}
const mesh_hasNames = s => !['cylinder', 'cone', 'sphere'].includes(s);
