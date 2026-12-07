/**
 * Yasin Screenshot v2.1 — Popup Controller
 * Seamless Zero-Tab recording dispatch, restricted-page detection, full active-recording controls,
 * and Recent Captures quick-strip.
 */
import { getSettings, saveSettings, applyTheme, formatDuration, IMAGE_QUALITY_PRESETS } from '../lib/settings.js';
import { getStorageStats, listCaptures } from '../lib/storage.js';
import { describeSaveLocation } from '../lib/save_location.js';

const $ = (id) => document.getElementById(id);

let currentSettings = null;
let selectedRecordMode = 'desktop';
let elapsedTimer = null;
let activeRecState = null;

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

function dispatchAndClose(message) {
  try {
    chrome.runtime.sendMessage(message).catch(() => {});
  } catch {
    // Ignore
  }
  setTimeout(() => window.close(), 40);
}

function getRecordConfig() {
  return {
    mode: selectedRecordMode,
    tabScope: $('rec-tab-scope').value,
    quality: $('rec-quality').value,
    fps: Number($('rec-fps').value),
    format: $('rec-format').value,
    countdown: Number($('rec-countdown').value),
    mic: $('rec-mic').checked,
    systemAudio: $('rec-sys-audio').checked,
    webcam: $('rec-webcam').checked,
    liveToolbar: $('rec-live-toolbar').checked
  };
}

async function loadRecentCaptures() {
  try {
    const recent = await listCaptures({ sort: 'newest', limit: 3 });
    const wrap = $('recent-strip-wrap');
    const strip = $('recent-strip');
    if (!recent || recent.length === 0) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    strip.innerHTML = '';
    for (const item of recent) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent-chip';
      btn.title = item.title || 'Open capture';

      const img = document.createElement('img');
      img.className = 'recent-thumb';
      img.src = item.thumbnailDataUrl || '../icons/icon48.png';
      img.alt = '';

      const meta = document.createElement('div');
      meta.className = 'recent-meta';
      const title = document.createElement('span');
      title.className = 'recent-title';
      title.textContent = item.title || 'Untitled';
      const kind = document.createElement('span');
      kind.className = 'recent-kind';
      kind.textContent = item.type === 'video' ? `Video • ${formatDuration(item.duration)}` : 'Screenshot';
      meta.append(title, kind);

      btn.append(img, meta);
      btn.addEventListener('click', () => {
        dispatchAndClose({ action: 'OPEN_CAPTURE_ITEM', id: item.id, type: item.type });
      });
      strip.appendChild(btn);
    }
  } catch {
    // Ignore
  }
}

async function checkRestrictedTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && isRestrictedUrl(tab.url)) {
      $('restricted-notice').classList.remove('hidden');
      document.querySelectorAll('.page-cap-btn').forEach((btn) => {
        btn.disabled = true;
        btn.style.opacity = '0.5';
        btn.style.cursor = 'not-allowed';
      });
    }
  } catch {
    // Ignore
  }
}

