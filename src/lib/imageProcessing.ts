import type { DitheringAlgorithm } from '../types/converter';

export interface CropBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ToneOptions {
  brightness: number; // -50 .. 50
  contrast: number; // -100 .. 100
  gamma: number; // 0.4 .. 2.5
  invert: boolean;
}

/**
 * 4x4 Bayer matrix normalized to [-0.5, +0.5].
 */
const BAYER_4X4 = [
  [-0.46875, 0.03125, -0.34375, 0.15625],
  [0.28125, -0.21875, 0.40625, -0.09375],
  [-0.28125, 0.21875, -0.40625, 0.09375],
  [0.46875, -0.03125, 0.34375, -0.15625],
];

/**
 * Detects non-blank content bounding box in an RGBA buffer so white/light margins
 * can be cropped tightly for small e-ink screens.
 * Uses corner sampling to also support dark/black outer comic margins automatically.
 */
export function detectCropBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 20,
  padding = 4
): CropBounds {
  if (width <= 0 || height <= 0) {
    return { x: 0, y: 0, width: Math.max(0, width), height: Math.max(0, height) };
  }

  // Sample the 4 corners to infer the dominant background luma (usually near 255 white, or near 0 black)
  const cornerCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let cornerSum = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * 4;
    const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
    cornerSum += luma;
  }
  const bgLuma = cornerSum / 4;
  // Treat near-white (>= 200) or near-black (<= 40) uniform backgrounds; otherwise default to white paper (255)
  const refLuma = bgLuma >= 200 || bgLuma <= 40 ? bgLuma : 255;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const alpha = rgba[idx + 3];
      if (alpha < 10) continue;
      const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      if (Math.abs(luma - refLuma) > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Page is blank/solid: keep full bounds
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width, height };
  }

  const x = Math.max(0, minX - padding);
  const y = Math.max(0, minY - padding);
  const right = Math.min(width, maxX + 1 + padding);
  const bottom = Math.min(height, maxY + 1 + padding);

  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y),
  };
}

/**
 * Converts RGBA pixels into a mutable Float32Array of luminance values [0..255],
 * treating transparent pixels as white (255) or black (0) depending on padColor.
 */
export function rgbaToGrayFloat(
  rgba: Uint8ClampedArray,
  padColor: 'white' | 'black' = 'white'
): Float32Array {
  const pixelCount = rgba.length >>> 2;
  const gray = new Float32Array(pixelCount);
  const bg = padColor === 'black' ? 0 : 255;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3] / 255;
    const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
    gray[i] = luma * a + bg * (1 - a);
  }
  return gray;
}

/**
 * Applies brightness, contrast, gamma, and optional inversion in-place on [0..255] Float32 grayscale.
 */
export function applyToneAdjustments(
  gray: Float32Array,
  options: ToneOptions
): Float32Array {
  const { brightness, contrast, gamma, invert } = options;
  // Map contrast [-100..100] to standard factor formula [-255..255] scaled gently for comic art
  const c = Math.max(-100, Math.min(100, contrast)) * 2.55;
  const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));
  const brightnessOffset = Math.max(-100, Math.min(100, brightness)) * 2.55;
  const invGamma = 1 / Math.max(0.1, gamma);

  for (let i = 0; i < gray.length; i++) {
    let v = gray[i] + brightnessOffset;
    v = contrastFactor * (v - 128) + 128;
    if (v < 0) v = 0;
    else if (v > 255) v = 255;

    if (gamma !== 1) {
      v = Math.pow(v / 255, invGamma) * 255;
    }

    if (invert) {
      v = 255 - v;
    }

    gray[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }

  return gray;
}

/**
 * Applies a fast 3x3 Gaussian unsharp mask to sharpen line art and comic lettering.
 */
export function applyUnsharpMask(
  gray: Float32Array,
  width: number,
  height: number,
  amount: number
): Float32Array {
  if (amount <= 0 || width < 3 || height < 3) return gray;
  const strength = Math.min(200, Math.max(0, amount)) / 100;
  const blurred = new Float32Array(gray.length);

  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < width - 1 ? x + 1 : width - 1;

      const sum =
        gray[ym * width + xm] * 1 +
        gray[ym * width + x] * 2 +
        gray[ym * width + xp] * 1 +
        gray[y * width + xm] * 2 +
        gray[y * width + x] * 4 +
        gray[y * width + xp] * 2 +
        gray[yp * width + xm] * 1 +
        gray[yp * width + x] * 2 +
        gray[yp * width + xp] * 1;

      blurred[y * width + x] = sum / 16;
    }
  }

  for (let i = 0; i < gray.length; i++) {
    const sharpened = gray[i] + strength * (gray[i] - blurred[i]);
    gray[i] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
  }

  return gray;
}

function quantizeValue(val: number, levels: number): number {
  const clamped = val < 0 ? 0 : val > 255 ? 255 : val;
  const step = 255 / (levels - 1);
  return Math.round(clamped / step) * step;
}

/**
 * Applies dithering & quantization onto grayscale buffer, returning a Uint8Array
 * whose values are exact discrete palette shades (e.g., [0, 255] for 2 levels,
 * [0, 85, 170, 255] for 4 levels).
 */
