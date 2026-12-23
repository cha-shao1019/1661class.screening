/* 白板的底紙：方格紙、座標紙。用 SVG 畫，螢幕上和匯出的筆記長得一樣。 */
const W = 1600, H = 900, S = 50;   // 16:9，一格 50（橫 32 格、直 18 格）

export const PAPERS = { grid: '方格紙', axes: '座標紙' };

export function paperSvg(bg) {
  if (!PAPERS[bg]) return '';
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="${W}" height="${H}">`, `<rect width="${W}" height="${H}" fill="#FDFBF7"/>`];
  for (let i = 0; i <= W / S; i++) {
    const strong = (i - W / S / 2) % 5 === 0;
    out.push(`<line x1="${i * S}" y1="0" x2="${i * S}" y2="${H}" stroke="${strong ? '#B9CBD6' : '#DCE6EC'}" stroke-width="${strong ? 1.6 : 1}"/>`);
  }
  for (let j = 0; j <= H / S; j++) {
    const strong = (j - H / S / 2) % 5 === 0;
    out.push(`<line x1="0" y1="${j * S}" x2="${W}" y2="${j * S}" stroke="${strong ? '#B9CBD6' : '#DCE6EC'}" stroke-width="${strong ? 1.6 : 1}"/>`);
  }
  if (bg === 'axes') {
    const cx = W / 2, cy = H / 2, ink = '#2B2A27';
    out.push(`<line x1="20" y1="${cy}" x2="${W - 24}" y2="${cy}" stroke="${ink}" stroke-width="2.4"/>`);
    out.push(`<line x1="${cx}" y1="${H - 16}" x2="${cx}" y2="28" stroke="${ink}" stroke-width="2.4"/>`);
    out.push(`<path d="M ${W - 12} ${cy} l -18 -8 v 16 z M ${cx} 14 l -8 18 h 16 z" fill="${ink}"/>`);
    out.push(`<text x="${W - 30}" y="${cy + 34}" font-size="26" font-style="italic" fill="${ink}" font-family="serif">x</text>`);
    out.push(`<text x="${cx + 14}" y="40" font-size="26" font-style="italic" fill="${ink}" font-family="serif">y</text>`);
    out.push(`<text x="${cx - 12}" y="${cy + 26}" font-size="19" text-anchor="end" fill="#4A4740" font-family="sans-serif">O</text>`);
    for (let i = -14; i <= 14; i += 2) {
      if (!i) continue;
      const x = cx + i * S;
      out.push(`<line x1="${x}" y1="${cy - 6}" x2="${x}" y2="${cy + 6}" stroke="${ink}" stroke-width="2"/>`);
      out.push(`<text x="${x}" y="${cy + 28}" font-size="19" text-anchor="middle" fill="#4A4740" font-family="sans-serif">${i}</text>`);
    }
    for (let j = -8; j <= 8; j += 2) {
      if (!j) continue;
      const y = cy - j * S;
      out.push(`<line x1="${cx - 6}" y1="${y}" x2="${cx + 6}" y2="${y}" stroke="${ink}" stroke-width="2"/>`);
      out.push(`<text x="${cx - 12}" y="${y + 7}" font-size="19" text-anchor="end" fill="#4A4740" font-family="sans-serif">${j}</text>`);
    }
  }
  out.push('</svg>');
  return out.join('');
}

/** 匯出筆記時把底紙畫到畫布上 */
export function drawPaper(ctx, bg, w, h) {
  const svg = paperSvg(bg);
  if (!svg) return Promise.resolve();
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => { ctx.drawImage(img, 0, 0, w, h); resolve(); };
    img.onerror = () => resolve();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
