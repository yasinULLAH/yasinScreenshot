/**
 * Yasin Screenshot — Settings & Utilities Module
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
  imageQuality: 92,               // 60..100 (for jpeg/webp)
  autoDownloadScreenshot: false,
  skipAnnotating: false,
  autoCopyToClipboard: false,
  delaySeconds: 3,                // 3 | 5 | 10
  addTimestampUrl: false,
  dateTimeFormat: 'YYYY-MM-DD HH:mm:ss',
  filenameTemplate: 'yasin-screenshot-{date}-{time}',
  hideFixedElements: true,
  scrollDelayMs: 320,             // ms pause per scroll step for lazy-loaded pages
  pdfMode: 'auto',                // 'auto' | 'single' | 'a4-pages'

  // Screen Recorder
  recordMode: 'desktop',          // 'desktop' | 'tab' | 'area' | 'camera'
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
  camDeviceId: 'default'
};

export const RESOLUTION_MAP = {
  '720p': { width: 1280, height: 720, bitrate: 3_500_000 },
  '1080p': { width: 1920, height: 1080, bitrate: 6_000_000 },
  '4k': { width: 3840, height: 2160, bitrate: 14_000_000 }
};

export async function getSettings() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      const result = await chrome.storage.local.get('yasinSettings');
      return { ...DEFAULT_SETTINGS, ...(result.yasinSettings || {}) };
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
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
