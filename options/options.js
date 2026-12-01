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
  formatDateTime,
  showConfirmDialog,
  IMAGE_QUALITY_PRESETS
} from '../lib/settings.js';
import { getStorageStats, clearAllCaptures } from '../lib/storage.js';
import {
  resolveRelativePath,
  sanitizeSubfolder,
  getCustomFolderStatus,
  pickCustomFolder,
  verifyCustomFolderPermission,
  clearCustomFolder,
  scanCustomFolderFiles,
  deleteFileFromCustomFolder,
  listSavedDiskFiles,
  revealSavedFile,
  openSavedFile,
  openDownloadsFolder,
  removeSavedFileEntry,
  pruneMissingExportHistory,
  eraseAllExtensionDownloadLogs
} from '../lib/save_location.js';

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
  const sample = buildFilename(s.filenameTemplate, ext, {
    title: 'Example Page',
    url: 'https://example.com/demo'
  });
  $('filename-preview').textContent = sample;
  if ($('save-path-preview')) {
    const mode = s.saveMode === 'ask' ? 'downloads' : (s.saveMode || 'downloads');
    if (s.showSaveAsDialog === true || s.saveMode === 'ask') {
      $('save-path-preview').textContent = `[Save As Dialog] → ${resolveRelativePath(s, sample, 'image')}`;
    } else if (mode === 'custom_folder' && s.customFolderName) {
      const rel = resolveRelativePath({ ...s, downloadSubfolder: '' }, sample, 'image');
      $('save-path-preview').textContent = `${s.customFolderName}/${rel}`;
    } else {
      $('save-path-preview').textContent = `Downloads/${resolveRelativePath(s, sample, 'image')}`;
    }
  }
}

