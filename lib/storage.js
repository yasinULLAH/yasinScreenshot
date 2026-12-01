/**
 * Yasin Screenshot v2.0 — 100% Local IndexedDB Storage Engine
 * Stores screenshots, video recordings, thumbnails, tags, and staging transfers on-device.
 */

const DB_NAME = 'YasinScreenshotLocalDB';
const DB_VERSION = 2;
const STORE_CAPTURES = 'captures';
const STORE_STAGING = 'staging';
const STORE_HANDLES = 'handles';
const STORE_EXPORTS = 'exportHistory';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
        const store = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('type', 'type', { unique: false });
        store.createIndex('starred', 'starred', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_STAGING)) {
        db.createObjectStore(STORE_STAGING, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        const expStore = db.createObjectStore(STORE_EXPORTS, { keyPath: 'id' });
        expStore.createIndex('savedAt', 'savedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export function generateId(prefix = 'cap') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function saveCapture(record) {
  const db = await openDB();
  const item = {
    id: record.id || generateId(record.type === 'video' ? 'vid' : 'img'),
    type: record.type || 'image', // 'image' | 'video'
    title: record.title || 'Untitled Capture',
    url: record.url || '',
    createdAt: record.createdAt || Date.now(),
    updatedAt: Date.now(),
    width: record.width || 0,
    height: record.height || 0,
    duration: record.duration || 0,
    mimeType: record.mimeType || (record.type === 'video' ? 'video/webm' : 'image/png'),
    size: record.blob ? record.blob.size : (record.size || 0),
    starred: Boolean(record.starred),
    tags: Array.isArray(record.tags)
      ? [...new Set(record.tags.map((t) => String(t).trim()).filter(Boolean))]
      : [],
    blob: record.blob || null,
    thumbnailDataUrl: record.thumbnailDataUrl || '',
    lastSavedPath: record.lastSavedPath || '',
    lastDownloadId: record.lastDownloadId ?? null,
    lastSaveMethod: record.lastSaveMethod || '',
    lastSavedAt: record.lastSavedAt || 0
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    tx.objectStore(STORE_CAPTURES).put(item);
    tx.oncomplete = () => {
      db.close();
      resolve(item);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save capture'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Save capture transaction aborted'));
    };
  });
}

export async function getCapture(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    let result = null;
    const tx = db.transaction(STORE_CAPTURES, 'readonly');
    const req = tx.objectStore(STORE_CAPTURES).get(id);
    req.onsuccess = () => {
      result = req.result || null;
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to get capture'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Get capture aborted'));
    };
  });
}

export async function listCaptures({
  type = 'all',
  starredOnly = false,
  tag = '',
  search = '',
  sort = 'newest',
  limit = 0
} = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    let items = [];
    const tx = db.transaction(STORE_CAPTURES, 'readonly');
    const req = tx.objectStore(STORE_CAPTURES).getAll();
    req.onsuccess = () => {
      items = req.result || [];
    };
    tx.oncomplete = () => {
      db.close();
      if (type !== 'all') {
        items = items.filter((item) => item.type === type);
      }
      if (starredOnly) {
        items = items.filter((item) => item.starred);
      }
      if (tag && tag.trim()) {
        const tg = tag.trim().toLowerCase();
        items = items.filter((item) =>
          (item.tags || []).some((t) => String(t).toLowerCase() === tg)
        );
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        items = items.filter((item) =>
          (item.title || '').toLowerCase().includes(q) ||
          (item.url || '').toLowerCase().includes(q) ||
          (item.tags || []).some((t) => String(t).toLowerCase().includes(q))
        );
      }
      switch (sort) {
        case 'oldest':
          items.sort((a, b) => a.createdAt - b.createdAt);
          break;
        case 'name':
          items.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
          break;
        case 'size':
          items.sort((a, b) => (b.size || 0) - (a.size || 0));
          break;
        case 'newest':
        default:
          items.sort((a, b) => b.createdAt - a.createdAt);
          break;
      }
      if (limit > 0) {
        items = items.slice(0, limit);
      }
      resolve(items);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to list captures'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('List captures aborted'));
    };
  });
}

export async function getAllTags() {
  const items = await listCaptures();
  const map = new Map();
  for (const item of items) {
    for (const t of item.tags || []) {
      const clean = String(t).trim();
      if (clean) map.set(clean, (map.get(clean) || 0) + 1);
    }
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
}

export async function updateCaptureMeta(id, updates) {
  const existing = await getCapture(id);
  if (!existing) return null;
  return saveCapture({ ...existing, ...updates, id });
}

export async function deleteCapture(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    tx.objectStore(STORE_CAPTURES).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete capture'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Delete capture aborted'));
    };
  });
}

export async function batchDeleteCaptures(ids = []) {
  if (!Array.isArray(ids) || ids.length === 0) return 0;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    const store = tx.objectStore(STORE_CAPTURES);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => {
      db.close();
      resolve(ids.length);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to batch delete captures'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Batch delete aborted'));
    };
  });
}

export async function clearAllCaptures() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    tx.objectStore(STORE_CAPTURES).clear();
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear captures'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Clear captures aborted'));
    };
  });
}

