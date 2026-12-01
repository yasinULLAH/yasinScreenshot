import { getSettings, saveSettings } from './settings.js';
import {
  saveDirectoryHandle,
  getDirectoryHandle,
  clearDirectoryHandle,
  recordExportEntry,
  listExportHistory,
  deleteExportEntry,
  clearExportHistory,
  updateCaptureMeta
} from './storage.js';

export function sanitizeSubfolder(raw = '') {
  const cleaned = String(raw || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim().replace(/[<>:"|?*\x00-\x1f]/g, '-'))
    .filter((seg) => seg && seg !== '.' && seg !== '..');
  return cleaned.join('/');
}

export function getOrganizationSegments(organization = 'none', category = 'image', timestamp = Date.now()) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isRec = category === 'video' || category === 'gif';
  const typeSeg = isRec ? 'Recordings' : (category === 'settings' ? 'Backups' : 'Screenshots');

  if (organization === 'type') return [typeSeg];
  if (organization === 'date') return [dateStr];
  if (organization === 'type-date') return [typeSeg, dateStr];
  return [];
}

export function resolveRelativePath(settings, baseFilename, category = 'image', timestamp = Date.now()) {
  const safeName = String(baseFilename || 'capture.png').replace(/[\\/]/g, '-');
  const sub = sanitizeSubfolder(settings?.downloadSubfolder ?? 'YasinScreenshot');
  const orgSegs = getOrganizationSegments(settings?.folderOrganization || 'type', category, timestamp);
  const parts = [];
  if (sub) parts.push(sub);
  for (const s of orgSegs) parts.push(s);
  parts.push(safeName);
  return parts.join('/');
}

export function describeSaveLocation(settings) {
  const mode = settings?.saveMode || 'downloads';
  if (settings?.showSaveAsDialog === true || mode === 'ask') {
    return {
      mode: 'ask',
      shortLabel: 'Save As Dialog (Ask Every Time)',
      detail: 'Chrome opens the Save As dialog box on exports'
    };
  }
  if (mode === 'custom_folder') {
    const name = settings?.customFolderName || '';
    const org = settings?.folderOrganization || 'type';
    const orgNote = org === 'none' ? '' : (org === 'type' ? '/{Screenshots|Recordings}' : (org === 'date' ? '/{Date}' : '/{Type}/{Date}'));
    return {
      mode: 'custom_folder',
      shortLabel: name ? `PC Folder: ${name}` : 'PC Folder (Not Selected)',
      detail: name ? `${name}${orgNote}` : 'Select a folder on your PC'
    };
  }
  const sub = sanitizeSubfolder(settings?.downloadSubfolder ?? 'YasinScreenshot');
  const org = settings?.folderOrganization || 'type';
  const orgNote = org === 'none' ? '' : (org === 'type' ? '/{Screenshots|Recordings}' : (org === 'date' ? '/{Date}' : '/{Type}/{Date}'));
  return {
    mode: 'downloads',
    shortLabel: `Downloads/${sub || '(Root)'}`,
    detail: `Downloads/${sub ? sub : ''}${orgNote}`
  };
}

export async function getCustomFolderStatus() {
  const supported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
  const rec = await getDirectoryHandle();
  if (!rec || !rec.handle) {
    return { supported, linked: false, name: '', permission: 'none', handle: null };
  }
  let permission = 'prompt';
  try {
    if (typeof rec.handle.queryPermission === 'function') {
      permission = await rec.handle.queryPermission({ mode: 'readwrite' });
    }
  } catch {
    permission = 'prompt';
  }
  return {
    supported,
    linked: true,
    name: rec.name || rec.handle.name || 'Custom Folder',
    permission,
    handle: rec.handle
  };
}

export async function pickCustomFolder() {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    throw new Error('Folder picker requires an active browser window.');
  }
  const handle = await window.showDirectoryPicker({
    id: 'yasin-screenshot-save-dir',
    mode: 'readwrite'
  });
  await saveDirectoryHandle(handle);
  await saveSettings({
    saveMode: 'custom_folder',
    customFolderName: handle.name || 'Custom Folder'
  });
  return {
    linked: true,
    name: handle.name || 'Custom Folder',
    permission: 'granted',
    handle
  };
}

export async function verifyCustomFolderPermission(requestPrompt = false) {
  const rec = await getDirectoryHandle();
  if (!rec || !rec.handle) {
    return { ok: false, permission: 'none', handle: null, name: '' };
  }
  let perm = 'prompt';
  try {
    perm = await rec.handle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted' && requestPrompt && typeof rec.handle.requestPermission === 'function') {
      perm = await rec.handle.requestPermission({ mode: 'readwrite' });
    }
  } catch {
    perm = 'prompt';
  }
  return {
    ok: perm === 'granted',
    permission: perm,
    handle: rec.handle,
    name: rec.name || rec.handle.name || 'Custom Folder'
  };
}

