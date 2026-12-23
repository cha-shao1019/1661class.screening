/* 數學繪圖板：像 GeoGebra 那樣打指令，左邊是代數清單，右邊是 2D 或 3D 圖。
 * 內容存在房間的 files/{id}/math：{ mode, lines: [{ s, hide }], …視角 }，每次都從指令重新算，兩邊看到的一樣。
 * 指令說明見 HELP。 */

/* ================= 運算式 ================= */
const FUNCS1 = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil,
  round: Math.round, sign: Math.sign, sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x), cot: x => 1 / Math.tan(x)
};
const CONSTS = { pi: Math.PI, e: Math.E };
const RESERVED = new Set(['x', 'y', 'z', 't']);

function normalize(s) {
  return String(s)
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[，]/g, ',').replace(/[＝]/g, '=').replace(/[：]/g, ':')
    .replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/√/g, 'sqrt')
    .replace(/[⋅•]/g, '·').replace(/\*\*/g, '^').replace(/θ/g, 'θ');
}

function tokenize(src) {
  const s = normalize(src), out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: parseFloat(num[1]) }); i += num[1].length; continue; }
    const id = /^([A-Za-zα-ωΑ-Ω_][A-Za-z0-9α-ωΑ-Ω_]*'*)/.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[1] }); i += id[1].length; continue; }
    if ('+-*/^(),=:|×·°<>[]'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`看不懂「${c}」`);
  }
  return out;
}

function parse(src) {
  const T = tokenize(src);
  let i = 0;
  const peek = () => T[i], next = () => T[i++];
  const isOp = v => T[i] && T[i].t === 'op' && T[i].v === v;
  const expect = v => { if (!isOp(v)) throw new Error(`少了「${v}」`); i++; };
  let absDepth = 0;
  function add() {
    let a = mul();
    while (isOp('+') || isOp('-')) { const op = next().v; a = { op, a, b: mul() }; }
    return a;
  }
  function startsPrimary() {
    const t = peek();
    if (!t) return false;
    if (t.t === 'num' || t.t === 'id') return true;
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) return true;
    if (t.t === 'op' && t.v === '|' && absDepth === 0) return true;
    return false;
  }
  function mul() {
    let a = unary();
    for (;;) {
      if (isOp('*') || isOp('/') || isOp('×') || isOp('·')) { const op = next().v; a = { op, a, b: unary() }; continue; }
      if (startsPrimary()) { a = { op: '*', a, b: unary(), imp: true }; continue; }
      return a;
    }
  }
  function unary() {
    if (isOp('-')) { next(); return { neg: unary() }; }
    if (isOp('+')) { next(); return unary(); }
    return pow();
  }
  function pow() {
    let a = post();
    if (isOp('^')) { next(); a = { op: '^', a, b: unary() }; }
    return a;
  }
  function post() {
    let a = primary();
    while (isOp('°')) { next(); a = { op: '*', a, b: { n: Math.PI / 180 } }; }
    return a;
  }
  function primary() {
    const t = next();
    if (!t) throw new Error('算式不完整');
    if (t.t === 'num') return { n: t.v };
    if (t.t === 'id') {
      if (isOp('(')) {
        next();
        const args = [];
        if (!isOp(')')) { args.push(add()); while (isOp(',')) { next(); args.push(add()); } }
        expect(')');
        return { call: t.v, args };
      }
      return { id: t.v };
    }
    if (t.v === '(' || t.v === '[') {
      const close = t.v === '(' ? ')' : ']';
      const items = [add()];
      while (isOp(',')) { next(); items.push(add()); }
      expect(close);
      return items.length > 1 ? { tup: items } : items[0];
    }
    if (t.v === '|') {
      absDepth++;
      const e = add();
      absDepth--;
      expect('|');
      return { abs: e };
    }
    throw new Error(`這裡不該有「${t.v}」`);
  }
  const node = add();
  if (i < T.length) throw new Error(`多了「${T[i].v}」`);
  return node;
}

/* ================= 向量小工具 ================= */
const V3 = v => [v[0] || 0, v[1] || 0, v.length > 2 ? v[2] : 0];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const vunit = a => { const l = vlen(a); if (!l) throw new Error('零向量沒有方向'); return vmul(a, 1 / l); };

const isVec = v => v && typeof v === 'object' && Array.isArray(v.vec);
const isNum = v => typeof v === 'number';
const vecOf = (v, what = '向量') => { if (isVec(v)) return V3(v.vec); if (v && v.g === 'vector') return v.vec; throw new Error(`這裡要${what}`); };
const P = (vec) => ({ vec: V3(vec), pt: true });
const Vv = (vec, tail) => ({ vec: V3(vec), pt: false, tail: tail ? V3(tail) : null });

/* ================= 求值 ================= */
function evaluate(node, env) {
  if ('n' in node) return node.n;
  if (node.id) return lookup(node.id, env);
  if (node.neg) { const v = evaluate(node.neg, env); if (isNum(v)) return -v; if (isVec(v)) return { ...v, vec: vmul(V3(v.vec), -1), tail: null }; throw new Error('不能加負號'); }
  if (node.abs) { const v = evaluate(node.abs, env); if (isNum(v)) return Math.abs(v); if (isVec(v)) return vlen(V3(v.vec)); throw new Error('| | 裡要數字或向量'); }
  if (node.tup) {
    const xs = node.tup.map(n => evaluate(n, env));
    if (xs.some(x => !isNum(x))) throw new Error('座標要是數字');
    if (xs.length > 3) throw new Error('座標最多三個');
    return { vec: V3(xs), pt: null, dim: xs.length };
  }
  if (node.call) return call(node.call, node.args, env, node);
  const a = evaluate(node.a, env), b = evaluate(node.b, env);
  switch (node.op) {
    case '+':
      if (isNum(a) && isNum(b)) return a + b;
      if (isVec(a) && isVec(b)) return { vec: vadd(V3(a.vec), V3(b.vec)), pt: !!(a.pt || b.pt) && !(a.pt && b.pt), sum: [a, b] };
      throw new Error('數字和向量不能相加');
    case '-':
      if (isNum(a) && isNum(b)) return a - b;
      if (isVec(a) && isVec(b)) {
        if (a.pt && b.pt) return Vv(vsub(V3(a.vec), V3(b.vec)), b.vec);
        return { vec: vsub(V3(a.vec), V3(b.vec)), pt: !!a.pt };
      }
      throw new Error('數字和向量不能相減');
    case '*':
      if (isNum(a) && isNum(b)) return a * b;
      if (isNum(a) && isVec(b)) return { vec: vmul(V3(b.vec), a), pt: b.pt };
      if (isVec(a) && isNum(b)) return { vec: vmul(V3(a.vec), b), pt: a.pt };
      if (isVec(a) && isVec(b)) return vdot(V3(a.vec), V3(b.vec));
      throw new Error('不能相乘');
    case '/':
      if (isNum(a) && isNum(b)) return a / b;
      if (isVec(a) && isNum(b)) return { vec: vmul(V3(a.vec), 1 / b), pt: a.pt };
      throw new Error('不能相除');
    case '^':
      if (isNum(a) && isNum(b)) return Math.pow(a, b);
      if (isVec(a) && b === 2) return vdot(V3(a.vec), V3(a.vec));
      throw new Error('次方要是數字');
    case '·': return vdot(vecOf(a), vecOf(b));
    case '×':
      if (isNum(a) && isNum(b)) return a * b;
      return { vec: vcross(vecOf(a), vecOf(b)), pt: false, crossOf: [a, b] };
  }
  throw new Error('算不出來');
}

