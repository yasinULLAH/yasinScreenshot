/**
 * Yasin Screenshot — Content Script
 * Powers:
 * 1) Selected Area Capture (drag, resize, live WxH, Capture/Copy/Download)
 * 2) Full-Page Smart Scrolling Capture (with automatic fixed/sticky element hiding)
 * 3) Visual Countdown Overlay for Delayed Capture
 * 4) Live On-Screen Recording Annotation Toolbar & Click Highlighting
 */
(() => {
  if (window.__YASIN_SCREENSHOT_LOADED__) return;
  window.__YASIN_SCREENSHOT_LOADED__ = true;

  // =========================================================================
  // 1. SELECTED AREA CAPTURE OVERLAY
  // =========================================================================
  let areaCleanup = null;

  function startAreaSelect() {
    if (areaCleanup) areaCleanup();

    const overlay = document.createElement('div');
    overlay.id = 'yasin-area-overlay';

    const backdrop = document.createElement('div');
    backdrop.id = 'yasin-area-backdrop';

    const hint = document.createElement('div');
    hint.id = 'yasin-area-hint';
    hint.textContent = 'Drag to select an area • Press Esc to cancel';

    const box = document.createElement('div');
    box.id = 'yasin-area-box';

    const dims = document.createElement('div');
    dims.id = 'yasin-area-dims';
    box.appendChild(dims);

    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((dir) => {
      const h = document.createElement('div');
      h.className = 'yasin-handle';
      h.dataset.dir = dir;
      box.appendChild(h);
    });

    const toolbar = document.createElement('div');
    toolbar.id = 'yasin-area-toolbar';
    toolbar.innerHTML = `
      <button type="button" class="yasin-btn-primary" data-act="edit">Capture &amp; Edit</button>
      <button type="button" data-act="copy">Copy</button>
      <button type="button" data-act="download">Download</button>
      <button type="button" class="yasin-btn-cancel" data-act="cancel">Cancel</button>
    `;

    overlay.append(backdrop, hint, box, toolbar);
    document.documentElement.appendChild(overlay);

    let rect = { x: 0, y: 0, w: 0, h: 0 };
    let mode = null; // 'draw' | 'move' | 'resize'
    let resizeDir = '';
    let startX = 0;
    let startY = 0;
    let origRect = null;

    function updateBoxUI() {
      if (rect.w < 4 || rect.h < 4) {
        box.style.display = 'none';
        toolbar.style.display = 'none';
        backdrop.style.display = 'block';
        return;
      }
      backdrop.style.display = 'none';
      box.style.display = 'block';
      box.style.left = `${rect.x}px`;
      box.style.top = `${rect.y}px`;
      box.style.width = `${rect.w}px`;
      box.style.height = `${rect.h}px`;
      dims.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)} px`;

      toolbar.style.display = 'flex';
      const tbW = toolbar.offsetWidth || 300;
      const tbH = toolbar.offsetHeight || 40;
      let tx = rect.x + rect.w - tbW;
      let ty = rect.y + rect.h + 10;
      if (tx < 10) tx = 10;
      if (tx + tbW > window.innerWidth - 10) tx = window.innerWidth - tbW - 10;
      if (ty + tbH > window.innerHeight - 10) ty = Math.max(10, rect.y - tbH - 10);
      toolbar.style.left = `${tx}px`;
      toolbar.style.top = `${ty}px`;
    }

    function onPointerDown(e) {
      if (toolbar.contains(e.target)) return;
      e.preventDefault();
      hint.style.display = 'none';
      startX = e.clientX;
      startY = e.clientY;

      if (e.target.classList.contains('yasin-handle')) {
        mode = 'resize';
        resizeDir = e.target.dataset.dir;
        origRect = { ...rect };
      } else if (e.target === box) {
        mode = 'move';
        origRect = { ...rect };
      } else {
        mode = 'draw';
        rect = { x: startX, y: startY, w: 0, h: 0 };
        updateBoxUI();
      }
    }

    function onPointerMove(e) {
      if (!mode) return;
      const cx = Math.max(0, Math.min(window.innerWidth, e.clientX));
      const cy = Math.max(0, Math.min(window.innerHeight, e.clientY));

      if (mode === 'draw') {
        rect = {
          x: Math.min(startX, cx),
          y: Math.min(startY, cy),
          w: Math.abs(cx - startX),
          h: Math.abs(cy - startY)
        };
      } else if (mode === 'move') {
        const dx = cx - startX;
        const dy = cy - startY;
        rect.x = Math.max(0, Math.min(window.innerWidth - origRect.w, origRect.x + dx));
        rect.y = Math.max(0, Math.min(window.innerHeight - origRect.h, origRect.y + dy));
      } else if (mode === 'resize') {
        let { x, y, w, h } = origRect;
        const dx = cx - startX;
        const dy = cy - startY;
        if (resizeDir.includes('e')) w = Math.max(12, origRect.w + dx);
        if (resizeDir.includes('s')) h = Math.max(12, origRect.h + dy);
        if (resizeDir.includes('w')) {
          const nx = Math.min(origRect.x + origRect.w - 12, origRect.x + dx);
          w = origRect.w + (origRect.x - nx);
          x = nx;
        }
        if (resizeDir.includes('n')) {
          const ny = Math.min(origRect.y + origRect.h - 12, origRect.y + dy);
          h = origRect.h + (origRect.y - ny);
          y = ny;
        }
        rect = { x, y, w, h };
      }
      updateBoxUI();
    }

    function onPointerUp() {
      mode = null;
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') cleanup();
    }

    async function cropDataUrl(dataUrl, r, dpr) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const sx = Math.round(r.x * dpr);
          const sy = Math.round(r.y * dpr);
          const sw = Math.max(1, Math.round(r.w * dpr));
          const sh = Math.max(1, Math.round(r.h * dpr));
          const canvas = document.createElement('canvas');
          canvas.width = sw;
          canvas.height = sh;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve(canvas);
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    }

    function showMiniToast(text) {
      const t = document.createElement('div');
      t.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:2147483647;background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;font-family:sans-serif;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,0.3);';
      t.textContent = text;
      document.documentElement.appendChild(t);
      setTimeout(() => t.remove(), 2200);
    }

    toolbar.addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'cancel') {
        cleanup();
        return;
      }

      const finalRect = { ...rect };
      const dpr = window.devicePixelRatio || 1;
      cleanup();

      // Wait one frame for overlay removal
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      if (act === 'edit') {
        chrome.runtime.sendMessage({ action: 'AREA_SELECTED', mode: 'edit', rect: finalRect, dpr });
      } else if (act === 'copy' || act === 'download') {
        const res = await chrome.runtime.sendMessage({ action: 'AREA_SELECTED', mode: act, rect: finalRect, dpr });
        if (res && res.ok && res.dataUrl) {
          const canvas = await cropDataUrl(res.dataUrl, finalRect, dpr);
          if (act === 'copy') {
            canvas.toBlob(async (blob) => {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                showMiniToast('Copied selected area to clipboard!');
              } catch {
                showMiniToast('Clipboard copy blocked on this page — use Capture & Edit.');
              }
            }, 'image/png');
          } else {
            const croppedUrl = canvas.toDataURL('image/png');
            chrome.runtime.sendMessage({
              action: 'DOWNLOAD_DATA_URL',
              dataUrl: croppedUrl,
              ext: 'png',
              meta: { title: document.title, url: location.href }
            });
            showMiniToast('Downloaded selected area!');
          }
        }
      }
    });

    function cleanup() {
      overlay.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      areaCleanup = null;
    }

    areaCleanup = cleanup;
    overlay.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
  }

  // =========================================================================
  // 2. FULL-PAGE SMART SCROLLING CAPTURE
  // =========================================================================
  let fpState = null;

  function initFullPage(hideFixed) {
    const origScrollX = window.scrollX;
    const origScrollY = window.scrollY;
    const origScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';

    // Find fixed/sticky elements to hide cleanly after slice 0
    const fixedEls = [];
    if (hideFixed) {
      const all = document.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (el.id && el.id.startsWith('yasin-')) continue;
        const style = window.getComputedStyle(el);
        if (style.position === 'fixed' || style.position === 'sticky') {
          fixedEls.push({ el, prevVisibility: el.style.visibility });
        }
      }
    }

    const pill = document.createElement('div');
    pill.id = 'yasin-fullpage-pill';
    pill.innerHTML = `<span id="yasin-fp-text">Capturing Full Page… 0%</span><button type="button" id="yasin-fp-cancel">Cancel</button>`;
    document.documentElement.appendChild(pill);

    let cancelled = false;
    const onCancel = () => { cancelled = true; };
    pill.querySelector('#yasin-fp-cancel').addEventListener('click', onCancel);
    const onEsc = (e) => { if (e.key === 'Escape') cancelled = true; };
    window.addEventListener('keydown', onEsc);

    fpState = {
      origScrollX,
      origScrollY,
      origScrollBehavior,
      fixedEls,
      fixedHidden: false,
      pill,
      onEsc,
      isCancelled: () => cancelled
    };

    const totalWidth = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0, window.innerWidth);
    const totalHeight = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0, window.innerHeight);

    return {
      ok: true,
      totalWidth,
      totalHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      dpr: window.devicePixelRatio || 1
    };
  }

  function scrollFullPage(y, hideFixedNow, progress) {
    if (!fpState) return { ok: false };
    if (fpState.isCancelled()) return { ok: false, cancelled: true };

    if (hideFixedNow && !fpState.fixedHidden) {
      for (const item of fpState.fixedEls) {
        item.el.style.visibility = 'hidden';
      }
      fpState.fixedHidden = true;
    }

    window.scrollTo(0, y);
    const txt = fpState.pill.querySelector('#yasin-fp-text');
    if (txt) txt.textContent = `Capturing Full Page… ${progress || 0}%`;

    return { ok: true, actualY: window.scrollY, cancelled: fpState.isCancelled() };
  }

  function cleanupFullPage() {
    if (!fpState) return;
    for (const item of fpState.fixedEls) {
      item.el.style.visibility = item.prevVisibility;
    }
    window.scrollTo(fpState.origScrollX, fpState.origScrollY);
    document.documentElement.style.scrollBehavior = fpState.origScrollBehavior;
    window.removeEventListener('keydown', fpState.onEsc);
    fpState.pill.remove();
    fpState = null;
  }

  // =========================================================================
  // 3. VISUAL COUNTDOWN OVERLAY (DELAYED CAPTURE)
  // =========================================================================
  function runCountdown(seconds = 3, label = 'Capturing in') {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.id = 'yasin-countdown-overlay';
      overlay.innerHTML = `
        <div class="yasin-countdown-card">
          <div style="font-size:14px;opacity:0.85;font-weight:500;">${label}</div>
          <div class="yasin-countdown-num" id="yasin-cd-num">${seconds}</div>
          <div style="font-size:12px;opacity:0.65;">Press Esc to cancel</div>
        </div>
      `;
      document.documentElement.appendChild(overlay);

      let remaining = seconds;
      let timer = null;

      function finish(cancelled) {
        if (timer) clearInterval(timer);
        window.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve({ ok: !cancelled, cancelled });
      }

      function onKey(e) {
        if (e.key === 'Escape') finish(true);
      }
      window.addEventListener('keydown', onKey);

      timer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
          finish(false);
        } else {
          const numEl = overlay.querySelector('#yasin-cd-num');
          if (numEl) numEl.textContent = String(remaining);
        }
      }, 1000);
    });
  }

  // =========================================================================
  // 4. LIVE ON-SCREEN RECORDING ANNOTATION TOOLBAR
  // =========================================================================
  let liveState = null;

  function showLiveRecordToolbar() {
    if (liveState) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'yasin-live-canvas';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d');

    const toolbar = document.createElement('div');
    toolbar.id = 'yasin-live-toolbar';
    toolbar.innerHTML = `
      <button type="button" data-tool="cursor" class="active" title="Mouse Cursor">Cursor</button>
      <button type="button" data-tool="pen" title="Draw Pen">Pen</button>
      <button type="button" data-tool="highlighter" title="Highlighter">Highlight</button>
      <button type="button" data-tool="arrow" title="Arrow">Arrow</button>
      <button type="button" data-tool="rect" title="Rectangle">Rect</button>
      <input type="color" id="yasin-live-color" value="#ef4444" title="Color" style="width:26px;height:26px;border:none;background:none;cursor:pointer;">
      <button type="button" data-act="clear" title="Clear Drawings">Clear</button>
      <button type="button" data-act="clicks" class="active" title="Click Highlight Ring">Clicks</button>
      <button type="button" data-act="pause" title="Pause/Resume Recording">Pause</button>
      <button type="button" data-act="stop" class="stop-btn" title="Stop Recording">Stop</button>
    `;

    document.documentElement.append(canvas, toolbar);

    let tool = 'cursor';
    let color = '#ef4444';
    let clickHighlight = true;
    let drawing = false;
    let sx = 0, sy = 0;
    let snapshot = null;

    function onResize() {
      const prev = document.createElement('canvas');
      prev.width = canvas.width;
      prev.height = canvas.height;
      prev.getContext('2d').drawImage(canvas, 0, 0);
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.drawImage(prev, 0, 0);
    }

    function onWindowClick(e) {
      if (!clickHighlight || toolbar.contains(e.target)) return;
      const ring = document.createElement('div');
      ring.className = 'yasin-click-ripple';
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      document.documentElement.appendChild(ring);
      setTimeout(() => ring.remove(), 580);
    }

    function drawArrow(c, x1, y1, x2, y2, col) {
      const headLen = 14;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      c.beginPath();
      c.moveTo(x2, y2);
      c.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      c.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      c.closePath();
      c.fill();
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (tool === 'cursor') return;
      drawing = true;
      sx = e.clientX;
      sy = e.clientY;
      snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (tool === 'pen' || tool === 'highlighter') {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = tool === 'highlighter' ? `${color}55` : color;
        ctx.lineWidth = tool === 'highlighter' ? 18 : 4;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      if (tool === 'pen' || tool === 'highlighter') {
        ctx.lineTo(e.clientX, e.clientY);
        ctx.stroke();
      } else if (tool === 'rect' && snapshot) {
        ctx.putImageData(snapshot, 0, 0);
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(sx, sy, e.clientX - sx, e.clientY - sy);
      } else if (tool === 'arrow' && snapshot) {
        ctx.putImageData(snapshot, 0, 0);
        drawArrow(ctx, sx, sy, e.clientX, e.clientY, color);
      }
    });

    window.addEventListener('pointerup', () => {
      drawing = false;
      snapshot = null;
    });

    toolbar.querySelector('#yasin-live-color').addEventListener('input', (e) => {
      color = e.target.value;
    });

    toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.tool) {
        tool = btn.dataset.tool;
        toolbar.querySelectorAll('button[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        canvas.classList.toggle('drawing-active', tool !== 'cursor');
      } else if (btn.dataset.act === 'clear') {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else if (btn.dataset.act === 'clicks') {
        clickHighlight = !clickHighlight;
        btn.classList.toggle('active', clickHighlight);
      } else if (btn.dataset.act === 'pause') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_PAUSE' });
        btn.textContent = btn.textContent === 'Pause' ? 'Resume' : 'Pause';
      } else if (btn.dataset.act === 'stop') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'STOP' });
        hideLiveRecordToolbar();
      }
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('click', onWindowClick, true);

    liveState = { canvas, toolbar, onResize, onWindowClick };
  }

  function hideLiveRecordToolbar() {
    if (!liveState) return;
    window.removeEventListener('resize', liveState.onResize);
    window.removeEventListener('click', liveState.onWindowClick, true);
    liveState.canvas.remove();
    liveState.toolbar.remove();
    liveState = null;
  }

  // =========================================================================
  // MESSAGE HANDLER
  // =========================================================================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg.action) {
      case 'PING':
        sendResponse({ ok: true });
        return false;
      case 'START_AREA_SELECT':
        startAreaSelect();
        sendResponse({ ok: true });
        return false;
      case 'FULLPAGE_INIT':
        sendResponse(initFullPage(msg.hideFixed !== false));
        return false;
      case 'FULLPAGE_SCROLL':
        sendResponse(scrollFullPage(msg.y, msg.hideFixedNow, msg.progress));
        return false;
      case 'FULLPAGE_HIDE_UI':
        if (fpState && fpState.pill) {
          fpState.pill.style.display = msg.hidden ? 'none' : 'flex';
        }
        sendResponse({ ok: true });
        return false;
      case 'FULLPAGE_CLEANUP':
        cleanupFullPage();
        sendResponse({ ok: true });
        return false;
      case 'START_COUNTDOWN':
        runCountdown(msg.seconds || 3, msg.label || 'Capturing in').then(sendResponse);
        return true;
      case 'SHOW_LIVE_RECORD_TOOLBAR':
        showLiveRecordToolbar();
        sendResponse({ ok: true });
        return false;
      case 'HIDE_LIVE_RECORD_TOOLBAR':
        hideLiveRecordToolbar();
        sendResponse({ ok: true });
        return false;
      default:
        return false;
    }
  });
})();
