import { resolveDeviceDimensions } from '../constants/devices';
import type {
  ConversionProgress,
  ConversionSettings,
  GeneratedArtifact,
  PageItem,
  PageRotation,
  QueuedDocument,
} from '../types/converter';
import { buildFixedLayoutEpub, type EpubPageAsset } from './epubEncoder';
import { repackReflowableEpub } from './epubParser';
import { detectCropBounds, processImageBuffer } from './imageProcessing';
import { computePageSlices, type SlicePlan } from './pageSplitter';
import { encodeGrayscalePng, type GrayscalePngBitDepth } from './pngEncoder';
import {
  buildXtcContainer,
  encodeXtgPage,
  encodeXthPage,
  type XtcEncodedPage,
} from './xtcEncoder';

function rotateCanvas(
  source: HTMLCanvasElement,
  degrees: PageRotation | 0 | 90 | 270
): HTMLCanvasElement {
  if (degrees === 0) return source;
  const swap = degrees === 90 || degrees === 270;
  const out = document.createElement('canvas');
  out.width = swap ? source.height : source.width;
  out.height = swap ? source.width : source.height;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

function cropCanvas(
  source: HTMLCanvasElement,
  bounds: { x: number; y: number; width: number; height: number }
): HTMLCanvasElement {
  if (
    bounds.x === 0 &&
    bounds.y === 0 &&
    bounds.width === source.width &&
    bounds.height === source.height
  ) {
    return source;
  }
  const out = document.createElement('canvas');
  out.width = Math.max(1, bounds.width);
  out.height = Math.max(1, bounds.height);
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(
      source,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      0,
      0,
      out.width,
      out.height
    );
  }
  return out;
}

/**
 * Fits a SlicePlan onto exact device outputWidth x outputHeight without dithering or tone quantization.
 */
export function renderFittedSliceCanvas(
  croppedCanvas: HTMLCanvasElement,
  slice: SlicePlan,
  settings: ConversionSettings
): HTMLCanvasElement {
  const logicalCanvas = document.createElement('canvas');
  logicalCanvas.width = slice.logicalWidth;
  logicalCanvas.height = slice.logicalHeight;
  const lCtx = logicalCanvas.getContext('2d');
  if (!lCtx) throw new Error('Could not initialize 2D canvas context');

  lCtx.fillStyle = settings.padColor === 'black' ? '#000000' : '#ffffff';
  lCtx.fillRect(0, 0, slice.logicalWidth, slice.logicalHeight);
  lCtx.imageSmoothingEnabled = true;
  lCtx.imageSmoothingQuality = 'high';

  const sx = slice.sourceRect.x;
  const sy = slice.sourceRect.y;
  const sw = Math.max(1, slice.sourceRect.width);
  const sh = Math.max(1, slice.sourceRect.height);

  const scaleX = slice.logicalWidth / sw;
  const scaleY = slice.logicalHeight / sh;
  const scale =
    settings.fitMode === 'cover'
      ? Math.max(scaleX, scaleY)
      : Math.min(scaleX, scaleY);

  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (slice.logicalWidth - dw) / 2;
  const dy = (slice.logicalHeight - dh) / 2;

  lCtx.drawImage(croppedCanvas, sx, sy, sw, sh, dx, dy, dw, dh);

  return slice.postRotation !== 0
    ? rotateCanvas(logicalCanvas, slice.postRotation)
    : logicalCanvas;
}

/**
 * Maps Comic EPUB Profile to quantization levels and compact grayscale PNG bit depth.
 */
export function getEpubProfileSpec(settings: ConversionSettings): {
  isFullColor: boolean;
  levels: 2 | 4 | 16;
  pngBitDepth: GrayscalePngBitDepth;
} {
  if (!settings.epubApplyDithering || settings.epubComicProfile === 'full-color') {
    return { isFullColor: true, levels: 16, pngBitDepth: 8 };
  }
  if (settings.epubComicProfile === 'eink-1bit') {
    return { isFullColor: false, levels: 2, pngBitDepth: 1 };
  }
  if (settings.epubComicProfile === 'eink-4gray') {
    return { isFullColor: false, levels: 4, pngBitDepth: 2 };
  }
  return { isFullColor: false, levels: 16, pngBitDepth: 4 };
}

