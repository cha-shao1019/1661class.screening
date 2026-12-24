/* 截下「很難寫筆記」的內容：互動 HTML、影片。截下來變成一張圖片頁，在上面寫。
 *
 * HTML 放在 sandbox 的 iframe 裡，外面讀不到它的畫面，所以把一小段程式塞進 HTML，
 * 由它自己把畫面畫成圖片再傳出來。先試整頁（文字、按鈕、canvas 都有），
 * 瀏覽器不讓的話退一步，只拼 canvas。 */

const HELPER = `<script>(function(){
  if (window.__loneduckCapture) return; window.__loneduckCapture = 1;
  function bg(){ var c = getComputedStyle(document.body).backgroundColor;
    if (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') c = getComputedStyle(document.documentElement).backgroundColor;
    return (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') ? '#ffffff' : c; }
  function out(W, H, k){ var c = document.createElement('canvas'); c.width = Math.round(W*k); c.height = Math.round(H*k);
    var x = c.getContext('2d'); x.scale(k, k); x.fillStyle = bg(); x.fillRect(0, 0, W, H); return [c, x]; }
  function canvasesOnly(W, H, k){ var o = out(W, H, k);
    document.querySelectorAll('canvas, video').forEach(function(el){ var r = el.getBoundingClientRect();
      if (r.width && r.height) try { o[1].drawImage(el, r.left, r.top, r.width, r.height); } catch(e){} });
    return o[0].toDataURL('image/jpeg', 0.9); }
  function full(W, H, k){ return new Promise(function(ok, no){
    var real = document.querySelectorAll('canvas, video'), clone = document.documentElement.cloneNode(true);
    var copies = clone.querySelectorAll('canvas, video');
    real.forEach(function(el, i){ var img = document.createElement('img'), r = el.getBoundingClientRect();
      try { var c = document.createElement('canvas'); c.width = el.width || el.videoWidth || r.width; c.height = el.height || el.videoHeight || r.height;
        c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); img.src = c.toDataURL(); } catch(e){}
      img.setAttribute('style', getComputedStyle(el).cssText || ''); img.style.width = r.width + 'px'; img.style.height = r.height + 'px';
      img.className = el.className; if (copies[i]) copies[i].replaceWith(img); });
    clone.querySelectorAll('script').forEach(function(s){ s.remove(); });
    // 表單的現在值寫回屬性，截圖才看得到拉桿位置、勾選狀態
    var ins = document.querySelectorAll('input, select, textarea'), cins = clone.querySelectorAll('input, select, textarea');
    ins.forEach(function(el, i){ var c = cins[i]; if (!c) return;
      if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) c.setAttribute('checked', ''); else c.removeAttribute('checked'); }
      else if (el.tagName === 'TEXTAREA') c.textContent = el.value; else if (el.tagName === 'SELECT') { if (c.options[el.selectedIndex]) c.options[el.selectedIndex].setAttribute('selected', ''); }
      else c.setAttribute('value', el.value); });
    clone.style.margin = 0;
    var html = new XMLSerializer().serializeToString(clone);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject x="' + (-scrollX) + '" y="' + (-scrollY) +
      '" width="' + Math.max(W, document.documentElement.scrollWidth) + '" height="' + Math.max(H, document.documentElement.scrollHeight) + '">' + html + '</foreignObject></svg>';
    var img = new Image();
    img.onload = function(){ try { var o = out(W, H, k); o[1].drawImage(img, 0, 0, W, H); ok(o[0].toDataURL('image/jpeg', 0.9)); } catch(e){ no(e); } };
    img.onerror = no;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }); }
  addEventListener('message', function(e){ var d = e.data; if (!d || d.type !== 'loneduck-capture') return;
    var W = innerWidth, H = innerHeight, k = Math.min(2, 1920 / W);
    full(W, H, k).catch(function(){ return canvasesOnly(W, H, k); })
      .then(function(url){ parent.postMessage({ type: 'loneduck-capture-result', id: d.id, url: url }, '*'); })
      .catch(function(err){ parent.postMessage({ type: 'loneduck-capture-result', id: d.id, error: String(err) }, '*'); });
  });
})();<\/script>`;

/** 把截圖小程式塞進 HTML（放在最後，不影響原本的程式） */
export function withCaptureHelper(html) {
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i >= 0 ? html.slice(0, i) + HELPER + html.slice(i) : html + HELPER;
}

const stamp = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
};

function htmlShot(frame) {
  return new Promise((ok, no) => {
    const id = Math.random().toString(36).slice(2);
    const done = e => {
      if (e.source !== frame.contentWindow || !e.data || e.data.type !== 'loneduck-capture-result' || e.data.id !== id) return;
      removeEventListener('message', done); clearTimeout(timer);
      e.data.url ? ok(e.data.url) : no(new Error('這個 HTML 截不到畫面'));
    };
    const timer = setTimeout(() => { removeEventListener('message', done); no(new Error('HTML 沒有回應')); }, 6000);
    addEventListener('message', done);
    frame.contentWindow.postMessage({ type: 'loneduck-capture', id }, '*');
  });
}

function videoShot(video) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) throw new Error('影片還沒出來');
  const k = Math.min(1, 1920 / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

/** 目前顯示的是 HTML 或影片就截成 JPG 檔；其他種類不需要 */
export const capturable = f => !!f && (f.kind === 'html' || f.kind === 'video');

export async function captureFile(el, file) {
  const url = el.tagName === 'IFRAME' ? await htmlShot(el) : videoShot(el);
  const blob = await (await fetch(url)).blob();
  const base = (file.name || '').replace(/\.[^.]+$/, '') || '畫面';
  return new File([blob], `${base}_截圖_${stamp()}.jpg`, { type: 'image/jpeg' });
}
