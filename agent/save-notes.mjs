// 在總電腦（DESKTOP-4VHAGPM）上執行：把雲端待存區的課堂筆記存進「課堂筆記」資料夾。
// 需要 Node.js 18 以上，不用安裝任何套件。
//
//   set DB_URL=https://你的專案-default-rtdb.asia-southeast1.firebasedatabase.app
//   node save-notes.mjs
//
// 選用：OUT_DIR 指定資料夾（預設是 桌面\課堂筆記）；DB_AUTH 放資料庫密鑰或 ID token。
import { mkdir, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const DB = (process.env.DB_URL || '').replace(/\/$/, '');
if (!DB) { console.error('請先設定 DB_URL（Realtime Database 網址）'); process.exit(1); }
const OUT = process.env.OUT_DIR || join(homedir(), 'Desktop', '課堂筆記');
const AUTH = process.env.DB_AUTH ? `?auth=${encodeURIComponent(process.env.DB_AUTH)}` : '';
const EVERY = 15000;

const clean = s => String(s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 120);

async function freeName(name) {
  const base = name.replace(/\.pdf$/i, '');
  for (let i = 0; ; i++) {
    const p = join(OUT, i ? `${base} (${i + 1}).pdf` : `${base}.pdf`);
    try { await access(p); } catch { return p; }
  }
}

async function once() {
  const r = await fetch(`${DB}/archive.json${AUTH}`);
  if (!r.ok) throw new Error(`讀取失敗 ${r.status}`);
  const all = (await r.json()) || {};
  for (const [id, item] of Object.entries(all)) {
    if (!item || !item.pdf) continue;
    const path = await freeName(clean(item.name || `${id}.pdf`));
    await writeFile(path, Buffer.from(item.pdf, 'base64'));
    await fetch(`${DB}/archive/${id}.json${AUTH}`, { method: 'DELETE' });
    console.log(new Date().toLocaleString(), '已存', path);
  }
}

await mkdir(OUT, { recursive: true });
console.log('課堂筆記會存到', OUT);
for (;;) {
  try { await once(); } catch (e) { console.error(new Date().toLocaleString(), e.message); }
  await new Promise(r => setTimeout(r, EVERY));
}
