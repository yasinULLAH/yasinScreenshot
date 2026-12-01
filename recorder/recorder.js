/**
 * Yasin Screenshot — Local Screen & Camera Recorder Engine
 * Supports: Desktop/Window, Browser Tab, Custom Area, Camera Only,
 * Webcam PiP Compositing, Mic + System Audio Mixing, Live VU Meter,
 * Unlimited Local Recording (WebM / MP4), Snapshot during Recording,
 * and Desktop/Window Screenshot Capture (immediate or delayed).
 */
import { getSettings, applyTheme, RESOLUTION_MAP, formatDuration, formatBytes } from '../lib/settings.js';
import { saveCapture, putStaging } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);
const previewCanvas = $('preview-canvas');
const pCtx = previewCanvas.getContext('2d');

let settings = null;
let selectedMode = 'desktop';
let sourceTabId = null;
let desktopDelaySec = 0;

// Media streams & recorder state
let screenStream = null;
let camStream = null;
let micStream = null;
let audioCtx = null;
let analyser = null;
let mediaRecorder = null;
let recordedChunks = [];
let totalRecordedBytes = 0;
let compositeRaf = null;
let meterRaf = null;
let timerInterval = null;
let startTime = 0;
let pausedDuration = 0;
let pauseStartedAt = 0;
let isRecording = false;
let isPaused = false;
let isMuted = false;
let discardFlag = false;

let screenVideo = null;
let camVideo = null;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

async function populateDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const micSel = $('cfg-mic-device');
    const camSel = $('cfg-cam-device');
    micSel.innerHTML = '<option value="default">Default Microphone</option>';
    camSel.innerHTML = '<option value="default">Default Camera</option>';

    devices.forEach((d, idx) => {
      if (d.kind === 'audioinput' && d.deviceId !== 'default') {
        const opt = document.createElement('option');
        opt.value = d.deviceId;
        opt.textContent = d.label || `Microphone ${idx + 1}`;
        micSel.appendChild(opt);
      } else if (d.kind === 'videoinput' && d.deviceId !== 'default') {
        const opt = document.createElement('option');
        opt.value = d.deviceId;
        opt.textContent = d.label || `Camera ${idx + 1}`;
        camSel.appendChild(opt);
      }
    });
  } catch {
    // Device labels become available after permission grant
  }
}

function pickBestMimeType(preferredFormat) {
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4'
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  const order = preferredFormat === 'mp4' ? [...mp4Candidates, ...webmCandidates] : [...webmCandidates, ...mp4Candidates];
  for (const mime of order) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

async function runCountdown(seconds) {
  if (!seconds || seconds <= 0) return;
  const banner = $('countdown-banner');
  banner.classList.remove('hidden');
  for (let s = seconds; s >= 1; s--) {
    banner.textContent = String(s);
    await new Promise((r) => setTimeout(r, 1000));
  }
  banner.classList.add('hidden');
}

function createVideoEl(stream) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = stream;
    v.onloadedmetadata = () => {
      v.play().catch(() => {});
      resolve(v);
    };
  });
}

// --- Desktop / App Window Single-Frame Screenshot Mode ---
async function captureDesktopScreenshotFlow() {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always', width: { ideal: 3840 }, height: { ideal: 2160 } },
      audio: false
    });
    const vid = await createVideoEl(stream);

    if (desktopDelaySec > 0) {
      await runCountdown(desktopDelaySec);
    } else {
      await new Promise((r) => setTimeout(r, 250));
    }

    const c = document.createElement('canvas');
    c.width = vid.videoWidth || 1920;
    c.height = vid.videoHeight || 1080;
    c.getContext('2d').drawImage(vid, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL('image/png');

    stream.getTracks().forEach((t) => t.stop());

    const stagingId = await putStaging({
      kind: 'single-image',
      dataUrl,
      title: 'Desktop / Window Capture',
      url: 'Desktop Capture',
      capturedAt: Date.now()
    });
    location.href = chrome.runtime.getURL(`editor/editor.html?staging=${encodeURIComponent(stagingId)}`);
  } catch (err) {
    showToast('Desktop capture cancelled: ' + (err.message || 'Permission denied'));
  }
}

