/**
 * Yasin Screenshot v2.0 — Settings & Utilities Module
 * 100% local storage via chrome.storage.local (with safe fallback for unit testing).
 */

export const DEFAULT_SETTINGS = {
  // General
  defaultTab: 'capture',          // 'capture' | 'record'
  theme: 'light',                 // 'light' | 'dark' | 'system'
  showContextMenus: true,
  autoSaveToLibrary: true,

  // Screenshot Capture
  imageFormat: 'png',             // 'png' | 'jpeg' | 'webp'
  imageQuality: 92,
  imageQualityPreset: 'normal',
  autoDownloadScreenshot: true,
  autoDownloadRecording: true,
  showSaveAsDialog: false,
  settingsVersion: 3,
  skipAnnotating: false,
  autoCopyToClipboard: false,
  delaySeconds: 3,                // 3 | 5 | 10
  addTimestampUrl: false,
  dateTimeFormat: 'YYYY-MM-DD HH:mm:ss',
  filenameTemplate: 'yasin-screenshot-{date}-{time}',
  hideFixedElements: true,
  scrollDelayMs: 420,
  pdfMode: 'auto',
  saveMode: 'downloads',
  downloadSubfolder: 'YasinScreenshot',
  folderOrganization: 'type',
  customFolderName: '',

  // Beautify Studio Defaults
  beautifyPreset: 'ocean',        // 'ocean' | 'sunset' | 'emerald' | 'slate' | 'aurora' | 'minimal'
  beautifyPadding: 48,            // 24..96
  beautifyRadius: 14,             // 0..28
  beautifyWindowFrame: true,      // macOS-style window header bar

  // Screen Recorder
  recordMode: 'desktop',          // 'desktop' | 'tab' | 'area' | 'camera'
  recordTabScope: 'tab-only',
  recordQuality: '1080p',         // '720p' | '1080p' | '4k'
  recordFps: 30,                  // 30 | 60
  recordFormat: 'webm',           // 'webm' | 'mp4'
  recordCountdown: 3,             // 0 | 3 | 5 | 10
  recordMic: true,
  recordSystemAudio: true,
  recordWebcam: false,
  webcamShape: 'circle',          // 'circle' | 'rounded'
  webcamSize: 'medium',           // 'small' | 'medium' | 'large'
  webcamPosition: 'bottom-left',  // 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'
  webcamMirror: true,
  showLiveToolbar: true,
  showControlBar: true,
  micDeviceId: 'default',
  camDeviceId: 'default',

  // GIF Export Defaults
  gifFps: 10,
  gifWidth: 640
};

export const RESOLUTION_MAP = {
  '720p': { width: 1280, height: 720, bitrate: 3_500_000 },
  '1080p': { width: 1920, height: 1080, bitrate: 6_000_000 },
  '4k': { width: 3840, height: 2160, bitrate: 14_000_000 }
};

export const IMAGE_QUALITY_PRESETS = {
  low: { label: 'Low', scale: 0.75, quality: 0.72, scrollDelayMs: 420 },
  normal: { label: 'Normal', scale: 1, quality: 0.92, scrollDelayMs: 480 },
  high: { label: 'High', scale: 1.5, quality: 0.97, scrollDelayMs: 650 },
  highest: { label: 'Highest', scale: 2, quality: 1.0, scrollDelayMs: 850 }
};

export const BEAUTIFY_PRESETS = {
  ocean: { label: 'Ocean Blue', stops: ['#2563eb', '#4f46e5', '#7c3aed'] },
  sunset: { label: 'Sunset Glow', stops: ['#f97316', '#ec4899', '#8b5cf6'] },
  emerald: { label: 'Emerald Mint', stops: ['#059669', '#0d9488', '#0284c7'] },
  aurora: { label: 'Aurora Sky', stops: ['#0ea5e9', '#6366f1', '#ec4899'] },
  slate: { label: 'Studio Slate', stops: ['#1e293b', '#334155', '#475569'] },
  minimal: { label: 'Clean Frost', stops: ['#e2e8f0', '#f1f5f9', '#cbd5e1'] }
};

export async function getSettings() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      const result = await chrome.storage.local.get('yasinSettings');
      const raw = result.yasinSettings;
      if (raw && (raw.settingsVersion || 1) < 3) {
        const ver = raw.settingsVersion || 1;
        const migrated = {
          ...DEFAULT_SETTINGS,
          ...raw,
          autoDownloadScreenshot: ver < 2 ? true : raw.autoDownloadScreenshot !== false,
          autoDownloadRecording: ver < 2 ? true : raw.autoDownloadRecording !== false,
          showSaveAsDialog: false,
          saveMode: raw.saveMode === 'ask' ? 'downloads' : (raw.saveMode || 'downloads'),
          settingsVersion: 3
        };
        await chrome.storage.local.set({ yasinSettings: migrated });
        return migrated;
      }
      return { ...DEFAULT_SETTINGS, ...(raw || {}) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const merged = { ...current, ...partial };
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ yasinSettings: merged });
  }
  return merged;
}

