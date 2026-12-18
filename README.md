# 浪達投影：課堂跨裝置投屏

由鴨到餃製作。

老師的電腦或手機當「投影端」，教室大屏當「放映端」。檔案在兩邊同步顯示，筆記寫在檔案上（不是寫在螢幕上），翻頁、縮放都不會跑掉；下課時整理成 PDF。

純靜態網站，不需要建置，直接部署到 Vercel 就能用。

## 頁面

| 網址 | 用途 |
|---|---|
| `/` | 選擇這台裝置要「投影」還是「放映」，投影端輸入連線編號或代稱 |
| `/screen` | 放映端。待機時顯示代稱和 6 碼連線編號；開始後全螢幕顯示檔案，右下角一顆按鈕展開工具 |
| `/present?room=123456` | 投影端。左邊是大屏的即時畫面、翻頁、備註；右邊是檔案和工具 |
| `/settings` | 裝置代稱、課表、只用筆寫字、筆記存放位置 |

## 支援的檔案

PDF、PNG、JPG、GIF、WebP、MP4、MOV、WebM、MP3、M4A、WAV、HTML。
PowerPoint（.ppt／.pptx）會交給總電腦用 PowerPoint 轉成 PDF，總電腦小程式要開著；沒開時請先另存成 PDF。

上傳前會做快速檢查：副檔名白名單、檔頭和副檔名是否一致、300 MB 上限。HTML 在沙盒 iframe 裡執行，碰不到網站本身的資料。這不是防毒掃描。

## 兩種模式

**單機示範（預設）**：`js/config.js` 留空時，只有同一台電腦、同一個瀏覽器的分頁會互相同步。開兩個分頁就能測試。

**雲端模式**：填好 Firebase 設定後，任何裝置只要能上網、打開這個網站、輸入連線編號就能同步，不需要在同一個 Wi-Fi。

### 開啟雲端模式

1. 到 [Firebase 主控台](https://console.firebase.google.com/) 建立專案，加入一個「網頁應用程式」。
2. 啟用 **Realtime Database**（地區選新加坡 `asia-southeast1` 比較近），把 `database.rules.json` 的內容貼到「規則」。
3. （選用）啟用 **Storage**。沒有 Storage 也能上傳：8 MB 以下的檔案會切成小段存在 Realtime Database，免費方案就能用。要放更大的影片才需要 Storage，而 Storage 需要把專案升級成 Blaze（隨用隨付）方案，免費額度仍然保留。
4. 把 SDK 設定貼進 `js/config.js` 的 `firebaseConfig`。
5. push 到 GitHub，Vercel 會自動重新部署。

> 目前的資料庫規則讓知道連線編號的人都能讀寫該房間。上課用足夠，但不適合放敏感資料。之後可以加上 Firebase 匿名登入再收緊規則。

## 操作

- **縮放與捲動**：直式檔案（例如 A4 講義）預設填滿寬度、從頂端開始，可以上下捲動。兩指捏合放大縮小、兩指拖曳移動；在「操作」模式或開了「只用筆寫字」時，單指就能拖曳。滑鼠用滾輪捲動、Ctrl＋滾輪縮放。「整頁」回到看得到整頁。兩邊的位置會同步。
- **翻頁鍵**：PageDown、→、↓、空白鍵是下一頁，PageUp、←、↑ 是上一頁，B 或句點是黑屏。簡報筆大多送出這些鍵。檔案比畫面長時，會先往下捲，捲到底才翻頁。
- **復原與重做**：工具列都有；兩指點一下復原、三指點一下重做，可在設定關掉。
- **分享螢幕（電腦）**：投影端按「分享螢幕」，選整個螢幕、視窗或分頁，大屏會全螢幕顯示。影像用 WebRTC 兩台直接傳，不經過 Firebase。分享中拿起畫筆會自動截圖，在截圖上寫；切回「操作」就自動恢復即時畫面（也可以按「繼續分享」）。截圖連同筆記會收進下課的筆記 PDF。手機和平板的瀏覽器不能分享螢幕。學校網路如果擋 WebRTC 直連，需要另外架 TURN 中繼伺服器。
- **學生下載筆記**：結束放映時可以勾「給學生掃 QR code 下載筆記」，選幾分鐘後失效，或直到放映端關閉。QR code 會出現在大屏上，學生掃了打開 `get.html` 下載 PDF。
- **透明度**：畫筆和螢光筆各自記一個透明度。
- **畫成形狀**：畫完先停住不放約 0.5 秒，會變成直線、圓、方形或三角形。不放開繼續移動可以拉大縮小；另一隻手的手指按住畫面拖曳，可以拉另一個角。

## 即時性

- 寫字時大約每 0.05 秒把目前這一筆送出去，另一台不用等筆離開螢幕就看得到。
- PDF 翻頁會先在背景畫好上一頁和下一頁，翻頁時直接貼上。
- 實際延遲取決於網路，到 Firebase 新加坡機房通常在 0.1–0.3 秒。

## 本機測試

已經填好 Firebase 設定時，網址加上 `?local=1` 會切回單機示範模式（這台瀏覽器會記住），`?local=0` 切回雲端。

```bash
python3 -m http.server 8000
# 打開 http://localhost:8000/screen.html 和 http://localhost:8000/
```

## 總電腦小程式（DESKTOP-4VHAGPM）

`agent` 資料夾裡的小程式負責兩件事，用 Windows 內建的 PowerShell 執行，不用另外安裝：

- **PowerPoint 轉檔**：老師在投影端上傳 .ppt／.pptx，小程式用 PowerPoint 本身轉成 PDF（版面跟原檔一樣），備忘稿會放進投影端的備註。不含隱藏投影片，動畫會變成靜態頁。
- **下載成 PowerPoint**：老師下載筆記時選 PowerPoint，小程式把上課的筆記（一張透明圖片，可單獨選取刪除）疊回原本的簡報、換上投影端改過的備忘稿，存成 .pptx。小程式沒開時，網頁會改給圖片版 PowerPoint（每頁是畫面＋筆記，備忘稿照樣保留）。
- **存課堂筆記**：結束放映時送來的筆記 PDF，存到「桌面\課堂筆記」。

使用方式：

1. 把 `agent` 資料夾放在總電腦上（需要裝 Microsoft PowerPoint）。
2. 點兩下 `啟動.bat`。第一次會請你貼上 Firebase 的「資料庫密鑰」（Firebase 主控台 › 專案設定 › 服務帳戶 › 資料庫密鑰），之後會記在 `config.json`。
3. 視窗開著就會一直工作。要開機自動執行，把 `啟動.bat` 的捷徑放進「啟動」資料夾（Win＋R 輸入 `shell:startup`）。

小程式沒開時，投影端上傳 PowerPoint 會提示先另存成 PDF。`config.json` 裡有密鑰，不要上傳到 GitHub 或分享出去。

## 檔案結構

```
index.html  screen.html  present.html  settings.html
css/   base.css（共用）、screen.css、present.css、home.css
js/    channel.js  連線層（Firebase 或 BroadcastChannel）
       session.js  筆跡、翻頁、白板頁、黑屏
       ink.js      批註層（座標以檔案頁面為基準）
       viewer.js   顯示 PDF／圖片／影音／HTML，並匯出筆記頁面
       files.js    上傳前檢查
       cast.js     分享螢幕（WebRTC）
agent/      總電腦小程式（PowerPoint 轉檔、存課堂筆記）
vendor/   pdf.js（Apache-2.0）、pdf-lib（MIT）、pptxgenjs（MIT）、QR 編碼器（qrcode-terminal，Apache-2.0）
```
