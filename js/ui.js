import { icon } from './icons.js';
import { recentColors, pushColor, toast, store } from './store.js';

/** 鍵盤和簡報筆：PageDown／→／↓／空白＝下一頁，PageUp／←／↑＝上一頁，B 或 .＝黑屏 */
export function bindPageKeys({ next, prev, black }) {
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('textarea, input, select, [contenteditable]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'PageDown' || k === 'ArrowRight' || k === 'ArrowDown' || k === ' ') { e.preventDefault(); next(); }
    else if (k === 'PageUp' || k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); prev(); }
    else if (k === 'b' || k === 'B' || k === '.') { e.preventDefault(); black(); }
  });
}

/** 兩指點一下復原、三指點一下重做（可在設定關掉） */
export function tapHandler(session) {
  return n => {
    if (n === 2 && store.get('tap2Undo', true)) { if (session.undo()) toast('復原', 900); }
    if (n === 3 && store.get('tap3Redo', true)) { if (session.redo()) toast('重做', 900); }
  };
}

/**
 * 偵測電子筆（S Pen、Apple Pencil、Wacom…）。
 * 網頁拿不到藍牙配對狀態，只能在筆第一次碰到螢幕時，從觸控事件的種類（pen）知道是筆。
 * 寫字本身不靠藍牙，藍牙只負責筆上的按鈕和隔空手勢。
 */
export function watchPen(onPen) {
  let seen = false;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'pen' || seen) return;
    seen = true;
    toast('偵測到電子筆');
    onPen && onPen(e);
  }, true);
}

/** 長按（觸控）顯示名稱；滑鼠移上去時由 CSS 顯示 */
export function enableLongPressTips(root = document) {
  let timer, el;
  root.addEventListener('pointerdown', e => {
    const t = e.target.closest('[data-label]');
    if (!t || e.pointerType === 'mouse') return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (el) el.classList.remove('tip-on');
      el = t;
      t.classList.add('tip-on');
      setTimeout(() => t.classList.remove('tip-on'), 1400);
    }, 420);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(ev, () => clearTimeout(timer));
}

/** 顏色、粗細、線條樣式。用在畫筆與螢光筆的第二層選單 */
/* ---------- 內建選色器（不用各裝置自己的選色視窗） ---------- */
function hsvToHex(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}
/** 在元素上拖曳時回報 0–1 的位置 */
function drag(el, fn) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* 略過 */ }
    const at = ev => { const r = el.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); };
    at(e);
    const mv = ev => at(ev);
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

/** 顏色、粗細、線條樣式。用在畫筆與螢光筆的第二層選單 */
export function toolOptions(ink, onChange = () => {}) {
  const el = document.createElement('div');
  el.className = 'opts';
  let picking = false;
  let hsv = hexToHsv(ink.color);
  const line = dash => `<svg width="44" height="12" viewBox="0 0 44 12" aria-hidden="true"><path d="M3 6h38" stroke="currentColor" stroke-width="3" stroke-linecap="round"${dash ? ' stroke-dasharray="6 6"' : ''}/></svg>`;
  const aKey = () => (ink.tool === 'hl' ? 'hlAlpha' : 'alpha');
  const alpha = () => (ink[aKey()] != null ? ink[aKey()] : 1);
  const dotSize = () => Math.max(4, Math.min(44, (ink.tool === 'hl' ? ink.size * 3.5 : ink.size) * 1.4));

  function render() {
    const cols = recentColors();
    const cur = ink.color.toLowerCase();
    el.innerHTML = `
      <div class="swatches">
        ${cols.map(c => `<button type="button" class="sw" style="--c:${c}" data-c="${c}" aria-label="顏色 ${c}" aria-pressed="${c.toLowerCase() === cur && !picking}"></button>`).join('')}
        <button type="button" class="sw sw-add" data-label="自訂顏色" data-tip="top" aria-label="自訂顏色" aria-expanded="${picking}">${icon(picking ? 'close' : 'plus', 20)}</button>
      </div>
      ${picking ? `<div class="picker">
        <div class="sv" role="slider" aria-label="飽和度與亮度"><span class="sv-white"></span><span class="sv-black"></span><span class="knob sv-knob"></span></div>
        <div class="hue" role="slider" aria-label="色相"><span class="knob hue-knob"></span></div>
        <div class="pick-row"><span class="pick-prev"></span><button type="button" class="pick-ok">用這個顏色</button></div>
      </div>` : ''}
      <div class="size">
        <span class="size-dot"><span style="width:${dotSize()}px;height:${dotSize()}px;background:${ink.color};opacity:${alpha()}"></span></span>
        <input type="range" min="1" max="30" step="1" value="${ink.size}" aria-label="粗細">
      </div>
      <div class="size">
        <span class="alpha-chip" aria-hidden="true"><span style="background:${ink.color};opacity:${alpha()}"></span></span>
        <input type="range" class="alpha" min="10" max="100" step="5" value="${Math.round(alpha() * 100)}" aria-label="透明度">
      </div>
      ${ink.tool === 'pen' ? `<div class="dash">
        <button type="button" data-dash="0" aria-pressed="${!ink.dash}" aria-label="實線">${line(false)}</button>
        <button type="button" data-dash="1" aria-pressed="${!!ink.dash}" aria-label="虛線">${line(true)}</button>
      </div>` : ''}`;
    el.querySelectorAll('.sw[data-c]').forEach(b => b.onclick = () => { ink.color = b.dataset.c; pushColor(ink.color); picking = false; render(); onChange(); });
    el.querySelector('.sw-add').onclick = () => { picking = !picking; hsv = hexToHsv(ink.color); render(); };
    if (picking) {
      const sv = el.querySelector('.sv'), hue = el.querySelector('.hue');
      const paint = () => {
        const hex = hsvToHex(hsv[0], hsv[1], hsv[2]);
        ink.color = hex;
        sv.style.background = `hsl(${hsv[0]} 100% 50%)`;
        const k = el.querySelector('.sv-knob');
        k.style.left = hsv[1] * 100 + '%'; k.style.top = (1 - hsv[2]) * 100 + '%'; k.style.background = hex;
        const hk = el.querySelector('.hue-knob');
        hk.style.left = hsv[0] / 360 * 100 + '%'; hk.style.background = `hsl(${hsv[0]} 100% 50%)`;
        el.querySelector('.pick-prev').style.background = hex;
        el.querySelector('.size-dot span').style.background = hex;
        el.querySelector('.alpha-chip span').style.background = hex;
      };
      drag(sv, (x, y) => { hsv[1] = x; hsv[2] = 1 - y; paint(); });
      drag(hue, x => { hsv[0] = Math.min(359.9, x * 360); paint(); });
      el.querySelector('.pick-ok').onclick = () => { pushColor(ink.color); picking = false; render(); onChange(); };
      paint();
    }
    const ar = el.querySelector('input.alpha');
    ar.oninput = () => {
      ink[aKey()] = +ar.value / 100;
      el.querySelector('.alpha-chip span').style.opacity = alpha();
      el.querySelector('.size-dot span').style.opacity = alpha();
    };
    ar.onchange = onChange;
    const range = el.querySelector('input[type=range]:not(.alpha)');
    range.oninput = () => {
      ink.size = +range.value;
      const s = el.querySelector('.size-dot span');
      s.style.width = s.style.height = dotSize() + 'px';
    };
    range.onchange = onChange;
    el.querySelectorAll('[data-dash]').forEach(b => b.onclick = () => { ink.dash = b.dataset.dash === '1'; render(); onChange(); });
  }
  render();
  el.refresh = render;
  return el;
}
