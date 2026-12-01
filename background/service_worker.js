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
import { getSettings, buildFilename } from '../lib/settings.js';
import { putStaging, saveCapture, pruneOldStaging } from '../lib/storage.js';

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
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
  pruneOldStaging();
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

function notifyUser(title, message) {
  try {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message
    });
  } catch {
    // Ignore notification permission issues
  }
}

async function openEditorWithStaging(stagingId, extraParams = '') {
  const url = chrome.runtime.getURL(`editor/editor.html?staging=${encodeURIComponent(stagingId)}${extraParams}`);
  await chrome.tabs.create({ url });
}

const pendingPickerResolvers = new Map();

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

function waitForPickerClickResult(requestId, pickerWinId, pickerTabId, sources) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      pendingPickerResolvers.delete(requestId);
      chrome.windows.onRemoved.removeListener(onWinRemoved);
      resolve(result);
    };
    const onWinRemoved = (closedId) => {
      if (closedId === pickerWinId) {
        finish({ streamId: '', options: {}, error: '', cancelled: true });
      }
    };
    pendingPickerResolvers.set(requestId, finish);
    chrome.windows.onRemoved.addListener(onWinRemoved);
    chrome.tabs.sendMessage(pickerTabId, {
      action: 'PICKER_NEED_CLICK',
      requestId,
      sources
    }).catch(() => {
      finish({ streamId: '', options: {}, error: 'Failed to open screen picker.' });
    });
  });
}

async function closePickerWindow(pickerWinId, focusWindowId = null) {
  if (pickerWinId) {
    try {
      await chrome.windows.remove(pickerWinId);
    } catch {}
  }
  if (focusWindowId) {
    try {
      await chrome.windows.update(focusWindowId, { focused: true });
    } catch {}
  }
}

