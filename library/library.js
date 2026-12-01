/**
 * Yasin Screenshot v2.0 — My Local Library Controller
 * Fixes:
 * - Revokes all created Blob Object URLs on every refresh & lightbox close (zero memory leak).
 * - Uses direct getCapture(id) lookups instead of full-table scans.
 * - Replaces native prompt()/confirm() with custom modal dialogs.
 * - Adds Batch Multi-Select, Tags & Tag Filtering, Quick Lightbox Preview, and Video Import Thumbnails.
 */
import {
  getSettings,
  applyTheme,
  formatBytes,
  formatDuration,
  formatDateTime,
  buildFilename,
  showConfirmDialog,
  showPromptDialog
} from '../lib/settings.js';
import {
  listCaptures,
  getCapture,
  getAllTags,
  getStorageStats,
  saveCapture,
  updateCaptureMeta,
  deleteCapture,
  batchDeleteCaptures,
  clearAllCaptures
} from '../lib/storage.js';
import {
  saveFileToDestination,
  describeSaveLocation,
  revealSavedFile,
  openSavedFile,
  openDownloadsFolder,
  listSavedDiskFiles,
  ensureCustomFolderAccessIfSelected,
  verifyCustomFolderPermission,
  removeSavedFileEntry,
  pruneMissingExportHistory,
  eraseAllExtensionDownloadLogs
} from '../lib/save_location.js';

const $ = (id) => document.getElementById(id);

let settings = null;
let currentFilter = 'all';
let currentTag = '';
let selectedIds = new Set();
let visibleItemIds = [];
let activeObjectUrls = [];
let lightboxUrl = null;
let lightboxItem = null;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function revokeAllGridUrls() {
  for (const u of activeObjectUrls) {
    URL.revokeObjectURL(u);
  }
  activeObjectUrls = [];
}

let currentModalDiskItems = [];

async function saveCaptureToDisk(item, { forceAsk = false } = {}) {
  if (!item || !item.blob) return null;
  if (!forceAsk && settings?.saveMode === 'custom_folder') {
    await ensureCustomFolderAccessIfSelected(settings);
  }
  settings = await getSettings();
  if (!forceAsk && settings?.saveMode === 'custom_folder') {
    await ensureCustomFolderAccessIfSelected(settings);
  }
  const ext = getFileExt(item);
  const filename = buildFilename(settings?.filenameTemplate, ext, { title: item.title, url: item.url });
  const category = item.type === 'video' ? 'video' : (ext === 'gif' ? 'gif' : 'image');
  let res = await saveFileToDestination({
    blob: item.blob,
    baseFilename: filename,
    category,
    settings,
    captureId: item.id,
    title: item.title,
    mimeType: item.mimeType || '',
    forceAsk
  });
  if (res.needsPermission) {
    const ok = await showConfirmDialog({
      title: 'Folder Write Access Needed',
      message: `Allow Yasin Screenshot to save "${filename}" into your linked PC folder "${res.folderName || 'Custom Folder'}"?`,
      confirmText: 'Grant Access & Save'
    });
    if (ok) {
      await verifyCustomFolderPermission(true);
    }
    res = await saveFileToDestination({
      blob: item.blob,
      baseFilename: filename,
      category,
      settings,
      captureId: item.id,
      title: item.title,
      mimeType: item.mimeType || '',
      forceAsk,
      allowFallback: true
    });
  }
  return res;
}

function updateSaveLocationBadge() {
  const desc = describeSaveLocation(settings);
  $('lib-save-loc-pill').textContent = `Saving to: ${desc.shortLabel}`;
  $('lib-save-loc-pill').title = desc.detail;
}