// --- Start Video Recording ---
async function startRecording() {
  try {
    const qualityKey = $('cfg-quality').value || '1080p';
    const resPreset = RESOLUTION_MAP[qualityKey] || RESOLUTION_MAP['1080p'];
    const fps = Number($('cfg-fps').value) || 30;
    const format = $('cfg-format').value || 'webm';
    const wantMic = $('cfg-mic').checked;
    const wantSysAudio = $('cfg-sys-audio').checked;
    const wantWebcam = $('cfg-webcam').checked || selectedMode === 'camera';
    const countdown = Number($('cfg-countdown').value) || 0;

    // 1) Acquire video stream(s)
    if (selectedMode !== 'camera') {
      const displayConstraints = {
        video: {
          width: { ideal: resPreset.width },
          height: { ideal: resPreset.height },
          frameRate: { ideal: fps }
        },
        audio: wantSysAudio
      };
      if (selectedMode === 'tab') {
        displayConstraints.preferCurrentTab = false;
      }
      screenStream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);
      screenVideo = await createVideoEl(screenStream);

      // Stop recording cleanly if user clicks Chrome's native "Stop sharing" button
      screenStream.getVideoTracks()[0].addEventListener('ended', () => {
        if (isRecording) stopRecording(false);
      });
    }

    if (wantWebcam) {
      const camId = $('cfg-cam-device').value;
      const camConstraints = {
        video: {
          deviceId: camId && camId !== 'default' ? { exact: camId } : undefined,
          width: { ideal: selectedMode === 'camera' ? resPreset.width : 640 },
          height: { ideal: selectedMode === 'camera' ? resPreset.height : 480 },
          frameRate: { ideal: fps }
        },
        audio: false
      };
      try {
        camStream = await navigator.mediaDevices.getUserMedia(camConstraints);
        camVideo = await createVideoEl(camStream);
      } catch (e) {
        showToast('Webcam unavailable — continuing without camera.');
        if (selectedMode === 'camera') throw e;
      }
    }

    if (wantMic) {
      const micId = $('cfg-mic-device').value;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: micId && micId !== 'default' ? { exact: micId } : undefined,
            echoCancellation: true,
            noiseSuppression: true
          }
        });
      } catch {
        showToast('Microphone unavailable — continuing without mic.');
      }
    }

    await populateDevices();

    // 2) Setup Canvas Compositor (supports Webcam PiP + Custom Area + crisp resolution)
    const baseW = screenVideo ? (screenVideo.videoWidth || resPreset.width) : (camVideo?.videoWidth || 1280);
    const baseH = screenVideo ? (screenVideo.videoHeight || resPreset.height) : (camVideo?.videoHeight || 720);
    // Cap at chosen preset dimensions while preserving aspect ratio
    const scale = Math.min(1, resPreset.width / Math.max(1, baseW), resPreset.height / Math.max(1, baseH));
    previewCanvas.width = Math.max(2, Math.round(baseW * scale) & ~1);
    previewCanvas.height = Math.max(2, Math.round(baseH * scale) & ~1);

    $('stage-placeholder').classList.add('hidden');

    function drawFrame() {
      pCtx.fillStyle = '#0f172a';
      pCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);

      if (screenVideo && screenVideo.readyState >= 2) {
        if (selectedMode === 'area') {
          // Center 75% crop region for focused custom-area recording
          const cw = screenVideo.videoWidth * 0.75;
          const ch = screenVideo.videoHeight * 0.75;
          const cx = (screenVideo.videoWidth - cw) / 2;
          const cy = (screenVideo.videoHeight - ch) / 2;
          pCtx.drawImage(screenVideo, cx, cy, cw, ch, 0, 0, previewCanvas.width, previewCanvas.height);
        } else {
          pCtx.drawImage(screenVideo, 0, 0, previewCanvas.width, previewCanvas.height);
        }
      } else if (camVideo && camVideo.readyState >= 2) {
        // Camera-only mode (mirrored)
        pCtx.save();
        pCtx.translate(previewCanvas.width, 0);
        pCtx.scale(-1, 1);
        pCtx.drawImage(camVideo, 0, 0, previewCanvas.width, previewCanvas.height);
        pCtx.restore();
      }

      // Webcam Picture-in-Picture overlay
      if (screenVideo && camVideo && camVideo.readyState >= 2) {
        const pipSize = Math.round(Math.min(previewCanvas.width, previewCanvas.height) * 0.24);
        const margin = 24;
        const pos = $('cfg-cam-pos').value;
        const shape = $('cfg-cam-shape').value;

        let px = margin;
        let py = previewCanvas.height - pipSize - margin;
        if (pos === 'bottom-right') { px = previewCanvas.width - pipSize - margin; }
        else if (pos === 'top-left') { py = margin; }
        else if (pos === 'top-right') { px = previewCanvas.width - pipSize - margin; py = margin; }

        pCtx.save();
        pCtx.beginPath();
        if (shape === 'circle') {
          pCtx.arc(px + pipSize / 2, py + pipSize / 2, pipSize / 2, 0, Math.PI * 2);
        } else {
          const r = 18;
          pCtx.roundRect(px, py, pipSize, pipSize, r);
        }
        pCtx.closePath();
        pCtx.clip();

        // Draw center-cropped mirrored camera
        const vw = camVideo.videoWidth || 640;
        const vh = camVideo.videoHeight || 480;
        const minSide = Math.min(vw, vh);
        const sx = (vw - minSide) / 2;
        const sy = (vh - minSide) / 2;
        pCtx.translate(px + pipSize, py);
        pCtx.scale(-1, 1);
        pCtx.drawImage(camVideo, sx, sy, minSide, minSide, 0, 0, pipSize, pipSize);
        pCtx.restore();

        // Crisp white border ring
        pCtx.save();
        pCtx.strokeStyle = '#ffffff';
        pCtx.lineWidth = 4;
        pCtx.beginPath();
        if (shape === 'circle') {
          pCtx.arc(px + pipSize / 2, py + pipSize / 2, pipSize / 2, 0, Math.PI * 2);
        } else {
          pCtx.roundRect(px, py, pipSize, pipSize, 18);
        }
        pCtx.stroke();
        pCtx.restore();
      }

      compositeRaf = requestAnimationFrame(drawFrame);
    }
    drawFrame();

    // 3) Countdown before recording begins
    if (countdown > 0) {
      await runCountdown(countdown);
    }

    // 4) Mix Audio Streams (System/Tab + Microphone) via AudioContext
    const canvasStream = previewCanvas.captureStream(fps);
    const combinedTracks = [...canvasStream.getVideoTracks()];

    const hasSysTrack = screenStream && screenStream.getAudioTracks().length > 0;
    const hasMicTrack = micStream && micStream.getAudioTracks().length > 0;

    if (hasSysTrack || hasMicTrack) {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;

      if (hasSysTrack) {
        const sysSrc = audioCtx.createMediaStreamSource(new MediaStream(screenStream.getAudioTracks()));
        sysSrc.connect(dest);
        sysSrc.connect(analyser);
      }
      if (hasMicTrack) {
        const micSrc = audioCtx.createMediaStreamSource(micStream);
        micSrc.connect(dest);
        micSrc.connect(analyser);
      }
      dest.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
      startAudioMeter();
    }

    const finalStream = new MediaStream(combinedTracks);
    const mimeType = pickBestMimeType(format);

    recordedChunks = [];
    totalRecordedBytes = 0;
    discardFlag = false;

    mediaRecorder = new MediaRecorder(finalStream, {
      mimeType,
      videoBitsPerSecond: resPreset.bitrate
    });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
        totalRecordedBytes += e.data.size;
        $('rec-size-badge').textContent = formatBytes(totalRecordedBytes);
      }
    };

    mediaRecorder.onstop = async () => {
      const durationSec = Math.max(1, Math.round((Date.now() - startTime - pausedDuration) / 1000));
      cleanupStreams();

      if (discardFlag || recordedChunks.length === 0) {
        showToast('Recording discarded.');
        resetUI();
        return;
      }

      const blob = new Blob(recordedChunks, { type: mimeType });
      // Capture thumbnail from canvas
      const thumbDataUrl = previewCanvas.toDataURL('image/jpeg', 0.72);
      const saved = await saveCapture({
        type: 'video',
        title: `Screen Recording ${new Date().toLocaleTimeString()}`,
        url: 'Local Recording',
        createdAt: Date.now(),
        width: previewCanvas.width,
        height: previewCanvas.height,
        duration: durationSec,
        mimeType,
        blob,
        thumbnailDataUrl: thumbDataUrl
      });

      // Open Video Editor with newly saved local recording
      location.href = chrome.runtime.getURL(`video_editor/video_editor.html?id=${encodeURIComponent(saved.id)}`);
    };

    mediaRecorder.start(1000);
    isRecording = true;
    isPaused = false;
    startTime = Date.now();
    pausedDuration = 0;

    // Notify service worker + inject live drawing toolbar if enabled
    chrome.runtime.sendMessage({
      action: 'RECORDING_STATE_UPDATE',
      state: { active: true, paused: false, startedAt: startTime, mode: selectedMode }
    });
    if ($('cfg-live-toolbar').checked && sourceTabId && selectedMode !== 'camera') {
      chrome.runtime.sendMessage({ action: 'INJECT_LIVE_TOOLBAR', tabId: sourceTabId });
    }

    // Update UI
    $('live-pill').classList.remove('hidden');
    $('btn-start').classList.add('hidden');
    $('btn-pause').classList.remove('hidden');
    $('btn-mute').classList.remove('hidden');
    $('btn-snapshot').classList.remove('hidden');
    $('btn-stop').classList.remove('hidden');
    $('btn-discard').classList.remove('hidden');
    $('config-panel').style.opacity = '0.55';
    $('config-panel').style.pointerEvents = 'none';

    timerInterval = setInterval(() => {
      if (!isPaused) {
        const secs = Math.floor((Date.now() - startTime - pausedDuration) / 1000);
        $('rec-timer').textContent = formatDuration(secs);
      }
    }, 300);

    showToast('Recording started!');
  } catch (err) {
    cleanupStreams();
    resetUI();
    showToast('Could not start recording: ' + (err.message || 'Permission denied'));
  }
}

