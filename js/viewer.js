// 把一個檔案的某一頁畫進「紙面」(.sheet)。紙面依檔案比例縮放到可用空間，不變形也不裁切。
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const docs = new Map();
export function loadPdf(url) {
  if (!docs.has(url)) docs.set(url, pdfjs.getDocument({ url }).promise);
  return docs.get(url);
}

export class Viewer {
  constructor(stage, { pad = 0, muted = false, onLayout, onPages, onMedia } = {}) {
    this.stage = stage;
    Object.assign(this, { pad, muted, onLayout, onPages, onMedia });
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
    const key = file ? `${file.id}|${file.url}|${file.kind === 'pdf' ? page : 0}` : null;
    if (key === this.key) return;
    this.key = key;
    const t = ++this.token;
    if (this.mediaEl) this.mediaEl.remove();
    this.mediaEl = null;
    this.file = file;
    this.page = page;
    if (!file) { this.sheet.hidden = true; return; }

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
      } catch (err) {
        el = this.#note('PDF 讀取失敗：' + (err && err.message ? err.message : '檔案可能已失效'));
        this.ratio = 16 / 9;
      }
    } else if (file.kind === 'image') {
      el = new Image();
      el.alt = file.name;
      el.src = file.url;
      try { await el.decode(); } catch { /* 顯示破圖即可 */ }
      if (t !== this.token) return;
      this.ratio = (el.naturalWidth || 16) / (el.naturalHeight || 9);
    } else if (file.kind === 'video' || file.kind === 'audio') {
      el = document.createElement(file.kind === 'video' ? 'video' : 'audio');
      el.src = file.url;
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
      fetch(file.url).then(r => r.text()).then(s => { if (t === this.token) el.srcdoc = s; })
        .catch(() => { if (t === this.token) el.srcdoc = '<p style="font:16px sans-serif">HTML 讀取失敗</p>'; });
    } else if (file.kind === 'board') {
      el = document.createElement('div');
      this.ratio = 16 / 9;
    }
    el.classList.add('media', 'media-' + file.kind);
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

  layout(force) {
    if (this.sheet.hidden) return;
    const r = this.stage.getBoundingClientRect();
    const aw = r.width - this.pad * 2, ah = r.height - this.pad * 2;
    if (aw <= 0 || ah <= 0) return;
    let w = aw, h = aw / this.ratio;
    if (h > ah) { h = ah; w = ah * this.ratio; }
    w = Math.floor(w); h = Math.floor(h);
    const s = this.sheet.style;
    s.width = w + 'px'; s.height = h + 'px';
    s.left = Math.round((r.width - w) / 2) + 'px';
    s.top = Math.round((r.height - h) / 2) + 'px';
    const changed = force || w !== this.w || h !== this.h;
    this.w = w; this.h = h;
    if (!changed) return;
    this.onLayout && this.onLayout(w, h);
    if (this.file && this.file.kind === 'pdf' && this.pdfPage) {
      clearTimeout(this.rt);
      this.rt = setTimeout(() => this.#renderPdf(), force ? 0 : 120);
    }
  }

  async #renderPdf() {
    const el = this.mediaEl, pg = this.pdfPage, t = this.token;
    if (!(el instanceof HTMLCanvasElement) || !pg) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const v = pg.getViewport({ scale: (this.w * d) / pg.getViewport({ scale: 1 }).width });
    const off = document.createElement('canvas');
    off.width = Math.round(v.width); off.height = Math.round(v.height);
    if (this.task) { try { this.task.cancel(); } catch { /* 略過 */ } }
    this.task = pg.render({ canvasContext: off.getContext('2d'), viewport: v });
    try { await this.task.promise; } catch { return; }
    if (t !== this.token) return;
    el.width = off.width; el.height = off.height;
    el.getContext('2d').drawImage(off, 0, 0);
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
    img.src = file.url;
    await img.decode();
    c.width = width; c.height = Math.round(width * img.naturalHeight / img.naturalWidth);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  c.width = width; c.height = Math.round(width * 9 / 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  if (file.kind !== 'board') {
    ctx.fillStyle = '#8A857C';
    ctx.font = '28px sans-serif';
    ctx.fillText(file.name, 40, 60);
  }
  return c;
}