async function renderDiskFilesModal() {
  settings = await getSettings();
  updateSaveLocationBadge();
  const desc = describeSaveLocation(settings);
  $('disk-modal-sub').textContent = `Destination: ${desc.detail}`;
  const query = ($('disk-modal-search').value || '').trim().toLowerCase();
  const list = await listSavedDiskFiles(80);
  const filtered = query
    ? list.filter((f) => (f.fileName || '').toLowerCase().includes(query) || (f.fullPath || '').toLowerCase().includes(query))
    : list;

  currentModalDiskItems = filtered;
  const container = $('disk-modal-list');
  container.innerHTML = '';
  if (filtered.length === 0) {
    container.innerHTML = '<div class="lb-meta">No saved local files found yet. Save or export a capture to see its exact path here.</div>';
    return;
  }

  for (let i = 0; i < filtered.length; i++) {
    const entry = filtered[i];
    const isMissing = entry.exists === false;
    const canReveal = Boolean(entry.downloadId && !isMissing);
    const statusText = isMissing
      ? ' • Moved / Removed'
      : (entry.saveMethod === 'custom_folder' ? ' • PC Folder' : ' • Saved');
    const row = document.createElement('div');
    row.className = 'disk-file-row';
    row.innerHTML = `
      <div class="disk-file-info">
        <div class="disk-file-name">${escapeHtml(entry.fileName || entry.title)}</div>
        <div class="disk-file-path">${escapeHtml(entry.fullPath || entry.relativePath)}</div>
        <div class="disk-file-meta">${escapeHtml((entry.mediaType || 'file').toUpperCase())} • ${formatBytes(entry.size || 0)} • ${formatDateTime(entry.savedAt || Date.now(), 'YYYY-MM-DD HH:mm:ss')}${statusText}</div>
      </div>
      <div class="disk-file-actions">
        ${canReveal ? `<button type="button" class="btn btn-sm" data-modal-reveal="${entry.downloadId}">Show in Folder</button>` : ''}
        ${canReveal ? `<button type="button" class="btn btn-sm" data-modal-open="${entry.downloadId}">Open</button>` : ''}
        <button type="button" class="btn btn-sm" data-modal-copy="${escapeHtml(entry.fullPath || entry.relativePath)}">Copy Path</button>
        <button type="button" class="btn btn-ghost btn-sm" data-modal-del="${i}" title="Remove log entry">✕</button>
      </div>
    `;
    container.appendChild(row);
  }
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateBatchBar() {
  const count = selectedIds.size;
  $('batch-bar').classList.toggle('hidden', count === 0);
  $('batch-count').textContent = `${count} item${count === 1 ? '' : 's'} selected`;
}

async function refreshTagStrip() {
  const tags = await getAllTags();
  const strip = $('tag-strip');
  if (tags.length === 0) {
    strip.classList.add('hidden');
    currentTag = '';
    return;
  }
  strip.classList.remove('hidden');
  strip.innerHTML = '';

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'tag-pill' + (currentTag === '' ? ' active' : '');
  allBtn.textContent = 'All Tags';
  allBtn.addEventListener('click', () => { currentTag = ''; refreshLibrary(); });
  strip.appendChild(allBtn);

  for (const t of tags) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag-pill' + (currentTag === t.name ? ' active' : '');
    btn.textContent = `#${t.name} (${t.count})`;
    btn.addEventListener('click', () => {
      currentTag = currentTag === t.name ? '' : t.name;
      refreshLibrary();
    });
    strip.appendChild(btn);
  }
}

