// 上傳前的快速檢查：副檔名白名單、檔頭（magic bytes）是否和副檔名一致、大小上限。
// 這不是防毒掃描；HTML 一律在沙盒 iframe 裡執行，碰不到這個網站的資料。

const MAX = 300 * 1024 * 1024;

const at = (b, off, sig) => sig.every((x, i) => b[off + i] === x);
const ascii = (b, off, s) => at(b, off, [...s].map(c => c.charCodeAt(0)));

const TYPES = {
  pdf:  { kind: 'pdf',   test: b => ascii(b, 0, '%PDF') },
  png:  { kind: 'image', test: b => at(b, 0, [0x89, 0x50, 0x4e, 0x47]) },
  jpg:  { kind: 'image', test: b => at(b, 0, [0xff, 0xd8, 0xff]) },
  jpeg: { kind: 'image', test: b => at(b, 0, [0xff, 0xd8, 0xff]) },
  gif:  { kind: 'image', test: b => ascii(b, 0, 'GIF8') },
  webp: { kind: 'image', test: b => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP') },
  mp4:  { kind: 'video', test: b => ascii(b, 4, 'ftyp') },
  mov:  { kind: 'video', test: b => ascii(b, 4, 'ftyp') || ascii(b, 4, 'moov') },
  webm: { kind: 'video', test: b => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]) },
  m4a:  { kind: 'audio', test: b => ascii(b, 4, 'ftyp') },
  mp3:  { kind: 'audio', test: b => ascii(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  wav:  { kind: 'audio', test: b => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WAVE') },
  html: { kind: 'html',  test: b => !b.slice(0, 4096).includes(0) },
  htm:  { kind: 'html',  test: b => !b.slice(0, 4096).includes(0) }
};

export const ACCEPT = Object.keys(TYPES).map(x => '.' + x).concat(['.ppt', '.pptx']).join(',');

export async function checkFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'ppt' || ext === 'pptx') {
    return { ok: false, reason: '簡報請先在 PowerPoint 用「另存新檔 › PDF」轉成 PDF 再上傳' };
  }
  const t = TYPES[ext];
  if (!t) return { ok: false, reason: `不支援 .${ext} 檔` };
  if (file.size > MAX) return { ok: false, reason: '檔案超過 300 MB' };
  if (file.size === 0) return { ok: false, reason: '檔案是空的' };
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  if (!t.test(head)) return { ok: false, reason: '檔案內容和副檔名不符，已擋下' };
  return { ok: true, kind: t.kind };
}
