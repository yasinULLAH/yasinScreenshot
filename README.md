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

1. Extract `yasin-screenshot-extension.zip` to a permanent folder on your computer (for example, `C:\Extensions\yasin-screenshot`).
2. Open Google Chrome (or any Chromium browser) and go to `chrome://extensions`.
3. Turn on **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the `yasin-screenshot` folder (the folder containing `manifest.json`).
5. Click the puzzle-piece icon in the browser toolbar and click the **Pin** icon next to **Yasin Screenshot** for instant one-click access.

---

## 3. Complete Architecture & File Map

| Path | Role & Responsibility |
| :--- | :--- |
| `manifest.json` | Manifest V3 definition, permissions (`activeTab`, `tabs`, `scripting`, `storage`, `downloads`, `contextMenus`, `unlimitedStorage`, `notifications`, `tabCapture`), keyboard commands, icons, and service worker registration. |
| `icons/icon16.png` – `icon128.png` | Custom supersampled PNG brand icons for toolbar, extension manager, and notifications. |
| `lib/settings.js` | Default configuration schema, `chrome.storage.local` persistence, Light/Dark/System theme applier, date/time formatter, filename sanitizer & template expander, byte/duration formatters, and resolution/bitrate presets. |
| `lib/storage.js` | Promise-based IndexedDB engine (`YasinScreenshotLocalDB`) with two stores: `captures` (persistent local screenshots & videos with thumbnails and metadata) and `staging` (high-capacity transfer buffer for full-page slices, cropped frames, and video snapshots). |
| `lib/pdf_export.js` | Zero-dependency pure JavaScript PDF 1.4 binary generator supporting Single-Page Fit and Auto Multi-Page A4 tiling for long full-page screenshots. |
| `lib/theme.css` | Shared light-first design tokens, full Dark Mode theme variables, buttons, badges, and toast notifications. |
| `background/service_worker.js` | Central MV3 coordinator for all capture modes, full-page scroll orchestration, delayed countdowns, context menus, keyboard shortcuts, live recording state, and toolbar `REC` / `II` badge updates. |
| `content/content.js` & `content.css` | Idempotent in-page overlays: Selected Area drag/resize box, Full-Page smart scroll & fixed/sticky header hiding, Visual Countdown overlay, and Live On-Screen Recording Annotation Toolbar with click ripples. |
| `popup/popup.html`, `.css`, `.js` | Dual-tab (**Capture** & **Record**) extension popup, live recording control banner, quick toggles, library counter, and theme switcher. |
| `editor/editor.html`, `.css`, `.js` | Complete HTML5 Canvas Screenshot Annotation & Editing Studio (17 tools, transforms, beautify frame, URL/timestamp banner, unlimited undo/redo, PNG/JPG/WebP/PDF/Clipboard/Print export). |
| `recorder/recorder.html`, `.css`, `.js` | Dedicated Screen & Camera Recorder Studio with Canvas PiP compositing, `AudioContext` Mic+System audio mixer, live VU meter, snapshot grabber, and Desktop/Window Screenshot capture flow. |
| `video_editor/video_editor.html`, `.css`, `.js` | Client-side Video Player, Timeline Trimmer, Text/Timestamp Overlay Baker, Frame-to-Screenshot Extractor, and WebM/MP4 exporter. |
| `library/library.html`, `.css`, `.js` | On-device Local Library gallery with tabs (All, Screenshots, Videos, Starred), live search, sorting, local file import, rename, download, and storage management. |
| `options/options.html`, `.css`, `.js` | Comprehensive Settings & Shortcuts page with live filename preview and JSON settings export/import. |

---

## 4. Module-by-Module Deep Dive & Cross-App Effects

### 4.1 Dual-Tab Popup Menu (`popup/`)
- **Primary Tabs**: Switch seamlessly between **Capture** and **Record**. You can set either tab as the default opening tab in **Settings → Default Popup Tab**.
- **Header Controls**: One-click buttons to open **My Local Library**, toggle **Light/Dark Theme** (syncs immediately across all extension pages via `chrome.storage.local`), and open **Settings**.
- **Active Recording Banner**: Whenever a recording is running, reopening the popup automatically transforms the top area into a live **Recording Control Banner** showing a pulsing red dot, **Pause / Resume**, and **Stop & Save** buttons.
- **Footer**: Displays the live count of items stored in **My Local Library** and a direct **Shortcuts** link to `chrome://extensions/shortcuts`.

