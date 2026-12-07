# 📸🎥 Yasin Screenshot — Screen Recorder & Screenshot (100% Free & Local Chrome Extension)

**Bilingual Complete Documentation (English + اردو)**

> **100% Free • 100% Local On-Device • Zero Cloud Accounts • Zero Paywalls • Zero Watermarks • Unlimited Recording Length**

---

## 🙏 Inspiration & Credits

This project is inspired by the functionality and workflow design of **[Awesome Screen Recorder & Screenshot](https://chromewebstore.google.com/detail/awesome-screen-recorder-s/nlipoenfbbikpbjkfpfillcgkoblgpmj?hl=en)**, originally created and published by **Diigo Inc.** ([Awesome Screenshot](https://www.google.com/search?q=https%3A%2F%2Fwww.awesomescreenshot.com%2F)). Full credit goes to the original extension and its authors for pioneering the all-in-one browser screenshot and screen recording workflow.

**Yasin Screenshot** is a clean, independent Manifest V3 rebuild engineered to keep every capture, recording, annotation, video editing, and library capability **100% free and 100% local on the user's device**, removing all cloud accounts, subscriptions, watermarks, time limits, and third-party server uploads.

---

# PART 1: COMPLETE ENGLISH DOCUMENTATION

## Table of Contents (English)

1. Overview & Philosophy
2. Installation Guide (Chrome, Edge, Brave, Opera)
3. Complete Architecture & File Map
4. Module-by-Module Deep Dive & Cross-App Effects
   - 4.1 Dual-Tab Popup Menu
   - 4.2 Screen Capture Engine (7 Capture Modes)
   - 4.3 Full-Featured Screenshot Annotation & Editing Studio
   - 4.4 Local Screen & Camera Recorder Studio (4 Recording Modes)
   - 4.5 Live On-Screen Recording Annotation Toolbar
   - 4.6 Local Video Editor & Trimmer
   - 4.7 My Local Library (On-Device IndexedDB Gallery)
   - 4.8 Settings, Shortcuts & JSON Backup
   - 4.9 Right-Click Context Menus & Keyboard Shortcuts
5. End-to-End Data Flow & How Each Action Affects the App
6. Offline Privacy, Storage & Export Engine (Pure Client-Side PDF 1.4)
7. Quality Assurance & Automated Verification
8. Troubleshooting & Best Practices

---

## 1. Overview & Philosophy

**Yasin Screenshot** combines a full-featured **Screenshot Capture & Annotation Studio** with an **Unlimited Local Screen & Camera Recorder + Video Trimmer** and an **On-Device Media Library** inside one lightweight Chrome Manifest V3 extension.

| Capability | Cloud / Freemium Extensions | Yasin Screenshot (This App) |
| :--- | :--- | :--- |
| Recording Duration | Often capped (e.g., 5 min free) | **Unlimited (local disk & IndexedDB)** |
| Video Resolution | 4K often locked behind Pro | **720p, 1080p Full HD, and 4K Ultra HD — All Free** |
| Frame Rate | 60 FPS often restricted | **30 FPS & 60 FPS — Free** |
| Annotation Tools | Callouts, Stickers, Image Stamp locked | **Every single tool unlocked & free** |
| Watermarks | Added on free exports | **Zero watermarks ever** |
| Privacy & Storage | Cloud upload / login required | **100% local on-device IndexedDB + direct downloads** |
| External Trackers / Ads | Analytics or upsells | **Zero network calls, zero ads, zero telemetry** |

---

## 2. Installation Guide (Chrome, Edge, Brave, Opera)

### Direct Download & Automatic Versioned Releases
- **Direct Download (Always Latest ZIP):** **[Download `yasin-screenshot-extension.zip`](https://github.com/yasinULLAH/yasinScreenshot/releases/latest/download/yasin-screenshot-extension.zip)**
- **All Versioned Releases & Changelogs:** **[GitHub Releases](https://github.com/yasinULLAH/yasinScreenshot/releases)**
- **Automatic Versioning on Every Commit:** Every push to `main` automatically increments the patch version in `manifest.json` (`v2.1.0` → `v2.1.1` → `v2.1.2` …), creates a matching Git tag, rebuilds and SHA-256 verifies `yasin-screenshot-extension.zip`, and publishes a new **Latest** GitHub Release automatically.

### Step-by-Step Installation
1. Download **`yasin-screenshot-extension.zip`** using the **[direct latest download link](https://github.com/yasinULLAH/yasinScreenshot/releases/latest/download/yasin-screenshot-extension.zip)** or from the **[GitHub Releases](https://github.com/yasinULLAH/yasinScreenshot/releases)** page, and extract it to a permanent folder on your computer (for example, `C:\Extensions\yasin-screenshot`).
2. Open Google Chrome (or any Chromium browser such as Edge, Brave, or Opera) and go to `chrome://extensions`.
3. Turn on **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the `yasin-screenshot` folder (the folder containing `manifest.json`).
5. Click the puzzle-piece icon in the browser toolbar and click the **Pin** icon next to **Yasin Screenshot** for instant one-click access.

### Quick Usage Guide
- **Screenshots:** Click the pinned extension icon → **Capture** tab (or press `Alt+Shift+V` for Visible Part, `Alt+Shift+F` for Full Scrolling Page, `Alt+Shift+S` for Selected Area — drag past top/bottom edges, press `↑`/`↓`, scroll wheel, or click `▲`/`▼` to select areas taller than one screen).
- **Annotate & Export:** Captures open directly in the **Annotation Studio** (`editor/`) where you can draw, blur/redact, add numbered steps, apply Beautify frames, and save as **PNG**, **JPG**, **WebP**, or **PDF** (or **Copy** / **Print**).
- **Screen & Camera Recording:** Switch to the **Record** tab (or press `Alt+Shift+R`), pick **Desktop**, **This Tab**, **Custom Area**, or **Camera Only**, configure audio/webcam PiP/quality (`720p`/`1080p`/`4K`), and click **Start Recording**. When done, trim or export to **WebM**, **MP4**, or **Animated GIF** in the **Video Editor**.
- **Save Location & Local Library:** Everything stays 100% local in **My Local Library** (`library/`) and saves to `Downloads/YasinScreenshot` or your linked **Custom PC Folder** (configure anytime via the popup **Change** button or **Settings → Storage & Save Location**).
- **Updating Later:** Simply download the latest ZIP from the direct link above, extract it over your extension folder, and click the **Reload (↻)** icon on `chrome://extensions`.

---

## 📸 Screenshots & Visual Walkthrough

| Extension Popup (`Record` & Tab Scope) | Live Floating Recording HUD |
| :---: | :---: |
| ![Popup Record Tab](docs/screenshots/popup-record.jpg) | ![Floating Recording HUD](docs/screenshots/recording-hud.jpg) |

| Screenshot Annotation & Beautify Studio | Local Video Editor & GIF Exporter |
| :---: | :---: |
| ![Annotation Studio](docs/screenshots/annotation-studio.jpg) | ![Video Editor](docs/screenshots/video-editor.jpg) |

| My Local Library (IndexedDB Gallery) |
| :---: |
| ![My Local Library](docs/screenshots/local-library.jpg) |

---

## 3. Complete Architecture & File Map

| Path | Role & Responsibility |
| :--- | :--- |
| `manifest.json` | Manifest V3 definition (`v2.1.0`), permissions (`activeTab`, `tabs`, `scripting`, `storage`, `downloads`, `contextMenus`, `unlimitedStorage`, `notifications`, `tabCapture`, `desktopCapture`, `offscreen`), keyboard commands, icons, and service worker registration. |
| `icons/icon16.png` – `icon128.png` | Custom supersampled PNG brand icons for toolbar, extension manager, and notifications. |
| `lib/settings.js` | Default configuration schema (`settingsVersion: 3`), `chrome.storage.local` persistence, Light/Dark/System theme applier, date/time formatter, filename sanitizer & template expander, byte/duration formatters, custom modal helpers (`showConfirmDialog` / `showPromptDialog`), image quality presets (`IMAGE_QUALITY_PRESETS`), and resolution/bitrate presets. |
| `lib/storage.js` | Promise-based IndexedDB engine (`YasinScreenshotLocalDB` v2) with four stores: `captures` (persistent local screenshots, GIFs, & videos with thumbnails, tags, saved paths, and metadata), `staging` (high-capacity transfer buffer for full-page slices, cropped frames, and video snapshots), `handles` (linked Custom PC Folder directory handles), and `exportHistory` (disk save/export logs). |
| `lib/save_location.js` | Local Save Location & Disk File Manager supporting Chrome `Downloads` subfolders, custom PC folder linking via File System Access API (`showDirectoryPicker`), folder organization (`By Type`, `By Date`, `By Type & Date`, `None`), optional Save As prompt, saved file inspection, folder reveal/open, and missing-log pruning. |
| `lib/pdf_export.js` | Zero-dependency pure JavaScript PDF 1.4 binary generator supporting Single-Page Fit and Auto Multi-Page A4 tiling for long full-page screenshots. |
| `lib/gif_export.js` | Pure client-side Animated GIF89a encoder with 256-color Global Color Table and LZW compression for exporting trimmed recordings as looping GIFs offline. |
| `lib/theme.css` | Shared light-first design tokens, full Dark Mode theme variables, buttons, badges, custom modals, and toast notifications. |
| `background/service_worker.js` | Central MV3 coordinator for all capture modes, full-page & long-area scroll orchestration, delayed countdowns, context menus, keyboard shortcuts, live recording state, offscreen lifecycle, desktop capture tab orchestration, clickable save notifications, and toolbar `REC` / `II` badge updates. |
| `offscreen/offscreen.html`, `.js` | MV3 Offscreen Document engine for silent zero-tab `tabCapture`, Custom Area, and Camera recordings, Canvas PiP compositing, desktop/tab audio fallback, and `AudioContext` tab audio passthrough. |
| `content/content.js` & `content.css` | Idempotent in-page overlays: Selected Area drag/resize box with **Long Scrolling Area** auto-scroll, `↑`/`↓` arrow & `▲`/`▼` toolbar extend controls (plus fixed-viewport custom-area video recording), Full-Page smart scroll with Shadow DOM/extension overlay, scrollbar, & floating widget hiding + SPA inner scroll container support, Visual Countdown overlay, and Draggable + Collapsible Live On-Screen Recording Annotation HUD with Laser Pointer & click ripples. |
| `popup/popup.html`, `.css`, `.js` | Dual-tab (**Capture** & **Record**) extension popup, **Tab Capture Scope** selector, live recording control banner (Pause with accurate frozen timer, Mute, Snapshot, Discard, Stop), **Screenshot Quality** selector (`Low`–`Highest`), **Save Location** strip (`Open Folder` & `Change`), Recent Captures quick-strip, quick toggles, library counter, and theme switcher. |
| `editor/editor.html`, `.css`, `.js` | Complete HTML5 Canvas Screenshot Annotation & Editing Studio (19 tools including Magnifier Loupe & Eyedropper, transforms, 6 Beautify gradient frames, URL/timestamp banner, opacity/dashed/layer ordering, export quality presets, Saved Path banner, `Save As…` & custom folder support, unlimited undo/redo, PNG/JPG/WebP/PDF/Clipboard/Print export). |
| `recorder/recorder.html`, `.css`, `.js`, `timer_worker.js` | Dedicated Screen & Camera Recorder Studio with direct zero-copy video track pass-through, Web Worker unthrottled Canvas PiP compositing (`timer_worker.js`), `AudioContext` Mic+System audio mixer (with video-only fallback), live VU meter, snapshot grabber, and Desktop/Window Screenshot capture flow. |
| `video_editor/video_editor.html`, `.css`, `.js` | Client-side Video Player, Interactive Timeline Trimmer (`I`/`O` in/out, click-to-scrub, `Space` play/pause), Text/Timestamp Overlay Baker, Frame-to-Screenshot Extractor, Auto-Save on recording finish, Save Location banner (`Save As…`, `Show in Folder`, `Copy Path`), and WebM/MP4/Animated GIF exporter. |
| `library/library.html`, `.css`, `.js` | On-device Local Library gallery with tabs (All, Screenshots, Videos, Starred), custom tags & tag filter strip, quick lightbox preview (`Save`, `Save As…`, `Edit`), batch multi-select download/delete, **Saved Files on Disk** viewer, per-card **Locate** button, live search, sorting, local file import, rename, download, and storage management. |
| `options/options.html`, `.css`, `.js` | Comprehensive Settings, **Storage & Save Location Manager** (Downloads subfolder, Custom PC Folder linking & file browser, Folder Organization, Save As toggle, Saved Disk Files explorer), Screen Recorder Defaults (Mode, Tab Scope, Resolution, FPS, Format, Countdown, Mic, System Audio, Webcam PiP), Beautify Defaults, live filename & save-path preview, and JSON settings export/import. |
| `.github/workflows/release.yml` & `.github/scripts/generate_release_notes.cjs` | Automated GitHub Actions release workflow that validates `manifest.json` & all JS modules, **auto-increments the `manifest.json` patch version and tags on every push to `main`**, packages `yasin-screenshot-extension.zip`, and publishes a new GitHub Release with SHA-256 verification. |

---

## 4. Module-by-Module Deep Dive & Cross-App Effects

### 4.1 Dual-Tab Popup Menu (`popup/`)
- **Primary Tabs**: Switch seamlessly between **Capture** and **Record**. You can set either tab as the default opening tab in **Settings → Default Popup Tab**.
- **Tab Capture Scope (`This Tab` Mode)**: Choose between **This Tab Only** (silent zero-tab recording) or **Tab + Dialogs & Opened Tabs** (captures the tab along with browser dialog windows, popups, and child tabs opened from it).
- **Header Controls**: One-click buttons to open **My Local Library**, toggle **Light/Dark Theme** (syncs immediately across all extension pages via `chrome.storage.local`), and open **Settings**.
- **Active Recording Banner**: Whenever a recording is running, reopening the popup automatically transforms the top area into a live **Recording Control Banner** showing a pulsing red dot, accurate elapsed timer (freezing cleanly while paused), **Snap**, **Mic Mute**, **Pause / Resume**, **Discard**, and **Stop** buttons.
- **Screenshot Quality & Quick Toggles**: Choose **Screenshot Quality** (**Low**, **Normal**, **High**, **Highest**) directly in the popup alongside **Skip annotating (Quick Save)** and **Stamp timestamp & page URL**.
- **Recent Captures Strip**: Quick-launch strip of your 3 most recent local screenshots or videos right inside the popup.
- **Save Location Strip**: Displays your active destination (`Downloads/YasinScreenshot` or linked `PC Folder: ...`) with one-click **Open Folder** and **Change** buttons.
- **Footer**: Displays the live count of items stored in **My Local Library** and a direct **Shortcuts** link to `chrome://extensions/shortcuts`.

### 4.2 Screen Capture Engine (7 Capture Modes)
1. **Visible Part (`Alt+Shift+V`)**: Captures the currently visible browser viewport as lossless PNG.
   - *Effect*: If **Skip annotating (Quick Save)** is enabled, downloads immediately to your configured Downloads folder (honoring your chosen image format and quality preset) and shows a clickable notification to reveal the saved file. Otherwise stages the image in IndexedDB and opens the **Annotation Studio**.
2. **Full Page (`Alt+Shift+F`)**: Scrolls automatically from top to bottom of the webpage, capturing each viewport slice.
   - *Smart Fixed/Sticky, Shadow DOM & Scrollbar Handling*: When **Hide Fixed / Sticky Headers** is enabled in Settings, `position: fixed` and `position: sticky` headers are captured on the first slice and cleanly hidden for subsequent slices (including elements that become sticky mid-scroll), while **Shadow DOM third-party extension/app overlays**, **floating corner/right-side widgets**, and **page scrollbars** are cleanly suppressed across slices and restored when finished.
   - *SPA Inner Scroll Container & Dynamic Height Support*: Automatically detects large inner scrollable containers on single-page web apps when the main window does not scroll, and adapts to lazy-loaded height growth during scrolling.
   - *Progress Pill & Cancel*: Displays a floating percentage pill with a **Cancel** button (or press `Esc`) that is guaranteed hidden before every capture frame and restores your original scroll position cleanly.
   - *Effect*: All slices are transferred via IndexedDB staging and stitched pixel-perfectly (with overlap cropping) on an HTML5 Canvas inside the **Annotation Studio**.
3. **Selected Area (`Alt+Shift+S`) — Single & Long Scrolling Area Capture**: Injects an interactive dimmed overlay with crosshair selection, 8 drag-to-resize handles, live pixel dimensions (`W × H px`, plus `(Scroll)` indicator when spanning beyond one screen), and a viewport-pinned floating action bar:
   - **Auto-Scroll & Extend**: Dragging past the top or bottom Chrome viewport edge smoothly auto-scrolls the page to expand your selection; you can also press `↑` / `↓` / `PageUp` / `PageDown` keys (even while holding the mouse button), scroll the mouse wheel, or click the toolbar **`▲` / `▼`** buttons to scroll and capture areas taller than a single viewport.
   - **Capture & Edit**: Captures single-screen selections instantaneously or runs scrolling slice capture across multi-screen selections, cropping cleanly in the Annotation Studio.
   - **Copy**: Crops (or stitches & crops for long selections) and copies the PNG directly to the system clipboard immediately (opening in the Editor automatically if clipboard activation expires after scrolling).
   - **Download**: Crops (or stitches & crops for long selections) and downloads directly to disk.
   - **Cancel** (or `Esc`): Closes the overlay cleanly with zero side effects.
4. **Visible Part After Delay (3s / 5s / 10s)**: Displays a sleek glassmorphic countdown overlay (`3… 2… 1…`) so you can open dropdown menus, hover tooltips, or hover states before the capture triggers.
5. **Entire Screen & App Window**: Opens the Desktop Capture flow using `getDisplayMedia` so you can capture any monitor or desktop application window outside Chrome (works even on restricted `chrome://` pages).
6. **Screen / Window After Delay**: Combines Desktop/Window selection with your chosen countdown duration before snapping the frame and opening the Annotation Studio.
7. **Annotate Local Image & Paste Clipboard**: Opens the Annotation Studio ready to accept any local `PNG/JPG/WebP/GIF` file (via picker or drag-and-drop) or any image currently copied to your clipboard (`Ctrl+V`).

### 4.3 Full-Featured Screenshot Annotation & Editing Studio (`editor/`)
Every tool—including features typically gated behind paid plans—is unlocked and non-destructive until baked or exported:

- **Selection & Object Manipulation**:
  - **Select (`V`)**: Click any annotation to select, drag to move, drag the corner handle to resize, press `Ctrl+D` to duplicate, press `Delete`/`Backspace` to remove, or change its color/stroke width retroactively.
- **Image Transforms & Presentation**:
  - **Crop (`C`)**: Interactive crop overlay with aspect-ratio presets (`Free`, `16:9`, `4:3`, `1:1`) + **Apply Crop** / **Cancel**.
  - **Resize**: Modal with exact `Width × Height` inputs, **Lock aspect ratio**, and quick scale buttons (`25%`, `50%`, `75%`, `150%`).
  - **Rotate 90° CW (`↻`) / CCW (`↺`)** & **Flip Horizontal (`⇄`) / Vertical (`⇅`)**.
  - **Beautify**: Wraps the screenshot in one of 6 customizable gradient backdrops (`Ocean`, `Sunset`, `Emerald`, `Aurora`, `Slate`, `Minimal`) with adjustable padding, corner radius, soft drop shadow, and toggleable macOS-style Window Chrome.
  - **Stamp URL**: Toggles a dark footer metadata bar showing `Yasin Screenshot`, the formatted capture timestamp (using your configured Date/Time format), and the source page URL.
- **Drawing & Markup Tools**:
  - **Pen (`P`)**: Smooth freehand drawing.
  - **Highlighter (`H`)**: Wide semi-transparent marker for emphasizing text.
  - **Arrow (`A`)**, **Double-Headed Arrow**, and **Straight Line (`L`)** (hold `Shift` to snap angles).
  - **Rectangle (`R`)**, **Rounded Rectangle**, and **Circle / Ellipse (`O`)** — all support both Outlined and Filled modes with independent Stroke & Fill colors, **Opacity (`20%–100%`)**, and **Dashed** strokes (hold `Shift` for perfect squares/circles).
  - **Text (`T`)**: Inline floating text editor with **Font Family** (Sans-Serif, Serif, Monospace, Handwritten), **Font Size** (`14px`–`60px`), **Bold**, and toggleable **Text Background Box** (`Text BG`). Double-click existing text to re-edit anytime, or drag its corner handle to resize.
  - **Speech Callout Bubble**: Rounded callout box with pointer tail and editable multi-line caption.
  - **Numbered Step Counter (`N`)**: Auto-incrementing `1`, `2`, `3`… badges for tutorials and bug reports, with a **Reset to 1** button.
- **Privacy, Focus & Inspection Tools**:
  - **Blur / Redact (`B`)**: Three modes — **Pixelate (Mosaic)**, **Gaussian Blur**, and **Solid Blackout** — with adjustable strength slider (`6`–`32`).
  - **Spotlight**: Dims everything outside the drawn rectangle to focus attention on one UI section.
  - **Magnifier Loupe (`Z`)**: Circular zoom lens (`2×`, `3×`, `4×`) to highlight fine UI details cleanly.
  - **Eyedropper Color Picker (`I`)**: Click any pixel on the canvas to sample its exact HEX color and copy it to the clipboard.
- **Stamps & Media**:
  - **Stickers**: 16 built-in crisp emoji/symbol stamps (`✅`, `❌`, `⚠️`, `🐛`, `🔥`, `⭐`, `👍`, `👇`, `👉`, `🔒`, `📌`, `💡`, `✨`, `🎯`, `🚀`, `💬`).
  - **Insert Image**: Pick any local image file (or `Ctrl+V` paste) to stamp as a movable/resizable layer on top of your screenshot.
- **Layer Ordering, History, Viewport & Export**:
  - **Layer Ordering (`↑ Front` / `↓ Back`)**, **Duplicate (`Ctrl+D`)**, **Arrow-Key Nudging (`1px` / `Shift+Arrow 10px`)**, **Unlimited Undo (`Ctrl+Z`) & Redo (`Ctrl+Y` / `Ctrl+Shift+Z`)**, **Clear All Annotations**.
  - **Zoom In / Out / Fit to Screen (`+`, `-`, `0`, `Ctrl+Scroll Wheel`)**.
  - **Export**: **Export Quality Preset** selector (`Low`, `Normal`, `High`, `Highest`), **PNG** (lossless), **JPG** (white-flattened with configured quality), **WebP**, **PDF** (pure client-side PDF 1.4, single page or auto multi-page A4), **Save As…** (direct OS file dialog), **Copy to Clipboard (`Ctrl+Shift+C`)**, **Print** (clean print CSS hides all toolbars and scales to fit), and **Save to Local Library (`Ctrl+S`)**.
  - **Save Location & Path Banner**: Writes directly to your linked **Custom PC Folder** or organized **Downloads** subfolder, then displays an interactive **Saved Path Banner** with **Show in Folder / Open Folder Explorer**, **Copy Path**, and **Change Location** actions.

### 4.4 Local Screen & Camera Recorder Studio (`offscreen/` & `recorder/`)
- **4 Recording Modes**:
  1. **Desktop / Window**: Record your entire screen or any specific application window via `recorder/recorder.html` with direct zero-copy track pass-through (smooth native FPS even when recording in the background) and automatic focus return to your source tab.
  2. **Browser Tab (`This Tab`)**: Choose **This Tab Only** (silent zero-tab `tabCapture` via `offscreen/`) or **Tab + Dialogs & Opened Tabs** (captures the tab plus dialog windows, popups, and child tabs opened from it).
  3. **Custom Area**: Interactive on-page drag-to-select recording region (zero-tab via `offscreen/`), or preset/slider crop in Studio Mode.
  4. **Camera Only**: Mirrored webcam recording for face-to-camera explainers.
- **Quality & Format**: **720p HD** (`3.5 Mbps`), **1080p Full HD** (`6 Mbps`), **4K Ultra HD** (`14 Mbps`); **30 FPS** or **60 FPS**; **WebM (VP9/VP8)** or **MP4 (H.264 when supported by browser)**.
- **Audio Mixing**: Uses Web `AudioContext` to cleanly mix **Microphone Audio** (with device selector, echo cancellation & noise suppression) and **System / Tab Audio** (with live speaker passthrough during `tabCapture`, plus automatic video-only retry if desktop/tab audio is unavailable) into one synchronized track, monitored by a real-time **Audio Input Level VU Meter**.
- **Webcam Picture-in-Picture (PiP)**: Composites your mirrored webcam live onto the recorded video canvas using an unthrottled Web Worker / interval timer (`timer_worker.js`) in **Circle** or **Rounded Rect** shape (`Small`, `Medium`, `Large`) at any of the 4 screen corners.
- **Live Controls**: Countdown (`Off`, `3s`, `5s`, `10s`), **Pause / Resume**, **Mute / Unmute Mic**, **Take Snapshot** (grabs a live PNG frame straight into the Annotation Studio without interrupting the recording!), **Stop & Open Video Editor**, and **Discard**.
- **Toolbar Badge Sync**: Updates the Chrome extension icon badge to red `REC` while recording and amber `II` while paused.

### 4.5 Live On-Screen Recording Annotation Toolbar (`content/`)
When recording with **Floating Recording HUD & Draw** enabled, a sleek draggable dark pill toolbar is injected onto the active tab (and synced automatically across newly activated/opened tabs):
- **Draggable & Collapsible (`▾` / `▸`)**: Drag smoothly anywhere on screen via the `⋮⋮` grip handle, or collapse it into a compact `[⋮⋮] ● 00:00 [Stop] [▸]` pill to keep your workspace unobstructed.
- **Cursor** (normal interaction), **Pen**, **Highlighter (`Mark`)**, **Arrow**, **Rectangle (`Rect`)**, **Laser Pointer (`Laser`)**, **Color Picker**, **Undo**, **Clear Drawings**, **Clicks** (animated red ripple ring on every mouse click!), **Snap**, **Mute Mic**, **Pause / Resume**, **Discard (`✕`)**, and **Stop Recording**.

### 4.6 Local Video Editor, Trimmer & GIF Exporter (`video_editor/` & `lib/gif_export.js`)
Opens automatically when a recording finishes (or when opening any video from My Local Library):
- **Playback Controls**: Native video player + **Playback Speed** (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `2.0x`), **`Space`** Play/Pause, **`←` / `→`** 0.5s frame stepping, and live playhead timer.
- **Interactive Timeline Trimmer**: Click anywhere on the visual timeline track to scrub, set **In (`I`) / Out (`O`)** at the playhead, adjust Start & End range sliders with live duration readout, and **Preview Trim Range**.
- **Video Annotation Overlay & Audio**: Add a **Caption / Watermark Text** (Top or Bottom center), toggle a running **Timestamp Overlay** baked directly into the exported video, or **Mute Audio in Export**.
- **100% Local Export (`WebM` / `MP4` / `Animated GIF`)**: Re-encodes the trimmed/annotated range locally in-browser via Canvas + `captureStream` + `MediaRecorder` — or exports a looping **Animated GIF89a** (`8–15 FPS`, `480/640/800 px` max width) via `lib/gif_export.js` — and automatically saves the result to **My Local Library** and downloads it to your configured save destination.
- **Auto-Save & Save Location Controls**: Automatically saves finished recordings to disk when **Auto-Download Recordings** is enabled, provides **Save As…** alongside **Download Original**, and displays the saved disk path with **Show in Folder**, **Copy Path**, and **Change Location** actions.
- **Grab Frame**: Captures the exact video frame at the current playhead and opens it immediately in the **Screenshot Annotation Studio**.
- **Rename, Download Original, or Delete**.

### 4.7 My Local Library (`library/`)
Replaces cloud workspaces with a fast, private on-device IndexedDB dashboard:
- **Filter Tabs**: **All**, **Screenshots**, **Videos**, and **★ Starred** (with live counts).
- **Tags & Quick Lightbox Preview**: Add custom comma-separated tags (`Tags`), filter via the dynamic **Tag Strip**, and click any card thumbnail to open a full-screen **Lightbox Preview** (`Save`, `Save As…`, `Edit`, `Esc` to close).
- **Saved Files on Disk & Locate**: Tracks each item's saved disk path with a per-card **Locate** button, top **Open Save Folder** / **Saved Files on Disk** modal (search, **Show in Folder**, **Open**, **Copy Path**, prune moved/missing log entries, or clear export logs), and **Change Save Location** shortcut.
- **Batch Multi-Select**: Select multiple items to **Batch Download** or **Batch Delete** in one click.
- **Search & Sort**: Instant search across titles, source URLs, and tags; sort by **Newest First**, **Oldest First**, **Name (A–Z)**, or **Largest First**.
- **Storage Meter**: Displays exact item count and total MB/KB stored locally on-device, plus **Clear All Local Captures**.
- **Card Actions**: Click any thumbnail or **Edit** to reopen in the Screenshot Editor or Video Editor; **Save** to download; **Tags**; **Rename**; **Star**; or **Del** to remove.
- **Import Image / Video**: Import existing local images or videos into your library (with automatic video thumbnail extraction).

### 4.8 Settings, Storage Manager, Shortcuts & JSON Backup (`options/`)
Every setting persists locally in `chrome.storage.local` and takes effect immediately across all modules:
- **General**: Default Popup Tab (`Capture` / `Record`), Theme (`Light` / `Dark` / `System`), Beautify Backdrop & Window Frame defaults, Right-Click Context Menus toggle (dynamically rebuilds Chrome context menus on change), Auto-Save to Local Library toggle.
- **Screenshot**: Default Image Format (`PNG` / `JPG` / `WebP`), **Quality Preset (`Low`, `Normal`, `High`, `Highest`)**, Quality Slider (`60%–100%`), PDF Layout (`Auto` / `Single Page` / `A4 Multi-Page`), Auto-Download, Skip Annotating, Auto-Copy to Clipboard, Delayed Capture Countdown (`3s` / `5s` / `10s`), Hide Fixed/Sticky Headers (including Shadow DOM overlays & scrollbars), Full-Page Scroll Delay (`300–1200 ms`).
- **Storage & Save Location Manager (`#storage-location`)**: Choose **Save Destination Mode** (**Chrome Downloads Subfolder** or **Custom PC Folder** via `showDirectoryPicker` with **Grant Access**, **Unlink**, and in-page **Custom Folder File Explorer** to preview/copy/delete files), configure **Downloads Subfolder** and **Folder Organization** (**By Type**, **By Date**, **By Type & Date**, or **Flat**), toggle **Always show Save As dialog** and **Auto-Download Recordings**, and browse/reveal/prune the **Saved Local Files** log.
- **Naming & Timestamp**: Auto-stamp Timestamp & URL toggle, custom **Date/Time Format** (`YYYY`, `MM`, `DD`, `HH`, `hh`, `mm`, `ss`, `A`), custom **Filename Template** (`{date}`, `{time}`, `{title}`, `{domain}`) with live filename and save-path preview.
- **Screen Recorder Defaults**: Default Recording Mode (`Desktop`, `This Tab`, `Custom Area`, `Camera Only`), Default This Tab Scope (`This Tab Only` / `Tab + Dialogs & Opened Tabs`), Resolution (`720p`, `1080p`, `4K`), FPS (`30`, `60`), Format (`WebM`, `MP4`), Recording Countdown, Microphone toggle, System/Tab Audio toggle, Embed Webcam toggle, Webcam Shape/Size/Corner/Mirror, Live Drawing Toolbar toggle.
- **Keyboard Shortcuts**: Lists all 4 built-in commands with a direct button to customize them in `chrome://extensions/shortcuts`.
- **Backup & Maintenance**: Export/Import Settings as JSON, view local storage usage (split by screenshots vs recordings), Reset Defaults, or Clear Local Library.

---

## 5. End-to-End Data Flow & How Each Action Affects the App

1. **Taking a Screenshot**: Popup / Shortcut / Context Menu → `service_worker.js` → (optional `content.js` overlay for Area/Full-Page/Delay) → image/slices written to IndexedDB `staging` store → `editor.html` opens, stitches/crops, optionally auto-saves to IndexedDB `captures` store, optionally auto-copies or auto-downloads → user annotates & exports locally.
2. **Recording a Video**: Popup / Shortcut → `recorder.html` → user selects screen/tab/camera → Canvas composites video + optional Webcam PiP + `AudioContext` mixes Mic & System audio → `service_worker.js` sets `REC` badge & injects Live Drawing Toolbar → on Stop, video Blob + thumbnail save to IndexedDB `captures` store → `video_editor.html` opens automatically for trimming, frame extraction, or download.
3. **Changing a Setting**: `options.html` (or quick toggles in `popup.html`) → updates `chrome.storage.local` → immediately affects next capture filename, timestamp bar, default tab, theme, context menus, and recorder defaults.

---

## 6. Offline Privacy, Storage & Export Engine

- **Zero External Network Calls**: No CDNs, no external fonts, no cloud APIs, no analytics.
- **Unlimited Local Storage**: Uses Chrome's `unlimitedStorage` permission with IndexedDB so high-resolution full-page PNGs and long 1080p/4K videos never hit the 10 MB `chrome.storage.local` cap.
- **Pure Client-Side PDF 1.4 Generator (`lib/pdf_export.js`)**: Generates standards-compliant PDF binaries directly in JavaScript, automatically tiling ultra-tall full-page captures into clean A4 pages with margins.

---

## 7. Quality Assurance & Automated Verification

Verified with an automated verification suite and CI/CD pipeline (`.github/workflows/release.yml`):
- Manifest V3 schema & asset integrity (`v2.1.0`)
- Node.js syntax verification (`node --check`) across all 15 JS modules
- MV3 CSP compliance (zero inline scripts, zero inline handlers, zero `eval`) & 100% offline compliance (zero external URLs/fetches)
- Complete HTML ↔ JS DOM ID cross-reference audit across all 7 UI pages
- Full `chrome.runtime.sendMessage` and `chrome.tabs.sendMessage` contract audit
- Automated GitHub Releases that auto-increment `manifest.json` patch versions (`v2.1.0` → `v2.1.1` …), tag each push on `main`, and build `yasin-screenshot-extension.zip` with SHA-256 verification and installation instructions.

---

### 3.1–3.7 اردو اپڈیٹ خلاصہ (v2.1.0 کے نئے فیچرز)
- **This Tab Scope (نیا فیچر):** **This Tab** موڈ میں اب آپ چن سکتے ہیں کہ صرف موجودہ ٹیب ریکارڈ ہو (**This Tab Only**) یا اس ٹیب سے کھلنے والی ڈائیلاگ ونڈوز اور نئے ٹیبز بھی ریکارڈ ہوں (**Tab + Dialogs & Opened Tabs**).
- **فلوٹنگ کنٹرول بار (Collapsible & Draggable HUD):** ریکارڈنگ کے دوران نیچے موجود کنٹرول بار کو `⋮⋮` سے اسکرین پر کہیں بھی آزادانہ گھسیٹ کر لے جایا جا سکتا ہے اور `▾` / `▸` بٹن سے چھوٹا (Collapse) یا بڑا (Expand) کیا جا سکتا ہے، اور اس میں **Laser Pointer**، **Undo** اور **Snap** بھی شامل ہیں۔
- **ایڈیٹر اور ویڈیو ایڈیٹر:** تصویر ایڈیٹر میں **Loupe (میگنیفائر `Z`)**، **Eyedropper (`I`)**، **Opacity** اور **Layer Front/Back**، **Export Quality Preset**، اور ویڈیو ایڈیٹر میں **Animated GIF** ایکسپورٹ، کلک ایبل ٹائم لائن، اور `Space` پلے/پاز شارٹ کٹ شامل ہیں۔
- **میری لائبریری اور سیٹنگز:** لائبریری میں **Tags**، **Batch Download/Delete**، **Lightbox Preview**، اور **Saved Files on Disk / Locate**، اور سیٹنگز میں تمام ریکارڈر ڈیفالٹس اور **Storage & Save Location Manager** شامل ہیں۔
- **لانگ اسکرین شاٹ اور اسکرول سلیکشن (نیا اپڈیٹ):**
  - **صاف لانگ اسکرین شاٹ:** **Full Page** کیپچر کے دوران اب پروگریس پِل، اسکرول بار، Shadow DOM / دیگر ایکسٹینشنز کے دائیں جانب والے فلوٹنگ بٹن اور کونے کے ویجٹس خودکار چھپ جاتے ہیں، اور اندرونی اسکرول کنٹینرز (SPA ویب ایپس) بھی مکمل کیپچر ہوتے ہیں۔
  - **Long Scrolling Selected Area:** **Selected Area (`Alt+Shift+S`)** میں اب آپ ماؤس کو اوپر یا نیچے کنارے سے باہر کھینچ کر، کی بورڈ کے `↑` / `↓` / `PageUp` / `PageDown` بٹن دبا کر، ماؤس وہیل گھما کر، یا ٹول بار کے **`▲` / `▼`** بٹن کلک کر کے صفحے کو اسکرول کرتے ہوئے ایک اسکرین سے زیادہ لمبا حصہ منتخب کر کے ایڈٹ، کاپی یا ڈاؤن لوڈ کر سکتے ہیں۔
  - **Custom PC Folder اور Save Location:** اب آپ اپنی فائلیں کروم کے **Downloads** سب فولڈر، اپنے کمپیوٹر کے کسی بھی منسلک **Custom PC Folder**، یا **Save As** ڈائیلاگ کے ذریعے محفوظ کر سکتے ہیں اور Saved Path بینر سے فوراً فولڈر کھول یا راستہ کاپی کر سکتے ہیں۔

---
---

# حصہ دوم: مکمل اردو دستاویزات (Complete Urdu Documentation)

## 🙏 حوصلہ افزائی اور کریڈٹ (Credits)

یہ پروجیکٹ مشہور کروم ایکسٹینشن **[Awesome Screen Recorder & Screenshot](https://chromewebstore.google.com/detail/awesome-screen-recorder-s/nlipoenfbbikpbjkfpfillcgkoblgpmj?hl=en)** (تخلیق کار: **Diigo Inc.** / [Awesome Screenshot](https://www.google.com/search?q=https%3A%2F%2Fwww.awesomescreenshot.com%2F)) کے فیچرز اور ورک فلو سے متاثر ہو کر بنایا گیا ہے۔ اصل ایکسٹینشن اور اس کے تخلیق کاروں کو مکمل کریڈٹ دیا جاتا ہے۔

**یاسین اسکرین شاٹ (Yasin Screenshot)** کو مکمل طور پر نئے سرے سے Manifest V3 میں اس طرح تیار کیا گیا ہے کہ اس کے تمام فیچرز **100% مفت (Free)** اور **100% لوکل (آپ کے اپنے کمپیوٹر پر)** کام کریں — بغیر کسی اکاؤنٹ، بغیر کسی فیس، بغیر کسی واٹر مارک، اور بغیر کسی ٹائم لمٹ کے۔

---

## 1. تعارف اور مقصد

**یاسین اسکرین شاٹ** ایک مکمل کروم ایکسٹینشن ہے جو آپ کو دو بڑی سہولیات ایک ہی جگہ فراہم کرتی ہے:
1. **اسکرین شاٹ لینا اور ایڈٹ کرنا**: ویب پیج کا نظر آنے والا حصہ، پورا لمبا پیج (Full Page)، منتخب کردہ حصہ (Selected Area)، تاخیر کے ساتھ اسکرین شاٹ، پوری کمپیوٹر اسکرین یا کسی بھی ایپ کی ونڈو کا اسکرین شاٹ، اور اپنے کمپیوٹر کی تصویر یا کلپ بورڈ سے پیسٹ کی گئی تصویر پر مکمل ایڈیٹنگ۔
2. **اسکرین اور کیمرہ ریکارڈنگ + ویڈیو ایڈیٹر**: کمپیوٹر کی پوری اسکرین، براؤزر ٹیب، مخصوص حصہ، یا صرف ویب کیم ریکارڈ کرنا (720p، 1080p اور 4K تک)، مائیکروفون اور سسٹم آواز کے ساتھ، ویڈیو کے کونے میں ویب کیم شامل کرنا، ریکارڈنگ کے دوران اسکرین پر لائیو نشان لگانا، اور بعد میں ویڈیو کو کاٹنا (Trim) اور محفوظ کرنا۔

---

## 2. انسٹال کرنے اور استعمال کرنے کا طریقہ

- **تازہ ترین ZIP فائل براہِ راست ڈاؤن لوڈ لنک:** **[`yasin-screenshot-extension.zip` ڈاؤن لوڈ کریں](https://github.com/yasinULLAH/yasinScreenshot/releases/latest/download/yasin-screenshot-extension.zip)**
- **تمام ورژنز دیکھنے کے لیے:** **[GitHub Releases](https://github.com/yasinULLAH/yasinScreenshot/releases)**
- **خودکار ورژن اپڈیٹ:** GitHub پر `main` برانچ میں ہر نئے commit کے بعد `manifest.json` کا ورژن خودکار بڑھ جاتا ہے (`v2.1.0` → `v2.1.1` → `v2.1.2` …) اور نئی ZIP فائل خود بخود Latest Release میں شائع ہو جاتی ہے۔

1. اوپر دیے گئے براہِ راست لنک سے `yasin-screenshot-extension.zip` ڈاؤن لوڈ کر کے اپنے کمپیوٹر کے کسی محفوظ فولڈر میں Unzip کریں۔
2. گوگل کروم (یا Edge / Brave / Opera) کھولیں اور ایڈریس بار میں `chrome://extensions` لکھ کر Enter دبائیں۔
3. دائیں کونے میں اوپر **Developer mode** کو آن (On) کریں۔
4. **Load unpacked** بٹن پر کلک کریں اور Unzip کیا ہوا `yasin-screenshot` فولڈر منتخب کریں (جس کے اندر `manifest.json` موجود ہو)۔
5. کروم کے اوپر پزل آئیکن پر کلک کر کے **Yasin Screenshot** کو **Pin** کر لیں تاکہ ہمیشہ سامنے رہے۔
6. **مختصر استعمال:** پاپ اپ کھول کر **Capture** ٹیب سے اسکرین شاٹ لیں (`Alt+Shift+V` نظر آنے والا حصہ، `Alt+Shift+F` پورا لمبا صفحہ، `Alt+Shift+S` منتخب کردہ یا لمبا اسکرولنگ حصہ)، اور **Record** ٹیب (`Alt+Shift+R`) سے اسکرین یا کیمرہ ریکارڈ کریں۔ اپڈیٹ کرنے کے لیے نئی ZIP پرانے فولڈر میں Unzip کر کے `chrome://extensions` پر **Reload (↻)** دبائیں۔

---

## 3. تمام ماڈیولز اور فیچرز کی مکمل تفصیل

### 3.1 پاپ اپ مینو (Dual-Tab Popup)
- اس میں دو مین ٹیب ہیں: **Capture (اسکرین شاٹ)** اور **Record (ریکارڈنگ)**۔ آپ Settings میں جا کر طے کر سکتے ہیں کہ پہلے کون سا ٹیب کھلے۔
- اوپر والے حصے میں **My Local Library**، **ڈارک/لائٹ تھیم بٹن** اور **Settings** کا بٹن موجود ہے۔
- Capture ٹیب میں **Screenshot Quality** (`Low` تا `Highest`) اور نیچے **Save Location** پٹی (`Open Folder` اور `Change` بٹنز کے ساتھ) بھی موجود ہے۔
- جب ریکارڈنگ چل رہی ہو تو پاپ اپ کے اوپر سرخ پٹی ظاہر ہوتی ہے جہاں سے آپ ریکارڈنگ کو **Snap**، **Mic Mute**، **Pause / Resume** (درست رکے ہوئے ٹائمر کے ساتھ)، **Discard** یا **Stop** کر سکتے ہیں۔

### 3.2 اسکرین شاٹ لینے کے تمام 7 طریقے
1. **Visible Part (`Alt+Shift+V`)**: اسکرین پر جتنا ویب پیج نظر آ رہا ہے فوراً اس کی تصویر لے لیتا ہے۔
2. **Full Page (`Alt+Shift+F`)**: خودکار طریقے سے پورے ویب پیج کو اوپر سے نیچے تک اسکرول کرتا ہے، فکسڈ مینو بار، اسکرول بار، Shadow DOM / دیگر ایپس کے فلوٹنگ ویجٹس اور پروگریس پِل کو صاف طریقے سے چھپا کر تمام حصوں کو جوڑ کر ایک مکمل لمبی تصویر بنا دیتا ہے (اور SPA اندرونی اسکرول کنٹینرز کو بھی سپورٹ کرتا ہے)۔
3. **Selected Area (`Alt+Shift+S`)**: ماؤس سے جتنا حصہ منتخب کریں، اس کا سائز (`W × H px`) دکھاتا ہے اور فوراً **Capture & Edit**، **Copy** (کلپ بورڈ میں کاپی) یا **Download** کا اختیار دیتا ہے۔ اب اس میں **لمبا اسکرولنگ ایریا کیپچر** بھی شامل ہے: اگر آپ ماؤس کو اوپر یا نیچے کنارے سے باہر کھینچیں، کی بورڈ کی **`↑` / `↓` / `PageUp` / `PageDown`** کلیدیں دبائیں، ماؤس وہیل گھمائیں یا ٹول بار کے **`▲` / `▼`** بٹن کلک کریں تو صفحہ خودکار اسکرول ہوتا ہے اور آپ ایک اسکرین سے زیادہ لمبا حصہ منتخب کر کے کیپچر کر سکتے ہیں۔
4. **Visible Part After Delay (3s / 5s / 10s)**: الٹی گنتی (Countdown) کے بعد تصویر لیتا ہے تاکہ آپ کوئی مینو یا ڈراپ ڈاؤن کھول سکیں۔
5. **Entire Screen & App Window**: کروم کے علاوہ پورے کمپیوٹر کی اسکرین یا کسی بھی کھلے پروگرام (مثلاً Word، Excel) کی تصویر لیتا ہے۔
6. **Screen / Window After Delay**: الٹی گنتی کے بعد پوری اسکرین یا ایپ ونڈو کا اسکرین شاٹ لیتا ہے۔
7. **Annotate Local Image / Paste Clipboard**: اپنے کمپیوٹر سے کوئی بھی تصویر کھول کر یا `Ctrl+V` سے پیسٹ کر کے اس پر لکھائی اور نشانیاں لگا سکتے ہیں۔

### 3.3 اسکرین شاٹ ایڈیٹنگ اسٹوڈیو (Annotation Studio)
تمام مفت اور پریمیم ٹولز بالکل مفت شامل ہیں:
- **Select (`V`)**: کسی بھی لگائے گئے نشان، تیر، باکس یا تحریر کو منتخب کر کے حرکت دیں، سائز بدلیں، ڈپلیکیٹ (`Ctrl+D`) کریں یا ڈیلیٹ کریں۔
- **Crop (`C`)**: تصویر کا غیر ضروری حصہ کاٹیں (`Free`, `16:9`, `4:3`, `1:1`)۔
- **Resize / Rotate / Flip**: تصویر کا سائز بدلیں، 90 ڈگری گھمائیں یا الٹائیں۔
- **Beautify & Stamp URL**: تصویر کے گرد خوبصورت رنگین فریم اور سایہ لگائیں، یا نیچے تاریخ، وقت اور ویب سائٹ کا پتا (URL) شامل کریں۔
- **ڈرائنگ ٹولز**: پین (`P`)، ہائی لائٹر (`H`)، تیر (`A`)، دوطرفہ تیر، سیدھی لکیر (`L`)، چوکور باکس (`R`)، گول کونے والا باکس، دائرہ (`O`)، اور اسپیچ کال آؤٹ ببل۔
- **Text (`T`)**: تصویر پر تحریر لکھیں، فونٹ، سائز، بولڈ، اور بیک گراؤنڈ رنگ آن/آف کریں۔
- **Numbered Steps (`N`)**: خودکار گنتی والے گول نمبر (`1`, `2`, `3`…) لگائیں تاکہ کسی کو کام سمجھانا آسان ہو۔
- **Blur / Redact (`B`)**: حساس معلومات (فون نمبر، پاس ورڈ، ای میل) کو **Pixelate (دھندلا موزیک)**، **Gaussian Blur** یا **کالی پٹی (Blackout)** سے چھپائیں۔
- **Spotlight**: صرف اہم حصے کو روشن رکھیں اور باقی تصویر کو ہلکا اندھیرا کر دیں۔
- **Stickers & Insert Image**: 16 ایموجی/اسٹیکرز لگائیں یا کسی دوسری تصویر کو اوپر اسٹیمپ کریں۔
- **Undo/Redo اور محفوظ کرنا**: لا محدود Undo/Redo، زوم، اور **PNG / JPG / WebP / PDF** میں ڈاؤن لوڈ، کلپ بورڈ میں کاپی، پرنٹ، اور لوکل لائبریری میں محفوظ کرنے کی سہولت۔

### 3.4 اسکرین اور کیمرہ ریکارڈر اسٹوڈیو
- **4 ریکارڈنگ موڈز**: پوری اسکرین/ونڈو (Desktop)، براؤزر ٹیب (Browser Tab)، مخصوص حصہ (Custom Area)، اور صرف کیمرہ (Camera Only)۔
- **معیار اور فارمیٹ**: `720p`، `1080p Full HD`، اور `4K Ultra HD`، `30 FPS` یا `60 FPS`، `WebM` یا `MP4` — بغیر کسی وقت کی قید یا واٹر مارک کے۔
- **آواز اور ویب کیم**: مائیکروفون اور سسٹم آواز دونوں کی مکسنگ، لائیو آڈیو میٹر، اور ویڈیو کے کسی بھی کونے میں گول یا چوکور ویب کیم لگانے کی سہولت۔
- **لائیو ڈرائنگ ٹول بار**: براؤزر ٹیب ریکارڈ کرتے وقت اسکرین پر پین، ہائی لائٹر، تیر، باکس اور ماؤس کلک ہائی لائٹ (لال دائرہ) استعمال کریں۔
- **دورانِ ریکارڈنگ اسنیپ شاٹ**: ویڈیو روکے بغیر کسی بھی لمحے کی تصویر لے کر ایڈیٹر میں کھولیں۔

### 3.5 لوکل ویڈیو ایڈیٹر اور ٹرمر (Video Editor)
- ریکارڈنگ مکمل ہوتے ہی ویڈیو خود بخود ایڈیٹر میں کھل جاتی ہے۔
- **Trim**: شروع اور آخر کا غیر ضروری حصہ کاٹ کر نئی ویڈیو اپنے کمپیوٹر میں محفوظ کریں۔
- **Overlay**: ویڈیو پر ٹائٹل کیپشن یا ٹائم اسٹیمپ لگائیں۔
- **Grab Frame**: ویڈیو کے کسی بھی سین کی تصویر نکال کر اسکرین شاٹ ایڈیٹر میں کھولیں۔
- **Playback Speed**: ویڈیو کو `0.5x` سے `2.0x` رفتار پر چلا کر دیکھیں۔

### 3.6 میری لوکل لائبریری (My Local Library)
- آپ کے تمام اسکرین شاٹس اور ویڈیوز آپ کے اپنے براؤزر (کمپیوٹر) میں محفوظ رہتے ہیں۔
- **فلٹرز**: All، Screenshots، Videos اور Starred (پسندیدہ)۔
- تلاش (Search)، ترتیب (Sort)، ٹیگز (Tags)، لائٹ باکس پری ویو، بیچ ڈاؤن لوڈ/ڈیلیٹ، **Saved Files on Disk / Locate**، نام تبدیل کرنا، ڈاؤن لوڈ، ڈیلیٹ، کمپیوٹر سے فائلیں امپورٹ کرنا، اور اسٹوریج کا حساب دیکھنا۔

### 3.7 سیٹنگز اور شارٹ کٹس (Settings)
- ڈیفالٹ ٹیب، ڈارک/لائٹ تھیم، رائٹ کلک مینو، خودکار ڈاؤن لوڈ (اسکرین شاٹ اور ریکارڈنگ دونوں)، **Save Location & Custom PC Folder Manager** (Downloads سب فولڈر، Folder Organization، Save As ڈائیلاگ)، **Screenshot Quality Preset**، ایڈیٹر اسکپ کرنا، خودکار کاپی، تاریخ و وقت اور فائل نام کا فارمیٹ، PDF لے آؤٹ، کی بورڈ شارٹ کٹس، اور سیٹنگز کا JSON بیک اپ/ریسٹور۔

---

### 👨‍💻 Created By / تخلیق کار

**Yasin Ullah** – Bannu Software Solutions  
📱 WhatsApp: 0336-1593533

---

### ©️ Copyright & License / کاپی رائٹ اور لائسنس

**Copyright © 2026 Yasin Ullah (Bannu Software Solutions). All Rights Reserved.**

Copying, modifying, adapting, translating, redistributing, selling, or reusing any part of this application, source code, UI, or assets without prior written permission and explicit attribution to the original author (**Yasin Ullah**) is **strictly prohibited**. See the [LICENSE](LICENSE) file for full legal terms.

> **کاپی رائٹ نوٹس:** اس ایپ، اس کے سورس کوڈ، ڈیزائن یا کسی بھی حصے کو اصل مصنف (**یاسین اللہ — Yasin Ullah**) کی تحریری اجازت اور باقاعدہ حوالہ/انتساب (Attribution) کے بغیر کاپی کرنا، تبدیل کرنا، دوبارہ استعمال کرنا یا آگے تقسیم کرنا **سختی سے ممنوع** ہے۔ مکمل شرائط کے لیے [LICENSE](LICENSE) فائل ملاحظہ کریں۔
