/**
 * Yasin Screenshot — Pure Client-Side PDF 1.4 Generator (Zero External Dependencies)
 * Converts any HTMLCanvasElement or JPEG bytes into a valid, multi-page or single-page PDF Blob.
 */

function strToBytes(str) {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Builds a valid PDF 1.4 document from an array of page image slices:
 * Each slice: { jpegBytes: Uint8Array, widthPx: number, heightPx: number, pageW: number, pageH: number }
 */
export function buildPdfFromJpegPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('No pages provided for PDF export');
  }

  const chunks = [];
  const offsets = [0]; // object 0 is free
  let cursor = 0;

  const pushBytes = (bytes) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (s) => pushBytes(strToBytes(s));

  // Header with binary comment
  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  // Object allocation:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..N-1):
  //   pageObj = 3 + i * 3
  //   imgObj  = 4 + i * 3
  //   cntObj  = 5 + i * 3
  const pageObjIds = pages.map((_, i) => 3 + i * 3);

  // Obj 1: Catalog
  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets.push(cursor);
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const imgId = 4 + i * 3;
    const cntId = 5 + i * 3;
    const pw = Number(p.pageW).toFixed(2);
    const ph = Number(p.pageH).toFixed(2);
    const imgName = `Im${i}`;

    // Page object
    offsets.push(cursor);
    pushStr(
      `${pageId} 0 obj\n` +
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
      `/Resources << /XObject << /${imgName} ${imgId} 0 R >> >> ` +
      `/Contents ${cntId} 0 R >>\nendobj\n`
    );

    // Image XObject (DCTDecode / JPEG)
    offsets.push(cursor);
    pushStr(
      `${imgId} 0 obj\n` +
      `<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
      `/Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // Content stream drawing the image full-bleed inside the page (or with margin)
    const margin = p.margin || 0;
    const drawW = (p.pageW - margin * 2).toFixed(2);
    const drawH = (p.drawH || (p.pageH - margin * 2)).toFixed(2);
    const drawX = margin.toFixed(2);
    const drawY = (p.pageH - margin - Number(drawH)).toFixed(2);
    const contentStream = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/${imgName} Do\nQ\n`;

    offsets.push(cursor);
    pushStr(
      `${cntId} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    );
  });

  // Cross-reference table
  const xrefOffset = cursor;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjects; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF`
  );

  // Merge Uint8Arrays
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/**
 * Exports an HTMLCanvasElement to a PDF Blob.
 * @param {HTMLCanvasElement} canvas
 * @param {Object} options { mode: 'auto' | 'single' | 'a4-pages', quality: 0.92 }
 */
export function canvasToPdfBlob(canvas, options = {}) {
  const mode = options.mode || 'auto';
  const quality = options.quality || 0.92;
  const w = canvas.width;
  const h = canvas.height;

  // Decide between single-page custom size and A4 multi-page tiling
  const shouldSplitA4 = mode === 'a4-pages' || (mode === 'auto' && h > w * 2.1);

  if (!shouldSplitA4) {
    // Fit image to PDF points (72 pt/in, assuming 96 dpi -> 0.75 scale, capped cleanly)
    const scale = 0.75;
    const pageW = Math.max(72, w * scale);
    const pageH = Math.max(72, h * scale);

    // Composite onto white background so transparent PNGs don't turn black in JPEG
    const flat = document.createElement('canvas');
    flat.width = w;
    flat.height = h;
    const ctx = flat.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(canvas, 0, 0);

    const jpegBytes = dataUrlToBytes(flat.toDataURL('image/jpeg', quality));
    const pdfBytes = buildPdfFromJpegPages([{
      jpegBytes,
      widthPx: w,
      heightPx: h,
      pageW,
      pageH,
      margin: 0
    }]);
    return new Blob([pdfBytes], { type: 'application/pdf' });
  }

  // Multi-page A4 (595.28 x 841.89 pt) with 24pt margin
  const A4_W = 595.28;
  const A4_H = 841.89;
  const MARGIN = 24;
  const usableW = A4_W - MARGIN * 2;
  const usableH = A4_H - MARGIN * 2;

  const pxPerPt = w / usableW;
  const sliceHeightPx = Math.max(100, Math.floor(usableH * pxPerPt));

  const pages = [];
  for (let y = 0; y < h; y += sliceHeightPx) {
    const sh = Math.min(sliceHeightPx, h - y);
    const slice = document.createElement('canvas');
    slice.width = w;
    slice.height = sh;
    const ctx = slice.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, sh);
    ctx.drawImage(canvas, 0, y, w, sh, 0, 0, w, sh);

    const jpegBytes = dataUrlToBytes(slice.toDataURL('image/jpeg', quality));
    pages.push({
      jpegBytes,
      widthPx: w,
      heightPx: sh,
      pageW: A4_W,
      pageH: A4_H,
      margin: MARGIN,
      drawH: sh / pxPerPt
    });
  }

  const pdfBytes = buildPdfFromJpegPages(pages);
  return new Blob([pdfBytes], { type: 'application/pdf' });
}