### 4.2 Screen Capture Engine (7 Capture Modes)
1. **Visible Part (`Alt+Shift+V`)**: Captures the currently visible browser viewport as lossless PNG.
   - *Effect*: If **Skip annotating (Quick Save)** is enabled, downloads immediately to your Downloads folder and shows a notification. Otherwise stages the image in IndexedDB and opens the **Annotation Studio**.
2. **Full Page (`Alt+Shift+F`)**: Scrolls automatically from top to bottom of the webpage, capturing each viewport slice.
   - *Smart Fixed/Sticky Handling*: When **Hide Fixed / Sticky Headers** is enabled in Settings, `position: fixed` and `position: sticky` navbars are captured on the first slice and cleanly hidden for subsequent slices so headers never repeat down the image—then restored when finished.
   - *Progress Pill & Cancel*: Displays a floating percentage pill with a **Cancel** button (or press `Esc`) that restores your original scroll position cleanly.
   - *Effect*: All slices are transferred via IndexedDB staging and stitched pixel-perfectly on an HTML5 Canvas inside the **Annotation Studio**.
3. **Selected Area (`Alt+Shift+S`)**: Injects an interactive dimmed overlay with crosshair selection, 8 drag-to-resize handles, live pixel dimensions (`W × H px`), and a floating action bar:
   - **Capture & Edit**: Crops the exact region (accounting for HiDPI `devicePixelRatio`) and opens it in the Annotation Studio.
   - **Copy**: Crops and copies the PNG directly to the system clipboard immediately.
   - **Download**: Crops and downloads directly to disk.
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
  - **Rotate 90° CW (`↻`)** & **Flip Horizontal (`⇄`)**.
  - **Beautify**: Wraps the screenshot in a clean indigo-violet-pink gradient backdrop with rounded corners and soft drop shadow.
  - **Stamp URL**: Toggles a dark footer metadata bar showing `Yasin Screenshot`, the formatted capture timestamp (using your configured Date/Time format), and the source page URL.
- **Drawing & Markup Tools**:
  - **Pen (`P`)**: Smooth freehand drawing.
  - **Highlighter (`H`)**: Wide semi-transparent marker for emphasizing text.
  - **Arrow (`A`)**, **Double-Headed Arrow**, and **Straight Line (`L`)**.
  - **Rectangle (`R`)**, **Rounded Rectangle**, and **Circle / Ellipse (`O`)** — all support both Outlined and Filled modes with independent Stroke & Fill colors.
  - **Text (`T`)**: Inline floating text editor with **Font Family** (Sans-Serif, Serif, Monospace, Handwritten), **Font Size** (`14px`–`60px`), **Bold**, and toggleable **Text Background Box** (`Text BG`). Double-click existing text to re-edit anytime.
  - **Speech Callout Bubble**: Rounded callout box with pointer tail and editable caption.
  - **Numbered Step Counter (`N`)**: Auto-incrementing `1`, `2`, `3`… badges for tutorials and bug reports, with a **Reset to 1** button.
- **Privacy & Focus Tools**:
  - **Blur / Redact (`B`)**: Three modes — **Pixelate (Mosaic)**, **Gaussian Blur**, and **Solid Blackout** — with adjustable strength slider (`6`–`32`).
  - **Spotlight**: Dims everything outside the drawn rectangle to focus attention on one UI section.
- **Stamps & Media**:
  - **Stickers**: 16 built-in crisp emoji/symbol stamps (`✅`, `❌`, `⚠️`, `🐛`, `🔥`, `⭐`, `👍`, `👇`, `👉`, `🔒`, `📌`, `💡`, `✨`, `🎯`, `🚀`, `💬`).
  - **Insert Image**: Pick any local image file (or `Ctrl+V` paste) to stamp as a movable/resizable layer on top of your screenshot.
- **History, Viewport & Export**:
  - **Unlimited Undo (`Ctrl+Z`) & Redo (`Ctrl+Y` / `Ctrl+Shift+Z`)**, **Clear All Annotations**.
  - **Zoom In / Out / Fit to Screen**.
  - **Export**: **PNG** (lossless), **JPG** (white-flattened with configured quality), **WebP**, **PDF** (pure client-side PDF 1.4, single page or auto multi-page A4), **Copy to Clipboard**, **Print** (clean print CSS hides all toolbars), and **Save to Local Library**.

### 4.4 Local Screen & Camera Recorder Studio (`recorder/`)
- **4 Recording Modes**:
  1. **Desktop / Window**: Record your entire screen or any specific application window.
  2. **Browser Tab**: Record a browser tab with optional live on-screen drawing toolbar.
  3. **Custom Area**: Focused cropped region recording.
  4. **Camera Only**: Mirrored webcam recording for face-to-camera explainers.