function lookup(id, env) {
  if (env.local && id in env.local) return env.local[id];
  if (env.vars.has(id)) {
    const o = env.vars.get(id);
    if (o.err) throw new Error(`${id} 有錯`);
    return o.val;
  }
  if (id in CONSTS) return CONSTS[id];
  // f' 之類：函數的導函數拿來當值時沒有意義
  // 「AB」：A、B 兩點 → 向量 AB
  const m = /^([A-Z][0-9]*'?)([A-Z][0-9]*'?)$/.exec(id);
  if (m && env.vars.has(m[1]) && env.vars.has(m[2])) {
    const A = env.vars.get(m[1]).val, B = env.vars.get(m[2]).val;
    if (isVec(A) && isVec(B) && A.pt && B.pt) return Vv(vsub(V3(B.vec), V3(A.vec)), A.vec);
  }
  if (RESERVED.has(id)) throw new Error(`這裡不能用 ${id}`);
  throw new Error(`還沒有「${id}」`);
}

const deg = r => r * 180 / Math.PI;

function asLine(o) {
  if (o && o.g === 'line') return o;
  if (o && o.g === 'seg') return { g: 'line', p: o.a, d: vsub(o.b, o.a) };
  if (o && o.g === 'vector') return { g: 'line', p: o.tail || [0, 0, 0], d: o.vec };
  throw new Error('這裡要直線');
}
const ptOf = (v, what = '點') => { if (isVec(v) && v.pt !== false) return V3(v.vec); throw new Error(`這裡要${what}`); };

