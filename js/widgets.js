/* 課堂工具：浮在大屏上的小卡片，可拖曳、可同時開好幾個。只在這台螢幕上，不影響筆記。
 * 計時器、碼表、抽號、分組、計分板。 */
import { store } from './store.js';

const TOOLS = { timer: '計時器', stopwatch: '碼表', picker: '抽號', groups: '分組', score: '計分板' };
const pad = n => String(n).padStart(2, '0');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let audio;
function beep(times = 3) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.45;
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.start(t); o.stop(t + 0.4);
    }
  } catch { /* 沒聲音也沒關係 */ }
}

class Card {
  constructor(host, kind, mgr) {
    this.kind = kind; this.mgr = mgr;
    const el = this.el = document.createElement('section');
    el.className = 'wcard wcard-' + kind;
    el.innerHTML = `<header class="wc-head"><span>${TOOLS[kind]}</span><button type="button" class="wc-x" aria-label="關閉">×</button></header><div class="wc-body"></div>`;
    host.appendChild(el);
    this.body = el.querySelector('.wc-body');
    el.querySelector('.wc-x').onclick = () => mgr.remove(this);
    const head = el.querySelector('.wc-head');
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      head.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX - this.x, y: e.clientY - this.y };
      mgr.front(this);
    });
    head.addEventListener('pointermove', e => { if (this.drag) { this.x = e.clientX - this.drag.x; this.y = e.clientY - this.drag.y; this.place(); } });
    head.addEventListener('pointerup', () => { this.drag = null; });
    el.addEventListener('pointerdown', e => { e.stopPropagation(); mgr.front(this); });
    el.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) this.act(b.dataset.a, b); });
    el.addEventListener('input', e => this.input && this.input(e.target));
    this.init();
    // 放在上一張卡片的右邊，放不下就換到下面
    const last = mgr.list[mgr.list.length - 1], w = el.offsetWidth;
    if (last) {
      const r = last.el.getBoundingClientRect();
      if (r.right + 16 + w < innerWidth - 90) { this.x = r.right + 16; this.y = r.top; }
      else { this.x = 90; this.y = Math.min(innerHeight - 200, r.bottom + 16); }
    } else { this.x = 90; this.y = 90; }
    this.place();
  }
  place() {
    this.x = Math.max(0, Math.min(innerWidth - 120, this.x)); this.y = Math.max(0, Math.min(innerHeight - 60, this.y));
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;
  }
  destroy() { clearInterval(this.iv); cancelAnimationFrame(this.raf); this.el.remove(); }
}

/* ---------- 計時器 ---------- */
class Timer extends Card {
  init() { this.total = 300; this.left = 300; this.run = false; this.render(); }
  render() {
    const m = Math.floor(this.left / 60), s = Math.floor(this.left % 60);
    this.body.innerHTML = `<div class="wc-big${this.left <= 10 && this.run ? ' warn' : ''}${this.done ? ' done' : ''}">${pad(m)}:${pad(s)}</div>
      <div class="wc-row">${[1, 3, 5, 10].map(n => `<button type="button" data-a="set" data-n="${n}">${n} 分</button>`).join('')}
        <button type="button" data-a="plus">＋1</button><button type="button" data-a="minus">−1</button></div>
      <div class="wc-row"><button type="button" class="wc-main" data-a="go">${this.run ? '暫停' : '開始'}</button><button type="button" data-a="reset">重設</button></div>`;
  }
  act(a, b) {
    if (a === 'set') { this.total = this.left = +b.dataset.n * 60; this.done = false; }
    if (a === 'plus') { this.left += 60; this.total += 60; this.done = false; }
    if (a === 'minus') { this.left = Math.max(0, this.left - 60); }
    if (a === 'reset') { this.left = this.total; this.run = false; this.done = false; clearInterval(this.iv); }
    if (a === 'go') {
      this.run = !this.run;
      clearInterval(this.iv);
      if (this.run) {
        let last = performance.now();
        this.iv = setInterval(() => {
          const now = performance.now(); this.left = Math.max(0, this.left - (now - last) / 1000); last = now;
          if (this.left <= 0) { this.run = false; this.done = true; clearInterval(this.iv); beep(4); }
          this.render();
        }, 200);
      }
    }
    this.render();
  }
}

/* ---------- 碼表 ---------- */
class Stopwatch extends Card {
  init() { this.ms = 0; this.run = false; this.laps = []; this.render(); }
  fmt(ms) { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100; return `${pad(m)}:${pad(s)}.${pad(c)}`; }
  render() {
    this.body.innerHTML = `<div class="wc-big">${this.fmt(this.ms)}</div>
      <div class="wc-row"><button type="button" class="wc-main" data-a="go">${this.run ? '暫停' : '開始'}</button><button type="button" data-a="lap">計圈</button><button type="button" data-a="reset">歸零</button></div>
      ${this.laps.length ? `<ol class="wc-laps">${this.laps.map(l => `<li>${this.fmt(l)}</li>`).join('')}</ol>` : ''}`;
  }
  act(a) {
    if (a === 'go') {
      this.run = !this.run;
      cancelAnimationFrame(this.raf);
      if (this.run) {
        const start = performance.now() - this.ms;
        const step = () => { this.ms = performance.now() - start; const big = this.body.querySelector('.wc-big'); if (big) big.textContent = this.fmt(this.ms); this.raf = requestAnimationFrame(step); };
        this.raf = requestAnimationFrame(step);
      }
    }
    if (a === 'lap' && this.run) this.laps.unshift(this.ms);
    if (a === 'reset') { cancelAnimationFrame(this.raf); this.run = false; this.ms = 0; this.laps = []; }
    this.render();
  }
}

