import { resolveDeviceDimensions } from '../constants/devices';
import type { ConversionSettings } from '../types/converter';

export interface SourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SlicePlan {
  sliceIndex: number;
  sliceTotal: number;
  label: string;
  sourceRect: SourceRect;
  /** Logical reading viewport before optional landscape-to-portrait framebuffer rotation */
  logicalWidth: number;
  logicalHeight: number;
  /** Final pixel dimensions stored in XTC/EPUB matching device display hardware */
  outputWidth: number;
  outputHeight: number;
  /** Post-fit rotation in degrees clockwise: 0, 90, or 270 */
  postRotation: 0 | 90 | 270;
  isCoverPortraitOverride: boolean;
}

export interface PreviewOverlayRect {
  sliceNumber: number;
  /** Normalized [0..1] coordinates relative to source page dimensions */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Computes N overlapping intervals across [start, start + length] with overlap fraction [0..0.33].
 */
function computeOverlappingBands(
  start: number,
  totalLength: number,
  count: number,
  overlapPercent: number
): Array<{ offset: number; span: number }> {
  if (count <= 1) {
    return [{ offset: start, span: totalLength }];
  }
  const ov = Math.max(0, Math.min(0.35, overlapPercent / 100));
  const span = totalLength / (count - (count - 1) * ov);
  const step = span * (1 - ov);
  const bands: Array<{ offset: number; span: number }> = [];

  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const rawOffset = isLast ? start + totalLength - span : start + i * step;
    const clampedOffset = Math.max(start, rawOffset);
    const clampedSpan = Math.min(start + totalLength - clampedOffset, span);
    bands.push({ offset: clampedOffset, span: clampedSpan });
  }
  return bands;
}

/**
 * Computes exact output dimensions for the target device given orientation and rotation.
 * Ensures every page matches the selected e-ink device screen specifications.
 */
export function getTargetFrameDimensions(
  settings: ConversionSettings,
  isCover = false
): {
  logicalWidth: number;
  logicalHeight: number;
  outputWidth: number;
  outputHeight: number;
  postRotation: 0 | 90 | 270;
  isCoverPortraitOverride: boolean;
} {
  const { portraitWidth, portraitHeight, landscapeWidth, landscapeHeight } =
    resolveDeviceDimensions(settings);

  const isCoverPortraitOverride = isCover && settings.keepCoverPortrait;
  if (isCoverPortraitOverride || settings.orientation === 'portrait') {
    return {
      logicalWidth: portraitWidth,
      logicalHeight: portraitHeight,
      outputWidth: portraitWidth,
      outputHeight: portraitHeight,
      postRotation: 0,
      isCoverPortraitOverride,
    };
  }

  // Landscape reading mode
  let postRotation: 0 | 90 | 270 = 0;
  if (settings.landscapeRotation === 'cw90') {
    postRotation = 90;
  } else if (settings.landscapeRotation === 'ccw90') {
    postRotation = 270;
  }

  const outputWidth = postRotation === 0 ? landscapeWidth : portraitWidth;
  const outputHeight = postRotation === 0 ? landscapeHeight : portraitHeight;

  return {
    logicalWidth: landscapeWidth,
    logicalHeight: landscapeHeight,
    outputWidth,
    outputHeight,
    postRotation,
    isCoverPortraitOverride: false,
  };
}

/**
 * Computes all slices for a single source page (post extraRotation & optional autoCrop bounds).
 */