export async function ensureCustomFolderAccessIfSelected(settings = null) {
  const s = settings || (await getSettings());
  if (s?.saveMode !== 'custom_folder' || typeof window === 'undefined') {
    return { ok: true, skipped: true };
  }
  return verifyCustomFolderPermission(true);
}

export async function clearCustomFolder() {
  await clearDirectoryHandle();
  const s = await getSettings();
  const patch = { customFolderName: '' };
  if (s.saveMode === 'custom_folder') patch.saveMode = 'downloads';
  await saveSettings(patch);
}

async function collectDirFiles(dirHandle, prefix = '', depth = 0, out = []) {
  if (!dirHandle || depth > 2 || out.length >= 120) return out;
  try {
    for await (const [name, entry] of dirHandle.entries()) {
      if (out.length >= 120) break;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'file') {
        try {
          const file = await entry.getFile();
          out.push({
            name,
            relativePath: rel,
            size: file.size || 0,
            lastModified: file.lastModified || 0,
            type: file.type || '',
            fileHandle: entry,
            parentHandle: dirHandle
          });
        } catch {
          out.push({
            name,
            relativePath: rel,
            size: 0,
            lastModified: 0,
            type: '',
            fileHandle: entry,
            parentHandle: dirHandle
          });
        }
      } else if (entry.kind === 'directory' && depth < 2) {
        await collectDirFiles(entry, rel, depth + 1, out);
      }
    }
  } catch {
  }
  return out;
}

export async function scanCustomFolderFiles(requestPrompt = false) {
  const status = await verifyCustomFolderPermission(requestPrompt);
  if (!status.ok || !status.handle) {
    return { ok: false, linked: Boolean(status.handle), name: status.name, permission: status.permission, files: [] };
  }
  const files = await collectDirFiles(status.handle, '', 0, []);
  files.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
  return { ok: true, linked: true, name: status.name, permission: 'granted', files };
}

export async function deleteFileFromCustomFolder(parentHandle, fileName) {
  if (!parentHandle || !fileName) return false;
  await parentHandle.removeEntry(fileName);
  return true;
}

async function blobToDataUrl(blob) {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Failed to read blob'));
      r.readAsDataURL(blob);
    });
  }
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

async function dataUrlToBlob(dataUrl) {
  const resp = await fetch(dataUrl);
  return resp.blob();
}

export async function inspectDownloadById(downloadId) {
  if (typeof chrome === 'undefined' || !chrome.downloads || !downloadId) return null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const results = await chrome.downloads.search({ id: downloadId });
      const item = results && results[0];
      if (item && item.filename) {
        return {
          downloadId,
          fullPath: item.filename,
          exists: item.exists !== false,
          fileSize: item.fileSize || item.totalBytes || 0,
          state: item.state || 'in_progress',
          mime: item.mime || ''
        };
      }
    } catch {
      return null;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  return null;
}

