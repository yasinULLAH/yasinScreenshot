# 📸🎥 Yasin Screenshot — Comprehensive Feature, Module & Functionality Report

> **100% Free & Local Manifest V3 Chrome Extension** — Complete Screen Recorder, Full-Page Screenshot Capture, Annotation Studio, Video Trimmer, and On-Device Library.
> Inspired by **[Awesome Screen Recorder & Screenshot](https://chromewebstore.google.com/detail/awesome-screen-recorder-s/nlipoenfbbikpbjkfpfillcgkoblgpmj?hl=en)** by **Diigo Inc.** ([Awesome Screenshot](https://www.google.com/search?q=https%3A%2F%2Fwww.awesomescreenshot.com%2F)).

| 📋 Module & Features | ✨ Key Capabilities | 🔐 Privacy, Storage & Local Control |
|---------------------|-------------------|-------------------|
| **🎛️ Dual-Tab Extension Popup**<br>✅ Dedicated **Capture** & **Record** primary tabs<br>✅ Configurable default opening tab (Capture or Record)<br>✅ **Tab Capture Scope** selector (**This Tab Only** / **Tab + Dialogs & Opened Tabs**)<br>✅ Live Active Recording Banner (Pause/Resume, Mic Mute, Snapshot, Discard & Stop)<br>✅ Instant Light/Dark theme toggle & Recent Captures quick-strip<br>✅ Live Local Library item counter<br>✅ Quick toggles: Skip Annotating & Stamp Timestamp/URL | ⚡ One-click access to all 7 capture & 4 recording modes<br>🔄 Real-time sync with active recording status<br>🎨 Clean light-first & dark UI themes<br>⌨️ Inline shortcut badges (`Alt+Shift+V/F/S/R`) | 🔐 100% offline UI (zero remote assets)<br>💾 Preferences persisted locally in `chrome.storage.local`<br>🚫 Zero login, zero cloud banners, zero ads |
| **📸 Page Screenshot Capture Engine**<br>✅ Capture **Visible Part** (`Alt+Shift+V`)<br>✅ Capture **Full Scrolling Page** (`Alt+Shift+F`)<br>✅ Capture **Selected Area** (`Alt+Shift+S`)<br>✅ Capture **Visible Part After Delay** (3s / 5s / 10s)<br>✅ Smart fixed/sticky navbar hiding on full-page scrolls<br>✅ Configurable scroll delay for lazy-loaded pages | 📜 Seamless pixel-accurate full-page stitching on HTML5 Canvas<br>📐 Interactive 8-handle area selector with live `W × H px` readout<br>⚡ Direct **Copy**, **Download**, or **Capture & Edit** from area toolbar<br>⏱️ Visual glassmorphic countdown overlay (`Esc` to cancel) | 🔐 Safe restricted-page detection (`chrome://` guard)<br>📦 High-capacity IndexedDB staging transfer (no 10 MB quota crash)<br>🔄 Automatic scroll & CSS restoration on completion or cancel |
| **🖥️ Desktop, Window & Local Image Capture**<br>✅ Capture **Entire Screen** (multi-monitor support)<br>✅ Capture **Specific Application Window**<br>✅ **Delayed** Screen / App Window capture (3s / 5s / 10s)<br>✅ **Annotate Local Image** (`PNG`, `JPG`, `WebP`, `GIF`, `BMP`)<br>✅ **Paste from Clipboard** (`Ctrl+V` or one-click paste)<br>✅ Drag-and-drop local image onto editor stage | 🖥️ Works outside Chrome on any desktop app or OS window<br>📂 Opens existing local images directly into full Annotation Studio<br>📋 Instant clipboard-to-editor workflow | 🔐 Native browser permission prompt per desktop capture<br>🛑 Immediate track cleanup after frame capture<br>🏠 Images never leave the local device |
| **🖍️ Screenshot Annotation & Editing Studio**<br>✅ **Select / Move / Resize / Duplicate (`Ctrl+D`) / Delete**<br>✅ **Layer Ordering (`↑ Front` / `↓ Back`)**, **Opacity (`20%–100%`)** & **Dashed Lines**<br>✅ **Crop** with aspect presets (`Free`, `16:9`, `4:3`, `1:1`)<br>✅ **Resize** with aspect-ratio lock & % presets (25%–150%)<br>✅ **Rotate 90° CW / CCW** & **Flip Horizontal / Vertical**<br>✅ **Beautify Frame** (6 gradient presets, padding, rounded corners, macOS window chrome)<br>✅ **Timestamp & Page URL Banner** toggle<br>✅ **Pen**, **Highlighter**, **Line**, **Arrow**, **Double Arrow**<br>✅ **Rectangle**, **Rounded Rect**, **Circle/Ellipse** (outline & fill)<br>✅ **Text** (with/without BG box, 4 fonts, 14–60px, Bold)<br>✅ **Speech Callout Bubble** & **Numbered Step Counter (`1, 2, 3…`)**<br>✅ **Blur / Pixelate (Mosaic) / Solid Blackout Redact**<br>✅ **Spotlight** (dims outside focus area), **Magnifier Loupe (`Z`, 2×/3×/4×)** & **Eyedropper (`I`)**<br>✅ **16 Stickers/Icons** & **Insert Local Image Stamp** | 🎨 All Free & Pro-class annotation tools 100% unlocked<br>↩️ Unlimited **Undo (`Ctrl+Z`)** & **Redo (`Ctrl+Y`)**<br>🔍 Zoom In / Out / Fit (`+`, `-`, `0`, `Ctrl+Scroll`) + Arrow-key nudging (`1px` / `Shift+10px`)<br>✏️ Double-click existing text or callouts to re-edit anytime<br>🧹 True pixelation, Gaussian blur & blackout for sensitive data | 🔐 Non-destructive vector layers until export/bake<br>🧼 Clean export renderer strips selection handles & crop guides<br>🚫 Zero watermarks on any exported image |
| **📤 Local Export, PDF & Print Suite**<br>✅ Download **PNG** (lossless)<br>✅ Download **JPG** (configurable quality 60%–100%, white-flattened)<br>✅ Download **WebP** (modern compressed)<br>✅ Download **PDF** (pure client-side PDF 1.4 generator)<br>✅ **Auto Multi-Page A4 PDF** splitting for long full-page captures<br>✅ **Copy Image to Clipboard** (PNG Blob)<br>✅ **Print** with clean print stylesheet (hides toolbars) | 📄 Zero-dependency valid PDF 1.4 binary generation offline<br>🏷️ Custom filename templates (`{date}`, `{time}`, `{title}`, `{domain}`)<br>⚡ Optional Auto-Download, Skip Annotating & Auto-Copy | 🔐 100% client-side encoding (no server conversion)<br>✅ Validated multi-page PDF structure<br>💾 Direct save to user's Downloads folder |
| **🎥 Local Screen & Camera Recorder Studio**<br>✅ 4 Modes: **Desktop/Window**, **Browser Tab** (**This Tab Only** or **Tab + Dialogs & Opened Tabs**), **Custom Area**, **Camera Only**<br>✅ Hybrid MV3 Engine: Offscreen zero-tab (`offscreen/`) + full-tab `desktopCapture`/`getDisplayMedia` (`recorder/`) with zero-copy track pass-through & Web Worker compositor (`timer_worker.js`)<br>✅ Resolutions: **720p HD**, **1080p Full HD**, **4K Ultra HD** (all free)<br>✅ Frame Rates: **30 FPS** & **60 FPS**<br>✅ Formats: **WebM (VP9/VP8)** & **MP4 (H.264 when supported)**<br>✅ **Microphone + System/Tab Audio** mixing (`AudioContext`) + tab audio speaker passthrough<br>✅ **Webcam Picture-in-Picture (PiP)** (Circle or Rounded, 4 corners, Small/Medium/Large, mirrored)<br>✅ Real-time **Audio Input VU Level Meter** & file size counter<br>✅ **Pause / Resume**, **Mute Mic**, **Discard**, **Take Snapshot** | ♾️ **Unlimited recording duration** (no 5-minute cap)<br>🎙️ Synchronized dual-source audio mixing with noise suppression<br>📸 Grab still PNG snapshots mid-recording without stopping<br>🔴 Automatic `REC` / `II` toolbar badge sync | 🔐 Native `getDisplayMedia`, `desktopCapture` & `tabCapture` consent<br>🛑 Automatic stream cleanup if browser "Stop sharing" is clicked<br>🏠 Video chunks stay strictly in local memory & IndexedDB |
| **✍️ Live On-Screen Recording Annotation Toolbar**<br>✅ Draggable, **Collapsible / Expandable (`▾` / `▸`)** floating HUD synced across active tabs<br>✅ **Cursor**, **Pen**, **Highlighter**, **Arrow**, **Rectangle**, **Laser Pointer**<br>✅ Live **Color Picker**, **Undo** & **Clear Drawings** buttons<br>✅ **Click Highlight Ripple** (animated ring on every click)<br>✅ Remote **Snap**, **Mute Mic**, **Pause / Resume**, **Discard** & **Stop Recording** buttons | 🎯 Draw live callouts & laser-point while recording tutorials or bug demos<br>🤏 Collapse to a compact timer pill or drag anywhere on screen<br>🔴 Visual click ripples make cursor actions easy to follow<br>⚡ Zero-lag transparent overlay canvas | 🔐 Cleanly removed from all tabs immediately when recording stops<br>🛡️ Idempotent injection guard prevents duplicate overlays |
| **🎬 Local Video Editor, Trimmer & GIF Exporter (`video_editor/` + `lib/gif_export.js`)**<br>✅ Built-in HTML5 video player with **0.5x–2.0x Playback Speed** & **`Space`** Play/Pause<br>✅ Interactive clickable **Timeline Scrub Bar** + **Set In (`I`) / Set Out (`O`)** + **Step ±0.5s (`←`/`→`)** + **Preview Trim**<br>✅ **Caption / Watermark Text Overlay** (Top or Bottom center) & **Running Timestamp Overlay**<br>✅ **Mute Audio in Export** toggle<br>✅ **100% Local Trim & Overlay Export** (**WebM** / **MP4** / **Animated GIF89a** with configurable FPS & width)<br>✅ **Grab Frame** (extracts current frame into Screenshot Editor)<br>✅ Rename, Download Original, or Delete | ✂️ Trim & bake overlays offline via Canvas + `MediaRecorder`<br>🎞️ Pure client-side GIF89a encoder (`gif_export.js`)<br>💾 Trimmed clips & GIFs auto-saved to My Local Library & downloaded<br>🖼️ Seamless Video → Screenshot Annotation handoff | 🔐 Zero server-side video processing or upload wait<br>🏠 All video & GIF blobs read & written locally via IndexedDB |
| **🗂️ My Local Library (IndexedDB Gallery)**<br>✅ Replaces cloud accounts with 100% on-device gallery<br>✅ Filter Tabs: **All**, **Screenshots**, **Videos**, **★ Starred**<br>✅ **Custom Tags & Tag Filter Strip** + **Quick Lightbox Preview**<br>✅ **Batch Multi-Select** (Select All, Clear, Batch Download, Batch Delete)<br>✅ Instant **Search** (title/URL/tags) & **Sort** (Newest, Oldest, Name, Size)<br>✅ Live **Storage Usage Meter** (item counts + total MB/KB)<br>✅ Card actions: **Edit**, **Save/Download**, **Tags**, **Rename**, **Star**, **Delete**<br>✅ **Import Local Image / Video** (auto-generates video thumbnails) & **Clear All** | 🖼️ Automatic thumbnail generation for fast gallery browsing<br>🏷️ Tag-based organization & full-screen lightbox preview<br>⭐ Favorite/star important captures for instant retrieval<br>🔄 Re-open any saved screenshot, GIF, or video anytime | 🔐 Uses `unlimitedStorage` IndexedDB (`YasinScreenshotLocalDB`)<br>🧹 Full user ownership to delete single items, batch delete, or wipe all data |
| **⚙️ Settings, Shortcuts & JSON Backup**<br>✅ Default Popup Tab, Theme (`Light`/`Dark`/`System`), Context Menus, Beautify Defaults<br>✅ Image Format, JPG/WebP Quality, PDF Layout, Auto-Download, Skip Annotating, Auto-Copy<br>✅ Delayed Countdown, Hide Fixed Headers, Full-Page Scroll Delay<br>✅ Custom **Date/Time Format** & **Filename Template** with live preview<br>✅ Complete **Recorder Defaults** (Default Mode, Tab Scope, Resolution, FPS, Format, Countdown, Mic, System Audio, Embed Webcam, Webcam Shape/Size/Corner/Mirror, Live Toolbar)<br>✅ **Keyboard Shortcuts** panel + `chrome://extensions/shortcuts` button<br>✅ **Export / Import Settings JSON** & **Reset Defaults** | 🎛️ Every workflow tailored to user speed & preference<br>📋 Live filename preview prevents naming mistakes<br>📦 Portable JSON backup for migrating settings across machines | 🔐 Stored exclusively in `chrome.storage.local`<br>✅ Safe JSON validation on settings import |
| **🖱️ Context Menus & Keyboard Shortcuts**<br>✅ Right-click menu: Visible, Full Page, Area, Delay, Record, Library<br>✅ Global Chrome Commands: `Alt+Shift+V`, `Alt+Shift+F`, `Alt+Shift+S`, `Alt+Shift+R`<br>✅ Editor Hotkeys: `V`, `C`, `P`, `H`, `A`, `L`, `R`, `O`, `T`, `N`, `B`, `Ctrl+Z/Y/D/V`, `Del`, `Esc` | ⚡ Zero-mouse power-user capture & annotation speed<br>🔧 Context menu dynamically toggles on/off from Settings | 🔐 Standard MV3 `chrome.commands` & `chrome.contextMenus` APIs |

---

### 🏆 System Highlights

| 🌟 Category | 🎯 Key Achievements |
|------------|-------------------|
| **🔐 100% Privacy & Local-First** | Zero external network requests, zero CDNs, zero cloud uploads, zero accounts, and zero telemetry—every byte stays on the user's device |
| **💸 100% Free & Unlocked** | 4K 60 FPS recording, unlimited duration, zero watermarks, callouts, stickers, image stamps, blur/redact, spotlight, and PDF export all completely free |
| **⚡ Modern Manifest V3 Architecture** | Clean ES modules, strict MV3 CSP compliance (zero inline handlers or `eval`), IndexedDB staging for large full-page captures & videos |
| **🎨 Complete Dual-Suite UX** | Unified light-first & dark-mode interface spanning Popup, In-Page Overlays, Annotation Studio, Recorder Studio, Video Editor, Local Library, and Settings |
| **✅ Verified Reliability** | Automated static & structural verification across all 14 JS modules, 7 HTML pages (CSP/DOM ID/offline audit), message contract audit, `manifest.json` integrity, and GitHub Actions automated release packaging (`yasin-screenshot-extension.zip`) |

---

## 📸 Visual Showcase

### Dual-Tab Popup (`Record` Tab & Tab Capture Scope)
![Yasin Screenshot Popup](docs/screenshots/popup-record.jpg)

### Screenshot Annotation & Beautify Studio
![Yasin Screenshot Annotation Studio](docs/screenshots/annotation-studio.jpg)

### Live Floating Recording HUD (Draggable & Collapsible)
![Yasin Screenshot Floating Recording HUD](docs/screenshots/recording-hud.jpg)

### Local Video Editor, Trimmer & Animated GIF Exporter
![Yasin Screenshot Video Editor](docs/screenshots/video-editor.jpg)

### My Local Library (IndexedDB Gallery, Tags & Batch Actions)
![Yasin Screenshot Local Library](docs/screenshots/local-library.jpg)

---

### 🙏 Inspiration & Credits

- **Original Inspiration**: **[Awesome Screen Recorder & Screenshot](https://chromewebstore.google.com/detail/awesome-screen-recorder-s/nlipoenfbbikpbjkfpfillcgkoblgpmj?hl=en)**
- **Original Author / Publisher**: **Diigo Inc.** ([Awesome Screenshot](https://www.google.com/search?q=https%3A%2F%2Fwww.awesomescreenshot.com%2F))

---

### 👨‍💻 Created By

&lt;div align=&quot;center&quot;&gt;

**Yasin Ullah** – Bannu Software Solutions  
📱 WhatsApp: 0336-1593533

*Building privacy-first, local-ready software and browser tools*

**Copyright © 2026 Yasin Ullah (Bannu Software Solutions). All Rights Reserved.**  
Unauthorized copying, modification, reuse, or redistribution without prior written permission and attribution to **Yasin Ullah** is strictly prohibited. See [LICENSE](LICENSE).

&lt;/div&gt;
