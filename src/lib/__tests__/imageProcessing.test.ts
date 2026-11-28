import { describe, expect, it } from 'vitest';
import type { DitheringAlgorithm } from '../../types/converter';
import {
  applyAutoLevels,
  applyDithering,
  applyToneAdjustments,
  applyUnsharpMask,
  detectCropBounds,
  processImageBuffer,
} from '../imageProcessing';

describe('imageProcessing', () => {
  it('detects tight non-white content bounds and leaves blank pages intact', () => {
    const w = 100;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255);

    // Blank page returns full bounds
    expect(detectCropBounds(rgba, w, h, 20, 4)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });

    // Draw dark box at [20..59, 15..49]
    for (let y = 15; y < 50; y++) {
      for (let x = 20; x < 60; x++) {
        const idx = (y * w + x) * 4;
        rgba[idx] = 20;
        rgba[idx + 1] = 20;
        rgba[idx + 2] = 20;
        rgba[idx + 3] = 255;
      }
    }

    const bounds = detectCropBounds(rgba, w, h, 20, 4);
    expect(bounds).toEqual({
      x: 16,
      y: 11,
      width: 48,
      height: 43,
    });
  });

  it('produces strictly valid palette shades across all 5 dithering algorithms', () => {
    const w = 32;
    const h = 32;
    const gradient = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        gradient[y * w + x] = ((x + y) / (w + h - 2)) * 255;
      }
    }

    const algos: DitheringAlgorithm[] = [
      'none',
      'floyd-steinberg',
      'atkinson',
      'sierra-lite',
      'ordered',
    ];

    for (const algo of algos) {
      const out2 = applyDithering(gradient, w, h, algo, 2);
      for (const val of out2) {
        expect([0, 255]).toContain(val);
      }

      const out4 = applyDithering(gradient, w, h, algo, 4);
      for (const val of out4) {
        expect([0, 85, 170, 255]).toContain(val);
      }
    }
  });

  it('applies contrast, gamma, invert, and unsharp mask cleanly', () => {
    const arr = new Float32Array([0, 64, 128, 192, 255]);
    applyToneAdjustments(arr, {
      brightness: 0,
      contrast: 40,
      gamma: 1.0,
      invert: true,
    });
    expect(arr[0]).toBe(255);
    expect(arr[4]).toBe(0);

    const sharpInput = new Float32Array(25).fill(100);
    sharpInput[12] = 200;
    applyUnsharpMask(sharpInput, 5, 5, 50);
    expect(sharpInput[12]).toBeGreaterThan(200);

    const rgba = new Uint8ClampedArray(16 * 16 * 4).fill(128);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    const result = processImageBuffer(rgba, 16, 16, {
      padColor: 'white',
      brightness: 0,
      contrast: 10,
      gamma: 1.0,
      invert: false,
      sharpen: 15,
      dithering: 'atkinson',
      levels: 4,
    });
    expect(result.gray.length).toBe(256);
    expect(result.rgba.length).toBe(1024);
  });

  it('stretches dull scanned grey levels cleanly with applyAutoLevels', () => {
    const dull = new Float32Array(100);
    for (let i = 0; i < 100; i++) {
      dull[i] = 48 + Math.round((i / 99) * (220 - 48));
    }
    applyAutoLevels(dull, 1.0);
    expect(dull[0]).toBe(0);
    expect(dull[99]).toBe(255);
  });
});
