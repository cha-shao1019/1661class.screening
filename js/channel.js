// 連線層：同一套介面，兩種傳輸方式
//  - 雲端模式：Firebase Realtime Database（跨裝置）
//  - 示範模式：BroadcastChannel + localStorage（同一個瀏覽器的分頁之間）
import { firebaseConfig, siteUrl } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
// 開發測試用：網址加上 ?local=1 會改用單機示範模式（記在這台瀏覽器），?local=0 改回雲端
let forceLocal = false;
try {
  const q = new URLSearchParams(location.search);
  if (q.has('local')) localStorage.setItem('chalkbridge:forceLocal', q.get('local') === '0' ? '' : '1');
  forceLocal = !!localStorage.getItem('chalkbridge:forceLocal');
} catch { /* 略過 */ }
// 沒網路（例如安卓 App 離線開啟）就自動用單機模式
export const mode = firebaseConfig && !forceLocal && navigator.onLine !== false ? 'cloud' : 'local';
/** 對外的網址：App 裡用設定的網站網址，瀏覽器裡就是目前的網址 */
export const publicUrl = path => new URL(path, /androidplatform\.net$/.test(location.hostname) && siteUrl ? siteUrl.replace(/\/?$/, '/') : location.href).href;

let fb;
async function firebase() {
  if (fb) return fb;
  const [app, db, st] = await Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-database.js'),
    import(FB + 'firebase-storage.js')
  ]);
  const a = app.initializeApp(firebaseConfig);
  fb = { db, st, database: db.getDatabase(a), storage: firebaseConfig.storageBucket ? st.getStorage(a) : null };
  return fb;
}

function setPath(obj, path, val) {
  const ks = path.split('/').filter(Boolean);
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) {
    if (typeof o[ks[i]] !== 'object' || o[ks[i]] === null) o[ks[i]] = {};
    o = o[ks[i]];
  }
  const last = ks[ks.length - 1];
  if (val === null || val === undefined) delete o[last]; else o[last] = val;
}

// 沒有 Storage 時的備用做法：小檔案切成小段存在 Realtime Database（放在房間外面，避免每次同步都重傳）
const SMALL = 8 * 1024 * 1024;
const CHUNK = 512 * 1024;

