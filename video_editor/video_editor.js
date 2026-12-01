/**
 * Yasin Screenshot v2.0 — Local Video Editor, Trimmer & Animated GIF Exporter
 * Fixes:
 * - Resolves Chrome MediaRecorder WebM Infinity duration cleanly.
 * - Eliminates trim-preview timeupdate listener leak.
 * - Applies playback speed & mute toggle during local export.
 * - Adds pure client-side Animated GIF export via lib/gif_export.js.
 * - Replaces native confirm() with custom modal dialog.
 */
import { getSettings, applyTheme, formatDuration, formatBytes, buildFilename, showConfirmDialog } from '../lib/settings.js';
import { getCapture, updateCaptureMeta, saveCapture, deleteCapture, putStaging } from '../lib/storage.js';
import { encodeGifBlob } from '../lib/gif_export.js';
import { saveFileToDestination, describeSaveLocation, revealSavedFile, openDownloadsFolder, ensureCustomFolderAccessIfSelected, verifyCustomFolderPermission } from '../lib/save_location.js';

const $ = (id) => document.getElementById(id);
const videoEl = $('video-player');

let settings = null;
let record = null;
let videoUrl = null;
let totalDuration = 0;
let activeTrimStopHandler = null;
let trimInitialized = false;

function seekVideo(vid, targetSec) {
  return new Promise((resolve) => {
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : totalDuration;
    const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.01), targetSec));
    if (Math.abs((vid.currentTime || 0) - clamped) < 0.005) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      vid.removeEventListener('seeked', done);
      vid.removeEventListener('error', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 1200);
    vid.addEventListener('seeked', done, { once: true });
    vid.addEventListener('error', done, { once: true });
    vid.currentTime = clamped;
  });
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

let lastSavedResult = null;

function updateSaveLocationDisplay(result = null) {
  const desc = describeSaveLocation(settings);
  $('ved-save-loc-pill').textContent = desc.detail;
  const savedPath = result?.fullPath || record?.lastSavedPath || '';
  if (savedPath) {
    $('ved-last-saved-path').textContent = savedPath;
    $('ved-last-saved-wrap').classList.remove('hidden');
    $('btn-ved-copy-path').classList.remove('hidden');
  }
  if (result) lastSavedResult = result;
}

async function saveVideoBlobSafely({ blob, filename, category, title, mimeType, forceAsk = false, isAuto = false }) {
  let res = await saveFileToDestination({
    blob,
    baseFilename: filename,
    category,
    settings,
    captureId: record?.id || null,
    title,
    mimeType,
    forceAsk,
    allowFallback: isAuto
  });
  if (res.needsPermission && !isAuto) {
    const ok = await showConfirmDialog({
      title: 'Folder Write Access Needed',
      message: `Allow Yasin Screenshot to save "${filename}" into your linked PC folder "${res.folderName || 'Custom Folder'}"?`,
      confirmText: 'Grant Access & Save'
    });
    if (ok) {
      await verifyCustomFolderPermission(true);
    }
    res = await saveFileToDestination({
      blob,
      baseFilename: filename,
      category,
      settings,
      captureId: record?.id || null,
      title,
      mimeType,
      forceAsk,
      allowFallback: true
    });
  }
  return res;
}

function updateVisualTimeline() {
  const dur = Math.max(0.1, totalDuration);
  const s = Number($('trim-start').value);
  const e = Number($('trim-end').value);
  const leftPct = Math.max(0, Math.min(100, (s / dur) * 100));
  const widthPct = Math.max(0, Math.min(100 - leftPct, ((e - s) / dur) * 100));
  $('timeline-selection').style.left = `${leftPct}%`;
  $('timeline-selection').style.width = `${widthPct}%`;

  const playPct = Math.max(0, Math.min(100, ((videoEl.currentTime || 0) / dur) * 100));
  $('timeline-playhead').style.left = `${playPct}%`;
}

