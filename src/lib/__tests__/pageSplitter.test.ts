import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../constants/devices';
import type { ConversionSettings } from '../../types/converter';
import { computePageSlices } from '../pageSplitter';

function makeSettings(patch: Partial<ConversionSettings>): ConversionSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

describe('pageSplitter', () => {
  it('guarantees exact 684x1216 Metalio output dimensions in Portrait and Landscape CW90', () => {
    const portraitSlices = computePageSlices(
      1400,
      2000,
      makeSettings({ orientation: 'portrait', splitMode: 'none' }),
      false
    );
    expect(portraitSlices).toHaveLength(1);
    expect(portraitSlices[0].outputWidth).toBe(684);
    expect(portraitSlices[0].outputHeight).toBe(1216);
    expect(portraitSlices[0].postRotation).toBe(0);

    const landscapeCw = computePageSlices(
      1400,
      2000,
      makeSettings({
        orientation: 'landscape',
        landscapeRotation: 'cw90',
        splitMode: 'half',
      }),
      false
    );
    expect(landscapeCw).toHaveLength(2);
    expect(landscapeCw[0].logicalWidth).toBe(1216);
    expect(landscapeCw[0].logicalHeight).toBe(684);
    expect(landscapeCw[0].outputWidth).toBe(684);
    expect(landscapeCw[0].outputHeight).toBe(1216);
    expect(landscapeCw[0].postRotation).toBe(90);
  });

  it('keeps cover page unsplit in portrait when keepCoverPortrait is enabled', () => {
    const coverSlices = computePageSlices(
      1400,
      2000,
      makeSettings({
        orientation: 'landscape',
        landscapeRotation: 'cw90',
        splitMode: 'thirds',
        keepCoverPortrait: true,
      }),
      true
    );
    expect(coverSlices).toHaveLength(1);
    expect(coverSlices[0].isCoverPortraitOverride).toBe(true);
    expect(coverSlices[0].outputWidth).toBe(684);
    expect(coverSlices[0].outputHeight).toBe(1216);
    expect(coverSlices[0].postRotation).toBe(0);
  });

  it('splits wide 2-page comic spreads in RTL vs LTR order', () => {
    const rtl = computePageSlices(
      2800,
      1800,
      makeSettings({
        splitWidePages: true,
        readingDirection: 'rtl',
        splitMode: 'none',
      }),
      false
    );
    expect(rtl).toHaveLength(2);
    // RTL: right half first (x = 1400), left half second (x = 0)
    expect(rtl[0].sourceRect.x).toBe(1400);
    expect(rtl[1].sourceRect.x).toBe(0);

    const ltr = computePageSlices(
      2800,
      1800,
      makeSettings({
        splitWidePages: true,
        readingDirection: 'ltr',
        splitMode: 'none',
      }),
      false
    );
    expect(ltr).toHaveLength(2);
    expect(ltr[0].sourceRect.x).toBe(0);
    expect(ltr[1].sourceRect.x).toBe(1400);
  });

  it('computes overlapping thirds cleanly covering from y=0 to y=height', () => {
    const thirds = computePageSlices(
      1000,
      1800,
      makeSettings({
        orientation: 'landscape',
        splitMode: 'thirds',
        splitOverlapPercent: 15,
      }),
      false
    );
    expect(thirds).toHaveLength(3);
    expect(thirds[0].sourceRect.y).toBe(0);
    expect(thirds[1].sourceRect.y).toBeLessThan(
      thirds[0].sourceRect.y + thirds[0].sourceRect.height
    );
    expect(thirds[2].sourceRect.y + thirds[2].sourceRect.height).toBe(1800);
  });

  it('slices extra-tall webtoon strips into device-proportioned pages when webtoonMode=true', () => {
    const slices = computePageSlices(
      800,
      4000,
      makeSettings({
        orientation: 'portrait',
        webtoonMode: true,
        splitMode: 'none',
      }),
      false
    );
    expect(slices.length).toBeGreaterThanOrEqual(3);
    expect(slices[0].sourceRect.y).toBe(0);
    expect(slices[slices.length - 1].sourceRect.y + slices[slices.length - 1].sourceRect.height).toBe(4000);
    expect(slices[0].outputWidth).toBe(684);
    expect(slices[0].outputHeight).toBe(1216);
  });
});