function call(name, argNodes, env, node) {
  // 使用者定義的函數 f(x)、導函數 f'(x)
  const fn = env.funcs.get(name.replace(/'+$/, ''));
  if (fn) {
    const k = name.length - name.replace(/'+$/, '').length;
    const args = argNodes.map(n => evaluate(n, env));
    if (!args.every(isNum)) throw new Error(`${name}( ) 裡要數字`);
    return k ? derivative(fn, k, args[0]) : fn.f(...args);
  }
  if (FUNCS1[name]) {
    const a = evaluate(argNodes[0], env);
    if (!isNum(a)) throw new Error(`${name} 要數字`);
    return FUNCS1[name](a);
  }
  const A = () => argNodes.map(n => evaluate(n, env));
  switch (name) {
    case 'abs': { const v = evaluate(argNodes[0], env); return isNum(v) ? Math.abs(v) : vlen(vecOf(v)); }
    case 'min': return Math.min(...A());
    case 'max': return Math.max(...A());
    case 'nroot': { const [a, n] = A(); return Math.sign(a) * Math.pow(Math.abs(a), 1 / n); }
    case 'length': case 'norm': { const v = evaluate(argNodes[0], env); return vlen(vecOf(v)); }
    case 'dot': { const [a, b] = A(); return vdot(vecOf(a), vecOf(b)); }
    case 'cross': { const [a, b] = A(); return { vec: vcross(vecOf(a), vecOf(b)), pt: false, crossOf: [a, b] }; }
    case 'unit': { const [a] = A(); return Vv(vunit(vecOf(a))); }
    case 'vector': {
      const xs = A();
      if (xs.length === 2) { const a = ptOf(xs[0]), b = ptOf(xs[1]); return Vv(vsub(b, a), a); }
      return Vv(vecOf(xs[0]));
    }
    case 'proj': { const [a, b] = A(); const u = vecOf(a), v = vecOf(b); return Vv(vmul(v, vdot(u, v) / vdot(v, v))); }
    case 'angle': {
      const xs = A();
      if (xs.length === 3) { const a = ptOf(xs[0]), o = ptOf(xs[1]), c = ptOf(xs[2]); return { num: deg(angleBetween(vsub(a, o), vsub(c, o))), unit: '°', arc: [a, o, c] }; }
      const o1 = xs[0], o2 = xs[1];
      if (o1 && o1.g === 'plane' && o2 && o2.g === 'plane') { const t = deg(angleBetween(o1.n, o2.n)); return { num: Math.min(t, 180 - t), unit: '°' }; }
      if (o1 && o1.g === 'plane') { const d = dirOf(o2); return { num: 90 - Math.min(deg(angleBetween(o1.n, d)), 180 - deg(angleBetween(o1.n, d))), unit: '°' }; }
      return { num: deg(angleBetween(dirOf(o1), dirOf(o2))), unit: '°' };
    }
    case 'midpoint': { const [a, b] = A(); return P(vmul(vadd(ptOf(a), ptOf(b)), 0.5)); }
    case 'centroid': { const xs = A().map(v => ptOf(v)); return P(vmul(xs.reduce(vadd, [0, 0, 0]), 1 / xs.length)); }
    case 'line': {
      const [a, b] = A();
      const p = ptOf(a);
      if (isVec(b) && b.pt === false) return { g: 'line', p, d: V3(b.vec) };
      return { g: 'line', p, d: vsub(ptOf(b), p) };
    }
    case 'segment': { const [a, b] = A(); return { g: 'seg', a: ptOf(a), b: ptOf(b) }; }
    case 'ray': { const [a, b] = A(); return { g: 'ray', p: ptOf(a), d: vsub(ptOf(b), ptOf(a)) }; }
    case 'polygon': case 'triangle': { const xs = A().map(v => ptOf(v)); if (xs.length < 3) throw new Error('多邊形至少三個點'); return { g: 'poly', pts: xs }; }
    case 'circle': {
      const [a, b] = A();
      const c = ptOf(a);
      return { g: 'circle', c, r: isNum(b) ? b : vlen(vsub(ptOf(b), c)) };
    }
    case 'sphere': { const [a, b] = A(); const c = ptOf(a); return { g: 'sphere', c, r: isNum(b) ? b : vlen(vsub(ptOf(b), c)) }; }
    case 'plane': {
      const xs = A();
      if (xs.length === 3) { const [a, b, c] = xs.map(v => ptOf(v)); const n = vcross(vsub(b, a), vsub(c, a)); if (!vlen(n)) throw new Error('三點在同一直線上'); return { g: 'plane', n, k: vdot(n, a) }; }
      const p = ptOf(xs[0]);
      if (xs[1] && xs[1].g === 'line') { const n = vcross(xs[1].d, vsub(p, xs[1].p)); return { g: 'plane', n, k: vdot(n, p) }; }
      const n = vecOf(xs[1], '法向量');
      return { g: 'plane', n, k: vdot(n, p) };
    }
    case 'normal': { const [o] = A(); if (o && o.g === 'plane') return Vv(o.n); throw new Error('normal( ) 要平面'); }
    case 'perp': case 'perpendicular': {
      const [a, o] = A();
      const p = ptOf(a);
      if (o && o.g === 'plane') return { g: 'line', p, d: o.n };
      const L = asLine(o);
      if (env.mode === '2d') return { g: 'line', p, d: [-L.d[1], L.d[0], 0] };
      const f = footLine(p, L);
      if (vlen(vsub(f, p)) < 1e-12) throw new Error('點在線上，垂直方向不只一個');
      return { g: 'line', p, d: vsub(f, p) };
    }
    case 'parallel': { const [a, o] = A(); const p = ptOf(a); if (o && o.g === 'plane') return { g: 'plane', n: o.n, k: vdot(o.n, p) }; return { g: 'line', p, d: asLine(o).d }; }
    case 'foot': case 'projection': {
      const [a, o] = A();
      const p = ptOf(a);
      if (o && o.g === 'plane') return P(footPlane(p, o));
      return P(footLine(p, asLine(o)));
    }
    case 'reflect': {
      const [a, o] = A();
      const p = ptOf(a);
      const f = o && o.g === 'plane' ? footPlane(p, o) : isVec(o) && o.pt ? V3(o.vec) : footLine(p, asLine(o));
      return P(vsub(vmul(f, 2), p));
    }
    case 'distance': case 'dist': {
      const [a, o] = A();
      if (isVec(a) && isVec(o)) return vlen(vsub(ptOf(a), ptOf(o)));
      if (o && o.g === 'plane' && a && a.g === 'plane') { const n = o.n; return Math.abs(a.k / vlen(a.n) * vlen(n) - o.k) / vlen(n); }
      if (o && o.g === 'line' && a && a.g === 'line') return lineLineDist(a, o);
      const p = ptOf(a);
      if (o && o.g === 'plane') return Math.abs(vdot(o.n, p) - o.k) / vlen(o.n);
      if (o && o.g === 'circle') return Math.abs(vlen(vsub(p, o.c)) - o.r);
      return vlen(vsub(p, footLine(p, asLine(o))));
    }
    case 'intersect': case 'intersection': {
      const [a, b] = A();
      return intersect(a, b, env.mode);
    }
    case 'area': {
      const [o] = A();
      if (o && o.g === 'poly') { let s = [0, 0, 0]; for (let i = 1; i < o.pts.length - 1; i++) s = vadd(s, vcross(vsub(o.pts[i], o.pts[0]), vsub(o.pts[i + 1], o.pts[0]))); return vlen(s) / 2; }
      if (o && o.g === 'circle') return Math.PI * o.r * o.r;
      throw new Error('area( ) 要多邊形或圓');
    }
    case 'volume': {
      const xs = A();
      if (xs.length === 3) { const [a, b, c] = xs.map(v => vecOf(v)); return Math.abs(vdot(a, vcross(b, c))); }
      if (xs.length === 4) { const [p, q, r, s] = xs.map(v => ptOf(v)); return Math.abs(vdot(vsub(q, p), vcross(vsub(r, p), vsub(s, p)))) / 6; }
      throw new Error('volume(u, v, w) 或 volume(A, B, C, D)');
    }
    case 'curve': {
      // curve(x(t), y(t), [z(t),] t, a, b)
      if (argNodes.length !== 5 && argNodes.length !== 6) throw new Error('curve(x(t), y(t), t, 起, 迄)');
      const k = argNodes.length - 3, vname = argNodes[k].id || 't';
      const t0 = evaluate(argNodes[k + 1], env), t1 = evaluate(argNodes[k + 2], env);
      const fx = argNodes.slice(0, k);
      return { g: 'curve', t0, t1, at: t => fx.map(n => num(evaluate(n, { ...env, local: { ...env.local, [vname]: t } }))) };
    }
    case 'tangent': {
      const [a, f] = [evaluate(argNodes[0], env), argNodes[1]];
      const fn = f && f.id && env.funcs.get(f.id);
      if (!fn || !isNum(a)) throw new Error('tangent(數字, f)');
      const y = fn.f(a), m = derivative(fn, 1, a);
      return { g: 'line', p: [a, y, 0], d: [1, m, 0] };
    }
    case 'integral': {
      const f = argNodes[0] && argNodes[0].id && env.funcs.get(argNodes[0].id);
      const a = evaluate(argNodes[1], env), b = evaluate(argNodes[2], env);
      if (!f) throw new Error('integral(f, 起, 迄)');
      const n = 400; let s = 0;
      for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f.f(x); }
      return { num: s * (b - a) / n / 3, area: { f, a, b } };
    }
    case 'slider': {
      const xs = A();
      return { num: xs[0], slider: { min: xs[1] ?? -5, max: xs[2] ?? 5, step: xs[3] ?? 0.1 } };
    }
  }
  // 不是函數：a(x+1) 當成乘法
  if (argNodes.length === 1 && (env.vars.has(name) || name in CONSTS || (env.local && name in env.local))) {
    return evaluate({ op: '*', a: { id: name }, b: argNodes[0] }, env);
  }
  throw new Error(`不認得 ${name}( )`);
}
const num = v => { if (isNum(v)) return v; if (v && isNum(v.num)) return v.num; throw new Error('這裡要數字'); };

function dirOf(o) {
  if (isVec(o)) return V3(o.vec);
  if (o && (o.g === 'line' || o.g === 'ray')) return o.d;
  if (o && o.g === 'seg') return vsub(o.b, o.a);
  throw new Error('這裡要向量或直線');
}
function angleBetween(a, b) { const c = vdot(a, b) / (vlen(a) * vlen(b)); return Math.acos(Math.max(-1, Math.min(1, c))); }
function footLine(p, L) { const t = vdot(vsub(p, L.p), L.d) / vdot(L.d, L.d); return vadd(L.p, vmul(L.d, t)); }
function footPlane(p, E) { const t = (vdot(E.n, p) - E.k) / vdot(E.n, E.n); return vsub(p, vmul(E.n, t)); }
function lineLineDist(L1, L2) {
  const n = vcross(L1.d, L2.d);
  if (vlen(n) < 1e-12) return vlen(vsub(L2.p, footLine(L2.p, L1)));
  return Math.abs(vdot(vsub(L2.p, L1.p), n)) / vlen(n);
}
function intersect(a, b, mode) {
  if (a && a.g === 'plane' && b && b.g !== 'plane') [a, b] = [b, a];
  if (a && a.g === 'circle' && b && b.g !== 'circle') [a, b] = [b, a];
  if (b && b.g === 'plane' && a && a.g === 'plane') {
    const d = vcross(a.n, b.n);
    if (vlen(d) < 1e-12) throw new Error('兩平面平行');
    // 找一個同時在兩平面上的點
    const n1 = a.n, n2 = b.n, d2 = vdot(d, d);
    const p = vmul(vadd(vmul(vcross(n2, d), a.k), vmul(vcross(d, n1), b.k)), 1 / d2);
    return { g: 'line', p, d };
  }
  if (b && b.g === 'plane') {
    const L = asLine(a), den = vdot(b.n, L.d);
    if (Math.abs(den) < 1e-12) throw new Error('直線和平面平行');
    return P(vadd(L.p, vmul(L.d, (b.k - vdot(b.n, L.p)) / den)));
  }
  if (b && b.g === 'sphere') {
    const L = asLine(a), f = vsub(L.p, b.c);
    const A = vdot(L.d, L.d), B = 2 * vdot(f, L.d), C = vdot(f, f) - b.r * b.r, D = B * B - 4 * A * C;
    if (D < 0) throw new Error('沒有交點');
    const ts = D === 0 ? [-B / (2 * A)] : [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)];
    return { g: 'points', pts: ts.map(t => vadd(L.p, vmul(L.d, t))) };
  }
  if (b && b.g === 'circle') {
    const L = asLine(a), f = vsub(L.p, b.c);
    const A = vdot(L.d, L.d), B = 2 * vdot(f, L.d), C = vdot(f, f) - b.r * b.r, D = B * B - 4 * A * C;
    if (D < -1e-12) throw new Error('沒有交點');
    const ts = Math.abs(D) < 1e-12 ? [-B / (2 * A)] : [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)];
    return { g: 'points', pts: ts.map(t => vadd(L.p, vmul(L.d, t))) };
  }
  if (a && b && a.g === 'func' && b.g === 'func') return { g: 'points', pts: rootsOf(x => a.f(x) - b.f(x)).map(x => [x, a.f(x), 0]) };
  if (a && a.g === 'func') [a, b] = [b, a];
  if (b && b.g === 'func') {
    const L = asLine(a);
    if (Math.abs(L.d[0]) < 1e-12) return { g: 'points', pts: [[L.p[0], b.f(L.p[0]), 0]] };
    const m = L.d[1] / L.d[0];
    return { g: 'points', pts: rootsOf(x => b.f(x) - (L.p[1] + m * (x - L.p[0]))).map(x => [x, b.f(x), 0]) };
  }
  const L1 = asLine(a), L2 = asLine(b);
  const n = vcross(L1.d, L2.d);
  if (vlen(n) < 1e-12) throw new Error('兩直線平行');
  const w = vsub(L2.p, L1.p);
  if (mode === '3d' && Math.abs(vdot(w, n)) / vlen(n) > 1e-6) throw new Error('兩直線歪斜，不相交');
  const t = vdot(vcross(w, L2.d), n) / vdot(n, n);
  return P(vadd(L1.p, vmul(L1.d, t)));
}
function rootsOf(g, a = -50, b = 50) {
  const out = [], N = 2000;
  let x0 = a, y0 = g(a);
  for (let i = 1; i <= N; i++) {
    const x1 = a + (b - a) * i / N, y1 = g(x1);
    if (isFinite(y0) && isFinite(y1) && (y0 === 0 || y0 * y1 < 0)) {
      let lo = x0, hi = x1;
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (g(lo) * g(m) <= 0) hi = m; else lo = m; }
      const r = (lo + hi) / 2;
      if (!out.some(q => Math.abs(q - r) < 1e-7)) out.push(r);
    }
    x0 = x1; y0 = y1;
  }
  return out.slice(0, 12);
}
function derivative(fn, k, x) {
  const h = 1e-4;
  if (k <= 1) return (fn.f(x + h) - fn.f(x - h)) / (2 * h);
  return (derivative(fn, k - 1, x + h) - derivative(fn, k - 1, x - h)) / (2 * h);
}