function startAudioMeter() {
  if (!analyser) return;
  const data = new Uint8Array(analyser.frequencyBinCount);
  function tick() {
    if (!analyser) return;
    analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    const avg = sum / data.length;
    const pct = Math.min(100, Math.round((avg / 140) * 100));
    $('audio-meter-fill').style.width = `${pct}%`;
    meterRaf = requestAnimationFrame(tick);
  }
  tick();
}

function togglePause() {
  if (!mediaRecorder || !isRecording) return;
  if (!isPaused) {
    mediaRecorder.pause();
    isPaused = true;
    pauseStartedAt = Date.now();
    $('btn-pause').textContent = 'Resume';
    showToast('Recording paused');
  } else {
    mediaRecorder.resume();
    isPaused = false;
    pausedDuration += Date.now() - pauseStartedAt;
    $('btn-pause').textContent = 'Pause';
    showToast('Recording resumed');
  }
  chrome.runtime.sendMessage({
    action: 'RECORDING_STATE_UPDATE',
    state: { active: true, paused: isPaused }
  });
}

function toggleMute() {
  if (!micStream) {
    showToast('No microphone track active.');
    return;
  }
  isMuted = !isMuted;
  micStream.getAudioTracks().forEach((t) => { t.enabled = !isMuted; });
  $('btn-mute').textContent = isMuted ? 'Unmute Mic' : 'Mute Mic';
  showToast(isMuted ? 'Microphone muted' : 'Microphone unmuted');
}