/* ---------- 抽號 ---------- */
class Picker extends Card {
  init() { this.n = store.get('classSize', 30); this.picked = []; this.noRepeat = true; this.cur = null; this.render(); }
  render() {
    this.body.innerHTML = `<div class="wc-big wc-pick">${this.cur ?? '？'}</div>
      <div class="wc-row"><label class="wc-num">全班 <input type="number" min="2" max="99" value="${this.n}" data-k="n" inputmode="numeric"> 人</label>
        <label class="wc-chk"><input type="checkbox" data-k="nr" ${this.noRepeat ? 'checked' : ''}>不重複</label></div>
      <div class="wc-row"><button type="button" class="wc-main" data-a="pick">抽一個</button><button type="button" data-a="clear">重新開始</button></div>
      ${this.picked.length ? `<p class="wc-hist">抽過：${this.picked.join('、')}</p>` : ''}`;
  }
  input(t) {
    if (t.dataset.k === 'n') { this.n = Math.max(2, Math.min(99, +t.value || 30)); store.set('classSize', this.n); }
    if (t.dataset.k === 'nr') this.noRepeat = t.checked;
  }
  act(a) {
    if (a === 'clear') { this.picked = []; this.cur = null; this.render(); return; }
    if (a !== 'pick') return;
    const pool = Array.from({ length: this.n }, (_, i) => i + 1).filter(x => !this.noRepeat || !this.picked.includes(x));
    if (!pool.length) { this.cur = '抽完了'; this.render(); return; }
    const final = pool[Math.floor(Math.random() * pool.length)];
    // 數字跑一下再停
    let k = 0;
    clearInterval(this.iv);
    this.iv = setInterval(() => {
      const big = this.body.querySelector('.wc-pick');
      if (big) big.textContent = pool[Math.floor(Math.random() * pool.length)];
      if (++k > 14) { clearInterval(this.iv); this.cur = final; this.picked.push(final); this.render(); }
    }, 60);
  }
}

/* ---------- 分組 ---------- */
class Groups extends Card {
  init() { this.n = store.get('classSize', 30); this.k = 6; this.groups = null; this.render(); }
  render() {
    this.body.innerHTML = `<div class="wc-row"><label class="wc-num">全班 <input type="number" min="2" max="99" value="${this.n}" data-k="n" inputmode="numeric"> 人</label>
        <label class="wc-num">分成 <input type="number" min="2" max="12" value="${this.k}" data-k="k" inputmode="numeric"> 組</label>
        <button type="button" class="wc-main" data-a="make">分組</button></div>
      ${this.groups ? `<div class="wc-groups">${this.groups.map((g, i) => `<div><b>第 ${i + 1} 組</b><span>${g.join('、')}</span></div>`).join('')}</div>` : ''}`;
  }
  input(t) {
    if (t.dataset.k === 'n') { this.n = Math.max(2, Math.min(99, +t.value || 30)); store.set('classSize', this.n); }
    if (t.dataset.k === 'k') this.k = Math.max(2, Math.min(12, +t.value || 6));
  }
  act(a) {
    if (a !== 'make') return;
    const ids = shuffle(Array.from({ length: this.n }, (_, i) => i + 1));
    this.groups = Array.from({ length: this.k }, () => []);
    ids.forEach((x, i) => this.groups[i % this.k].push(x));
    this.groups.forEach(g => g.sort((a, b) => a - b));
    this.render();
  }
}

/* ---------- 計分板 ---------- */
class Score extends Card {
  init() { this.teams = Array.from({ length: 4 }, (_, i) => ({ name: `第 ${i + 1} 組`, s: 0 })); this.render(); }
  render() {
    this.body.innerHTML = `<div class="wc-score">${this.teams.map((t, i) => `<div class="wc-team"><input value="${t.name.replace(/"/g, '&quot;')}" data-t="${i}" aria-label="組名">
        <div class="wc-pts">${t.s}</div><div class="wc-row"><button type="button" data-a="dec" data-i="${i}">−1</button><button type="button" class="wc-main" data-a="inc" data-i="${i}">＋1</button></div></div>`).join('')}</div>
      <div class="wc-row"><button type="button" data-a="add">加一組</button><button type="button" data-a="del">少一組</button><button type="button" data-a="zero">全部歸零</button></div>`;
  }
  input(t) { if (t.dataset.t != null) this.teams[+t.dataset.t].name = t.value; }
  act(a, b) {
    const i = +b.dataset.i;
    if (a === 'inc') this.teams[i].s++;
    if (a === 'dec') this.teams[i].s--;
    if (a === 'add' && this.teams.length < 8) this.teams.push({ name: `第 ${this.teams.length + 1} 組`, s: 0 });
    if (a === 'del' && this.teams.length > 2) this.teams.pop();
    if (a === 'zero') this.teams.forEach(t => { t.s = 0; });
    this.render();
  }
}

const KINDS = { timer: Timer, stopwatch: Stopwatch, picker: Picker, groups: Groups, score: Score };

export class Widgets {
  constructor(host, { onChange } = {}) { this.host = host; this.onChange = onChange; this.list = []; }
  get labels() { return TOOLS; }
  has(kind) { return this.list.some(c => c.kind === kind); }
  toggle(kind) {
    const c = this.list.find(x => x.kind === kind);
    if (c) this.remove(c);
    else { this.list.push(new KINDS[kind](this.host, kind, this)); this.onChange && this.onChange(); }
  }
  remove(c) { c.destroy(); this.list = this.list.filter(x => x !== c); this.onChange && this.onChange(); }
  front(c) { this.host.appendChild(c.el); }
}