- **Quality & Format**: **720p HD** (`3.5 Mbps`), **1080p Full HD** (`6 Mbps`), **4K Ultra HD** (`14 Mbps`); **30 FPS** or **60 FPS**; **WebM (VP9/VP8)** or **MP4 (H.264 when supported by browser)**.
- **Audio Mixing**: Uses Web `AudioContext` to cleanly mix **Microphone Audio** (with device selector, echo cancellation & noise suppression) and **System / Tab Audio** into one synchronized track, monitored by a real-time **Audio Input Level VU Meter**.
- **Webcam Picture-in-Picture (PiP)**: Composites your mirrored webcam live onto the recorded video canvas in **Circle** or **Rounded Rect** shape at any of the 4 screen corners.
- **Live Controls**: Countdown (`Off`, `3s`, `5s`, `10s`), **Pause / Resume**, **Mute / Unmute Mic**, **Take Snapshot** (grabs a live PNG frame straight into the Annotation Studio without interrupting the recording!), **Stop & Open Video Editor**, and **Discard**.
- **Toolbar Badge Sync**: Updates the Chrome extension icon badge to red `REC` while recording and amber `II` while paused.

### 4.5 Live On-Screen Recording Annotation Toolbar (`content/`)
When recording a browser tab with **Live Drawing Toolbar** enabled, a floating dark toolbar is injected onto the target tab:
- **Cursor** (normal interaction), **Pen**, **Highlighter**, **Arrow**, **Rectangle**, **Color Picker**, **Clear Drawings**, **Clicks** (animated red ripple ring on every mouse click!), **Pause / Resume**, and **Stop Recording**.

### 4.6 Local Video Editor & Trimmer (`video_editor/`)
Opens automatically when a recording finishes (or when opening any video from My Local Library):
- **Playback Controls**: Native video player + **Playback Speed** (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `2.0x`) + live playhead timer.
- **Timeline Trimmer**: Start & End range sliders with live duration readout and **Preview Trim Range** button.
- **Video Annotation Overlay**: Add a **Caption / Watermark Text** (Top or Bottom center) and/or a running **Timestamp Overlay** baked directly into the exported video.
- **100% Local Export**: Re-encodes the trimmed/annotated range locally in-browser via Canvas + `captureStream` + `MediaRecorder`, automatically saves the trimmed copy to **My Local Library**, and downloads it to disk.
- **Grab Frame**: Captures the exact video frame at the current playhead and opens it immediately in the **Screenshot Annotation Studio**.
- **Rename, Download Original, or Delete**.

### 4.7 My Local Library (`library/`)
Replaces cloud workspaces with a fast, private on-device IndexedDB dashboard:
- **Filter Tabs**: **All**, **Screenshots**, **Videos**, and **★ Starred** (with live counts).
- **Search & Sort**: Instant search across titles and source URLs; sort by **Newest First**, **Oldest First**, **Name (A–Z)**, or **Largest First**.
- **Storage Meter**: Displays exact item count and total MB/KB stored locally on-device, plus **Clear All Local Captures**.
- **Card Actions**: Click any thumbnail or **Edit** to reopen in the Screenshot Editor or Video Editor; **Save** to download; **Rename**; **Star**; or **Del** to remove.
- **Import Image / Video**: Import existing local images or videos into your library.

### 4.8 Settings, Shortcuts & JSON Backup (`options/`)
Every setting persists locally in `chrome.storage.local` and takes effect immediately across all modules:
- **General**: Default Popup Tab (`Capture` / `Record`), Theme (`Light` / `Dark` / `System`), Right-Click Context Menus toggle (dynamically rebuilds Chrome context menus on change), Auto-Save to Local Library toggle.
- **Screenshot**: Default Image Format (`PNG` / `JPG` / `WebP`), Quality Slider (`60%–100%`), PDF Layout (`Auto` / `Single Page` / `A4 Multi-Page`), Auto-Download, Skip Annotating, Auto-Copy to Clipboard, Delayed Capture Countdown (`3s` / `5s` / `10s`), Hide Fixed/Sticky Headers, Full-Page Scroll Delay (`200–1200 ms`).
- **Naming & Timestamp**: Auto-stamp Timestamp & URL toggle, custom **Date/Time Format** (`YYYY`, `MM`, `DD`, `HH`, `hh`, `mm`, `ss`, `A`), custom **Filename Template** (`{date}`, `{time}`, `{title}`, `{domain}`) with live preview.
- **Screen Recorder Defaults**: Default Resolution, FPS, Format, Webcam Shape & Corner, Live Drawing Toolbar toggle.
- **Keyboard Shortcuts**: Lists all 4 built-in commands with a direct button to customize them in `chrome://extensions/shortcuts`.
- **Backup & Maintenance**: Export/Import Settings as JSON, view local storage usage, Reset Defaults, or Clear Local Library.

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

