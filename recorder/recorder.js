/**
 * Yasin Screenshot v2.0 — Local Screen & Camera Recorder Engine
 * Fixes:
 * - Real customizable Area Crop region (with presets + X/Y/W/H sliders).
 * - Honors webcamSize (small/medium/large) & webcamMirror settings.
 * - Accurate duration when stopping while paused + AudioContext.resume().
 * - Cancellable countdown (Esc or Cancel button).
 * - Pre-flight Mic & Camera test mode before recording.
 */
import { getSettings, applyTheme, RESOLUTION_MAP, formatDuration, formatBytes } from '../lib/settings.js';
import { saveCapture, putStaging } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);
const previewCanvas = $('preview-canvas');
const pCtx = previewCanvas.getContext('2d');

const WEBCAM_SIZE_RATIO = { small: 0.16, medium: 0.24, large: 0.34 };

let settings = null;
let selectedMode = 'desktop';
let sourceTabId = null;
let desktopDelaySec = 0;

// Custom Area normalized crop region (0..1)
let areaCrop = { x: 0.12, y: 0.12, w: 0.76, h: 0.76 };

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
let compositeWorker = null;
let compositeTimer = null;
let meterRaf = null;
let timerInterval = null;
let startTime = 0;
let pausedDuration = 0;
let pauseStartedAt = 0;
let isRecording = false;
let isPaused = false;
let isMuted = false;
let isTesting = false;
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

function syncAreaSliders() {
  areaCrop.w = Math.max(0.2, Math.min(1, areaCrop.w));
  areaCrop.h = Math.max(0.2, Math.min(1, areaCrop.h));
  areaCrop.x = Math.max(0, Math.min(1 - areaCrop.w, areaCrop.x));
  areaCrop.y = Math.max(0, Math.min(1 - areaCrop.h, areaCrop.y));

  $('crop-x').value = String(Math.round(areaCrop.x * 100));
  $('crop-y').value = String(Math.round(areaCrop.y * 100));
  $('crop-w').value = String(Math.round(areaCrop.w * 100));
  $('crop-h').value = String(Math.round(areaCrop.h * 100));
  $('val-crop-x').textContent = $('crop-x').value;
  $('val-crop-y').textContent = $('crop-y').value;
  $('val-crop-w').textContent = $('crop-w').value;
  $('val-crop-h').textContent = $('crop-h').value;
}

function updateModeVisibility() {
  $('area-crop-card').classList.toggle('hidden', selectedMode !== 'area');
  $('tab-scope-row').classList.toggle('hidden', selectedMode !== 'tab');
  document.querySelectorAll('#mode-pills .pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.mode === selectedMode);
  });
}

async function populateDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const micSel = $('cfg-mic-device');
    const camSel = $('cfg-cam-device');
    const prevMic = micSel.value || 'default';
    const prevCam = camSel.value || 'default';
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
    if ([...micSel.options].some((o) => o.value === prevMic)) micSel.value = prevMic;
    if ([...camSel.options].some((o) => o.value === prevCam)) camSel.value = prevCam;
  } catch {
    // Device labels become available after permission grant
  }
}

function pickBestMimeType(preferredFormat, hasAudio = true) {
  const mp4AudioCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4'
  ];
  const mp4VideoCandidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=h264',
    'video/mp4'
  ];
  const webmAudioCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  const webmVideoCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  const mp4List = hasAudio ? mp4AudioCandidates : mp4VideoCandidates;
  const webmList = hasAudio ? webmAudioCandidates : webmVideoCandidates;
  const order = preferredFormat === 'mp4' ? [...mp4List, ...webmList] : [...webmList, ...mp4List];
  for (const mime of order) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

function runCountdown(seconds) {
  return new Promise((resolve) => {
    if (!seconds || seconds <= 0) { resolve(true); return; }
    const banner = $('countdown-banner');
    const numEl = $('countdown-num');
    const cancelBtn = $('btn-cancel-countdown');
    banner.classList.remove('hidden');

    let remaining = seconds;
    numEl.textContent = String(remaining);

    const cleanup = (ok) => {
      clearInterval(timer);
      window.removeEventListener('keydown', onKey);
      cancelBtn.removeEventListener('click', onCancel);
      banner.classList.add('hidden');
      resolve(ok);
    };
    const onCancel = () => cleanup(false);
    const onKey = (e) => { if (e.key === 'Escape') cleanup(false); };

    cancelBtn.addEventListener('click', onCancel);
    window.addEventListener('keydown', onKey);

    const timer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        cleanup(true);
      } else {
        numEl.textContent = String(remaining);
      }
    }, 1000);
  });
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

