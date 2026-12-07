/**
 * Yasin Screenshot v2.1 — Manifest V3 Background Service Worker
 * 100% Local & Free Screen Capture and Seamless Zero-Tab Screen Recording Coordinator.
 *
 * v2.1 Zero-Tab Architecture:
 * - Uses Chrome's Offscreen Document API + tabCapture + desktopCapture so recording
 *   NEVER opens a separate recorder tab/window (matching Loom / Awesome Screenshot / Screenity).
 * - Desktop & App Window screenshots also capture silently via desktopCapture + Offscreen,
 *   opening straight in the Annotation Studio.
 * - Custom Area video recording lets the user draw the exact region on the live page first.
 * - Floating Recording HUD stays synced across tabs via chrome.tabs.onActivated.
 */
import { getSettings, buildFilename, IMAGE_QUALITY_PRESETS } from '../lib/settings.js';
import { putStaging, saveCapture, pruneOldStaging } from '../lib/storage.js';
import { saveFileToDestination, revealSavedFile, openDownloadsFolder, listSavedDiskFiles } from '../lib/save_location.js';

const DEFAULT_RECORDING_STATE = {
  active: false,
  paused: false,
  muted: false,
  startedAt: 0,
  pausedAt: 0,
  pausedAccumMs: 0,
  engine: 'offscreen', // 'offscreen' | 'tab'
  recorderTabId: null,
  targetTabId: null,
  mode: 'desktop',
  showLiveToolbar: true
};

let memoryRecordingState = { ...DEFAULT_RECORDING_STATE };
let pendingAreaRecordConfig = null;
let lastCaptureVisibleAt = 0;
let contextMenuLock = Promise.resolve();
let offscreenCreatePromise = null;
const activeFullPageTabs = new Set();

// --- Persistent Session State (Survives MV3 Service Worker Sleep) ---
async function getRecordingState() {
  try {
    if (chrome.storage && chrome.storage.session) {
      const res = await chrome.storage.session.get('yasinRecordingState');
      if (res && res.yasinRecordingState) {
        memoryRecordingState = { ...DEFAULT_RECORDING_STATE, ...res.yasinRecordingState };
      }
    }
  } catch {
    // Fallback to memoryRecordingState
  }

  if (memoryRecordingState.active) {
    if (memoryRecordingState.engine === 'tab' && memoryRecordingState.recorderTabId) {
      try {
        await chrome.tabs.get(memoryRecordingState.recorderTabId);
      } catch {
        await setRecordingState({ ...DEFAULT_RECORDING_STATE });
      }
    } else if (memoryRecordingState.engine === 'offscreen') {
      const hasDoc = await hasOffscreenDocument();
      if (!hasDoc) {
        await setRecordingState({ ...DEFAULT_RECORDING_STATE });
      }
    }
  }
  return memoryRecordingState;
}

async function setRecordingState(patch) {
  memoryRecordingState = { ...memoryRecordingState, ...patch };
  try {
    if (chrome.storage && chrome.storage.session) {
      await chrome.storage.session.set({ yasinRecordingState: memoryRecordingState });
    }
  } catch {
    // Ignore storage.session error
  }
  updateRecordingBadge(memoryRecordingState.active, memoryRecordingState.paused);
  return memoryRecordingState;
}

// --- Offscreen Document Lifecycle ---
async function hasOffscreenDocument() {
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL('offscreen/offscreen.html')]
    });
    return contexts.length > 0;
  }
  return false;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  if (offscreenCreatePromise) {
    await offscreenCreatePromise;
    return;
  }
  offscreenCreatePromise = chrome.offscreen.createDocument({
    url: 'offscreen/offscreen.html',
    reasons: ['USER_MEDIA', 'DISPLAY_MEDIA', 'AUDIO_PLAYBACK'],
    justification: 'Seamless local screen, tab, and webcam recording without opening extra browser tabs.'
  });
  try {
    await offscreenCreatePromise;
  } finally {
    offscreenCreatePromise = null;
  }
}

async function closeOffscreenDocument() {
  try {
    if (await hasOffscreenDocument()) {
      await chrome.offscreen.closeDocument();
    }
  } catch {
    // Ignore close race
  }
}

// --- Context Menus Setup (Serialized Mutex) ---
function setupContextMenus() {
  contextMenuLock = contextMenuLock
    .then(async () => {
      await chrome.contextMenus.removeAll();
      const settings = await getSettings();
      if (!settings.showContextMenus) return;

      const items = [
        { id: 'yasin-root', title: 'Yasin Screenshot', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-visible', parentId: 'yasin-root', title: 'Capture Visible Part', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-fullpage', parentId: 'yasin-root', title: 'Capture Full Page (Scrolling)', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-area', parentId: 'yasin-root', title: 'Capture Selected Area', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-delay', parentId: 'yasin-root', title: `Capture After Delay (${settings.delaySeconds || 3}s)`, contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-sep-1', parentId: 'yasin-root', type: 'separator', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-record', parentId: 'yasin-root', title: 'Record Screen (Zero-Tab)', contexts: ['page', 'selection', 'image', 'link'] },
        { id: 'yasin-library', parentId: 'yasin-root', title: 'Open Local Library', contexts: ['page', 'selection', 'image', 'link'] }
      ];

      for (const item of items) {
        await new Promise((resolve) => {
          chrome.contextMenus.create(item, () => {
            void chrome.runtime.lastError;
            resolve();
          });
        });
      }
    })
    .catch((err) => {
      console.warn('[Yasin Screenshot] Context menu setup error:', err);
    });
  return contextMenuLock;
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
  pruneOldStaging();
  updateRecordingBadge(false);
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
  pruneOldStaging();
  updateRecordingBadge(false);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.yasinSettings) {
    setupContextMenus();
  }
});

