/**
 * Yasin Screenshot v2.1 — Invisible Offscreen Recording & Desktop Frame Engine
 * Runs completely silently inside Chrome's MV3 Offscreen Document (ZERO extra tabs/windows!).
 *
 * Key engineering details:
 * - Direct video track pass-through when no canvas compositing is needed (native 60 FPS, low CPU).
 * - Interval-driven canvas compositor (NOT requestAnimationFrame, which Chrome throttles in hidden offscreen docs)
 *   when Custom Area crop or Webcam PiP is enabled.
 * - Tab Audio Passthrough to audioCtx.destination so the user still hears tab audio while recording.
 * - Automatic retry without desktop audio if user didn't check "Share system audio" in Chrome's picker.
 */
import { RESOLUTION_MAP } from '../lib/settings.js';
import { saveCapture, putStaging } from '../lib/storage.js';

const WEBCAM_SIZE_RATIO = { small: 0.16, medium: 0.24, large: 0.34 };

let screenStream = null;
let camStream = null;
let micStream = null;
let audioCtx = null;
let mediaRecorder = null;
let recordedChunks = [];
let compositeTimer = null;
let compositorCanvas = null;
let screenVideo = null;
let camVideo = null;

let isRecording = false;
let isPrepared = false;
let isPaused = false;
let isMuted = false;
let discardFlag = false;
let startTime = 0;
let pausedDuration = 0;
let pauseStartedAt = 0;
let activeMimeType = 'video/webm';
let activeTitle = 'Screen Recording';
let preparedHasAudio = false;
let preparedFormat = 'webm';
let preparedBitrate = 6_000_000;
let preparedTracks = [];
let pendingDesktopStream = null;
let pendingDesktopVideo = null;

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
  const order = preferredFormat === 'mp4'
    ? [...mp4List, ...webmList]
    : [...webmList, ...mp4List];
  for (const mime of order) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

function createHiddenVideo(stream) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = stream;
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      v.play().catch(() => {});
      resolve(v);
    };
    v.onloadedmetadata = done;
    v.onerror = () => {
      if (settled) return;
      settled = true;
      reject(new Error('Failed to load captured video stream.'));
    };
    if (v.readyState >= 1) done();
  });
}

function captureThumbnailFromVideoOrCanvas() {
  try {
    const c = document.createElement('canvas');
    if (compositorCanvas && compositorCanvas.width > 0) {
      const s = Math.min(1, 480 / Math.max(compositorCanvas.width, compositorCanvas.height));
      c.width = Math.max(1, Math.round(compositorCanvas.width * s));
      c.height = Math.max(1, Math.round(compositorCanvas.height * s));
      c.getContext('2d').drawImage(compositorCanvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.76);
    }
    const v = screenVideo || camVideo;
    if (v && v.videoWidth > 0) {
      const s = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.max(1, Math.round(v.videoWidth * s));
      c.height = Math.max(1, Math.round(v.videoHeight * s));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.76);
    }
  } catch {
    // Ignore thumbnail errors
  }
  return '';
}

function cleanupPendingDesktop() {
  if (pendingDesktopStream) {
    pendingDesktopStream.getTracks().forEach((t) => t.stop());
    pendingDesktopStream = null;
  }
  pendingDesktopVideo = null;
}