export async function getStorageStats() {
  const items = await listCaptures();
  let totalBytes = 0;
  let imageBytes = 0;
  let videoBytes = 0;
  let imageCount = 0;
  let videoCount = 0;
  let starredCount = 0;
  for (const item of items) {
    const bytes = item.size || 0;
    totalBytes += bytes;
    if (item.type === 'video') {
      videoCount++;
      videoBytes += bytes;
    } else {
      imageCount++;
      imageBytes += bytes;
    }
    if (item.starred) starredCount++;
  }
  return { totalCount: items.length, imageCount, videoCount, starredCount, totalBytes, imageBytes, videoBytes };
}

// Staging store for passing large payloads between service worker / content / editor
export async function putStaging(payload) {
  const db = await openDB();
  const id = payload.id || generateId('stg');
  const record = { ...payload, id, createdAt: Date.now() };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STAGING, 'readwrite');
    tx.objectStore(STORE_STAGING).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(id);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store staging payload'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Put staging aborted'));
    };
  });
}

export async function takeStaging(id, keep = false) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    let data = null;
    const tx = db.transaction(STORE_STAGING, keep ? 'readonly' : 'readwrite');
    const store = tx.objectStore(STORE_STAGING);
    const req = store.get(id);
    req.onsuccess = () => {
      data = req.result || null;
      if (!keep && data) {
        store.delete(id);
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(data);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to read staging payload'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Take staging aborted'));
    };
  });
}

export async function pruneOldStaging(maxAgeMs = 3600_000) {
  const db = await openDB();
  const cutoff = Date.now() - maxAgeMs;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_STAGING, 'readwrite');
    const store = tx.objectStore(STORE_STAGING);
    const req = store.getAll();
    req.onsuccess = () => {
      for (const item of req.result || []) {
        if ((item.createdAt || 0) < cutoff) {
          store.delete(item.id);
        }
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      resolve(false);
    };
    tx.onabort = () => {
      db.close();
      resolve(false);
    };
  });
}

export async function saveDirectoryHandle(handle, key = 'customSaveDir') {
  if (!handle) return false;
  const db = await openDB();
  const record = { id: key, handle, name: handle.name || 'Custom Folder', updatedAt: Date.now() };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    tx.objectStore(STORE_HANDLES).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save directory handle'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Save directory handle aborted'));
    };
  });
}

export async function getDirectoryHandle(key = 'customSaveDir') {
  const db = await openDB();
  return new Promise((resolve) => {
    let rec = null;
    const tx = db.transaction(STORE_HANDLES, 'readonly');
    const req = tx.objectStore(STORE_HANDLES).get(key);
    req.onsuccess = () => {
      rec = req.result || null;
    };
    tx.oncomplete = () => {
      db.close();
      resolve(rec);
    };
    tx.onerror = () => {
      db.close();
      resolve(null);
    };
    tx.onabort = () => {
      db.close();
      resolve(null);
    };
  });
}

export async function clearDirectoryHandle(key = 'customSaveDir') {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    tx.objectStore(STORE_HANDLES).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      resolve(false);
    };
    tx.onabort = () => {
      db.close();
      resolve(false);
    };
  });
}

export async function recordExportEntry(entry) {
  const db = await openDB();
  const item = {
    id: entry.id || generateId('exp'),
    captureId: entry.captureId || null,
    title: entry.title || entry.fileName || 'Local Export',
    fileName: entry.fileName || '',
    relativePath: entry.relativePath || '',
    fullPath: entry.fullPath || '',
    downloadId: entry.downloadId ?? null,
    saveMethod: entry.saveMethod || 'downloads',
    folderName: entry.folderName || '',
    mediaType: entry.mediaType || 'image',
    mimeType: entry.mimeType || '',
    size: Number(entry.size) || 0,
    savedAt: entry.savedAt || Date.now()
  };

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_EXPORTS, 'readwrite');
    const store = tx.objectStore(STORE_EXPORTS);
    store.put(item);
    const allReq = store.getAll();
    allReq.onsuccess = () => {
      const list = (allReq.result || []).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      if (list.length > 200) {
        for (const extra of list.slice(200)) {
          store.delete(extra.id);
        }
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(item);
    };
    tx.onerror = () => {
      db.close();
      resolve(item);
    };
    tx.onabort = () => {
      db.close();
      resolve(item);
    };
  });
}

export async function listExportHistory(limit = 100) {
  const db = await openDB();
  return new Promise((resolve) => {
    let items = [];
    const tx = db.transaction(STORE_EXPORTS, 'readonly');
    const req = tx.objectStore(STORE_EXPORTS).getAll();
    req.onsuccess = () => {
      items = (req.result || []).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      if (limit > 0) items = items.slice(0, limit);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(items);
    };
    tx.onerror = () => {
      db.close();
      resolve([]);
    };
    tx.onabort = () => {
      db.close();
      resolve([]);
    };
  });
}

export async function deleteExportEntry(id) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_EXPORTS, 'readwrite');
    tx.objectStore(STORE_EXPORTS).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      resolve(false);
    };
    tx.onabort = () => {
      db.close();
      resolve(false);
    };
  });
}

export async function clearExportHistory() {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_EXPORTS, 'readwrite');
    tx.objectStore(STORE_EXPORTS).clear();
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      resolve(false);
    };
    tx.onabort = () => {
      db.close();
      resolve(false);
    };
  });
}