/**
 * Renders a single SlicePlan onto a canvas matching exact device outputWidth x outputHeight,
 * applies auto-levels / tone adjustments / sharpen / dithering, and returns gray bytes and preview canvas.
 */
export function renderProcessedSlice(
  croppedCanvas: HTMLCanvasElement,
  slice: SlicePlan,
  settings: ConversionSettings,
  overrideLevels?: 2 | 4 | 16 | 256
): {
  gray: Uint8Array;
  width: number;
  height: number;
  previewCanvas: HTMLCanvasElement;
} {
  const finalCanvas = renderFittedSliceCanvas(croppedCanvas, slice, settings);

  const width = finalCanvas.width;
  const height = finalCanvas.height;
  const fCtx = finalCanvas.getContext('2d');
  if (!fCtx) throw new Error('Missing final 2D canvas context');

  const imageData = fCtx.getImageData(0, 0, width, height);
  const levels = overrideLevels ?? (settings.xtcBitDepth === '1bit' ? 2 : 4);

  const processed = processImageBuffer(imageData.data, width, height, {
    padColor: settings.padColor,
    autoLevels: settings.autoLevels,
    brightness: settings.brightness,
    contrast: settings.contrast,
    gamma: settings.gamma,
    invert: settings.invert,
    sharpen: settings.sharpen,
    dithering: settings.dithering,
    levels,
  });

  const outData = new ImageData(
    new Uint8ClampedArray(processed.rgba),
    width,
    height
  );
  fCtx.putImageData(outData, 0, 0);

  return {
    gray: processed.gray,
    width,
    height,
    previewCanvas: finalCanvas,
  };
}

/**
 * Prepares a source page canvas (extraRotation + optional autoCrop) and computes its slices.
 */
export async function prepareSourcePageAndSlices(
  doc: QueuedDocument,
  page: PageItem,
  settings: ConversionSettings
): Promise<{
  preparedCanvas: HTMLCanvasElement;
  slices: SlicePlan[];
}> {
  if (!doc.handle) {
    throw new Error(`Document "${doc.title}" has no active loader handle.`);
  }
  const { portraitWidth, portraitHeight } = resolveDeviceDimensions(settings);
  const minW = Math.max(portraitWidth, portraitHeight);
  const minH = minW;

  const rawCanvas = await doc.handle.renderPage(page.sourceIndex, minW, minH);
  const rotatedCanvas = rotateCanvas(rawCanvas, page.extraRotation);

  let preparedCanvas = rotatedCanvas;
  if (settings.autoCrop) {
    const ctx = rotatedCanvas.getContext('2d');
    if (ctx) {
      const img = ctx.getImageData(0, 0, rotatedCanvas.width, rotatedCanvas.height);
      const bounds = detectCropBounds(
        img.data,
        rotatedCanvas.width,
        rotatedCanvas.height,
        settings.autoCropThreshold,
        settings.autoCropPadding
      );
      preparedCanvas = cropCanvas(rotatedCanvas, bounds);
    }
  }

  const slices = computePageSlices(
    preparedCanvas.width,
    preparedCanvas.height,
    settings,
    page.isCover
  );

  return { preparedCanvas, slices };
}