// --- Helpers ---
function isRestrictedUrl(url = '') {
  return (
    !url ||
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('view-source:') ||
    url.startsWith('https://chrome.google.com/webstore') ||
    url.startsWith('https://chromewebstore.google.com')
  );
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { action: 'PING' });
    return true;
  } catch {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['content/content.css']
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/content.js']
    });
    return true;
  }
}

const notificationDownloadMap = new Map();

chrome.notifications.onClicked.addListener((notifId) => {
  const dlId = notificationDownloadMap.get(notifId);
  if (dlId) {
    notificationDownloadMap.delete(notifId);
    revealSavedFile({ downloadId: dlId, fallbackToDefault: true });
  }
});

function notifyUser(title, message, meta = null) {
  try {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message
    }, (notifId) => {
      if (notifId && meta?.downloadId) {
        notificationDownloadMap.set(notifId, meta.downloadId);
        if (notificationDownloadMap.size > 40) {
          const oldest = notificationDownloadMap.keys().next().value;
          notificationDownloadMap.delete(oldest);
        }
      }
    });
  } catch {
  }
}

async function openEditorWithStaging(stagingId, extraParams = '') {
  const url = chrome.runtime.getURL(`editor/editor.html?staging=${encodeURIComponent(stagingId)}${extraParams}`);
  await chrome.tabs.create({ url });
}

function chooseDesktopMediaAsync(sources, tab) {
  return new Promise((resolve) => {
    try {
      chrome.desktopCapture.chooseDesktopMedia(sources, tab, (streamId, options) => {
        const error = chrome.runtime.lastError ? chrome.runtime.lastError.message : '';
        resolve({ streamId: streamId || '', options: options || {}, error });
      });
    } catch (e) {
      resolve({ streamId: '', options: {}, error: e?.message || String(e) });
    }
  });
}

function waitForExtensionTabReady(tabId) {
  const extPrefix = chrome.runtime.getURL('');
  return new Promise((resolve) => {
    let settled = false;
    const finish = (tab) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      resolve(tab || null);
    };
    const onUpdated = (updatedId, _info, tab) => {
      if (updatedId === tabId && tab?.status === 'complete' && tab.url && tab.url.startsWith(extPrefix)) {
        finish(tab);
      }
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    const timer = setTimeout(async () => {
      try {
        const t = await chrome.tabs.get(tabId);
        finish(t);
      } catch {
        finish(null);
      }
    }, 2500);
    chrome.tabs.get(tabId).then((t) => {
      if (t && t.status === 'complete' && t.url && t.url.startsWith(extPrefix)) {
        finish(t);
      }
    }).catch(() => finish(null));
  });
}

async function injectHudOnTab(tabId, state) {
  if (!tabId) return;
  try {
    const t = await chrome.tabs.get(tabId);
    if (!t || isRestrictedUrl(t.url)) return;
    await ensureContentScript(tabId);
    await chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_LIVE_RECORD_TOOLBAR',
      config: {
        startedAt: state.startedAt,
        paused: state.paused,
        muted: state.muted,
        pausedAt: state.pausedAt || 0,
        pausedAccumMs: state.pausedAccumMs || 0,
        showDrawTools: state.showLiveToolbar !== false
      }
    });
  } catch {
    // Restricted or unloaded tab
  }
}

async function removeHudFromAllTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (t.id && !isRestrictedUrl(t.url)) {
        chrome.tabs.sendMessage(t.id, { action: 'HIDE_LIVE_RECORD_TOOLBAR' }).catch(() => {});
      }
    }
  } catch {
    // Ignore
  }
}

async function broadcastHudState(state) {
  try {
    const tabs = await chrome.tabs.query({ active: true });
    for (const t of tabs) {
      if (t.id && !isRestrictedUrl(t.url)) {
        chrome.tabs.sendMessage(t.id, {
          action: 'UPDATE_LIVE_HUD_STATE',
          state: {
            paused: state.paused,
            muted: state.muted,
            startedAt: state.startedAt,
            pausedAt: state.pausedAt || 0,
            pausedAccumMs: state.pausedAccumMs || 0
          }
        }).catch(() => {});
      }
    }
  } catch {
    // Ignore
  }
}

// Keep HUD synced when user switches tabs during active offscreen recording
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const state = await getRecordingState();
  if (!state.active) return;
  if (state.engine === 'offscreen') {
    await injectHudOnTab(tabId, state);
  } else if (state.engine === 'tab' && state.showLiveToolbar !== false && tabId !== state.recorderTabId) {
    await injectHudOnTab(tabId, state);
  }
});

/**
 * Rate-limit-safe wrapper around chrome.tabs.captureVisibleTab.
 */