async function init() {
  currentSettings = await getSettings();
  applyTheme(currentSettings.theme);
  switchTab(currentSettings.defaultTab || 'capture');

  // Populate Capture controls
  $('sel-delay-sec').value = String(currentSettings.delaySeconds || 3);
  $('sel-image-quality-preset').value = currentSettings.imageQualityPreset || 'normal';
  $('chk-skip-annotate').checked = Boolean(currentSettings.skipAnnotating);
  $('chk-timestamp-url').checked = Boolean(currentSettings.addTimestampUrl);

  // Populate Record controls
  selectedRecordMode = currentSettings.recordMode || 'desktop';
  $('rec-tab-scope').value = currentSettings.recordTabScope || 'tab-only';
  updateModeCards();
  $('rec-quality').value = currentSettings.recordQuality || '1080p';
  $('rec-fps').value = String(currentSettings.recordFps || 30);
  $('rec-format').value = currentSettings.recordFormat || 'webm';
  $('rec-countdown').value = String(currentSettings.recordCountdown ?? 3);
  $('rec-mic').checked = currentSettings.recordMic !== false;
  $('rec-sys-audio').checked = currentSettings.recordSystemAudio !== false;
  $('rec-webcam').checked = Boolean(currentSettings.recordWebcam);
  $('rec-live-toolbar').checked = currentSettings.showLiveToolbar !== false;

  await checkRestrictedTab();

  // Check active recording status
  try {
    const res = await chrome.runtime.sendMessage({ action: 'GET_RECORDING_STATE' });
    if (res && res.ok && res.state && res.state.active) {
      const st = res.state;
      activeRecState = st;
      $('active-rec-banner').classList.remove('hidden');
      $('btn-rec-pause').textContent = st.paused ? 'Resume' : 'Pause';
      $('btn-rec-mute').textContent = st.muted ? 'Muted' : 'Mic';
      $('rec-status-text').textContent = st.paused ? 'Paused' : 'Recording…';
      if (st.startedAt) {
        const updateElapsed = () => {
          if (!activeRecState) return;
          const refNow = activeRecState.paused && activeRecState.pausedAt > 0 ? activeRecState.pausedAt : Date.now();
          const secs = Math.max(0, Math.floor((refNow - activeRecState.startedAt - (activeRecState.pausedAccumMs || 0)) / 1000));
          $('rec-elapsed-badge').textContent = formatDuration(secs);
        };
        updateElapsed();
        elapsedTimer = setInterval(updateElapsed, 1000);
      }
    }
  } catch {
    // Ignore
  }

  try {
    const stats = await getStorageStats();
    $('lib-count').textContent = String(stats.totalCount || 0);
  } catch {
    $('lib-count').textContent = '0';
  }
  await loadRecentCaptures();

  const locDesc = describeSaveLocation(currentSettings);
  $('popup-save-loc-text').textContent = locDesc.shortLabel;
  $('popup-save-loc-wrap').title = locDesc.detail;

  bindEvents();
}

function switchTab(tab) {
  const isCapture = tab === 'capture';
  $('tab-capture').classList.toggle('active', isCapture);
  $('tab-record').classList.toggle('active', !isCapture);
  $('panel-capture').classList.toggle('hidden', !isCapture);
  $('panel-record').classList.toggle('hidden', isCapture);
}

function updateModeCards() {
  document.querySelectorAll('#rec-mode-grid .mode-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.mode === selectedRecordMode);
  });
  $('rec-tab-scope-row').classList.toggle('hidden', selectedRecordMode !== 'tab');
}