async function getUniqueFileHandle(dirHandle, desiredName) {
  const dotIdx = desiredName.lastIndexOf('.');
  const stem = dotIdx > 0 ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = dotIdx > 0 ? desiredName.slice(dotIdx) : '';
  let candidate = desiredName;
  for (let i = 1; i <= 50; i++) {
    try {
      await dirHandle.getFileHandle(candidate, { create: false });
      candidate = `${stem} (${i + 1})${ext}`;
    } catch {
      const fh = await dirHandle.getFileHandle(candidate, { create: true });
      return { fileHandle: fh, finalName: candidate };
    }
  }
  const fh = await dirHandle.getFileHandle(desiredName, { create: true });
  return { fileHandle: fh, finalName: desiredName };
}

export async function saveFileToDestination({
  blob = null,
  dataUrl = '',
  baseFilename = 'capture.png',
  category = 'image',
  settings = null,
  captureId = null,
  title = '',
  mimeType = '',
  forceAsk = false,
  allowFallback = false
}) {
  const effSettings = settings || (await getSettings());
  const safeName = String(baseFilename || 'capture.png').replace(/[\\/]/g, '-');
  const now = Date.now();
  const orgSegs = getOrganizationSegments(effSettings.folderOrganization || 'type', category, now);
  const wantCustom = !forceAsk && effSettings.saveMode === 'custom_folder' && typeof window !== 'undefined';

  if (wantCustom) {
    const check = await verifyCustomFolderPermission(true);
    if (check.ok && check.handle) {
      let targetDir = check.handle;
      for (const seg of orgSegs) {
        targetDir = await targetDir.getDirectoryHandle(seg, { create: true });
      }
      const payloadBlob = blob || (dataUrl ? await dataUrlToBlob(dataUrl) : null);
      if (!payloadBlob) throw new Error('No file payload to write');

      const { fileHandle, finalName } = await getUniqueFileHandle(targetDir, safeName);
      const writable = await fileHandle.createWritable();
      await writable.write(payloadBlob);
      await writable.close();

      const relParts = [...orgSegs, finalName];
      const relativePath = relParts.join('/');
      const fullPath = `${check.name}/${relativePath}`;

      await recordExportEntry({
        captureId,
        title: title || finalName,
        fileName: finalName,
        relativePath,
        fullPath,
        downloadId: null,
        saveMethod: 'custom_folder',
        folderName: check.name,
        mediaType: category,
        mimeType: mimeType || payloadBlob.type || '',
        size: payloadBlob.size || 0,
        savedAt: now
      });

      if (captureId) {
        await updateCaptureMeta(captureId, {
          lastSavedPath: fullPath,
          lastDownloadId: null,
          lastSaveMethod: 'custom_folder',
          lastSavedAt: now
        });
      }

      return {
        ok: true,
        method: 'custom_folder',
        downloadId: null,
        fileName: finalName,
        relativePath,
        fullPath,
        folderName: check.name
      };
    }

    if (!allowFallback) {
      return {
        ok: false,
        needsPermission: true,
        folderName: check.name || effSettings.customFolderName || ''
      };
    }
  }

  const relativePath = resolveRelativePath(effSettings, safeName, category, now);
  const saveAs = Boolean(forceAsk || effSettings.showSaveAsDialog === true || effSettings.saveMode === 'ask');

  let downloadUrl = dataUrl;
  let objectUrlToRevoke = null;
  let sizeBytes = blob ? blob.size : 0;
  let resolvedMime = mimeType || (blob ? blob.type : '');

  if (!downloadUrl && blob) {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof window !== 'undefined') {
      objectUrlToRevoke = URL.createObjectURL(blob);
      downloadUrl = objectUrlToRevoke;
    } else {
      downloadUrl = await blobToDataUrl(blob);
    }
  }

  if (!downloadUrl) {
    throw new Error('No download source available');
  }

  let downloadId = null;
  try {
    downloadId = await chrome.downloads.download({
      url: downloadUrl,
      filename: relativePath,
      saveAs,
      conflictAction: 'uniquify'
    });
  } catch (err) {
    if (objectUrlToRevoke) setTimeout(() => URL.revokeObjectURL(objectUrlToRevoke), 1000);
    const msg = String(err?.message || err || '');
    if (/cancel/i.test(msg)) {
      return { ok: false, canceled: true };
    }
    throw err;
  }

  if (objectUrlToRevoke) {
    setTimeout(() => URL.revokeObjectURL(objectUrlToRevoke), 10000);
  }

  const info = await inspectDownloadById(downloadId);
  const fullPath = info?.fullPath || relativePath;
  const finalName = fullPath.split(/[\\/]/).pop() || safeName;
  const method = saveAs ? 'save_as' : 'downloads';

  if (!sizeBytes && info?.fileSize) sizeBytes = info.fileSize;
  if (!resolvedMime && info?.mime) resolvedMime = info.mime;

  await recordExportEntry({
    captureId,
    title: title || finalName,
    fileName: finalName,
    relativePath,
    fullPath,
    downloadId,
    saveMethod: method,
    folderName: '',
    mediaType: category,
    mimeType: resolvedMime,
    size: sizeBytes,
    savedAt: now
  });

  if (captureId) {
    await updateCaptureMeta(captureId, {
      lastSavedPath: fullPath,
      lastDownloadId: downloadId,
      lastSaveMethod: method,
      lastSavedAt: now
    });
  }

  return {
    ok: true,
    method,
    downloadId,
    fileName: finalName,
    relativePath,
    fullPath,
    fellBackToDownloads: Boolean(wantCustom && allowFallback)
  };
}

