/**
 * Yasin Screenshot v2.0 — Popup Controller
 * Fixes popup-blocking-capture bug by firing capture commands non-blockingly and closing cleanly.
 */
import { getSettings, saveSettings, applyTheme, formatDuration } from '../lib/settings.js';
import { getStorageStats, listCaptures } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

let currentSettings = null;
let selectedRecordMode = 'desktop';
let elapsedTimer = null;

function dispatchAndClose(message) {
  try {
    chrome.runtime.sendMessage(message).catch(() => {});
  } catch {
    // Ignore
  }
  setTimeout(() => window.close(), 40);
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
    // Ignore storage read issues
  }
}

async function init() {
  currentSettings = await getSettings();
  applyTheme(currentSettings.theme);

  switchTab(currentSettings.defaultTab || 'capture');

  // Populate Capture controls
  $('sel-delay-sec').value = String(currentSettings.delaySeconds || 3);
  $('chk-skip-annotate').checked = Boolean(currentSettings.skipAnnotating);
  $('chk-timestamp-url').checked = Boolean(currentSettings.addTimestampUrl);

  // Populate Record controls
  selectedRecordMode = currentSettings.recordMode || 'desktop';
  updateModeCards();
  $('rec-quality').value = currentSettings.recordQuality || '1080p';
  $('rec-fps').value = String(currentSettings.recordFps || 30);
  $('rec-format').value = currentSettings.recordFormat || 'webm';
  $('rec-countdown').value = String(currentSettings.recordCountdown ?? 3);
  $('rec-mic').checked = currentSettings.recordMic !== false;
  $('rec-sys-audio').checked = currentSettings.recordSystemAudio !== false;
  $('rec-webcam').checked = Boolean(currentSettings.recordWebcam);
  $('rec-live-toolbar').checked = currentSettings.showLiveToolbar !== false;

  // Check active recording status
  try {
    const res = await chrome.runtime.sendMessage({ action: 'GET_RECORDING_STATE' });
    if (res && res.ok && res.state && res.state.active) {
      $('active-rec-banner').classList.remove('hidden');
      $('btn-rec-pause').textContent = res.state.paused ? 'Resume' : 'Pause';
      $('rec-status-text').textContent = res.state.paused ? 'Recording paused' : 'Recording in progress…';
      if (res.state.startedAt) {
        const updateElapsed = () => {
          const secs = Math.max(0, Math.floor((Date.now() - res.state.startedAt) / 1000));
          $('rec-elapsed-badge').textContent = formatDuration(secs);
        };
        updateElapsed();
        elapsedTimer = setInterval(updateElapsed, 1000);
      }
    }
  } catch {
    // Ignore
  }

  // Load local library item count & recent strip
  try {
    const stats = await getStorageStats();
    $('lib-count').textContent = String(stats.totalCount || 0);
  } catch {
    $('lib-count').textContent = '0';
  }
  await loadRecentCaptures();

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
}

function bindEvents() {
  $('tab-capture').addEventListener('click', () => switchTab('capture'));
  $('tab-record').addEventListener('click', () => switchTab('record'));

  $('btn-library').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_LIBRARY' }));
  $('footer-library').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_LIBRARY' }));
  $('btn-options').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_OPTIONS' }));
  $('footer-shortcuts').addEventListener('click', () => dispatchAndClose({ action: 'OPEN_SHORTCUTS' }));

  $('btn-theme').addEventListener('click', async () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    currentSettings = await saveSettings({ theme: next });
  });

  // Active recording controls
  $('btn-rec-pause').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_PAUSE' });
    const paused = $('btn-rec-pause').textContent === 'Pause';
    $('btn-rec-pause').textContent = paused ? 'Resume' : 'Pause';
    $('rec-status-text').textContent = paused ? 'Recording paused' : 'Recording in progress…';
  });
  $('btn-rec-stop').addEventListener('click', async () => {
    if (elapsedTimer) clearInterval(elapsedTimer);
    await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'STOP' });
    $('active-rec-banner').classList.add('hidden');
  });

  // Capture actions — non-blocking dispatch so popup closes before screenshot compositor runs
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

  // Quick capture toggles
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
  bindRecChange('rec-quality', 'recordQuality');
  bindRecChange('rec-fps', 'recordFps', Number);
  bindRecChange('rec-format', 'recordFormat');
  bindRecChange('rec-countdown', 'recordCountdown', Number);
  bindRecChange('rec-mic', 'recordMic');
  bindRecChange('rec-sys-audio', 'recordSystemAudio');
  bindRecChange('rec-webcam', 'recordWebcam');
  bindRecChange('rec-live-toolbar', 'showLiveToolbar');

  // Start Recording
  $('btn-start-recording').addEventListener('click', () => {
    dispatchAndClose({
      action: 'START_RECORDING',
      config: {
        mode: selectedRecordMode,
        quality: $('rec-quality').value,
        fps: Number($('rec-fps').value),
        format: $('rec-format').value,
        countdown: Number($('rec-countdown').value),
        mic: $('rec-mic').checked,
        systemAudio: $('rec-sys-audio').checked,
        webcam: $('rec-webcam').checked,
        liveToolbar: $('rec-live-toolbar').checked,
        autostart: true
      }
    });
  });
}

init();
