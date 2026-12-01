/**
 * Yasin Screenshot v2.0 — Pure Client-Side Animated GIF89a Encoder
 * Zero external dependencies. Converts an array of RGBA ImageData frames
 * into a standards-compliant, looping animated GIF89a Blob.
 */

// Build a clean 256-color Global Color Table:
// 0..215 = 6x6x6 Web-safe RGB cube, 216..255 = 40-step grayscale ramp
function buildGlobalPalette() {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx++] = Math.round((r * 255) / 5);
        pal[idx++] = Math.round((g * 255) / 5);
        pal[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    pal[idx++] = v;
    pal[idx++] = v;
    pal[idx++] = v;
  }
  return pal;
}

const GLOBAL_PALETTE = buildGlobalPalette();

function quantizeFrameToIndices(rgba, width, height) {
  const count = width * height;
  const indices = new Uint8Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];

    // If nearly neutral gray, map to the 40-step grayscale ramp for smooth UI gradients
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC <= 10) {
      const lum = Math.round((r + g + b) / 3);
      indices[i] = 216 + Math.min(39, Math.round((lum * 39) / 255));
    } else {
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      indices[i] = ri * 36 + gi * 6 + bi;
    }
  }
  return indices;
}

// GIF LZW compressor (minCodeSize = 8 for 256-color palette)
function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const maxTableSize = 4096;

  const outBytes = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      outBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map();

  const resetDict = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  emitCode(clearCode, codeSize);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const hit = dict.get(key);
      if (hit !== undefined) {
        prefix = hit;
      } else {
        emitCode(prefix, codeSize);
        if (nextCode < maxTableSize) {
          dict.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode, codeSize);
          resetDict();
        }
        prefix = k;
      }
    }
    emitCode(prefix, codeSize);
  }

  emitCode(eoiCode, codeSize);
  if (bitCount > 0) {
    outBytes.push(bitBuf & 0xff);
  }

  // Pack into GIF sub-blocks (max 255 bytes each) + block terminator (0x00)
  const subBlocks = [];
  subBlocks.push(minCodeSize);
  for (let offset = 0; offset < outBytes.length; offset += 255) {
    const chunkLen = Math.min(255, outBytes.length - offset);
    subBlocks.push(chunkLen);
    for (let j = 0; j < chunkLen; j++) {
      subBlocks.push(outBytes[offset + j]);
    }
  }
  subBlocks.push(0x00);
  return new Uint8Array(subBlocks);
}

/**
 * Encodes an array of RGBA Uint8ClampedArray/Uint8Array frames into a GIF89a Uint8Array.
 * @param {Array<Uint8ClampedArray|Uint8Array>} framesRGBA
 * @param {number} width
 * @param {number} height
 * @param {number} delayCs Frame delay in centiseconds (e.g. 10 = 100ms = 10 FPS)
 * @returns {Uint8Array}
 */
export function encodeGifBytes(framesRGBA, width, height, delayCs = 10) {
  if (!Array.isArray(framesRGBA) || framesRGBA.length === 0) {
    throw new Error('No frames provided for GIF encoding');
  }
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const delay = Math.max(2, Math.min(65535, Math.round(delayCs)));

  const parts = [];
  const push = (arr) => parts.push(arr instanceof Uint8Array ? arr : new Uint8Array(arr));

  // Header: GIF89a
  push([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

  // Logical Screen Descriptor (Global Color Table Flag=1, Color Res=7, Sort=0, Size=7 => 256 colors => 0xF7)
  push([
    w & 0xff, (w >> 8) & 0xff,
    h & 0xff, (h >> 8) & 0xff,
    0xf7,
    0x00,
    0x00
  ]);

  // Global Color Table (768 bytes)
  push(GLOBAL_PALETTE);

  // Netscape 2.0 Application Extension for infinite looping
  push([
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00
  ]);

  // Frames
  for (const rgba of framesRGBA) {
    // Graphic Control Extension
    push([
      0x21, 0xf9, 0x04,
      0x04, // Disposal method = do not dispose
      delay & 0xff, (delay >> 8) & 0xff,
      0x00, // Transparent color index (unused)
      0x00
    ]);

    // Image Descriptor
    push([
      0x2c,
      0x00, 0x00, 0x00, 0x00,
      w & 0xff, (w >> 8) & 0xff,
      h & 0xff, (h >> 8) & 0xff,
      0x00 // No local color table, not interlaced
    ]);

    const indices = quantizeFrameToIndices(rgba, w, h);
    push(lzwEncode(indices, 8));
  }

  // GIF Trailer
  push([0x3b]);

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

export function encodeGifBlob(framesRGBA, width, height, delayCs = 10) {
  const bytes = encodeGifBytes(framesRGBA, width, height, delayCs);
  return new Blob([bytes], { type: 'image/gif' });
}
