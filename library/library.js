/**
 * Yasin Screenshot — My Local Library Controller
 */
import { getSettings, applyTheme, formatBytes, formatDuration, formatDateTime, buildFilename } from '../lib/settings.js';
import { listCaptures, getStorageStats, saveCapture, updateCaptureMeta, deleteCapture, clearAllCaptures } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

let settings = null;
let currentFilter = 'all';

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2300);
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

async function refreshLibrary() {
  const stats = await getStorageStats();
  $('cnt-all').textContent = String(stats.totalCount);
  $('cnt-img').textContent = String(stats.imageCount);
  $('cnt-vid').textContent = String(stats.videoCount);
  $('storage-summary').textContent = `${stats.totalCount} local item${stats.totalCount === 1 ? '' : 's'} • ${formatBytes(stats.totalBytes)} used on device`;

  const items = await listCaptures({
    type: currentFilter === 'image' || currentFilter === 'video' ? currentFilter : 'all',
    starredOnly: currentFilter === 'starred',
    search: $('search-input').value,
    sort: $('sort-select').value
  });

  const grid = $('cards-grid');
  grid.innerHTML = '';

  if (items.length === 0) {
    $('empty-state').classList.remove('hidden');
    return;
  }
  $('empty-state').classList.add('hidden');

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'cap-card';

    const metaParts = [
      item.type === 'video' ? formatDuration(item.duration) : `${item.width || 0}×${item.height || 0}`,
      formatBytes(item.size || 0),
      formatDateTime(item.createdAt, 'YYYY-MM-DD HH:mm')
    ];

    const thumbSrc = item.thumbnailDataUrl || (item.type === 'image' && item.blob ? URL.createObjectURL(item.blob) : '../icons/icon128.png');

    card.innerHTML = `
      <div class="cap-thumb-wrap" data-open="${item.id}" data-type="${item.type}">
        <img class="cap-thumb" src="${thumbSrc}" alt="">
        <span class="type-badge">${item.type === 'video' ? 'Video' : 'Image'}</span>
        <button class="star-btn ${item.starred ? 'starred' : ''}" data-star="${item.id}" title="Toggle Star">★</button>
      </div>
      <div class="cap-body">
        <div class="cap-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
        <div class="cap-meta">${metaParts.join(' • ')}</div>
        <div class="cap-actions">
          <button class="btn btn-primary" data-open="${item.id}" data-type="${item.type}">Edit</button>
          <button class="btn" data-dl="${item.id}">Save</button>
          <button class="btn" data-rename="${item.id}">Rename</button>
          <button class="btn btn-ghost" data-del="${item.id}" style="color:var(--danger);">Del</button>
        </div>
      </div>
    `;

    grid.appendChild(card);
  }
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function handleImportFile(file) {
  if (!file) return;
  const isVideo = file.type.startsWith('video/');
  const title = file.name.replace(/\.[^.]+$/, '');
  let thumb = '';
  let w = 0, h = 0;

  if (!isVideo && file.type.startsWith('image/')) {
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
    mimeType: file.type,
    blob: file,
    thumbnailDataUrl: thumb
  });
  showToast(`Imported "${title}" to Local Library!`);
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

  $('btn-import-file').addEventListener('click', () => $('import-input').click());
  $('import-input').addEventListener('change', (e) => {
    handleImportFile(e.target.files?.[0]);
    e.target.value = '';
  });

  $('btn-open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());

  $('btn-clear-all').addEventListener('click', async () => {
    if (!confirm('Delete ALL local screenshots and recordings from this browser?')) return;
    await clearAllCaptures();
    showToast('Cleared local library');
    refreshLibrary();
  });

  $('cards-grid').addEventListener('click', async (e) => {
    const starBtn = e.target.closest('[data-star]');
    if (starBtn) {
      e.stopPropagation();
      const id = starBtn.dataset.star;
      const isStarred = starBtn.classList.contains('starred');
      await updateCaptureMeta(id, { starred: !isStarred });
      refreshLibrary();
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
      const items = await listCaptures();
      const item = items.find((x) => x.id === dlBtn.dataset.dl);
      if (item && item.blob) {
        const ext = item.type === 'video'
          ? ((item.mimeType || '').includes('mp4') ? 'mp4' : 'webm')
          : 'png';
        triggerDownload(item.blob, buildFilename(settings?.filenameTemplate, ext, { title: item.title, url: item.url }));
        showToast('Downloaded locally!');
      }
      return;
    }

    const renBtn = e.target.closest('[data-rename]');
    if (renBtn) {
      const items = await listCaptures();
      const item = items.find((x) => x.id === renBtn.dataset.rename);
      if (item) {
        const next = prompt('Rename capture:', item.title);
        if (next && next.trim()) {
          await updateCaptureMeta(item.id, { title: next.trim() });
          refreshLibrary();
        }
      }
      return;
    }

    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      if (!confirm('Delete this capture?')) return;
      await deleteCapture(delBtn.dataset.del);
      showToast('Deleted');
      refreshLibrary();
    }
  });

  await refreshLibrary();
}

init();
