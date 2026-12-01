/**
 * Yasin Screenshot — 100% Local IndexedDB Storage Engine
 * Stores screenshots, video recordings, thumbnails, and staging transfers on-device.
 */

const DB_NAME = 'YasinScreenshotLocalDB';
const DB_VERSION = 1;
const STORE_CAPTURES = 'captures';
const STORE_STAGING = 'staging';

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
    tags: Array.isArray(record.tags) ? record.tags : [],
    blob: record.blob || null,
    thumbnailDataUrl: record.thumbnailDataUrl || ''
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
  });
}

export async function getCapture(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readonly');
    const req = tx.objectStore(STORE_CAPTURES).get(id);
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to get capture'));
    };
  });
}

export async function listCaptures({ type = 'all', starredOnly = false, search = '', sort = 'newest' } = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readonly');
    const req = tx.objectStore(STORE_CAPTURES).getAll();
    req.onsuccess = () => {
      db.close();
      let items = req.result || [];
      if (type !== 'all') {
        items = items.filter((item) => item.type === type);
      }
      if (starredOnly) {
        items = items.filter((item) => item.starred);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        items = items.filter((item) =>
          (item.title || '').toLowerCase().includes(q) ||
          (item.url || '').toLowerCase().includes(q) ||
          (item.tags || []).some((t) => t.toLowerCase().includes(q))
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
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to list captures'));
    };
  });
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
  });
}

export async function getStorageStats() {
  const items = await listCaptures();
  let totalBytes = 0;
  let imageCount = 0;
  let videoCount = 0;
  for (const item of items) {
    totalBytes += item.size || 0;
    if (item.type === 'video') videoCount++;
    else imageCount++;
  }
  return { totalCount: items.length, imageCount, videoCount, totalBytes };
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
  });
}

export async function takeStaging(id, keep = false) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STAGING, keep ? 'readonly' : 'readwrite');
    const store = tx.objectStore(STORE_STAGING);
    const req = store.get(id);
    req.onsuccess = () => {
      const data = req.result || null;
      if (!keep && data) {
        store.delete(id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(data);
      };
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read staging payload'));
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
  });
}