function cleanupAll() {
  isRecording = false;
  isPrepared = false;
  isPaused = false;
  isMuted = false;
  preparedHasAudio = false;
  preparedTracks = [];
  if (compositeTimer) {
    clearInterval(compositeTimer);
    compositeTimer = null;
  }
  [screenStream, camStream, micStream].forEach((s) => {
    if (s) s.getTracks().forEach((t) => t.stop());
  });
  cleanupPendingDesktop();
  screenStream = null;
  camStream = null;
  micStream = null;
  screenVideo = null;
  camVideo = null;
  compositorCanvas = null;
  mediaRecorder = null;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

async function acquireCapturedStream(sourceType, streamId, resPreset, fps, wantAudio) {
  const baseVideo = {
    mandatory: {
      chromeMediaSource: sourceType,
      chromeMediaSourceId: streamId,
      maxWidth: resPreset.width,
      maxHeight: resPreset.height,
      maxFrameRate: fps
    }
  };
  const baseAudio = wantAudio
    ? {
        mandatory: {
          chromeMediaSource: sourceType,
          chromeMediaSourceId: streamId
        }
      }
    : false;

  try {
    return await navigator.mediaDevices.getUserMedia({ video: baseVideo, audio: baseAudio });
  } catch (err) {
    if (wantAudio && sourceType === 'tab') {
      return await navigator.mediaDevices.getUserMedia({ video: baseVideo, audio: false });
    }
    throw err;
  }
}

async function prepareOffscreenRecording(cfg) {
  if (isRecording || isPrepared) {
    return { ok: false, error: 'A recording is already active.' };
  }

  try {
    const mode = cfg.mode || 'desktop';
    const resPreset = RESOLUTION_MAP[cfg.quality] || RESOLUTION_MAP['1080p'];
    const fps = Number(cfg.fps) || 30;
    const format = cfg.format || 'webm';
    const wantMic = Boolean(cfg.mic);
    const wantSysAudio = Boolean(cfg.systemAudio);
    const wantWebcam = Boolean(cfg.webcam) || mode === 'camera';
    const areaCrop = cfg.areaCrop || null;
    const warnings = [];

    activeTitle = cfg.title || `Screen Recording ${new Date().toLocaleTimeString()}`;

    if (mode === 'tab' || (mode === 'area' && cfg.sourceType === 'tab')) {
      screenStream = await acquireCapturedStream('tab', cfg.streamId, resPreset, fps, wantSysAudio);
      screenVideo = await createHiddenVideo(screenStream);
    } else if (mode !== 'camera') {
      screenStream = await acquireCapturedStream('desktop', cfg.streamId, resPreset, fps, wantSysAudio);
      screenVideo = await createHiddenVideo(screenStream);
    }

    if (screenStream && screenStream.getVideoTracks()[0]) {
      screenStream.getVideoTracks()[0].addEventListener('ended', () => {
        if (isRecording) {
          stopOffscreenRecording(false);
        } else if (isPrepared) {
          cleanupAll();
        }
      });
    }

    // 2. Acquire optional Webcam stream
    if (wantWebcam) {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: mode === 'camera' ? resPreset.width : 640 },
            height: { ideal: mode === 'camera' ? resPreset.height : 480 },
            frameRate: { ideal: fps }
          },
          audio: false
        });
        camVideo = await createHiddenVideo(camStream);
      } catch {
        if (mode === 'camera') {
          throw new Error('Camera permission denied. Allow camera access in Chrome site settings or use Studio Mode once.');
        }
        warnings.push('Webcam permission not granted yet — recording without PiP.');
      }
    }

    // 3. Acquire optional Microphone stream
    if (wantMic) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true }
        });
      } catch {
        warnings.push('Microphone permission not granted yet — recording without mic.');
      }
    }

    // 4. Determine whether canvas compositing is needed
    const needsCanvas = (mode === 'area' && areaCrop) || (screenVideo && camVideo) || (mode === 'camera' && cfg.webcamMirror !== false);
    const combinedTracks = [];

    if (needsCanvas) {
      let rawW = screenVideo ? (screenVideo.videoWidth || resPreset.width) : (camVideo?.videoWidth || 1280);
      let rawH = screenVideo ? (screenVideo.videoHeight || resPreset.height) : (camVideo?.videoHeight || 720);
      if (mode === 'area' && areaCrop && screenVideo) {
        rawW = Math.max(64, Math.round(rawW * areaCrop.w));
        rawH = Math.max(64, Math.round(rawH * areaCrop.h));
      }
      const scale = Math.min(1, resPreset.width / Math.max(1, rawW), resPreset.height / Math.max(1, rawH));
      compositorCanvas = document.createElement('canvas');
      compositorCanvas.width = Math.max(2, Math.round(rawW * scale) & ~1);
      compositorCanvas.height = Math.max(2, Math.round(rawH * scale) & ~1);
      const cCtx = compositorCanvas.getContext('2d');

      const drawFrame = () => {
        if (!compositorCanvas) return;
        cCtx.fillStyle = '#0f172a';
        cCtx.fillRect(0, 0, compositorCanvas.width, compositorCanvas.height);

        if (screenVideo && screenVideo.readyState >= 2) {
          if (mode === 'area' && areaCrop) {
            const sx = Math.round(screenVideo.videoWidth * areaCrop.x);
            const sy = Math.round(screenVideo.videoHeight * areaCrop.y);
            const sw = Math.max(2, Math.round(screenVideo.videoWidth * areaCrop.w));
            const sh = Math.max(2, Math.round(screenVideo.videoHeight * areaCrop.h));
            cCtx.drawImage(screenVideo, sx, sy, sw, sh, 0, 0, compositorCanvas.width, compositorCanvas.height);
          } else {
            cCtx.drawImage(screenVideo, 0, 0, compositorCanvas.width, compositorCanvas.height);
          }
        } else if (camVideo && camVideo.readyState >= 2) {
          cCtx.save();
          if (cfg.webcamMirror !== false) {
            cCtx.translate(compositorCanvas.width, 0);
            cCtx.scale(-1, 1);
          }
          cCtx.drawImage(camVideo, 0, 0, compositorCanvas.width, compositorCanvas.height);
          cCtx.restore();
        }

        // Webcam PiP
        if (screenVideo && camVideo && camVideo.readyState >= 2) {
          const ratio = WEBCAM_SIZE_RATIO[cfg.webcamSize] || 0.24;
          const pipSize = Math.round(Math.min(compositorCanvas.width, compositorCanvas.height) * ratio);
          const margin = 24;
          const pos = cfg.webcamPosition || 'bottom-left';
          const shape = cfg.webcamShape || 'circle';
          const mirror = cfg.webcamMirror !== false;

          let px = margin;
          let py = compositorCanvas.height - pipSize - margin;
          if (pos === 'bottom-right') px = compositorCanvas.width - pipSize - margin;
          else if (pos === 'top-left') py = margin;
          else if (pos === 'top-right') { px = compositorCanvas.width - pipSize - margin; py = margin; }

          cCtx.save();
          cCtx.beginPath();
          if (shape === 'circle') {
            cCtx.arc(px + pipSize / 2, py + pipSize / 2, pipSize / 2, 0, Math.PI * 2);
          } else {
            cCtx.roundRect(px, py, pipSize, pipSize, 18);
          }
          cCtx.closePath();
          cCtx.clip();

          const vw = camVideo.videoWidth || 640;
          const vh = camVideo.videoHeight || 480;
          const minSide = Math.min(vw, vh);
          const sx = (vw - minSide) / 2;
          const sy = (vh - minSide) / 2;
          if (mirror) {
            cCtx.translate(px + pipSize, py);
            cCtx.scale(-1, 1);
            cCtx.drawImage(camVideo, sx, sy, minSide, minSide, 0, 0, pipSize, pipSize);
          } else {
            cCtx.drawImage(camVideo, sx, sy, minSide, minSide, px, py, pipSize, pipSize);
          }
          cCtx.restore();

          cCtx.save();
          cCtx.strokeStyle = '#ffffff';
          cCtx.lineWidth = 4;
          cCtx.beginPath();
          if (shape === 'circle') {
            cCtx.arc(px + pipSize / 2, py + pipSize / 2, pipSize / 2, 0, Math.PI * 2);
          } else {
            cCtx.roundRect(px, py, pipSize, pipSize, 18);
          }
          cCtx.stroke();
          cCtx.restore();
        }
      };

      drawFrame();
      // Interval-driven compositor (requestAnimationFrame is throttled in hidden offscreen docs)
      compositeTimer = setInterval(drawFrame, Math.max(16, Math.round(1000 / fps)));
      const cStream = compositorCanvas.captureStream(fps);
      cStream.getVideoTracks().forEach((t) => combinedTracks.push(t));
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

      if (hasSysTrack) {
        const sysSrc = audioCtx.createMediaStreamSource(new MediaStream(screenStream.getAudioTracks()));
        sysSrc.connect(dest);
        if (cfg.sourceType === 'tab' || mode === 'tab') {
          sysSrc.connect(audioCtx.destination);
        }
      }
      if (hasMicTrack) {
        const micSrc = audioCtx.createMediaStreamSource(micStream);
        micSrc.connect(dest);
      }
      dest.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
    }

    if (!combinedTracks.some((t) => t.kind === 'video')) {
      throw new Error('No video track available to record.');
    }

    preparedTracks = combinedTracks;
    preparedHasAudio = combinedTracks.some((t) => t.kind === 'audio');
    preparedFormat = format;
    preparedBitrate = resPreset.bitrate;
    isPrepared = true;

    return { ok: true, warnings };
  } catch (err) {
    cleanupAll();
    return { ok: false, error: err?.message || String(err) };
  }
}