async function safeCaptureVisibleTab(windowId, options = { format: 'png' }) {
  const minInterval = 540;
  for (let attempt = 0; attempt < 4; attempt++) {
    const elapsed = Date.now() - lastCaptureVisibleAt;
    if (elapsed < minInterval) {
      await new Promise((r) => setTimeout(r, minInterval - elapsed));
    }
    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, options);
      lastCaptureVisibleAt = Date.now();
      return dataUrl;
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (msg.includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND') && attempt < 3) {
        await new Promise((r) => setTimeout(r, 650 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to capture tab after retries');
}

function clampCanvasScale(srcW, srcH, desiredScale) {
  const MAX_DIM = 16000;
  const MAX_AREA = 120000000;
  let scale = Math.max(0.25, Number(desiredScale) || 1);
  if (srcW * scale > MAX_DIM) scale = MAX_DIM / srcW;
  if (srcH * scale > MAX_DIM) scale = Math.min(scale, MAX_DIM / srcH);
  if (srcW * srcH * scale * scale > MAX_AREA) {
    scale = Math.min(scale, Math.sqrt(MAX_AREA / (srcW * srcH)));
  }
  return Math.max(0.1, scale);
}

async function convertDataUrlForQuickSave(dataUrl, format = 'png', quality = 92, qualityPreset = 'normal') {
  const resp = await fetch(dataUrl);
  const srcBlob = await resp.blob();
  const ext = format === 'jpeg' ? 'jpg' : (format === 'webp' ? 'webp' : 'png');
  const mime = format === 'jpeg' ? 'image/jpeg' : (format === 'webp' ? 'image/webp' : 'image/png');
  const preset = IMAGE_QUALITY_PRESETS[qualityPreset] || IMAGE_QUALITY_PRESETS.normal;
  const desiredScale = preset.scale || 1;
  const effQuality = qualityPreset === 'normal'
    ? Math.min(1, Math.max(0.5, quality / 100))
    : Math.min(1, Math.max(0.5, preset.quality));

  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    return { blob: srcBlob, dataUrl, ext: 'png', mime: 'image/png', width: 0, height: 0 };
  }

  const bmp = await createImageBitmap(srcBlob);
  try {
    if (mime === 'image/png' && desiredScale === 1) {
      return { blob: srcBlob, dataUrl, ext: 'png', mime: 'image/png', width: bmp.width, height: bmp.height };
    }

    const effScale = clampCanvasScale(bmp.width, bmp.height, desiredScale);
    const targetW = Math.max(1, Math.round(bmp.width * effScale));
    const targetH = Math.max(1, Math.round(bmp.height * effScale));
    const canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(bmp, 0, 0, targetW, targetH);
    const outBlob = await canvas.convertToBlob({ type: mime, quality: effQuality });

    const buf = await outBlob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    const outDataUrl = `data:${mime};base64,${btoa(bin)}`;
    return { blob: outBlob, dataUrl: outDataUrl, ext, mime, width: targetW, height: targetH };
  } finally {
    bmp.close();
  }
}

// --- Capture Modes ---
async function captureVisiblePart(tab, opts = {}) {
  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Chrome restricts capturing internal browser pages. Use "Entire Screen & App Window" instead.');
    return { ok: false, error: 'Restricted browser page' };
  }

  if (opts.fromPopup) {
    await new Promise((r) => setTimeout(r, 120));
  }

  const settings = await getSettings();
  const dataUrl = await safeCaptureVisibleTab(tab.windowId, { format: 'png' });

  if (opts.quickDownload || (settings.skipAnnotating && !opts.forceEditor)) {
    const converted = await convertDataUrlForQuickSave(dataUrl, settings.imageFormat, settings.imageQuality, settings.imageQualityPreset);
    const filename = buildFilename(settings.filenameTemplate, converted.ext, {
      title: tab.title,
      url: tab.url
    });

    const savedDest = await saveFileToDestination({
      blob: converted.blob,
      dataUrl: converted.dataUrl,
      baseFilename: filename,
      category: 'image',
      settings,
      title: tab.title || filename,
      mimeType: converted.mime,
      allowFallback: true
    });

    if (settings.autoSaveToLibrary && converted.blob) {
      await saveCapture({
        type: 'image',
        title: tab.title || 'Visible Page Capture',
        url: tab.url || '',
        createdAt: Date.now(),
        width: converted.width,
        height: converted.height,
        mimeType: converted.mime,
        blob: converted.blob,
        lastSavedPath: savedDest.fullPath || '',
        lastDownloadId: savedDest.downloadId ?? null,
        lastSaveMethod: savedDest.method || '',
        lastSavedAt: Date.now()
      });
    }

    if (savedDest.ok) {
      const note = savedDest.fellBackToDownloads
        ? `Saved to Downloads: ${savedDest.fullPath || savedDest.relativePath} (Background quick-save cannot write to Custom PC Folder; use Editor/Library for Custom Folder)`
        : `Saved to: ${savedDest.fullPath || savedDest.relativePath}`;
      notifyUser('Screenshot Saved', note, { downloadId: savedDest.downloadId });
    }
    return { ok: true, downloaded: savedDest.ok, filename: savedDest.fullPath || filename, downloadId: savedDest.downloadId };
  }

  const stagingId = await putStaging({
    kind: 'single-image',
    dataUrl,
    title: tab.title || 'Visible Page Capture',
    url: tab.url || '',
    capturedAt: Date.now()
  });

  await openEditorWithStaging(stagingId);
  return { ok: true, stagingId };
}

async function captureAfterDelay(tab, delaySec) {
  const settings = await getSettings();
  const seconds = Number(delaySec) > 0 ? Number(delaySec) : (settings.delaySeconds || 3);

  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Cannot run countdown on internal Chrome pages. Use Screen / App Window after delay instead.');
    return { ok: false, error: 'Restricted browser page' };
  }

  await ensureContentScript(tab.id);
  const res = await chrome.tabs.sendMessage(tab.id, {
    action: 'START_COUNTDOWN',
    seconds,
    label: 'Capturing screenshot in'
  });

  if (res && res.cancelled) {
    return { ok: false, cancelled: true };
  }

  await new Promise((r) => setTimeout(r, 140));
  return captureVisiblePart(tab);
}