async function refreshLibrary() {
  revokeAllGridUrls();
  const stats = await getStorageStats();
  $('cnt-all').textContent = String(stats.totalCount);
  $('cnt-img').textContent = String(stats.imageCount);
  $('cnt-vid').textContent = String(stats.videoCount);
  $('cnt-star').textContent = String(stats.starredCount || 0);
  $('storage-summary').textContent = `${stats.totalCount} local item${stats.totalCount === 1 ? '' : 's'} • ${formatBytes(stats.totalBytes)} used on device`;
  updateSaveLocationBadge();

  await refreshTagStrip();

  const items = await listCaptures({
    type: currentFilter === 'image' || currentFilter === 'video' ? currentFilter : 'all',
    starredOnly: currentFilter === 'starred',
    tag: currentTag,
    search: $('search-input').value,
    sort: $('sort-select').value
  });

  visibleItemIds = items.map((x) => x.id);
  const existingSet = new Set(visibleItemIds);
  for (const sid of [...selectedIds]) {
    if (!existingSet.has(sid) && currentFilter === 'all' && !currentTag && !$('search-input').value.trim()) {
      selectedIds.delete(sid);
    }
  }
  const grid = $('cards-grid');
  grid.innerHTML = '';

  if (items.length === 0) {
    $('empty-state').classList.remove('hidden');
    updateBatchBar();
    return;
  }
  $('empty-state').classList.add('hidden');

  for (const item of items) {
    const card = document.createElement('article');
    const isSel = selectedIds.has(item.id);
    card.className = 'cap-card' + (isSel ? ' selected' : '');

    const metaParts = [
      item.type === 'video' ? formatDuration(item.duration) : `${item.width || 0}×${item.height || 0}`,
      formatBytes(item.size || 0),
      formatDateTime(item.createdAt, 'YYYY-MM-DD HH:mm')
    ];

    let thumbSrc = item.thumbnailDataUrl || '../icons/icon128.png';
    if (!item.thumbnailDataUrl && item.type === 'image' && item.blob) {
      thumbSrc = URL.createObjectURL(item.blob);
      activeObjectUrls.push(thumbSrc);
    }

    const tagsHtml = (item.tags || []).slice(0, 3)
      .map((t) => `<span class="mini-tag">#${escapeHtml(t)}</span>`)
      .join('');

    card.innerHTML = `
      <div class="cap-thumb-wrap" data-preview="${item.id}">
        <img class="cap-thumb" src="${thumbSrc}" alt="">
        <label class="select-chk-wrap" title="Select item">
          <input type="checkbox" class="select-chk" data-select="${item.id}" ${isSel ? 'checked' : ''}>
        </label>
        <span class="type-badge">${item.type === 'video' ? 'Video' : (item.mimeType === 'image/gif' ? 'GIF' : 'Image')}</span>
        <button class="star-btn ${item.starred ? 'starred' : ''}" data-star="${item.id}" title="Toggle Star">★</button>
      </div>
      <div class="cap-body">
        <div class="cap-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
        <div class="cap-meta">${metaParts.join(' • ')}</div>
        ${item.lastSavedPath ? `<div class="cap-saved-row"><span class="cap-saved-path" title="${escapeHtml(item.lastSavedPath)}">${escapeHtml(item.lastSavedPath)}</span><button type="button" class="cap-locate-btn" data-reveal-item="${item.id}">Locate</button></div>` : ''}
        ${tagsHtml ? `<div class="cap-tags">${tagsHtml}</div>` : ''}
        <div class="cap-actions">
          <button class="btn btn-primary btn-sm" data-open="${item.id}" data-type="${item.type}">Edit</button>
          <button class="btn btn-sm" data-dl="${item.id}">Save</button>
          <button class="btn btn-sm" data-tag="${item.id}" title="Manage Tags">Tags</button>
          <button class="btn btn-sm" data-rename="${item.id}">Rename</button>
          <button class="btn btn-ghost btn-sm" data-del="${item.id}" style="color:var(--danger);">Del</button>
        </div>
      </div>
    `;

    grid.appendChild(card);
  }
  updateBatchBar();
}

