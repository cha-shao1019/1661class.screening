/* 上傳前的壓縮：先估計每個檔案壓縮後多大，使用者決定要不要壓縮。
 * 圖片：縮到最長邊 2560、重新編碼（WebP，不支援就 JPEG）；PDF：重新整理物件（不失真）；
 * HTML 等文字檔：gzip（不失真，放進資料庫時才用）；影片、音樂、簡報本身已經壓縮過，只估計不處理。 */

export const fmtSize = n => n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

async function gzipBlob(blob) {
  if (typeof CompressionStream === 'undefined') return null;
  const s = blob.stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(s).blob();
}
export async function gunzipBlob(blob, type) {
  const s = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Blob([await new Response(s).arrayBuffer()], { type });
}

async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  const toBlob = (type, q) => new Promise(r => c.toBlob(r, type, q));
  let out = await toBlob('image/webp', 0.85);
  if (!out || out.type !== 'image/webp') out = await toBlob('image/jpeg', 0.85);
  // PNG 的透明背景：JPEG 會變黑，這種情況就不壓
  if (out && out.type === 'image/jpeg' && file.type === 'image/png') return null;
  return out ? new File([out], file.name.replace(/\.[^.]+$/, '') + (out.type === 'image/webp' ? '.webp' : '.jpg'), { type: out.type }) : null;
}

let pdfLib = null;
async function shrinkPdf(file) {
  pdfLib = pdfLib || await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  const doc = await pdfLib.PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const bytes = await doc.save({ useObjectStreams: true });
  return new File([bytes], file.name, { type: 'application/pdf' });
}

/**
 * 估計壓縮結果。回傳 { orig, est, method, note, file? }
 * file：已經壓好的檔案（圖片、PDF 直接用，不用再算一次）；gzip 的只在上傳時才做。
 */
export async function estimate(file, kind) {
  const orig = file.size;
  try {
    if (kind === 'image' && !/gif/i.test(file.type)) {
      const out = await shrinkImage(file);
      if (out && out.size < orig * 0.95) return { orig, est: out.size, method: '圖片重新壓縮', file: out };
      return { orig, est: orig, method: '', note: '已經很小，不用再壓' };
    }
    if (kind === 'pdf' && orig < 60 * 1024 * 1024) {
      const out = await shrinkPdf(file);
      if (out.size < orig * 0.95) return { orig, est: out.size, method: 'PDF 重新整理（不失真）', file: out };
      return { orig, est: orig, method: '', note: '已經很精簡' };
    }
    if (kind === 'html') {
      const gz = await gzipBlob(file);
      if (gz && gz.size < orig * 0.9) return { orig, est: gz.size, method: '無損壓縮', gzip: true };
    }
    if (['video', 'audio', 'pptx', 'ppt'].includes(kind) || kind === 'image') {
      // 取一段試壓，估整體
      const sample = file.slice(0, Math.min(orig, 2 * 1024 * 1024));
      const gz = await gzipBlob(sample);
      const ratio = gz ? gz.size / Math.max(1, sample.size) : 1;
      if (ratio < 0.85) return { orig, est: Math.round(orig * ratio), method: '無損壓縮', gzip: true };
      return { orig, est: orig, method: '', note: kind === 'video' ? '影片本身已經壓縮過，網頁裡沒辦法再縮小' : '本身已經是壓縮格式，幾乎不會變小' };
    }
  } catch {
    return { orig, est: orig, method: '', note: '這個檔案沒辦法壓縮，會用原檔' };
  }
  return { orig, est: orig, method: '', note: '' };
}

export { gzipBlob };