Verified with an automated 27-point test suite covering:
- Manifest V3 schema & asset integrity
- Node.js syntax verification across all 11 JS modules
- MV3 CSP compliance (zero inline handlers, zero `eval`) & 100% offline compliance (zero external URLs/fetches)
- Complete HTML ↔ JS DOM ID cross-reference audit across all 6 UI pages
- Full `chrome.runtime.sendMessage` and `chrome.tabs.sendMessage` contract audit
- Unit tests for Date/Time formatting, Filename sanitization/token expansion, Byte/Duration formatting, and multi-page PDF 1.4 binary generation verified with `pypdf`.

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

## 2. انسٹال کرنے کا طریقہ

1. `yasin-screenshot-extension.zip` فائل کو اپنے کمپیوٹر کے کسی محفوظ فولڈر میں Unzip کریں۔
2. گوگل کروم (یا Edge / Brave) کھولیں اور ایڈریس بار میں `chrome://extensions` لکھ کر Enter دبائیں۔
3. دائیں کونے میں اوپر **Developer mode** کو آن (On) کریں۔
4. **Load unpacked** بٹن پر کلک کریں اور Unzip کیا ہوا `yasin-screenshot` فولڈر منتخب کریں (جس کے اندر `manifest.json` موجود ہو)۔
5. کروم کے اوپر پزل آئیکن پر کلک کر کے **Yasin Screenshot** کو **Pin** کر لیں تاکہ ہمیشہ سامنے رہے۔

---

## 3. تمام ماڈیولز اور فیچرز کی مکمل تفصیل

### 3.1 پاپ اپ مینو (Dual-Tab Popup)
- اس میں دو مین ٹیب ہیں: **Capture (اسکرین شاٹ)** اور **Record (ریکارڈنگ)**۔ آپ Settings میں جا کر طے کر سکتے ہیں کہ پہلے کون سا ٹیب کھلے۔
- اوپر والے حصے میں **My Local Library**، **ڈارک/لائٹ تھیم بٹن** اور **Settings** کا بٹن موجود ہے۔
- جب ریکارڈنگ چل رہی ہو تو پاپ اپ کے اوپر سرخ پٹی ظاہر ہوتی ہے جہاں سے آپ ریکارڈنگ کو **Pause / Resume** یا **Stop & Save** کر سکتے ہیں۔

### 3.2 اسکرین شاٹ لینے کے تمام 7 طریقے
1. **Visible Part (`Alt+Shift+V`)**: اسکرین پر جتنا ویب پیج نظر آ رہا ہے فوراً اس کی تصویر لے لیتا ہے۔
2. **Full Page (`Alt+Shift+F`)**: خودکار طریقے سے پورے ویب پیج کو اوپر سے نیچے تک اسکرول کرتا ہے، فکسڈ مینو بار کو دہرانے سے بچاتا ہے، اور تمام حصوں کو جوڑ کر ایک مکمل لمبی تصویر بنا دیتا ہے۔
3. **Selected Area (`Alt+Shift+S`)**: ماؤس سے جتنا حصہ منتخب کریں، اس کا سائز (`W × H px`) دکھاتا ہے اور فوراً **Capture & Edit**، **Copy** (کلپ بورڈ میں کاپی) یا **Download** کا اختیار دیتا ہے۔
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
- تلاش (Search)، ترتیب (Sort)، نام تبدیل کرنا، ڈاؤن لوڈ، ڈیلیٹ، کمپیوٹر سے فائلیں امپورٹ کرنا، اور اسٹوریج کا حساب دیکھنا۔

### 3.7 سیٹنگز اور شارٹ کٹس (Settings)
- ڈیفالٹ ٹیب، ڈارک/لائٹ تھیم، رائٹ کلک مینو، خودکار ڈاؤن لوڈ، ایڈیٹر اسکپ کرنا، خودکار کاپی، تاریخ و وقت اور فائل نام کا فارمیٹ، PDF لے آؤٹ، کی بورڈ شارٹ کٹس، اور سیٹنگز کا JSON بیک اپ/ریسٹور۔

---

### 👨‍💻 Created By / تخلیق کار

**Yasin Ullah** – Bannu Software Solutions  
📱 WhatsApp: 0336-1593533
