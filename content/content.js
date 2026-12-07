/**
 * Yasin Screenshot v2.1 — Content Script
 * Powers:
 * 1) Selected Area Screenshot & Selected Area Video Recording Overlay
 * 2) Full-Page Smart Scrolling Capture (with fixed/sticky hiding)
 * 3) Visual Countdown Overlay for Delayed Capture & Zero-Tab Recording
 * 4) Sleek Draggable Floating Recording HUD (Live Timer, Pause/Resume, Mute, Snapshot,
 *    Collapsible Drawing Tools: Pen, True-Alpha Highlighter, Arrow, Rect, Laser, Undo, Clicks, Discard, Stop)
 */
(() => {
  if (window.__YASIN_SCREENSHOT_LOADED__) return;
  window.__YASIN_SCREENSHOT_LOADED__ = true;

  // =========================================================================
  // 1. SELECTED AREA OVERLAY (SCREENSHOT OR CUSTOM-AREA VIDEO RECORDING)
  // =========================================================================
  let areaCleanup = null;

  function startAreaSelect(purpose = 'screenshot') {
    if (areaCleanup) areaCleanup();
    const isRecord = purpose === 'record';

    const overlay = document.createElement('div');
    overlay.id = 'yasin-area-overlay';

    const backdrop = document.createElement('div');
    backdrop.id = 'yasin-area-backdrop';

    const hint = document.createElement('div');
    hint.id = 'yasin-area-hint';
    hint.textContent = isRecord
      ? 'Drag to select video recording area • Enter to start recording • Esc to cancel'
      : 'Drag to select an area • Hold Shift for square • Enter to capture • Esc to cancel';

    const box = document.createElement('div');
    box.id = 'yasin-area-box';
    if (isRecord) box.classList.add('yasin-record-box');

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
    toolbar.innerHTML = isRecord
      ? `
        <button type="button" class="yasin-btn-record" data-act="record-area">● Start Recording Area</button>
        <button type="button" class="yasin-btn-cancel" data-act="cancel">Cancel</button>
      `
      : `
        <button type="button" class="yasin-btn-primary" data-act="edit">Capture &amp; Edit</button>
        <button type="button" data-act="copy">Copy</button>
        <button type="button" data-act="download">Download</button>
        <button type="button" class="yasin-btn-cancel" data-act="cancel">Cancel</button>
      `;

    overlay.append(backdrop, hint, box, toolbar);
    document.documentElement.appendChild(overlay);

    let rect = { x: 0, y: 0, w: 0, h: 0 };
    let mode = null;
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
      const tbW = toolbar.offsetWidth || 280;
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
        let dx = cx - startX;
        let dy = cy - startY;
        if (e.shiftKey) {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          dx = Math.sign(dx || 1) * side;
          dy = Math.sign(dy || 1) * side;
        }
        const ex = Math.max(0, Math.min(window.innerWidth, startX + dx));
        const ey = Math.max(0, Math.min(window.innerHeight, startY + dy));
        rect = {
          x: Math.min(startX, ex),
          y: Math.min(startY, ey),
          w: Math.abs(ex - startX),
          h: Math.abs(ey - startY)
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
        if (resizeDir.includes('e')) w = Math.max(24, Math.min(window.innerWidth - x, origRect.w + dx));
        if (resizeDir.includes('s')) h = Math.max(24, Math.min(window.innerHeight - y, origRect.h + dy));
        if (resizeDir.includes('w')) {
          const nx = Math.max(0, Math.min(origRect.x + origRect.w - 24, origRect.x + dx));
          w = origRect.w + (origRect.x - nx);
          x = nx;
        }
        if (resizeDir.includes('n')) {
          const ny = Math.max(0, Math.min(origRect.y + origRect.h - 24, origRect.y + dy));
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

    async function executeAreaAction(act) {
      if (rect.w < 12 || rect.h < 12) return;
      const finalRect = { ...rect };
      const dpr = window.devicePixelRatio || 1;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      cleanup();

      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      if (act === 'record-area') {
        chrome.runtime.sendMessage({
          action: 'AREA_RECORD_SELECTED',
          areaCrop: {
            x: Math.max(0, finalRect.x / vw),
            y: Math.max(0, finalRect.y / vh),
            w: Math.min(1, finalRect.w / vw),
            h: Math.min(1, finalRect.h / vh)
          }
        });
        return;
      }

      if (act === 'edit') {
        chrome.runtime.sendMessage({ action: 'AREA_SELECTED', mode: 'edit', rect: finalRect, dpr, vw, vh });
      } else if (act === 'copy' || act === 'download') {
        const res = await chrome.runtime.sendMessage({ action: 'AREA_SELECTED', mode: act, rect: finalRect, dpr, vw, vh });
        if (res && res.ok && res.dataUrl) {
          const canvas = await cropDataUrl(res.dataUrl, finalRect);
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
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        cleanup();
      } else if (e.key === 'Enter' && rect.w >= 12 && rect.h >= 12) {
        e.preventDefault();
        executeAreaAction(isRecord ? 'record-area' : 'edit');
      }
    }

    async function cropDataUrl(dataUrl, r) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const scaleX = img.naturalWidth / Math.max(1, window.innerWidth);
          const scaleY = img.naturalHeight / Math.max(1, window.innerHeight);
          const sx = Math.max(0, Math.round(r.x * scaleX));
          const sy = Math.max(0, Math.round(r.y * scaleY));
          const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(r.w * scaleX)));
          const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(r.h * scaleY)));
          const canvas = document.createElement('canvas');
          canvas.width = sw;
          canvas.height = sh;
          canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve(canvas);
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    }

    function showMiniToast(text) {
      const t = document.createElement('div');
      t.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:2147483647;background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;font-family:Inter,sans-serif;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,0.3);';
      t.textContent = text;
      document.documentElement.appendChild(t);
      setTimeout(() => t.remove(), 2200);
    }

    toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'cancel') {
        cleanup();
        return;
      }
      executeAreaAction(act);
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

  function collectDomElements(root, inShadow = false, out = []) {
    if (!root || !root.querySelectorAll) return out;
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.id && el.id.startsWith('yasin-')) continue;
      out.push({ el, inShadow });
      if (el.shadowRoot) {
        collectDomElements(el.shadowRoot, true, out);
      }
    }
    return out;
  }

  function findInnerScrollContainer(vw, vh) {
    let bestEl = null;
    let bestArea = 0;
    const all = document.body ? document.body.querySelectorAll('*') : [];
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.id && el.id.startsWith('yasin-')) continue;
      if (el.scrollHeight <= el.clientHeight + 40) continue;
      const style = window.getComputedStyle(el);
      const oy = style.overflowY;
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < vw * 0.35 || rect.height < vh * 0.35) continue;
      const area = rect.width * rect.height;
      if (area > bestArea) {
        bestArea = area;
        bestEl = el;
      }
    }
    return bestEl;
  }

  function hideFixedCandidate(state, el) {
    if (!el || state.hiddenSet.has(el) || el === state.scrollContainer) return;
    if (el.id && el.id.startsWith('yasin-')) return;
    state.hiddenSet.add(el);
    state.hiddenEls.push({
      el,
      visVal: el.style.getPropertyValue('visibility'),
      visPri: el.style.getPropertyPriority('visibility'),
      opVal: el.style.getPropertyValue('opacity'),
      opPri: el.style.getPropertyPriority('opacity'),
      peVal: el.style.getPropertyValue('pointer-events'),
      pePri: el.style.getPropertyPriority('pointer-events')
    });
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('opacity', '0', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  }

  function scanAndHideFixed(state, includeAllFixed) {
    if (!state.hideFixed) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMultiSlice = state.initialTotalHeight > vh * 1.05;
    const nodes = collectDomElements(document.documentElement, false, []);

    for (let i = 0; i < nodes.length; i++) {
      const { el, inShadow } = nodes[i];
      if (state.hiddenSet.has(el) || el === state.scrollContainer) continue;
      if (state.scrollContainer && el.contains(state.scrollContainer)) continue;
      const style = window.getComputedStyle(el);
      const pos = style.position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;

      if (includeAllFixed) {
        hideFixedCandidate(state, el);
        continue;
      }

      if (pos !== 'fixed') continue;
      const outsideBody = document.body && !document.body.contains(el) && el !== document.documentElement;
      if (inShadow || outsideBody) {
        hideFixedCandidate(state, el);
        continue;
      }

      if (isMultiSlice) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const isFloatingWidget = rect.top > 120 && rect.height < vh * 0.65;
        const isRightEdgePill = rect.left > vw * 0.55 && rect.width < vw * 0.35 && rect.height < vh * 0.65 && rect.top > 72;
        if (isFloatingWidget || isRightEdgePill) {
          hideFixedCandidate(state, el);
        }
      }
    }
  }

  function initFullPage(hideFixed) {
    if (fpState) cleanupFullPage();

    const styleEl = document.createElement('style');
    styleEl.id = 'yasin-fp-style';
    styleEl.textContent = `
      html, body {
        scroll-behavior: auto !important;
        scrollbar-gutter: auto !important;
      }
      html, body, * {
        scrollbar-width: none !important;
      }
      html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
      }
    `;
    (document.head || document.documentElement).appendChild(styleEl);

    const origScrollX = window.scrollX;
    const origScrollY = window.scrollY;
    const origScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docWidth = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0, vw);
    const docHeight = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0, vh);

    let scrollContainer = null;
    let containerRect = null;
    let origContainerScrollTop = 0;
    let origContainerScrollLeft = 0;
    let origContainerBehavior = '';

    if (docHeight <= vh + 12) {
      scrollContainer = findInnerScrollContainer(vw, vh);
      if (scrollContainer) {
        origContainerScrollTop = scrollContainer.scrollTop;
        origContainerScrollLeft = scrollContainer.scrollLeft;
        origContainerBehavior = scrollContainer.style.scrollBehavior;
        scrollContainer.style.scrollBehavior = 'auto';
        const r = scrollContainer.getBoundingClientRect();
        containerRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }

    const totalWidth = docWidth;
    const totalHeight = scrollContainer ? scrollContainer.scrollHeight : docHeight;

    const pill = document.createElement('div');
    pill.id = 'yasin-fullpage-pill';
    const textSpan = document.createElement('span');
    textSpan.id = 'yasin-fp-text';
    textSpan.textContent = 'Capturing Full Page… 0%';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.id = 'yasin-fp-cancel';
    cancelBtn.textContent = 'Cancel';
    pill.append(textSpan, cancelBtn);
    document.documentElement.appendChild(pill);

    let cancelled = false;
    cancelBtn.addEventListener('click', () => { cancelled = true; });
    const onEsc = (e) => { if (e.key === 'Escape') cancelled = true; };
    window.addEventListener('keydown', onEsc);

    fpState = {
      styleEl,
      origScrollX,
      origScrollY,
      origScrollBehavior,
      scrollContainer,
      containerRect,
      origContainerScrollTop,
      origContainerScrollLeft,
      origContainerBehavior,
      hideFixed: Boolean(hideFixed),
      initialTotalHeight: totalHeight,
      hiddenSet: new WeakSet(),
      hiddenEls: [],
      pill,
      onEsc,
      isCancelled: () => cancelled
    };

    if (hideFixed) {
      scanAndHideFixed(fpState, false);
    }

    return {
      ok: true,
      totalWidth,
      totalHeight,
      viewportWidth: vw,
      viewportHeight: vh,
      containerRect,
      dpr: window.devicePixelRatio || 1
    };
  }

  function scrollFullPage(y, hideFixedNow, progress) {
    if (!fpState) return { ok: false };
    if (fpState.isCancelled()) return { ok: false, cancelled: true };

    if (hideFixedNow && fpState.hideFixed) {
      scanAndHideFixed(fpState, true);
    }

    let actualY = 0;
    let totalHeight = fpState.initialTotalHeight;
    if (fpState.scrollContainer) {
      fpState.scrollContainer.scrollTop = y;
      actualY = fpState.scrollContainer.scrollTop;
      totalHeight = fpState.scrollContainer.scrollHeight;
    } else {
      window.scrollTo({ top: y, left: 0, behavior: 'instant' });
      actualY = window.scrollY;
      totalHeight = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0, window.innerHeight);
    }

    const txt = fpState.pill.querySelector('#yasin-fp-text');
    if (txt) txt.textContent = `Capturing Full Page… ${progress || 0}%`;

    return { ok: true, actualY, totalHeight, cancelled: fpState.isCancelled() };
  }

  function cleanupFullPage() {
    if (!fpState) return;
    for (const item of fpState.hiddenEls) {
      if (item.visVal) item.el.style.setProperty('visibility', item.visVal, item.visPri);
      else item.el.style.removeProperty('visibility');
      if (item.opVal) item.el.style.setProperty('opacity', item.opVal, item.opPri);
      else item.el.style.removeProperty('opacity');
      if (item.peVal) item.el.style.setProperty('pointer-events', item.peVal, item.pePri);
      else item.el.style.removeProperty('pointer-events');
    }
    if (fpState.scrollContainer) {
      fpState.scrollContainer.scrollTop = fpState.origContainerScrollTop;
      fpState.scrollContainer.scrollLeft = fpState.origContainerScrollLeft;
      fpState.scrollContainer.style.scrollBehavior = fpState.origContainerBehavior;
    }
    window.scrollTo(fpState.origScrollX, fpState.origScrollY);
    document.documentElement.style.scrollBehavior = fpState.origScrollBehavior;
    window.removeEventListener('keydown', fpState.onEsc);
    if (fpState.styleEl) fpState.styleEl.remove();
    fpState.pill.remove();
    fpState = null;
  }

  // =========================================================================
  // 3. VISUAL COUNTDOWN OVERLAY
  // =========================================================================
  function runCountdown(seconds = 3, label = 'Capturing in') {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.id = 'yasin-countdown-overlay';

      const card = document.createElement('div');
      card.className = 'yasin-countdown-card';

      const lblEl = document.createElement('div');
      lblEl.style.cssText = 'font-size:14px;opacity:0.88;font-weight:500;';
      lblEl.textContent = String(label);

      const numEl = document.createElement('div');
      numEl.className = 'yasin-countdown-num';
      numEl.id = 'yasin-cd-num';
      numEl.textContent = String(seconds);

      const hintEl = document.createElement('div');
      hintEl.style.cssText = 'font-size:12px;opacity:0.7;margin-bottom:10px;';
      hintEl.textContent = 'Press Esc to cancel';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.style.cssText = 'background:rgba(255,255,255,0.14);color:#fff;border:1px solid rgba(255,255,255,0.25);padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:600;';

      card.append(lblEl, numEl, hintEl, cancelBtn);
      overlay.appendChild(card);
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
      cancelBtn.addEventListener('click', () => finish(true));
      window.addEventListener('keydown', onKey);

      timer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
          finish(false);
        } else {
          numEl.textContent = String(remaining);
        }
      }, 1000);
    });
  }

  // =========================================================================
  // 4. SLEEK FLOATING RECORDING HUD & LIVE ANNOTATION TOOLBAR
  // =========================================================================
  let liveState = null;

  function fmtHudTime(sec) {
    const total = Math.max(0, Math.floor(sec));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function showLiveRecordToolbar(cfg = {}) {
    if (liveState) {
      updateLiveHudState(cfg);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.id = 'yasin-live-canvas';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d');

    const toolbar = document.createElement('div');
    toolbar.id = 'yasin-live-toolbar';
    toolbar.innerHTML = `
      <span class="yasin-drag-grip" title="Drag HUD">⋮⋮</span>
      <span class="yasin-hud-status"><span class="yasin-hud-dot" id="yasin-hud-dot"></span><span id="yasin-hud-timer">00:00</span></span>
      <div class="yasin-hud-controls" id="yasin-hud-controls">
        <div class="yasin-hud-sep"></div>
        <button type="button" data-act="toggle-draw" title="Toggle Drawing Tools">Draw</button>
        <div class="yasin-draw-tray ${cfg.showDrawTools ? '' : 'yasin-hidden'}" id="yasin-draw-tray">
          <button type="button" data-tool="cursor" class="active" title="Mouse Cursor">Cursor</button>
          <button type="button" data-tool="pen" title="Pen">Pen</button>
          <button type="button" data-tool="highlighter" title="Highlighter">Mark</button>
          <button type="button" data-tool="arrow" title="Arrow">Arrow</button>
          <button type="button" data-tool="rect" title="Rect">Rect</button>
          <button type="button" data-tool="laser" title="Laser Pointer">Laser</button>
          <input type="color" id="yasin-live-color" value="#ef4444" title="Color">
          <button type="button" data-act="undo" title="Undo">Undo</button>
          <button type="button" data-act="clear" title="Clear">Clear</button>
          <button type="button" data-act="clicks" class="active" title="Click Ripple">Clicks</button>
        </div>
        <div class="yasin-hud-sep"></div>
        <button type="button" data-act="snapshot" title="Take Snapshot">Snap</button>
        <button type="button" data-act="mute" id="yasin-hud-mute" title="Mute / Unmute Mic">${cfg.muted ? 'Unmute' : 'Mic'}</button>
        <button type="button" data-act="pause" id="yasin-hud-pause" title="Pause / Resume">${cfg.paused ? 'Resume' : 'Pause'}</button>
        <button type="button" data-act="discard" title="Discard Recording">✕</button>
      </div>
      <button type="button" data-act="stop" class="stop-btn" title="Stop &amp; Save Recording">Stop</button>
      <button type="button" data-act="toggle-collapse" id="yasin-hud-collapse" title="Collapse / Expand Bar">▾</button>
    `;

    document.documentElement.append(canvas, toolbar);

    let tool = 'cursor';
    let color = '#ef4444';
    let clickHighlight = true;
    let drawing = false;
    let sx = 0;
    let sy = 0;
    let strokePoints = [];
    let snapshot = null;
    const undoSnapshots = [];

    let hudStartedAt = cfg.startedAt || Date.now();
    let hudPaused = Boolean(cfg.paused);
    let hudPausedAt = cfg.pausedAt || 0;
    let hudPausedAccum = cfg.pausedAccumMs || 0;

    const timerTick = (force = false) => {
      if (hudPaused && !force) return;
      const refNow = hudPaused && hudPausedAt > 0 ? hudPausedAt : Date.now();
      const secs = (refNow - hudStartedAt - hudPausedAccum) / 1000;
      const el = toolbar.querySelector('#yasin-hud-timer');
      if (el) el.textContent = fmtHudTime(secs);
    };
    timerTick(true);
    const timerHandle = setInterval(() => timerTick(false), 500);

    let draggingBar = false;
    let hasMovedBar = false;
    let barOffX = 0;
    let barOffY = 0;
    const grip = toolbar.querySelector('.yasin-drag-grip');

    function setToolbarPosition(x, y) {
      const maxX = Math.max(8, window.innerWidth - toolbar.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - toolbar.offsetHeight - 8);
      const nx = Math.max(8, Math.min(maxX, x));
      const ny = Math.max(8, Math.min(maxY, y));
      toolbar.style.setProperty('transform', 'none', 'important');
      toolbar.style.setProperty('bottom', 'auto', 'important');
      toolbar.style.setProperty('left', `${nx}px`, 'important');
      toolbar.style.setProperty('top', `${ny}px`, 'important');
    }

    function onGripDown(e) {
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch {}
      const rect = toolbar.getBoundingClientRect();
      draggingBar = true;
      hasMovedBar = true;
      barOffX = e.clientX - rect.left;
      barOffY = e.clientY - rect.top;
      toolbar.classList.add('yasin-hud-dragging');
      setToolbarPosition(rect.left, rect.top);
    }

    function onWindowMove(e) {
      if (draggingBar) {
        setToolbarPosition(e.clientX - barOffX, e.clientY - barOffY);
      }
    }

    function onWindowUp(e) {
      if (draggingBar) {
        draggingBar = false;
        toolbar.classList.remove('yasin-hud-dragging');
        try { grip.releasePointerCapture(e.pointerId); } catch {}
      }
      if (drawing) {
        drawing = false;
        snapshot = null;
        strokePoints = [];
      }
    }

    function pushUndoSnapshot() {
      undoSnapshots.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (undoSnapshots.length > 20) undoSnapshots.shift();
    }

    function onResize() {
      const prev = document.createElement('canvas');
      prev.width = canvas.width;
      prev.height = canvas.height;
      prev.getContext('2d').drawImage(canvas, 0, 0);
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.drawImage(prev, 0, 0);
      undoSnapshots.length = 0;
      if (hasMovedBar) {
        const rect = toolbar.getBoundingClientRect();
        setToolbarPosition(rect.left, rect.top);
      }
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

    function spawnLaserDot(x, y) {
      const dot = document.createElement('div');
      dot.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:radial-gradient(circle,#fff 0%,${color} 45%,transparent 75%);box-shadow:0 0 14px ${color};pointer-events:none;z-index:2147483646;transition:opacity 0.45s ease,transform 0.45s ease;`;
      document.documentElement.appendChild(dot);
      requestAnimationFrame(() => {
        dot.style.opacity = '0';
        dot.style.transform = 'scale(0.5)';
      });
      setTimeout(() => dot.remove(), 480);
    }

    function drawArrow(c, x1, y1, x2, y2, col) {
      const headLen = 14;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      c.save();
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
      c.restore();
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (tool === 'cursor') return;
      drawing = true;
      sx = e.clientX;
      sy = e.clientY;
      if (tool === 'laser') {
        spawnLaserDot(sx, sy);
        return;
      }
      pushUndoSnapshot();
      snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
      strokePoints = [{ x: sx, y: sy }];
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      if (tool === 'laser') {
        spawnLaserDot(e.clientX, e.clientY);
        return;
      }
      if (!snapshot) return;

      if (tool === 'pen' || tool === 'highlighter') {
        strokePoints.push({ x: e.clientX, y: e.clientY });
        ctx.putImageData(snapshot, 0, 0);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(strokePoints[0].x, strokePoints[0].y);
        for (let i = 1; i < strokePoints.length; i++) {
          ctx.lineTo(strokePoints[i].x, strokePoints[i].y);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = tool === 'highlighter' ? 18 : 4;
        if (tool === 'highlighter') ctx.globalAlpha = 0.36;
        ctx.stroke();
        ctx.restore();
      } else if (tool === 'rect') {
        ctx.putImageData(snapshot, 0, 0);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(sx, sy, e.clientX - sx, e.clientY - sy);
        ctx.restore();
      } else if (tool === 'arrow') {
        ctx.putImageData(snapshot, 0, 0);
        drawArrow(ctx, sx, sy, e.clientX, e.clientY, color);
      }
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
      } else if (btn.dataset.act === 'toggle-collapse') {
        const collapsed = toolbar.classList.toggle('yasin-hud-collapsed');
        btn.textContent = collapsed ? '▸' : '▾';
        btn.title = collapsed ? 'Expand Bar' : 'Collapse Bar';
        if (hasMovedBar) {
          const rect = toolbar.getBoundingClientRect();
          setToolbarPosition(rect.left, rect.top);
        }
      } else if (btn.dataset.act === 'toggle-draw') {
        const tray = toolbar.querySelector('#yasin-draw-tray');
        tray.classList.toggle('yasin-hidden');
        btn.classList.toggle('active', !tray.classList.contains('yasin-hidden'));
      } else if (btn.dataset.act === 'undo') {
        if (undoSnapshots.length > 0) ctx.putImageData(undoSnapshots.pop(), 0, 0);
      } else if (btn.dataset.act === 'clear') {
        pushUndoSnapshot();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else if (btn.dataset.act === 'clicks') {
        clickHighlight = !clickHighlight;
        btn.classList.toggle('active', clickHighlight);
      } else if (btn.dataset.act === 'snapshot') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TAKE_SNAPSHOT' });
      } else if (btn.dataset.act === 'mute') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_MUTE' });
      } else if (btn.dataset.act === 'pause') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'TOGGLE_PAUSE' });
      } else if (btn.dataset.act === 'discard') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'DISCARD' });
        hideLiveRecordToolbar();
      } else if (btn.dataset.act === 'stop') {
        chrome.runtime.sendMessage({ action: 'CONTROL_RECORDING', command: 'STOP' });
        hideLiveRecordToolbar();
      }
    });

    grip.addEventListener('pointerdown', onGripDown);
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('resize', onResize);
    window.addEventListener('click', onWindowClick, true);

    liveState = {
      canvas,
      toolbar,
      timerHandle,
      onResize,
      onWindowClick,
      onWindowMove,
      onWindowUp,
      updateState: (st) => {
        if (st.startedAt) hudStartedAt = st.startedAt;
        if (st.pausedAccumMs !== undefined) hudPausedAccum = st.pausedAccumMs;
        if (st.pausedAt !== undefined) hudPausedAt = st.pausedAt;
        if (st.paused !== undefined) {
          hudPaused = Boolean(st.paused);
          const pBtn = toolbar.querySelector('#yasin-hud-pause');
          const dot = toolbar.querySelector('#yasin-hud-dot');
          if (pBtn) pBtn.textContent = hudPaused ? 'Resume' : 'Pause';
          if (dot) dot.classList.toggle('paused', hudPaused);
          timerTick(true);
        }
        if (st.muted !== undefined) {
          const mBtn = toolbar.querySelector('#yasin-hud-mute');
          if (mBtn) {
            mBtn.textContent = st.muted ? 'Muted' : 'Mic';
            mBtn.classList.toggle('active', Boolean(st.muted));
          }
        }
      }
    };
    liveState.updateState(cfg);
  }

  function updateLiveHudState(state) {
    if (liveState && liveState.updateState) {
      liveState.updateState(state || {});
    }
  }

  function hideLiveRecordToolbar() {
    if (!liveState) return;
    clearInterval(liveState.timerHandle);
    window.removeEventListener('resize', liveState.onResize);
    window.removeEventListener('click', liveState.onWindowClick, true);
    window.removeEventListener('pointermove', liveState.onWindowMove);
    window.removeEventListener('pointerup', liveState.onWindowUp);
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
        startAreaSelect('screenshot');
        sendResponse({ ok: true });
        return false;
      case 'START_AREA_RECORD_SELECT':
        startAreaSelect('record');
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
          if (msg.hidden) {
            fpState.pill.style.setProperty('display', 'none', 'important');
            fpState.pill.style.setProperty('visibility', 'hidden', 'important');
            fpState.pill.style.setProperty('opacity', '0', 'important');
          } else {
            fpState.pill.style.setProperty('display', 'flex', 'important');
            fpState.pill.style.removeProperty('visibility');
            fpState.pill.style.removeProperty('opacity');
          }
          requestAnimationFrame(() => {
            requestAnimationFrame(() => sendResponse({ ok: true }));
          });
          return true;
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
        showLiveRecordToolbar(msg.config || {});
        sendResponse({ ok: true });
        return false;
      case 'UPDATE_LIVE_HUD_STATE':
        updateLiveHudState(msg.state || {});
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
