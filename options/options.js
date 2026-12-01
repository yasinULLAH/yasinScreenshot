/**
 * Yasin Screenshot v2.0 — Options & Settings Controller
 */
import {
  getSettings,
  saveSettings,
  resetSettings,
  applyTheme,
  buildFilename,
  formatBytes,
  showConfirmDialog,
  IMAGE_QUALITY_PRESETS
} from '../lib/settings.js';
import { getStorageStats, clearAllCaptures } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function updateFilenamePreview(s) {
  const ext = s.imageFormat === 'jpeg' ? 'jpg' : (s.imageFormat || 'png');
  $('filename-preview').textContent = buildFilename(s.filenameTemplate, ext, {
    title: 'Example Page',
    url: 'https://example.com/demo'
  });
}

function populateForm(s) {
  $('opt-default-tab').value = s.defaultTab;
  $('opt-theme').value = s.theme;
  $('opt-beautify-preset').value = s.beautifyPreset || 'ocean';
  $('opt-beautify-frame').checked = s.beautifyWindowFrame !== false;
  $('opt-context-menus').checked = Boolean(s.showContextMenus);
  $('opt-auto-save').checked = Boolean(s.autoSaveToLibrary);

  $('opt-image-format').value = s.imageFormat;
  $('opt-image-quality-preset').value = s.imageQualityPreset || 'normal';
  $('opt-image-quality').value = String(s.imageQuality);
  $('val-img-quality').textContent = String(s.imageQuality);
  $('opt-pdf-mode').value = s.pdfMode || 'auto';
  $('opt-auto-dl').checked = Boolean(s.autoDownloadScreenshot);
  $('opt-skip-annotate').checked = Boolean(s.skipAnnotating);
  $('opt-auto-copy').checked = Boolean(s.autoCopyToClipboard);
  $('opt-delay-sec').value = String(s.delaySeconds);
  $('opt-hide-fixed').checked = s.hideFixedElements !== false;
  $('opt-scroll-delay').value = String(s.scrollDelayMs);
  $('val-scroll-delay').textContent = String(s.scrollDelayMs);

  $('opt-timestamp-url').checked = Boolean(s.addTimestampUrl);
  $('opt-datetime-fmt').value = s.dateTimeFormat;
  $('opt-filename-tpl').value = s.filenameTemplate;

  $('opt-rec-mode').value = s.recordMode || 'desktop';
  $('opt-rec-tab-scope').value = s.recordTabScope || 'tab-only';
  $('opt-rec-quality').value = s.recordQuality;
  $('opt-rec-fps').value = String(s.recordFps);
  $('opt-rec-format').value = s.recordFormat;
  $('opt-rec-countdown').value = String(s.recordCountdown ?? 3);
  $('opt-rec-mic').checked = s.recordMic !== false;
  $('opt-rec-sys-audio').checked = s.recordSystemAudio !== false;
  $('opt-rec-webcam').checked = Boolean(s.recordWebcam);
  $('opt-cam-shape').value = s.webcamShape;
  $('opt-cam-size').value = s.webcamSize || 'medium';
  $('opt-cam-pos').value = s.webcamPosition;
  $('opt-cam-mirror').checked = s.webcamMirror !== false;
  $('opt-live-toolbar').checked = s.showLiveToolbar !== false;

  updateFilenamePreview(s);
}

async function refreshStorageInfo() {
  const stats = await getStorageStats();
  let quotaNote = '';
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      if (est && est.quota) {
        quotaNote = ` (Browser quota: ${formatBytes(est.quota)})`;
      }
    }
  } catch {
    // Ignore estimate failure
  }
  $('storage-info').textContent = `${stats.imageCount} screenshots • ${stats.videoCount} videos • ${formatBytes(stats.totalBytes)} used locally${quotaNote}`;
}

