import { getSettings, applyTheme } from '../lib/settings.js';

const btnChoose = document.getElementById('btn-choose');
const btnCancel = document.getElementById('btn-cancel');
const statusEl = document.getElementById('picker-status');

let pendingRequestId = '';
let pendingSources = ['screen', 'window', 'tab', 'audio'];

async function initTheme() {
  const settings = await getSettings();
  applyTheme(settings.theme);
}

function sendPickerResult(payload) {
  chrome.runtime.sendMessage({
    action: 'PICKER_RESULT',
    requestId: pendingRequestId,
    ...payload
  }).catch(() => {});
}

btnChoose.addEventListener('click', () => {
  btnChoose.disabled = true;
  statusEl.textContent = 'Choose what to share in the Chrome dialog…';
  try {
    chrome.desktopCapture.chooseDesktopMedia(pendingSources, (streamId, options) => {
      const errMsg = chrome.runtime.lastError ? chrome.runtime.lastError.message : '';
      sendPickerResult({
        streamId: streamId || '',
        options: options || {},
        error: errMsg
      });
    });
  } catch (err) {
    sendPickerResult({
      streamId: '',
      options: {},
      error: err?.message || String(err)
    });
  }
});

btnCancel.addEventListener('click', () => {
  if (pendingRequestId) {
    sendPickerResult({ streamId: '', options: {}, error: '', cancelled: true });
  }
  window.close();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'PICKER_NEED_CLICK') {
    pendingRequestId = msg.requestId || '';
    pendingSources = Array.isArray(msg.sources) && msg.sources.length ? msg.sources : pendingSources;
    statusEl.textContent = 'Click below to choose a screen, window, or tab to capture.';
    btnChoose.classList.remove('hidden');
    btnChoose.disabled = false;
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

initTheme();
