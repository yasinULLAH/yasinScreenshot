/**
 * Yasin Screenshot — Popup Controller
 */
import { getSettings, saveSettings, applyTheme } from '../lib/settings.js';
import { getStorageStats } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

let currentSettings = null;
let selectedRecordMode = 'desktop';

async function init() {
  currentSettings = await getSettings();
  applyTheme(currentSettings.theme);

  // Set default tab based on user preference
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
    }
  } catch {
    // Ignore
  }

  // Load local library item count
  try {
    const stats = await getStorageStats();
    $('lib-count').textContent = String(stats.totalCount || 0);
  } catch {
    $('lib-count').textContent = '0';
  }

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
  // Tab switching
  $('tab-capture').addEventListener('click', () => switchTab('capture'));
  $('tab-record').addEventListener('click', () => switchTab('record'));

  // Header & Footer navigation
  $('btn-library').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_LIBRARY' });
    window.close();
  });
  $('footer-library').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_LIBRARY' });
    window.close();
  });
  $('btn-options').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS' });
    window.close();
  });
  $('footer-shortcuts').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_SHORTCUTS' });
    window.close();
  });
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
    await chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'STOP' });
    $('active-rec-banner').classList.add('hidden');
  });

  // Capture actions
  $('act-visible').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'CAPTURE_VISIBLE' });
    window.close();
  });

  $('act-fullpage').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'CAPTURE_FULLPAGE' });
    window.close();
  });

  $('act-area').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'CAPTURE_AREA_START' });
    window.close();
  });

  // Prevent select click from firing button click
  $('sel-delay-sec').addEventListener('click', (e) => e.stopPropagation());
  $('sel-delay-sec').addEventListener('change', async (e) => {
    currentSettings = await saveSettings({ delaySeconds: Number(e.target.value) });
  });

  $('act-delay').addEventListener('click', async () => {
    const secs = Number($('sel-delay-sec').value) || 3;
    await chrome.runtime.sendMessage({ action: 'CAPTURE_DELAY', delaySeconds: secs });
    window.close();
  });

  $('act-desktop-shot').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'CAPTURE_DESKTOP_SCREENSHOT', delaySeconds: 0 });
    window.close();
  });

  $('act-desktop-delay').addEventListener('click', async () => {
    const secs = Number($('sel-delay-sec').value) || 3;
    await chrome.runtime.sendMessage({ action: 'CAPTURE_DESKTOP_SCREENSHOT', delaySeconds: secs });
    window.close();
  });

  $('act-local-img').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'OPEN_EDITOR_LOCAL_IMAGE' });
    window.close();
  });

  $('act-clipboard-img').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'OPEN_EDITOR_CLIPBOARD' });
    window.close();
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

  // Save record setting changes live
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
  $('btn-start-recording').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({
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
    window.close();
  });
}

init();
