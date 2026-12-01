/**
 * Yasin Screenshot — Local Video Editor & Trimmer Controller
 * 100% client-side playback, timeline trimming, text/timestamp overlay baking,
 * frame snapshot extraction into Screenshot Editor, and local WebM/MP4 download.
 */
import { getSettings, applyTheme, formatDuration, formatBytes, buildFilename } from '../lib/settings.js';
import { getCapture, updateCaptureMeta, saveCapture, deleteCapture, putStaging } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);
const videoEl = $('video-player');

let settings = null;
let record = null;
let videoUrl = null;
let totalDuration = 0;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function updateTrimLabels() {
  const s = Number($('trim-start').value);
  const e = Number($('trim-end').value);
  $('trim-start-label').textContent = formatDuration(s);
  $('trim-end-label').textContent = formatDuration(e);
  $('trim-duration-label').textContent = formatDuration(Math.max(0, e - s));
}

function updateOverlayPreview() {
  const txt = $('overlay-text').value.trim();
  const prev = $('overlay-preview-text');
  if (!txt) {
    prev.classList.add('hidden');
    return;
  }
  prev.textContent = txt;
  prev.classList.toggle('top', $('overlay-pos').value === 'top');
  prev.classList.remove('hidden');
}

function pickMime(format) {
  const mp4 = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
  const webm = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const list = format === 'mp4' ? [...mp4, ...webm] : [...webm, ...mp4];
  for (const m of list) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return 'video/webm';
}

async function exportTrimmedClip() {
  if (!record || !videoUrl) return;
  const startSec = Number($('trim-start').value);
  const endSec = Number($('trim-end').value);
  if (endSec - startSec < 0.3) {
    showToast('Select a trim range of at least 0.5 seconds.');
    return;
  }

  const format = $('export-format').value || 'webm';
  const overlayText = $('overlay-text').value.trim();
  const overlayPos = $('overlay-pos').value;
  const addTs = $('chk-video-ts').checked;

  $('btn-export-trimmed').disabled = true;
  $('export-progress-wrap').classList.remove('hidden');

  try {
    const srcVid = document.createElement('video');
    srcVid.src = videoUrl;
    srcVid.muted = false;
    srcVid.playsInline = true;
    await new Promise((res) => { srcVid.onloadedmetadata = res; });

    const w = srcVid.videoWidth || 1280;
    const h = srcVid.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Capture audio cleanly via captureStream if available
    const outStream = canvas.captureStream(30);
    try {
      const vidStream = srcVid.captureStream ? srcVid.captureStream() : null;
      if (vidStream) {
        vidStream.getAudioTracks().forEach((t) => outStream.addTrack(t));
      }
    } catch {
      // Proceed with video-only if audio capture is restricted
    }

    const mimeType = pickMime(format);
    const rec = new MediaRecorder(outStream, { mimeType, videoBitsPerSecond: 6_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const donePromise = new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });

    srcVid.currentTime = startSec;
    await new Promise((res) => { srcVid.onseeked = res; });

    rec.start(250);
    await srcVid.play();

    let rafId = null;
    const renderLoop = () => {
      ctx.drawImage(srcVid, 0, 0, w, h);

      if (overlayText) {
        ctx.save();
        ctx.font = `bold ${Math.max(18, Math.round(h * 0.032))}px Inter, sans-serif`;
        const tw = ctx.measureText(overlayText).width;
        const padX = 18;
        const boxH = Math.max(36, Math.round(h * 0.06));
        const bx = (w - tw - padX * 2) / 2;
        const by = overlayPos === 'top' ? 24 : h - boxH - 24;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(bx, by, tw + padX * 2, boxH);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(overlayText, w / 2, by + boxH / 2);
        ctx.restore();
      }

      if (addTs) {
        ctx.save();
        const label = formatDuration(srcVid.currentTime - startSec);
        ctx.font = 'bold 16px monospace';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.fillRect(18, 18, 86, 30);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 61, 33);
        ctx.restore();
      }

      const pct = Math.min(100, Math.round(((srcVid.currentTime - startSec) / (endSec - startSec)) * 100));
      $('export-progress-fill').style.width = `${pct}%`;
      $('export-progress-text').textContent = `Processing locally… ${pct}%`;

      if (srcVid.currentTime >= endSec || srcVid.ended) {
        srcVid.pause();
        rec.stop();
        cancelAnimationFrame(rafId);
      } else {
        rafId = requestAnimationFrame(renderLoop);
      }
    };
    renderLoop();

    const outBlob = await donePromise;
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const title = ($('video-title').value.trim() || record.title) + ' (Trimmed)';
    const filename = buildFilename(settings?.filenameTemplate, ext, { title });

    // Also save trimmed clip into Local Library
    await saveCapture({
      type: 'video',
      title,
      url: 'Trimmed Local Video',
      createdAt: Date.now(),
      width: w,
      height: h,
      duration: Math.round(endSec - startSec),
      mimeType,
      blob: outBlob,
      thumbnailDataUrl: record.thumbnailDataUrl || ''
    });

    triggerDownload(outBlob, filename);
    showToast(`Exported & saved ${filename}!`);
  } catch (err) {
    showToast('Export failed: ' + (err.message || err));
  } finally {
    $('btn-export-trimmed').disabled = false;
    $('export-progress-wrap').classList.add('hidden');
  }
}

