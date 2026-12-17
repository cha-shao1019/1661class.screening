import { icon } from './icons.js';
import { recentColors, pushColor, toast } from './store.js';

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
export function toolOptions(ink, onChange = () => {}) {
  const el = document.createElement('div');
  el.className = 'opts';
  const line = dash => `<svg width="44" height="12" viewBox="0 0 44 12" aria-hidden="true"><path d="M3 6h38" stroke="currentColor" stroke-width="3" stroke-linecap="round"${dash ? ' stroke-dasharray="6 6"' : ''}/></svg>`;

  function render() {
    const cols = recentColors();
    const cur = ink.color.toLowerCase();
    const dot = Math.max(4, Math.min(44, (ink.tool === 'hl' ? ink.size * 3.5 : ink.size) * 1.4));
    el.innerHTML = `
      <div class="swatches">
        ${cols.map(c => `<button type="button" class="sw" style="--c:${c}" data-c="${c}" aria-label="顏色 ${c}" aria-pressed="${c.toLowerCase() === cur}"></button>`).join('')}
        <label class="sw sw-add" data-label="自訂顏色">${icon('plus', 20)}<input type="color" value="${ink.color}" aria-label="自訂顏色"></label>
      </div>
      <div class="size">
        <span class="size-dot"><span style="width:${dot}px;height:${dot}px;background:${ink.color};opacity:${ink.tool === 'hl' ? 0.45 : 1}"></span></span>
        <input type="range" min="1" max="30" step="1" value="${ink.size}" aria-label="粗細">
      </div>
      ${ink.tool === 'pen' ? `<div class="dash">
        <button type="button" data-dash="0" aria-pressed="${!ink.dash}" aria-label="實線">${line(false)}</button>
        <button type="button" data-dash="1" aria-pressed="${!!ink.dash}" aria-label="虛線">${line(true)}</button>
      </div>` : ''}`;
    el.querySelectorAll('.sw[data-c]').forEach(b => b.onclick = () => { ink.color = b.dataset.c; pushColor(ink.color); render(); onChange(); });
    const picker = el.querySelector('input[type=color]');
    picker.oninput = () => { ink.color = picker.value; el.querySelector('.size-dot span').style.background = picker.value; };
    picker.onchange = () => { ink.color = picker.value; pushColor(picker.value); render(); onChange(); };
    const range = el.querySelector('input[type=range]');
    range.oninput = () => {
      ink.size = +range.value;
      const d = Math.max(4, Math.min(44, (ink.tool === 'hl' ? ink.size * 3.5 : ink.size) * 1.4));
      const s = el.querySelector('.size-dot span');
      s.style.width = s.style.height = d + 'px';
    };
    range.onchange = onChange;
    el.querySelectorAll('[data-dash]').forEach(b => b.onclick = () => { ink.dash = b.dataset.dash === '1'; render(); onChange(); });
  }
  render();
  el.refresh = render;
  return el;
}