async function refreshCustomFolderUI(s) {
  const status = await getCustomFolderStatus();
  const nameEl = $('custom-folder-name');
  const badgeEl = $('custom-folder-badge');
  const verifyBtn = $('btn-verify-custom-folder');
  const clearBtn = $('btn-clear-custom-folder');

  if (!status.linked) {
    nameEl.textContent = s?.customFolderName ? `${s.customFolderName} (Disconnected)` : 'No custom folder linked';
    badgeEl.textContent = 'Not Linked';
    badgeEl.className = 'status-badge neutral';
    verifyBtn.classList.add('hidden');
    clearBtn.classList.add('hidden');
    return;
  }

  nameEl.textContent = status.name;
  clearBtn.classList.remove('hidden');
  if (status.permission === 'granted') {
    badgeEl.textContent = 'Linked & Ready';
    badgeEl.className = 'status-badge ok';
    verifyBtn.classList.add('hidden');
  } else {
    badgeEl.textContent = 'Access Prompt Needed';
    badgeEl.className = 'status-badge warn';
    verifyBtn.classList.remove('hidden');
  }
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let currentSavedDiskItems = [];
let currentCustomFolderFiles = [];

async function refreshCustomFolderContents(requestPrompt = false) {
  const sec = $('custom-folder-files-section');
  const listEl = $('custom-folder-files-list');
  const countEl = $('custom-folder-file-count');
  const status = await getCustomFolderStatus();

  if (!status.linked) {
    sec.classList.add('hidden');
    currentCustomFolderFiles = [];
    return;
  }

  sec.classList.remove('hidden');
  const scan = await scanCustomFolderFiles(requestPrompt);
  if (!scan.ok) {
    countEl.textContent = '0';
    currentCustomFolderFiles = [];
    listEl.innerHTML = '<div class="muted-note">Click "Grant Access" above to view files inside this PC folder.</div>';
    return;
  }

  currentCustomFolderFiles = scan.files;
  countEl.textContent = String(scan.files.length);
  listEl.innerHTML = '';

  if (scan.files.length === 0) {
    listEl.innerHTML = `<div class="muted-note">Folder "${escapeHtml(scan.name)}" is currently empty. Save or export from Editor, Video Editor, or Library to write directly here.</div>`;
    return;
  }

  for (let i = 0; i < scan.files.length; i++) {
    const f = scan.files[i];
    const row = document.createElement('div');
    row.className = 'saved-file-row';
    row.innerHTML = `
      <div class="saved-file-info">
        <div class="saved-file-top">
          <span class="saved-file-name">${escapeHtml(f.name)}</span>
          <span class="status-badge ok">In PC Folder</span>
        </div>
        <div class="saved-file-path">${escapeHtml(scan.name)}/${escapeHtml(f.relativePath)}</div>
        <div class="saved-file-meta">${formatBytes(f.size || 0)} • ${formatDateTime(f.lastModified || Date.now(), 'YYYY-MM-DD HH:mm:ss')}</div>
      </div>
      <div class="saved-file-actions">
        <button type="button" class="btn btn-sm" data-cf-open="${i}">Open / Preview</button>
        <button type="button" class="btn btn-sm" data-copy-path="${escapeHtml(`${scan.name}/${f.relativePath}`)}">Copy Path</button>
        <button type="button" class="btn btn-ghost btn-sm" data-cf-del="${i}" style="color:var(--danger);">Delete File</button>
      </div>
    `;
    listEl.appendChild(row);
  }
}

async function refreshSavedFilesList() {
  const listEl = $('saved-files-list');
  const countEl = $('saved-files-count');
  const query = ($('saved-files-search')?.value || '').trim().toLowerCase();
  const all = await listSavedDiskFiles(80);
  const filtered = query
    ? all.filter((f) =>
      (f.fileName || '').toLowerCase().includes(query) ||
      (f.fullPath || '').toLowerCase().includes(query) ||
      (f.title || '').toLowerCase().includes(query)
    )
    : all;

  currentSavedDiskItems = filtered;
  countEl.textContent = String(filtered.length);
  listEl.innerHTML = '';

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="muted-note">No saved local files recorded yet. Export any screenshot, recording, GIF, or PDF to inspect its exact path here.</div>';
    return;
  }

  for (let i = 0; i < filtered.length; i++) {
    const item = filtered[i];
    const row = document.createElement('div');
    row.className = 'saved-file-row';
    const isMissing = item.exists === false;
    const isCustom = item.saveMethod === 'custom_folder';
    const methodLabel = isCustom
      ? 'PC Folder'
      : (item.saveMethod === 'save_as' ? 'Save As' : 'Downloads');
    const existsBadge = isMissing
      ? '<span class="status-badge warn">Moved / Removed</span>'
      : (item.exists === null ? '<span class="status-badge neutral">PC Folder</span>' : '<span class="status-badge ok">Saved</span>');
    const canReveal = Boolean(item.downloadId && !isMissing);

    row.innerHTML = `
      <div class="saved-file-info">
        <div class="saved-file-top">
          <span class="saved-file-name">${escapeHtml(item.fileName || item.title)}</span>
          <span class="status-badge neutral">${escapeHtml(methodLabel)}</span>
          ${existsBadge}
        </div>
        <div class="saved-file-path">${escapeHtml(item.fullPath || item.relativePath)}</div>
        <div class="saved-file-meta">${escapeHtml((item.mediaType || 'file').toUpperCase())} • ${formatBytes(item.size || 0)} • ${formatDateTime(item.savedAt || Date.now(), 'YYYY-MM-DD HH:mm:ss')}</div>
      </div>
      <div class="saved-file-actions">
        ${canReveal ? `<button type="button" class="btn btn-sm" data-reveal-dl="${item.downloadId}">Show in Folder</button>` : ''}
        ${canReveal ? `<button type="button" class="btn btn-sm" data-open-dl="${item.downloadId}">Open</button>` : ''}
        <button type="button" class="btn btn-sm" data-copy-path="${escapeHtml(item.fullPath || item.relativePath)}">Copy Path</button>
        <button type="button" class="btn btn-ghost btn-sm" data-del-idx="${i}" title="Remove log entry">✕</button>
      </div>
    `;
    listEl.appendChild(row);
  }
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

  $('opt-save-mode').value = s.saveMode === 'custom_folder' ? 'custom_folder' : 'downloads';
  $('opt-show-save-as').checked = s.showSaveAsDialog === true || s.saveMode === 'ask';
  $('opt-dl-subfolder').value = s.downloadSubfolder ?? 'YasinScreenshot';
  $('opt-folder-org').value = s.folderOrganization || 'type';
  $('opt-auto-dl-rec').checked = s.autoDownloadRecording !== false;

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
  if ($('storage-breakdown')) {
    $('storage-breakdown').textContent = `Screenshots: ${formatBytes(stats.imageBytes || 0)}  |  Recordings: ${formatBytes(stats.videoBytes || 0)}`;
  }
}

