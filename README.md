# Ereader Studio — E-Ink File Converter & Wallpaper Tool

> **[https://dividedbyzero44.github.io/ereader-studio/](https://dividedbyzero44.github.io/ereader-studio/)**

A browser-based studio for preparing **comics, documents, and wallpapers** for E-Ink e-readers—featuring **File Converter** (`PDF`, `CBZ`, `EPUB`, `XTC` ↔ `EPUB`, `.xtc`, `.xtch`) and **Wallpaper Tool** (`BMP` / `PNG` with framing, dithering, and live e-ink simulation), with **Light / Dark theme** and **100% client-side processing** so your files never leave your device.

---

## Supported Target Devices

Every converted file and wallpaper is scaled and formatted 1:1 to the exact panel pixels of your reader:

| Device | Resolution (Portrait / Landscape) | Screen | Notes |
| :--- | :--- | :--- | :--- |
| **Metalio E-Ink 4 Plus** *(Default)* | `684 × 1216` / `1216 × 684` | 4.7" (297 PPI) | `ED047TC2_1216`, EPDiy 8-bit, ESP32-S31 |
| **Xteink X4** | `480 × 800` / `800 × 480` | 4.26" (220 PPI) | CrossPoint / Xteink native |
| **Xteink X3** | `528 × 792` / `792 × 528` | 4.26" (224 PPI) | CrossPoint / Xteink native |
| **Boox Palma / Palma 2** | `824 × 1648` / `1648 × 824` | 6.13" (300 PPI) | Fixed-Layout EPUB & Wallpaper |
| **Kindle Paperwhite** | `1236 × 1648` / `1648 × 1236` | 6.8"–7" (300 PPI) | Fixed-Layout EPUB & Wallpaper |
| **Kobo Clara / Libra** | `1072 × 1448` / `1448 × 1072` | 6.0" (300 PPI) | Fixed-Layout EPUB & Wallpaper |
| **Custom Display** | Any `Width × Height` | Custom PPI | User-defined panel dimensions |

---

## 1. File Converter (`PDF`, `CBZ`, `ZIP`, `PNG/JPG`, `EPUB`, `XTC` ↔ `EPUB`, `.xtc`, `.xtch`)

- **Formats**:
  - **Raw `.zip` (of PNGs) & Multi-PNG → Device-Optimized Comic `.epub`**: Drop a raw `.zip` archive of PNGs (or select multiple raw PNG/JPG files directly) and convert into a KCC-compatible Fixed-Layout Comic `.epub` fitted 1:1 to your target e-reader. Subfolders inside `.zip`/`.cbz` archives are automatically detected as clickable Table of Contents chapters!
  - **Comic EPUB Profiles**: Pick per book between **E-Ink 16-Gray** (compact 4-bit true-grayscale PNG), **Crisp 4-Gray** (2-bit), **1-bit B&W**, or **Full Color**—reducing file size and speeding up page turns on ESP32 / Metalio E-Ink 4 Plus.
  - **PDF & CBZ → `.xtch` / `.xtc` / `.epub`**: Converts comic archives and PDFs into **2-bit 4-level grayscale `.xtch`** (`XTH` bit planes), **1-bit monochrome `.xtc`** (`XTG` bitmaps), or **Fixed-Layout EPUB 3**.
  - **EPUB → EPUB Editing**: Open existing `.epub` files to edit **Comic EPUBs** (crop, split, rotate, resize to device, reorder/exclude pages, edit metadata, toggle profile) or **Reflowable Text EPUBs** (edit Title/Author/Publisher/Language, RTL/LTR reading direction, and reorder or exclude chapters while preserving text & formatting), or convert Comic EPUBs directly to `.xtc`/`.xtch`.
  - **Lossless `.xtc` / `.xtch` → `.epub`**: Extracts every page from an existing `.xtc` or `.xtch` container directly as **lossless PNGs** at native resolution with identical pixel quality (or uncheck *Preserve Original XTC Pixels* to re-fit for another screen).
- **Orientation & Rotation**:
  - **Portrait** or **Landscape** reading mode.
  - **Flip Landscape Clockwise (`90° CW`)**, Counter-Clockwise (`90° CCW`), or **Native Landscape** so landscape slices fit portrait e-reader framebuffers cleanly.
  - **Keep Cover Portrait** toggle and **Manga RTL / Western LTR** reading direction.
- **Page Splitting**:
  - **No Split**, **Split in Half**, and **Overlapping Thirds** (`0%–30%` overlap so speech bubbles aren't cut).
  - **Split Wide Pages** auto-detects 2-page spreads and orders them by reading direction.
  - **Webtoon / Long-Strip Mode** automatically slices extra-tall PNG strips into clean device-height comic pages.
- **Image Enhancement & Dithering**:
  - **5 Dithering Algorithms**: `Atkinson`, `Floyd-Steinberg`, `Sierra Lite`, `Ordered (Bayer 4×4)`, and `None`.
  - **Auto-Levels** (cleans off-white scanned paper & deepens blacks), **Contrast**, **Gamma**, **Brightness**, **Line Sharpen (Unsharp Mask)**, **Auto White-Margin Crop**, and **Invert (Dark Mode)**.
- **Interactive Workspace**:
  - **Page Overview**: Toggle **Portrait View / Landscape View**, inspect live dashed split lines & slice numbers, filter by range (`1-10, 15`), rotate `+90°`, set cover, and drag-and-drop reorder.
  - **Before / After Inspector**: Interactive split-slider comparing Original vs E-Ink output (`Fit Frame` / `1:1 Pixel` + optional device bezel).
  - **Batch Queue & Live Progress Preview**: Convert multiple files at once with real-time frame preview and single or `.zip` bundle download.

---

## 2. Wallpaper Tool (`BMP` / `PNG`)

- **Device Fit & Export**: Choose your target e-reader and export crisp **`.bmp`** (`24-bit Standard`, `8-bit Grayscale`, or `1-bit Mono`) or **`.png`** wallpapers.
- **Framing & Multi-Image Batch**:
  - **Fit**, **Fill**, or **Stretch** modes with quick swatches + custom **Background Colour** picker.
  - Per-image **Crop** (`Top / Bottom / Left / Right %`), **Turn Left / Right (`±90°`)**, **Zoom** slider, interactive **drag-to-pan** & **scroll-to-zoom** on the live preview, and **Apply Framing to All** for batch workflows.
  - Upload one or many pictures at once and download individually or as a `.zip` bundle with an optional filename prefix (e.g. `wallpaper_01.bmp`).
- **Advanced Settings**:
  - **Screen**: Custom `Width × Height`, Portrait/Landscape swap, and **Grayscale / Colour** mode.
  - **Align** *(inside Image settings)*: 3×3 anchor grid (`↖ ↑ ↗ / ← • → / ↙ ↓ ↘`).
  - **Tone**: **Keep Original Tone** toggle (preserves original exposure while keeping **Depth** `1/2/4/8-bit`, **Dithering**, **Invert**, and **Grayscale/Colour** active), plus **Contrast**, **Brightness**, and **Gamma** sliders when disabled.
  - **E-Ink Simulation & Overlay**: Preview-only matte e-paper simulation (never alters exported pixels), **Device Bezel** toggle, and optional **Sleep-Screen Text Overlay**.
- **Instant Live Preview**: Re-renders automatically after every setting or framing change (`Fit View` or `1:1 Pixel`).

---

## Recommended File Converter Settings for Metalio E-Ink 4 Plus

- **Portrait Manga**: `.XTCH (2-bit 4-level grayscale)` · `Portrait` · `Split Wide Pages: ON (Manga RTL)` · `Atkinson` dithering · `Contrast +12` · `Sharpen 15%` · `Auto Crop: ON`
- **Landscape High-Detail Manga**: `Landscape` · `Flip Landscape Clockwise (90° CW → 684×1216)` · `Keep Cover Portrait: ON` · `Split Half` or `Overlapping Thirds` (`12%–15%` overlap)

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run unit tests
npm test -- --run

# Production build (outputs to dist/)
npm run build

# Build and publish dist/ to the gh-pages branch
npm run deploy
```

---

## GitHub Pages Deployment

The live web app is published from the `gh-pages` branch at **[https://dividedbyzero44.github.io/ereader-studio/](https://dividedbyzero44.github.io/ereader-studio/)**.

To redeploy after making changes:
```bash
npm run deploy
```

*(Optional)* If you prefer automated builds via GitHub Actions on push to `main`, a workflow template is included in [`docs/deploy.yml`](docs/deploy.yml) — copy it to `.github/workflows/deploy.yml` and set **Settings → Pages → Source: GitHub Actions**.