async function startAreaSelection(tab) {
  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Cannot select area on restricted Chrome pages. Use Entire Screen & App Window instead.');
    return { ok: false, error: 'Restricted browser page' };
  }
  await ensureContentScript(tab.id);
  await chrome.tabs.sendMessage(tab.id, { action: 'START_AREA_SELECT' });
  return { ok: true };
}

async function captureFullPage(tab, opts = {}) {
  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Full-page scrolling capture cannot run on internal Chrome pages.');
    return { ok: false, error: 'Restricted browser page' };
  }

  if (activeFullPageTabs.has(tab.id)) {
    return { ok: false, error: 'Full-page capture already in progress on this tab' };
  }
  activeFullPageTabs.add(tab.id);

  const cropArea = opts.cropArea || null;
  const mode = opts.mode || 'edit';
  const slices = [];
  let metrics = null;
  let totalWidth = 0;
  let totalHeight = 0;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let containerRect = null;
  let dpr = 1;
  let cancelled = false;

  try {
    await new Promise((r) => setTimeout(r, 120));
    const settings = await getSettings();
    await ensureContentScript(tab.id);

    metrics = await chrome.tabs.sendMessage(tab.id, {
      action: 'FULLPAGE_INIT',
      hideFixed: settings.hideFixedElements !== false
    });

    if (!metrics || !metrics.ok) {
      return { ok: false, error: 'Failed to inspect page dimensions' };
    }

    totalWidth = metrics.totalWidth;
    totalHeight = metrics.totalHeight;
    viewportWidth = metrics.viewportWidth;
    viewportHeight = metrics.viewportHeight;
    containerRect = metrics.containerRect || null;
    dpr = metrics.dpr || 1;

    const maxSlices = 60;
    const viewHForSlice = containerRect ? Math.max(100, Math.floor(containerRect.height)) : Math.max(100, viewportHeight);
    const stepY = viewHForSlice;
    const startY = cropArea ? Math.max(0, Math.floor(cropArea.y)) : 0;
    let endY = cropArea ? Math.min(totalHeight, Math.ceil(cropArea.y + cropArea.h)) : totalHeight;
    let y = startY;
    let index = 0;
    let prevActualY = -1;

    try {
      while (y < endY && index < maxSlices) {
        const targetY = Math.min(y, Math.max(0, totalHeight - viewHForSlice));
        const span = Math.max(1, endY - startY);
        const pct = Math.min(99, Math.round(((index + 1) * stepY / span) * 100));

        const scrollRes = await chrome.tabs.sendMessage(tab.id, {
          action: 'FULLPAGE_SCROLL',
          y: targetY,
          hideFixedNow: (index > 0 || startY > 0) && settings.hideFixedElements !== false,
          progress: pct
        });

        if (scrollRes && scrollRes.cancelled) {
          cancelled = true;
          break;
        }

        if (scrollRes && typeof scrollRes.totalHeight === 'number' && scrollRes.totalHeight > totalHeight) {
          totalHeight = Math.min(60000, scrollRes.totalHeight);
          if (!cropArea) {
            endY = totalHeight;
          } else {
            endY = Math.min(totalHeight, Math.ceil(cropArea.y + cropArea.h));
          }
        }

        const preset = IMAGE_QUALITY_PRESETS[settings.imageQualityPreset || 'normal'] || IMAGE_QUALITY_PRESETS.normal;
        const waitMs = index === 0 && startY === 0
          ? 140
          : Math.max(460, Number(settings.scrollDelayMs) || 420, preset.scrollDelayMs || 480);
        await new Promise((r) => setTimeout(r, waitMs));

        const [curActive] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
        if (!curActive || curActive.id !== tab.id) {
          cancelled = true;
          break;
        }

        await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: true });
        await new Promise((r) => setTimeout(r, 30));

        const dataUrl = await safeCaptureVisibleTab(tab.windowId, { format: 'png' });

        await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: false });

        const actualY = scrollRes ? scrollRes.actualY : targetY;
        if (index > 0 && actualY === prevActualY) {
          break;
        }
        prevActualY = actualY;
        slices.push({ dataUrl, y: actualY });

        if (actualY + viewHForSlice >= endY - 1) {
          break;
        }
        y += stepY;
        index++;
      }
    } finally {
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_CLEANUP' });
      } catch {
      }
    }
  } finally {
    activeFullPageTabs.delete(tab.id);
  }

  if (cancelled || slices.length === 0) {
    return { ok: false, cancelled: true };
  }

  if (cropArea && (mode === 'copy' || mode === 'download')) {
    return {
      ok: true,
      slices,
      totalWidth,
      totalHeight,
      viewportWidth,
      viewportHeight,
      containerRect,
      dpr,
      cropArea
    };
  }

  const stagingId = await putStaging({
    kind: 'fullpage-slices',
    slices,
    totalWidth,
    totalHeight,
    viewportWidth,
    viewportHeight,
    containerRect,
    cropArea,
    dpr,
    title: tab.title || (cropArea ? 'Selected Area Capture' : 'Full Page Capture'),
    url: tab.url || '',
    capturedAt: Date.now()
  });

  await openEditorWithStaging(stagingId);
  return { ok: true, stagingId, sliceCount: slices.length };
}

