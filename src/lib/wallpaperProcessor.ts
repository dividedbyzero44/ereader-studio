import type {
  AlignHorizontal,
  AlignVertical,
  ScreenColorMode,
  ToneDepth,
  WallpaperFit,
  WallpaperSettings,
  WallpaperTransform,
} from '../types/wallpaper';
import type { DitheringAlgorithm } from '../types/converter';
import { encodeBmp } from './bmpEncoder';
import { applyDithering, applyToneAdjustments, rgbaToGrayFloat } from './imageProcessing';

export interface DrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Pure geometry helper computing draw coordinates for Fit, Fill, Stretch, Align, Zoom & Pan.
 */
export function computeWallpaperDrawRect(
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  fit: WallpaperFit,
  alignH: AlignHorizontal,
  alignV: AlignVertical,
  zoom = 1,
  panX = 0,
  panY = 0
): DrawRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeZoom = Math.max(0.1, zoom);

  let dw = targetW;
  let dh = targetH;

  if (fit === 'stretch') {
    dw = targetW * safeZoom;
    dh = targetH * safeZoom;
  } else {
    const scale =
      fit === 'fill'
        ? Math.max(targetW / safeSrcW, targetH / safeSrcH)
        : Math.min(targetW / safeSrcW, targetH / safeSrcH);
    dw = safeSrcW * scale * safeZoom;
    dh = safeSrcH * scale * safeZoom;
  }

  let dx = 0;
  if (alignH === 'center') dx = (targetW - dw) / 2;
  else if (alignH === 'right') dx = targetW - dw;

  let dy = 0;
  if (alignV === 'center') dy = (targetH - dh) / 2;
  else if (alignV === 'bottom') dy = targetH - dh;

  return {
    dx: dx + panX,
    dy: dy + panY,
    dw,
    dh,
  };
}

function depthToLevels(depth: ToneDepth): 2 | 4 | 16 | 256 {
  switch (depth) {
    case 1:
      return 2;
    case 2:
      return 4;
    case 4:
      return 16;
    case 8:
    default:
      return 256;
  }
}

/**
 * Pure pixel tone + dithering processor for Wallpaper Converter.
 * When `keepOriginalTone` is true, brightness/contrast/gamma are skipped,
 * while depth, dithering, invert, and grayscale/color remain fully active.
 */
export function processWallpaperPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    screenColor: ScreenColorMode;
    keepOriginalTone: boolean;
    brightness: number;
    contrast: number;
    gamma: number;
    depth: ToneDepth;
    dithering: DitheringAlgorithm;
    invert: boolean;
  }
): Uint8ClampedArray {
  const levels = depthToLevels(options.depth);
  const pixelCount = width * height;
  const out = new Uint8ClampedArray(pixelCount * 4);

  if (options.screenColor === 'grayscale') {
    const gray = rgbaToGrayFloat(rgba, 'white');
    if (!options.keepOriginalTone || options.invert) {
      applyToneAdjustments(gray, {
        brightness: options.keepOriginalTone ? 0 : options.brightness,
        contrast: options.keepOriginalTone ? 0 : options.contrast,
        gamma: options.keepOriginalTone ? 1 : options.gamma,
        invert: options.invert,
      });
    }
    const dithered = applyDithering(gray, width, height, options.dithering, levels);
    for (let i = 0; i < pixelCount; i++) {
      const v = dithered[i];
      const p = i * 4;
      out[p] = v;
      out[p + 1] = v;
      out[p + 2] = v;
      out[p + 3] = 255;
    }
    return out;
  }

  // Colour mode: process R, G, B channels independently
  const rArr = new Float32Array(pixelCount);
  const gArr = new Float32Array(pixelCount);
  const bArr = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    rArr[i] = rgba[p];
    gArr[i] = rgba[p + 1];
    bArr[i] = rgba[p + 2];
  }

  if (!options.keepOriginalTone || options.invert) {
    const toneOpts = {
      brightness: options.keepOriginalTone ? 0 : options.brightness,
      contrast: options.keepOriginalTone ? 0 : options.contrast,
      gamma: options.keepOriginalTone ? 1 : options.gamma,
      invert: options.invert,
    };
    applyToneAdjustments(rArr, toneOpts);
    applyToneAdjustments(gArr, toneOpts);
    applyToneAdjustments(bArr, toneOpts);
  }

  const rOut = applyDithering(rArr, width, height, options.dithering, levels);
  const gOut = applyDithering(gArr, width, height, options.dithering, levels);
  const bOut = applyDithering(bArr, width, height, options.dithering, levels);

  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    out[p] = rOut[i];
    out[p + 1] = gOut[i];
    out[p + 2] = bOut[i];
    out[p + 3] = 255;
  }

  return out;
}

/**
 * Preview-only realistic E-Ink matte paper simulation.
 * Does NOT mutate the input buffer or affect exported files.
 */
