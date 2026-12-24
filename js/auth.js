/* 老師帳號（選用）：Google 登入後，班級課表、個人設定、願望清單跟著帳號走。不登入完全不影響基本功能。 */
import { firebase, mode } from './channel.js';
import { setReporter, report } from './guard.js';
import { inApp, call } from './appbridge.js';
import { googleWebClientId } from './config.js';
import { store } from './store.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const ADMIN = 'hankoo5401@gmail.com';
export const isAdmin = u => !!u && u.email === ADMIN && u.emailVerified;
/** 個人設定：登入後可以存到帳號、在別台裝置套用 */
export const PERSONAL_KEYS = ['colors', 'penOnly', 'tap2Undo', 'tap3Redo', 'classSize', 'dockSide', 'pptQuiet'];

let A = null, user = null, ready = null;
const subs = new Set();

async function load() {
  if (A) return A;
  if (mode !== 'cloud') throw new Error('單機示範模式不能登入');
  let f, m;
  try {
    f = await firebase();
    m = await import(FB + 'firebase-auth.js');
  } catch {
    throw new Error('連不上登入服務，請確認網路後再試一次');
  }
  const auth = m.getAuth(f.app);
  auth.languageCode = 'zh-TW';
  A = { m, auth, f };
  return A;
}

/** 開始監聽登入狀態；cb(user 或 null) */
export function onUser(cb) {
  subs.add(cb);
  if (!ready) {
    ready = load().then(({ m, auth }) => {
      m.onAuthStateChanged(auth, async u => {
        user = u;
        if (u) {
          setReporter({ email: u.email || '', token: await u.getIdToken().catch(() => '') });
          pullClasses().catch(() => {});
        } else setReporter({ email: '', token: '' });
        subs.forEach(fn => fn(u));
      });
    }).catch(() => subs.forEach(fn => fn(null)));
  } else cb(user);
  return () => subs.delete(cb);
}
export const currentUser = () => user;

export async function signIn() {
  const { m, auth } = await load();
  if (inApp) {
    // App 裡：用安卓系統的帳號選擇畫面登入，再把憑證交給 Firebase
    if (!googleWebClientId) throw new Error('App 裡的 Google 登入還沒設定好');
    const r = await call('googleSignIn', { clientId: googleWebClientId });
    if (!r.ok) {
      if (r.error === 'cancelled') return null;
      throw new Error(/No credentials|no credential/i.test(r.error || '') ? '這台裝置沒有 Google 帳號，請先到系統設定加入帳號' : 'Google 登入失敗：' + (r.error || ''));
    }
    return m.signInWithCredential(auth, m.GoogleAuthProvider.credential(r.idToken));
  }
  const provider = new m.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await m.signInWithPopup(auth, provider);
  } catch (e) {
    if (/popup-blocked|operation-not-supported/.test(e.code || '')) return m.signInWithRedirect(auth, provider);
    if (/popup-closed|cancelled-popup/.test(e.code || '')) return null;
    if (/unauthorized-domain/.test(e.code || '')) throw new Error('這個網址還沒加進 Firebase 的「授權網域」');
    if (/operation-not-allowed/.test(e.code || '')) throw new Error('Firebase 還沒開啟 Google 登入');
    throw e;
  }
}
export async function signOut() { const { m, auth } = await load(); await m.signOut(auth); }

/* ---------- 個人資料 users/{uid} ---------- */
async function ref(path) {
  const { f } = await load();
  if (!user) throw new Error('請先登入');
  return f.db.ref(f.database, `users/${user.uid}/${path}`);
}
export async function getMine(path) { const { f } = await load(); return (await f.db.get(await ref(path))).val(); }
export async function setMine(path, val) { const { f } = await load(); return f.db.set(await ref(path), val); }

/** 班級課表：9 節 × 5 天，每格是班級名稱 */
export async function pullClasses() {
  const v = await getMine('classes');
  if (v) store.set('myClasses', v);
  return v;
}
/** 現在這一節是哪一班（要登入過、填過班級課表） */
export function myClassNow(d = new Date()) {
  const grid = store.get('myClasses', null);
  if (!grid || !user) return '';
  const day = d.getDay();
  if (day < 1 || day > 5) return '';
  const s = store.get('schedule', null);
  const periods = s && s.periods ? s.periods : null;
  if (!periods) return '';
  const hm = d.toTimeString().slice(0, 5);
  const i = periods.findIndex(([a, b]) => hm >= a && hm <= b);
  return i >= 0 && grid[i] ? String(grid[i][day - 1] || '') : '';
}

export async function savePersonal() {
  const v = {};
  for (const k of PERSONAL_KEYS) { const x = store.get(k, null); if (x !== null) v[k] = x; }
  await setMine('settings', { ...v, savedAt: Date.now() });
}
export async function applyPersonal() {
  const v = await getMine('settings');
  if (!v) return false;
  for (const k of PERSONAL_KEYS) if (k in v) store.set(k, v[k]);
  return true;
}

/* ---------- 願望清單 wishes/{id} ---------- */
export async function addWish(text) {
  const { f } = await load();
  if (!user) throw new Error('請先登入');
  const t = String(text).trim().slice(0, 1000);
  if (!t) return;
  await f.db.push(f.db.ref(f.database, 'wishes'), { uid: user.uid, name: (user.displayName || '').slice(0, 60), email: (user.email || '').slice(0, 120), text: t, at: Date.now(), status: 'open' });
}
export async function myWishes() {
  const { f } = await load();
  const q = f.db.query(f.db.ref(f.database, 'wishes'), f.db.orderByChild('uid'), f.db.equalTo(user.uid));
  const v = (await f.db.get(q)).val() || {};
  return Object.entries(v).map(([id, w]) => ({ id, ...w })).sort((a, b) => b.at - a.at);
}
export async function removeWish(id) { const { f } = await load(); await f.db.remove(f.db.ref(f.database, 'wishes/' + id)); }

/* ---------- 後台（資料庫規則只讓管理員讀寫） ---------- */
export async function adminList(path, limit = 300) {
  const { f } = await load();
  try {
    const q = f.db.query(f.db.ref(f.database, path), f.db.orderByChild('at'), f.db.limitToLast(limit));
    const v = (await f.db.get(q)).val() || {};
    return Object.entries(v).map(([id, x]) => ({ id, ...x })).sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch (e) {
    report('admin-denied', path);
    throw e;
  }
}
export async function adminUpdate(path, val) { const { f } = await load(); return f.db.update(f.db.ref(f.database, path), val); }
export async function adminRemove(path) { const { f } = await load(); return f.db.remove(f.db.ref(f.database, path)); }