async function startDesktopViaRecorderTab(config = {}, activeTab = null, isScreenshot = false, sourcesOverride = null) {
  const studio = await openRecorderStudio({
    ...config,
    mode: isScreenshot ? 'desktop-screenshot' : (config.mode || 'desktop'),
    sourceTabId: activeTab?.id,
    autoFocusBack: isScreenshot ? 0 : 1
  });
  const recorderTab = studio?.tabId ? await waitForExtensionTabReady(studio.tabId) : null;
  if (!recorderTab) {
    return studio;
  }

  const sources = Array.isArray(sourcesOverride) && sourcesOverride.length
    ? sourcesOverride
    : (isScreenshot
      ? ['screen', 'window']
      : (config.systemAudio !== false ? ['screen', 'window', 'tab', 'audio'] : ['screen', 'window', 'tab']));
  const pick = await chooseDesktopMediaAsync(sources, recorderTab);

  if (pick.streamId) {
    await chrome.tabs.sendMessage(recorderTab.id, {
      action: isScreenshot ? 'CAPTURE_DESKTOP_FRAME_WITH_STREAM_ID' : 'START_WITH_STREAM_ID',
      streamId: pick.streamId,
      canRequestAudioTrack: pick.options?.canRequestAudioTrack !== false
    }).catch(() => {});
    return { ok: true, tabId: recorderTab.id };
  }

  if (!pick.error) {
    try {
      await chrome.tabs.remove(recorderTab.id);
    } catch {}
    if (activeTab?.id) {
      try {
        await chrome.tabs.update(activeTab.id, { active: true });
      } catch {}
    }
    return { ok: false, cancelled: true };
  }

  return { ok: true, tabId: recorderTab.id };
}

async function captureDesktopScreenshotSeamless(delaySec = 0, tab = null) {
  const activeTab = tab || (await getActiveTab());
  return startDesktopViaRecorderTab({ delay: delaySec }, activeTab, true);
}

async function runTabCountdown(tab, seconds) {
  if (!seconds || seconds <= 0 || !tab || isRestrictedUrl(tab.url)) {
    return { ok: true, cancelled: false };
  }
  try {
    await ensureContentScript(tab.id);
    const cd = await chrome.tabs.sendMessage(tab.id, {
      action: 'START_COUNTDOWN',
      seconds,
      label: 'Recording starts in'
    });
    if (cd && cd.cancelled) {
      return { ok: false, cancelled: true };
    }
    await new Promise((r) => setTimeout(r, 120));
  } catch {}
  return { ok: true, cancelled: false };
}