function bindEvents() {
  $('tab-capture').addEventListener('click', () => switchTab('capture'));
  $('tab-record').addEventListener('click', () => switchTab('record'));

  $('btn-library').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_LIBRARY' }));
  $('footer-library').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_LIBRARY' }));
  $('btn-options').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_OPTIONS' }));
  $('footer-shortcuts').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_SHORTCUTS' }));
  $('btn-popup-change-loc').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_OPTIONS_STORAGE' }));
  $('btn-popup-open-folder').addEventListener('click', () => {
    dispatchAndClose({ action: 'OPEN_SAVE_FOLDER' });
  });

  $('btn-theme').addEventListener('click', async () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    currentSettings = await saveSettings({ theme: next });
  });

  // Active recording controls
  $('btn-rec-snap').addEventListener('click', () => {
    dispatchAndClose({ action: 'CONTROL_RECORDING', command: 'TAKE_SNAPSHOT' });
  });
  $('btn-rec-mute').addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_MUTE' });
    if (res && res.ok) {
      $('btn-rec-mute').textContent = res.muted ? 'Muted' : 'Mic';
    }
  });
  $('btn-rec-pause').addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_PAUSE' });
    const paused = res?.ok ? Boolean(res.paused) : ($('btn-rec-pause').textContent === 'Pause');
    $('btn-rec-pause').textContent = paused ? 'Resume' : 'Pause';
    $('rec-status-text').textContent = paused ? 'Paused' : 'Recording…';
    if (activeRecState) {
      if (paused) {
        activeRecState.pausedAt = Date.now();
      } else if (activeRecState.pausedAt > 0) {
        activeRecState.pausedAccumMs = (activeRecState.pausedAccumMs || 0) + (Date.now() - activeRecState.pausedAt);
        activeRecState.pausedAt = 0;
      }
      activeRecState.paused = paused;
      const refNow = paused && activeRecState.pausedAt > 0 ? activeRecState.pausedAt : Date.now();
      const secs = Math.max(0, Math.floor((refNow - activeRecState.startedAt - (activeRecState.pausedAccumMs || 0)) / 1000));
      $('rec-elapsed-badge').textContent = formatDuration(secs);
    }
  });
  $('btn-rec-discard').addEventListener('click', async () => {
    if (elapsedTimer) clearInterval(elapsedTimer);
    await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'DISCARD' });
    $('active-rec-banner').classList.add('hidden');
  });
  $('btn-rec-stop').addEventListener('click', async () => {
    if (elapsedTimer) clearInterval(elapsedTimer);
    await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'STOP' });
    $('active-rec-banner').classList.add('hidden');
    window.close();
  });

  // Capture actions — non-blocking dispatch
  $('act-visible').addEventListener('click', () => {
    dispatchAndClose({ action: 'CAPTURE_VISIBLE', fromPopup: true });
  });
  $('act-fullpage').addEventListener('click', () => {
    dispatchAndClose({ action: 'CAPTURE_FULLPAGE' });
  });
  $('act-area').addEventListener('click', () => {
    dispatchAndClose({ action: 'CAPTURE_AREA_START' });
  });

  $('sel-delay-sec').addEventListener('click', (e) => e.stopPropagation());
  $('sel-delay-sec').addEventListener('change', async (e) => {
    currentSettings = await saveSettings({ delaySeconds: Number(e.target.value) });
  });

  $('act-delay').addEventListener('click', () => {
    const secs = Number($('sel-delay-sec').value) || 3;
    dispatchAndClose({ action: 'CAPTURE_DELAY', delaySeconds: secs });
  });

  $('act-desktop-shot').addEventListener('click', () => {
    dispatchAndClose({ action: 'CAPTURE_DESKTOP_SCREENSHOT', delaySeconds: 0 });
  });

  $('act-desktop-delay').addEventListener('click', () => {
    const secs = Number($('sel-delay-sec').value) || 3;
    dispatchAndClose({ action: 'CAPTURE_DESKTOP_SCREENSHOT', delaySeconds: secs });
  });

  $('act-local-img').addEventListener('click', () => {
    dispatchAndClose({ action: 'OPEN_EDITOR_LOCAL_IMAGE' });
  });

  $('act-clipboard-img').addEventListener('click', () => {
    dispatchAndClose({ action: 'OPEN_EDITOR_CLIPBOARD' });
  });

  $('sel-image-quality-preset').addEventListener('change', async (e) => {
    const presetKey = e.target.value;
    const preset = IMAGE_QUALITY_PRESETS[presetKey] || IMAGE_QUALITY_PRESETS.normal;
    currentSettings = await saveSettings({
      imageQualityPreset: presetKey,
      imageQuality: Math.round(preset.quality * 100)
    });
  });

  $('chk-skip-annotate').addEventListener('change', async (e) => {
    currentSettings = await saveSettings({ skipAnnotating: e.target.checked });
  });
  $('chk-timestamp-url').addEventListener('change', async (e) => {
    currentSettings = await saveSettings({ addTimestampUrl: e.target.checked });
  });

  // Record mode selector
  $('rec-mode-grid').addEventListener('click', async (e) => {
    const card = e.target.closest('.mode-card');
    if (!card) return;
    selectedRecordMode = card.dataset.mode;
    updateModeCards();
    currentSettings = await saveSettings({ recordMode: selectedRecordMode });
  });

  const bindRecChange = (id, key, parse = (v) => v) => {
    $(id).addEventListener('change', async (e) => {
      const val = e.target.type === 'checkbox' ? e.target.checked : parse(e.target.value);
      currentSettings = await saveSettings({ [key]: val });
    });
  };
  bindRecChange('rec-tab-scope', 'recordTabScope');
  bindRecChange('rec-quality', 'recordQuality');
  bindRecChange('rec-fps', 'recordFps', Number);
  bindRecChange('rec-format', 'recordFormat');
  bindRecChange('rec-countdown', 'recordCountdown', Number);
  bindRecChange('rec-mic', 'recordMic');
  bindRecChange('rec-sys-audio', 'recordSystemAudio');
  bindRecChange('rec-webcam', 'recordWebcam');
  bindRecChange('rec-live-toolbar', 'showLiveToolbar');

  // Start Seamless Zero-Tab Recording
  $('btn-start-recording').addEventListener('click', () => {
    dispatchAndClose({ action: 'START_RECORDING', config: getRecordConfig() });
  });

  // Optional Full Studio Mode (for pre-flight device test)
  $('btn-open-studio').addEventListener('click', () => {
    dispatchAndClose({ action: 'OPEN_RECORDER_STUDIO', config: getRecordConfig() });
  });
}

init();