/* ================= 一行指令 → 物件 ================= */
const PALETTE = ['#2F6FDE', '#D9480F', '#2B8A3E', '#7048E8', '#C2255C', '#0C8599', '#B5651D', '#5C7CFA'];

/** 依序算出所有物件；前面的可以用後面的名字（最多重算幾輪） */
export function compute(state) {
  const mode = state.mode === '3d' ? '3d' : '2d';
  const lines = state.lines || [];
  const env = { vars: new Map(), funcs: new Map(), mode, local: null };
  const objs = (Array.isArray(lines) ? lines : Object.values(lines || {})).slice(0, 200).map((ln, i) => ({ i, src: String((ln && ln.s) || '').slice(0, 400), hide: !!(ln && ln.hide), color: ln && /^#[0-9a-fA-F]{3,8}$/.test(ln.color) ? ln.color : PALETTE[i % PALETTE.length], done: false }));
  const seen = new Set();
  for (const o of objs) {
    try { classify(o, mode); } catch (e) { o.err = e.message; o.done = true; }
    if (o.name) {
      if (seen.has(o.name)) { o.err = `名稱「${o.name}」重複了，換一個名字`; o.done = true; }
      seen.add(o.name);
    }
  }
  // 名字先登記（讓函數可以互相參照）
  for (let round = 0; round < 6; round++) {
    let progress = false;
    for (const o of objs) {
      if (o.done) continue;
      try {
        build(o, env);
        o.done = true; o.err = null; progress = true;
        if (o.name) env.vars.set(o.name, o);
      } catch (e) { o.err = e.message; }
    }
    if (!progress) break;
  }
  for (const o of objs) if (o.done && !o.blank && o.val === undefined && !o.fn && !o.geom) o.err = o.err || '算不出來';
  return { objs, env, mode };
}

function classify(o, mode) {
  const s = normalize(o.src).trim();
  o.kind = null;
  if (!s) { o.blank = true; return; }
  let m;
  // 課本寫法 A(1, 2, 3) 也當成點
  if ((m = /^([A-Z][A-Za-z0-9_']*)\s*\(([^()=]+)\)$/.exec(s)) && m[2].includes(',')) { o.name = m[1]; o.kind = 'def'; o.ast = parse('(' + m[2] + ')'); return; }
  if ((m = /^([A-Za-zα-ω][A-Za-z0-9_]*)\s*\(\s*([a-z])\s*(?:,\s*([a-z])\s*)?\)\s*=(.+)$/.exec(s)) && !RESERVED.has(m[1])) {
    o.name = m[1]; o.kind = 'func'; o.params = m[3] ? [m[2], m[3]] : [m[2]]; o.body = parse(m[4]); return;
  }
  if ((m = /^([A-Za-zα-ω][A-Za-z0-9_']*)\s*:(.+)$/.exec(s))) { o.name = m[1]; o.kind = 'eq'; setEq(o, m[2], mode); return; }
  if ((m = /^([A-Za-zα-ω][A-Za-z0-9_']*)\s*=([^=]+)$/.exec(s)) && !RESERVED.has(m[1])) { o.name = m[1]; o.kind = 'def'; o.ast = parse(m[2]); return; }
  if (s.includes('=')) { o.kind = 'eq'; setEq(o, s, mode); return; }
  o.kind = 'def'; o.ast = parse(s);
}

function setEq(o, s, mode) {
  const parts = s.split('=');
  if (parts.length !== 2) throw new Error('方程式只能有一個「=」');
  o.lhs = parse(parts[0]); o.rhs = parse(parts[1]);
  const L = parts[0].trim(), R = parts[1];
  // y = f(x) 畫成函數圖形；z = f(x, y) 是曲面
  if (L === 'y' && !/\by\b/.test(R) && mode === '2d') o.eqKind = 'yfx';
  else if (L === 'z' && !/\bz\b/.test(R) && mode === '3d') o.eqKind = 'zfxy';
  else o.eqKind = 'F';
}

function build(o, env) {
  if (o.blank) return;
  const mode = env.mode;
  if (o.kind === 'func') {
    const body = o.body, ps = o.params;
    const f = (...args) => { try { const local = { ...(env.local || {}) }; ps.forEach((p, i) => { local[p] = args[i]; }); const v = evaluate(body, { ...env, local }); return isNum(v) ? v : NaN; } catch { return NaN; } };
    // 先試算一次，確認用到的名字都有了
    const local = {}; ps.forEach(p => { local[p] = 0.37; });
    const test = evaluate(body, { ...env, local });
    if (!isNum(test)) throw new Error('函數要算出數字');
    o.fn = { f, params: ps };
    env.funcs.set(o.name, o.fn);
    o.geom = ps.length === 2 ? { g: 'surface', f } : { g: 'func', f };
    o.val = o.geom;
    return;
  }
  if (o.kind === 'eq') {
    const F = (x, y, z) => { try { const local = { x, y, z }; const a = evaluate(o.lhs, { ...env, local }), b = evaluate(o.rhs, { ...env, local }); return num(a) - num(b); } catch { return NaN; } };
    // 試算：名字都要先有
    const local = { x: 0.31, y: 0.47, z: 0.23 };
    num(evaluate(o.lhs, { ...env, local })); num(evaluate(o.rhs, { ...env, local }));
    // 線性就是直線（2D）或平面（3D）
    const c0 = F(0, 0, 0), a = F(1, 0, 0) - c0, b = F(0, 1, 0) - c0, c = F(0, 0, 1) - c0;
    const lin = [[2.3, -1.7, 0.9], [-3.1, 0.4, 2.2], [0.7, 2.9, -1.3]].every(([x, y, z]) => Math.abs(F(x, y, z) - (c0 + a * x + b * y + c * z)) < 1e-6 * (1 + Math.abs(c0) + Math.abs(a) + Math.abs(b) + Math.abs(c)));
    const rhsAt = local => { try { return num(evaluate(o.rhs, { ...env, local })); } catch { return NaN; } };
    if (!lin && o.eqKind === 'yfx') o.geom = { g: 'func', f: x => rhsAt({ x }) };
    else if (!lin && o.eqKind === 'zfxy') o.geom = { g: 'surface', f: (x, y) => rhsAt({ x, y }) };
    else {
      if (lin && mode === '3d') { if (!a && !b && !c) throw new Error('不是平面'); o.geom = { g: 'plane', n: [a, b, c], k: -c0 }; }
      else if (lin && mode === '2d') {
        if (!a && !b) throw new Error('不是直線');
        const p = Math.abs(b) > Math.abs(a) ? [0, -c0 / b, 0] : [-c0 / a, 0, 0];
        o.geom = { g: 'line', p, d: [-b, a, 0], eq: [a, b, -c0] };
      } else if (mode === '2d') o.geom = { g: 'implicit', F: (x, y) => F(x, y, 0) };
      else {
        // 球面 (x-a)^2+(y-b)^2+(z-c)^2 = r^2
        const cx = -(F(1, 0, 0) - F(-1, 0, 0)) / 4, cy = -(F(0, 1, 0) - F(0, -1, 0)) / 4, cz = -(F(0, 0, 1) - F(0, 0, -1)) / 4;
        const k = (F(1, 0, 0) + F(-1, 0, 0) - 2 * c0) / 2;
        const r2 = cx * cx + cy * cy + cz * cz - c0 / (k || 1);
        const sph = k > 0 && [[1.3, -0.4, 2], [-2, 1, 0.5]].every(([x, y, z]) => Math.abs(F(x, y, z) / k - ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 - r2)) < 1e-6);
        if (sph && r2 > 0) o.geom = { g: 'sphere', c: [cx, cy, cz], r: Math.sqrt(r2) };
        else throw new Error('3D 方程式目前支援平面、球面、z = f(x, y)');
      }
    }
    o.val = o.geom;
    return;
  }
  // 定義：name = 算式
  const v = evaluate(o.ast, env);
  o.val = v;
  if (isNum(v) || (v && isNum(v.num))) {
    o.number = isNum(v) ? v : v.num;
    o.unit = v && v.unit;
    o.extra = v;
    // a = 2 這種直接給數字的，就是滑桿
    const lit = o.ast.n != null || (o.ast.neg && o.ast.neg.n != null);
    if (lit && o.name) o.slider = true;
    if (v && v.slider) { o.slider = true; o.sliderCfg = v.slider; }
    if (v && v.area) o.geom = { g: 'area', ...v.area };
    if (v && v.arc) o.geom = { g: 'arc', pts: v.arc };
    return;
  }
  if (isVec(v)) {
    const upper = o.name ? /^[A-Z]/.test(o.name) : false;
    const isPoint = v.pt === true || (v.pt === null && (upper || !o.name));
    if (v.dim === 3 && mode === '2d') o.warn = '2D 只看前兩個座標';
    if (isPoint) o.geom = { g: 'point', p: V3(v.vec), free: !!o.ast.tup && o.ast.tup.every(n => n.n != null || (n.neg && n.neg.n != null)) };
    else o.geom = { g: 'vector', vec: V3(v.vec), tail: v.tail ? V3(v.tail) : null, sum: v.sum, crossOf: v.crossOf };
    o.val = isPoint ? P(v.vec) : Vv(v.vec, v.tail);
    if (!isPoint) o.val.g = 'vector';
    return;
  }
  if (v && v.g) {
    o.geom = v;
    return;
  }
  throw new Error('算不出來');
}

/* ================= 顯示數值 ================= */
export function nice(x) {
  if (!isFinite(x)) return '—';
  if (Math.abs(x - Math.round(x)) < 1e-9) return String(Math.round(x)).replace('-', '−');
  for (let q = 2; q <= 24; q++) { const p = Math.round(x * q); if (Math.abs(x - p / q) < 1e-9) return `${p < 0 ? '−' : ''}${Math.abs(p)}/${q}`; }
  // √：x² 是分數
  const s = x * x;
  for (let q = 1; q <= 24; q++) {
    const p = Math.round(s * q);
    if (p > 0 && p < 100000 && Math.abs(s - p / q) < 1e-8) {
      let inner = p * q, out = 1;
      for (let k = 2; k * k <= inner; k++) while (inner % (k * k) === 0) { inner /= k * k; out *= k; }
      if (inner === 1) continue;
      const g = gcd(out, q), a = out / g, b = q / g;
      return `${x < 0 ? '−' : ''}${a === 1 ? '' : a}√${inner}${b === 1 ? '' : '/' + b}`;
    }
  }
  return dec(x);
}
const gcd = (a, b) => b ? gcd(b, a % b) : a;
export const dec = x => (Math.round(x * 1000) / 1000).toString().replace('-', '−');
const fmtV = (v, dim) => '(' + v.slice(0, dim).map(nice).join(', ') + ')';
const term = (k, s, first) => {
  if (Math.abs(k) < 1e-12) return '';
  const sign = k < 0 ? (first ? '−' : ' − ') : first ? '' : ' + ', a = Math.abs(k), n = nice(a);
  if (!s) return sign + n;
  return sign + (Math.abs(a - 1) < 1e-12 ? '' : /[/√]/.test(n) ? `(${n})` : n) + s;
};

/** 代數清單上每一行右邊顯示的值 */
export function describe(o, mode) {
  if (o.err) return { err: o.err };
  const dim = mode === '3d' ? 3 : 2;
  const g = o.geom;
  if (o.number != null) {
    const n = o.number;
    return { text: `${o.unit === '°' ? dec(n) + '°' : nice(n)}${o.unit !== '°' && nice(n) !== dec(n) && !/\//.test(nice(n)) ? ' ≈ ' + dec(n) : nice(n).includes('/') && nice(n) !== dec(n) ? ' ≈ ' + dec(n) : ''}` };
  }
  if (!g) return { text: '' };
  switch (g.g) {
    case 'point': return { text: fmtV(g.p, dim) };
    case 'points': return { text: g.pts.map(p => fmtV(p, dim)).join('、') };
    case 'vector': return { text: `${fmtV(g.vec, dim)}，長 ${nice(vlen(g.vec))}` };
    case 'line':
      if (mode === '2d') {
        const a = g.eq ? g.eq : [g.d[1], -g.d[0], g.d[1] * g.p[0] - g.d[0] * g.p[1]];
        // 斜截式 y = mx + k 比較好讀；鉛直線寫 x = k
        if (Math.abs(a[1]) < 1e-12) return { text: 'x = ' + nice(a[2] / a[0]) };
        const m = -a[0] / a[1], k = a[2] / a[1];
        return { text: 'y = ' + ((term(m, 'x', true) + term(k, '', !m || Math.abs(m) < 1e-12)) || '0') };
      }
      return { text: `${fmtV(g.p, 3)} + t${fmtV(g.d, 3)}` };
    case 'seg': return { text: `長 ${nice(vlen(vsub(g.b, g.a)))}` };
    case 'poly': return { text: `${g.pts.length} 邊形` };
    case 'circle': return { text: `圓心 ${fmtV(g.c, 2)}，半徑 ${nice(g.r)}` };
    case 'sphere': return { text: `球心 ${fmtV(g.c, 3)}，半徑 ${nice(g.r)}` };
    case 'plane': { const [a, b, c] = g.n; return { text: (term(a, 'x', true) + term(b, 'y', !a) + term(c, 'z', !a && !b)) + ' = ' + nice(g.k) }; }
    default: return { text: '' };
  }
}

/* ================= 畫 ================= */
const niceStep = raw => { const p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

export function defaultMath(mode = '3d') {
  return mode === '3d'
    ? { mode: '3d', az: 0.55, el: 0.42, zoom: 1, range: 5, grid: true, guides: true, lines: [{ s: 'A=(2, 1, 3)' }, { s: 'B=(-1, 3, 1)' }, { s: 'u=AB' }, { s: 'v=(1, 2, -2)' }, { s: 'n=u×v' }] }
    : { mode: '2d', cx: 0, cy: 0, scale: 50, grid: true, lines: [{ s: 'a=1' }, { s: 'f(x)=a x^2 - 2x - 1' }, { s: 'A=(1, 2)' }, { s: 'g: x + 2y = 4' }] };
}

/** 把整張圖畫到 ctx（w × h） */
export function drawMath(ctx, w, h, state, res = compute(state), hi = null, padL = 0) {
  ctx.save();
  ctx.fillStyle = '#FDFBF7';
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const U = Math.min(w, h) / 900;   // 線寬、字的比例
  if (res.mode === '3d') draw3d(ctx, w, h, state, res, U, hi, padL); else draw2d(ctx, w, h, state, res, U, hi, padL);
  ctx.restore();
  return res;
}

function label(ctx, text, x, y, color, U, align = 'left') {
  ctx.font = `700 ${Math.round(20 * U)}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 4 * U; ctx.strokeStyle = 'rgba(253, 251, 247, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

function arrow(ctx, x0, y0, x1, y1, color, U, width = 3) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 1) return;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hl = Math.min(18 * U, L * 0.4), hw = hl * 0.5;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width * U;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); ctx.closePath(); ctx.fill();
}

/* ---------- 2D ---------- */
export function view2d(state, w, h, padL = 0) {
  const s = (state.scale || 50) * Math.min(w - padL, h) / 900;
  const cx = state.cx || 0, cy = state.cy || 0, mx = padL + (w - padL) / 2;
  return { s, cx, cy, X: x => mx + (x - cx) * s, Y: y => h / 2 - (y - cy) * s, x: px => cx + (px - mx) / s, y: py => cy - (py - h / 2) / s };
}

function draw2d(ctx, w, h, state, res, U, hi, padL) {
  const V = view2d(state, w, h, padL);
  const step = niceStep(70 * U / V.s);
  const x0 = V.x(0), x1 = V.x(w), y0 = V.y(h), y1 = V.y(0);
  if (state.grid !== false) {
    ctx.lineWidth = 1;
    for (let gx = Math.ceil(x0 / step) * step; gx <= x1; gx += step) { ctx.strokeStyle = Math.abs(gx) < step / 2 ? 'transparent' : '#E3E8EC'; ctx.beginPath(); ctx.moveTo(V.X(gx), 0); ctx.lineTo(V.X(gx), h); ctx.stroke(); }
    for (let gy = Math.ceil(y0 / step) * step; gy <= y1; gy += step) { ctx.strokeStyle = '#E3E8EC'; ctx.beginPath(); ctx.moveTo(0, V.Y(gy)); ctx.lineTo(w, V.Y(gy)); ctx.stroke(); }
  }
  // 座標軸
  ctx.strokeStyle = '#3F3D38'; ctx.lineWidth = 2 * U;
  ctx.beginPath(); ctx.moveTo(0, V.Y(0)); ctx.lineTo(w, V.Y(0)); ctx.moveTo(V.X(0), 0); ctx.lineTo(V.X(0), h); ctx.stroke();
  ctx.font = `${Math.round(15 * U)}px "Noto Sans TC", sans-serif`; ctx.fillStyle = '#6B665D';
  const ax = Math.min(Math.max(V.Y(0), 12 * U), h - 22 * U), ay = Math.min(Math.max(V.X(0), 30 * U), w - 8 * U);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let gx = Math.ceil(x0 / step) * step; gx <= x1; gx += step) if (Math.abs(gx) > step / 2) ctx.fillText(dec(gx), V.X(gx), ax + 5 * U);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let gy = Math.ceil(y0 / step) * step; gy <= y1; gy += step) if (Math.abs(gy) > step / 2) ctx.fillText(dec(gy), ay - 6 * U, V.Y(gy));
  label(ctx, 'x', w - 14 * U, V.Y(0) - 16 * U, '#3F3D38', U, 'right');
  label(ctx, 'y', V.X(0) + 12 * U, 16 * U, '#3F3D38', U);

  const shown = res.objs.filter(o => !o.hide && !o.err && o.geom);
  const order = { area: 0, poly: 1, implicit: 2, circle: 2, func: 3, curve: 3, line: 4, ray: 4, seg: 4, vector: 5, arc: 5, points: 6, point: 7 };
  shown.sort((a, b) => (order[a.geom.g] ?? 4) - (order[b.geom.g] ?? 4));
  for (const o of shown) {
    const g = o.geom, c = o.color, lw = (o.i === hi ? 5 : 3) * U;
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = lw;
    if (g.g === 'func' || (g.g === 'area')) {
      const f = g.f.f || g.f;
      if (g.g === 'area') {
        ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.moveTo(V.X(g.a), V.Y(0));
        for (let i = 0; i <= 200; i++) { const x = g.a + (g.b - g.a) * i / 200; ctx.lineTo(V.X(x), V.Y(f(x))); }
        ctx.lineTo(V.X(g.b), V.Y(0)); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
        continue;
      }
      ctx.beginPath();
      let pen = false, py = 0;
      for (let px = 0; px <= w; px += 1.5) {
        const y = f(V.x(px)), sy = V.Y(y);
        if (!isFinite(y) || Math.abs(sy) > h * 20) { pen = false; continue; }
        if (pen && Math.abs(sy - py) > h * 2) pen = false;
        if (pen) ctx.lineTo(px, sy); else ctx.moveTo(px, sy);
        pen = true; py = sy;
      }
      ctx.stroke();
      if (o.name) { const px = w * 0.86, y = f(V.x(px)); if (isFinite(y) && V.Y(y) > 0 && V.Y(y) < h) label(ctx, o.name, px + 8 * U, V.Y(y) - 18 * U, c, U); }
    } else if (g.g === 'implicit') {
      marching(ctx, g.F, V, w, h, 6);
    } else if (g.g === 'curve') {
      ctx.beginPath();
      for (let i = 0; i <= 400; i++) { const t = g.t0 + (g.t1 - g.t0) * i / 400; const q = g.at(t); if (i) ctx.lineTo(V.X(q[0]), V.Y(q[1])); else ctx.moveTo(V.X(q[0]), V.Y(q[1])); }
      ctx.stroke();
    } else if (g.g === 'line' || g.g === 'ray') {
      const d = vunit(g.d), far = (Math.hypot(w, h) / V.s) * 2 + vlen(vsub(g.p, [V.cx, V.cy, 0]));
      const a = g.g === 'ray' ? g.p : vsub(g.p, vmul(d, far)), b = vadd(g.p, vmul(d, far));
      ctx.beginPath(); ctx.moveTo(V.X(a[0]), V.Y(a[1])); ctx.lineTo(V.X(b[0]), V.Y(b[1])); ctx.stroke();
      if (o.name) { const t = vadd(g.p, vmul(d, 1.2 * 60 / V.s)); label(ctx, o.name, V.X(t[0]) + 8 * U, V.Y(t[1]) - 16 * U, c, U); }
    } else if (g.g === 'seg') {
      ctx.beginPath(); ctx.moveTo(V.X(g.a[0]), V.Y(g.a[1])); ctx.lineTo(V.X(g.b[0]), V.Y(g.b[1])); ctx.stroke();
    } else if (g.g === 'poly') {
      ctx.beginPath(); g.pts.forEach((p, i) => i ? ctx.lineTo(V.X(p[0]), V.Y(p[1])) : ctx.moveTo(V.X(p[0]), V.Y(p[1]))); ctx.closePath();
      ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    } else if (g.g === 'circle') {
      ctx.beginPath(); ctx.arc(V.X(g.c[0]), V.Y(g.c[1]), g.r * V.s, 0, 2 * Math.PI); ctx.stroke();
    } else if (g.g === 'vector') {
      const t = g.tail || [0, 0, 0], e = vadd(t, g.vec);
      if (g.sum) parallelogram2d(ctx, g, V, U);
      arrow(ctx, V.X(t[0]), V.Y(t[1]), V.X(e[0]), V.Y(e[1]), c, U, o.i === hi ? 5 : 3.2);
      if (o.name) { const m = vadd(t, vmul(g.vec, 0.55)); label(ctx, o.name, V.X(m[0]) + 10 * U, V.Y(m[1]) - 14 * U, c, U); }
    } else if (g.g === 'arc') {
      const [a, oo, cc] = g.pts, r = 34 * U;
      const t1 = Math.atan2(-(a[1] - oo[1]), a[0] - oo[0]), t2 = Math.atan2(-(cc[1] - oo[1]), cc[0] - oo[0]);
      let d = t2 - t1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      ctx.beginPath(); ctx.moveTo(V.X(oo[0]), V.Y(oo[1])); ctx.arc(V.X(oo[0]), V.Y(oo[1]), r, t1, t1 + d, d < 0); ctx.closePath();
      ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1;
      if (o.number != null) label(ctx, dec(o.number) + '°', V.X(oo[0]) + Math.cos(t1 + d / 2) * r * 1.9, V.Y(oo[1]) + Math.sin(t1 + d / 2) * r * 1.9, c, U, 'center');
    } else if (g.g === 'point' || g.g === 'points') {
      const pts = g.g === 'point' ? [g.p] : g.pts;
      pts.forEach((p, k) => {
        ctx.beginPath(); ctx.arc(V.X(p[0]), V.Y(p[1]), (o.i === hi ? 8 : 6) * U, 0, 2 * Math.PI);
        ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 2 * U; ctx.strokeStyle = '#fff'; ctx.stroke();
        if (o.name) label(ctx, pts.length > 1 ? `${o.name}${k + 1}` : o.name, V.X(p[0]) + 10 * U, V.Y(p[1]) - 16 * U, c, U);
      });
    }
  }
}

function parallelogram2d(ctx, g, V, U) {
  const [a, b] = g.sum;
  if (!isVec(a) || !isVec(b) || a.pt || b.pt) return;
  const t = g.tail || [0, 0, 0], A = vadd(t, V3(a.vec)), B = vadd(t, V3(b.vec)), S = vadd(t, g.vec);
  ctx.save(); ctx.setLineDash([6 * U, 6 * U]); ctx.strokeStyle = '#9A958B'; ctx.lineWidth = 1.6 * U;
  ctx.beginPath(); ctx.moveTo(V.X(A[0]), V.Y(A[1])); ctx.lineTo(V.X(S[0]), V.Y(S[1])); ctx.lineTo(V.X(B[0]), V.Y(B[1])); ctx.stroke(); ctx.restore();
}

function marching(ctx, F, V, w, h, cell) {
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell);
  const val = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) val[j * (nx + 1) + i] = F(V.x(i * cell), V.y(j * cell));
  ctx.beginPath();
  const lerp = (a, b) => a / (a - b);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = val[j * (nx + 1) + i], b = val[j * (nx + 1) + i + 1], c = val[(j + 1) * (nx + 1) + i + 1], d = val[(j + 1) * (nx + 1) + i];
    if (![a, b, c, d].every(isFinite)) continue;
    const pts = [];
    const x = i * cell, y = j * cell;
    if ((a > 0) !== (b > 0)) pts.push([x + cell * lerp(a, b), y]);
    if ((b > 0) !== (c > 0)) pts.push([x + cell, y + cell * lerp(b, c)]);
    if ((d > 0) !== (c > 0)) pts.push([x + cell * lerp(d, c), y + cell]);
    if ((a > 0) !== (d > 0)) pts.push([x, y + cell * lerp(a, d)]);
    // 跨過不連續（像 1/x）的地方不要連
    if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)) > 1e6) continue;
    for (let k = 0; k + 1 < pts.length; k += 2) { ctx.moveTo(pts[k][0], pts[k][1]); ctx.lineTo(pts[k + 1][0], pts[k + 1][1]); }
  }
  ctx.stroke();
}

/* ---------- 3D ---------- */
export function view3d(state, w, h, padL = 0) {
  const az = state.az ?? 0.55, el = state.el ?? 0.42, R = state.range || 5;
  const s = Math.min(w - padL, h) * 0.36 / R * (state.zoom || 1);
  const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
  const D = R * 9;
  const cam = p => [-p[0] * sa + p[1] * ca, -p[0] * ca * se - p[1] * sa * se + p[2] * ce, p[0] * ca * ce + p[1] * sa * ce + p[2] * se];
  const pr = p => { const c = cam(p), f = D / (D - c[2]); return [padL + (w - padL) / 2 + c[0] * s * f, h * 0.52 - c[1] * s * f, c[2]]; };
  return { pr, cam, R, s };
}

function clipLine(p, d, R) {
  let t0 = -Infinity, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) { if (Math.abs(p[k]) > R) return null; continue; }
    let a = (-R - p[k]) / d[k], b = (R - p[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
  }
  return t0 < t1 ? [vadd(p, vmul(d, t0)), vadd(p, vmul(d, t1))] : null;
}

function planePoly(n, k, R) {
  // 平面和 [-R, R]³ 方塊的交集
  const C = [];
  for (const x of [-R, R]) for (const y of [-R, R]) for (const z of [-R, R]) C.push([x, y, z]);
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const pts = [];
  for (const [i, j] of E) {
    const a = vdot(n, C[i]) - k, b = vdot(n, C[j]) - k;
    if ((a <= 0 && b >= 0) || (a >= 0 && b <= 0)) { if (a === b) continue; pts.push(vadd(C[i], vmul(vsub(C[j], C[i]), a / (a - b)))); }
  }
  if (pts.length < 3) return null;
  const u = vunit(vcross(n, Math.abs(n[2]) < 0.9 * vlen(n) ? [0, 0, 1] : [1, 0, 0])), v = vcross(vunit(n), u);
  const c = vmul(pts.reduce(vadd, [0, 0, 0]), 1 / pts.length);
  return pts.sort((a, b) => Math.atan2(vdot(vsub(a, c), v), vdot(vsub(a, c), u)) - Math.atan2(vdot(vsub(b, c), v), vdot(vsub(b, c), u)));
}

function draw3d(ctx, w, h, state, res, U, hi, padL) {
  const V = view3d(state, w, h, padL), R = V.R, pr = V.pr;
  const line = (a, b, color, lw, dash) => { const p = pr(a), q = pr(b); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]); };
  // xy 平面的格線
  if (state.grid !== false) {
    for (let k = -R; k <= R; k++) { line([k, -R, 0], [k, R, 0], k ? '#E3E6E2' : '#E3E6E2', 1 * U); line([-R, k, 0], [R, k, 0], '#E3E6E2', 1 * U); }
  }
  // 軸
  const axes = [[[1, 0, 0], 'x', '#C2410C'], [[0, 1, 0], 'y', '#15803D'], [[0, 0, 1], 'z', '#1D4ED8']];
  for (const [d, name, col] of axes) {
    line(vmul(d, -R), [0, 0, 0], col + '88', 1.6 * U, [5 * U, 5 * U]);
    const p = pr([0, 0, 0]), q = pr(vmul(d, R + 0.6));
    arrow(ctx, p[0], p[1], q[0], q[1], col, U, 2.2);
    label(ctx, name, q[0] + 10 * U, q[1] - 6 * U, col, U);
    ctx.font = `${Math.round(13 * U)}px "Noto Sans TC", sans-serif`; ctx.fillStyle = '#8A857C'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = -R; k <= R; k++) {
      if (!k) continue;
      const t = pr(vmul(d, k));
      ctx.fillStyle = '#5E5A52'; ctx.beginPath(); ctx.arc(t[0], t[1], 2 * U, 0, 2 * Math.PI); ctx.fill();
      if (k > 0) ctx.fillText(String(k), t[0] + (name === 'z' ? -12 * U : 0), t[1] + (name === 'z' ? 0 : 13 * U));
    }
  }
  const O = pr([0, 0, 0]); label(ctx, 'O', O[0] - 14 * U, O[1] + 12 * U, '#5E5A52', U);

  const shown = res.objs.filter(o => !o.hide && !o.err && o.geom);
  // 半透明的面先畫：平面、球、曲面、多邊形
  const faces = [];
  for (const o of shown) {
    const g = o.geom;
    if (g.g === 'plane') { const poly = planePoly(g.n, g.k, R); if (poly) faces.push({ pts: poly, color: o.color, a: 0.22, edge: true, o }); }
    if (g.g === 'poly') faces.push({ pts: g.pts, color: o.color, a: 0.25, edge: true, o });
    if (g.g === 'surface') {
      const N = 34, step = 2 * R / N;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const x = -R + i * step, y = -R + j * step;
        const q = [[x, y], [x + step, y], [x + step, y + step], [x, y + step]].map(([a, b]) => [a, b, g.f(a, b)]);
        if (q.some(p => !isFinite(p[2]) || Math.abs(p[2]) > R * 1.4)) continue;
        const zt = (q[0][2] + q[2][2]) / 2;
        const hue = 220 - Math.max(-1, Math.min(1, zt / R)) * 100;
        faces.push({ pts: q, color: `hsl(${hue}, 65%, 55%)`, a: 0.55, edge: false, thin: true, o });
      }
    }
  }
  for (const f of faces) f.z = f.pts.reduce((m, p) => m + pr(p)[2], 0) / f.pts.length;
  faces.sort((a, b) => a.z - b.z);
  for (const f of faces) {
    const q = f.pts.map(pr);
    ctx.beginPath(); q.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.globalAlpha = f.a; ctx.fillStyle = f.color; ctx.fill(); ctx.globalAlpha = 1;
    if (f.edge) { ctx.strokeStyle = f.color; ctx.lineWidth = 1.6 * U; ctx.stroke(); }
    else if (f.thin) { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.6 * U; ctx.stroke(); }
  }
  for (const o of shown) {
    const g = o.geom, c = o.color, lw = (o.i === hi ? 5 : 3) * U;
    if (g.g === 'sphere') {
      const ctr = pr(g.c), r = g.r * V.s;
      const grad = ctx.createRadialGradient(ctr[0] - r * 0.35, ctr[1] - r * 0.35, r * 0.1, ctr[0], ctr[1], r);
      grad.addColorStop(0, 'rgba(255,255,255,0.55)'); grad.addColorStop(1, c + '55');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(ctr[0], ctr[1], r, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = c; ctx.lineWidth = 2 * U; ctx.stroke();
      // 赤道
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) { const t = i / 64 * 2 * Math.PI, p = pr(vadd(g.c, [g.r * Math.cos(t), g.r * Math.sin(t), 0])); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
      ctx.setLineDash([5 * U, 5 * U]); ctx.lineWidth = 1.4 * U; ctx.stroke(); ctx.setLineDash([]);
    } else if (g.g === 'line' || g.g === 'ray') {
      const seg = g.g === 'ray' ? clipLine(g.p, g.d, R * 1.2) : clipLine(g.p, g.d, R * 1.2);
      if (seg) { line(seg[0], seg[1], c, lw); if (o.name) { const q = pr(seg[1]); label(ctx, o.name, q[0] + 8 * U, q[1] - 12 * U, c, U); } }
    } else if (g.g === 'seg') {
      line(g.a, g.b, c, lw);
    } else if (g.g === 'curve') {
      ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath();
      for (let i = 0; i <= 400; i++) { const t = g.t0 + (g.t1 - g.t0) * i / 400, q = pr(V3(g.at(t))); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
      ctx.stroke();
    } else if (g.g === 'vector') {
      const t = g.tail || [0, 0, 0], e = vadd(t, g.vec);
      if (g.sum) {
        const [a, b] = g.sum;
        if (isVec(a) && isVec(b) && !a.pt && !b.pt) { const A = vadd(t, V3(a.vec)), B = vadd(t, V3(b.vec)); line(A, e, '#9A958B', 1.6 * U, [6 * U, 6 * U]); line(B, e, '#9A958B', 1.6 * U, [6 * U, 6 * U]); }
      }
      const p = pr(t), q = pr(e);
      arrow(ctx, p[0], p[1], q[0], q[1], c, U, o.i === hi ? 5 : 3.4);
      if (g.crossOf) {
        // 外積：在起點畫直角記號
        const [a, b] = g.crossOf.map(v => vecOf(v));
        const k = 0.35, A = vadd(t, vmul(vunit(a), k)), N = vadd(t, vmul(vunit(g.vec), k)), M = vadd(A, vmul(vunit(g.vec), k));
        line(A, M, c, 1.4 * U); line(M, N, c, 1.4 * U); void b;
      }
      if (o.name) { const m = pr(vadd(t, vmul(g.vec, 0.6))); label(ctx, o.name, m[0] + 10 * U, m[1] - 14 * U, c, U); }
    } else if (g.g === 'point' || g.g === 'points') {
      const pts = g.g === 'point' ? [g.p] : g.pts;
      pts.forEach((pt, k) => {
        if (state.guides !== false) guides(ctx, pt, pr, U, c);
        const q = pr(pt);
        ctx.beginPath(); ctx.arc(q[0], q[1], (o.i === hi ? 8 : 6) * U, 0, 2 * Math.PI); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 2 * U; ctx.strokeStyle = '#fff'; ctx.stroke();
        if (o.name) label(ctx, pts.length > 1 ? `${o.name}${k + 1}` : o.name, q[0] + 10 * U, q[1] - 16 * U, c, U);
      });
    }
  }
}

/** 輔助線：從點往 xy 平面畫垂線，再連到兩軸，看得出座標 */
function guides(ctx, p, pr, U, color) {
  const foot = [p[0], p[1], 0];
  const seg = (a, b) => { const q = pr(a), r = pr(b); ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(r[0], r[1]); ctx.stroke(); };
  ctx.save(); ctx.setLineDash([4 * U, 5 * U]); ctx.lineWidth = 1.3 * U; ctx.strokeStyle = color + 'AA';
  if (p[2]) seg(p, foot);
  if (p[0]) seg(foot, [0, p[1], 0]);
  if (p[1]) seg(foot, [p[0], 0, 0]);
  if (p[2] && (p[0] || p[1])) seg(p, [0, 0, p[2]]);
  ctx.restore();
}

/* ================= 指令說明 ================= */
export const HELP = [
  ['點', 'A=(1, 2)　A=(1, 2, 3)　M=midpoint(A, B)　G=centroid(A, B, C)'],
  ['向量', 'u=(1, -2, 2)　u=AB　u=B-A　u+v　2u　u×v（外積）　u·v（內積）　|u|'],
  ['向量運算', 'angle(u, v)　proj(u, v)（u 在 v 的投影）　unit(u)　volume(u, v, w)'],
  ['數字、滑桿', 'a=2（會出現滑桿）　k=slider(1, 0, 10, 0.5)　d=|AB|'],
  ['函數', 'f(x)=x^2-2x+1　y=sin(x)　f\'(x)　tangent(1, f)　integral(f, 0, 2)'],
  ['方程式', 'g: 2x+3y=6　c: x^2+y^2=9　x^2/9+y^2/4=1'],
  ['直線、線段', 'line(A, B)　line(A, u)　segment(A, B)　ray(A, B)　perp(A, L)　parallel(A, L)'],
  ['圓、多邊形', 'circle(A, 3)　circle(A, B)　polygon(A, B, C)　area(…)'],
  ['空間', 'E: x+y+z=3　plane(A, B, C)　plane(A, n)　sphere(A, 2)　z=x^2+y^2　normal(E)'],
  ['距離、交點', 'distance(A, E)　distance(L1, L2)　intersect(L, E)　intersect(E, F)　foot(A, E)　reflect(A, E)'],
  ['曲線', 'curve(cos(t), sin(t), t, 0, 2pi)　curve(cos(t), sin(t), t/4, t, 0, 12)']
];