async function startSeamlessRecording(config = {}, activeTab = null) {
  const current = await getRecordingState();
  if (current.active) {
    notifyUser('Yasin Screenshot', 'A recording is already in progress. Stop it before starting a new one.');
    return { ok: false, error: 'Recording already active' };
  }

  const tab = activeTab || (await getActiveTab());
  const settings = await getSettings();
  const mode = config.mode || settings.recordMode || 'desktop';
  const tabScope = config.tabScope || settings.recordTabScope || 'tab-only';
  const quality = config.quality || settings.recordQuality || '1080p';
  const fps = Number(config.fps || settings.recordFps || 30);
  const format = config.format || settings.recordFormat || 'webm';
  const mic = config.mic !== undefined ? Boolean(config.mic) : settings.recordMic !== false;
  const systemAudio = config.systemAudio !== undefined ? Boolean(config.systemAudio) : settings.recordSystemAudio !== false;
  const webcam = config.webcam !== undefined ? Boolean(config.webcam) : Boolean(settings.recordWebcam);
  const countdown = config.countdown !== undefined ? Number(config.countdown) : Number(settings.recordCountdown ?? 3);
  const liveToolbar = config.liveToolbar !== undefined ? Boolean(config.liveToolbar) : settings.showLiveToolbar !== false;

  const resolvedConfig = { mode, tabScope, quality, fps, format, mic, systemAudio, webcam, countdown, liveToolbar };

  if (mode === 'area' && !config.areaCrop) {
    if (!tab || isRestrictedUrl(tab.url)) {
      notifyUser('Yasin Screenshot', 'Custom Area recording requires a normal webpage. Switching to Desktop recorder.');
      return startDesktopViaRecorderTab({ ...resolvedConfig, mode: 'desktop' }, tab, false);
    }
    pendingAreaRecordConfig = resolvedConfig;
    await ensureContentScript(tab.id);
    await chrome.tabs.sendMessage(tab.id, { action: 'START_AREA_RECORD_SELECT' });
    return { ok: true, awaitingArea: true };
  }

  if (mode === 'desktop') {
    return startDesktopViaRecorderTab(resolvedConfig, tab, false);
  }

  if (mode === 'tab' && tabScope === 'tab-and-dialogs') {
    const sources = systemAudio ? ['window', 'screen', 'tab', 'audio'] : ['window', 'screen', 'tab'];
    return startDesktopViaRecorderTab(resolvedConfig, tab, false, sources);
  }

  let streamId = '';
  const sourceType = 'tab';

  if (mode === 'tab' || mode === 'area') {
    if (!tab || isRestrictedUrl(tab.url)) {
      notifyUser('Yasin Screenshot', 'Cannot capture internal Chrome pages directly. Choose a screen or window instead.');
      return startDesktopViaRecorderTab({ ...resolvedConfig, mode: 'desktop' }, tab, false);
    }
    const cdPre = await runTabCountdown(tab, countdown);
    if (cdPre.cancelled) {
      return { ok: false, cancelled: true };
    }
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    } catch {
      return startDesktopViaRecorderTab({ ...resolvedConfig, mode: 'desktop' }, tab, false);
    }
  } else if (mode === 'camera') {
    const cdCam = await runTabCountdown(tab, countdown);
    if (cdCam.cancelled) {
      return { ok: false, cancelled: true };
    }
  }

  if (mode !== 'camera' && !streamId) {
    return { ok: false, cancelled: true };
  }

  await ensureOffscreenDocument();
  const titlePrefix = mode === 'tab' ? (tab?.title || 'Tab Recording') : (mode === 'area' ? 'Area Recording' : 'Camera Recording');
  const offConfig = {
    mode,
    sourceType,
    streamId,
    quality,
    fps,
    format,
    mic,
    systemAudio,
    webcam,
    webcamShape: settings.webcamShape || 'circle',
    webcamSize: settings.webcamSize || 'medium',
    webcamPosition: settings.webcamPosition || 'bottom-left',
    webcamMirror: settings.webcamMirror !== false,
    areaCrop: config.areaCrop || null,
    title: `${titlePrefix} (${new Date().toLocaleTimeString()})`
  };

  const offRes = await chrome.runtime.sendMessage({
    target: 'offscreen',
    action: 'OFFSCREEN_START_RECORDING',
    config: offConfig
  });

  if (!offRes || !offRes.ok) {
    await closeOffscreenDocument();
    if (mode === 'camera') {
      notifyUser('Camera Permission Needed', 'Opening Recorder Studio once so Chrome can request camera access.');
      return openRecorderStudio({ ...config, mode: 'camera' });
    }
    notifyUser('Recording Error', offRes?.error || 'Could not start local recording.');
    return { ok: false, error: offRes?.error || 'Failed to start recording' };
  }

  const newState = await setRecordingState({
    active: true,
    paused: false,
    muted: false,
    startedAt: offRes.startedAt || Date.now(),
    pausedAt: 0,
    pausedAccumMs: 0,
    engine: 'offscreen',
    recorderTabId: null,
    targetTabId: tab?.id || null,
    mode,
    showLiveToolbar: liveToolbar
  });

  if (tab && !isRestrictedUrl(tab.url)) {
    await injectHudOnTab(tab.id, newState);
  }

  if (offRes.warnings && offRes.warnings.length > 0) {
    notifyUser('Recording Started', offRes.warnings[0]);
  }

  return { ok: true, startedAt: newState.startedAt };
}

// Optional Full Studio Mode (dedicated tab for device pre-flight testing)
async function openRecorderStudio(config = {}) {
  const params = new URLSearchParams();
  params.set('mode', config.mode || 'desktop');
  if (config.tabScope) params.set('tabScope', config.tabScope);
  if (config.delay) params.set('delay', String(config.delay));
  if (config.quality) params.set('quality', config.quality);
  if (config.fps) params.set('fps', String(config.fps));
  if (config.format) params.set('format', config.format);
  if (config.mic !== undefined) params.set('mic', config.mic ? '1' : '0');
  if (config.systemAudio !== undefined) params.set('sysAudio', config.systemAudio ? '1' : '0');
  if (config.webcam !== undefined) params.set('webcam', config.webcam ? '1' : '0');
  if (config.countdown !== undefined) params.set('countdown', String(config.countdown));
  if (config.liveToolbar !== undefined) params.set('liveToolbar', config.liveToolbar ? '1' : '0');
  if (config.sourceTabId) params.set('sourceTabId', String(config.sourceTabId));
  if (config.autoFocusBack) params.set('autoFocusBack', '1');

  const url = chrome.runtime.getURL(`recorder/recorder.html?${params.toString()}`);
  const created = await chrome.tabs.create({ url });
  return { ok: true, tabId: created.id };
}

// --- Badge Management ---
function updateRecordingBadge(active, paused = false) {
  try {
    if (!active) {
      chrome.action.setBadgeText({ text: '' });
      return;
    }
    chrome.action.setBadgeBackgroundColor({ color: paused ? '#d97706' : '#dc2626' });
    chrome.action.setBadgeText({ text: paused ? 'II' : 'REC' });
  } catch {
    // Ignore badge errors
  }
}

// --- Context Menu Click Handler ---
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const activeTab = tab || (await getActiveTab());
  switch (info.menuItemId) {
    case 'yasin-visible':
      await captureVisiblePart(activeTab);
      break;
    case 'yasin-fullpage':
      await captureFullPage(activeTab);
      break;
    case 'yasin-area':
      await startAreaSelection(activeTab);
      break;
    case 'yasin-delay':
      await captureAfterDelay(activeTab);
      break;
    case 'yasin-record':
      await startSeamlessRecording({ mode: 'desktop' }, activeTab);
      break;
    case 'yasin-library':
      await chrome.tabs.create({ url: chrome.runtime.getURL('library/library.html') });
      break;
  }
});