function createAndStartMediaRecorder(finalStream, preferredFormat, hasAudio, bitrate) {
  const bestMime = pickBestMimeType(preferredFormat, hasAudio);
  const attempts = [
    { mimeType: bestMime, videoBitsPerSecond: bitrate },
    { mimeType: bestMime }
  ];
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
    attempts.push({ mimeType: 'video/webm;codecs=vp8' });
  }
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm')) {
    attempts.push({ mimeType: 'video/webm' });
  }
  attempts.push({});

  let lastErr = null;
  for (const opts of attempts) {
    let candidate = null;
    try {
      candidate = Object.keys(opts).length > 0 ? new MediaRecorder(finalStream, opts) : new MediaRecorder(finalStream);
      activeMimeType = candidate.mimeType || opts.mimeType || bestMime || 'video/webm';
      recordedChunks = [];
      discardFlag = false;
      isPaused = false;
      isMuted = false;

      candidate.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunks.push(e.data);
        }
      };

      candidate.onerror = (ev) => {
        const errMsg = ev?.error?.message || 'Error starting recording.';
        cleanupAll();
        chrome.runtime.sendMessage({ action: 'OFFSCREEN_RECORDING_ERROR', error: errMsg }).catch(() => {});
      };

      candidate.onstop = async () => {
        if (isPaused && pauseStartedAt > 0) {
          pausedDuration += Date.now() - pauseStartedAt;
        }
        const durationSec = Math.max(1, Math.round((Date.now() - startTime - pausedDuration) / 1000));
        const thumbDataUrl = captureThumbnailFromVideoOrCanvas();
        const outW = compositorCanvas ? compositorCanvas.width : (screenVideo?.videoWidth || camVideo?.videoWidth || 1280);
        const outH = compositorCanvas ? compositorCanvas.height : (screenVideo?.videoHeight || camVideo?.videoHeight || 720);
        const wasDiscarded = discardFlag;
        const chunksCopy = recordedChunks.slice();
        recordedChunks = [];

        cleanupAll();

        if (wasDiscarded || chunksCopy.length === 0) {
          chrome.runtime.sendMessage({ action: 'OFFSCREEN_RECORDING_ENDED', discarded: true });
          return;
        }

        const blob = new Blob(chunksCopy, { type: activeMimeType });
        const saved = await saveCapture({
          type: 'video',
          title: activeTitle,
          url: 'Local Recording',
          createdAt: Date.now(),
          width: outW,
          height: outH,
          duration: durationSec,
          mimeType: activeMimeType,
          blob,
          thumbnailDataUrl: thumbDataUrl
        });

        chrome.runtime.sendMessage({
          action: 'OFFSCREEN_RECORDING_ENDED',
          discarded: false,
          captureId: saved.id
        });
      };

      candidate.start(1000);
      return candidate;
    } catch (err) {
      lastErr = err;
      if (candidate && candidate.state !== 'inactive') {
        try { candidate.stop(); } catch {}
      }
    }
  }
  throw lastErr || new Error('Could not initialize MediaRecorder.');
}

