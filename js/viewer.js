// 把一個檔案的某一頁畫進「紙面」(.sheet)。紙面依檔案比例縮放到可用空間，不變形也不裁切。
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { resolveUrl } from './channel.js';
import { withCaptureHelper } from './capture.js';
import { paperSvg, drawPaper } from './paper.js';
import { APPS } from './apps.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const docs = new Map();
export function loadPdf(url) {
  if (!docs.has(url)) docs.set(url, resolveUrl(url).then(u => pdfjs.getDocument({ url: u }).promise));
  return docs.get(url);
}

// 畫好的 PDF 頁面暫存起來；翻到下一頁時直接貼上，不用等
const pageCache = new Map();
const cacheKey = (url, page, w) => `${url}|${page}|${w}`;
function remember(key, canvas) {
  pageCache.delete(key);
  pageCache.set(key, canvas);
  while (pageCache.size > 8) pageCache.delete(pageCache.keys().next().value);
}
async function paintPage(doc, page, cssWidth) {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  const pg = await doc.getPage(page + 1);
  const base = pg.getViewport({ scale: 1 });
  // 放大很多時，畫布最長邊不超過 4096，避免超過瀏覽器上限
  const scale = Math.min(cssWidth * d / base.width, 4096 / Math.max(base.width, base.height));
  const v = pg.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(v.width); c.height = Math.round(v.height);
  await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
  return c;
}

export class Viewer {
  constructor(stage, { pad = 0, muted = false, onLayout, onPages, onMedia, onApp } = {}) {
    this.stage = stage;
    Object.assign(this, { pad, muted, onLayout, onPages, onMedia, onApp });
    this.sheet = document.createElement('div');
    this.sheet.className = 'sheet';
    this.sheet.hidden = true;
    stage.appendChild(this.sheet);
    this.ratio = 16 / 9;
    this.key = null;
    this.token = 0;
    new ResizeObserver(() => this.layout()).observe(stage);
  }

  async show(file, page = 0) {
    const key = file ? `${file.id}|${file.kind}|${file.url}|${file.kind === 'pdf' ? page : 0}` : null;
    if (key === this.key) {
      // 立體圖形：別台改了角度、形狀，只更新畫面
      if (file && APPS[file.kind] && this.mediaEl && this.mediaEl.app) this.mediaEl.app.set(file[APPS[file.kind].field]);
      return;
    }
    this.key = key;
    const t = ++this.token;
    // 舊畫面先留著，新畫面準備好才換掉，翻頁時不會閃白
    const old = this.mediaEl;
    this.file = file;
    this.page = page;
    if (!file) { if (old) old.remove(); this.mediaEl = null; this.sheet.hidden = true; return; }

    let el;
    if (file.kind === 'pdf') {
      el = document.createElement('canvas');
      try {
        const doc = await loadPdf(file.url);
        if (t !== this.token) return;
        this.onPages && this.onPages(doc.numPages);
        this.pdfPage = await doc.getPage(Math.min(page + 1, doc.numPages));
        if (t !== this.token) return;
        const v = this.pdfPage.getViewport({ scale: 1 });
        this.ratio = v.width / v.height;
        this.doc = doc;
        const hit = pageCache.get(cacheKey(file.url, page, this.w));
        if (hit) { el.width = hit.width; el.height = hit.height; el.getContext('2d').drawImage(hit, 0, 0); }
      } catch (err) {
        el = this.#note('PDF 讀取失敗：' + (err && err.message ? err.message : '檔案可能已失效'));
        this.ratio = 16 / 9;
      }
    } else if (file.kind === 'image') {
      el = new Image();
      el.alt = file.name;
      el.src = await resolveUrl(file.url);
      if (t !== this.token) return;
      try { await el.decode(); } catch { /* 顯示破圖即可 */ }
      if (t !== this.token) return;
      this.ratio = (el.naturalWidth || 16) / (el.naturalHeight || 9);
    } else if (file.kind === 'video' || file.kind === 'audio') {
      el = document.createElement(file.kind === 'video' ? 'video' : 'audio');
      el.src = await resolveUrl(file.url);
      if (t !== this.token) return;
      el.controls = true;
      el.playsInline = true;
      el.muted = this.muted;
      el.preload = 'metadata';
      this.ratio = 16 / 9;
      if (file.kind === 'video') {
        el.addEventListener('loadedmetadata', () => {
          if (el.videoWidth) { this.ratio = el.videoWidth / el.videoHeight; this.layout(); }
        });
      }
      for (const ev of ['play', 'pause', 'seeked']) {
        el.addEventListener(ev, () => {
          if (this.applying) return;
          this.onMedia && this.onMedia({ playing: !el.paused, t: el.currentTime, at: Date.now() });
        });
      }
    } else if (file.kind === 'html') {
      el = document.createElement('iframe');
      el.setAttribute('sandbox', 'allow-scripts');
      el.title = file.name;
      this.ratio = 16 / 9;
      // 放進獨立的 frame.html 裡執行（網站的安全政策比較嚴，那一頁另外放寬給老師的 HTML 用）
      const html = resolveUrl(file.url).then(u => fetch(u)).then(r => r.text()).then(withCaptureHelper)
        .catch(() => '<p style="font:16px sans-serif">HTML 讀取失敗</p>');
      const onReady = e => {
        if (e.source !== el.contentWindow || !e.data || e.data.type !== 'loneduck-frame-ready') return;
        html.then(h => { if (t === this.token && el.contentWindow) el.contentWindow.postMessage({ type: 'loneduck-html', html: h }, '*'); });
      };
      addEventListener('message', onReady);
      el.addEventListener('load', () => setTimeout(() => removeEventListener('message', onReady), 4000), { once: true });
      el.src = 'frame.html';
    } else if (file.kind === 'converting') {
      el = this.#note('PowerPoint 轉檔中，好了會自動出現…');
      this.ratio = 16 / 9;
    } else if (file.kind === 'error') {
      el = this.#note('轉檔失敗：' + (file.error || '原因不明') + '。請先在 PowerPoint 另存成 PDF 再上傳。');
      this.ratio = 16 / 9;
    } else if (file.kind === 'board') {
      el = document.createElement('div');
      if (file.bg) el.innerHTML = paperSvg(file.bg);
      this.ratio = 16 / 9;
    } else if (APPS[file.kind]) {
      const A = APPS[file.kind];
      el = document.createElement('div');
      el.classList.add('media-app');
      this.ratio = 16 / 9;
      el.app = new A.View(el, file[A.field], s => this.onApp && this.onApp(file.id, A.field, s));
    }
    el.classList.add('media', 'media-' + file.kind);
    if (old) old.remove();
    this.mediaEl = el;
    this.sheet.prepend(el);
    this.sheet.hidden = false;
    this.layout(true);
  }