async function takeSnapshot() {
  if (!isRecording) return;
  const dataUrl = previewCanvas.toDataURL('image/png');
  const stagingId = await putStaging({
    kind: 'single-image',
    dataUrl,
    title: `Recording Snapshot ${new Date().toLocaleTimeString()}`,
    url: 'Screen Recording Frame',
    capturedAt: Date.now()
  });
  chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?staging=${encodeURIComponent(stagingId)}`) });
  showToast('Snapshot opened in Annotation Studio!');
}

function stopRecording(discard = false) {
  discardFlag = discard;
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  } else {
    cleanupStreams();
    resetUI();
  }
}

function cleanupStreams() {
  isRecording = false;
  isPaused = false;
  if (compositeRaf) cancelAnimationFrame(compositeRaf);
  if (meterRaf) cancelAnimationFrame(meterRaf);
  if (timerInterval) clearInterval(timerInterval);
  [screenStream, camStream, micStream].forEach((s) => {
    if (s) s.getTracks().forEach((t) => t.stop());
  });
  screenStream = camStream = micStream = null;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
    analyser = null;
  }
  $('audio-meter-fill').style.width = '0%';
  chrome.runtime.sendMessage({ action: 'RECORDING_STATE_UPDATE', state: { active: false, paused: false } });
  if (sourceTabId) {
    chrome.runtime.sendMessage({ action: 'REMOVE_LIVE_TOOLBAR', tabId: sourceTabId });
  }
}

function resetUI() {
  $('live-pill').classList.add('hidden');
  $('btn-start').classList.remove('hidden');
  $('btn-pause').classList.add('hidden');
  $('btn-mute').classList.add('hidden');
  $('btn-snapshot').classList.add('hidden');
  $('btn-stop').classList.add('hidden');
  $('btn-discard').classList.add('hidden');
  $('stage-placeholder').classList.remove('hidden');
  $('config-panel').style.opacity = '1';
  $('config-panel').style.pointerEvents = 'auto';
  $('rec-timer').textContent = '00:00';
}

// Listen for remote commands from Popup or Live Toolbar
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'RECORDER_COMMAND') {
    if (msg.command === 'TOGGLE_PAUSE') togglePause();
    else if (msg.command === 'STOP') stopRecording(false);
  }
});

// --- Initialization ---
async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);
  await populateDevices();

  const params = new URLSearchParams(location.search);
  const modeParam = params.get('mode') || settings.recordMode || 'desktop';
  sourceTabId = params.get('sourceTabId') ? Number(params.get('sourceTabId')) : null;

  if (modeParam === 'desktop-screenshot') {
    desktopDelaySec = Number(params.get('delay')) || 0;
    $('page-heading').textContent = 'Desktop & App Window Screenshot';
    $('config-panel').classList.add('hidden');
    $('btn-start').classList.add('hidden');
    $('btn-capture-desktop-frame').classList.remove('hidden');
    $('placeholder-title').textContent = desktopDelaySec > 0
      ? `Capture Entire Screen or App Window (${desktopDelaySec}s Delay)`
      : 'Capture Entire Screen or Specific App Window';
    $('placeholder-desc').textContent = 'Click the button below, select any monitor or desktop window, and it will open straight in the Annotation Studio.';
    $('btn-capture-desktop-frame').addEventListener('click', captureDesktopScreenshotFlow);
  } else {
    selectedMode = modeParam;
    document.querySelectorAll('#mode-pills .pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.mode === selectedMode);
    });
    $('cfg-quality').value = params.get('quality') || settings.recordQuality || '1080p';
    $('cfg-fps').value = params.get('fps') || String(settings.recordFps || 30);
    $('cfg-format').value = params.get('format') || settings.recordFormat || 'webm';
    $('cfg-countdown').value = params.get('countdown') ?? String(settings.recordCountdown ?? 3);
    $('cfg-mic').checked = params.has('mic') ? params.get('mic') === '1' : settings.recordMic !== false;
    $('cfg-sys-audio').checked = params.has('sysAudio') ? params.get('sysAudio') === '1' : settings.recordSystemAudio !== false;
    $('cfg-webcam').checked = params.has('webcam') ? params.get('webcam') === '1' : Boolean(settings.recordWebcam);
    $('cfg-live-toolbar').checked = params.has('liveToolbar') ? params.get('liveToolbar') === '1' : settings.showLiveToolbar !== false;
    $('cfg-cam-pos').value = settings.webcamPosition || 'bottom-left';
    $('cfg-cam-shape').value = settings.webcamShape || 'circle';
  }

  // Bind UI buttons
  $('mode-pills').addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    selectedMode = pill.dataset.mode;
    document.querySelectorAll('#mode-pills .pill').forEach((p) => p.classList.toggle('active', p === pill));
  });

  $('btn-start').addEventListener('click', startRecording);
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-mute').addEventListener('click', toggleMute);
  $('btn-snapshot').addEventListener('click', takeSnapshot);
  $('btn-stop').addEventListener('click', () => stopRecording(false));
  $('btn-discard').addEventListener('click', () => stopRecording(true));

  $('btn-open-library').addEventListener('click', () => {
    location.href = chrome.runtime.getURL('library/library.html');
  });
  $('btn-open-options').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

init();
