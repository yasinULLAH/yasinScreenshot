/**
 * Yasin Screenshot v2.0 — Full-Featured Screenshot Annotation & Editing Studio
 * 100% Free & Local: Select/Move/Resize, Crop, Resize, Rotate CW/CCW, Flip H/V,
 * Beautify Studio (6 Gradients + Padding + Radius + macOS Window Frame),
 * Pen, Highlighter, Shapes, Arrows, Callouts (inline multi-line), Text, Numbered Steps,
 * Blur/Pixelate/Blackout, Spotlight, Magnifier Loupe, Eyedropper Color Picker,
 * Stickers, Image Stamp (preserved across Undo/Redo/Duplicate), Opacity, Dashed Lines,
 * Layer Ordering, Shift-Constraints, Arrow-Key Nudge, Ctrl+Scroll Zoom,
 * Export PNG/JPG/WebP/PDF/Clipboard/Print, Local IndexedDB Library.
 */
import { getSettings, saveSettings, applyTheme, buildFilename, formatDateTime, showConfirmDialog, BEAUTIFY_PRESETS, IMAGE_QUALITY_PRESETS } from '../lib/settings.js';
import { takeStaging, getCapture, saveCapture } from '../lib/storage.js';
import { canvasToPdfBlob } from '../lib/pdf_export.js';
import { saveFileToDestination, revealSavedFile, describeSaveLocation, ensureCustomFolderAccessIfSelected, verifyCustomFolderPermission } from '../lib/save_location.js';

const $ = (id) => document.getElementById(id);
const canvas = $('main-canvas');
const ctx = canvas.getContext('2d');

const STICKERS = ['✅', '❌', '⚠️', '🐛', '🔥', '⭐', '👍', '👇', '👉', '🔒', '📌', '💡', '✨', '🎯', '🚀', '💬'];

let settings = null;
let captureMeta = { id: null, title: 'Untitled Screenshot', url: '', capturedAt: Date.now(), starred: false, tags: [] };

// Base image stored as an offscreen HTMLCanvasElement
let baseCanvas = document.createElement('canvas');
let baseCtx = baseCanvas.getContext('2d');

// Vector annotation objects & image cache (so Undo/Redo/Duplicate never loses Image elements)
let annotations = [];
const imageCache = new Map();
let selectedId = null;
let undoStack = [];
let redoStack = [];
let stepCounter = 1;

// View & Tool state
let currentTool = 'select';
let zoom = 1;
let beautifyEnabled = false;
let beautifyPreset = 'ocean';
let beautifyPadding = 48;
let beautifyRadius = 14;
let beautifyFrame = true;
let bannerEnabled = false;
let activeSticker = STICKERS[0];

// Interactive drawing state
let isPointerDown = false;
let dragMode = null; // 'create' | 'move' | 'resize' | 'crop'
let startPt = { x: 0, y: 0 };
let activeDraft = null;
let moveOrig = null;
let cropRect = null;
let pendingStampDataUrl = null;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function genId() {
  return 'ann_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function loadImageEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function getCachedImage(src) {
  if (!src) return null;
  if (imageCache.has(src)) return imageCache.get(src);
  try {
    const img = await loadImageEl(src);
    imageCache.set(src, img);
    return img;
  } catch {
    return null;
  }
}

async function fileOrImgToDataUrl(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width || 1;
  c.height = img.naturalHeight || img.height || 1;
  c.getContext('2d').drawImage(img, 0, 0);
  return c.toDataURL('image/png');
}

function cloneAnnotations(list) {
  return list.map((a) => {
    const copy = { ...a };
    delete copy._imgEl;
    if (copy.points) copy.points = copy.points.map((p) => ({ x: p.x, y: p.y }));
    return copy;
  });
}

async function rehydrateAnnotationImages(list) {
  for (const ann of list) {
    if (ann.type === 'image' && ann.src) {
      ann._imgEl = await getCachedImage(ann.src);
    }
  }
}