async function init() {
  let settings = await getSettings();
  applyTheme(settings.theme);
  populateForm(settings);
  await refreshStorageInfo();

  const bind = (id, key, transform = (v) => v, onAfter = null) => {
    const el = $(id);
    const evt = el.type === 'text' || el.type === 'range' ? 'input' : 'change';
    el.addEventListener(evt, async () => {
      const val = el.type === 'checkbox' ? el.checked : transform(el.value);
      settings = await saveSettings({ [key]: val });
      if (onAfter) onAfter(val, settings);
      showToast('Settings saved');
    });
  };

  bind('opt-default-tab', 'defaultTab');
  bind('opt-theme', 'theme', (v) => v, (val) => applyTheme(val));
  bind('opt-beautify-preset', 'beautifyPreset');
  bind('opt-beautify-frame', 'beautifyWindowFrame');
  bind('opt-context-menus', 'showContextMenus');
  bind('opt-auto-save', 'autoSaveToLibrary');

  bind('opt-image-format', 'imageFormat', (v) => v, (_v, s) => updateFilenamePreview(s));
  bind('opt-image-quality-preset', 'imageQualityPreset', (v) => v, async (val) => {
    const preset = IMAGE_QUALITY_PRESETS[val] || IMAGE_QUALITY_PRESETS.normal;
    const pct = Math.round(preset.quality * 100);
    $('opt-image-quality').value = String(pct);
    $('val-img-quality').textContent = String(pct);
    settings = await saveSettings({ imageQuality: pct });
  });
  bind('opt-image-quality', 'imageQuality', Number, (val) => { $('val-img-quality').textContent = String(val); });
  bind('opt-pdf-mode', 'pdfMode');
  bind('opt-auto-dl', 'autoDownloadScreenshot');
  bind('opt-skip-annotate', 'skipAnnotating');
  bind('opt-auto-copy', 'autoCopyToClipboard');
  bind('opt-delay-sec', 'delaySeconds', Number);
  bind('opt-hide-fixed', 'hideFixedElements');
  bind('opt-scroll-delay', 'scrollDelayMs', Number, (val) => { $('val-scroll-delay').textContent = String(val); });

  bind('opt-timestamp-url', 'addTimestampUrl');
  bind('opt-datetime-fmt', 'dateTimeFormat');
  bind('opt-filename-tpl', 'filenameTemplate', (v) => v, (_v, s) => updateFilenamePreview(s));

  bind('opt-rec-mode', 'recordMode');
  bind('opt-rec-tab-scope', 'recordTabScope');
  bind('opt-rec-quality', 'recordQuality');
  bind('opt-rec-fps', 'recordFps', Number);
  bind('opt-rec-format', 'recordFormat');
  bind('opt-rec-countdown', 'recordCountdown', Number);
  bind('opt-rec-mic', 'recordMic');
  bind('opt-rec-sys-audio', 'recordSystemAudio');
  bind('opt-rec-webcam', 'recordWebcam');
  bind('opt-cam-shape', 'webcamShape');
  bind('opt-cam-size', 'webcamSize');
  bind('opt-cam-pos', 'webcamPosition');
  bind('opt-cam-mirror', 'webcamMirror');
  bind('opt-live-toolbar', 'showLiveToolbar');

  $('btn-open-library').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('library/library.html');
  });

  $('btn-customize-shortcuts').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_SHORTCUTS' });
  });

  $('btn-reset-defaults').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Reset All Settings',
      message: 'Restore all Yasin Screenshot preferences to their default values?',
      confirmText: 'Reset Defaults',
      danger: true
    });
    if (!ok) return;
    settings = await resetSettings();
    applyTheme(settings.theme);
    populateForm(settings);
    showToast('Settings reset to defaults');
  });

  $('btn-export-settings').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'yasin-screenshot-settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('Settings exported');
  });

  $('btn-import-settings').addEventListener('click', () => $('import-settings-file').click());
  $('import-settings-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      settings = await saveSettings(parsed);
      applyTheme(settings.theme);
      populateForm(settings);
      showToast('Settings imported successfully!');
    } catch {
      showToast('Invalid JSON settings file.');
    }
    e.target.value = '';
  });

  $('btn-clear-library').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Clear Local Library',
      message: 'Delete ALL local screenshots and recordings from your device? This cannot be undone.',
      confirmText: 'Delete All',
      danger: true
    });
    if (!ok) return;
    await clearAllCaptures();
    await refreshStorageInfo();
    showToast('Local library cleared');
  });
}

init();