function updateTrimLabels() {
  const s = Number($('trim-start').value);
  const e = Number($('trim-end').value);
  $('trim-start-label').textContent = formatDuration(s);
  $('trim-end-label').textContent = formatDuration(e);
  $('trim-duration-label').textContent = formatDuration(Math.max(0, e - s));
  updateVisualTimeline();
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

function pickMime(format, hasAudio = true) {
  const mp4Audio = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=h264,aac', 'video/mp4'];
  const mp4Video = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=h264', 'video/mp4'];
  const webmAudio = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const webmVideo = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mp4 = hasAudio ? mp4Audio : mp4Video;
  const webm = hasAudio ? webmAudio : webmVideo;
  const list = format === 'mp4' ? [...mp4, ...webm] : [...webm, ...mp4];
  for (const m of list) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return 'video/webm';
}

function drawVideoOverlays(ctx, w, h, elapsedSec, overlayText, overlayPos, addTs) {
  if (overlayText) {
    ctx.save();
    ctx.font = `bold ${Math.max(16, Math.round(h * 0.035))}px Inter, sans-serif`;
    const tw = ctx.measureText(overlayText).width;
    const padX = 16;
    const boxH = Math.max(32, Math.round(h * 0.065));
    const bx = (w - tw - padX * 2) / 2;
    const by = overlayPos === 'top' ? 20 : h - boxH - 20;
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
    const label = formatDuration(Math.max(0, elapsedSec));
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(14, 14, 78, 26);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 53, 27);
    ctx.restore();
  }
}