export async function revealSavedFile({ downloadId = null, fallbackToDefault = false } = {}) {
  if (downloadId && typeof chrome !== 'undefined' && chrome.downloads) {
    try {
      const found = await chrome.downloads.search({ id: Number(downloadId) });
      const dl = found && found[0];
      if (dl && dl.exists !== false) {
        await Promise.resolve(chrome.downloads.show(Number(downloadId)));
        return { ok: true, revealed: true };
      }
      if (fallbackToDefault) {
        const openedDefault = await openDownloadsFolder();
        return { ok: false, missing: true, openedDefault };
      }
      return { ok: false, missing: true };
    } catch {
      if (fallbackToDefault) {
        const openedDefault = await openDownloadsFolder();
        return { ok: false, missing: true, openedDefault };
      }
      return { ok: false, missing: true };
    }
  }
  if (fallbackToDefault) {
    const opened = await openDownloadsFolder();
    return { ok: opened, openedDefault: opened };
  }
  return { ok: false, missing: true };
}

export async function openSavedFile(downloadId) {
  if (!downloadId || typeof chrome === 'undefined' || !chrome.downloads) return false;
  try {
    const found = await chrome.downloads.search({ id: Number(downloadId) });
    const dl = found && found[0];
    if (!dl || dl.exists === false) return false;
    await Promise.resolve(chrome.downloads.open(Number(downloadId)));
    return true;
  } catch {
    return false;
  }
}

export async function openDownloadsFolder() {
  try {
    if (typeof chrome !== 'undefined' && chrome.downloads?.showDefaultFolder) {
      await Promise.resolve(chrome.downloads.showDefaultFolder());
      return true;
    }
  } catch {
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      const res = await chrome.runtime.sendMessage({ action: 'OPEN_DEFAULT_DOWNLOADS' });
      return Boolean(res?.ok);
    }
  } catch {
  }
  return false;
}

function inferMediaTypeFromPath(filePath = '') {
  const ext = String(filePath).split('.').pop().toLowerCase();
  if (ext === 'webm' || ext === 'mp4') return 'video';
  if (ext === 'gif') return 'gif';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') return 'image';
  if (ext === 'zip') return 'archive';
  return 'file';
}

