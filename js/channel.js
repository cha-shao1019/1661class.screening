// 連線層：同一套介面，兩種傳輸方式
//  - 雲端模式：Firebase Realtime Database（跨裝置）
//  - 示範模式：BroadcastChannel + localStorage（同一個瀏覽器的分頁之間）
import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const mode = firebaseConfig ? 'cloud' : 'local';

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
      async upload(file) {
        if (!f.storage) throw new Error('還沒啟用 Firebase Storage，無法上傳檔案');
        const p = f.st.ref(f.storage, `rooms/${code}/${Date.now()}_${safeKey(file.name)}`);
        await f.st.uploadBytes(p, file, { contentType: file.type || 'application/octet-stream' });
        return f.st.getDownloadURL(p);
      }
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
      try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* 略過 */ }
      bc.postMessage({ type: 'update', u });
      emit();
    },
    async upload(file) { return URL.createObjectURL(file); },
    close() { bc.close(); }
  };
}
