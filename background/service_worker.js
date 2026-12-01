/**
 * Yasin Screenshot — Manifest V3 Background Service Worker
 * 100% Local & Free Screen Capture and Screen Recording Coordinator.
 */
import { getSettings, buildFilename } from '../lib/settings.js';
import { putStaging, pruneOldStaging } from '../lib/storage.js';

let recordingState = {
  active: false,
  paused: false,
  startedAt: 0,
  recorderTabId: null,
  targetTabId: null,
  mode: 'desktop'
};

// --- Context Menus Setup ---
async function setupContextMenus() {
  try {
    await chrome.contextMenus.removeAll();
    const settings = await getSettings();
    if (!settings.showContextMenus) return;

    chrome.contextMenus.create({
      id: 'yasin-root',
      title: 'Yasin Screenshot',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-visible',
      parentId: 'yasin-root',
      title: 'Capture Visible Part',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-fullpage',
      parentId: 'yasin-root',
      title: 'Capture Full Page (Scrolling)',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-area',
      parentId: 'yasin-root',
      title: 'Capture Selected Area',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-delay',
      parentId: 'yasin-root',
      title: `Capture Visible Part After Delay (${settings.delaySeconds || 3}s)`,
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-sep-1',
      parentId: 'yasin-root',
      type: 'separator',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-record',
      parentId: 'yasin-root',
      title: 'Start Screen Recording',
      contexts: ['page', 'selection', 'image', 'link']
    });
    chrome.contextMenus.create({
      id: 'yasin-library',
      parentId: 'yasin-root',
      title: 'Open Local Library',
      contexts: ['page', 'selection', 'image', 'link']
    });
  } catch (err) {
    console.warn('[Yasin Screenshot] Context menu setup error:', err);
  }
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

// --- Helper: Check if Tab URL is Capturable ---
function isRestrictedUrl(url = '') {
  return (
    !url ||
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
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

// --- Capture Modes ---
async function captureVisiblePart(tab, opts = {}) {
  if (!tab || isRestrictedUrl(tab.url)) {
    notifyUser('Yasin Screenshot', 'Chrome restricts capturing internal browser pages. Try "Entire Screen / App Window" instead.');
    return { ok: false, error: 'Restricted browser page' };
  }

  const settings = await getSettings();
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });

  // Quick Save / Skip Annotating mode
  if (opts.quickDownload || (settings.skipAnnotating && !opts.forceEditor)) {
    const filename = buildFilename(settings.filenameTemplate, 'png', {
      title: tab.title,
      url: tab.url
    });
    await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
    notifyUser('Screenshot Saved', `Saved ${filename} locally.`);
    return { ok: true, downloaded: true };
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

  // Wait 120ms so countdown overlay is completely gone from compositor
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

  const settings = await getSettings();
  await ensureContentScript(tab.id);

  // Initialize full-page capture and get layout metrics
  const metrics = await chrome.tabs.sendMessage(tab.id, {
    action: 'FULLPAGE_INIT',
    hideFixed: settings.hideFixedElements !== false
  });

  if (!metrics || !metrics.ok) {
    return { ok: false, error: 'Failed to inspect page dimensions' };
  }

  const { totalWidth, totalHeight, viewportWidth, viewportHeight, dpr } = metrics;
  const maxSlices = 45; // Safety guard against infinite-scroll pages
  const stepY = Math.max(100, viewportHeight);
  const slices = [];
  let y = 0;
  let index = 0;
  let cancelled = false;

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

      // Wait for paint & lazy images + respect Chrome's captureVisibleTab rate limit (~2/sec)
      const waitMs = Math.max(360, Number(settings.scrollDelayMs) || 320);
      await new Promise((r) => setTimeout(r, waitMs));

      // Hide progress pill briefly right before taking frame
      await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: true });
      await new Promise((r) => setTimeout(r, 60));

      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });

      await chrome.tabs.sendMessage(tab.id, { action: 'FULLPAGE_HIDE_UI', hidden: false });

      const actualY = scrollRes ? scrollRes.actualY : targetY;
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
  if (!active) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  chrome.action.setBadgeBackgroundColor({ color: paused ? '#d97706' : '#e11d48' });
  chrome.action.setBadgeText({ text: paused ? 'II' : 'REC' });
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
chrome.tabs.onRemoved.addListener((tabId) => {
  if (recordingState.active && recordingState.recorderTabId === tabId) {
    recordingState.active = false;
    recordingState.paused = false;
    recordingState.recorderTabId = null;
    updateRecordingBadge(false);
  }
});

// --- Central Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg.action) {
        case 'CAPTURE_VISIBLE': {
          const tab = await getActiveTab();
          sendResponse(await captureVisiblePart(tab, msg.options || {}));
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
          // Triggered by content.js after user confirms selected area
          const tab = sender.tab || (await getActiveTab());
          await new Promise((r) => setTimeout(r, 80));
          const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });

          if (msg.mode === 'copy' || msg.mode === 'download') {
            // Return full dataUrl back to content script so it can crop & copy/download immediately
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
          recordingState = {
            ...recordingState,
            ...msg.state,
            recorderTabId: sender.tab ? sender.tab.id : recordingState.recorderTabId
          };
          updateRecordingBadge(recordingState.active, recordingState.paused);
          sendResponse({ ok: true });
          break;
        }
        case 'GET_RECORDING_STATE': {
          sendResponse({ ok: true, state: recordingState });
          break;
        }
        case 'CONTROL_RECORDING': {
          if (recordingState.recorderTabId) {
            try {
              await chrome.tabs.sendMessage(recordingState.recorderTabId, {
                action: 'RECORDER_COMMAND',
                command: msg.command
              });
              sendResponse({ ok: true });
            } catch (e) {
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
  return true; // Keep message channel open for async response
});
