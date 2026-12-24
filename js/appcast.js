/* 安卓 App 的即時分享螢幕：App 用系統的螢幕擷取，每秒約 12 張畫面傳給網頁，
 * 網頁畫到畫布上變成影像串流，再用原本的 WebRTC 送到大屏。 */
import { inApp, call, onAppEvent } from './appbridge.js';

export const canAppCast = () => inApp;

let cur = null;
onAppEvent(d => {
  if (!cur) return;
  if (d.event === 'frame') cur.frame(d);
  else if (d.event === 'cast') {
    if (d.state === 'start') cur.started();
    else if (d.state === 'denied') cur.fail(new Error('沒有取得螢幕擷取的許可'));
    else if (d.state === 'stopped') cur.ended();
  }
});

/** 開始分享；onEnd：使用者從通知列按「停止分享」時呼叫 */
export function startAppCast(onEnd) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0];
    if (track) track.contentHint = 'detail';
    let decoding = false, settled = false;
    cur = {
      started() { if (!settled) { settled = true; resolve(stream); } },
      fail(err) { if (!settled) { settled = true; cur = null; reject(err); } },
      ended() { cur = null; stream.getTracks().forEach(t => t.stop()); onEnd && onEnd(); },
      async frame(d) {
        // 上一張還沒畫完就跳過這張，避免越積越慢
        if (decoding) return;
        decoding = true;
        try {
          const bin = atob(d.data), buf = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
          const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));
          if (canvas.width !== bmp.width || canvas.height !== bmp.height) { canvas.width = bmp.width; canvas.height = bmp.height; }
          ctx.drawImage(bmp, 0, 0);
          bmp.close && bmp.close();
          if (track && track.requestFrame) track.requestFrame();
        } catch { /* 壞掉的一張就跳過 */ }
        decoding = false;
      }
    };
    call('startCast');
    setTimeout(() => { if (cur && !settled) cur.fail(new Error('沒有收到畫面，請再試一次')); }, 60000);
  });
}

export function stopAppCast() { if (cur) { cur = null; } call('stopCast'); }