async function init() {
  let settings = await getSettings();
  applyTheme(settings.theme);
  populateForm(settings);
  await refreshStorageInfo();
  await refreshCustomFolderUI(settings);
  await refreshCustomFolderContents(false);
  await refreshSavedFilesList();

  if (location.hash === '#storage-location') {
    setTimeout(() => $('storage-location')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }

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

  bind('opt-save-mode', 'saveMode', (v) => v, async (val, s) => {
    updateFilenamePreview(s);
    if (val === 'custom_folder') {
      const st = await getCustomFolderStatus();
      if (!st.linked) showToast('Click "Choose PC Folder…" below to link a folder.');
      else if (st.permission !== 'granted') showToast('Click "Grant Access" below to enable writing to the linked folder.');
    }
  });
  bind('opt-show-save-as', 'showSaveAsDialog', (v) => Boolean(v), async (checked, s) => {
    if (!checked && s.saveMode === 'ask') {
      settings = await saveSettings({ saveMode: 'downloads' });
      updateFilenamePreview(settings);
    } else {
      updateFilenamePreview(s);
    }
  });
  bind('opt-dl-subfolder', 'downloadSubfolder', (v) => sanitizeSubfolder(v), (_v, s) => updateFilenamePreview(s));
  bind('opt-folder-org', 'folderOrganization', (v) => v, (_v, s) => updateFilenamePreview(s));
  bind('opt-auto-dl-rec', 'autoDownloadRecording');

  $('btn-pick-custom-folder').addEventListener('click', async () => {
    try {
      const res = await pickCustomFolder();
      settings = await getSettings();
      populateForm(settings);
      await refreshCustomFolderUI(settings);
      await refreshCustomFolderContents(false);
      await refreshSavedFilesList();
      showToast(`Linked folder: ${res.name}`);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast(err?.message || 'Could not select folder');
      }
    }
  });

  $('btn-verify-custom-folder').addEventListener('click', async () => {
    const check = await verifyCustomFolderPermission(true);
    await refreshCustomFolderUI(settings);
    await refreshCustomFolderContents(false);
    await refreshSavedFilesList();
    showToast(check.ok ? `Folder access granted (${check.name})` : 'Folder permission denied');
  });

  $('btn-clear-custom-folder').addEventListener('click', async () => {
    await clearCustomFolder();
    settings = await getSettings();
    populateForm(settings);
    await refreshCustomFolderUI(settings);
    await refreshCustomFolderContents(false);
    showToast('Custom folder unlinked');
  });

  $('btn-scan-custom-folder').addEventListener('click', async () => {
    await refreshCustomFolderContents(true);
    await refreshCustomFolderUI(settings);
    await refreshSavedFilesList();
    showToast('Refreshed linked PC folder');
  });

  $('custom-folder-files-list').addEventListener('click', async (e) => {
    const openBtn = e.target.closest('[data-cf-open]');
    if (openBtn) {
      const idx = Number(openBtn.dataset.cfOpen);
      const entry = currentCustomFolderFiles[idx];
      if (!entry?.fileHandle) return;
      const file = await entry.fileHandle.getFile();
      const url = URL.createObjectURL(file);
      chrome.tabs.create({ url });
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }
    const copyBtn = e.target.closest('[data-copy-path]');
    if (copyBtn) {
      await navigator.clipboard.writeText(copyBtn.dataset.copyPath || '');
      showToast('Path copied to clipboard');
      return;
    }
    const delBtn = e.target.closest('[data-cf-del]');
    if (delBtn) {
      const idx = Number(delBtn.dataset.cfDel);
      const entry = currentCustomFolderFiles[idx];
      if (!entry?.parentHandle) return;
      const ok = await showConfirmDialog({
        title: 'Delete File from PC Folder',
        message: `Permanently delete "${entry.name}" from your computer folder?`,
        confirmText: 'Delete File',
        danger: true
      });
      if (!ok) return;
      await deleteFileFromCustomFolder(entry.parentHandle, entry.name);
      await refreshCustomFolderContents(false);
      await refreshSavedFilesList();
      showToast(`Deleted ${entry.name}`);
    }
  });

  $('btn-open-dl-folder').addEventListener('click', async () => {
    const ok = await openDownloadsFolder();
    if (!ok) showToast('Could not open Downloads folder');
  });

  $('btn-reveal-latest-file').addEventListener('click', async () => {
    const items = await listSavedDiskFiles(15);
    const latestValid = items.find((i) => i.downloadId && i.exists !== false);
    if (latestValid) {
      const r = await revealSavedFile({ downloadId: latestValid.downloadId, fallbackToDefault: true });
      if (r.missing) showToast('Latest file was moved/removed — opened Downloads folder');
    } else if (settings?.saveMode === 'custom_folder') {
      await refreshCustomFolderContents(true);
      $('custom-folder-files-section')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      showToast('Showing files inside your linked PC folder');
    } else {
      await openDownloadsFolder();
      showToast('Opened Downloads folder');
    }
  });

  $('btn-refresh-disk-files').addEventListener('click', async () => {
    await refreshCustomFolderContents(false);
    await refreshSavedFilesList();
    showToast('Refreshed local file status');
  });
  $('saved-files-search').addEventListener('input', () => refreshSavedFilesList());

  $('btn-clear-missing-logs').addEventListener('click', async () => {
    const removed = await pruneMissingExportHistory();
    await refreshSavedFilesList();
    showToast(removed > 0 ? `Cleared ${removed} moved/missing log entr${removed === 1 ? 'y' : 'ies'}` : 'No moved or missing entries found');
  });

  $('btn-clear-export-log').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Clear All Saved File Logs',
      message: 'Remove all saved file log entries from history? Your actual files on disk will not be deleted.',
      confirmText: 'Clear All Logs',
      danger: false
    });
    if (!ok) return;
    await eraseAllExtensionDownloadLogs();
    await refreshSavedFilesList();
    showToast('All saved file logs cleared');
  });

  $('saved-files-list').addEventListener('click', async (e) => {
    const revealBtn = e.target.closest('[data-reveal-dl]');
    if (revealBtn) {
      const r = await revealSavedFile({ downloadId: Number(revealBtn.dataset.revealDl), fallbackToDefault: true });
      if (r.missing) {
        showToast('File was moved or deleted — opened Downloads folder.');
        await refreshSavedFilesList();
      }
      return;
    }
    const openBtn = e.target.closest('[data-open-dl]');
    if (openBtn) {
      const ok = await openSavedFile(Number(openBtn.dataset.openDl));
      if (!ok) {
        showToast('File no longer exists at that location.');
        await refreshSavedFilesList();
      }
      return;
    }
    const copyBtn = e.target.closest('[data-copy-path]');
    if (copyBtn) {
      await navigator.clipboard.writeText(copyBtn.dataset.copyPath || '');
      showToast('Path copied to clipboard');
      return;
    }
    const delBtn = e.target.closest('[data-del-idx]');
    if (delBtn) {
      const entry = currentSavedDiskItems[Number(delBtn.dataset.delIdx)];
      if (entry) {
        await removeSavedFileEntry(entry);
        await refreshSavedFilesList();
        showToast('Removed log entry');
      }
    }
  });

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