// --- History (Undo / Redo) ---
function pushHistory() {
  const snap = {
    baseDataUrl: baseCanvas.width > 0 ? baseCanvas.toDataURL('image/png') : null,
    baseW: baseCanvas.width,
    baseH: baseCanvas.height,
    annotations: cloneAnnotations(annotations),
    stepCounter,
    beautifyEnabled,
    beautifyPreset,
    beautifyPadding,
    beautifyRadius,
    beautifyFrame,
    bannerEnabled
  };
  undoStack.push(snap);
  if (undoStack.length > 45) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

async function restoreSnapshot(snap) {
  annotations = cloneAnnotations(snap.annotations || []);
  await rehydrateAnnotationImages(annotations);
  stepCounter = snap.stepCounter || 1;
  beautifyEnabled = Boolean(snap.beautifyEnabled);
  beautifyPreset = snap.beautifyPreset || 'ocean';
  beautifyPadding = snap.beautifyPadding ?? 48;
  beautifyRadius = snap.beautifyRadius ?? 14;
  beautifyFrame = snap.beautifyFrame !== false;
  bannerEnabled = Boolean(snap.bannerEnabled);
  selectedId = null;

  updateStepLabel();
  syncBeautifyUI();
  $('btn-stamp-banner').classList.toggle('btn-primary', bannerEnabled);

  if (snap.baseDataUrl) {
    const img = await loadImageEl(snap.baseDataUrl);
    baseCanvas.width = snap.baseW;
    baseCanvas.height = snap.baseH;
    baseCtx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
    baseCtx.drawImage(img, 0, 0);
  }
  render();
}

async function doUndo() {
  if (undoStack.length <= 1) return;
  const curr = undoStack.pop();
  redoStack.push(curr);
  await restoreSnapshot(undoStack[undoStack.length - 1]);
  updateHistoryButtons();
}

async function doRedo() {
  if (redoStack.length === 0) return;
  const next = redoStack.pop();
  undoStack.push(next);
  await restoreSnapshot(next);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('btn-undo').disabled = undoStack.length <= 1;
  $('btn-redo').disabled = redoStack.length === 0;
}

// --- Image Loading & Full-Page Stitching ---
function setBaseFromCanvas(srcCanvas) {
  baseCanvas.width = srcCanvas.width;
  baseCanvas.height = srcCanvas.height;
  baseCtx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
  baseCtx.drawImage(srcCanvas, 0, 0);
  $('empty-dropzone').classList.add('hidden');
  $('canvas-wrapper').classList.remove('hidden');
  fitToScreen();
  pushHistory();
  render();
}

async function loadFromImageUrl(dataUrl) {
  const img = await loadImageEl(dataUrl);
  const tmp = document.createElement('canvas');
  tmp.width = img.naturalWidth || img.width;
  tmp.height = img.naturalHeight || img.height;
  tmp.getContext('2d').drawImage(img, 0, 0);
  setBaseFromCanvas(tmp);
}

function clampExportScale(w, h, desiredScale) {
  const MAX_DIM = 16000;
  const MAX_AREA = 120000000;
  let scale = Math.max(0.25, Number(desiredScale) || 1);
  if (w * scale > MAX_DIM) scale = MAX_DIM / w;
  if (h * scale > MAX_DIM) scale = Math.min(scale, MAX_DIM / h);
  if (w * h * scale * scale > MAX_AREA) {
    scale = Math.min(scale, Math.sqrt(MAX_AREA / (w * h)));
  }
  return Math.max(0.1, scale);
}

function cropCanvasRegion(srcCanvas, x, y, w, h) {
  const sx = Math.max(0, Math.min(srcCanvas.width - 1, Math.round(x)));
  const sy = Math.max(0, Math.min(srcCanvas.height - 1, Math.round(y)));
  const sw = Math.max(1, Math.min(srcCanvas.width - sx, Math.round(w)));
  const sh = Math.max(1, Math.min(srcCanvas.height - sy, Math.round(h)));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

async function stitchFullPage(payload) {
  const { slices, containerRect = null, cropArea = null, dpr = 1 } = payload;
  if (!slices || slices.length === 0) return;

  const sliceImgs = await Promise.all(slices.map((s) => loadImageEl(s.dataUrl)));
  const firstImg = sliceImgs[0];
  const actualScale = payload.viewportWidth > 0 ? firstImg.width / payload.viewportWidth : dpr;
  const rawScale = actualScale || dpr;
  const rawW = firstImg.width;
  const baseY = cropArea ? Math.min(...slices.map((s) => s.y || 0)) : 0;

  if (containerRect && containerRect.width > 0 && containerRect.height > 0) {
    const crLeftPx = Math.max(0, Math.round(containerRect.left * rawScale));
    const crTopPx = Math.max(0, Math.round(containerRect.top * rawScale));
    const crWPx = Math.max(1, Math.min(rawW - crLeftPx, Math.round(containerRect.width * rawScale)));
    const crHPx = Math.max(1, Math.min(firstImg.height - crTopPx, Math.round(containerRect.height * rawScale)));
    const topOffsetCss = cropArea ? 0 : containerRect.top;
    const botSrcY = Math.min(firstImg.height, crTopPx + crHPx);
    const botHPx = cropArea ? 0 : Math.max(0, firstImg.height - botSrcY);
    const maxContentBottomPx = Math.max(...slices.map((s) => Math.round(((s.y || 0) - baseY) * rawScale) + crHPx));
    const rawH = Math.round(topOffsetCss * rawScale) + maxContentBottomPx + botHPx;
    const downFactor = clampExportScale(rawW, rawH, 1);
    const scale = rawScale * downFactor;
    const outW = Math.max(1, Math.round(rawW * downFactor));
    const outH = Math.max(1, Math.round(rawH * downFactor));

    const stitched = document.createElement('canvas');
    stitched.width = outW;
    stitched.height = outH;
    const sCtx = stitched.getContext('2d');
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';
    sCtx.fillStyle = '#ffffff';
    sCtx.fillRect(0, 0, outW, outH);

    if (!cropArea) {
      sCtx.drawImage(firstImg, 0, 0, outW, Math.max(1, Math.round(firstImg.height * downFactor)));
    }

    const drawX = Math.round(crLeftPx * downFactor);
    const drawW = Math.max(1, Math.round(crWPx * downFactor));
    const drawH = Math.max(1, Math.round(crHPx * downFactor));
    let coveredBottom = Math.round(topOffsetCss * scale);

    for (let i = 0; i < slices.length; i++) {
      const img = sliceImgs[i];
      const dy = Math.round((topOffsetCss + ((slices[i].y || 0) - baseY)) * scale);
      if (i === 0 || dy >= coveredBottom) {
        sCtx.drawImage(img, crLeftPx, crTopPx, crWPx, crHPx, drawX, dy, drawW, drawH);
        coveredBottom = Math.max(coveredBottom, dy + drawH);
      } else {
        const overlapOut = coveredBottom - dy;
        const srcOffset = Math.round(overlapOut / downFactor);
        const srcH = crHPx - srcOffset;
        const destH = drawH - overlapOut;
        if (srcH > 0 && destH > 0) {
          sCtx.drawImage(img, crLeftPx, crTopPx + srcOffset, crWPx, srcH, drawX, coveredBottom, drawW, destH);
          coveredBottom += destH;
        }
      }
    }

    if (botHPx > 0) {
      const destBotH = Math.max(1, Math.round(botHPx * downFactor));
      sCtx.drawImage(firstImg, 0, botSrcY, rawW, botHPx, 0, Math.max(0, outH - destBotH), outW, destBotH);
    }

    if (cropArea) {
      setBaseFromCanvas(cropCanvasRegion(
        stitched,
        cropArea.x * scale,
        (cropArea.y - baseY) * scale,
        cropArea.w * scale,
        cropArea.h * scale
      ));
    } else {
      setBaseFromCanvas(stitched);
    }
    return;
  }

  const rawH = Math.max(...sliceImgs.map((img, i) => Math.round(((slices[i].y || 0) - baseY) * rawScale) + img.height));
  const downFactor = clampExportScale(rawW, rawH, 1);
  const scale = rawScale * downFactor;
  const outW = Math.max(1, Math.round(rawW * downFactor));
  const outH = Math.max(1, ...sliceImgs.map((img, i) => Math.round(((slices[i].y || 0) - baseY) * scale) + Math.round(img.height * downFactor)));

  const stitched = document.createElement('canvas');
  stitched.width = outW;
  stitched.height = outH;
  const sCtx = stitched.getContext('2d');
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.fillStyle = '#ffffff';
  sCtx.fillRect(0, 0, outW, outH);

  let coveredBottom = 0;
  for (let i = 0; i < slices.length; i++) {
    const img = sliceImgs[i];
    const dy = Math.round(((slices[i].y || 0) - baseY) * scale);
    const drawW = Math.max(1, Math.round(img.width * downFactor));
    const drawH = Math.max(1, Math.round(img.height * downFactor));
    if (i === 0 || dy >= coveredBottom) {
      sCtx.drawImage(img, 0, dy, drawW, drawH);
      coveredBottom = Math.max(coveredBottom, dy + drawH);
    } else {
      const overlapOut = coveredBottom - dy;
      const srcY = Math.round(overlapOut / downFactor);
      const srcH = img.height - srcY;
      const destH = drawH - overlapOut;
      if (srcH > 0 && destH > 0) {
        sCtx.drawImage(img, 0, srcY, img.width, srcH, 0, coveredBottom, drawW, destH);
        coveredBottom += destH;
      }
    }
  }

  if (cropArea) {
    setBaseFromCanvas(cropCanvasRegion(
      stitched,
      cropArea.x * scale,
      (cropArea.y - baseY) * scale,
      cropArea.w * scale,
      cropArea.h * scale
    ));
  } else {
    setBaseFromCanvas(stitched);
  }
}

async function cropIncomingImage(payload) {
  const img = await loadImageEl(payload.dataUrl);
  const dpr = payload.dpr || 1;
  const scaleX = payload.vw > 0 ? img.width / payload.vw : dpr;
  const scaleY = payload.vh > 0 ? img.height / payload.vh : dpr;
  const r = payload.rect;
  const sx = Math.max(0, Math.round(r.x * scaleX));
  const sy = Math.max(0, Math.round(r.y * scaleY));
  const sw = Math.max(1, Math.min(img.width - sx, Math.round(r.w * scaleX)));
  const sh = Math.max(1, Math.min(img.height - sy, Math.round(r.h * scaleY)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  setBaseFromCanvas(out);
}

// --- Rendering Pipeline ---
function getLayoutOffsets() {
  const pad = beautifyEnabled ? beautifyPadding : 0;
  const chromeH = beautifyEnabled && beautifyFrame ? 34 : 0;
  const bannerH = bannerEnabled ? 42 : 0;
  return { pad, chromeH, bannerH };
}

function getFinalDimensions() {
  const { pad, chromeH, bannerH } = getLayoutOffsets();
  return {
    w: baseCanvas.width + pad * 2,
    h: baseCanvas.height + pad * 2 + chromeH + bannerH
  };
}

function drawRoundedRectPath(c, x, y, w, h, r) {
  const rad = Math.min(Math.max(0, r), Math.abs(w) / 2, Math.abs(h) / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function wrapTextLines(c, text, maxW) {
  const paragraphs = String(text || '').split('\n');
  const out = [];
  for (const para of paragraphs) {
    if (!para.trim()) { out.push(''); continue; }
    const words = para.split(' ');
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + ' ' + words[i];
      if (c.measureText(test).width > maxW && line) {
        out.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  return out;
}

function applyPixelateRegion(targetCtx, x, y, w, h, blockSize) {
  const rx = Math.max(0, Math.floor(Math.min(x, x + w)));
  const ry = Math.max(0, Math.floor(Math.min(y, y + h)));
  const rw = Math.max(1, Math.min(targetCtx.canvas.width - rx, Math.floor(Math.abs(w))));
  const rh = Math.max(1, Math.min(targetCtx.canvas.height - ry, Math.floor(Math.abs(h))));
  if (rw < 1 || rh < 1) return;
  const bs = Math.max(4, Math.floor(blockSize || 14));

  const sw = Math.max(1, Math.ceil(rw / bs));
  const sh = Math.max(1, Math.ceil(rh / bs));

  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tCtx = tmp.getContext('2d');
  tCtx.imageSmoothingEnabled = false;
  tCtx.drawImage(targetCtx.canvas, rx, ry, rw, rh, 0, 0, sw, sh);

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(tmp, 0, 0, sw, sh, rx, ry, rw, rh);
  targetCtx.restore();
}

function drawArrowHead(c, x1, y1, x2, y2, size, color) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x2, y2);
  c.lineTo(x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6));
  c.lineTo(x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6));
  c.closePath();
  c.fill();
  c.restore();
}

function drawAnnotation(c, ann, offX, offY) {
  c.save();
  c.translate(offX, offY);
  const stroke = ann.strokeWidth || 4;
  const color = ann.color || '#ef4444';
  const alpha = ann.opacity !== undefined ? Math.max(0.1, Math.min(1, ann.opacity)) : 1;
  c.globalAlpha = alpha;
  if (ann.dashed) {
    c.setLineDash([stroke * 2.5, stroke * 1.8]);
  }

  switch (ann.type) {
    case 'pen':
    case 'highlighter': {
      const pts = ann.points || [];
      if (pts.length < 2) break;
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        c.lineTo(pts[i].x, pts[i].y);
      }
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = color;
      c.lineWidth = ann.type === 'highlighter' ? Math.max(16, stroke * 3) : stroke;
      if (ann.type === 'highlighter') {
        c.globalAlpha = 0.36 * alpha;
      }
      c.stroke();
      break;
    }
    case 'rect': {
      const x = Math.min(ann.x, ann.x + ann.w);
      const y = Math.min(ann.y, ann.y + ann.h);
      const w = Math.abs(ann.w);
      const h = Math.abs(ann.h);
      if (ann.filled) {
        c.fillStyle = ann.fillColor || color;
        c.fillRect(x, y, w, h);
      }
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.strokeRect(x, y, w, h);
      break;
    }
    case 'roundrect': {
      const x = Math.min(ann.x, ann.x + ann.w);
      const y = Math.min(ann.y, ann.y + ann.h);
      const w = Math.abs(ann.w);
      const h = Math.abs(ann.h);
      drawRoundedRectPath(c, x, y, w, h, 14);
      if (ann.filled) {
        c.fillStyle = ann.fillColor || color;
        c.fill();
      }
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.stroke();
      break;
    }
    case 'ellipse': {
      const cx = ann.x + ann.w / 2;
      const cy = ann.y + ann.h / 2;
      const rx = Math.max(1, Math.abs(ann.w) / 2);
      const ry = Math.max(1, Math.abs(ann.h) / 2);
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (ann.filled) {
        c.fillStyle = ann.fillColor || color;
        c.fill();
      }
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.stroke();
      break;
    }
    case 'line': {
      c.beginPath();
      c.moveTo(ann.x, ann.y);
      c.lineTo(ann.x2, ann.y2);
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.lineCap = 'round';
      c.stroke();
      break;
    }
    case 'arrow':
    case 'darrow': {
      c.beginPath();
      c.moveTo(ann.x, ann.y);
      c.lineTo(ann.x2, ann.y2);
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.lineCap = 'round';
      c.stroke();
      c.setLineDash([]);
      const headSize = Math.max(12, stroke * 3.2);
      drawArrowHead(c, ann.x, ann.y, ann.x2, ann.y2, headSize, color);
      if (ann.type === 'darrow') {
        drawArrowHead(c, ann.x2, ann.y2, ann.x, ann.y, headSize, color);
      }
      break;
    }
    case 'text': {
      c.setLineDash([]);
      const lines = String(ann.text || '').split('\n');
      const fs = ann.fontSize || 24;
      const weight = ann.bold ? 'bold ' : '';
      c.font = `${weight}${fs}px ${ann.fontFamily || 'Inter, sans-serif'}`;
      c.textBaseline = 'top';
      const padX = 8;
      const padY = 5;
      const lineH = fs * 1.28;
      let maxW = 0;
      for (const line of lines) {
        maxW = Math.max(maxW, c.measureText(line).width);
      }
      const boxW = Math.max(24, maxW + padX * 2);
      const boxH = Math.max(fs + padY * 2, lines.length * lineH + padY * 2);
      ann._boxW = boxW;
      ann._boxH = boxH;

      if (ann.hasBg) {
        drawRoundedRectPath(c, ann.x, ann.y, boxW, boxH, 6);
        c.fillStyle = ann.fillColor || '#fef08a';
        c.fill();
        c.strokeStyle = color;
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.fillStyle = color;
      lines.forEach((line, idx) => {
        c.fillText(line, ann.x + padX, ann.y + padY + idx * lineH);
      });
      break;
    }
    case 'callout': {
      c.setLineDash([]);
      const x = Math.min(ann.x, ann.x + ann.w);
      const y = Math.min(ann.y, ann.y + ann.h);
      const w = Math.max(96, Math.abs(ann.w));
      const h = Math.max(50, Math.abs(ann.h));

      c.shadowColor = 'rgba(15, 23, 42, 0.16)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 4;
      drawRoundedRectPath(c, x, y, w, h, 12);
      c.fillStyle = ann.fillColor || '#ffffff';
      c.fill();
      c.shadowColor = 'transparent';
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.stroke();

      // Speech tail
      c.beginPath();
      c.moveTo(x + 22, y + h - 1);
      c.lineTo(x + 12, y + h + 18);
      c.lineTo(x + 40, y + h - 1);
      c.closePath();
      c.fillStyle = ann.fillColor || '#ffffff';
      c.fill();
      c.stroke();

      if (ann.text) {
        const fs = ann.fontSize || 18;
        c.font = `${ann.bold ? 'bold ' : ''}${fs}px ${ann.fontFamily || 'Inter, sans-serif'}`;
        c.fillStyle = color;
        c.textBaseline = 'top';
        const wrapped = wrapTextLines(c, ann.text, w - 24);
        const lineH = fs * 1.28;
        wrapped.forEach((line, idx) => {
          const ly = y + 10 + idx * lineH;
          if (ly + fs <= y + h - 4) {
            c.fillText(line, x + 12, ly, w - 24);
          }
        });
      }
      break;
    }
    case 'step': {
      c.setLineDash([]);
      const r = ann.radius || 18;
      c.shadowColor = 'rgba(15, 23, 42, 0.28)';
      c.shadowBlur = 8;
      c.shadowOffsetY = 2;
      c.beginPath();
      c.arc(ann.x, ann.y, r, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
      c.shadowColor = 'transparent';
      c.lineWidth = 2.5;
      c.strokeStyle = '#ffffff';
      c.stroke();

      c.fillStyle = '#ffffff';
      c.font = `bold ${Math.round(r * 1.08)}px Inter, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(ann.num || 1), ann.x, ann.y + 1);
      break;
    }
    case 'blur': {
      const x = Math.min(ann.x, ann.x + ann.w);
      const y = Math.min(ann.y, ann.y + ann.h);
      const w = Math.abs(ann.w);
      const h = Math.abs(ann.h);
      if (w < 2 || h < 2) break;
      c.restore();
      c.save();
      const absX = Math.max(0, Math.floor(x + offX));
      const absY = Math.max(0, Math.floor(y + offY));
      const cw = Math.min(c.canvas.width - absX, Math.round(x + offX + w - absX));
      const ch = Math.min(c.canvas.height - absY, Math.round(y + offY + h - absY));
      if (cw < 2 || ch < 2) break;
      if (ann.blurMode === 'blackout') {
        c.fillStyle = '#0f172a';
        c.fillRect(absX, absY, cw, ch);
      } else if (ann.blurMode === 'blur') {
        const tmp = document.createElement('canvas');
        tmp.width = Math.max(1, cw);
        tmp.height = Math.max(1, ch);
        const tCtx = tmp.getContext('2d');
        tCtx.filter = `blur(${Math.max(4, Math.round((ann.strength || 14) * 0.7))}px)`;
        tCtx.drawImage(c.canvas, absX, absY, cw, ch, 0, 0, tmp.width, tmp.height);
        c.drawImage(tmp, absX, absY, cw, ch);
      } else {
        applyPixelateRegion(c, absX, absY, cw, ch, ann.strength || 14);
      }
      break;
    }
    case 'spotlight': {
      c.setLineDash([]);
      const x = Math.min(ann.x, ann.x + ann.w);
      const y = Math.min(ann.y, ann.y + ann.h);
      const w = Math.abs(ann.w);
      const h = Math.abs(ann.h);
      c.fillStyle = 'rgba(15, 23, 42, 0.58)';
      c.beginPath();
      c.rect(0, 0, baseCanvas.width, baseCanvas.height);
      c.rect(x, y, w, h);
      c.fill('evenodd');
      c.strokeStyle = color;
      c.lineWidth = 2.5;
      c.strokeRect(x, y, w, h);
      break;
    }
    case 'loupe': {
      c.setLineDash([]);
      const r = Math.max(24, ann.radius || 68);
      const mag = ann.loupeZoom || 2;
      const cx = ann.x;
      const cy = ann.y;

      c.save();
      c.shadowColor = 'rgba(15, 23, 42, 0.38)';
      c.shadowBlur = 18;
      c.shadowOffsetY = 6;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      c.restore();

      c.save();
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.clip();
      const srcW = (r * 2) / mag;
      const srcH = (r * 2) / mag;
      const rawSx = cx - srcW / 2;
      const rawSy = cy - srcH / 2;
      const sx = Math.max(0, Math.min(baseCanvas.width - srcW, rawSx));
      const sy = Math.max(0, Math.min(baseCanvas.height - srcH, rawSy));
      const sw = Math.min(srcW, baseCanvas.width);
      const sh = Math.min(srcH, baseCanvas.height);
      c.drawImage(baseCanvas, sx, sy, sw, sh, cx - r, cy - r, r * 2, r * 2);
      c.restore();

      // Lens border ring
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.lineWidth = Math.max(3, stroke);
      c.strokeStyle = color;
      c.stroke();
      break;
    }
    case 'sticker': {
      const size = ann.size || 52;
      c.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(ann.emoji || '⭐', ann.x, ann.y);
      break;
    }
    case 'image': {
      const img = ann._imgEl || imageCache.get(ann.src);
      if (img) {
        c.drawImage(img, ann.x, ann.y, ann.w, ann.h);
      }
      break;
    }
  }
  c.restore();
}

function getBounds(ann) {
  switch (ann.type) {
    case 'pen':
    case 'highlighter': {
      const xs = ann.points.map((p) => p.x);
      const ys = ann.points.map((p) => p.y);
      return {
        x: Math.min(...xs) - 6,
        y: Math.min(...ys) - 6,
        w: Math.max(...xs) - Math.min(...xs) + 12,
        h: Math.max(...ys) - Math.min(...ys) + 12
      };
    }
    case 'line':
    case 'arrow':
    case 'darrow':
      return {
        x: Math.min(ann.x, ann.x2) - 8,
        y: Math.min(ann.y, ann.y2) - 8,
        w: Math.abs(ann.x2 - ann.x) + 16,
        h: Math.abs(ann.y2 - ann.y) + 16
      };
    case 'step':
    case 'loupe': {
      const r = ann.radius || (ann.type === 'loupe' ? 68 : 18);
      return { x: ann.x - r, y: ann.y - r, w: r * 2, h: r * 2 };
    }
    case 'sticker': {
      const s = ann.size || 52;
      return { x: ann.x - s / 2, y: ann.y - s / 2, w: s, h: s };
    }
    case 'text':
      return { x: ann.x, y: ann.y, w: ann._boxW || 120, h: ann._boxH || 36 };
    default:
      return {
        x: Math.min(ann.x, ann.x + ann.w),
        y: Math.min(ann.y, ann.y + ann.h),
        w: Math.abs(ann.w),
        h: Math.abs(ann.h)
      };
  }
}

function paintScene(c, forExport = false) {
  const { pad, chromeH, bannerH } = getLayoutOffsets();
  const { w, h } = getFinalDimensions();

  const imgOffX = pad;
  const imgOffY = pad + chromeH;

  if (beautifyEnabled) {
    const preset = BEAUTIFY_PRESETS[beautifyPreset] || BEAUTIFY_PRESETS.ocean;
    const grad = c.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, preset.stops[0]);
    grad.addColorStop(0.5, preset.stops[1]);
    grad.addColorStop(1, preset.stops[2]);
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);

    const cardH = chromeH + baseCanvas.height + bannerH;
    c.save();
    c.shadowColor = 'rgba(15, 23, 42, 0.36)';
    c.shadowBlur = 32;
    c.shadowOffsetY = 14;
    drawRoundedRectPath(c, pad, pad, baseCanvas.width, cardH, beautifyRadius);
    c.fillStyle = '#ffffff';
    c.fill();
    c.restore();

    c.save();
    drawRoundedRectPath(c, pad, pad, baseCanvas.width, cardH, beautifyRadius);
    c.clip();

    if (beautifyFrame) {
      c.fillStyle = '#f1f5f9';
      c.fillRect(pad, pad, baseCanvas.width, chromeH);
      c.fillStyle = '#e2e8f0';
      c.fillRect(pad, pad + chromeH - 1, baseCanvas.width, 1);

      const dotColors = ['#ff5f56', '#ffbd2e', '#27c93f'];
      dotColors.forEach((col, i) => {
        c.beginPath();
        c.arc(pad + 18 + i * 20, pad + chromeH / 2, 6, 0, Math.PI * 2);
        c.fillStyle = col;
        c.fill();
      });

      c.fillStyle = '#64748b';
      c.font = '600 12px Inter, -apple-system, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const titleLabel = $('doc-title').value.trim() || captureMeta.title || 'Yasin Screenshot';
      c.fillText(titleLabel, pad + baseCanvas.width / 2, pad + chromeH / 2, Math.max(80, baseCanvas.width - 160));
      c.textAlign = 'left';
    }
  }

  c.drawImage(baseCanvas, imgOffX, imgOffY);

  for (const ann of annotations) {
    drawAnnotation(c, ann, imgOffX, imgOffY);
  }
  if (activeDraft) {
    drawAnnotation(c, activeDraft, imgOffX, imgOffY);
  }

  if (bannerEnabled) {
    const by = imgOffY + baseCanvas.height;
    c.fillStyle = '#0f172a';
    c.fillRect(imgOffX, by, baseCanvas.width, bannerH);
    c.fillStyle = '#e2e8f0';
    c.font = '600 12.5px Inter, -apple-system, sans-serif';
    c.textBaseline = 'middle';
    const ts = formatDateTime(captureMeta.capturedAt || Date.now(), settings?.dateTimeFormat || 'YYYY-MM-DD HH:mm:ss');
    const urlText = captureMeta.url || captureMeta.title || 'Local Capture';
    c.fillText(`Yasin Screenshot  •  ${ts}  •  ${urlText}`, imgOffX + 14, by + bannerH / 2, baseCanvas.width - 28);
  }

  if (beautifyEnabled) {
    c.restore();
  }

  if (!forExport) {
    if (selectedId) {
      const sel = annotations.find((a) => a.id === selectedId);
      if (sel) {
        const b = getBounds(sel);
        c.save();
        c.strokeStyle = '#2563eb';
        c.lineWidth = 2;
        c.setLineDash([5, 4]);
        c.strokeRect(b.x + imgOffX - 2, b.y + imgOffY - 2, b.w + 4, b.h + 4);
        c.setLineDash([]);
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#2563eb';
        c.fillRect(b.x + imgOffX + b.w - 4, b.y + imgOffY + b.h - 4, 10, 10);
        c.strokeRect(b.x + imgOffX + b.w - 4, b.y + imgOffY + b.h - 4, 10, 10);
        c.restore();
      }
    }

    if (currentTool === 'crop' && cropRect && cropRect.w > 4 && cropRect.h > 4) {
      c.save();
      c.fillStyle = 'rgba(15, 23, 42, 0.5)';
      c.beginPath();
      c.rect(0, 0, w, h);
      c.rect(cropRect.x + imgOffX, cropRect.y + imgOffY, cropRect.w, cropRect.h);
      c.fill('evenodd');
      c.strokeStyle = '#3b82f6';
      c.lineWidth = 2;
      c.strokeRect(cropRect.x + imgOffX, cropRect.y + imgOffY, cropRect.w, cropRect.h);
      c.restore();
    }
  }
}

function render(forExport = false) {
  if (baseCanvas.width === 0 || baseCanvas.height === 0) return;
  const { w, h } = getFinalDimensions();

  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${Math.round(w * zoom)}px`;
  canvas.style.height = `${Math.round(h * zoom)}px`;
  $('img-dims-badge').textContent = `${w} × ${h} px`;

  ctx.clearRect(0, 0, w, h);
  paintScene(ctx, forExport);

  $('prop-selection-actions').classList.toggle('hidden', !selectedId);
}

// --- Coordinate Conversion ---
function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const { pad, chromeH } = getLayoutOffsets();
  return {
    x: (e.clientX - rect.left) / zoom - pad,
    y: (e.clientY - rect.top) / zoom - pad - chromeH
  };
}

function hitTest(pt) {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    const b = getBounds(ann);
    if (pt.x >= b.x - 4 && pt.x <= b.x + b.w + 4 && pt.y >= b.y - 4 && pt.y <= b.y + b.h + 4) {
      return ann;
    }
  }
  return null;
}

function isOnResizeHandle(ann, pt) {
  const b = getBounds(ann);
  const hx = b.x + b.w;
  const hy = b.y + b.h;
  return Math.abs(pt.x - hx) <= 12 && Math.abs(pt.y - hy) <= 12;
}

// --- Tool & Property UI Sync ---
function syncPropsFromSelection() {
  const ann = annotations.find((a) => a.id === selectedId);
  if (!ann) return;
  if (ann.color) $('prop-color').value = ann.color;
  if (ann.strokeWidth) {
    $('prop-stroke').value = String(ann.strokeWidth);
    $('prop-stroke-val').textContent = `${ann.strokeWidth}px`;
  }
  const opPct = Math.round((ann.opacity ?? 1) * 100);
  $('prop-opacity').value = String(opPct);
  $('prop-opacity-val').textContent = `${opPct}%`;
  $('prop-dashed').checked = Boolean(ann.dashed);
  $('prop-fill-toggle').checked = Boolean(ann.filled);
  if (ann.fillColor) $('prop-fill-color').value = ann.fillColor;
  if (ann.fontFamily) $('prop-font').value = ann.fontFamily;
  if (ann.fontSize) $('prop-font-size').value = String(ann.fontSize);
  $('prop-bold').classList.toggle('active', Boolean(ann.bold));
  if (ann.hasBg !== undefined) $('prop-text-bg').checked = Boolean(ann.hasBg);
  if (ann.blurMode) $('prop-blur-mode').value = ann.blurMode;
  if (ann.strength) $('prop-blur-strength').value = String(ann.strength);
  if (ann.loupeZoom) $('prop-loupe-zoom').value = String(ann.loupeZoom);
}

function updateSelectedProp(mutator, recordHistory = false) {
  if (!selectedId) return;
  const ann = annotations.find((a) => a.id === selectedId);
  if (!ann) return;
  mutator(ann);
  if (recordHistory) pushHistory();
  render();
}

function setTool(tool, opts = {}) {
  currentTool = tool;
  cropRect = null;
  if (tool !== 'select') selectedId = null;

  document.querySelectorAll('#tool-dock .tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });

  $('prop-blur-group').classList.toggle('hidden', tool !== 'blur');
  $('prop-loupe-group').classList.toggle('hidden', tool !== 'loupe');
  $('prop-sticker-group').classList.toggle('hidden', tool !== 'sticker');
  $('prop-crop-group').classList.toggle('hidden', tool !== 'crop');
  $('prop-step-group').classList.toggle('hidden', tool !== 'step');

  canvas.style.cursor = tool === 'select'
    ? 'default'
    : (tool === 'text' ? 'text' : (tool === 'eyedropper' ? 'copy' : 'crosshair'));

  if (tool === 'image' && opts.openPicker !== false) {
    $('file-stamp-input').click();
  }
  render();
}

function updateStepLabel() {
  $('step-next-label').textContent = `Next Step: #${stepCounter}`;
}

function syncBeautifyUI() {
  $('btn-beautify').classList.toggle('btn-primary', beautifyEnabled);
  $('beautify-bar').classList.toggle('hidden', !beautifyEnabled);
  $('beautify-pad').value = String(beautifyPadding);
  $('beautify-radius').value = String(beautifyRadius);
  $('beautify-frame').checked = beautifyFrame;
  document.querySelectorAll('#beautify-presets .preset-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.preset === beautifyPreset);
  });
}

function getCurrentProps() {
  return {
    color: $('prop-color').value,
    strokeWidth: Number($('prop-stroke').value) || 4,
    opacity: (Number($('prop-opacity').value) || 100) / 100,
    dashed: $('prop-dashed').checked,
    filled: $('prop-fill-toggle').checked,
    fillColor: $('prop-fill-color').value,
    fontFamily: $('prop-font').value,
    fontSize: Number($('prop-font-size').value) || 24,
    bold: $('prop-bold').classList.contains('active'),
    hasBg: $('prop-text-bg').checked,
    blurMode: $('prop-blur-mode').value,
    strength: Number($('prop-blur-strength').value) || 14,
    loupeZoom: Number($('prop-loupe-zoom').value) || 2
  };
}

// --- Inline Text & Callout Box Editing (Zero native prompt()) ---
function openInlineText(pt, existingAnn = null) {
  const ed = $('inline-text-editor');
  const { pad, chromeH } = getLayoutOffsets();
  const props = getCurrentProps();

  ed.style.left = `${(pt.x + pad) * zoom}px`;
  ed.style.top = `${(pt.y + pad + chromeH) * zoom}px`;
  ed.style.fontSize = `${Math.max(12, Math.round((existingAnn?.fontSize || props.fontSize) * zoom))}px`;
  ed.style.fontFamily = existingAnn?.fontFamily || props.fontFamily;
  ed.style.fontWeight = (existingAnn?.bold ?? props.bold) ? 'bold' : 'normal';
  ed.style.color = existingAnn?.color || props.color;
  ed.style.background = (existingAnn?.type === 'callout' || (existingAnn?.hasBg ?? props.hasBg))
    ? (existingAnn?.fillColor || props.fillColor)
    : 'rgba(255,255,255,0.9)';
  ed.value = existingAnn ? (existingAnn.text || '') : '';
  ed.classList.remove('hidden');
  ed.focus();
  ed.select();

  let committed = false;
  const commit = () => {
    if (committed) return;
    committed = true;
    const txt = ed.value.trim();
    ed.classList.add('hidden');
    ed.onblur = null;
    ed.onkeydown = null;

    if (existingAnn) {
      existingAnn.text = txt;
      pushHistory();
      render();
      return;
    }
    if (!txt) return;
    annotations.push({
      id: genId(),
      type: 'text',
      x: pt.x,
      y: pt.y,
      text: txt,
      ...getCurrentProps()
    });
    pushHistory();
    render();
  };

  ed.onblur = commit;
  ed.onkeydown = (ev) => {
    if (ev.key === 'Escape') {
      committed = true;
      ed.classList.add('hidden');
      ed.onblur = null;
    } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      commit();
    }
  };
}

// --- Eyedropper Pixel Picker ---
function samplePixelColor(pt) {
  const { pad, chromeH } = getLayoutOffsets();
  const px = Math.max(0, Math.min(canvas.width - 1, Math.round(pt.x + pad)));
  const py = Math.max(0, Math.min(canvas.height - 1, Math.round(pt.y + pad + chromeH)));
  const data = ctx.getImageData(px, py, 1, 1).data;
  const hex = '#' + [data[0], data[1], data[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
  $('prop-color').value = hex;
  navigator.clipboard?.writeText(hex).catch(() => {});
  showToast(`Picked color ${hex.toUpperCase()} (copied to clipboard)`);
}

// --- Pointer Interactions ---
canvas.addEventListener('pointerdown', async (e) => {
  if (baseCanvas.width === 0) return;
  const pt = getCanvasPoint(e);
  startPt = pt;
  isPointerDown = true;

  if (currentTool === 'eyedropper') {
    isPointerDown = false;
    samplePixelColor(pt);
    return;
  }

  if (currentTool === 'select') {
    const hit = hitTest(pt);
    if (hit) {
      selectedId = hit.id;
      moveOrig = cloneAnnotations([hit])[0];
      dragMode = isOnResizeHandle(hit, pt) ? 'resize' : 'move';
      syncPropsFromSelection();
    } else {
      selectedId = null;
      dragMode = null;
    }
    render();
    return;
  }

  if (currentTool === 'crop') {
    dragMode = 'crop';
    cropRect = { x: pt.x, y: pt.y, w: 0, h: 0 };
    return;
  }

  if (currentTool === 'text') {
    isPointerDown = false;
    openInlineText(pt);
    return;
  }

  if (currentTool === 'step') {
    isPointerDown = false;
    const props = getCurrentProps();
    annotations.push({
      id: genId(),
      type: 'step',
      x: pt.x,
      y: pt.y,
      num: stepCounter++,
      radius: 18,
      color: props.color,
      opacity: props.opacity
    });
    updateStepLabel();
    pushHistory();
    render();
    return;
  }

  if (currentTool === 'loupe') {
    isPointerDown = false;
    const props = getCurrentProps();
    annotations.push({
      id: genId(),
      type: 'loupe',
      x: pt.x,
      y: pt.y,
      radius: 72,
      loupeZoom: props.loupeZoom,
      color: props.color,
      strokeWidth: props.strokeWidth,
      opacity: props.opacity
    });
    pushHistory();
    render();
    return;
  }

  if (currentTool === 'sticker') {
    isPointerDown = false;
    annotations.push({
      id: genId(),
      type: 'sticker',
      x: pt.x,
      y: pt.y,
      emoji: activeSticker,
      size: 52,
      opacity: getCurrentProps().opacity
    });
    pushHistory();
    render();
    return;
  }

  if (currentTool === 'image' && pendingStampDataUrl) {
    isPointerDown = false;
    const img = await getCachedImage(pendingStampDataUrl);
    if (img) {
      const maxDim = 280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      annotations.push({
        id: genId(),
        type: 'image',
        x: pt.x - w / 2,
        y: pt.y - h / 2,
        w,
        h,
        src: pendingStampDataUrl,
        _imgEl: img,
        opacity: getCurrentProps().opacity
      });
      pendingStampDataUrl = null;
      setTool('select');
      pushHistory();
      render();
    }
    return;
  }

  dragMode = 'create';
  const props = getCurrentProps();
  if (currentTool === 'pen' || currentTool === 'highlighter') {
    activeDraft = { id: genId(), type: currentTool, points: [pt], ...props };
  } else if (currentTool === 'line' || currentTool === 'arrow' || currentTool === 'darrow') {
    activeDraft = { id: genId(), type: currentTool, x: pt.x, y: pt.y, x2: pt.x, y2: pt.y, ...props };
  } else {
    activeDraft = { id: genId(), type: currentTool, x: pt.x, y: pt.y, w: 0, h: 0, ...props };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!isPointerDown) return;
  const pt = getCanvasPoint(e);

  if (dragMode === 'crop' && cropRect) {
    let w = pt.x - startPt.x;
    let h = pt.y - startPt.y;
    const aspect = $('crop-aspect').value;
    if (aspect !== 'free') {
      const [aw, ah] = aspect.split(':').map(Number);
      h = Math.sign(h || 1) * Math.abs(w) * (ah / aw);
    }
    const rx = Math.max(0, Math.min(startPt.x, startPt.x + w));
    const ry = Math.max(0, Math.min(startPt.y, startPt.y + h));
    const rw = Math.min(baseCanvas.width - rx, Math.abs(w));
    const rh = Math.min(baseCanvas.height - ry, Math.abs(h));
    cropRect = { x: rx, y: ry, w: Math.max(0, rw), h: Math.max(0, rh) };
    render();
    return;
  }

  if (dragMode === 'move' && selectedId && moveOrig) {
    const ann = annotations.find((a) => a.id === selectedId);
    if (!ann) return;
    const dx = pt.x - startPt.x;
    const dy = pt.y - startPt.y;
    if (ann.points) {
      ann.points = moveOrig.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    } else if (ann.x2 !== undefined) {
      ann.x = moveOrig.x + dx;
      ann.y = moveOrig.y + dy;
      ann.x2 = moveOrig.x2 + dx;
      ann.y2 = moveOrig.y2 + dy;
    } else {
      ann.x = moveOrig.x + dx;
      ann.y = moveOrig.y + dy;
    }
    render();
    return;
  }

  if (dragMode === 'resize' && selectedId && moveOrig) {
    const ann = annotations.find((a) => a.id === selectedId);
    if (!ann) return;
    const dx = pt.x - startPt.x;
    const dy = pt.y - startPt.y;
    if (ann.type === 'text') {
      ann.fontSize = Math.max(12, Math.min(120, Math.round((moveOrig.fontSize || 24) + dy * 0.5)));
    } else if (ann.w !== undefined && ann.h !== undefined) {
      ann.w = Math.max(16, Math.abs(moveOrig.w) + dx);
      ann.h = Math.max(16, Math.abs(moveOrig.h) + dy);
    } else if (ann.x2 !== undefined) {
      ann.x2 = moveOrig.x2 + dx;
      ann.y2 = moveOrig.y2 + dy;
    } else if (ann.size !== undefined) {
      ann.size = Math.max(20, moveOrig.size + dx);
    } else if (ann.radius !== undefined) {
      ann.radius = Math.max(12, moveOrig.radius + dx * 0.5);
    }
    render();
    return;
  }

  if (dragMode === 'create' && activeDraft) {
    if (activeDraft.points) {
      activeDraft.points.push(pt);
    } else if (activeDraft.x2 !== undefined) {
      let ex = pt.x;
      let ey = pt.y;
      if (e.shiftKey) {
        const angle = Math.atan2(ey - startPt.y, ex - startPt.x);
        const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const dist = Math.hypot(ex - startPt.x, ey - startPt.y);
        ex = startPt.x + Math.cos(snapped) * dist;
        ey = startPt.y + Math.sin(snapped) * dist;
      }
      activeDraft.x2 = ex;
      activeDraft.y2 = ey;
    } else {
      let dw = pt.x - startPt.x;
      let dh = pt.y - startPt.y;
      if (e.shiftKey) {
        const side = Math.max(Math.abs(dw), Math.abs(dh));
        dw = Math.sign(dw || 1) * side;
        dh = Math.sign(dh || 1) * side;
      }
      activeDraft.w = dw;
      activeDraft.h = dh;
    }
    render();
  }
});

window.addEventListener('pointerup', () => {
  if (!isPointerDown) return;
  isPointerDown = false;

  if (dragMode === 'create' && activeDraft) {
    const valid = activeDraft.points
      ? activeDraft.points.length > 2
      : (activeDraft.x2 !== undefined
        ? Math.hypot(activeDraft.x2 - activeDraft.x, activeDraft.y2 - activeDraft.y) > 4
        : (Math.abs(activeDraft.w) > 4 && Math.abs(activeDraft.h) > 4));

    if (valid) {
      // Normalize negative width/height to positive so resize always behaves predictably
      if (activeDraft.w !== undefined && activeDraft.h !== undefined) {
        if (activeDraft.w < 0) { activeDraft.x += activeDraft.w; activeDraft.w = Math.abs(activeDraft.w); }
        if (activeDraft.h < 0) { activeDraft.y += activeDraft.h; activeDraft.h = Math.abs(activeDraft.h); }
      }
      const created = activeDraft;
      annotations.push(created);
      pushHistory();
      activeDraft = null;
      render();
      if (created.type === 'callout') {
        openInlineText({ x: created.x + 10, y: created.y + 10 }, created);
      }
    } else {
      activeDraft = null;
      render();
    }
  } else if (dragMode === 'move' || dragMode === 'resize') {
    pushHistory();
  }
  dragMode = null;
});

// Double-click text or callout to edit inline
canvas.addEventListener('dblclick', (e) => {
  const pt = getCanvasPoint(e);
  const hit = hitTest(pt);
  if (hit && (hit.type === 'text' || hit.type === 'callout')) {
    openInlineText({ x: hit.x + (hit.type === 'callout' ? 10 : 0), y: hit.y + (hit.type === 'callout' ? 10 : 0) }, hit);
  }
});

// --- Canvas Transforms (Crop, Resize, Rotate CW/CCW, Flip H/V) ---
function bakeAnnotationsToCanvas() {
  const baked = document.createElement('canvas');
  baked.width = baseCanvas.width;
  baked.height = baseCanvas.height;
  const bCtx = baked.getContext('2d');
  bCtx.drawImage(baseCanvas, 0, 0);
  for (const ann of annotations) {
    drawAnnotation(bCtx, ann, 0, 0);
  }
  return baked;
}

function applyCrop() {
  if (!cropRect || cropRect.w < 8 || cropRect.h < 8) {
    showToast('Drag on the image to select a crop area first.');
    return;
  }
  const baked = bakeAnnotationsToCanvas();
  const rx = Math.max(0, Math.round(cropRect.x));
  const ry = Math.max(0, Math.round(cropRect.y));
  const rw = Math.max(1, Math.min(baked.width - rx, Math.round(cropRect.w)));
  const rh = Math.max(1, Math.min(baked.height - ry, Math.round(cropRect.h)));

  const cropped = document.createElement('canvas');
  cropped.width = rw;
  cropped.height = rh;
  cropped.getContext('2d').drawImage(baked, rx, ry, rw, rh, 0, 0, rw, rh);

  annotations = [];
  selectedId = null;
  cropRect = null;
  setBaseFromCanvas(cropped);
  setTool('select');
  showToast(`Cropped to ${rw} × ${rh} px`);
}

function rotate90(clockwise = true) {
  if (baseCanvas.width === 0) return;
  const baked = bakeAnnotationsToCanvas();
  const rotated = document.createElement('canvas');
  rotated.width = baked.height;
  rotated.height = baked.width;
  const rCtx = rotated.getContext('2d');
  rCtx.translate(rotated.width / 2, rotated.height / 2);
  rCtx.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2);
  rCtx.drawImage(baked, -baked.width / 2, -baked.height / 2);

  annotations = [];
  selectedId = null;
  setBaseFromCanvas(rotated);
  showToast(clockwise ? 'Rotated 90° clockwise' : 'Rotated 90° counter-clockwise');
}

function flipImage(horizontal = true) {
  if (baseCanvas.width === 0) return;
  const baked = bakeAnnotationsToCanvas();
  const flipped = document.createElement('canvas');
  flipped.width = baked.width;
  flipped.height = baked.height;
  const fCtx = flipped.getContext('2d');
  if (horizontal) {
    fCtx.translate(flipped.width, 0);
    fCtx.scale(-1, 1);
  } else {
    fCtx.translate(0, flipped.height);
    fCtx.scale(1, -1);
  }
  fCtx.drawImage(baked, 0, 0);

  annotations = [];
  selectedId = null;
  setBaseFromCanvas(flipped);
  showToast(horizontal ? 'Flipped horizontally' : 'Flipped vertically');
}

// --- Layer Order & Duplicate ---
function reorderSelected(direction) {
  if (!selectedId) return;
  const idx = annotations.findIndex((a) => a.id === selectedId);
  if (idx < 0) return;
  const target = idx + direction;
  if (target < 0 || target >= annotations.length) return;
  const [item] = annotations.splice(idx, 1);
  annotations.splice(target, 0, item);
  pushHistory();
  render();
}

async function duplicateSelected() {
  if (!selectedId) return;
  const orig = annotations.find((a) => a.id === selectedId);
  if (!orig) return;
  const copy = cloneAnnotations([orig])[0];
  copy.id = genId();
  if (copy.x !== undefined) copy.x += 18;
  if (copy.y !== undefined) copy.y += 18;
  if (copy.x2 !== undefined) copy.x2 += 18;
  if (copy.y2 !== undefined) copy.y2 += 18;
  if (copy.points) copy.points = copy.points.map((p) => ({ x: p.x + 18, y: p.y + 18 }));
  if (copy.type === 'image' && copy.src) {
    copy._imgEl = await getCachedImage(copy.src);
  }
  annotations.push(copy);
  selectedId = copy.id;
  pushHistory();
  render();
}

// --- Zoom ---
function setZoom(z) {
  zoom = Math.max(0.1, Math.min(4, z));
  $('zoom-label').textContent = `${Math.round(zoom * 100)}%`;
  render();
}

function fitToScreen() {
  if (baseCanvas.width === 0) return;
  const stage = $('canvas-stage');
  const availW = Math.max(300, stage.clientWidth - 64);
  const availH = Math.max(300, stage.clientHeight - 64);
  const { w, h } = getFinalDimensions();
  const fit = Math.min(1, availW / w, availH / h);
  setZoom(fit);
}

// --- Export & Local Library Save ---
function getActiveQualityPreset() {
  const key = ($('export-quality-preset')?.value) || settings?.imageQualityPreset || 'normal';
  return {
    key,
    ...(IMAGE_QUALITY_PRESETS[key] || IMAGE_QUALITY_PRESETS.normal)
  };
}

function renderCleanCanvas(exportScale = 1) {
  const { w, h } = getFinalDimensions();
  const effScale = clampExportScale(w, h, exportScale);
  const outW = Math.max(1, Math.round(w * effScale));
  const outH = Math.max(1, Math.round(h * effScale));
  const hasBlur = annotations.some((a) => a.type === 'blur');

  if (Math.abs(effScale - 1) < 0.001) {
    render(true);
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    out.getContext('2d').drawImage(canvas, 0, 0);
    render(false);
    return out;
  }

  if (hasBlur) {
    render(true);
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const oCtx = out.getContext('2d');
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.drawImage(canvas, 0, 0, outW, outH);
    render(false);
    return out;
  }

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d');
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.save();
  oCtx.scale(effScale, effScale);
  paintScene(oCtx, true);
  oCtx.restore();
  return out;
}

let lastExportInfo = null;

function showSaveBanner(result) {
  if (!result || !result.ok) return;
  lastExportInfo = result;
  const label = result.method === 'custom_folder'
    ? 'Saved to Custom PC Folder:'
    : (result.method === 'save_as' ? 'Saved via Save As:' : 'Saved locally:');
  $('save-path-label').textContent = label;
  $('save-path-value').textContent = result.fullPath || result.relativePath || result.fileName;
  const revBtn = $('btn-banner-reveal');
  revBtn.classList.remove('hidden');
  revBtn.textContent = result.method === 'custom_folder' ? 'Open Folder Explorer' : 'Show in Folder';
  $('save-path-banner').classList.remove('hidden');
}

async function saveBlobWithFolderPrompt({ blob, filename, category, title, mime, forceAsk, isAuto = false, qualityLabel }) {
  let res = await saveFileToDestination({
    blob,
    baseFilename: filename,
    category,
    settings,
    captureId: captureMeta.id || null,
    title,
    mimeType: mime,
    forceAsk,
    allowFallback: isAuto
  });
  if (res.needsPermission && !isAuto) {
    const ok = await showConfirmDialog({
      title: 'Folder Write Access Needed',
      message: `Chrome requires a quick confirmation to write "${filename}" directly into your linked PC folder "${res.folderName || 'Custom Folder'}".`,
      confirmText: 'Grant Access & Save'
    });
    if (ok) {
      await verifyCustomFolderPermission(true);
      res = await saveFileToDestination({
        blob,
        baseFilename: filename,
        category,
        settings,
        captureId: captureMeta.id || null,
        title,
        mimeType: mime,
        forceAsk,
        allowFallback: true
      });
    } else {
      res = await saveFileToDestination({
        blob,
        baseFilename: filename,
        category,
        settings,
        captureId: captureMeta.id || null,
        title,
        mimeType: mime,
        forceAsk,
        allowFallback: true
      });
    }
  }
  if (res.canceled) return;
  if (res.ok) {
    showSaveBanner(res);
    showToast(qualityLabel ? `Saved ${res.fileName} (${qualityLabel})` : `Saved ${res.fileName}`);
  }
}

async function exportImage(format, { forceAsk = false, isAuto = false } = {}) {
  if (baseCanvas.width === 0) return;
  try {
    settings = await getSettings();
    if (!forceAsk && !isAuto && settings?.saveMode === 'custom_folder') {
      await ensureCustomFolderAccessIfSelected(settings);
    }

    const preset = getActiveQualityPreset();
    const out = renderCleanCanvas(preset.scale);
    const title = $('doc-title').value.trim() || captureMeta.title;
    const quality = preset.key === 'normal'
      ? Math.min(1, Math.max(0.5, (settings?.imageQuality || 92) / 100))
      : Math.min(1, Math.max(0.5, preset.quality));

    if (format === 'pdf') {
      const blob = canvasToPdfBlob(out, { mode: settings?.pdfMode || 'auto', quality });
      const filename = buildFilename(settings?.filenameTemplate, 'pdf', { title, url: captureMeta.url });
      await saveBlobWithFolderPrompt({
        blob,
        filename,
        category: 'pdf',
        title,
        mime: 'application/pdf',
        forceAsk,
        isAuto
      });
      return;
    }

    const mime = format === 'jpg' ? 'image/jpeg' : (format === 'webp' ? 'image/webp' : 'image/png');
    const ext = format === 'jpg' ? 'jpg' : format;

    let exportCanvas = out;
    if (format === 'jpg') {
      exportCanvas = document.createElement('canvas');
      exportCanvas.width = out.width;
      exportCanvas.height = out.height;
      const eCtx = exportCanvas.getContext('2d');
      eCtx.fillStyle = '#ffffff';
      eCtx.fillRect(0, 0, out.width, out.height);
      eCtx.drawImage(out, 0, 0);
    }

    const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, mime, quality));
    if (!blob) {
      showToast('Failed to encode exported image.');
      return;
    }
    const filename = buildFilename(settings?.filenameTemplate, ext, { title, url: captureMeta.url });
    await saveBlobWithFolderPrompt({
      blob,
      filename,
      category: 'image',
      title,
      mime,
      forceAsk,
      isAuto,
      qualityLabel: preset.label
    });
  } catch (err) {
    showToast('Export failed: ' + (err?.message || err));
  }
}

async function copyToClipboard() {
  if (baseCanvas.width === 0) return;
  const out = renderCleanCanvas();
  out.toBlob(async (blob) => {
    if (!blob) {
      showToast('Clipboard copy failed: image could not be encoded.');
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('Copied screenshot to clipboard!');
    } catch (err) {
      showToast('Clipboard copy failed: ' + err.message);
    }
  }, 'image/png');
}

async function saveToLibrary(silent = false) {
  if (baseCanvas.width === 0) return;
  const out = renderCleanCanvas();
  let mimeType = 'image/png';
  let blob = await new Promise((resolve) => out.toBlob(resolve, mimeType));
  if (!blob) {
    mimeType = 'image/jpeg';
    blob = await new Promise((resolve) => out.toBlob(resolve, mimeType, 0.92));
  }
  if (!blob) {
    if (!silent) showToast('Failed to save screenshot to Local Library.');
    return;
  }

  const thumbCanvas = document.createElement('canvas');
  const tScale = Math.min(1, 360 / Math.max(out.width, out.height));
  thumbCanvas.width = Math.max(1, Math.round(out.width * tScale));
  thumbCanvas.height = Math.max(1, Math.round(out.height * tScale));
  thumbCanvas.getContext('2d').drawImage(out, 0, 0, thumbCanvas.width, thumbCanvas.height);
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);

  const saved = await saveCapture({
    id: captureMeta.id || undefined,
    type: 'image',
    title: $('doc-title').value.trim() || captureMeta.title,
    url: captureMeta.url || '',
    createdAt: captureMeta.capturedAt || Date.now(),
    width: out.width,
    height: out.height,
    mimeType,
    starred: Boolean(captureMeta.starred),
    tags: Array.isArray(captureMeta.tags) ? captureMeta.tags : [],
    blob,
    thumbnailDataUrl
  });
  captureMeta.id = saved.id;
  if (!silent) showToast('Saved to My Local Library!');
}

async function readClipboardImage() {
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imgType = item.types.find((t) => t.startsWith('image/'));
      if (imgType) {
        const blob = await item.getType(imgType);
        const url = URL.createObjectURL(blob);
        await loadFromImageUrl(url);
        URL.revokeObjectURL(url);
        showToast('Pasted image from clipboard!');
        return true;
      }
    }
    showToast('No image found in clipboard.');
    return false;
  } catch {
    showToast('Press Ctrl+V to paste an image from your clipboard.');
    return false;
  }
}