function beginPreparedRecording() {
  if (!isPrepared || preparedTracks.length === 0) {
    cleanupAll();
    return { ok: false, error: 'Screen sharing was stopped before recording started.' };
  }
  try {
    const liveTracks = preparedTracks.filter((t) => t.readyState === 'live');
    if (!liveTracks.some((t) => t.kind === 'video')) {
      cleanupAll();
      return { ok: false, error: 'Video stream ended before recording started.' };
    }
    const finalStream = new MediaStream(liveTracks);
    mediaRecorder = createAndStartMediaRecorder(finalStream, preparedFormat, preparedHasAudio, preparedBitrate);
    isPrepared = false;
    isRecording = true;
    startTime = Date.now();
    pausedDuration = 0;
    pauseStartedAt = 0;
    return { ok: true, startedAt: startTime };
  } catch (err) {
    cleanupAll();
    return { ok: false, error: err?.message || String(err) };
  }
}

async function startOffscreenRecording(cfg) {
  const prep = await prepareOffscreenRecording(cfg);
  if (!prep.ok) return prep;
  const started = beginPreparedRecording();
  if (!started.ok) return started;
  return { ok: true, startedAt: started.startedAt, warnings: prep.warnings || [] };
}

function stopOffscreenRecording(discard = false) {
  discardFlag = Boolean(discard);
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  } else {
    cleanupAll();
    chrome.runtime.sendMessage({ action: 'OFFSCREEN_RECORDING_ENDED', discarded: true });
  }
}

async function prepareDesktopFrame(streamId) {
  cleanupPendingDesktop();
  try {
    pendingDesktopStream = await navigator.mediaDevices.getUserMedia({
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: streamId,
          maxWidth: 3840,
          maxHeight: 2160
        }
      },
      audio: false
    });
    pendingDesktopVideo = await createHiddenVideo(pendingDesktopStream);
    return { ok: true };
  } catch (err) {
    cleanupPendingDesktop();
    return { ok: false, error: err?.message || String(err) };
  }
}