export function computePageSlices(
  effectiveWidth: number,
  effectiveHeight: number,
  settings: ConversionSettings,
  isCover = false
): SlicePlan[] {
  const frame = getTargetFrameDimensions(settings, isCover);

  // Keep cover whole in portrait if requested
  if (frame.isCoverPortraitOverride) {
    return [
      {
        sliceIndex: 0,
        sliceTotal: 1,
        label: 'Cover',
        sourceRect: { x: 0, y: 0, width: effectiveWidth, height: effectiveHeight },
        ...frame,
      },
    ];
  }

  // Step 1: Detect wide two-page comic spreads
  const aspect = effectiveWidth / Math.max(1, effectiveHeight);
  const regions: Array<{ rect: SourceRect; tag: string }> = [];

  if (settings.splitWidePages && aspect >= settings.wideAspectThreshold) {
    const halfW = effectiveWidth / 2;
    const leftHalf: SourceRect = { x: 0, y: 0, width: halfW, height: effectiveHeight };
    const rightHalf: SourceRect = {
      x: halfW,
      y: 0,
      width: effectiveWidth - halfW,
      height: effectiveHeight,
    };

    if (settings.includeFullSpread) {
      regions.push({
        rect: { x: 0, y: 0, width: effectiveWidth, height: effectiveHeight },
        tag: 'Spread',
      });
    }

    if (settings.readingDirection === 'rtl') {
      regions.push({ rect: rightHalf, tag: 'R' });
      regions.push({ rect: leftHalf, tag: 'L' });
    } else {
      regions.push({ rect: leftHalf, tag: 'L' });
      regions.push({ rect: rightHalf, tag: 'R' });
    }
  } else {
    regions.push({
      rect: { x: 0, y: 0, width: effectiveWidth, height: effectiveHeight },
      tag: '',
    });
  }

  // Step 2: Apply Webtoon long-strip slicing OR per-page splitMode (none / half / thirds)
  const rawSlices: Array<{ rect: SourceRect; label: string }> = [];

  for (const region of regions) {
    const r = region.rect;
    const targetAspect = frame.logicalWidth / Math.max(1, frame.logicalHeight);
    const heightToWidth = r.height / Math.max(1, r.width);

    if (
      settings.webtoonMode &&
      region.tag !== 'Spread' &&
      heightToWidth > (1 / targetAspect) * 1.35
    ) {
      const idealSliceHeight = r.width / targetAspect;
      const stripCount = Math.max(
        2,
        Math.min(40, Math.ceil(r.height / Math.max(1, idealSliceHeight)))
      );
      const bands = computeOverlappingBands(
        r.y,
        r.height,
        stripCount,
        Math.min(10, settings.splitOverlapPercent)
      );
      bands.forEach((band, idx) => {
        rawSlices.push({
          rect: {
            x: r.x,
            y: band.offset,
            width: r.width,
            height: band.span,
          },
          label: `Strip ${idx + 1}/${stripCount}`,
        });
      });
      continue;
    }

    if (region.tag === 'Spread' || settings.splitMode === 'none') {
      rawSlices.push({
        rect: region.rect,
        label: region.tag || 'Full',
      });
      continue;
    }

    const sliceCount = settings.splitMode === 'thirds' ? 3 : 2;
    const regionAspect = r.width / Math.max(1, r.height);

    // Split vertically (Top->Bottom) when reading tall pages in landscape OR whenever region is taller than target frame.
    // Split horizontally (respecting RTL/LTR) when region is significantly wider than tall target frame.
    const splitVertically =
      settings.orientation === 'landscape' || regionAspect <= targetAspect * 1.1;

    if (splitVertically) {
      const bands = computeOverlappingBands(
        r.y,
        r.height,
        sliceCount,
        settings.splitOverlapPercent
      );
      bands.forEach((band, idx) => {
        rawSlices.push({
          rect: {
            x: r.x,
            y: band.offset,
            width: r.width,
            height: band.span,
          },
          label: `${region.tag ? region.tag + ' · ' : ''}${idx + 1}/${sliceCount}`,
        });
      });
    } else {
      const bands = computeOverlappingBands(
        r.x,
        r.width,
        sliceCount,
        settings.splitOverlapPercent
      );
      const orderedBands =
        settings.readingDirection === 'rtl' ? [...bands].reverse() : bands;
      orderedBands.forEach((band, idx) => {
        rawSlices.push({
          rect: {
            x: band.offset,
            y: r.y,
            width: band.span,
            height: r.height,
          },
          label: `${region.tag ? region.tag + ' · ' : ''}${idx + 1}/${sliceCount}`,
        });
      });
    }
  }

  return rawSlices.map((item, idx) => ({
    sliceIndex: idx,
    sliceTotal: rawSlices.length,
    label: item.label,
    sourceRect: {
      x: Math.round(item.rect.x),
      y: Math.round(item.rect.y),
      width: Math.max(1, Math.round(item.rect.width)),
      height: Math.max(1, Math.round(item.rect.height)),
    },
    ...frame,
  }));
}

/**
 * Returns normalized [0..1] slice overlay boxes for the Page Overview thumbnails.
 */
export function getPreviewSplitOverlays(
  pageWidth: number,
  pageHeight: number,
  extraRotation: 0 | 90 | 180 | 270,
  settings: ConversionSettings,
  isCover: boolean
): PreviewOverlayRect[] {
  const swapped = extraRotation === 90 || extraRotation === 270;
  const effW = swapped ? pageHeight : pageWidth;
  const effH = swapped ? pageWidth : pageHeight;

  const slices = computePageSlices(effW, effH, settings, isCover);
  return slices.map((s, idx) => ({
    sliceNumber: idx + 1,
    x: s.sourceRect.x / Math.max(1, effW),
    y: s.sourceRect.y / Math.max(1, effH),
    w: s.sourceRect.width / Math.max(1, effW),
    h: s.sourceRect.height / Math.max(1, effH),
  }));
}
