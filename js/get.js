import './guard.js';
// 學生掃 QR code 之後的下載頁
import { shareInfo, resolveUrl } from './channel.js';

const $ = id => document.getElementById(id);
const id = new URLSearchParams(location.search).get('f');

function gone() {
  $('title').textContent = '連結已失效';
  $('name').textContent = '下載時間已經結束，或老師已經關掉了。';
  $('info').textContent = '';
  $('dl').hidden = true;
}

(async () => {
  let meta;
  try { meta = await shareInfo(id); } catch { meta = null; }
  if (!meta) { gone(); return; }
  $('title').textContent = '這堂課的筆記';
  $('name').textContent = meta.name || '筆記.pdf';
  const mb = (meta.size / 1024 / 1024).toFixed(1);
  const kind = /presentation/.test(meta.type || '') ? 'PowerPoint' : 'PDF';
  const until = meta.expires
    ? `${new Date(meta.expires).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })} 前可以下載`
    : '老師的屏幕關閉前都能下載';
  $('info').textContent = `${kind}，${mb} MB。${until}。`;
  $('dl').hidden = false;
  $('dl').textContent = '準備中…';
  try {
    const url = await resolveUrl('rtdb:' + id);
    // 只接受自己產生的下載網址
    if (!/^(blob:|https:\/\/)/.test(url)) throw new Error('下載網址不正確');
    $('dl').href = url;
    $('dl').download = meta.name || '筆記.pdf';
    $('dl').textContent = '下載 ' + kind;
    $('dl').setAttribute('aria-disabled', 'false');
  } catch {
    gone();
  }
})();
