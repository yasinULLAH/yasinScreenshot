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

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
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
    let count = 0;
    for (const id of selectedIds) {
      const item = await getCapture(id);
      if (item && item.blob) {
        triggerDownload(item.blob, buildFilename(settings?.filenameTemplate, getFileExt(item), { title: item.title, url: item.url }));
        count++;
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    showToast(`Downloaded ${count} file${count === 1 ? '' : 's'}!`);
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
  $('lb-download').addEventListener('click', () => {
    if (!lightboxItem || !lightboxItem.blob) return;
    triggerDownload(lightboxItem.blob, buildFilename(settings?.filenameTemplate, getFileExt(lightboxItem), { title: lightboxItem.title, url: lightboxItem.url }));
    showToast('Downloaded locally!');
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('lightbox-modal').classList.contains('hidden')) {
      closeLightbox();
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
      const item = await getCapture(dlBtn.dataset.dl);
      if (item && item.blob) {
        triggerDownload(item.blob, buildFilename(settings?.filenameTemplate, getFileExt(item), { title: item.title, url: item.url }));
        showToast('Downloaded locally!');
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