async function acquireDesktopPick(sources, activeTab) {
  const extPrefix = chrome.runtime.getURL('');
  if (activeTab && activeTab.url && activeTab.url.startsWith(extPrefix)) {
    const pick = await chooseDesktopMediaAsync(sources, activeTab);
    return { ...pick, pickerWinId: null };
  }

  let pickerWin = null;
  try {
    pickerWin = await chrome.windows.create({
      url: chrome.runtime.getURL('offscreen/picker.html'),
      type: 'popup',
      width: 420,
      height: 170,
      focused: true
    });
  } catch (e) {
    return { streamId: '', options: {}, error: e?.message || String(e), pickerWinId: null };
  }

  const rawTab = pickerWin?.tabs?.[0];
  if (!rawTab?.id) {
    await closePickerWindow(pickerWin?.id, activeTab?.windowId);
    return { streamId: '', options: {}, error: 'Could not initialize picker window.', pickerWinId: null };
  }

  const pickerTab = await waitForExtensionTabReady(rawTab.id);
  if (!pickerTab || !pickerTab.url || !pickerTab.url.startsWith(extPrefix)) {
    await closePickerWindow(pickerWin.id, activeTab?.windowId);
    return { streamId: '', options: {}, error: 'Picker window failed to load.', pickerWinId: null };
  }

  let pick = await chooseDesktopMediaAsync(sources, pickerTab);
  if (!pick.streamId && pick.error) {
    const requestId = `pick-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pick = await waitForPickerClickResult(requestId, pickerWin.id, pickerTab.id, sources);
  }

  if (!pick.streamId) {
    await closePickerWindow(pickerWin.id, activeTab?.windowId);
    return { ...pick, pickerWinId: null };
  }

  return { ...pick, pickerWinId: pickerWin.id };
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
  if (state.active && state.engine === 'offscreen') {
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

async function convertDataUrlForQuickSave(dataUrl, format = 'png', quality = 92) {
  const resp = await fetch(dataUrl);
  const srcBlob = await resp.blob();
  const ext = format === 'jpeg' ? 'jpg' : (format === 'webp' ? 'webp' : 'png');
  const mime = format === 'jpeg' ? 'image/jpeg' : (format === 'webp' ? 'image/webp' : 'image/png');

  if (mime === 'image/png' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    return { blob: srcBlob, dataUrl, ext: 'png', mime: 'image/png', width: 0, height: 0 };
  }

  const bmp = await createImageBitmap(srcBlob);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d');
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, bmp.width, bmp.height);
  }
  ctx.drawImage(bmp, 0, 0);
  const outBlob = await canvas.convertToBlob({ type: mime, quality: Math.min(1, Math.max(0.5, quality / 100)) });

  const buf = await outBlob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const outDataUrl = `data:${mime};base64,${btoa(bin)}`;
  return { blob: outBlob, dataUrl: outDataUrl, ext, mime, width: bmp.width, height: bmp.height };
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
    const converted = await convertDataUrlForQuickSave(dataUrl, settings.imageFormat, settings.imageQuality);
    const filename = buildFilename(settings.filenameTemplate, converted.ext, {
      title: tab.title,
      url: tab.url
    });
    await chrome.downloads.download({ url: converted.dataUrl, filename, saveAs: false });

    if (settings.autoSaveToLibrary && converted.blob) {
      await saveCapture({
        type: 'image',
        title: tab.title || 'Visible Page Capture',
        url: tab.url || '',
        createdAt: Date.now(),
        width: converted.width,
        height: converted.height,
        mimeType: converted.mime,
        blob: converted.blob
      });
    }

    notifyUser('Screenshot Saved', `Saved ${filename} locally.`);
    return { ok: true, downloaded: true, filename };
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

async function captureFullPage(tab) {
  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Full-page scrolling capture cannot run on internal Chrome pages.');
    return { ok: false, error: 'Restricted browser page' };
  }

  await new Promise((r) => setTimeout(r, 120));
  const settings = await getSettings();
  await ensureContentScript(tab.id);

  const metrics = await chrome.tabs.sendMessage(tab.id, {
    action: 'FULLPAGE_INIT',
    hideFixed: settings.hideFixedElements !== false
  });

  if (!metrics || !metrics.ok) {
    return { ok: false, error: 'Failed to inspect page dimensions' };
  }

  const { totalWidth, totalHeight, viewportWidth, viewportHeight, dpr } = metrics;
  const maxSlices = 50;
  const stepY = Math.max(100, viewportHeight);
  const slices = [];
  let y = 0;
  let index = 0;
  let cancelled = false;
  let prevActualY = -1;

  try {
    while (y < totalHeight && index < maxSlices) {
      const targetY = Math.min(y, Math.max(0, totalHeight - viewportHeight));
      const pct = Math.min(99, Math.round(((index + 1) * stepY / Math.max(1, totalHeight)) * 100));

      const scrollRes = await chrome.tabs.sendMessage(tab.id, {
        action: 'FULLPAGE_SCROLL',
        y: targetY,
        hideFixedNow: index > 0 && settings.hideFixedElements !== false,
        progress: pct
      });

      if (scrollRes && scrollRes.cancelled) {
        cancelled = true;
        break;
      }

      const waitMs = Math.max(460, Number(settings.scrollDelayMs) || 420);
      await new Promise((r) => setTimeout(r, waitMs));

      await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: true });
      await new Promise((r) => setTimeout(r, 70));

      const dataUrl = await safeCaptureVisibleTab(tab.windowId, { format: 'png' });

      await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: false });

      const actualY = scrollRes ? scrollRes.actualY : targetY;
      if (index > 0 && actualY === prevActualY) {
        break;
      }
      prevActualY = actualY;
      slices.push({ dataUrl, y: actualY });

      if (actualY + viewportHeight >= totalHeight - 2) {
        break;
      }
      y += stepY;
      index++;
    }
  } finally {
    try {
      await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_CLEANUP' });
    } catch {
      // Tab may have navigated away
    }
  }

  if (cancelled || slices.length === 0) {
    return { ok: false, cancelled: true };
  }

  const stagingId = await putStaging({
    kind: 'fullpage-slices',
    slices,
    totalWidth,
    totalHeight,
    viewportWidth,
    viewportHeight,
    dpr,
    title: tab.title || 'Full Page Capture',
    url: tab.url || '',
    capturedAt: Date.now()
  });

  await openEditorWithStaging(stagingId);
  return { ok: true, stagingId, sliceCount: slices.length };
}

async function captureDesktopScreenshotSeamless(delaySec = 0, tab = null) {
  const activeTab = tab || (await getActiveTab());
  if (!activeTab) {
    return openRecorderStudio({ mode: 'desktop-screenshot', delay: delaySec });
  }

  const pick = await acquireDesktopPick(['screen', 'window'], activeTab);
  if (!pick.streamId) {
    return { ok: false, cancelled: true };
  }

  await ensureOffscreenDocument();
  let res = null;
  if (delaySec > 0) {
    const prep = await chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_PREPARE_DESKTOP_FRAME',
      streamId: pick.streamId
    });
    await closePickerWindow(pick.pickerWinId, activeTab.windowId);
    if (!prep || !prep.ok) {
      const recState = await getRecordingState();
      if (!recState.active) await closeOffscreenDocument();
      notifyUser('Desktop Capture Error', prep?.error || 'Could not capture desktop frame.');
      return { ok: false, error: prep?.error || 'Failed' };
    }
    if (!isRestrictedUrl(activeTab.url)) {
      await ensureContentScript(activeTab.id);
      const cd = await chrome.tabs.sendMessage(activeTab.id, {
        action: 'START_COUNTDOWN',
        seconds: Number(delaySec),
        label: 'Capturing desktop in'
      });
      if (cd && cd.cancelled) {
        await chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_CANCEL_DESKTOP_FRAME' }).catch(() => {});
        const recState = await getRecordingState();
        if (!recState.active) await closeOffscreenDocument();
        return { ok: false, cancelled: true };
      }
      await new Promise((r) => setTimeout(r, 120));
    } else {
      await new Promise((r) => setTimeout(r, Number(delaySec) * 1000));
    }
    res = await chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_SNAP_DESKTOP_FRAME',
      title: 'Desktop / Window Capture'
    });
  } else {
    res = await chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_CAPTURE_DESKTOP_FRAME',
      streamId: pick.streamId,
      title: 'Desktop / Window Capture'
    });
    await closePickerWindow(pick.pickerWinId, activeTab.windowId);
  }

  const recState = await getRecordingState();
  if (!recState.active) {
    await closeOffscreenDocument();
  }

  if (res && res.ok && res.stagingId) {
    await openEditorWithStaging(res.stagingId);
    return { ok: true, stagingId: res.stagingId };
  }
  notifyUser('Desktop Capture Error', res?.error || 'Could not capture desktop frame.');
  return { ok: false, error: res?.error || 'Failed' };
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
  const quality = config.quality || settings.recordQuality || '1080p';
  const fps = Number(config.fps || settings.recordFps || 30);
  const format = config.format || settings.recordFormat || 'webm';
  const mic = config.mic !== undefined ? Boolean(config.mic) : settings.recordMic !== false;
  const systemAudio = config.systemAudio !== undefined ? Boolean(config.systemAudio) : settings.recordSystemAudio !== false;
  const webcam = config.webcam !== undefined ? Boolean(config.webcam) : Boolean(settings.recordWebcam);
  const countdown = config.countdown !== undefined ? Number(config.countdown) : Number(settings.recordCountdown ?? 3);
  const liveToolbar = config.liveToolbar !== undefined ? Boolean(config.liveToolbar) : settings.showLiveToolbar !== false;

  if (mode === 'area' && !config.areaCrop) {
    if (!tab || isRestrictedUrl(tab.url)) {
      notifyUser('Yasin Screenshot', 'Custom Area recording requires a normal webpage. Switching to Desktop picker.');
      return startSeamlessRecording({ ...config, mode: 'desktop' }, tab);
    }
    pendingAreaRecordConfig = { mode: 'area', quality, fps, format, mic, systemAudio, webcam, countdown, liveToolbar };
    await ensureContentScript(tab.id);
    await chrome.tabs.sendMessage(tab.id, { action: 'START_AREA_RECORD_SELECT' });
    return { ok: true, awaitingArea: true };
  }

  let streamId = '';
  let sourceType = mode === 'tab' || mode === 'area' ? 'tab' : 'desktop';
  let effectiveSysAudio = systemAudio;
  let pickerWinId = null;
  let countdownDone = false;

  if (mode === 'tab' || mode === 'area') {
    if (!tab || isRestrictedUrl(tab.url)) {
      notifyUser('Yasin Screenshot', 'Cannot capture internal Chrome pages directly. Choose a screen or window instead.');
      return startSeamlessRecording({ ...config, mode: 'desktop' }, tab);
    }
    const cdPre = await runTabCountdown(tab, countdown);
    if (cdPre.cancelled) {
      return { ok: false, cancelled: true };
    }
    countdownDone = true;
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    } catch {
      const pick = await acquireDesktopPick(['tab', 'window', 'screen', 'audio'], tab);
      streamId = pick.streamId;
      pickerWinId = pick.pickerWinId;
      sourceType = 'desktop';
      effectiveSysAudio = systemAudio && (pick.options?.canRequestAudioTrack !== false);
    }
  } else if (mode === 'desktop') {
    const sources = systemAudio ? ['screen', 'window', 'tab', 'audio'] : ['screen', 'window', 'tab'];
    const pick = await acquireDesktopPick(sources, tab);
    streamId = pick.streamId;
    pickerWinId = pick.pickerWinId;
    sourceType = 'desktop';
    effectiveSysAudio = systemAudio && (pick.options?.canRequestAudioTrack !== false);
  } else if (mode === 'camera') {
    const cdCam = await runTabCountdown(tab, countdown);
    if (cdCam.cancelled) {
      return { ok: false, cancelled: true };
    }
    countdownDone = true;
  }

  if (mode !== 'camera' && !streamId) {
    await closePickerWindow(pickerWinId, tab?.windowId);
    return { ok: false, cancelled: true };
  }

  await ensureOffscreenDocument();
  const titlePrefix = mode === 'tab' ? (tab?.title || 'Tab Recording') : (mode === 'area' ? 'Area Recording' : (mode === 'camera' ? 'Camera Recording' : 'Screen Recording'));
  const offConfig = {
    mode,
    sourceType,
    streamId,
    quality,
    fps,
    format,
    mic,
    systemAudio: effectiveSysAudio,
    webcam,
    webcamShape: settings.webcamShape || 'circle',
    webcamSize: settings.webcamSize || 'medium',
    webcamPosition: settings.webcamPosition || 'bottom-left',
    webcamMirror: settings.webcamMirror !== false,
    areaCrop: config.areaCrop || null,
    title: `${titlePrefix} (${new Date().toLocaleTimeString()})`
  };

  let offRes = null;
  if (!countdownDone && countdown > 0 && tab && !isRestrictedUrl(tab.url)) {
    const prep = await chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_PREPARE_RECORDING',
      config: offConfig
    });
    await closePickerWindow(pickerWinId, tab.windowId);
    pickerWinId = null;

    if (!prep || !prep.ok) {
      offRes = prep;
    } else {
      const cdPost = await runTabCountdown(tab, countdown);
      if (cdPost.cancelled) {
        await chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_ABORT_PREPARE' }).catch(() => {});
        await closeOffscreenDocument();
        return { ok: false, cancelled: true };
      }
      const beginRes = await chrome.runtime.sendMessage({
        target: 'offscreen',
        action: 'OFFSCREEN_BEGIN_RECORDING'
      });
      offRes = beginRes && beginRes.ok ? { ...beginRes, warnings: prep.warnings || [] } : beginRes;
    }
  } else {
    offRes = await chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_START_RECORDING',
      config: offConfig
    });
    await closePickerWindow(pickerWinId, tab?.windowId);
    pickerWinId = null;
  }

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
            title: tab.title || 'Selected Area Capture',
            url: tab.url || '',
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
          const downloadId = await chrome.downloads.download({
            url: msg.dataUrl,
            filename,
            saveAs: Boolean(msg.saveAs)
          });
          sendResponse({ ok: true, downloadId, filename });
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
        case 'PICKER_RESULT': {
          const resolveFn = msg.requestId ? pendingPickerResolvers.get(msg.requestId) : null;
          if (resolveFn) {
            resolveFn({
              streamId: msg.streamId || '',
              options: msg.options || {},
              error: msg.error || '',
              cancelled: Boolean(msg.cancelled)
            });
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
              url: chrome.runtime.getURL(`video_editor/video_editor.html?id=${encodeURIComponent(msg.captureId)}`)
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