export function applyEinkSimulation(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const blackLevel = 32;
  const whiteLevel = 232;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Deterministic micro paper texture in [-3..+3]
      const hash = ((x * 73856093) ^ (y * 19349663)) & 7;
      const grain = hash - 3.5;

      // Map 0..255 into realistic e-paper reflectance with warm paper tint
      const rNorm = rgba[idx] / 255;
      const gNorm = rgba[idx + 1] / 255;
      const bNorm = rgba[idx + 2] / 255;

      const r = blackLevel + rNorm * (whiteLevel - blackLevel) + grain;
      const g = blackLevel + gNorm * (whiteLevel - 3 - blackLevel) + grain;
      const b = blackLevel + bNorm * (whiteLevel - 11 - blackLevel) + grain;

      out[idx] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      out[idx + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      out[idx + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Renders a loaded image + transform + settings onto export & preview canvases.
 */
export function renderWallpaperCanvas(
  img: HTMLImageElement,
  transform: WallpaperTransform,
  settings: WallpaperSettings
): {
  exportCanvas: HTMLCanvasElement;
  previewCanvas: HTMLCanvasElement;
  width: number;
  height: number;
} {
  const targetW = Math.max(64, Math.min(4096, Math.round(settings.screenWidth)));
  const targetH = Math.max(64, Math.min(4096, Math.round(settings.screenHeight)));

  // 1. Rotate source image
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const swap = transform.rotation === 90 || transform.rotation === 270;
  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = swap ? natH : natW;
  rotCanvas.height = swap ? natW : natH;
  const rCtx = rotCanvas.getContext('2d');
  if (rCtx) {
    rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
    rCtx.rotate((transform.rotation * Math.PI) / 180);
    rCtx.drawImage(img, -natW / 2, -natH / 2);
  }

  // 2. Apply percentage crop
  const cropL = Math.max(0, Math.min(45, transform.cropLeft)) / 100;
  const cropR = Math.max(0, Math.min(45, transform.cropRight)) / 100;
  const cropT = Math.max(0, Math.min(45, transform.cropTop)) / 100;
  const cropB = Math.max(0, Math.min(45, transform.cropBottom)) / 100;

  const sx = Math.round(rotCanvas.width * cropL);
  const sy = Math.round(rotCanvas.height * cropT);
  const sw = Math.max(1, Math.round(rotCanvas.width * (1 - cropL - cropR)));
  const sh = Math.max(1, Math.round(rotCanvas.height * (1 - cropT - cropB)));

  // 3. Draw into target screen canvas with Fit + Align + Zoom + Pan + Background
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = targetW;
  exportCanvas.height = targetH;
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas context');

  ctx.fillStyle = settings.backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const rect = computeWallpaperDrawRect(
    sw,
    sh,
    targetW,
    targetH,
    settings.fit,
    settings.alignH,
    settings.alignV,
    transform.zoom,
    transform.panX,
    transform.panY
  );
  ctx.drawImage(rotCanvas, sx, sy, sw, sh, rect.dx, rect.dy, rect.dw, rect.dh);

  // 4. Process tone, depth, dithering, invert & grayscale/color
  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const processed = processWallpaperPixels(imgData.data, targetW, targetH, {
    screenColor: settings.screenColor,
    keepOriginalTone: settings.keepOriginalTone,
    brightness: settings.brightness,
    contrast: settings.contrast,
    gamma: settings.gamma,
    depth: settings.depth,
    dithering: settings.dithering,
    invert: settings.invert,
  });
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(processed), targetW, targetH),
    0,
    0
  );

  // 5. Optional Sleep-Screen Text Overlay (included on export)
  if (settings.overlayEnabled && settings.overlayText.trim()) {
    const fontSize = Math.max(12, Math.min(48, settings.overlayFontSize || 20));
    const barPadY = Math.round(fontSize * 0.65);
    const barH = fontSize + barPadY * 2;
    const barY = settings.overlayPosition === 'top' ? 0 : targetH - barH;

    ctx.fillStyle =
      settings.overlayStyle === 'dark'
        ? 'rgba(18, 18, 16, 0.92)'
        : 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(0, barY, targetW, barH);

    ctx.fillStyle = settings.overlayStyle === 'dark' ? '#FFFFFF' : '#1A1A18';
    ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(settings.overlayText.trim(), targetW / 2, barY + barH / 2, targetW - 32);
  }

  // 6. Build Preview Canvas (either exact exportCanvas or E-Ink simulated)
  if (!settings.einkSimulation) {
    return { exportCanvas, previewCanvas: exportCanvas, width: targetW, height: targetH };
  }

  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = targetW;
  previewCanvas.height = targetH;
  const pCtx = previewCanvas.getContext('2d');
  if (pCtx) {
    const finalRgba = ctx.getImageData(0, 0, targetW, targetH).data;
    const simRgba = applyEinkSimulation(finalRgba, targetW, targetH);
    pCtx.putImageData(
      new ImageData(new Uint8ClampedArray(simRgba), targetW, targetH),
      0,
      0
    );
  }

  return { exportCanvas, previewCanvas, width: targetW, height: targetH };
}

/**
 * Encodes the exported wallpaper canvas into a BMP or PNG Blob.
 */
export async function exportWallpaperBlob(
  exportCanvas: HTMLCanvasElement,
  settings: WallpaperSettings
): Promise<{ blob: Blob; ext: 'bmp' | 'png' }> {
  if (settings.fileType === 'bmp') {
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) throw new Error('Missing canvas context for BMP export');
    const rgba = ctx.getImageData(
      0,
      0,
      exportCanvas.width,
      exportCanvas.height
    ).data;
    const bmpBytes = encodeBmp(
      rgba,
      exportCanvas.width,
      exportCanvas.height,
      settings.bmpEncoding
    );
    return {
      blob: new Blob([new Uint8Array(bmpBytes)], { type: 'image/bmp' }),
      ext: 'bmp',
    };
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    exportCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG export failed'))),
      'image/png'
    );
  });
  return { blob, ext: 'png' };
}
