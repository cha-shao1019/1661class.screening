/* 防護：可疑行為記錄下來給管理員看，並對操作的人提出警告。
 * 真正的保護在資料庫規則（伺服器端）；這裡是提醒和留紀錄，不能單靠它。 */
import { firebaseConfig } from './config.js';

const SENT = new Set();
let count = 0;
let authInfo = { email: '', token: '' };
/** 登入後由 auth.js 設定，紀錄才知道是誰 */
export function setReporter(info) { authInfo = { ...authInfo, ...info }; }

const roomOf = () => new URLSearchParams(location.search).get('room') || (document.body && document.body.dataset.room) || '';

/** 寫一筆紀錄到 security/（只有管理員讀得到）。同一種事件一個分頁只記一次，最多 15 筆 */
export function report(type, detail = '') {
  try {
    const key = type + '|' + String(detail).slice(0, 60);
    if (SENT.has(key) || count >= 15 || !firebaseConfig || !firebaseConfig.databaseURL || navigator.onLine === false) return;
    try { if (localStorage.getItem('chalkbridge:forceLocal') || /local=1/.test(location.search)) return; } catch { /* 略過 */ }
    SENT.add(key); count++;
    const body = {
      type: String(type).slice(0, 40),
      detail: String(detail).slice(0, 300),
      page: location.pathname.slice(0, 80),
      room: String(roomOf()).slice(0, 12),
      ua: navigator.userAgent.slice(0, 200),
      who: authInfo.email ? authInfo.email.slice(0, 120) : '',
      at: { '.sv': 'timestamp' }
    };
    const url = firebaseConfig.databaseURL.replace(/\/$/, '') + '/security.json' + (authInfo.token ? '?auth=' + encodeURIComponent(authInfo.token) : '');
    fetch(url, { method: 'POST', body: JSON.stringify(body), keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
  } catch { /* 紀錄失敗不影響使用 */ }
}

/* ---------- 對操作的人的警告 ---------- */
let warned = false;
function warn(text) {
  if (warned) return;
  warned = true;
  const bar = document.createElement('div');
  bar.setAttribute('role', 'alert');
  bar.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483647;max-width:min(640px,92vw);padding:12px 18px;border-radius:10px;background:#2B2A27;color:#F6F2EA;font:15px/1.6 "Noto Sans TC",system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);border-left:5px solid #F2994A';
  bar.textContent = text;
  const x = document.createElement('button');
  x.type = 'button'; x.textContent = '知道了';
  x.style.cssText = 'margin-left:14px;padding:4px 12px;border-radius:6px;border:1px solid #6B665D;background:transparent;color:inherit;font:inherit';
  x.onclick = () => bar.remove();
  bar.appendChild(x);
  (document.body || document.documentElement).appendChild(bar);
}

/* ---------- 高風險行為：整個畫面擋住，只能返回 ---------- */
let blocked = false;
export function block(kind, detail = '') {
  if (blocked) return;
  blocked = true;
  report('blocked-' + kind, detail);
  const show = () => {
    // 原本的畫面全部停用，鍵盤、滑鼠都碰不到
    for (const el of document.body.children) el.inert = true;
    const o = document.createElement('div');
    o.setAttribute('role', 'alertdialog');
    o.setAttribute('aria-modal', 'true');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:rgba(20,21,24,.97);color:#F6F2EA;font:17px/1.7 "Noto Sans TC",system-ui,sans-serif';
    o.innerHTML = '<div style="max-width:560px"><div style="font:700 30px/1.3 sans-serif;color:#FF8A65;margin-bottom:14px">已停止這個頁面</div><p style="margin:0 0 10px"></p><p style="margin:0 0 26px;color:#B9B3A8;font-size:15px">這次的操作和裝置資訊已經記錄，並通知管理員。</p><button type="button" style="height:52px;padding:0 28px;border:0;border-radius:8px;background:#F2994A;color:#1C1D1F;font:700 18px sans-serif">返回</button></div>';
    o.querySelector('p').textContent = BLOCK_TEXT[kind] || BLOCK_TEXT.tamper;
    o.querySelector('button').onclick = () => location.replace('index.html');
    document.body.appendChild(o);
    o.querySelector('button').focus();
  };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
}
const BLOCK_TEXT = {
  tamper: '偵測到有人在網頁裡插入不明的程式。為了保護課堂資料，這個頁面已經停止運作。',
  framed: '這個頁面被放在別的網站裡面開啟，可能是冒充浪達投影的網站。為了你的安全，已經停止運作。',
  denied: '短時間內有多次被伺服器拒絕的寫入，可能是網頁被修改過。為了保護課堂資料，這個頁面已經停止運作。'
};

const WARN_TOOLS = '偵測到開發人員工具。這個網站的課堂資料受到保護，修改網頁或傳送異常資料的行為會留下紀錄並通知管理員。';

/* 主控台的提醒（防止被騙貼上程式碼） */
try {
  const big = 'font:700 34px sans-serif;color:#D9480F', mid = 'font:16px sans-serif;line-height:1.7';
  console.log('%c停一下！', big);
  console.log('%c這裡是給開發者用的。如果有人叫你在這裡貼上程式碼，那很可能是騙局，會讓對方取得你的課堂資料或帳號。\n浪達投影的資料受到保護，異常操作會留下紀錄。', mid);
} catch { /* 略過 */ }

/* ---------- 開發人員工具 ---------- */
let toolsOpen = false;
function onTools(how) {
  if (toolsOpen) return;
  toolsOpen = true;
  report('devtools', how);
  warn(WARN_TOOLS);
}
// 停靠在視窗旁邊：視窗大小差距突然變大（先記下開頁時的差距，縮放比例不同也不會誤判）
const isTouch = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
if (!isTouch && window.outerWidth) {
  const base = { w: outerWidth - innerWidth, h: outerHeight - innerHeight, ow: outerWidth, oh: outerHeight };
  let hits = 0;
  setInterval(() => {
    if (toolsOpen || document.hidden) return;
    const dw = outerWidth - innerWidth - base.w, dh = outerHeight - innerHeight - base.h;
    const sameWindow = Math.abs(outerWidth - base.ow) < 40 && Math.abs(outerHeight - base.oh) < 40;
    // 連續兩次都符合才算（拖拉視窗、開側邊欄時的短暫變化不算）
    if (sameWindow && (dw > 200 || dh > 200)) { if (++hits >= 2) onTools('docked'); } else hits = 0;
    if (!sameWindow) Object.assign(base, { w: outerWidth - innerWidth, h: outerHeight - innerHeight, ow: outerWidth, oh: outerHeight });
  }, 1500);
}

/* ---------- 網頁被插入程式 ---------- */
const OK_SRC = [location.origin, 'https://www.gstatic.com', 'https://apis.google.com', 'https://accounts.google.com'];
// Google 登入、Firebase 會自己插入的網域
const OK_HOST = /(^|\.)(firebaseio\.com|firebasedatabase\.app|firebaseapp\.com|google\.com|gstatic\.com|googleapis\.com)$/;
const okUrl = src => { try { const u = new URL(src, location.href); return u.origin === location.origin || (u.protocol === 'https:' && OK_HOST.test(u.hostname)); } catch { return false; } };
const okScript = el => {
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type && !/javascript|module|ecmascript/.test(type)) return true;   // JSON 之類的資料，不會執行
  const src = el.getAttribute('src') || '';
  return src ? okUrl(src) : false;
};
const okFrame = el => {
  if (el.hasAttribute('sandbox') && !/allow-same-origin/.test(el.getAttribute('sandbox'))) return true;
  const src = el.getAttribute('src') || el.getAttribute('data') || '';
  // 還沒給網址的空白框（Google 登入會先插入再設定網址）：之後設定網址時會再檢查一次
  if (!src || src === 'about:blank') return true;
  return okUrl(src);
};
function scrub(node) {
  if (node.nodeType !== 1) return;
  const bad = [];
  const check = el => {
    if (el.tagName === 'SCRIPT' && !okScript(el)) bad.push(el);
    else if ((el.tagName === 'IFRAME' || el.tagName === 'OBJECT' || el.tagName === 'EMBED') && !okFrame(el)) bad.push(el);
    else for (const a of [...el.attributes]) if (/^on/i.test(a.name) || (/^(href|src|action|formaction)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) { el.removeAttribute(a.name); bad.push(null); }
  };
  check(node);
  node.querySelectorAll && node.querySelectorAll('*').forEach(check);
  for (const el of bad) if (el) el.remove();
  if (bad.length) { report('tamper', (node.outerHTML || '').slice(0, 200)); block('tamper', (node.outerHTML || '').slice(0, 200)); }
}
const start = () => {
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(scrub);
      else if (m.type === 'attributes' && m.target.nodeType === 1) scrub(m.target);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['onclick', 'onerror', 'onload', 'onmouseover', 'onfocus', 'onanimationstart', 'onpointerdown', 'href', 'src', 'formaction'] });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

/* ---------- 被別的網站嵌進去（點擊劫持） ---------- */
try {
  if (window.top !== window.self) block('framed', document.referrer.slice(0, 200));
} catch { block('framed', 'cross-origin'); }

/* ---------- 被伺服器拒絕的寫入（有人改過程式或繞過介面） ---------- */
addEventListener('unhandledrejection', e => {
  const m = String(e.reason && (e.reason.code || e.reason.message) || e.reason || '');
  if (/PERMISSION_DENIED|permission[_-]denied/i.test(m)) denied(m);
});
// 一分鐘內被拒絕三次以上：多半是有人改了程式在亂寫資料
const deniedAt = [];
export function denied(m = '') {
  report('denied', m);
  const now = Date.now();
  deniedAt.push(now);
  while (deniedAt.length && now - deniedAt[0] > 60000) deniedAt.shift();
  if (deniedAt.length >= 3) block('denied', m);
}
