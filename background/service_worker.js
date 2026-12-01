/**
 * Yasin Screenshot v2.0 — Manifest V3 Background Service Worker
 * 100% Local & Free Screen Capture and Screen Recording Coordinator.
 *
 * Key hardening fixes in v2.0:
 * - Persists recordingState in chrome.storage.session so MV3 SW suspension never wipes state.
 * - Serializes context menu creation with a mutex to eliminate duplicate-ID race conditions.
 * - Enforces Chrome's captureVisibleTab rate limit (>=540ms spacing + backoff retry) during full-page scroll.
 * - Quick Save respects configured imageFormat (PNG/JPEG/WebP), quality, and autoSaveToLibrary.
 */
import { getSettings, buildFilename } from '../lib/settings.js';
import { putStaging, saveCapture, pruneOldStaging } from '../lib/storage.js';

const DEFAULT_RECORDING_STATE = {
  active: false,
  paused: false,
  startedAt: 0,
  recorderTabId: null,
  targetTabId: null,
  mode: 'desktop'
};

let memoryRecordingState = { ...DEFAULT_RECORDING_STATE };
let lastCaptureVisibleAt = 0;
let contextMenuLock = Promise.resolve();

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

  // Verify recorder tab still exists if marked active
  if (memoryRecordingState.active && memoryRecordingState.recorderTabId) {
    try {
      await chrome.tabs.get(memoryRecordingState.recorderTabId);
    } catch {
      await setRecordingState({ ...DEFAULT_RECORDING_STATE });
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
        { id: 'yasin-record', parentId: 'yasin-root', title: 'Start Screen Recording', contexts: ['page', 'selection', 'image', 'link'] },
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

/**
 * Rate-limit-safe wrapper around chrome.tabs.captureVisibleTab.
 * Chrome caps calls at MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2/sec = 500ms).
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

/**
 * Converts a PNG dataUrl to target format/quality blob using OffscreenCanvas in SW.
 */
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

  // Convert blob to dataUrl for chrome.downloads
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
    notifyUser('Yasin Screenshot', 'Chrome restricts capturing internal browser pages. Try "Entire Screen / App Window" instead.');
    return { ok: false, error: 'Restricted browser page' };
  }

  // Wait briefly so popup has fully dismissed from compositor
  if (opts.fromPopup) {
    await new Promise((r) => setTimeout(r, 120));
  }

  const settings = await getSettings();
  const dataUrl = await safeCaptureVisibleTab(tab.windowId, { format: 'png' });

  // Quick Save / Skip Annotating mode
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
    notifyUser('Yasin Screenshot', 'Cannot select area on restricted Chrome pages. Use Entire Screen / App Window instead.');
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
  const maxSlices = 50; // Guard against infinite-scroll pages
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
      // Avoid duplicate trailing frames if page stopped scrolling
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

async function openDesktopScreenshot(delaySec = 0) {
  const url = chrome.runtime.getURL(`recorder/recorder.html?mode=desktop-screenshot&delay=${encodeURIComponent(delaySec)}`);
  await chrome.tabs.create({ url });
  return { ok: true };
}

async function openRecorder(config = {}) {
  const params = new URLSearchParams();
  params.set('mode', config.mode || 'desktop');
  if (config.quality) params.set('quality', config.quality);
  if (config.fps) params.set('fps', String(config.fps));
  if (config.format) params.set('format', config.format);
  if (config.mic !== undefined) params.set('mic', config.mic ? '1' : '0');
  if (config.systemAudio !== undefined) params.set('sysAudio', config.systemAudio ? '1' : '0');
  if (config.webcam !== undefined) params.set('webcam', config.webcam ? '1' : '0');
  if (config.countdown !== undefined) params.set('countdown', String(config.countdown));
  if (config.liveToolbar !== undefined) params.set('liveToolbar', config.liveToolbar ? '1' : '0');
  if (config.autostart) params.set('autostart', '1');
  if (config.sourceTabId) params.set('sourceTabId', String(config.sourceTabId));

  const url = chrome.runtime.getURL(`recorder/recorder.html?${params.toString()}`);
  const created = await chrome.tabs.create({ url });
  return { ok: true, tabId: created.id };
}

// --- Badge Management for Recording ---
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
      await openRecorder({ mode: 'desktop', sourceTabId: activeTab?.id });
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
      await openRecorder({ mode: 'desktop', sourceTabId: tab?.id });
      break;
  }
});

// --- Cleanup Recording State if Recorder Tab Closes ---
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getRecordingState();
  if (state.active && state.recorderTabId === tabId) {
    await setRecordingState({ ...DEFAULT_RECORDING_STATE });
  }
});

// --- Central Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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
          sendResponse(await openDesktopScreenshot(msg.delaySeconds || 0));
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
          const url = chrome.runtime.getURL('editor/editor.html?mode=local');
          await chrome.tabs.create({ url });
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_EDITOR_CLIPBOARD': {
          const url = chrome.runtime.getURL('editor/editor.html?mode=clipboard');
          await chrome.tabs.create({ url });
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
          const res = await openRecorder({
            ...(msg.config || {}),
            sourceTabId: activeTab?.id
          });
          sendResponse(res);
          break;
        }
        case 'RECORDING_STATE_UPDATE': {
          const updated = await setRecordingState({
            ...(msg.state || {}),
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
          if (state.recorderTabId) {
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
            sendResponse({ ok: false, error: 'No active recorder tab' });
          }
          break;
        }
        case 'INJECT_LIVE_TOOLBAR': {
          const targetId = msg.tabId;
          if (targetId) {
            try {
              const t = await chrome.tabs.get(targetId);
              if (t && !isRestrictedUrl(t.url)) {
                await ensureContentScript(targetId);
                await chrome.tabs.sendMessage(targetId, {
                  action: 'SHOW_LIVE_RECORD_TOOLBAR',
                  config: msg.config || {}
                });
              }
            } catch {
              // Tab may not allow injection
            }
          }
          sendResponse({ ok: true });
          break;
        }
        case 'REMOVE_LIVE_TOOLBAR': {
          const targetId = msg.tabId;
          if (targetId) {
            try {
              await chrome.tabs.sendMessage(targetId, { action: 'HIDE_LIVE_RECORD_TOOLBAR' });
            } catch {
              // Ignore
            }
          }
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