async function snapDesktopFrame(title = 'Desktop / Window Capture') {
  try {
    if (!pendingDesktopStream || !pendingDesktopVideo) {
      return { ok: false, error: 'No desktop video stream available.' };
    }
    await new Promise((r) => setTimeout(r, 150));
    const c = document.createElement('canvas');
    c.width = pendingDesktopVideo.videoWidth || 1920;
    c.height = pendingDesktopVideo.videoHeight || 1080;
    c.getContext('2d').drawImage(pendingDesktopVideo, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL('image/png');
    cleanupPendingDesktop();

    const stagingId = await putStaging({
      kind: 'single-image',
      dataUrl,
      title,
      url: 'Desktop Capture',
      capturedAt: Date.now()
    });
    return { ok: true, stagingId };
  } catch (err) {
    cleanupPendingDesktop();
    return { ok: false, error: err?.message || String(err) };
  }
}

async function captureSingleDesktopFrame(streamId, title = 'Desktop / Window Capture') {
  const prep = await prepareDesktopFrame(streamId);
  if (!prep.ok) return prep;
  return snapDesktopFrame(title);
}

async function takeRecordingSnapshot() {
  try {
    const c = document.createElement('canvas');
    if (compositorCanvas && compositorCanvas.width > 0) {
      c.width = compositorCanvas.width;
      c.height = compositorCanvas.height;
      c.getContext('2d').drawImage(compositorCanvas, 0, 0);
    } else {
      const v = screenVideo || camVideo;
      if (!v || !v.videoWidth) return { ok: false, error: 'No video frame ready' };
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
    }
    const dataUrl = c.toDataURL('image/png');
    const stagingId = await putStaging({
      kind: 'single-image',
      dataUrl,
      title: `Recording Snapshot ${new Date().toLocaleTimeString()}`,
      url: 'Screen Recording Frame',
      capturedAt: Date.now()
    });
    return { ok: true, stagingId };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== 'offscreen') return false;

  (async () => {
    try {
      switch (msg.action) {
        case 'OFFSCREEN_PREPARE_RECORDING':
          sendResponse(await prepareOffscreenRecording(msg.config || {}));
          break;
        case 'OFFSCREEN_BEGIN_RECORDING':
          sendResponse(beginPreparedRecording());
          break;
        case 'OFFSCREEN_ABORT_PREPARE':
          cleanupAll();
          sendResponse({ ok: true });
          break;
        case 'OFFSCREEN_START_RECORDING':
          sendResponse(await startOffscreenRecording(msg.config || {}));
          break;
        case 'OFFSCREEN_PREPARE_DESKTOP_FRAME':
          sendResponse(await prepareDesktopFrame(msg.streamId));
          break;
        case 'OFFSCREEN_SNAP_DESKTOP_FRAME':
          sendResponse(await snapDesktopFrame(msg.title));
          break;
        case 'OFFSCREEN_CANCEL_DESKTOP_FRAME':
          cleanupPendingDesktop();
          sendResponse({ ok: true });
          break;
        case 'OFFSCREEN_CAPTURE_DESKTOP_FRAME':
          sendResponse(await captureSingleDesktopFrame(msg.streamId, msg.title));
          break;
        case 'OFFSCREEN_CONTROL': {
          const cmd = msg.command;
          if (cmd === 'STOP') {
            stopOffscreenRecording(false);
            sendResponse({ ok: true });
          } else if (cmd === 'DISCARD') {
            stopOffscreenRecording(true);
            sendResponse({ ok: true });
          } else if (cmd === 'TOGGLE_PAUSE') {
            if (mediaRecorder && isRecording) {
              if (!isPaused) {
                mediaRecorder.pause();
                isPaused = true;
                pauseStartedAt = Date.now();
              } else {
                mediaRecorder.resume();
                isPaused = false;
                pausedDuration += Date.now() - pauseStartedAt;
                pauseStartedAt = 0;
              }
              sendResponse({ ok: true, paused: isPaused });
            } else {
              sendResponse({ ok: false, error: 'Not recording' });
            }
          } else if (cmd === 'TOGGLE_MUTE') {
            if (micStream) {
              isMuted = !isMuted;
              micStream.getAudioTracks().forEach((t) => { t.enabled = !isMuted; });
              sendResponse({ ok: true, muted: isMuted });
            } else {
              sendResponse({ ok: false, error: 'No active microphone track' });
            }
          } else if (cmd === 'TAKE_SNAPSHOT') {
            sendResponse(await takeRecordingSnapshot());
          } else {
            sendResponse({ ok: false, error: 'Unknown control command' });
          }
          break;
        }
        default:
          sendResponse({ ok: false, error: `Unknown offscreen action: ${msg.action}` });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true;
});
