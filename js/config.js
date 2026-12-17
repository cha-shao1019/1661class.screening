// Firebase 專案設定。
// 留空（null）＝單機示範模式：只有同一台電腦、同一個瀏覽器的分頁之間會同步，適合開發測試。
// 填入設定後＝雲端模式：任何裝置只要能上網、打開這個網站，輸入連線編號就能互相同步。
//
// 取得方式：Firebase 主控台 › 專案設定 › 一般 › 你的應用程式 › SDK 設定和配置（選「設定」）。
// 需要啟用 Realtime Database；要上傳檔案還需要啟用 Storage。
export const firebaseConfig = null;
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