// --- Pre-Flight Mic & Camera Test ---
async function toggleDeviceTest() {
  if (isRecording) return;
  if (isTesting) {
    stopDeviceTest();
    return;
  }

  try {
    isTesting = true;
    $('btn-test-devices').textContent = 'Stop Test';
    $('btn-test-devices').classList.add('btn-danger');

    if ($('cfg-mic').checked) {
      const micId = $('cfg-mic-device').value;
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: micId !== 'default' ? { exact: micId } : undefined }
      });
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const src = audioCtx.createMediaStreamSource(micStream);
      src.connect(analyser);
      startAudioMeter();
    }

    if ($('cfg-webcam').checked || selectedMode === 'camera') {
      const camId = $('cfg-cam-device').value;
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: camId !== 'default' ? { exact: camId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      camVideo = await createVideoEl(camStream);
      $('stage-placeholder').classList.add('hidden');
      previewCanvas.width = 1280;
      previewCanvas.height = 720;
      const drawTest = () => {
        if (!isTesting) return;
        pCtx.fillStyle = '#0f172a';
        pCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
        if (camVideo && camVideo.readyState >= 2) {
          pCtx.save();
          if ($('cfg-cam-mirror').checked) {
            pCtx.translate(previewCanvas.width, 0);
            pCtx.scale(-1, 1);
          }
          pCtx.drawImage(camVideo, 0, 0, previewCanvas.width, previewCanvas.height);
          pCtx.restore();
        }
        compositeRaf = requestAnimationFrame(drawTest);
      };
      drawTest();
    }

    await populateDevices();
    showToast('Testing audio & camera — click Stop Test when ready.');
  } catch (err) {
    stopDeviceTest();
    showToast('Device test failed: ' + (err.message || 'Permission denied'));
  }
}

function stopDeviceTest() {
  isTesting = false;
  $('btn-test-devices').textContent = 'Test Mic & Cam';
  $('btn-test-devices').classList.remove('btn-danger');
  cleanupStreams(false);
  $('stage-placeholder').classList.remove('hidden');
}

let autoFocusBack = false;

async function acquireDisplayStream(resPreset, fps, wantSysAudio, desktopPick = null) {
  if (desktopPick && desktopPick.streamId) {
    const baseVideo = {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: desktopPick.streamId,
        maxWidth: resPreset.width,
        maxHeight: resPreset.height,
        maxFrameRate: fps
      }
    };
    const wantDeskAudio = Boolean(wantSysAudio && desktopPick.canRequestAudioTrack);
    const baseAudio = wantDeskAudio
      ? {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: desktopPick.streamId
          }
        }
      : false;
    try {
      return await navigator.mediaDevices.getUserMedia({ video: baseVideo, audio: baseAudio });
    } catch (err) {
      if (wantDeskAudio) {
        return await navigator.mediaDevices.getUserMedia({ video: baseVideo, audio: false });
      }
      throw err;
    }
  }
  const displayConstraints = {
    video: {
      width: { ideal: resPreset.width },
      height: { ideal: resPreset.height },
      frameRate: { ideal: fps }
    },
    audio: wantSysAudio
  };
  const tabScope = $('cfg-tab-scope').value || 'tab-only';
  if (selectedMode === 'tab') {
    displayConstraints.preferCurrentTab = tabScope !== 'tab-and-dialogs';
  }
  return navigator.mediaDevices.getDisplayMedia(displayConstraints);
}

