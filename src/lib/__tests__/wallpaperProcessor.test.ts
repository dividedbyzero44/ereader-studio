import { describe, expect, it } from 'vitest';
import {
  applyEinkSimulation,
  computeWallpaperDrawRect,
  processWallpaperPixels,
} from '../wallpaperProcessor';

describe('wallpaperProcessor', () => {
  it('computes fit, fill, stretch, align, zoom, and pan rectangles accurately', () => {
    // Source 1000x1000 into 684x1216
    const fitRect = computeWallpaperDrawRect(
      1000,
      1000,
      684,
      1216,
      'fit',
      'center',
      'bottom',
      1,
      0,
      0
    );
    expect(fitRect.dw).toBe(684);
    expect(fitRect.dh).toBe(684);
    expect(fitRect.dx).toBe(0);
    expect(fitRect.dy).toBe(1216 - 684);

    const fillRect = computeWallpaperDrawRect(
      1000,
      1000,
      684,
      1216,
      'fill',
      'right',
      'top',
      1,
      10,
      -5
    );
    expect(fillRect.dw).toBe(1216);
    expect(fillRect.dh).toBe(1216);
    expect(fillRect.dx).toBe(684 - 1216 + 10);
    expect(fillRect.dy).toBe(-5);

    const stretchRect = computeWallpaperDrawRect(
      1000,
      500,
      684,
      1216,
      'stretch',
      'center',
      'center',
      2,
      0,
      0
    );
    expect(stretchRect.dw).toBe(1368);
    expect(stretchRect.dh).toBe(2432);
  });

  it('keeps original tone when keepOriginalTone=true while still applying depth, dithering, invert, and grayscale/color', () => {
    const rgba = new Uint8ClampedArray([
      120, 60, 200, 255,
      120, 60, 200, 255,
      120, 60, 200, 255,
      120, 60, 200, 255,
    ]);

    const keepToneOn = processWallpaperPixels(rgba, 2, 2, {
      screenColor: 'color',
      keepOriginalTone: true,
      brightness: 45, // should be ignored when keepOriginalTone=true
      contrast: 80,   // should be ignored when keepOriginalTone=true
      gamma: 2.0,     // should be ignored when keepOriginalTone=true
      depth: 8,
      dithering: 'none',
      invert: false,
    });
    expect(keepToneOn[0]).toBe(120);
    expect(keepToneOn[1]).toBe(60);
    expect(keepToneOn[2]).toBe(200);

    // Invert and Grayscale still work when keepOriginalTone=true
    const keepToneInvertedGray = processWallpaperPixels(rgba, 2, 2, {
      screenColor: 'grayscale',
      keepOriginalTone: true,
      brightness: 45,
      contrast: 80,
      gamma: 2.0,
      depth: 1,
      dithering: 'none',
      invert: true,
    });
    // Luma of (120,60,200) ~ 94 -> inverted ~ 161 -> 1-bit quantized = 255
    expect(keepToneInvertedGray[0]).toBe(255);
    expect(keepToneInvertedGray[1]).toBe(255);
    expect(keepToneInvertedGray[2]).toBe(255);
  });

  it('applies preview-only e-ink simulation without mutating source rgba', () => {
    const src = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    const copy = new Uint8ClampedArray(src);
    const sim = applyEinkSimulation(src, 2, 1);
    expect(src).toEqual(copy);
    // Pure black lifted to soft e-ink black (>= 28), pure white lowered to warm paper (<= 236)
    expect(sim[0]).toBeGreaterThanOrEqual(25);
    expect(sim[0]).toBeLessThan(60);
    expect(sim[4]).toBeLessThanOrEqual(236);
    expect(sim[4]).toBeGreaterThan(200);
  });
});