function getFileExt(item) {
  if (item.type === 'video') return (item.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
  if ((item.mimeType || '').includes('gif')) return 'gif';
  if ((item.mimeType || '').includes('jpeg')) return 'jpg';
  if ((item.mimeType || '').includes('webp')) return 'webp';
  return 'png';
}

// --- Lightbox Preview ---
async function openLightbox(id) {
  const item = await getCapture(id);
  if (!item || !item.blob) return;
  closeLightbox();
  lightboxItem = item;
  lightboxUrl = URL.createObjectURL(item.blob);

  $('lb-title').textContent = item.title || 'Untitled';
  $('lb-meta').textContent = `${item.type === 'video' ? formatDuration(item.duration) : `${item.width || 0}×${item.height || 0}`} • ${formatBytes(item.size || item.blob.size)} • ${formatDateTime(item.createdAt, 'YYYY-MM-DD HH:mm')}`;

  const body = $('lb-body');
  body.innerHTML = '';
  if (item.type === 'video') {
    const vid = document.createElement('video');
    vid.src = lightboxUrl;
    vid.controls = true;
    vid.autoplay = true;
    vid.playsInline = true;
    body.appendChild(vid);
  } else {
    const img = document.createElement('img');
    img.src = lightboxUrl;
    img.alt = item.title || '';
    body.appendChild(img);
  }

  $('lightbox-modal').classList.remove('hidden');
}

function closeLightbox() {
  $('lightbox-modal').classList.add('hidden');
  $('lb-body').innerHTML = '';
  if (lightboxUrl) {
    URL.revokeObjectURL(lightboxUrl);
    lightboxUrl = null;
  }
  lightboxItem = null;
}

async function generateVideoThumbnail(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    let settled = false;
    const done = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(res);
    };
    const captureFrame = () => {
      try {
        const w = v.videoWidth || 640;
        const h = v.videoHeight || 360;
        const s = Math.min(1, 360 / Math.max(w, h, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * s));
        c.height = Math.max(1, Math.round(h * s));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        done({
          thumb: c.toDataURL('image/jpeg', 0.76),
          w,
          h,
          duration: Number.isFinite(v.duration) ? Math.round(v.duration) : 0
        });
      } catch {
        done({ thumb: '', w: 0, h: 0, duration: 0 });
      }
    };
    const timer = setTimeout(() => {
      if (v.videoWidth > 0) captureFrame();
      else done({ thumb: '', w: 0, h: 0, duration: 0 });
    }, 3000);
    v.onloadeddata = () => {
      const targetT = Number.isFinite(v.duration) && v.duration > 1 ? 0.5 : 0;
      if (targetT > 0) {
        v.onseeked = captureFrame;
        v.currentTime = targetT;
      } else {
        captureFrame();
      }
    };
    v.onerror = () => done({ thumb: '', w: 0, h: 0, duration: 0 });
  });
}

async function handleImportFiles(fileList) {
  const files = [...(fileList || [])];
  if (files.length === 0) return;

  for (const file of files) {
    const isVideo = file.type.startsWith('video/');
    const title = file.name.replace(/\.[^.]+$/, '');
    let thumb = '';
    let w = 0;
    let h = 0;
    let duration = 0;

    if (isVideo) {
      const info = await generateVideoThumbnail(file);
      thumb = info.thumb;
      w = info.w;
      h = info.h;
      duration = info.duration;
    } else if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          w = img.naturalWidth;
          h = img.naturalHeight;
          const c = document.createElement('canvas');
          const s = Math.min(1, 360 / Math.max(w, h, 1));
          c.width = Math.max(1, Math.round(w * s));
          c.height = Math.max(1, Math.round(h * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          thumb = c.toDataURL('image/jpeg', 0.78);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
        img.src = url;
      });
    }

    await saveCapture({
      type: isVideo ? 'video' : 'image',
      title,
      url: 'Imported Local File',
      createdAt: Date.now(),
      width: w,
      height: h,
      duration,
      mimeType: file.type,
      blob: file,
      thumbnailDataUrl: thumb
    });
  }

  showToast(`Imported ${files.length} file${files.length === 1 ? '' : 's'} to Local Library!`);
  refreshLibrary();
}