async function captureDesktopScreenshotFlow(desktopPick = null) {
  try {
    const stream = desktopPick && desktopPick.streamId
      ? await navigator.mediaDevices.getUserMedia({
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: desktopPick.streamId,
              maxWidth: 3840,
              maxHeight: 2160
            }
          },
          audio: false
        })
      : await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: 'always', width: { ideal: 3840 }, height: { ideal: 2160 } },
          audio: false
        });
    const vid = await createVideoEl(stream);

    if (desktopDelaySec > 0) {
      const ok = await runCountdown(desktopDelaySec);
      if (!ok) {
        stream.getTracks().forEach((t) => t.stop());
        showToast('Desktop screenshot cancelled.');
        return;
      }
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

async function startRecording(desktopPick = null) {
  if (isTesting) stopDeviceTest();
  if (isRecording) return;
  try {
    const qualityKey = $('cfg-quality').value || '1080p';
    const resPreset = RESOLUTION_MAP[qualityKey] || RESOLUTION_MAP['1080p'];
    const fps = Number($('cfg-fps').value) || 30;
    const format = $('cfg-format').value || 'webm';
    const wantMic = $('cfg-mic').checked;
    const wantSysAudio = $('cfg-sys-audio').checked;
    const wantWebcam = $('cfg-webcam').checked || selectedMode === 'camera';
    const countdown = Number($('cfg-countdown').value) || 0;

    if (selectedMode !== 'camera') {
      screenStream = await acquireDisplayStream(resPreset, fps, wantSysAudio, desktopPick);
      screenVideo = await createVideoEl(screenStream);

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

    // 2) Setup Canvas Compositor
    let rawW = screenVideo ? (screenVideo.videoWidth || resPreset.width) : (camVideo?.videoWidth || 1280);
    let rawH = screenVideo ? (screenVideo.videoHeight || resPreset.height) : (camVideo?.videoHeight || 720);
    if (selectedMode === 'area' && screenVideo) {
      rawW = Math.max(320, Math.round(rawW * areaCrop.w));
      rawH = Math.max(240, Math.round(rawH * areaCrop.h));
    }

    const scale = Math.min(1, resPreset.width / Math.max(1, rawW), resPreset.height / Math.max(1, rawH));
    previewCanvas.width = Math.max(2, Math.round(rawW * scale) & ~1);
    previewCanvas.height = Math.max(2, Math.round(rawH * scale) & ~1);

    $('stage-placeholder').classList.add('hidden');

    function drawFrame() {
      pCtx.fillStyle = '#0f172a';
      pCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);

      if (screenVideo && screenVideo.readyState >= 2) {
        if (selectedMode === 'area') {
          const sx = Math.round(screenVideo.videoWidth * areaCrop.x);
          const sy = Math.round(screenVideo.videoHeight * areaCrop.y);
          const sw = Math.max(2, Math.round(screenVideo.videoWidth * areaCrop.w));
          const sh = Math.max(2, Math.round(screenVideo.videoHeight * areaCrop.h));
          pCtx.drawImage(screenVideo, sx, sy, sw, sh, 0, 0, previewCanvas.width, previewCanvas.height);
        } else {
          pCtx.drawImage(screenVideo, 0, 0, previewCanvas.width, previewCanvas.height);
        }
      } else if (camVideo && camVideo.readyState >= 2) {
        pCtx.save();
        if ($('cfg-cam-mirror').checked) {
          pCtx.translate(previewCanvas.width, 0);
          pCtx.scale(-1, 1);
        }
        pCtx.drawImage(camVideo, 0, 0, previewCanvas.width, previewCanvas.height);
        pCtx.restore();
      }

      if (screenVideo && camVideo && camVideo.readyState >= 2) {
        const sizeRatio = WEBCAM_SIZE_RATIO[$('cfg-cam-size').value] || 0.24;
        const pipSize = Math.round(Math.min(previewCanvas.width, previewCanvas.height) * sizeRatio);
        const margin = 24;
        const pos = $('cfg-cam-pos').value;
        const shape = $('cfg-cam-shape').value;
        const mirror = $('cfg-cam-mirror').checked;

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
          pCtx.roundRect(px, py, pipSize, pipSize, 18);
        }
        pCtx.closePath();
        pCtx.clip();

        const vw = camVideo.videoWidth || 640;
        const vh = camVideo.videoHeight || 480;
        const minSide = Math.min(vw, vh);
        const sx = (vw - minSide) / 2;
        const sy = (vh - minSide) / 2;
        if (mirror) {
          pCtx.translate(px + pipSize, py);
          pCtx.scale(-1, 1);
          pCtx.drawImage(camVideo, sx, sy, minSide, minSide, 0, 0, pipSize, pipSize);
        } else {
          pCtx.drawImage(camVideo, sx, sy, minSide, minSide, px, py, pipSize, pipSize);
        }
        pCtx.restore();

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
    }

    const needsCanvas = selectedMode === 'area' || (Boolean(screenVideo) && Boolean(camVideo)) || (selectedMode === 'camera' && $('cfg-cam-mirror').checked);
    drawFrame();

    if (needsCanvas) {
      const intervalMs = Math.max(16, Math.round(1000 / fps));
      try {
        compositeWorker = new Worker(chrome.runtime.getURL('recorder/timer_worker.js'));
        compositeWorker.onmessage = () => drawFrame();
        compositeWorker.postMessage({ cmd: 'start', intervalMs });
      } catch {
        compositeTimer = setInterval(drawFrame, intervalMs);
      }
    } else {
      const previewLoop = () => {
        if (!isRecording && !screenVideo && !camVideo) return;
        drawFrame();
        compositeRaf = requestAnimationFrame(previewLoop);
      };
      compositeRaf = requestAnimationFrame(previewLoop);
    }

    if (countdown > 0) {
      const proceed = await runCountdown(countdown);
      if (!proceed) {
        cleanupStreams(true);
        resetUI();
        showToast('Recording cancelled.');
        return;
      }
    }

    const combinedTracks = [];
    if (needsCanvas) {
      const canvasStream = previewCanvas.captureStream(fps);
      canvasStream.getVideoTracks().forEach((t) => combinedTracks.push(t));
    } else {
      const src = screenStream || camStream;
      if (!src || src.getVideoTracks().length === 0) {
        throw new Error('No video track available to record.');
      }
      src.getVideoTracks().forEach((t) => combinedTracks.push(t));
    }

    const hasSysTrack = screenStream && screenStream.getAudioTracks().length > 0;
    const hasMicTrack = micStream && micStream.getAudioTracks().length > 0;

    if (hasSysTrack || hasMicTrack) {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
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
    const hasAudio = combinedTracks.some((t) => t.kind === 'audio');
    const bestMime = pickBestMimeType(format, hasAudio);
    const recorderAttempts = [
      { mimeType: bestMime, videoBitsPerSecond: resPreset.bitrate },
      { mimeType: bestMime }
    ];
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
      recorderAttempts.push({ mimeType: 'video/webm;codecs=vp8' });
    }
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm')) {
      recorderAttempts.push({ mimeType: 'video/webm' });
    }
    recorderAttempts.push({});

    recordedChunks = [];
    totalRecordedBytes = 0;
    discardFlag = false;
    isMuted = false;
    $('btn-mute').textContent = 'Mute Mic';

    let activeMime = bestMime;
    let startedRecorder = null;
    let lastRecErr = null;
    for (const opts of recorderAttempts) {
      let candidate = null;
      try {
        candidate = Object.keys(opts).length > 0 ? new MediaRecorder(finalStream, opts) : new MediaRecorder(finalStream);
        activeMime = candidate.mimeType || opts.mimeType || bestMime || 'video/webm';

        candidate.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            recordedChunks.push(e.data);
            totalRecordedBytes += e.data.size;
            $('rec-size-badge').textContent = formatBytes(totalRecordedBytes);
          }
        };

        candidate.onerror = (ev) => {
          cleanupStreams(true);
          resetUI();
          showToast('Recording error: ' + (ev?.error?.message || 'Error starting recording'));
        };

        candidate.onstop = async () => {
          if (isPaused && pauseStartedAt > 0) {
            pausedDuration += Date.now() - pauseStartedAt;
          }
          const durationSec = Math.max(1, Math.round((Date.now() - startTime - pausedDuration) / 1000));
          const thumbDataUrl = captureRecorderFrameDataUrl('image/jpeg', 0.74);
          const outW = needsCanvas ? previewCanvas.width : (screenVideo?.videoWidth || camVideo?.videoWidth || previewCanvas.width);
          const outH = needsCanvas ? previewCanvas.height : (screenVideo?.videoHeight || camVideo?.videoHeight || previewCanvas.height);
          cleanupStreams(true);

          if (discardFlag || recordedChunks.length === 0) {
            showToast('Recording discarded.');
            resetUI();
            return;
          }

          const blob = new Blob(recordedChunks, { type: activeMime });
          const saved = await saveCapture({
            type: 'video',
            title: `Screen Recording ${new Date().toLocaleTimeString()}`,
            url: 'Local Recording',
            createdAt: Date.now(),
            width: outW,
            height: outH,
            duration: durationSec,
            mimeType: activeMime,
            blob,
            thumbnailDataUrl: thumbDataUrl
          });

          location.href = chrome.runtime.getURL(`video_editor/video_editor.html?id=${encodeURIComponent(saved.id)}&autosave=1`);
        };

        candidate.start(1000);
        startedRecorder = candidate;
        break;
      } catch (recErr) {
        lastRecErr = recErr;
        if (candidate && candidate.state !== 'inactive') {
          try { candidate.stop(); } catch {}
        }
      }
    }
    if (!startedRecorder) {
      throw lastRecErr || new Error('Could not initialize MediaRecorder.');
    }
    mediaRecorder = startedRecorder;
    isRecording = true;
    isPaused = false;
    startTime = Date.now();
    pausedDuration = 0;
    pauseStartedAt = 0;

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
    $('btn-test-devices').disabled = true;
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

    if (autoFocusBack && sourceTabId && selectedMode !== 'camera') {
      chrome.runtime.sendMessage({ action: 'FOCUS_TAB', tabId: sourceTabId }).catch(() => {});
    }

    showToast('Recording started!');
  } catch (err) {
    cleanupStreams(true);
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
    pauseStartedAt = 0;
    $('btn-pause').textContent = 'Pause';
    showToast('Recording resumed');
  }
  chrome.runtime.sendMessage({
    action: 'RECORDING_STATE_UPDATE',
    state: {
      active: true,
      paused: isPaused,
      pausedAt: pauseStartedAt,
      pausedAccumMs: pausedDuration
    }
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
  chrome.runtime.sendMessage({
    action: 'RECORDING_STATE_UPDATE',
    state: { active: true, paused: isPaused, muted: isMuted }
  }).catch(() => {});
}

function captureRecorderFrameDataUrl(mime = 'image/jpeg', quality = 0.74, maxDim = 480) {
  try {
    const v = screenVideo || camVideo;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      const c = document.createElement('canvas');
      const s = maxDim ? Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight)) : 1;
      c.width = Math.max(1, Math.round(v.videoWidth * s));
      c.height = Math.max(1, Math.round(v.videoHeight * s));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return c.toDataURL(mime, quality);
    }
    if (previewCanvas.width > 0 && previewCanvas.height > 0) {
      return previewCanvas.toDataURL(mime, quality);
    }
  } catch {}
  return '';
}