  #note(msg) {
    const d = document.createElement('div');
    d.className = 'media-note';
    d.textContent = msg;
    return d;
  }

  /** 讓播放狀態跟上另一端 */
  syncMedia(m) {
    const el = this.mediaEl;
    if (!m || !el || !(el instanceof HTMLMediaElement)) return;
    this.applying = true;
    const target = m.playing ? m.t + (Date.now() - m.at) / 1000 : m.t;
    if (Math.abs(el.currentTime - target) > 0.6) el.currentTime = target;
    if (m.playing && el.paused) el.play().catch(() => {});
    if (!m.playing && !el.paused) el.pause();
    setTimeout(() => { this.applying = false; }, 300);
  }

  /**
   * 檢視範圍。null＝自動：直式檔案填滿寬度、從頂端開始；橫式檔案整頁顯示。
   * { page: true }＝整頁；{ z, x, y }＝倍率（以填滿寬度為 1）與畫面中心落在檔案上的位置（0–1）。
   */
  setView(v) {
    this.view = v || null;
    this.layout();
  }

  /** 舞台上的一點（相對舞台左上角）對應到檔案上的哪裡（0–1） */
  docAt(cx, cy) {
    return [(cx - this.pad - this.left) / this.w, (cy - this.pad - this.top) / this.h];
  }

  /** 要讓檔案上的點 D 出現在舞台上的 (cx, cy)，倍率為 z 時的檢視範圍 */
  viewAt(D, cx, cy, z) {
    z = this.clampZ(z);
    const w = this.pw * z, h = this.pw / this.ratio * z;
    const left = cx - this.pad - D[0] * w, top = cy - this.pad - D[1] * h;
    return { z, x: (this.pw / 2 - left) / w, y: (this.ph / 2 - top) / h };
  }

  clampZ(z) {
    const pageZ = Math.min(1, this.ph / (this.pw / this.ratio));
    return Math.min(Math.max(4, pageZ * 4), Math.max(pageZ, z));
  }

  /** 翻頁鍵：放大或直式檔案時先往下（上）捲，捲到底才回傳 false 讓它翻頁 */
  step(dir) {
    if (!this.eff || this.h <= this.ph + 1) return null;
    const atEnd = dir > 0 ? this.top <= this.ph - this.h + 1 : this.top >= -1;
    if (atEnd) return null;
    const v = { z: this.eff.z, x: this.eff.x, y: this.eff.y + dir * 0.85 * this.ph / this.h };
    this.setView(v);
    return this.eff;
  }

  layout(force) {
    if (this.sheet.hidden) return;
    const r = this.stage.getBoundingClientRect();
    const pw = r.width - this.pad * 2, ph = r.height - this.pad * 2;
    if (pw <= 0 || ph <= 0) return;
    this.pw = pw; this.ph = ph;
    const h0 = pw / this.ratio;
    const v = this.view || (this.ratio < 1 ? { z: 1, x: 0.5, y: 0 } : { page: true });
    const z = v.page ? this.clampZ(0) : this.clampZ(v.z);
    const w = Math.floor(pw * z), h = Math.floor(h0 * z);
    let left = (pw - w) / 2, top = (ph - h) / 2;
    if (w > pw) left = Math.min(0, Math.max(pw - w, pw / 2 - (v.page ? 0.5 : v.x) * w));
    if (h > ph) top = Math.min(0, Math.max(ph - h, ph / 2 - (v.page ? 0.5 : v.y) * h));
    left = Math.round(left); top = Math.round(top);
    this.left = left; this.top = top;
    this.eff = { z, x: (pw / 2 - left) / w, y: (ph / 2 - top) / h };
    const s = this.sheet.style;
    s.width = w + 'px'; s.height = h + 'px';
    s.left = left + this.pad + 'px';
    s.top = top + this.pad + 'px';
    const changed = force || w !== this.w || h !== this.h;
    this.w = w; this.h = h;
    if (!changed) return;
    // 縮放時畫布先跟著拉伸，停下來 0.1 秒後再用新的解析度重畫，拖起來才順
    clearTimeout(this.rt);
    const redraw = () => {
      this.onLayout && this.onLayout(this.w, this.h);
      if (this.file && this.file.kind === 'pdf' && this.pdfPage) this.#renderPdf();
    };
    if (force) redraw(); else this.rt = setTimeout(redraw, 100);
  }

  async #renderPdf() {
    const el = this.mediaEl, t = this.token, file = this.file, page = this.page, w = this.w, doc = this.doc;
    if (!(el instanceof HTMLCanvasElement) || !doc) return;
    const key = cacheKey(file.url, page, w);
    let c = pageCache.get(key);
    if (!c) {
      try { c = await paintPage(doc, page, w); } catch { return; }
      remember(key, c);
    }
    if (t !== this.token) return;
    el.width = c.width; el.height = c.height;
    el.getContext('2d').drawImage(c, 0, 0);
    // 有空時先把下一頁和上一頁畫好
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 120));
    for (const p of [page + 1, page - 1]) {
      if (p < 0 || p >= doc.numPages || pageCache.has(cacheKey(file.url, p, w))) continue;
      idle(() => paintPage(doc, p, w).then(cc => remember(cacheKey(file.url, p, w), cc)).catch(() => {}));
    }
  }
}

/** 匯出筆記用：把某一頁畫成 canvas（寬 1600px） */
export async function renderPageCanvas(file, page, width = 1600) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (file.kind === 'pdf') {
    const doc = await loadPdf(file.url);
    const pg = await doc.getPage(page + 1);
    const v = pg.getViewport({ scale: width / pg.getViewport({ scale: 1 }).width });
    c.width = Math.round(v.width); c.height = Math.round(v.height);
    await pg.render({ canvasContext: ctx, viewport: v }).promise;
    return c;
  }
  if (file.kind === 'image') {
    const img = new Image();
    img.src = await resolveUrl(file.url);
    await img.decode();
    c.width = width; c.height = Math.round(width * img.naturalHeight / img.naturalWidth);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  c.width = width; c.height = Math.round(width * 9 / 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  if (file.kind === 'board' && file.bg) await drawPaper(ctx, file.bg, c.width, c.height);
  if (APPS[file.kind]) APPS[file.kind].draw(ctx, c.width, c.height, file[APPS[file.kind].field]);
  else if (file.kind !== 'board') {
    ctx.fillStyle = '#8A857C';
    ctx.font = '28px sans-serif';
    ctx.fillText(file.name, 40, 60);
  }
  return c;
}