export function applyDithering(
  inputGray: Float32Array,
  width: number,
  height: number,
  algorithm: DitheringAlgorithm,
  levels: 2 | 4 | 16 | 256 = 4
): Uint8Array {
  const out = new Uint8Array(width * height);
  if (levels >= 256 && algorithm === 'none') {
    for (let i = 0; i < out.length; i++) {
      const v = inputGray[i];
      out[i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    }
    return out;
  }

  if (algorithm === 'none') {
    for (let i = 0; i < out.length; i++) {
      out[i] = quantizeValue(inputGray[i], levels);
    }
    return out;
  }

  if (algorithm === 'ordered') {
    const step = 255 / (levels - 1);
    for (let y = 0; y < height; y++) {
      const bayerRow = BAYER_4X4[y & 3];
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const thresholdOffset = bayerRow[x & 3] * step;
        out[rowOff + x] = quantizeValue(inputGray[rowOff + x] + thresholdOffset, levels);
      }
    }
    return out;
  }

  // Error-diffusion algorithms operate on a working copy
  const buf = new Float32Array(inputGray);

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const oldVal = buf[idx];
      const newVal = quantizeValue(oldVal, levels);
      out[idx] = newVal;
      const err = oldVal - newVal;

      if (algorithm === 'floyd-steinberg') {
        if (x + 1 < width) buf[idx + 1] += err * (7 / 16);
        if (y + 1 < height) {
          if (x - 1 >= 0) buf[idx + width - 1] += err * (3 / 16);
          buf[idx + width] += err * (5 / 16);
          if (x + 1 < width) buf[idx + width + 1] += err * (1 / 16);
        }
      } else if (algorithm === 'atkinson') {
        const w = err / 8;
        if (x + 1 < width) buf[idx + 1] += w;
        if (x + 2 < width) buf[idx + 2] += w;
        if (y + 1 < height) {
          if (x - 1 >= 0) buf[idx + width - 1] += w;
          buf[idx + width] += w;
          if (x + 1 < width) buf[idx + width + 1] += w;
        }
        if (y + 2 < height) {
          buf[idx + width * 2] += w;
        }
      } else if (algorithm === 'sierra-lite') {
        if (x + 1 < width) buf[idx + 1] += err * 0.5;
        if (y + 1 < height) {
          if (x - 1 >= 0) buf[idx + width - 1] += err * 0.25;
          buf[idx + width] += err * 0.25;
        }
      }
    }
  }

  return out;
}

/**
 * Converts a quantized grayscale Uint8Array into RGBA pixels for HTML5 Canvas / PNG / JPEG output.
 */
export function grayToRgba(gray: Uint8Array): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(gray.length * 4);
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    const idx = i * 4;
    rgba[idx] = v;
    rgba[idx + 1] = v;
    rgba[idx + 2] = v;
    rgba[idx + 3] = 255;
  }
  return rgba;
}

/**
 * Stretches histogram tails so off-white paper becomes pure white (255) and washed-out blacks deepen to 0.
 */
export function applyAutoLevels(
  gray: Float32Array,
  clipPercent = 1.0
): Float32Array {
  if (gray.length === 0) return gray;

  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(gray[i])));
    hist[v]++;
  }

  const clipCount = Math.floor((gray.length * Math.max(0, clipPercent)) / 100);
  let low = 0;
  let accLow = 0;
  for (let i = 0; i < 256; i++) {
    accLow += hist[i];
    if (accLow > clipCount) {
      low = i;
      break;
    }
  }

  let high = 255;
  let accHigh = 0;
  for (let i = 255; i >= 0; i--) {
    accHigh += hist[i];
    if (accHigh > clipCount) {
      high = i;
      break;
    }
  }

  // Clamp thresholds so dark/bright art isn't over-clipped
  low = Math.min(low, 100);
  high = Math.max(high, 155);

  if (high <= low) return gray;
  const span = 255 / (high - low);

  for (let i = 0; i < gray.length; i++) {
    const stretched = (gray[i] - low) * span;
    gray[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : stretched;
  }
  return gray;
}

/**
 * Full pure-buffer image pipeline: RGBA -> Auto-Levels -> Tone -> Sharpen -> Dither -> Gray + RGBA.
 */
export function processImageBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    padColor: 'white' | 'black';
    autoLevels?: boolean;
    brightness: number;
    contrast: number;
    gamma: number;
    invert: boolean;
    sharpen: number;
    dithering: DitheringAlgorithm;
    levels: 2 | 4 | 16 | 256;
  }
): { gray: Uint8Array; rgba: Uint8ClampedArray } {
  const floatGray = rgbaToGrayFloat(rgba, options.padColor);
  if (options.autoLevels) {
    applyAutoLevels(floatGray, 1.0);
  }
  applyToneAdjustments(floatGray, {
    brightness: options.brightness,
    contrast: options.contrast,
    gamma: options.gamma,
    invert: options.invert,
  });
  applyUnsharpMask(floatGray, width, height, options.sharpen);
  const quantized = applyDithering(
    floatGray,
    width,
    height,
    options.dithering,
    options.levels
  );
  return {
    gray: quantized,
    rgba: grayToRgba(quantized),
  };
}