async function takeSnapshot() {
  if (!isRecording) return;
  const dataUrl = captureRecorderFrameDataUrl('image/png', 1, 0);
  if (!dataUrl) {
    showToast('No video frame ready.');
    return;
  }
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
    cleanupStreams(true);
    resetUI();
  }
}

function cleanupStreams(notifySW = true) {
  isRecording = false;
  isPaused = false;
  if (compositeRaf) {
    cancelAnimationFrame(compositeRaf);
    compositeRaf = null;
  }
  if (compositeWorker) {
    compositeWorker.postMessage({ cmd: 'stop' });
    compositeWorker.terminate();
    compositeWorker = null;
  }
  if (compositeTimer) {
    clearInterval(compositeTimer);
    compositeTimer = null;
  }
  if (meterRaf) {
    cancelAnimationFrame(meterRaf);
    meterRaf = null;
  }
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  [screenStream, camStream, micStream].forEach((s) => {
    if (s) s.getTracks().forEach((t) => t.stop());
  });
  screenStream = camStream = micStream = null;
  screenVideo = camVideo = null;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
    analyser = null;
  }
  $('audio-meter-fill').style.width = '0%';
  if (notifySW) {
    chrome.runtime.sendMessage({ action: 'RECORDING_STATE_UPDATE', state: { active: false, paused: false } }).catch(() => {});
    if (sourceTabId) {
      chrome.runtime.sendMessage({ action: 'REMOVE_LIVE_TOOLBAR', tabId: sourceTabId }).catch(() => {});
    }
  }
}