export async function resetSettings() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ yasinSettings: { ...DEFAULT_SETTINGS } });
  }
  return { ...DEFAULT_SETTINGS };
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return;
  let effective = theme || 'light';
  if (effective === 'system') {
    const prefersDark = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    effective = prefersDark ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effective);
}

export function formatDateTime(dateInput = new Date(), format = 'YYYY-MM-DD HH:mm:ss') {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const YYYY = d.getFullYear();
  const MM = pad(d.getMonth() + 1);
  const DD = pad(d.getDate());
  const HH = pad(d.getHours());
  const h12 = d.getHours() % 12 || 12;
  const hh = pad(h12);
  const mm = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  const A = d.getHours() >= 12 ? 'PM' : 'AM';

  return String(format)
    .replace(/YYYY/g, String(YYYY))
    .replace(/MM/g, MM)
    .replace(/DD/g, DD)
    .replace(/HH/g, HH)
    .replace(/hh/g, hh)
    .replace(/mm/g, mm)
    .replace(/ss/g, ss)
    .replace(/A/g, A);
}

export function sanitizeFilename(name) {
  return String(name || 'yasin-capture')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) || 'yasin-capture';
}

export function buildFilename(template, ext = 'png', meta = {}) {
  const now = meta.date ? new Date(meta.date) : new Date();
  const dateStr = formatDateTime(now, 'YYYY-MM-DD');
  const timeStr = formatDateTime(now, 'HH-mm-ss');
  const rawTitle = meta.title ? sanitizeFilename(meta.title).slice(0, 48) : 'capture';
  let domain = 'local';
  if (meta.url) {
    try {
      domain = sanitizeFilename(new URL(meta.url).hostname.replace(/^www\./, ''));
    } catch {
      domain = 'local';
    }
  }

  const base = (template || DEFAULT_SETTINGS.filenameTemplate)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{time\}/gi, timeStr)
    .replace(/\{title\}/gi, rawTitle)
    .replace(/\{domain\}/gi, domain);

  const cleanBase = sanitizeFilename(base);
  const cleanExt = String(ext || 'png').replace(/^\./, '').toLowerCase();
  return `${cleanBase}.${cleanExt}`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const formatted = idx === 0 ? String(Math.round(val)) : (val % 1 === 0 ? String(val) : val.toFixed(1));
  return `${formatted} ${units[idx]}`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/**
 * Reusable custom modal helpers (replaces native confirm/prompt dialogs)
 */
export function showConfirmDialog({ title = 'Confirm Action', message = '', confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ui-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ui-modal-card" role="dialog" aria-modal="true">
        <h3></h3>
        <p></p>
        <div class="ui-modal-footer">
          <button type="button" class="btn" data-role="cancel">Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-role="ok"></button>
        </div>
      </div>
    `;
    backdrop.querySelector('h3').textContent = title;
    backdrop.querySelector('p').textContent = message;
    const okBtn = backdrop.querySelector('[data-role="ok"]');
    const cancelBtn = backdrop.querySelector('[data-role="cancel"]');
    okBtn.textContent = confirmText;

    const close = (val) => {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      else if (e.key === 'Enter') { e.preventDefault(); close(true); }
    };

    cancelBtn.addEventListener('click', () => close(false));
    okBtn.addEventListener('click', () => close(true));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });
    window.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    okBtn.focus();
  });
}

export function showPromptDialog({ title = 'Enter Value', message = '', defaultValue = '', placeholder = '', confirmText = 'Save' } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ui-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ui-modal-card" role="dialog" aria-modal="true">
        <h3></h3>
        <p class="hidden"></p>
        <input type="text" class="ui-modal-input">
        <div class="ui-modal-footer">
          <button type="button" class="btn" data-role="cancel">Cancel</button>
          <button type="button" class="btn btn-primary" data-role="ok"></button>
        </div>
      </div>
    `;
    backdrop.querySelector('h3').textContent = title;
    const p = backdrop.querySelector('p');
    if (message) { p.textContent = message; p.classList.remove('hidden'); }
    const input = backdrop.querySelector('.ui-modal-input');
    input.value = defaultValue;
    input.placeholder = placeholder;
    const okBtn = backdrop.querySelector('[data-role="ok"]');
    const cancelBtn = backdrop.querySelector('[data-role="cancel"]');
    okBtn.textContent = confirmText;

    const close = (val) => {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(null); }
      else if (e.key === 'Enter') { e.preventDefault(); close(input.value); }
    };

    cancelBtn.addEventListener('click', () => close(null));
    okBtn.addEventListener('click', () => close(input.value));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
    window.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    input.focus();
    input.select();
  });
}