async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);

  $('filter-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-tab');
    if (!btn) return;
    currentFilter = btn.dataset.filter;
    document.querySelectorAll('.filter-tab').forEach((b) => b.classList.toggle('active', b === btn));
    refreshLibrary();
  });

  $('search-input').addEventListener('input', refreshLibrary);
  $('sort-select').addEventListener('change', refreshLibrary);

  $('btn-new-record').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('recorder/recorder.html?mode=desktop');
  });
  $('btn-open-editor').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('editor/editor.html?mode=local');
  });

  $('btn-import-file').addEventListener('click', () => $('import-input').click());
  $('import-input').addEventListener('change', (e) => {
    handleImportFiles(e.target.files);
    e.target.value = '';
  });

  $('btn-open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('btn-lib-change-loc').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' }));
  $('btn-lib-open-folder').addEventListener('click', async () => {
    settings = await getSettings();
    if (settings?.saveMode === 'custom_folder') {
      chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' });
      return;
    }
    const items = await listSavedDiskFiles(10);
    const validDl = items.find((i) => i.downloadId && i.exists !== false);
    if (validDl) {
      await revealSavedFile({ downloadId: validDl.downloadId, fallbackToDefault: true });
    } else {
      await openDownloadsFolder();
    }
  });
  $('btn-lib-disk-files').addEventListener('click', async () => {
    await renderDiskFilesModal();
    $('disk-files-modal').classList.remove('hidden');
  });
  $('btn-disk-close').addEventListener('click', () => $('disk-files-modal').classList.add('hidden'));
  $('disk-files-modal').addEventListener('click', (e) => {
    if (e.target === $('disk-files-modal')) $('disk-files-modal').classList.add('hidden');
  });
  $('btn-disk-open-folder').addEventListener('click', () => openDownloadsFolder());
  $('btn-disk-clear-missing').addEventListener('click', async () => {
    const removed = await pruneMissingExportHistory();
    await renderDiskFilesModal();
    showToast(removed > 0 ? `Cleared ${removed} moved/missing entries` : 'No missing entries found');
  });
  $('btn-disk-clear-all').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Clear Saved File Logs',
      message: 'Remove all saved file history logs? Your actual files on disk will not be deleted.',
      confirmText: 'Clear Logs',
      danger: false
    });
    if (!ok) return;
    await eraseAllExtensionDownloadLogs();
    await renderDiskFilesModal();
    showToast('Saved file logs cleared');
  });
  $('btn-disk-change-loc').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS_STORAGE' }));
  $('disk-modal-search').addEventListener('input', () => renderDiskFilesModal());
  $('disk-modal-list').addEventListener('click', async (e) => {
    const rev = e.target.closest('[data-modal-reveal]');
    if (rev) {
      const r = await revealSavedFile({ downloadId: Number(rev.dataset.modalReveal), fallbackToDefault: true });
      if (r.missing) {
        showToast('File moved or deleted — opened Downloads folder');
        await renderDiskFilesModal();
      }
      return;
    }
    const op = e.target.closest('[data-modal-open]');
    if (op) {
      const ok = await openSavedFile(Number(op.dataset.modalOpen));
      if (!ok) {
        showToast('File no longer exists at that location');
        await renderDiskFilesModal();
      }
      return;
    }
    const cp = e.target.closest('[data-modal-copy]');
    if (cp) {
      await navigator.clipboard.writeText(cp.dataset.modalCopy || '');
      showToast('Path copied to clipboard');
      return;
    }
    const delBtn = e.target.closest('[data-modal-del]');
    if (delBtn) {
      const entry = currentModalDiskItems[Number(delBtn.dataset.modalDel)];
      if (entry) {
        await removeSavedFileEntry(entry);
        await renderDiskFilesModal();
        showToast('Removed log entry');
      }
    }
  });

  $('btn-clear-all').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Clear Local Library',
      message: 'Delete ALL local screenshots and recordings from this browser? This cannot be undone.',
      confirmText: 'Delete All',
      danger: true
    });
    if (!ok) return;
    await clearAllCaptures();
    selectedIds.clear();
    showToast('Cleared local library');
    refreshLibrary();
  });

  // Batch controls
  $('btn-batch-all').addEventListener('click', () => {
    visibleItemIds.forEach((id) => selectedIds.add(id));
    refreshLibrary();
  });
  $('btn-batch-clear').addEventListener('click', () => {
    selectedIds.clear();
    refreshLibrary();
  });
  $('btn-batch-dl').addEventListener('click', async () => {
    if (settings?.saveMode === 'custom_folder') {
      await ensureCustomFolderAccessIfSelected(settings);
    }
    settings = await getSettings();
    let count = 0;
    for (const id of selectedIds) {
      const item = await getCapture(id);
      if (item && item.blob) {
        const res = await saveCaptureToDisk(item);
        if (res?.canceled) break;
        if (res?.ok) count++;
        await new Promise((r) => setTimeout(r, 140));
      }
    }
    showToast(`Saved ${count} file${count === 1 ? '' : 's'} locally!`);
    refreshLibrary();
  });
  $('btn-batch-del').addEventListener('click', async () => {
    const ok = await showConfirmDialog({
      title: 'Delete Selected Items',
      message: `Permanently delete ${selectedIds.size} selected capture${selectedIds.size === 1 ? '' : 's'}?`,
      confirmText: 'Delete Selected',
      danger: true
    });
    if (!ok) return;
    await batchDeleteCaptures([...selectedIds]);
    selectedIds.clear();
    showToast('Deleted selected items');
    refreshLibrary();
  });

  // Lightbox actions
  $('lb-close').addEventListener('click', closeLightbox);
  $('lightbox-modal').addEventListener('click', (e) => {
    if (e.target === $('lightbox-modal')) closeLightbox();
  });
  $('lb-edit').addEventListener('click', () => {
    if (!lightboxItem) return;
    const page = lightboxItem.type === 'video' ? 'video_editor/video_editor.html' : 'editor/editor.html';
    location.href = chrome.runtime.getURL(`${page}?id=${encodeURIComponent(lightboxItem.id)}`);
  });
  $('lb-download').addEventListener('click', async () => {
    if (!lightboxItem || !lightboxItem.blob) return;
    const res = await saveCaptureToDisk(lightboxItem);
    if (res?.ok) {
      showToast(`Saved to: ${res.fullPath || res.fileName}`);
      refreshLibrary();
    }
  });
  $('lb-save-as').addEventListener('click', async () => {
    if (!lightboxItem || !lightboxItem.blob) return;
    const res = await saveCaptureToDisk(lightboxItem, { forceAsk: true });
    if (res?.ok) {
      showToast(`Saved to: ${res.fullPath || res.fileName}`);
      refreshLibrary();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('lightbox-modal').classList.contains('hidden')) closeLightbox();
      if (!$('disk-files-modal').classList.contains('hidden')) $('disk-files-modal').classList.add('hidden');
    }
  });

  // Grid delegation
  $('cards-grid').addEventListener('change', (e) => {
    const chk = e.target.closest('[data-select]');
    if (!chk) return;
    const id = chk.dataset.select;
    if (chk.checked) selectedIds.add(id);
    else selectedIds.delete(id);
    chk.closest('.cap-card')?.classList.toggle('selected', chk.checked);
    updateBatchBar();
  });

  $('cards-grid').addEventListener('click', async (e) => {
    if (e.target.closest('.select-chk-wrap')) return;

    const starBtn = e.target.closest('[data-star]');
    if (starBtn) {
      e.stopPropagation();
      const id = starBtn.dataset.star;
      const isStarred = starBtn.classList.contains('starred');
      await updateCaptureMeta(id, { starred: !isStarred });
      refreshLibrary();
      return;
    }

    const previewEl = e.target.closest('[data-preview]');
    if (previewEl) {
      openLightbox(previewEl.dataset.preview);
      return;
    }

    const openEl = e.target.closest('[data-open]');
    if (openEl) {
      const id = openEl.dataset.open;
      const type = openEl.dataset.type;
      const page = type === 'video' ? 'video_editor/video_editor.html' : 'editor/editor.html';
      location.href = chrome.runtime.getURL(`${page}?id=${encodeURIComponent(id)}`);
      return;
    }

    const dlBtn = e.target.closest('[data-dl]');
    if (dlBtn) {
      if (settings?.saveMode === 'custom_folder') {
        await ensureCustomFolderAccessIfSelected(settings);
      }
      const item = await getCapture(dlBtn.dataset.dl);
      if (item && item.blob) {
        const res = await saveCaptureToDisk(item);
        if (res?.ok) {
          showToast(`Saved: ${res.fullPath || res.fileName}`);
          refreshLibrary();
        }
      }
      return;
    }

    const revBtn = e.target.closest('[data-reveal-item]');
    if (revBtn) {
      const item = await getCapture(revBtn.dataset.revealItem);
      if (item?.lastSaveMethod === 'custom_folder') {
        await navigator.clipboard.writeText(item.lastSavedPath || '').catch(() => {});
        await renderDiskFilesModal();
        $('disk-files-modal').classList.remove('hidden');
        showToast('Opened saved files viewer (path copied)');
        return;
      }
      if (item?.lastDownloadId) {
        const r = await revealSavedFile({ downloadId: item.lastDownloadId, fallbackToDefault: false });
        if (r.missing) {
          await updateCaptureMeta(item.id, { lastSavedPath: '', lastDownloadId: null, lastSaveMethod: '' });
          showToast('Saved file was moved or removed from disk.');
          refreshLibrary();
        }
      } else if (item?.lastSavedPath) {
        await navigator.clipboard.writeText(item.lastSavedPath).catch(() => {});
        showToast(`Saved path copied: ${item.lastSavedPath}`);
      } else {
        await openDownloadsFolder();
      }
      return;
    }

    const tagBtn = e.target.closest('[data-tag]');
    if (tagBtn) {
      const item = await getCapture(tagBtn.dataset.tag);
      if (item) {
        const res = await showPromptDialog({
          title: 'Edit Tags',
          message: 'Enter comma-separated tags (e.g. bug, invoice, tutorial):',
          defaultValue: (item.tags || []).join(', '),
          placeholder: 'bug, design, demo',
          confirmText: 'Save Tags'
        });
        if (res !== null) {
          const tags = res.split(',').map((t) => t.trim()).filter(Boolean);
          await updateCaptureMeta(item.id, { tags });
          showToast('Tags updated');
          refreshLibrary();
        }
      }
      return;
    }

    const renBtn = e.target.closest('[data-rename]');
    if (renBtn) {
      const item = await getCapture(renBtn.dataset.rename);
      if (item) {
        const next = await showPromptDialog({
          title: 'Rename Capture',
          defaultValue: item.title || '',
          confirmText: 'Rename'
        });
        if (next && next.trim()) {
          await updateCaptureMeta(item.id, { title: next.trim() });
          showToast('Renamed');
          refreshLibrary();
        }
      }
      return;
    }

    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      const ok = await showConfirmDialog({
        title: 'Delete Capture',
        message: 'Permanently delete this capture from your local library?',
        confirmText: 'Delete',
        danger: true
      });
      if (!ok) return;
      await deleteCapture(delBtn.dataset.del);
      selectedIds.delete(delBtn.dataset.del);
      showToast('Deleted');
      refreshLibrary();
    }
  });

  window.addEventListener('beforeunload', () => {
    revokeAllGridUrls();
    closeLightbox();
  });

  await refreshLibrary();
}

init();
