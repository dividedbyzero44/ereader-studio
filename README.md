# Ereader Studio — PDF & CBZ to EPUB / XTC / XTCH Comic Converter

> **[https://dividedbyzero44.github.io/ereader-studio/](https://dividedbyzero44.github.io/ereader-studio/)**

An all-in-one, 100% client-side web studio for converting **PDF** and **CBZ** manga, comics, and documents into **Fixed-Layout `.epub`**, **1-bit `.xtc`**, and **2-bit 4-level grayscale `.xtch`** files—built with **target-device-first** hardware presets for **Metalio E-Ink 4 Plus** (`ED047TC2_1216`), Xteink X3/X4, Boox Palma, Kindle, and Kobo readers.

Everything runs directly inside your browser (PDF.js + JSZip + HTML5 Canvas)—no files are uploaded to any server.

---

## Metalio E-Ink 4 Plus Hardware Alignment

Selecting **Target Device** is Step 1 in the studio. Every converted page is fitted 1:1 to your device's exact panel pixels so the e-reader never wastes CPU or blurs artwork rescaling on-device:

| Spec | Metalio E-Ink 4 Plus |
| :--- | :--- |
| **Panel** | `ED047TC2_1216`, ~4.7" E-Ink (EPDiy parallel 8-bit, TPS65185 PMIC) |
| **Native / UI Resolution** | `1216 × 684` native / `684 × 1216` UI portrait (~297 PPI) |
| **MCU & Storage** | ESP32-S31, 16 MB Flash + Octal PSRAM @ 200 MHz + microSD |
| **Recommended Format** | `.xtch` (2-bit 4-level grayscale) or Fixed-Layout `.epub` |

---

## Features

- **Target Device Selector First**:
  - Presets for **Metalio E-Ink 4 Plus** (`684×1216`), **Xteink X4** (`480×800`), **Xteink X3** (`528×792`), **Boox Palma** (`824×1648`), **Kindle Paperwhite** (`1236×1648`), **Kobo Clara / Libra** (`1072×1448`), plus **Custom Display** dimensions.
- **Input & Output Formats**:
  - **Inputs**: `.pdf`, `.cbz` / `.zip` comic archives, and `.xtc` / `.xtch` containers (supports multi-file batch queue & metadata editing).
  - **Lossless XTC / XTCH → EPUB**: Upload any `.xtc` or `.xtch` file and convert it directly to Fixed-Layout `.epub` with **100% identical pixel quality** (lossless PNG pages at native resolution, no re-dithering or scaling)—or uncheck **Preserve Original XTC Pixels** to re-fit it for another e-reader screen.
  - **Outputs**:
    - `.xtch` — 2-bit 4-level grayscale Xteink/CrossPoint container (`XTH` column-major bit planes).
    - `.xtc` — 1-bit monochrome container (`XTG` row-major bitmap).
    - `.epub` — Fixed-Layout EPUB 3 (`pre-paginated`) with exact device viewport dimensions and RTL/LTR spine direction.
- **Orientation & Rotation**:
  - **Portrait** (`684×1216`) and **Landscape** (`1216×684`) reading modes.
  - **Flip Landscape Clockwise (`90° CW`)** or **Counter-Clockwise (`90° CCW`)** so wide landscape slices map cleanly into the `684×1216` portrait framebuffer, or **Native Landscape** (`1216×684`).
  - **Keep Cover Portrait** toggle so your cover stays unsplit and upright.
  - **Reading Direction**: **Manga RTL** (Right-to-Left) or **Western LTR** (Left-to-Right).
- **Page Splitting**:
  - **No Split**, **Split in Half**, and **Overlapping Thirds** with adjustable overlap percentage (`0%–30%`) so dialogue bubbles never get cut in half.
  - **Split Wide Pages**: Automatically detects 2-page spreads and splits them in your chosen reading direction (with optional full-spread overview page).
- **Image Enhancement & Dithering**:
  - **5 Dithering Algorithms**: `Atkinson`, `Floyd-Steinberg`, `Sierra Lite`, `Ordered (Bayer 4×4)`, and `None` (hard threshold).
  - **Tone & Geometry Controls**: Contrast, Gamma, Brightness, Line Sharpen (Unsharp Mask), Auto White-Margin Crop with sensitivity slider, and Invert (Dark Mode).
- **Interactive Page Overview (Portrait & Landscape)**:
  - Toggle the entire grid between **Portrait View** and **Landscape View**.
  - Live dashed split-zone overlay lines + numbered slice badges (`1`, `2`, `3`) on every thumbnail.
  - Include/exclude individual pages or by page range (`1-10, 15`), rotate individual pages `+90°`, set custom cover page, and drag-and-drop reorder.
- **Before / After Inspector & Live Progress Preview**:
  - Draggable split-slider comparing Original vs E-Ink processed output at exact device resolution (`1:1 Pixel` or `Fit Frame`, with optional device bezel).
  - Optional **Live Progress Preview** canvas during batch conversion showing each page/slice as it is encoded.
- **Wallpaper Converter Tab**:
  - **Device Presets & Custom Screen Size**: Fits wallpapers 1:1 to Metalio E-Ink 4 Plus (`684×1216`) and other e-readers, with Portrait/Landscape toggle.
  - **File Type & Framing**: Export as **`.bmp`** (24-bit Standard, 8-bit Grayscale, or 1-bit Mono) or **`.png`**; **Fit**, **Fill**, or **Stretch** modes; custom **Background Colour**; interactive drag-to-pan, scroll-to-zoom, edge **Crop**, and **Turn Left / Right** (`±90°`), plus **Apply Framing to All** for multi-image batch conversion (single download or `.zip` bundle with optional filename prefix).
  - **Advanced Controls**: **Screen** (Size & Grayscale/Colour), **Align** (3×3 anchor grid inside Image settings), **Tone** (**Keep Original Tone** toggle + Contrast/Brightness/Gamma, 1/2/4/8-bit **Depth**, **Dithering**, **Invert**), **E-Ink Simulation** (preview-only warm paper & matte ink), optional **Sleep-Screen Text Overlay**, and instant live preview after every setting change.

---

## Recommended Settings for Comic / Manga on Metalio E-Ink 4 Plus

- **Portrait Manga**:
  - Target Device: `Metalio E-Ink 4 Plus (684×1216)`
  - Format: `.XTCH (2-bit 4-level grayscale)`
  - Orientation: `Portrait` · `Split Wide Pages: ON` (`Manga RTL`) · `Split Mode: No Split`
  - Image: `Atkinson` dithering · `Contrast: +12` · `Sharpen: 15%` · `Auto Crop: ON`
- **Landscape High-Detail Manga (larger text on 4.7" screen)**:
  - Orientation: `Landscape` · `Flip Landscape Clockwise (90° CW → 684×1216)`
  - `Keep Cover Portrait: ON`
  - `Split Mode: Split Half` or `Overlapping Thirds` with `12%–15%` overlap

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run unit tests (XTC/XTH binary packing, dithering, page splitting, EPUB)
npm test -- --run

# Production build (outputs to dist/)
npm run build

# Build and publish dist/ to the gh-pages branch
npm run deploy
```

---

## GitHub Pages Deployment

The live web app is published directly from the `gh-pages` branch at **[https://dividedbyzero44.github.io/ereader-studio/](https://dividedbyzero44.github.io/ereader-studio/)**.

To redeploy after making changes:
```bash
npm run deploy
```

*(Optional)* If you prefer automated builds via GitHub Actions on push to `main`, a workflow template is also included in [`docs/deploy.yml`](docs/deploy.yml) — copy it to `.github/workflows/deploy.yml` and set **Settings → Pages → Source: GitHub Actions**.