function resetUI() {
  $('live-pill').classList.add('hidden');
  $('btn-start').classList.remove('hidden');
  $('btn-test-devices').disabled = false;
  $('btn-pause').classList.add('hidden');
  $('btn-mute').classList.add('hidden');
  $('btn-snapshot').classList.add('hidden');
  $('btn-stop').classList.add('hidden');
  $('btn-discard').classList.add('hidden');
  $('stage-placeholder').classList.remove('hidden');
  $('config-panel').style.opacity = '1';
  $('config-panel').style.pointerEvents = 'auto';
  $('rec-timer').textContent = '00:00';
  $('rec-size-badge').textContent = '0 B';
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'RECORDER_COMMAND') {
    if (msg.command === 'TOGGLE_PAUSE') togglePause();
    else if (msg.command === 'TOGGLE_MUTE') toggleMute();
    else if (msg.command === 'TAKE_SNAPSHOT') takeSnapshot();
    else if (msg.command === 'DISCARD') stopRecording(true);
    else if (msg.command === 'STOP') stopRecording(false);
    sendResponse({ ok: true });
    return false;
  }
  if (msg.action === 'START_WITH_STREAM_ID') {
    startRecording({
      streamId: msg.streamId,
      canRequestAudioTrack: Boolean(msg.canRequestAudioTrack)
    });
    sendResponse({ ok: true });
    return false;
  }
  if (msg.action === 'CAPTURE_DESKTOP_FRAME_WITH_STREAM_ID') {
    captureDesktopScreenshotFlow({ streamId: msg.streamId });
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

async function init() {
  settings = await getSettings();
  applyTheme(settings.theme);
  await populateDevices();

  const params = new URLSearchParams(location.search);
  const modeParam = params.get('mode') || settings.recordMode || 'desktop';
  sourceTabId = params.get('sourceTabId') ? Number(params.get('sourceTabId')) : null;
  autoFocusBack = params.get('autoFocusBack') === '1';

  if (modeParam === 'desktop-screenshot') {
    desktopDelaySec = Number(params.get('delay')) || 0;
    $('page-heading').textContent = 'Desktop & App Window Screenshot';
    $('config-panel').classList.add('hidden');
    $('btn-test-devices').classList.add('hidden');
    $('btn-start').classList.add('hidden');
    $('btn-capture-desktop-frame').classList.remove('hidden');
    $('placeholder-title').textContent = desktopDelaySec > 0
      ? `Capture Entire Screen or App Window (${desktopDelaySec}s Delay)`
      : 'Capture Entire Screen or Specific App Window';
    $('placeholder-desc').textContent = 'Click the button below, select any monitor or desktop window, and it will open straight in the Annotation Studio.';
    $('btn-capture-desktop-frame').addEventListener('click', captureDesktopScreenshotFlow);
  } else {
    selectedMode = modeParam;
    updateModeVisibility();
    syncAreaSliders();

    $('cfg-tab-scope').value = params.get('tabScope') || settings.recordTabScope || 'tab-only';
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
    $('cfg-cam-size').value = settings.webcamSize || 'medium';
    $('cfg-cam-mirror').checked = settings.webcamMirror !== false;
  }

  // Area crop presets & sliders
  $('area-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const map = {
      full: { x: 0, y: 0, w: 1, h: 1 },
      center75: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
      square: { x: 0.22, y: 0.05, w: 0.56, h: 0.90 },
      left: { x: 0, y: 0, w: 0.5, h: 1 },
      right: { x: 0.5, y: 0, w: 0.5, h: 1 }
    };
    if (map[btn.dataset.preset]) {
      areaCrop = { ...map[btn.dataset.preset] };
      syncAreaSliders();
    }
  });
  ['crop-x', 'crop-y', 'crop-w', 'crop-h'].forEach((id) => {
    $(id).addEventListener('input', () => {
      areaCrop = {
        x: Number($('crop-x').value) / 100,
        y: Number($('crop-y').value) / 100,
        w: Number($('crop-w').value) / 100,
        h: Number($('crop-h').value) / 100
      };
      syncAreaSliders();
    });
  });

  // Bind UI buttons
  $('mode-pills').addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    selectedMode = pill.dataset.mode;
    updateModeVisibility();
  });

  $('btn-test-devices').addEventListener('click', toggleDeviceTest);
  $('btn-start').addEventListener('click', () => startRecording(null));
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
