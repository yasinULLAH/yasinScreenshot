const fs = require('fs');
const { execFileSync } = require('child_process');

const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const version = manifest.version || '2.1.0';
const tag = process.env.RELEASE_TAG || `v${version}`;
const zipSize = process.env.ZIP_SIZE || '';
const sha256 = process.env.ZIP_SHA256 || '';

let prevTag = '';
try {
  prevTag = execFileSync('git', ['describe', '--tags', '--abbrev=0', `${tag}^`], {
    stdio: ['ignore', 'pipe', 'ignore']
  })
    .toString()
    .trim();
} catch {}

let changelog = '';
try {
  const args = prevTag
    ? ['log', `${prevTag}..HEAD`, '--pretty=format:- %s (`%h`)', '--no-merges', '--grep=^chore(release):', '--invert-grep']
    : ['log', '-n', '15', '--pretty=format:- %s (`%h`)', '--no-merges', '--grep=^chore(release):', '--invert-grep'];
  changelog = execFileSync('git', args, { encoding: 'utf8' }).trim();
} catch {}

if (!changelog) {
  changelog = `- Release v${version}`;
}

const notes = `## Yasin Screenshot v${version}

> **100% Free & Local Manifest V3 Chrome Extension** — Screen Recorder, Full-Page Screenshot Capture, Annotation Studio, Video Trimmer & Animated GIF Exporter, and On-Device Library. Zero cloud uploads, zero accounts, zero watermarks, and unlimited recording length.

---

### What's Included in This Release
${changelog}

---

### Key Features
- **Screen & Camera Recording (4 Modes):** Desktop / App Window, This Tab (with **This Tab Only** or **Tab + Dialogs & Opened Tabs** scope), Custom Area, and Camera Only — up to 4K 60 FPS in WebM or MP4, with Microphone + System/Tab Audio mixing (plus automatic video-only fallback) and Webcam PiP.
- **Floating Recording HUD:** Draggable, collapsible/expandable control bar with live timer (accurately frozen on pause), Pause/Resume, Mic Mute, Snapshot, Click Ripples, and live on-screen drawing tools (Pen, Highlighter, Arrow, Rectangle, Laser Pointer).
- **7 Screenshot Capture Modes + Long Area Selection:** Visible Part, Full Scrolling Page (clean Shadow DOM/extension overlay, scrollbar, & floating widget hiding + SPA inner scroll container support), Selected Area with **Long Scrolling Area** auto-scroll (\`↑\`/\`↓\` keys, edge drag, mouse wheel, & toolbar \`▲\`/\`▼\` extend buttons), Delayed Capture, Entire Screen & App Window, Local Image Import, and Clipboard Paste.
- **Annotation & Beautify Studio:** Select/Move/Resize, Crop, Resize, Rotate/Flip, 6 Gradient Beautify Frames, Timestamp/URL Banner, Pen, Highlighter, Shapes, Arrows, Text, Callout Bubbles, Numbered Steps, Blur/Pixelate/Blackout, Spotlight, Magnifier Loupe, Eyedropper, Stickers, Image Stamp, Export Quality Presets (\`Low\`–\`Highest\`), Undo/Redo, and export to PNG, JPG, WebP, Print, Clipboard, or client-side PDF 1.4.
- **Local Video Editor & GIF Exporter:** Timeline trimmer, playback speed, text/timestamp overlays, frame extractor, auto-download on completion, and pure client-side GIF89a export.
- **My Local Library & Save Location Manager:** On-device IndexedDB gallery (\`YasinScreenshotLocalDB\` v2) with search, filters, tags, stars, lightbox preview, batch download/delete, Chrome Downloads subfolder or Custom PC Folder (\`showDirectoryPicker\`), folder organization, and Saved Local Files explorer.

---

### How to Install (\`yasin-screenshot-extension.zip\`)
1. Download **\`yasin-screenshot-extension.zip\`** from the **Assets** section below.
2. Extract the ZIP file to a permanent folder on your computer (for example: \`C:\\Extensions\\yasin-screenshot\\\`).
   - Make sure \`manifest.json\` is directly inside that extracted folder, and keep the folder on disk after loading.
3. Open **Google Chrome** (or **Microsoft Edge**, **Brave**, or **Opera**) and navigate to:
   - Chrome: \`chrome://extensions\`
   - Edge: \`edge://extensions\`
   - Brave: \`brave://extensions\`
4. Turn on **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the extracted folder containing \`manifest.json\`.
6. Click the Extensions puzzle icon in the browser toolbar and **Pin** **Yasin Screenshot** for one-click access.

---

### Default Keyboard Shortcuts
| Action | Shortcut |
| --- | --- |
| Capture Visible Part | \`Alt + Shift + V\` |
| Capture Full Scrolling Page | \`Alt + Shift + F\` |
| Capture Selected Area | \`Alt + Shift + S\` |
| Start Screen Recording | \`Alt + Shift + R\` |

---

### Package Verification
- **Asset:** \`yasin-screenshot-extension.zip\`${zipSize ? ` (${zipSize})` : ''}
- **SHA-256:** \`${sha256}\`

---

### Copyright & License
Copyright (c) 2026 **Yasin Ullah (Bannu Software Solutions)**. All Rights Reserved.  
Copying, modification, reuse, or redistribution is strictly prohibited without prior written permission and explicit attribution to the original author (**Yasin Ullah**). See \`LICENSE\` for full terms.
`;

fs.writeFileSync('release_notes.md', notes, 'utf8');
