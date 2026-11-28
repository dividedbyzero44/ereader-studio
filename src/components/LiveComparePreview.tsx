import { Eye, Loader2, MoveHorizontal, Smartphone, ZoomIn } from 'lucide-react';
import { useEffect, useState } from 'react';
import { resolveDeviceDimensions } from '../constants/devices';
import {
  getEpubProfileSpec,
  prepareSourcePageAndSlices,
  renderFittedSliceCanvas,
  renderProcessedSlice,
} from '../lib/conversionPipeline';
import type { ConversionSettings, PageItem, QueuedDocument } from '../types/converter';

interface LiveComparePreviewProps {
  document: QueuedDocument | undefined;
  page: PageItem | undefined;
  settings: ConversionSettings;
}

export function LiveComparePreview({
  document,
  page,
  settings,
}: LiveComparePreviewProps) {
  const [sliceIndex, setSliceIndex] = useState(0);
  const [sliderPos, setSliderPos] = useState(55);
  const [zoomOneToOne, setZoomOneToOne] = useState(false);
  const [showBezel, setShowBezel] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    originalUrl: string;
    processedUrl: string;
    width: number;
    height: number;
    sliceCount: number;
    sliceLabels: string[];
  } | null>(null);

  useEffect(() => {
    setSliceIndex(0);
  }, [page?.id]);

  useEffect(() => {
    if (!document || !page || !document.handle) {
      setPreviewState(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const isLosslessXtc =
          (document.type === 'xtc' || document.type === 'xtch') &&
          settings.outputFormats.epub &&
          !settings.outputFormats.xtc &&
          settings.preserveXtcLossless;

        if (isLosslessXtc && document.handle) {
          const rawCanvas = await document.handle.renderPage(page.sourceIndex, 0, 0);
          if (cancelled) return;
          let exactCanvas = rawCanvas;
          if (page.extraRotation !== 0) {
            const swap = page.extraRotation === 90 || page.extraRotation === 270;
            exactCanvas = window.document.createElement('canvas');
            exactCanvas.width = swap ? rawCanvas.height : rawCanvas.width;
            exactCanvas.height = swap ? rawCanvas.width : rawCanvas.height;
            const rCtx = exactCanvas.getContext('2d');
            if (rCtx) {
              rCtx.translate(exactCanvas.width / 2, exactCanvas.height / 2);
              rCtx.rotate((page.extraRotation * Math.PI) / 180);
              rCtx.drawImage(rawCanvas, -rawCanvas.width / 2, -rawCanvas.height / 2);
            }
          }
          const url = exactCanvas.toDataURL('image/png');
          setPreviewState({
            originalUrl: url,
            processedUrl: url,
            width: exactCanvas.width,
            height: exactCanvas.height,
            sliceCount: 1,
            sliceLabels: ['Lossless 1:1 PNG'],
          });
          return;
        }

        const { preparedCanvas, slices } = await prepareSourcePageAndSlices(
          document,
          page,
          settings
        );
        if (cancelled) return;

        const safeIdx = Math.min(sliceIndex, Math.max(0, slices.length - 1));
        const activeSlice = slices[safeIdx];
        const useEpubPreview =
          settings.outputFormats.epub && !settings.outputFormats.xtc;
        const epubSpec = getEpubProfileSpec(settings);

        const rendered = useEpubPreview
          ? epubSpec.isFullColor
            ? (() => {
                const canvas = renderFittedSliceCanvas(
                  preparedCanvas,
                  activeSlice,
                  settings
                );
                return {
                  width: canvas.width,
                  height: canvas.height,
                  previewCanvas: canvas,
                };
              })()
            : renderProcessedSlice(
                preparedCanvas,
                activeSlice,
                settings,
                epubSpec.levels
              )
          : renderProcessedSlice(preparedCanvas, activeSlice, settings);

        // Render un-dithered original slice onto identical output dimensions for exact pixel-aligned comparison
        const origCanvas = window.document.createElement('canvas');
        origCanvas.width = activeSlice.logicalWidth;
        origCanvas.height = activeSlice.logicalHeight;
        const oCtx = origCanvas.getContext('2d');
        if (oCtx) {
          oCtx.fillStyle = settings.padColor === 'black' ? '#000000' : '#ffffff';
          oCtx.fillRect(0, 0, origCanvas.width, origCanvas.height);
          const sw = Math.max(1, activeSlice.sourceRect.width);
          const sh = Math.max(1, activeSlice.sourceRect.height);
          const scale =
            settings.fitMode === 'cover'
              ? Math.max(origCanvas.width / sw, origCanvas.height / sh)
              : Math.min(origCanvas.width / sw, origCanvas.height / sh);
          const dw = sw * scale;
          const dh = sh * scale;
          oCtx.drawImage(
            preparedCanvas,
            activeSlice.sourceRect.x,
            activeSlice.sourceRect.y,
            sw,
            sh,
            (origCanvas.width - dw) / 2,
            (origCanvas.height - dh) / 2,
            dw,
            dh
          );
        }

        let finalOrig = origCanvas;
        if (activeSlice.postRotation !== 0) {
          finalOrig = window.document.createElement('canvas');
          finalOrig.width = rendered.width;
          finalOrig.height = rendered.height;
          const rCtx = finalOrig.getContext('2d');
          if (rCtx) {
            rCtx.translate(finalOrig.width / 2, finalOrig.height / 2);
            rCtx.rotate((activeSlice.postRotation * Math.PI) / 180);
            rCtx.drawImage(origCanvas, -origCanvas.width / 2, -origCanvas.height / 2);
          }
        }

        if (cancelled) return;
        setPreviewState({
          originalUrl: finalOrig.toDataURL('image/png'),
          processedUrl: rendered.previewCanvas.toDataURL('image/png'),
          width: rendered.width,
          height: rendered.height,
          sliceCount: slices.length,
          sliceLabels: slices.map((s) => s.label),
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Preview rendering failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [document, page, settings, sliceIndex]);

  const device = resolveDeviceDimensions(settings);

  if (!document || !page) {
    return (
      <div className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-[#E3DFD6] bg-white p-8 text-center">
        <Eye className="mb-3 h-10 w-10 text-[#CBC5B9]" />
        <p className="text-sm font-semibold text-[#1A1A18]">No page selected</p>
        <p className="mt-1 text-xs text-[#5A5852]">
          Upload a PDF or CBZ and pick any page in Page Overview to compare Original vs E-Ink Dithered output.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3DFD6] bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#1A1A18]">{page.label}</span>
          {previewState && (
            <span className="rounded bg-[#F6F4EF] px-2 py-0.5 font-mono text-[11px] text-[#5A5852]">
              {previewState.width}×{previewState.height} px ·{' '}
              {settings.outputFormats.epub && !settings.outputFormats.xtc
                ? settings.epubComicProfile
                : `${settings.xtcBitDepth === '2bit' ? '4-level gray' : '1-bit B&W'} · ${settings.dithering}`}
            </span>
          )}
          {loading && (
            <span className="inline-flex items-center gap-1 text-xs text-[#C84B31]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Rendering...
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {previewState && previewState.sliceCount > 1 && (
            <div className="flex items-center gap-1 rounded-lg bg-[#F6F4EF] p-0.5">
              {previewState.sliceLabels.map((lbl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSliceIndex(idx)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                    sliceIndex === idx
                      ? 'bg-[#C84B31] text-white'
                      : 'text-[#5A5852] hover:text-[#1A1A18]'
                  }`}
                >
                  Slice {idx + 1} ({lbl})
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setZoomOneToOne((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 font-medium ${
              zoomOneToOne
                ? 'border-[#1F2937] bg-[#1F2937] text-white'
                : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18]'
            }`}
          >
            <ZoomIn className="h-3.5 w-3.5" />
            {zoomOneToOne ? '1:1 Pixel' : 'Fit Frame'}
          </button>

          <button
            type="button"
            onClick={() => setShowBezel((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 font-medium ${
              showBezel
                ? 'border-[#1F2937] bg-[#1F2937] text-white'
                : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Device Bezel
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Before / After Comparison Stage */}
      {previewState && (
        <div className="flex flex-col items-center justify-center overflow-auto rounded-xl border border-[#E3DFD6] bg-[#EAE6DD] p-6">
          <div
            className={
              showBezel
                ? 'rounded-none border-[6px] border-[#262624] bg-[#1A1A18] p-4 shadow-xl'
                : 'shadow-md'
            }
          >
            {showBezel && (
              <div className="mb-2 flex items-center justify-between px-1 font-mono text-[10px] text-gray-400">
                <span>{device.preset.name}</span>
                <span>
                  {previewState.width}×{previewState.height}
                </span>
              </div>
            )}

            <div
              className="keep-paper-bg relative overflow-hidden bg-white select-none"
              style={
                zoomOneToOne
                  ? { width: previewState.width, height: previewState.height }
                  : {
                      width: 'min(100%, 460px)',
                      aspectRatio: `${previewState.width} / ${previewState.height}`,
                    }
              }
            >
              {/* Processed E-Ink Layer (Full Right / Underlay) */}
              <img
                src={previewState.processedUrl}
                alt="E-Ink Processed"
                className="pixelated block h-full w-full object-contain"
              />

              {/* Original Layer (Clipped to Left of Slider) */}
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={previewState.originalUrl}
                  alt="Original"
                  className="block h-full w-full object-contain"
                />
              </div>

              {/* Divider Line & Handle */}
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#C84B31]"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="absolute top-1/2 -left-3.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-none border-2 border-white bg-[#C84B31] text-white shadow">
                  <MoveHorizontal className="h-3.5 w-3.5" />
                </div>
              </div>

              {/* Invisible Range Scrubber */}
              <input
                type="range"
                min={0}
                max={100}
                value={sliderPos}
                aria-label="Before and after comparison slider"
                onChange={(e) => setSliderPos(Number(e.target.value))}
                className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
              />

              {/* Labels */}
              <span className="pointer-events-none absolute top-2 left-2 rounded bg-[#1A1A18]/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                BEFORE
              </span>
              <span className="pointer-events-none absolute top-2 right-2 rounded bg-[#C84B31]/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                E-INK OUTPUT
              </span>
            </div>

            {showBezel && (
              <div className="mt-2.5 flex justify-center gap-6 font-mono text-[9px] tracking-widest text-gray-400 uppercase">
                <span>Home</span>
                <span>Prev</span>
                <span>Next</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