// --- Bind All UI Controls ---
function bindUI() {
  // Populate stickers
  const strip = $('sticker-strip');
  STICKERS.forEach((em, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sticker-btn' + (idx === 0 ? ' active' : '');
    b.textContent = em;
    b.addEventListener('click', () => {
      activeSticker = em;
      strip.querySelectorAll('.sticker-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
    strip.appendChild(b);
  });

  // Populate Beautify Presets
  const presetsWrap = $('beautify-presets');
  Object.entries(BEAUTIFY_PRESETS).forEach(([key, preset]) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'preset-chip';
    chip.dataset.preset = key;
    chip.title = preset.label;
    chip.style.background = `linear-gradient(135deg, ${preset.stops[0]}, ${preset.stops[1]}, ${preset.stops[2]})`;
    chip.addEventListener('click', () => {
      beautifyPreset = key;
      syncBeautifyUI();
      pushHistory();
      render();
    });
    presetsWrap.appendChild(chip);
  });

  $('beautify-pad').addEventListener('input', (e) => {
    beautifyPadding = Number(e.target.value) || 48;
    render();
  });
  $('beautify-pad').addEventListener('change', () => pushHistory());
  $('beautify-radius').addEventListener('input', (e) => {
    beautifyRadius = Number(e.target.value) || 0;
    render();
  });
  $('beautify-radius').addEventListener('change', () => pushHistory());
  $('beautify-frame').addEventListener('change', (e) => {
    beautifyFrame = e.target.checked;
    pushHistory();
    render();
  });

  // Left Tool Dock
  $('tool-dock').addEventListener('click', (e) => {
    const btn = e.target.closest('.tool-btn');
    if (btn) setTool(btn.dataset.tool, { openPicker: true });
  });

  // Property Bar Two-Way Binding
  $('color-swatches').addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    $('prop-color').value = sw.dataset.color;
    updateSelectedProp((ann) => { ann.color = sw.dataset.color; }, true);
  });
  $('prop-color').addEventListener('input', (e) => updateSelectedProp((ann) => { ann.color = e.target.value; }));
  $('prop-color').addEventListener('change', () => { if (selectedId) pushHistory(); });

  $('prop-stroke').addEventListener('input', (e) => {
    $('prop-stroke-val').textContent = `${e.target.value}px`;
    updateSelectedProp((ann) => { ann.strokeWidth = Number(e.target.value); });
  });
  $('prop-stroke').addEventListener('change', () => { if (selectedId) pushHistory(); });

  $('prop-opacity').addEventListener('input', (e) => {
    $('prop-opacity-val').textContent = `${e.target.value}%`;
    updateSelectedProp((ann) => { ann.opacity = Number(e.target.value) / 100; });
  });
  $('prop-opacity').addEventListener('change', () => { if (selectedId) pushHistory(); });

  $('prop-dashed').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.dashed = e.target.checked; }, true));
  $('prop-fill-toggle').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.filled = e.target.checked; }, true));
  $('prop-fill-color').addEventListener('input', (e) => updateSelectedProp((ann) => { ann.fillColor = e.target.value; }));
  $('prop-fill-color').addEventListener('change', () => { if (selectedId) pushHistory(); });

  $('prop-font').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.fontFamily = e.target.value; }, true));
  $('prop-font-size').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.fontSize = Number(e.target.value); }, true));
  $('prop-bold').addEventListener('click', () => {
    const active = $('prop-bold').classList.toggle('active');
    updateSelectedProp((ann) => { ann.bold = active; }, true);
  });
  $('prop-text-bg').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.hasBg = e.target.checked; }, true));

  $('prop-blur-mode').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.blurMode = e.target.value; }, true));
  $('prop-blur-strength').addEventListener('input', (e) => updateSelectedProp((ann) => { ann.strength = Number(e.target.value); }));
  $('prop-blur-strength').addEventListener('change', () => { if (selectedId) pushHistory(); });
  $('prop-loupe-zoom').addEventListener('change', (e) => updateSelectedProp((ann) => { ann.loupeZoom = Number(e.target.value); }, true));

  // History & Selection Actions
  $('btn-undo').addEventListener('click', doUndo);
  $('btn-redo').addEventListener('click', doRedo);
  $('btn-layer-up').addEventListener('click', () => reorderSelected(1));
  $('btn-layer-down').addEventListener('click', () => reorderSelected(-1));
  $('btn-duplicate-selected').addEventListener('click', duplicateSelected);
  $('btn-delete-selected').addEventListener('click', () => {
    if (!selectedId) return;
    annotations = annotations.filter((a) => a.id !== selectedId);
    selectedId = null;
    pushHistory();
    render();
  });
  $('btn-clear-all').addEventListener('click', () => {
    if (annotations.length === 0) return;
    annotations = [];
    selectedId = null;
    stepCounter = 1;
    updateStepLabel();
    pushHistory();
    render();
    showToast('Cleared all annotations');
  });

  $('btn-step-reset').addEventListener('click', () => {
    stepCounter = 1;
    updateStepLabel();
  });

  // Crop controls
  $('btn-crop-apply').addEventListener('click', applyCrop);
  $('btn-crop-cancel').addEventListener('click', () => {
    cropRect = null;
    setTool('select');
  });

  // Zoom controls + Ctrl/Cmd Wheel Zoom
  $('btn-zoom-in').addEventListener('click', () => setZoom(zoom + 0.15));
  $('btn-zoom-out').addEventListener('click', () => setZoom(zoom - 0.15));
  $('btn-zoom-fit').addEventListener('click', fitToScreen);
  $('canvas-stage').addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    }
  }, { passive: false });

  // Transforms
  $('btn-rotate-ccw').addEventListener('click', () => rotate90(false));
  $('btn-rotate-cw').addEventListener('click', () => rotate90(true));
  $('btn-flip-h').addEventListener('click', () => flipImage(true));
  $('btn-flip-v').addEventListener('click', () => flipImage(false));

  $('btn-beautify').addEventListener('click', () => {
    beautifyEnabled = !beautifyEnabled;
    syncBeautifyUI();
    pushHistory();
    render();
  });
  $('btn-stamp-banner').addEventListener('click', () => {
    bannerEnabled = !bannerEnabled;
    $('btn-stamp-banner').classList.toggle('btn-primary', bannerEnabled);
    pushHistory();
    render();
  });

  // Resize Modal
  $('btn-resize-open').addEventListener('click', () => {
    if (baseCanvas.width === 0) return;
    $('resize-w').value = baseCanvas.width;
    $('resize-h').value = baseCanvas.height;
    $('resize-modal').classList.remove('hidden');
  });
  $('resize-w').addEventListener('input', () => {
    if ($('resize-lock').checked && baseCanvas.width > 0) {
      const ratio = baseCanvas.height / baseCanvas.width;
      $('resize-h').value = Math.max(16, Math.round(Number($('resize-w').value) * ratio));
    }
  });
  $('resize-h').addEventListener('input', () => {
    if ($('resize-lock').checked && baseCanvas.height > 0) {
      const ratio = baseCanvas.width / baseCanvas.height;
      $('resize-w').value = Math.max(16, Math.round(Number($('resize-h').value) * ratio));
    }
  });
  document.querySelectorAll('.resize-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.scale);
      $('resize-w').value = Math.max(16, Math.round(baseCanvas.width * s));
      $('resize-h').value = Math.max(16, Math.round(baseCanvas.height * s));
    });
  });
  $('btn-resize-cancel').addEventListener('click', () => $('resize-modal').classList.add('hidden'));
  $('btn-resize-apply').addEventListener('click', () => {
    const nw = Math.max(16, Math.min(12000, Number($('resize-w').value) || baseCanvas.width));
    const nh = Math.max(16, Math.min(12000, Number($('resize-h').value) || baseCanvas.height));
    const baked = bakeAnnotationsToCanvas();
    const resized = document.createElement('canvas');
    resized.width = nw;
    resized.height = nh;
    resized.getContext('2d').drawImage(baked, 0, 0, nw, nh);
    annotations = [];
    selectedId = null;
    setBaseFromCanvas(resized);
    $('resize-modal').classList.add('hidden');
    showToast(`Resized to ${nw} × ${nh} px`);
  });

  // Exports
  $('btn-copy').addEventListener('click', copyToClipboard);
  $('export-quality-preset').addEventListener('change', async (e) => {
    const key = e.target.value;
    const preset = IMAGE_QUALITY_PRESETS[key] || IMAGE_QUALITY_PRESETS.normal;
    const pct = Math.round(preset.quality * 100);
    if (settings) {
      settings.imageQualityPreset = key;
      settings.imageQuality = pct;
    }
    await saveSettings({ imageQualityPreset: key, imageQuality: pct });
    showToast(`Export quality: ${preset.label}`);
  });
  $('btn-dl-png').addEventListener('click', () => exportImage('png'));
  $('btn-dl-jpg').addEventListener('click', () => exportImage('jpg'));
  $('btn-dl-webp').addEventListener('click', () => exportImage('webp'));
  $('btn-dl-pdf').addEventListener('click', () => exportImage('pdf'));
  $('btn-save-as').addEventListener('click', () => {
    const fmt = settings?.imageFormat === 'jpeg' ? 'jpg' : (settings?.imageFormat || 'png');
    exportImage(fmt, { forceAsk: true });
  });
  $('btn-save-folder').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
  });
  $('btn-banner-reveal').addEventListener('click', async () => {
    if (lastExportInfo?.method === 'custom_folder') {
      chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
      return;
    }
    if (lastExportInfo?.downloadId) {
      const r = await revealSavedFile({ downloadId: lastExportInfo.downloadId, fallbackToDefault: true });
      if (r.missing) {
        showToast('File was moved or deleted — opened Downloads folder.');
      }
    }
  });
  $('btn-banner-copy-path').addEventListener('click', async () => {
    const p = lastExportInfo?.fullPath || lastExportInfo?.relativePath || '';
    if (p) {
      await navigator.clipboard.writeText(p);
      showToast('Saved path copied to clipboard');
    }
  });
  $('btn-banner-change-loc').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
  });
  $('btn-banner-close').addEventListener('click', () => {
    $('save-path-banner').classList.add('hidden');
  });
  $('btn-print').addEventListener('click', () => window.print());
  $('btn-save-lib').addEventListener('click', () => saveToLibrary(false));
  $('btn-open-lib').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('library/library.html');
  });

  // Local Image Opening & Stamp Insert
  $('btn-pick-file').addEventListener('click', () => $('file-open-input').click());
  $('btn-paste-now').addEventListener('click', readClipboardImage);

  $('file-open-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    captureMeta.title = file.name.replace(/\.[^.]+$/, '');
    $('doc-title').value = captureMeta.title;
    const url = URL.createObjectURL(file);
    loadFromImageUrl(url).then(() => URL.revokeObjectURL(url));
  });

  $('file-stamp-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) { setTool('select'); return; }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageEl(url);
      pendingStampDataUrl = await fileOrImgToDataUrl(img);
      imageCache.set(pendingStampDataUrl, img);
      showToast('Click anywhere on the canvas to place the image.');
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = '';
    }
  });

  // Drag & Drop local image onto editor
  const stage = $('canvas-stage');
  stage.addEventListener('dragover', (e) => e.preventDefault());
  stage.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      loadFromImageUrl(url).then(() => URL.revokeObjectURL(url));
    }
  });

  // Global Paste (Ctrl+V) — converts to Data URL & never triggers file picker
  window.addEventListener('paste', async (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        const url = URL.createObjectURL(blob);
        try {
          if (baseCanvas.width === 0) {
            await loadFromImageUrl(url);
          } else {
            const img = await loadImageEl(url);
            pendingStampDataUrl = await fileOrImgToDataUrl(img);
            imageCache.set(pendingStampDataUrl, img);
            setTool('image', { openPicker: false });
            showToast('Click canvas to place pasted image.');
          }
        } finally {
          URL.revokeObjectURL(url);
        }
        break;
      }
    }
  });

  // Keyboard Shortcuts & Arrow-Key Nudge
  window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();

    if (mod && k === 'z') {
      e.preventDefault();
      if (e.shiftKey) doRedo();
      else doUndo();
    } else if (mod && k === 'y') {
      e.preventDefault();
      doRedo();
    } else if (mod && k === 's') {
      e.preventDefault();
      saveToLibrary(false);
    } else if (mod && e.shiftKey && k === 'c') {
      e.preventDefault();
      copyToClipboard();
    } else if (mod && k === 'd' && selectedId) {
      e.preventDefault();
      duplicateSelected();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
      e.preventDefault();
      annotations = annotations.filter((a) => a.id !== selectedId);
      selectedId = null;
      pushHistory();
      render();
    } else if (selectedId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowRight' ? step : (e.key === 'ArrowLeft' ? -step : 0);
      const dy = e.key === 'ArrowDown' ? step : (e.key === 'ArrowUp' ? -step : 0);
      updateSelectedProp((ann) => {
        if (ann.points) ann.points = ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        else if (ann.x2 !== undefined) { ann.x += dx; ann.y += dy; ann.x2 += dx; ann.y2 += dy; }
        else { ann.x += dx; ann.y += dy; }
      }, true);
    } else if (e.key === 'Escape') {
      if (currentTool === 'crop') {
        cropRect = null;
        setTool('select');
      } else if (selectedId) {
        selectedId = null;
        render();
      }
    } else if (!mod && (e.key === '+' || e.key === '=')) {
      setZoom(zoom + 0.15);
    } else if (!mod && e.key === '-') {
      setZoom(zoom - 0.15);
    } else if (!mod && e.key === '0') {
      fitToScreen();
    } else if (!mod) {
      const map = {
        v: 'select', c: 'crop', p: 'pen', h: 'highlighter',
        a: 'arrow', l: 'line', r: 'rect', o: 'ellipse',
        t: 'text', n: 'step', b: 'blur', z: 'loupe', i: 'eyedropper'
      };
      if (map[k]) setTool(map[k], { openPicker: false });
    }
  });
}