export async function listSavedDiskFiles(limit = 60) {
  const history = await listExportHistory(limit);
  let dlItems = [];
  try {
    if (typeof chrome !== 'undefined' && chrome.downloads?.search) {
      dlItems = await chrome.downloads.search({ limit: 150, orderBy: ['-startTime'] });
    }
  } catch {
    dlItems = [];
  }

  const dlById = new Map();
  for (const d of dlItems) {
    dlById.set(d.id, d);
  }

  const customStatus = typeof window !== 'undefined'
    ? await getCustomFolderStatus()
    : { linked: false, permission: 'none', handle: null };

  const customExistCache = new Map();
  if (customStatus.ok !== false && customStatus.permission === 'granted' && customStatus.handle) {
    const scanned = await scanCustomFolderFiles(false);
    if (scanned.ok) {
      for (const f of scanned.files) {
        customExistCache.set(`${scanned.name}/${f.relativePath}`.toLowerCase(), f);
      }
    }
  }

  const enriched = history.map((entry) => {
    const live = entry.downloadId ? dlById.get(entry.downloadId) : null;
    const fullPath = live?.filename || entry.fullPath || entry.relativePath;
    const fileName = fullPath.split(/[\\/]/).pop() || entry.fileName;
    let exists = null;
    if (entry.saveMethod === 'custom_folder') {
      if (customStatus.permission === 'granted') {
        exists = customExistCache.has((entry.fullPath || '').toLowerCase());
      } else {
        exists = null;
      }
    } else if (entry.downloadId) {
      exists = live ? (live.exists !== false && live.state !== 'interrupted') : false;
    }

    return {
      ...entry,
      fileName,
      fullPath,
      size: live?.fileSize || entry.size || 0,
      exists,
      state: live?.state || (entry.saveMethod === 'custom_folder' ? 'complete' : 'missing')
    };
  });

  const seenDlIds = new Set(enriched.map((e) => e.downloadId).filter(Boolean));
  const extId = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : '';

  for (const d of dlItems) {
    if (seenDlIds.has(d.id) || !d.filename) continue;
    if (!extId || d.byExtensionId !== extId) continue;

    enriched.push({
      id: `dl_${d.id}`,
      captureId: null,
      title: d.filename.split(/[\\/]/).pop() || 'Saved File',
      fileName: d.filename.split(/[\\/]/).pop() || '',
      relativePath: d.filename,
      fullPath: d.filename,
      downloadId: d.id,
      saveMethod: 'downloads',
      folderName: '',
      mediaType: inferMediaTypeFromPath(d.filename),
      mimeType: d.mime || '',
      size: d.fileSize || d.totalBytes || 0,
      savedAt: d.startTime ? new Date(d.startTime).getTime() : 0,
      exists: d.exists !== false && d.state !== 'interrupted',
      state: d.state || 'complete'
    });
  }

  return enriched
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    .slice(0, limit);
}

export async function removeSavedFileEntry(entry) {
  if (!entry) return false;
  if (entry.id && !String(entry.id).startsWith('dl_')) {
    await deleteExportEntry(entry.id);
    return true;
  }
  if (entry.downloadId && typeof chrome !== 'undefined' && chrome.downloads?.erase) {
    try {
      await chrome.downloads.erase({ id: Number(entry.downloadId) });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function pruneMissingExportHistory() {
  const all = await listSavedDiskFiles(150);
  let removed = 0;
  for (const entry of all) {
    if (entry.exists === false || entry.state === 'interrupted') {
      const ok = await removeSavedFileEntry(entry);
      if (ok) removed++;
    }
  }
  return removed;
}

export async function eraseAllExtensionDownloadLogs() {
  await clearExportHistory();
  if (typeof chrome !== 'undefined' && chrome.downloads?.search && chrome.downloads?.erase) {
    try {
      const extId = chrome.runtime?.id;
      const items = await chrome.downloads.search({ limit: 200 });
      for (const d of items) {
        if (extId && d.byExtensionId === extId) {
          await chrome.downloads.erase({ id: d.id }).catch(() => {});
        }
      }
    } catch {
    }
  }
  return true;
}