async function exportAnimatedGif(startSec, endSec, overlayText, overlayPos, addTs) {
  const fps = Math.max(4, Math.min(15, Number($('gif-fps').value) || 10));
  const maxW = Math.max(240, Math.min(960, Number($('gif-width').value) || 640));
  const speed = Number($('sel-speed').value) || 1;
  const clipDur = Math.max(0.3, (endSec - startSec) / speed);
  const frameCount = Math.min(180, Math.max(2, Math.round(clipDur * fps)));

  const srcVid = document.createElement('video');
  srcVid.src = videoUrl;
  srcVid.muted = true;
  srcVid.playsInline = true;
  await new Promise((res) => { srcVid.onloadedmetadata = res; });

  const natW = srcVid.videoWidth || 1280;
  const natH = srcVid.videoHeight || 720;
  const scale = Math.min(1, maxW / Math.max(1, natW));
  const w = Math.max(2, Math.round(natW * scale));
  const h = Math.max(2, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const t = startSec + (i / frameCount) * (endSec - startSec);
    await seekVideo(srcVid, Math.min(totalDuration - 0.02, Math.max(0, t)));

    ctx.drawImage(srcVid, 0, 0, w, h);
    drawVideoOverlays(ctx, w, h, t - startSec, overlayText, overlayPos, addTs);
    frames.push(ctx.getImageData(0, 0, w, h).data);

    const pct = Math.min(95, Math.round(((i + 1) / frameCount) * 90));
    $('export-progress-fill').style.width = `${pct}%`;
    $('export-progress-text').textContent = `Capturing GIF frames… ${i + 1}/${frameCount}`;
  }

  $('export-progress-fill').style.width = '96%';
  $('export-progress-text').textContent = 'Encoding GIF89a locally…';
  await new Promise((r) => setTimeout(r, 20));

  const delayCs = Math.max(4, Math.round(100 / fps));
  const gifBlob = encodeGifBlob(frames, w, h, delayCs);
  const title = ($('video-title').value.trim() || record.title) + ' (GIF)';
  const filename = buildFilename(settings?.filenameTemplate, 'gif', { title });

  const thumbUrl = canvas.toDataURL('image/jpeg', 0.78);
  const savedGif = await saveCapture({
    type: 'image',
    title,
    url: 'Exported Animated GIF',
    createdAt: Date.now(),
    width: w,
    height: h,
    mimeType: 'image/gif',
    blob: gifBlob,
    thumbnailDataUrl: thumbUrl
  });

  $('export-progress-fill').style.width = '100%';
  const dlRes = await saveVideoBlobSafely({
    blob: gifBlob,
    filename,
    category: 'gif',
    title,
    mimeType: 'image/gif'
  });
  if (dlRes.ok) {
    updateSaveLocationDisplay(dlRes);
    showToast(`Exported animated GIF: ${dlRes.fileName}`);
  }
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
  const muteExport = $('chk-mute-export').checked;
  const speed = Number($('sel-speed').value) || 1;

  if (settings?.saveMode === 'custom_folder') {
    await ensureCustomFolderAccessIfSelected(settings);
  }
  settings = await getSettings();
  if (settings?.saveMode === 'custom_folder') {
    await ensureCustomFolderAccessIfSelected(settings);
  }

  $('btn-export-trimmed').disabled = true;
  $('export-progress-wrap').classList.remove('hidden');
  $('export-progress-fill').style.width = '0%';

  let rafId = null;
  try {
    if (format === 'gif') {
      await exportAnimatedGif(startSec, endSec, overlayText, overlayPos, addTs);
      return;
    }

    const srcVid = document.createElement('video');
    srcVid.src = videoUrl;
    srcVid.muted = muteExport;
    srcVid.playbackRate = speed;
    srcVid.playsInline = true;
    await new Promise((res) => { srcVid.onloadedmetadata = res; });

    const w = srcVid.videoWidth || 1280;
    const h = srcVid.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const outStream = canvas.captureStream(30);
    if (!muteExport) {
      try {
        const vidStream = srcVid.captureStream ? srcVid.captureStream() : null;
        if (vidStream) {
          vidStream.getAudioTracks().forEach((t) => outStream.addTrack(t));
        }
      } catch {
        // Proceed video-only if audio capture is restricted
      }
    }

    const hasOutAudio = outStream.getAudioTracks().length > 0;
    const bestMime = pickMime(format, hasOutAudio);
    const recAttempts = [
      { mimeType: bestMime, videoBitsPerSecond: 6_000_000 },
      { mimeType: bestMime },
      { mimeType: 'video/webm' },
      {}
    ];
    let rec = null;
    let mimeType = bestMime;
    for (const opts of recAttempts) {
      try {
        rec = Object.keys(opts).length > 0 ? new MediaRecorder(outStream, opts) : new MediaRecorder(outStream);
        mimeType = rec.mimeType || opts.mimeType || bestMime || 'video/webm';
        break;
      } catch {}
    }
    if (!rec) throw new Error('Could not initialize MediaRecorder for export.');
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const donePromise = new Promise((resolve, reject) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      rec.onerror = (ev) => reject(ev?.error || new Error('MediaRecorder error during export.'));
    });

    await seekVideo(srcVid, startSec);

    rec.start(250);
    await srcVid.play();

    const renderLoop = () => {
      ctx.drawImage(srcVid, 0, 0, w, h);
      drawVideoOverlays(ctx, w, h, srcVid.currentTime - startSec, overlayText, overlayPos, addTs);

      const pct = Math.min(100, Math.round(((srcVid.currentTime - startSec) / Math.max(0.1, endSec - startSec)) * 100));
      $('export-progress-fill').style.width = `${pct}%`;
      $('export-progress-text').textContent = `Processing locally… ${pct}%`;

      if (srcVid.currentTime >= endSec || srcVid.ended) {
        srcVid.pause();
        if (rec.state !== 'inactive') rec.stop();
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

    const savedTrim = await saveCapture({
      type: 'video',
      title,
      url: 'Trimmed Local Video',
      createdAt: Date.now(),
      width: w,
      height: h,
      duration: Math.max(1, Math.round((endSec - startSec) / speed)),
      mimeType,
      blob: outBlob,
      thumbnailDataUrl: record.thumbnailDataUrl || ''
    });

    const dlRes = await saveVideoBlobSafely({
      blob: outBlob,
      filename,
      category: 'video',
      title,
      mimeType
    });
    if (dlRes.ok) {
      updateSaveLocationDisplay(dlRes);
      showToast(`Exported & saved ${dlRes.fileName}!`);
    }
  } catch (err) {
    if (rafId) cancelAnimationFrame(rafId);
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

function applyResolvedDuration(dur) {
  if (!Number.isFinite(dur) || dur <= 0) return;
  const prevTotal = totalDuration;
  totalDuration = dur;
  $('trim-start').max = String(totalDuration);
  $('trim-end').max = String(totalDuration);
  if (!trimInitialized || Number($('trim-end').value) > totalDuration || Math.abs(Number($('trim-end').value) - prevTotal) < 0.25) {
    $('trim-end').value = String(totalDuration);
    trimInitialized = true;
  }
  if (Number($('trim-start').value) >= Number($('trim-end').value)) {
    $('trim-start').value = '0';
  }
  $('video-meta').textContent = `${formatDuration(totalDuration)} • ${formatBytes(record.size || record.blob.size)}`;
  updateTrimLabels();
}

async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);

  const searchParams = new URLSearchParams(location.search);
  const id = searchParams.get('id');
  const shouldAutoSave = searchParams.get('autosave') === '1';
  if (!id) {
    showToast('No video selected — opening Local Library.');
    setTimeout(() => { location.href = chrome.runtime.getURL('library/library.html'); }, 1100);
    return;
  }

  record = await getCapture(id);
  if (!record || !record.blob) {
    showToast('Video not found in local library.');
    return;
  }

  updateSaveLocationDisplay();

  $('video-title').value = record.title || 'Screen Recording';
  videoUrl = URL.createObjectURL(record.blob);
  videoEl.src = videoUrl;

  videoEl.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      applyResolvedDuration(videoEl.duration);
    } else {
      // Workaround for Chrome MediaRecorder WebM Infinity duration header
      applyResolvedDuration(record.duration || 10);
      const fixInfinity = () => {
        videoEl.removeEventListener('timeupdate', fixInfinity);
        if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
          applyResolvedDuration(videoEl.duration);
        }
        videoEl.currentTime = 0;
      };
      videoEl.addEventListener('timeupdate', fixInfinity);
      videoEl.currentTime = 1e101;
    }
  });

  videoEl.addEventListener('durationchange', () => {
    if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      applyResolvedDuration(videoEl.duration);
    }
  });

  videoEl.addEventListener('timeupdate', () => {
    $('playhead-readout').textContent = `${formatDuration(videoEl.currentTime)} / ${formatDuration(totalDuration)}`;
    updateVisualTimeline();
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

  // Set In / Set Out & Frame Step
  const setInAtPlayhead = () => {
    const t = Math.min(Number($('trim-end').value) - 0.5, videoEl.currentTime);
    $('trim-start').value = String(Math.max(0, t));
    updateTrimLabels();
  };
  const setOutAtPlayhead = () => {
    const t = Math.max(Number($('trim-start').value) + 0.5, videoEl.currentTime);
    $('trim-end').value = String(Math.min(totalDuration, t));
    updateTrimLabels();
  };
  $('btn-set-in').addEventListener('click', setInAtPlayhead);
  $('btn-set-out').addEventListener('click', setOutAtPlayhead);
  $('btn-step-back').addEventListener('click', () => { videoEl.currentTime = Math.max(0, videoEl.currentTime - 0.5); });
  $('btn-step-fwd').addEventListener('click', () => { videoEl.currentTime = Math.min(totalDuration, videoEl.currentTime + 0.5); });

  $('btn-play-trim').addEventListener('click', () => {
    const startSec = Number($('trim-start').value);
    const endSec = Number($('trim-end').value);
    if (activeTrimStopHandler) {
      videoEl.removeEventListener('timeupdate', activeTrimStopHandler);
    }
    videoEl.currentTime = startSec;
    videoEl.play();
    activeTrimStopHandler = () => {
      if (videoEl.currentTime >= endSec) {
        videoEl.pause();
        videoEl.removeEventListener('timeupdate', activeTrimStopHandler);
        activeTrimStopHandler = null;
      }
    };
    videoEl.addEventListener('timeupdate', activeTrimStopHandler);
  });

  $('sel-speed').addEventListener('change', (e) => {
    videoEl.playbackRate = Number(e.target.value) || 1;
  });

  $('export-format').addEventListener('change', (e) => {
    $('gif-options').classList.toggle('hidden', e.target.value !== 'gif');
  });

  $('overlay-text').addEventListener('input', updateOverlayPreview);
  $('overlay-pos').addEventListener('change', updateOverlayPreview);

  $('btn-export-trimmed').addEventListener('click', exportTrimmedClip);
  $('btn-grab-frame').addEventListener('click', grabCurrentFrame);

  $('btn-dl-original').addEventListener('click', async () => {
    if (settings?.saveMode === 'custom_folder') {
      await ensureCustomFolderAccessIfSelected(settings);
    }
    settings = await getSettings();
    const ext = (record.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
    const title = $('video-title').value.trim() || record.title;
    const filename = buildFilename(settings?.filenameTemplate, ext, { title });
    const res = await saveVideoBlobSafely({
      blob: record.blob,
      filename,
      category: 'video',
      title,
      mimeType: record.mimeType || ''
    });
    if (res.ok) {
      record.lastSavedPath = res.fullPath;
      record.lastDownloadId = res.downloadId;
      updateSaveLocationDisplay(res);
      showToast(`Saved ${res.fileName}`);
    }
  });

  $('btn-save-as-original').addEventListener('click', async () => {
    settings = await getSettings();
    const ext = (record.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
    const title = $('video-title').value.trim() || record.title;
    const filename = buildFilename(settings?.filenameTemplate, ext, { title });
    const res = await saveVideoBlobSafely({
      blob: record.blob,
      filename,
      category: 'video',
      title,
      mimeType: record.mimeType || '',
      forceAsk: true
    });
    if (res.ok) {
      record.lastSavedPath = res.fullPath;
      record.lastDownloadId = res.downloadId;
      updateSaveLocationDisplay(res);
      showToast(`Saved ${res.fileName}`);
    }
  });

  $('btn-ved-show-folder').addEventListener('click', async () => {
    settings = await getSettings();
    if ((lastSavedResult?.method || record?.lastSaveMethod || settings?.saveMode) === 'custom_folder') {
      chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
      return;
    }
    const dlId = lastSavedResult?.downloadId || record?.lastDownloadId;
    if (dlId) {
      const r = await revealSavedFile({ downloadId: dlId, fallbackToDefault: true });
      if (r.missing) showToast('Original file moved/removed — opened Downloads folder.');
    } else {
      await openDownloadsFolder();
    }
  });

  $('btn-ved-copy-path').addEventListener('click', async () => {
    const p = $('ved-last-saved-path').textContent.trim();
    if (p) {
      await navigator.clipboard.writeText(p);
      showToast('Path copied to clipboard');
    }
  });

  $('btn-ved-change-loc').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
  });

  $('btn-open-library').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('library/library.html');
  });

  $('btn-delete').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Delete Recording',
      message: 'Permanently delete this recording from your local browser library?',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    await deleteCapture(record.id);
    location.href = chrome.runtime.getURL('library/library.html');
  });

  $('timeline-track').addEventListener('pointerdown', (e) => {
    if (totalDuration <= 0) return;
    const rect = $('timeline-track').getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    videoEl.currentTime = ratio * totalDuration;
    updateVisualTimeline();
  });

  window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space') {
      e.preventDefault();
      if (videoEl.paused) videoEl.play().catch(() => {});
      else videoEl.pause();
    } else if (k === 'i') setInAtPlayhead();
    else if (k === 'o') setOutAtPlayhead();
    else if (e.key === 'ArrowLeft') { e.preventDefault(); videoEl.currentTime = Math.max(0, videoEl.currentTime - 0.5); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); videoEl.currentTime = Math.min(totalDuration, videoEl.currentTime + 0.5); }
  });

  window.addEventListener('beforeunload', () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
  });

  if (shouldAutoSave) {
    history.replaceState(null, '', `?id=${encodeURIComponent(id)}`);
    if (settings?.autoDownloadRecording !== false) {
      const ext = (record.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      const title = record.title || 'Screen Recording';
      const filename = buildFilename(settings?.filenameTemplate, ext, { title });
      const res = await saveVideoBlobSafely({
        blob: record.blob,
        filename,
        category: 'video',
        title,
        mimeType: record.mimeType || '',
        isAuto: true
      });
      if (res.ok) {
        record.lastSavedPath = res.fullPath;
        record.lastDownloadId = res.downloadId;
        updateSaveLocationDisplay(res);
        showToast(`Saved recording to: ${res.fullPath || res.fileName}`);
      }
    }
  }
}

init();