async function grabCurrentFrame() {
  if (!videoEl.videoWidth) return;
  const c = document.createElement('canvas');
  c.width = videoEl.videoWidth;
  c.height = videoEl.videoHeight;
  c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/png');
  const stagingId = await putStaging({
    kind: 'single-image',
    dataUrl,
    title: `${$('video-title').value.trim() || 'Video'} Frame`,
    url: 'Extracted Video Frame',
    capturedAt: Date.now()
  });
  chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?staging=${encodeURIComponent(stagingId)}`) });
  showToast('Frame opened in Screenshot Annotation Studio!');
}

async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);

  const id = new URLSearchParams(location.search).get('id');
  if (!id) {
    showToast('No video selected — opening Local Library.');
    setTimeout(() => { location.href = chrome.runtime.getURL('library/library.html'); }, 1200);
    return;
  }

  record = await getCapture(id);
  if (!record || !record.blob) {
    showToast('Video not found in local library.');
    return;
  }

  $('video-title').value = record.title || 'Screen Recording';
  videoUrl = URL.createObjectURL(record.blob);
  videoEl.src = videoUrl;

  videoEl.addEventListener('loadedmetadata', () => {
    totalDuration = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : (record.duration || 10);
    $('trim-start').max = String(totalDuration);
    $('trim-end').max = String(totalDuration);
    $('trim-start').value = '0';
    $('trim-end').value = String(totalDuration);
    $('video-meta').textContent = `${formatDuration(totalDuration)} • ${formatBytes(record.size || record.blob.size)}`;
    updateTrimLabels();
  });

  videoEl.addEventListener('timeupdate', () => {
    $('playhead-readout').textContent = `${formatDuration(videoEl.currentTime)} / ${formatDuration(totalDuration)}`;
  });

  // Title auto-save
  $('video-title').addEventListener('change', async () => {
    const title = $('video-title').value.trim() || 'Screen Recording';
    await updateCaptureMeta(record.id, { title });
    record.title = title;
    showToast('Title updated');
  });

  // Trim sliders
  $('trim-start').addEventListener('input', () => {
    if (Number($('trim-start').value) >= Number($('trim-end').value) - 0.5) {
      $('trim-start').value = String(Math.max(0, Number($('trim-end').value) - 0.5));
    }
    videoEl.currentTime = Number($('trim-start').value);
    updateTrimLabels();
  });
  $('trim-end').addEventListener('input', () => {
    if (Number($('trim-end').value) <= Number($('trim-start').value) + 0.5) {
      $('trim-end').value = String(Math.min(totalDuration, Number($('trim-start').value) + 0.5));
    }
    updateTrimLabels();
  });

  $('btn-play-trim').addEventListener('click', () => {
    const startSec = Number($('trim-start').value);
    const endSec = Number($('trim-end').value);
    videoEl.currentTime = startSec;
    videoEl.play();
    const stopCheck = () => {
      if (videoEl.currentTime >= endSec) {
        videoEl.pause();
        videoEl.removeEventListener('timeupdate', stopCheck);
      }
    };
    videoEl.addEventListener('timeupdate', stopCheck);
  });

  $('sel-speed').addEventListener('change', (e) => {
    videoEl.playbackRate = Number(e.target.value) || 1;
  });

  $('overlay-text').addEventListener('input', updateOverlayPreview);
  $('overlay-pos').addEventListener('change', updateOverlayPreview);

  $('btn-export-trimmed').addEventListener('click', exportTrimmedClip);
  $('btn-grab-frame').addEventListener('click', grabCurrentFrame);

  $('btn-dl-original').addEventListener('click', () => {
    const ext = (record.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
    const filename = buildFilename(settings?.filenameTemplate, ext, { title: $('video-title').value.trim() || record.title });
    triggerDownload(record.blob, filename);
    showToast(`Downloaded ${filename}`);
  });

  $('btn-open-library').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('library/library.html');
  });

  $('btn-delete').addEventListener('click', async () => {
    if (!confirm('Delete this recording permanently from your local library?')) return;
    await deleteCapture(record.id);
    location.href = chrome.runtime.getURL('library/library.html');
  });
}

init();