function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const blobId = code => `${code}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function uploadToDb(f, code, file, onProgress, id = blobId(code), extra = {}) {
  const n = Math.ceil(file.size / CHUNK);
  for (let i = 0; i < n; i++) {
    const part = await file.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer();
    await f.db.set(f.db.ref(f.database, `blobs/${id}/c${i}`), b64(part));
    onProgress && onProgress((i + 1) / n);
  }
  await f.db.set(f.db.ref(f.database, `blobs/${id}/meta`), { type: file.type || 'application/octet-stream', n, size: file.size, ...extra });
  return 'rtdb:' + id;
}

async function removeBlob(f, url) {
  if (!String(url).startsWith('rtdb:')) return;
  await f.db.remove(f.db.ref(f.database, 'blobs/' + url.slice(5)));
}

/* ---------- 給學生下載的筆記（QR code） ---------- */
/**
 * 把筆記 PDF 放上去給學生下載。minutes 為數字＝幾分鐘後失效；null＝直到放映端關閉。
 * 回傳分享代號；示範模式回傳 null。
 */
export async function shareNotes(code, data, name, minutes, onProgress, type = 'application/pdf') {
  if (mode !== 'cloud') return null;
  const size = data.size != null ? data.size : data.length;
  if (size > 40 * 1024 * 1024) throw new Error('檔案超過 40 MB，沒辦法產生 QR code');
  const f = await firebase();
  const id = blobId(code);
  const expires = minutes ? Date.now() + minutes * 60000 : null;
  const file = new File([data], name, { type });
  await uploadToDb(f, code, file, onProgress, id, { name, expires, untilScreen: !minutes });
  await f.db.set(f.db.ref(f.database, 'shares/' + id), { expires, untilScreen: !minutes });
  return id;
}

/** 放映端關閉時自動刪掉（只用在「直到放映端關閉」） */
export async function removeShareOnDisconnect(code, id) {
  if (mode !== 'cloud') return;
  const f = await firebase();
  for (const path of ['blobs/' + id, 'shares/' + id, `rooms/${code}/share`]) f.db.onDisconnect(f.db.ref(f.database, path)).remove();
}

export async function removeShare(id) {
  if (mode !== 'cloud' || !id) return;
  const f = await firebase();
  await Promise.all([f.db.remove(f.db.ref(f.database, 'blobs/' + id)), f.db.remove(f.db.ref(f.database, 'shares/' + id))]);
}

/** 清掉已經過期的分享（每次打開放映端或投影端時順手做） */
export async function sweepShares() {
  if (mode !== 'cloud') return;
  const f = await firebase();
  const all = (await f.db.get(f.db.ref(f.database, 'shares'))).val() || {};
  const now = Date.now();
  await Promise.all(Object.entries(all).filter(([, v]) => v && v.expires && v.expires < now).map(([id]) => removeShare(id)));
}

/** 學生的下載頁用：取得分享資訊；失效回傳 null */
export async function shareInfo(id) {
  if (!/^[0-9]{6}_[a-z0-9]+$/.test(id || '')) return null;
  const f = await firebase();
  const meta = (await f.db.get(f.db.ref(f.database, `blobs/${id}/meta`))).val();
  if (!meta || (meta.expires && meta.expires < Date.now())) return null;
  return meta;
}

/* ---------- PowerPoint 轉檔：交給總電腦上的小程式 ---------- */
/** 總電腦小程式多久以前回報過（毫秒）；從沒回報過或示範模式回傳 null */
export async function agentAge() {
  if (mode !== 'cloud') return null;
  const f = await firebase();
  const seen = (await f.db.get(f.db.ref(f.database, 'agent/seen'))).val();
  return seen ? Date.now() - seen : null;
}

/** 把原始檔切段放上去（給小程式下載用），回傳 rtdb: 位址 */
export async function uploadRaw(code, file, onProgress) {
  const f = await firebase();
  return uploadToDb(f, code, file, onProgress);
}

/** 排進待轉清單 */
export async function queueConvert(job) {
  const f = await firebase();
  await f.db.set(f.db.push(f.db.ref(f.database, 'convert')), job);
}

/** 下載成 PowerPoint：請總電腦把筆記疊回原始簡報。回傳工作代號 */
export async function queueExport(job) {
  const f = await firebase();
  const r = f.db.push(f.db.ref(f.database, 'export'));
  await f.db.set(r, job);
  return r.key;
}
/** 看工作進度；回傳取消監看的函式 */
export async function watchExport(id, cb) {
  const f = await firebase();
  return f.db.onValue(f.db.ref(f.database, 'export/' + id), s => cb(s.val()));
}

const resolved = new Map();
/** 把 rtdb: 開頭的檔案位址換成瀏覽器能打開的網址；其他網址原樣回傳 */
export function resolveUrl(url) {
  if (!String(url || '').startsWith('rtdb:')) return Promise.resolve(url);
  if (!resolved.has(url)) {
    resolved.set(url, (async () => {
      const f = await firebase();
      const id = url.slice(5);
      const meta = (await f.db.get(f.db.ref(f.database, `blobs/${id}/meta`))).val();
      if (!meta) throw new Error('檔案已經不存在');
      const parts = await Promise.all(Array.from({ length: meta.n }, (_, i) =>
        f.db.get(f.db.ref(f.database, `blobs/${id}/c${i}`)).then(s => Uint8Array.from(atob(s.val() || ''), c => c.charCodeAt(0)))));
      return URL.createObjectURL(new Blob(parts, { type: meta.type }));
    })());
  }
  return resolved.get(url);
}

export const safeKey = s => String(s).trim().replace(/[.#$[\]/]/g, '_').slice(0, 60);

export function newCode() { return String(Math.floor(100000 + Math.random() * 900000)); }

/** 輸入 6 碼編號或裝置代稱，回傳房間編號；找不到回傳 null */
export async function resolveCode(input) {
  const v = String(input || '').replace(/[\s-]/g, '');
  if (/^\d{6}$/.test(v)) return v;
  const key = safeKey(input);
  if (!key) return null;
  if (mode === 'cloud') {
    const f = await firebase();
    const snap = await f.db.get(f.db.ref(f.database, 'aliases/' + key));
    return snap.exists() ? snap.val() : null;
  }
  try { return JSON.parse(localStorage.getItem('chalkbridge:aliases') || '{}')[key] || null; } catch { return null; }
}

export async function registerAlias(alias, code) {
  const key = safeKey(alias);
  if (!key) return;
  if (mode === 'cloud') {
    const f = await firebase();
    await f.db.set(f.db.ref(f.database, 'aliases/' + key), code);
    return;
  }
  let map = {};
  try { map = JSON.parse(localStorage.getItem('chalkbridge:aliases') || '{}'); } catch { /* 略過 */ }
  map[key] = code;
  localStorage.setItem('chalkbridge:aliases', JSON.stringify(map));
}

/** 把一份課堂筆記放進雲端的待存區，等總電腦上的小程式取走 */
export async function saveArchive(entry) {
  if (mode !== 'cloud') return false;
  const f = await firebase();
  await f.db.set(f.db.push(f.db.ref(f.database, 'archive')), entry);
  return true;
}

/**
 * 打開一個房間。onState(state) 在每次有變動時收到整份房間狀態。
 * 回傳 { update(paths), upload(file), close() }。
 * update 的寫法跟 Firebase 一樣：{ 'a/b': 值 }，值為 null 代表刪除。
 */
export async function openRoom(code, onState) {
  if (mode === 'cloud') {
    const f = await firebase();
    const r = f.db.ref(f.database, 'rooms/' + code);
    const off = f.db.onValue(r, s => onState(s.val() || {}));
    return {
      update: u => f.db.update(r, u),
      close: off,
      onDisconnectRemove: path => f.db.onDisconnect(f.db.ref(f.database, `rooms/${code}/${path}`)).remove(),
      async upload(file, onProgress) {
        if (f.storage) {
          try {
            const p = f.st.ref(f.storage, `rooms/${code}/${Date.now()}_${safeKey(file.name)}`);
            await f.st.uploadBytes(p, file, { contentType: file.type || 'application/octet-stream' });
            return f.st.getDownloadURL(p);
          } catch (err) {
            if (file.size > SMALL) throw err;
          }
        }
        if (file.size > SMALL) throw new Error('沒有啟用 Firebase Storage 時，檔案要小於 8 MB');
        return uploadToDb(f, code, file, onProgress);
      },
      removeBlob: url => removeBlob(f, url)
    };
  }

  const key = 'chalkbridge:room:' + code;
  const bc = new BroadcastChannel('chalkbridge-' + code);
  let state = {};
  try { state = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* 略過 */ }
  const emit = () => onState(structuredClone(state));
  const apply = u => { for (const [p, v] of Object.entries(u)) setPath(state, p, v); };
  bc.onmessage = m => {
    if (m.data && m.data.type === 'update') { apply(m.data.u); emit(); }
  };
  queueMicrotask(emit);
  return {
    async update(u) {
      apply(u);
      const onlyLive = Object.keys(u).every(k => k.startsWith('live/'));
      if (!onlyLive) { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* 略過 */ } }
      bc.postMessage({ type: 'update', u });
      emit();
    },
    async upload(file) { return URL.createObjectURL(file); },
    onDisconnectRemove() {},
    removeBlob() {},
    close() { bc.close(); }
  };
}