// --- Keyboard Shortcut Commands ---
chrome.commands.onCommand.addListener(async (command) => {
  const tab = await getActiveTab();
  switch (command) {
    case 'capture-visible':
      await captureVisiblePart(tab);
      break;
    case 'capture-fullpage':
      await captureFullPage(tab);
      break;
    case 'capture-area':
      await startAreaSelection(tab);
      break;
    case 'open-recorder':
      await startSeamlessRecording({ mode: 'desktop' }, tab);
      break;
  }
});

// --- Cleanup if legacy Studio Recorder Tab Closes ---
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getRecordingState();
  if (state.active && state.engine === 'tab' && state.recorderTabId === tabId) {
    await setRecordingState({ ...DEFAULT_RECORDING_STATE });
    await removeHudFromAllTabs();
  }
});

// --- Central Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === 'offscreen') return false;

  (async () => {
    try {
      switch (msg.action) {
        case 'CAPTURE_VISIBLE': {
          const tab = await getActiveTab();
          sendResponse(await captureVisiblePart(tab, { ...(msg.options || {}), fromPopup: Boolean(msg.fromPopup) }));
          break;
        }
        case 'CAPTURE_FULLPAGE': {
          const tab = await getActiveTab();
          sendResponse(await captureFullPage(tab));
          break;
        }
        case 'CAPTURE_AREA_START': {
          const tab = await getActiveTab();
          sendResponse(await startAreaSelection(tab));
          break;
        }
        case 'CAPTURE_DELAY': {
          const tab = await getActiveTab();
          sendResponse(await captureAfterDelay(tab, msg.delaySeconds));
          break;
        }
        case 'CAPTURE_DESKTOP_SCREENSHOT': {
          const tab = await getActiveTab();
          sendResponse(await captureDesktopScreenshotSeamless(msg.delaySeconds || 0, tab));
          break;
        }
        case 'AREA_SELECTED': {
          const tab = sender.tab || (await getActiveTab());
          if (!tab) {
            sendResponse({ ok: false, error: 'No active tab' });
            break;
          }
          await new Promise((r) => setTimeout(r, 90));
          const dataUrl = await safeCaptureVisibleTab(tab.windowId, { format: 'png' });

          if (msg.mode === 'copy' || msg.mode === 'download') {
            sendResponse({ ok: true, dataUrl });
            break;
          }

          const stagingId = await putStaging({
            kind: 'cropped-image',
            dataUrl,
            rect: msg.rect,
            dpr: msg.dpr || 1,
            vw: msg.vw || 0,
            vh: msg.vh || 0,
            title: tab.title || 'Selected Area Capture',
            url: tab.url || '',
            capturedAt: Date.now()
          });
          await openEditorWithStaging(stagingId);
          sendResponse({ ok: true, stagingId });
          break;
        }
        case 'AREA_SELECTED_LONG': {
          const tab = sender.tab || (await getActiveTab());
          if (!tab) {
            sendResponse({ ok: false, error: 'No active tab' });
            break;
          }
          sendResponse(await captureFullPage(tab, {
            cropArea: msg.rect,
            mode: msg.mode || 'edit'
          }));
          break;
        }
        case 'OPEN_DATA_URL_IN_EDITOR': {
          const stagingId = await putStaging({
            kind: 'single-image',
            dataUrl: msg.dataUrl,
            title: msg.title || 'Selected Area Capture',
            url: msg.url || '',
            capturedAt: Date.now()
          });
          await openEditorWithStaging(stagingId);
          sendResponse({ ok: true, stagingId });
          break;
        }
        case 'AREA_RECORD_SELECTED': {
          const tab = sender.tab || (await getActiveTab());
          const cfg = { ...(pendingAreaRecordConfig || {}), mode: 'area', areaCrop: msg.areaCrop };
          pendingAreaRecordConfig = null;
          sendResponse(await startSeamlessRecording(cfg, tab));
          break;
        }
        case 'DOWNLOAD_DATA_URL': {
          const settings = await getSettings();
          const filename = msg.filename || buildFilename(settings.filenameTemplate, msg.ext || 'png', msg.meta || {});
          const res = await saveFileToDestination({
            dataUrl: msg.dataUrl,
            baseFilename: filename,
            category: msg.category || 'image',
            settings,
            title: msg.meta?.title || filename,
            forceAsk: Boolean(msg.saveAs),
            allowFallback: true
          });
          sendResponse({ ok: res.ok, downloadId: res.downloadId, filename: res.fullPath || filename, fullPath: res.fullPath });
          break;
        }
        case 'OPEN_EDITOR_LOCAL_IMAGE': {
          await chrome.tabs.create({ url: chrome.runtime.getURL('editor/editor.html?mode=local') });
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_EDITOR_CLIPBOARD': {
          await chrome.tabs.create({ url: chrome.runtime.getURL('editor/editor.html?mode=clipboard') });
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_CAPTURE_ITEM': {
          const page = msg.type === 'video' ? 'video_editor/video_editor.html' : 'editor/editor.html';
          await chrome.tabs.create({ url: chrome.runtime.getURL(`${page}?id=${encodeURIComponent(msg.id)}`) });
          sendResponse({ ok: true });
          break;
        }
        case 'START_RECORDING': {
          const activeTab = await getActiveTab();
          sendResponse(await startSeamlessRecording(msg.config || {}, activeTab));
          break;
        }
        case 'OPEN_RECORDER_STUDIO': {
          const activeTab = await getActiveTab();
          sendResponse(await openRecorderStudio({ ...(msg.config || {}), sourceTabId: activeTab?.id }));
          break;
        }
        case 'FOCUS_TAB': {
          if (msg.tabId) {
            try {
              await chrome.tabs.update(msg.tabId, { active: true });
            } catch {}
          }
          sendResponse({ ok: true });
          break;
        }
        case 'OFFSCREEN_RECORDING_ENDED': {
          await setRecordingState({ ...DEFAULT_RECORDING_STATE });
          await removeHudFromAllTabs();
          await closeOffscreenDocument();
          if (!msg.discarded && msg.captureId) {
            await chrome.tabs.create({
              url: chrome.runtime.getURL(`video_editor/video_editor.html?id=${encodeURIComponent(msg.captureId)}&autosave=1`)
            });
          } else if (msg.discarded) {
            notifyUser('Yasin Screenshot', 'Recording discarded.');
          }
          sendResponse({ ok: true });
          break;
        }
        case 'OFFSCREEN_RECORDING_ERROR': {
          await setRecordingState({ ...DEFAULT_RECORDING_STATE });
          await removeHudFromAllTabs();
          await closeOffscreenDocument();
          notifyUser('Recording Error', msg.error || 'Could not start local recording.');
          sendResponse({ ok: true });
          break;
        }
        case 'RECORDING_STATE_UPDATE': {
          const updated = await setRecordingState({
            ...(msg.state || {}),
            engine: 'tab',
            recorderTabId: sender.tab ? sender.tab.id : memoryRecordingState.recorderTabId
          });
          await broadcastHudState(updated);
          sendResponse({ ok: true, state: updated });
          break;
        }
        case 'GET_RECORDING_STATE': {
          const state = await getRecordingState();
          sendResponse({ ok: true, state });
          break;
        }
        case 'CONTROL_RECORDING': {
          const state = await getRecordingState();
          if (!state.active) {
            sendResponse({ ok: false, error: 'No active recording' });
            break;
          }

          if (state.engine === 'offscreen') {
            const res = await chrome.runtime.sendMessage({
              target: 'offscreen',
              action: 'OFFSCREEN_CONTROL',
              command: msg.command
            });

            if (msg.command === 'TOGGLE_PAUSE' && res?.ok) {
              const patch = { paused: Boolean(res.paused) };
              if (res.paused) {
                patch.pausedAt = Date.now();
              } else if (state.pausedAt > 0) {
                patch.pausedAccumMs = (state.pausedAccumMs || 0) + (Date.now() - state.pausedAt);
                patch.pausedAt = 0;
              }
              const updated = await setRecordingState(patch);
              await broadcastHudState(updated);
            } else if (msg.command === 'TOGGLE_MUTE' && res?.ok) {
              const updated = await setRecordingState({ muted: Boolean(res.muted) });
              await broadcastHudState(updated);
            } else if (msg.command === 'TAKE_SNAPSHOT' && res?.ok && res.stagingId) {
              await openEditorWithStaging(res.stagingId);
            }
            sendResponse(res || { ok: true });
          } else if (state.recorderTabId) {
            try {
              await chrome.tabs.sendMessage(state.recorderTabId, {
                action: 'RECORDER_COMMAND',
                command: msg.command
              });
              sendResponse({ ok: true });
            } catch (e) {
              await setRecordingState({ ...DEFAULT_RECORDING_STATE });
              sendResponse({ ok: false, error: e.message });
            }
          } else {
            sendResponse({ ok: false, error: 'No active recorder' });
          }
          break;
        }
        case 'INJECT_LIVE_TOOLBAR': {
          const targetId = msg.tabId;
          const state = await getRecordingState();
          if (targetId) await injectHudOnTab(targetId, state);
          sendResponse({ ok: true });
          break;
        }
        case 'REMOVE_LIVE_TOOLBAR': {
          await removeHudFromAllTabs();
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_LIBRARY': {
          await chrome.tabs.create({ url: chrome.runtime.getURL('library/library.html') });
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_OPTIONS': {
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_OPTIONS_STORAGE': {
          await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#storage-location') });
          sendResponse({ ok: true });
          break;
        }
        case 'REVEAL_DOWNLOAD': {
          const res = await revealSavedFile({ downloadId: msg.downloadId || null, fallbackToDefault: Boolean(msg.fallbackToDefault) });
          sendResponse(res);
          break;
        }
        case 'OPEN_DEFAULT_DOWNLOADS': {
          const ok = await openDownloadsFolder();
          sendResponse({ ok });
          break;
        }
        case 'OPEN_SAVE_FOLDER': {
          const settings = await getSettings();
          if (settings.saveMode === 'custom_folder') {
            await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#storage-location') });
            sendResponse({ ok: true, mode: 'custom_folder' });
            break;
          }
          const files = await listSavedDiskFiles(10);
          const validDl = files.find((f) => f.downloadId && f.exists !== false);
          if (validDl) {
            await revealSavedFile({ downloadId: validDl.downloadId, fallbackToDefault: true });
          } else {
            await openDownloadsFolder();
          }
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_SHORTCUTS': {
          await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: `Unknown action: ${msg.action}` });
      }
    } catch (err) {
      console.error('[Yasin Screenshot SW Error]', err);
      sendResponse({ ok: false, error: err.message || String(err) });
    }
  })();
  return true;
});