async function canvasToImageBytes(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpeg',
  jpegQuality: number
): Promise<Uint8Array> {
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas encoding failed'))),
      mime,
      format === 'jpeg' ? jpegQuality : undefined
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'converted';
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function runConversionBatch(
  documents: QueuedDocument[],
  settings: ConversionSettings,
  onProgress: (progress: ConversionProgress) => void,
  signal: AbortSignal
): Promise<GeneratedArtifact[]> {
  const artifacts: GeneratedArtifact[] = [];
  const deviceInfo = resolveDeviceDimensions(settings);
  const shortDeviceTag = deviceInfo.preset.name.replace(/\s+/g, '');

  const activeDocs = documents.filter(
    (d) => d.status === 'ready' || d.status === 'done'
  );

  for (let docIdx = 0; docIdx < activeDocs.length; docIdx++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const doc = activeDocs[docIdx];
    const includedPages = doc.pages.filter((p) => p.included);
    if (includedPages.length === 0) continue;

    // Reflowable Text EPUB -> EPUB editing (metadata, reading direction, chapter order/selection)
    if (doc.type === 'epub' && doc.epubKind === 'reflowable' && doc.sourceBytes) {
      if (!settings.outputFormats.epub) {
        throw new Error(
          `"${doc.title}" is a reflowable text EPUB. Enable .EPUB 3 output to edit and save it.`
        );
      }

      onProgress({
        docIndex: docIdx,
        docTotal: activeDocs.length,
        docTitle: doc.title,
        pageIndex: 1,
        pageTotal: includedPages.length,
        sliceIndex: 1,
        sliceTotal: 1,
        overallPercent: Math.round(((docIdx + 0.5) / activeDocs.length) * 100),
        stageLabel: 'Updating reflowable EPUB metadata & chapter spine...',
      });

      const orderedIdrefs = includedPages
        .map((p) => p.epubChapterIdref)
        .filter((id): id is string => Boolean(id));

      const editedBytes = await repackReflowableEpub(doc.sourceBytes, {
        title: doc.title,
        author: doc.author || 'Unknown',
        publisher: doc.publisher || 'Ereader Studio',
        language: doc.language || 'en',
        readDirection: settings.readingDirection,
        orderedIdrefs,
      });
      const blob = new Blob([new Uint8Array(editedBytes)], {
        type: 'application/epub+zip',
      });
      artifacts.push({
        id: `${doc.id}-epub-edited`,
        filename: `${sanitizeFilename(doc.title)} [Edited].epub`,
        format: 'epub',
        blob,
        sizeBytes: blob.size,
        pageCount: orderedIdrefs.length,
        dimensionsLabel: 'Reflowable',
      });
      continue;
    }

    // Order cover first if a non-first page is marked as cover, keeping remaining in order
    const coverPageItem = includedPages.find((p) => p.isCover);
    const orderedPages = coverPageItem
      ? [coverPageItem, ...includedPages.filter((p) => p.id !== coverPageItem.id)]
      : includedPages;

    const isXtcSource = doc.type === 'xtc' || doc.type === 'xtch';
    const useLosslessXtcToEpub =
      isXtcSource &&
      settings.outputFormats.epub &&
      !settings.outputFormats.xtc &&
      settings.preserveXtcLossless;

    const xtcPages: XtcEncodedPage[] = [];
    const epubPages: EpubPageAsset[] = [];

    for (let pIdx = 0; pIdx < orderedPages.length; pIdx++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const page = orderedPages[pIdx];

      if (useLosslessXtcToEpub && doc.handle) {
        const rawCanvas = await doc.handle.renderPage(page.sourceIndex, 0, 0);
        const exactCanvas = rotateCanvas(rawCanvas, page.extraRotation);
        const imageBytes = await canvasToImageBytes(exactCanvas, 'png', 1.0);

        epubPages.push({
          filename: `page-${epubPages.length + 1}`,
          imageBytes,
          width: exactCanvas.width,
          height: exactCanvas.height,
          label: page.label,
        });

        const overallPercent = Math.min(
          99,
          Math.round(
            ((docIdx + (pIdx + 1) / Math.max(1, orderedPages.length)) /
              activeDocs.length) *
              100
          )
        );

        onProgress({
          docIndex: docIdx,
          docTotal: activeDocs.length,
          docTitle: doc.title,
          pageIndex: pIdx + 1,
          pageTotal: orderedPages.length,
          sliceIndex: 1,
          sliceTotal: 1,
          overallPercent,
          stageLabel: `Lossless PNG copy · ${page.label}`,
          previewDataUrl: settings.showLivePreview
            ? exactCanvas.toDataURL('image/png')
            : undefined,
          previewWidth: exactCanvas.width,
          previewHeight: exactCanvas.height,
          previewLabel: `${exactCanvas.width}×${exactCanvas.height} px · Lossless 1:1`,
        });

        await yieldToBrowser();
        continue;
      }

      const { preparedCanvas, slices } = await prepareSourcePageAndSlices(
        doc,
        page,
        settings
      );

      const epubSpec = getEpubProfileSpec(settings);

      for (let sIdx = 0; sIdx < slices.length; sIdx++) {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const slice = slices[sIdx];

        const xtcRendered = settings.outputFormats.xtc
          ? renderProcessedSlice(preparedCanvas, slice, settings)
          : null;

        if (settings.outputFormats.xtc && xtcRendered) {
          const encoded =
            settings.xtcBitDepth === '1bit'
              ? encodeXtgPage(xtcRendered.gray, xtcRendered.width, xtcRendered.height)
              : encodeXthPage(xtcRendered.gray, xtcRendered.width, xtcRendered.height);
          xtcPages.push(encoded);
        }

        let epubRendered: ReturnType<typeof renderProcessedSlice> | null = null;
        let smoothCanvas: HTMLCanvasElement | null = null;

        if (settings.outputFormats.epub) {
          if (epubSpec.isFullColor) {
            smoothCanvas = renderFittedSliceCanvas(preparedCanvas, slice, settings);
            const imageBytes = await canvasToImageBytes(
              smoothCanvas,
              settings.epubImageFormat,
              settings.epubJpegQuality
            );
            epubPages.push({
              filename: `page-${epubPages.length + 1}`,
              imageBytes,
              width: smoothCanvas.width,
              height: smoothCanvas.height,
              label:
                slices.length > 1 ? `${page.label} (${slice.label})` : page.label,
              chapterTitle: sIdx === 0 ? page.chapterTitle : undefined,
            });
          } else {
            epubRendered = renderProcessedSlice(
              preparedCanvas,
              slice,
              settings,
              epubSpec.levels
            );
            const imageBytes =
              settings.epubImageFormat === 'png'
                ? await encodeGrayscalePng(
                    epubRendered.gray,
                    epubRendered.width,
                    epubRendered.height,
                    epubSpec.pngBitDepth
                  )
                : await canvasToImageBytes(
                    epubRendered.previewCanvas,
                    'jpeg',
                    settings.epubJpegQuality
                  );
            epubPages.push({
              filename: `page-${epubPages.length + 1}`,
              imageBytes,
              width: epubRendered.width,
              height: epubRendered.height,
              label:
                slices.length > 1 ? `${page.label} (${slice.label})` : page.label,
              chapterTitle: sIdx === 0 ? page.chapterTitle : undefined,
            });
          }
        }

        const previewSourceCanvas =
          epubRendered?.previewCanvas ??
          xtcRendered?.previewCanvas ??
          smoothCanvas ??
          preparedCanvas;

        const docFraction =
          (pIdx + (sIdx + 1) / Math.max(1, slices.length)) /
          Math.max(1, orderedPages.length);
        const overallPercent = Math.min(
          99,
          Math.round(((docIdx + docFraction) / activeDocs.length) * 100)
        );

        onProgress({
          docIndex: docIdx,
          docTotal: activeDocs.length,
          docTitle: doc.title,
          pageIndex: pIdx + 1,
          pageTotal: orderedPages.length,
          sliceIndex: sIdx + 1,
          sliceTotal: slices.length,
          overallPercent,
          stageLabel: `Processing ${page.label}${
            slices.length > 1 ? ` · Slice ${sIdx + 1}/${slices.length}` : ''
          }`,
          previewDataUrl: settings.showLivePreview
            ? previewSourceCanvas.toDataURL('image/png')
            : undefined,
          previewWidth: previewSourceCanvas.width,
          previewHeight: previewSourceCanvas.height,
          previewLabel: `${previewSourceCanvas.width}×${previewSourceCanvas.height} px · ${slice.label}`,
        });

        await yieldToBrowser();
      }
    }

    const baseName = sanitizeFilename(doc.title);
    const dimTag = useLosslessXtcToEpub
      ? `Lossless ${epubPages[0]?.width ?? 0}x${epubPages[0]?.height ?? 0}`
      : settings.orientation === 'portrait'
        ? `${deviceInfo.portraitWidth}x${deviceInfo.portraitHeight}`
        : settings.landscapeRotation === 'none'
          ? `${deviceInfo.landscapeWidth}x${deviceInfo.landscapeHeight}`
          : `${deviceInfo.portraitWidth}x${deviceInfo.portraitHeight}-rot`;

    if (settings.outputFormats.xtc && xtcPages.length > 0) {
      onProgress({
        docIndex: docIdx,
        docTotal: activeDocs.length,
        docTitle: doc.title,
        pageIndex: orderedPages.length,
        pageTotal: orderedPages.length,
        sliceIndex: 1,
        sliceTotal: 1,
        overallPercent: Math.round(((docIdx + 0.95) / activeDocs.length) * 100),
        stageLabel: `Packing ${settings.xtcBitDepth === '2bit' ? '.xtch' : '.xtc'} container...`,
      });

      const ext = settings.xtcBitDepth === '2bit' ? 'xtch' : 'xtc';
      const bytes = buildXtcContainer(
        xtcPages,
        {
          title: doc.title,
          author: doc.author || 'Unknown',
          publisher: doc.publisher || 'Ereader Studio',
          language: doc.language || 'en-US',
          coverPage: coverPageItem ? 0 : 0xffff,
        },
        settings.xtcBitDepth,
        settings.readingDirection
      );
      const blob = new Blob([new Uint8Array(bytes)], {
        type: 'application/octet-stream',
      });
      artifacts.push({
        id: `${doc.id}-${ext}`,
        filename: `${baseName} [${shortDeviceTag} ${dimTag}].${ext}`,
        format: ext,
        blob,
        sizeBytes: blob.size,
        pageCount: xtcPages.length,
        dimensionsLabel: `${xtcPages[0].width}×${xtcPages[0].height}`,
      });
    }

    if (settings.outputFormats.epub && epubPages.length > 0) {
      onProgress({
        docIndex: docIdx,
        docTotal: activeDocs.length,
        docTitle: doc.title,
        pageIndex: orderedPages.length,
        pageTotal: orderedPages.length,
        sliceIndex: 1,
        sliceTotal: 1,
        overallPercent: Math.round(((docIdx + 0.98) / activeDocs.length) * 100),
        stageLabel: 'Building Fixed-Layout EPUB 3 archive...',
      });

      const epubBytes = await buildFixedLayoutEpub(epubPages, {
        title: doc.title,
        author: doc.author || 'Unknown',
        publisher: doc.publisher || 'Ereader Studio',
        language: doc.language || 'en',
        readDirection: settings.readingDirection,
        orientation: useLosslessXtcToEpub
          ? (epubPages[0]?.width ?? 0) > (epubPages[0]?.height ?? 0)
            ? 'landscape'
            : 'portrait'
          : settings.orientation,
        imageFormat: useLosslessXtcToEpub ? 'png' : settings.epubImageFormat,
        padColor: settings.padColor,
      });
      const blob = new Blob([new Uint8Array(epubBytes)], {
        type: 'application/epub+zip',
      });
      artifacts.push({
        id: `${doc.id}-epub`,
        filename: useLosslessXtcToEpub
          ? `${baseName} [${dimTag}].epub`
          : `${baseName} [${shortDeviceTag} ${dimTag}].epub`,
        format: 'epub',
        blob,
        sizeBytes: blob.size,
        pageCount: epubPages.length,
        dimensionsLabel: `${epubPages[0].width}×${epubPages[0].height}`,
      });
    }
  }

  return artifacts;
}
