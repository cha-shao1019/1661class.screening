// Firebase 專案設定。
// 留空（null）＝單機示範模式：只有同一台電腦、同一個瀏覽器的分頁之間會同步，適合開發測試。
// 填入設定後＝雲端模式：任何裝置只要能上網、打開這個網站，輸入連線編號就能互相同步。
//
// 取得方式：Firebase 主控台 › 專案設定 › 一般 › 你的應用程式 › SDK 設定和配置（選「設定」）。
// 需要啟用 Realtime Database；要上傳檔案還需要啟用 Storage。
// 網站的正式網址（Vercel）。安卓 App 裡的網頁是內建的，學生掃 QR code 下載筆記時要用這個網址。
export const siteUrl = 'https://1661classscreening.vercel.app';

// Google 登入的「網頁用戶端 ID」（Firebase › Authentication › Google › 網頁 SDK 設定）。App 裡登入要用；這不是密碼，公開沒關係。
export const googleWebClientId = '853609250734-6ud800ujg4r4e88erpb0gst6setor5jv.apps.googleusercontent.com';

export const firebaseConfig = {
  apiKey: 'AIzaSyD2fFqdw3WY-maRm2XihG5t3-cT-AEsYdI',
  authDomain: 'loneduck-projection.firebaseapp.com',
  databaseURL: 'https://loneduck-projection-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'loneduck-projection',
  storageBucket: 'loneduck-projection.firebasestorage.app',
  messagingSenderId: '853609250734',
  appId: '1:853609250734:web:945f32a92be6b82c84523f'
};
/* 範例：
export const firebaseConfig = {
  apiKey: '...',
  authDomain: 'your-project.firebaseapp.com',
  databaseURL: 'https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'your-project',
  storageBucket: 'your-project.firebasestorage.app',
  appId: '...'
};
*/