// --- Initialization ---
async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);
  beautifyPreset = settings.beautifyPreset || 'ocean';
  beautifyPadding = settings.beautifyPadding ?? 48;
  beautifyRadius = settings.beautifyRadius ?? 14;
  beautifyFrame = settings.beautifyWindowFrame !== false;
  bannerEnabled = Boolean(settings.addTimestampUrl);
  $('export-quality-preset').value = settings.imageQualityPreset || 'normal';
  const locDesc = describeSaveLocation(settings);
  $('btn-save-folder').title = `Save Location: ${locDesc.detail} (click to view/change)`;
  $('btn-stamp-banner').classList.toggle('btn-primary', bannerEnabled);
  bindUI();
  syncBeautifyUI();

  const params = new URLSearchParams(location.search);
  const stagingId = params.get('staging');
  const captureId = params.get('id');
  const mode = params.get('mode');

  if (stagingId) {
    const payload = await takeStaging(stagingId);
    if (payload) {
      captureMeta.title = payload.title || 'Screenshot';
      captureMeta.url = payload.url || '';
      captureMeta.capturedAt = payload.capturedAt || Date.now();
      $('doc-title').value = captureMeta.title;

      if (payload.kind === 'fullpage-slices') {
        await stitchFullPage(payload);
      } else if (payload.kind === 'cropped-image') {
        await cropIncomingImage(payload);
      } else if (payload.dataUrl) {
        await loadFromImageUrl(payload.dataUrl);
      }

      if (settings.autoSaveToLibrary) {
        await saveToLibrary(true);
      }
      if (settings.autoCopyToClipboard) {
        copyToClipboard();
      }
      if (settings.autoDownloadScreenshot) {
        await exportImage(settings.imageFormat === 'jpeg' ? 'jpg' : (settings.imageFormat || 'png'), { isAuto: true });
      }
    } else {
      $('empty-dropzone').classList.remove('hidden');
      $('canvas-wrapper').classList.add('hidden');
    }
  } else if (captureId) {
    const item = await getCapture(captureId);
    if (item && item.blob) {
      captureMeta = {
        id: item.id,
        title: item.title,
        url: item.url,
        capturedAt: item.createdAt,
        starred: Boolean(item.starred),
        tags: Array.isArray(item.tags) ? item.tags : []
      };
      $('doc-title').value = item.title;
      const url = URL.createObjectURL(item.blob);
      await loadFromImageUrl(url);
      URL.revokeObjectURL(url);
    } else {
      $('empty-dropzone').classList.remove('hidden');
      $('canvas-wrapper').classList.add('hidden');
    }
  } else {
    $('empty-dropzone').classList.remove('hidden');
    $('canvas-wrapper').classList.add('hidden');
    if (mode === 'clipboard') {
      await readClipboardImage();
    }
  }
}

init();
