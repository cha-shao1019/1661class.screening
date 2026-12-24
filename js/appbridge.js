/* 安卓 App 的橋：App 只把 window.LoneduckApp 給內建的網頁（上傳的 HTML 拿不到）。
 * 用訊息溝通：送 {id, cmd, …}，等 App 回 {id, ok, …}。 */
const raw = typeof window !== 'undefined' ? window.LoneduckApp : null;
export const inApp = !!(raw && typeof raw.postMessage === 'function');
let seq = 0, state = {};
const waits = new Map(), listeners = new Set();

if (inApp) {
  raw.onmessage = e => {
    let d;
    try { d = JSON.parse(e.data); } catch { return; }
    if (d.event) { listeners.forEach(fn => fn(d)); return; }
    const w = waits.get(d.id);
    if (w) { waits.delete(d.id); w(d); }
  };
}

export function call(cmd, args = {}) {
  if (!inApp) return Promise.resolve({ ok: false });
  const id = ++seq;
  return new Promise(resolve => {
    waits.set(id, resolve);
    raw.postMessage(JSON.stringify({ id, cmd, ...args }));
    setTimeout(() => { if (waits.delete(id)) resolve({ ok: false, error: 'timeout' }); }, 15000);
  });
}

/** 錄影中？側邊按鈕開了沒？版本？（先問一次，之後用 appState() 讀） */
export async function refreshApp() { if (inApp) { const r = await call('state'); if (r.ok) state = r; } return state; }
export const appState = () => state;
export function onAppEvent(fn) { listeners.add(fn); }
