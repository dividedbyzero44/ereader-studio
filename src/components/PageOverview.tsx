import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckSquare,
  LayoutGrid,
  RectangleHorizontal,
  RectangleVertical,
  RotateCw,
  Square,
} from 'lucide-react';
import { useState } from 'react';
import { resolveDeviceDimensions } from '../constants/devices';
import { getPreviewSplitOverlays } from '../lib/pageSplitter';
import type {
  ConversionSettings,
  OrientationMode,
  PageItem,
  QueuedDocument,
} from '../types/converter';

interface PageOverviewProps {
  document: QueuedDocument | undefined;
  settings: ConversionSettings;
  overviewOrientation: OrientationMode;
  onChangeOverviewOrientation: (mode: OrientationMode) => void;
  selectedPageId: string | null;
  onSelectPageForPreview: (pageId: string) => void;
  onUpdatePages: (docId: string, updater: (pages: PageItem[]) => PageItem[]) => void;
}

function parsePageRange(input: string, maxPages: number): Set<number> {
  const result = new Set<number>();
  const parts = input.split(',');
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Number(aStr.trim());
      const b = Number(bStr.trim());
      if (Number.isInteger(a) && Number.isInteger(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(maxPages, Math.max(a, b));
        for (let i = start; i <= end; i++) result.add(i);
      }
    } else {
      const n = Number(part);
      if (Number.isInteger(n) && n >= 1 && n <= maxPages) {
        result.add(n);
      }
    }
  }
  return result;
}

export function PageOverview({
  document,
  settings,
  overviewOrientation,
  onChangeOverviewOrientation,
  selectedPageId,
  onSelectPageForPreview,
  onUpdatePages,
}: PageOverviewProps) {
  const [rangeText, setRangeText] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);

  if (!document || document.pages.length === 0) {
    return (
      <div className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-[#E3DFD6] bg-white p-8 text-center">
        <LayoutGrid className="mb-3 h-10 w-10 text-[#CBC5B9]" />
        <p className="text-sm font-semibold text-[#1A1A18]">No document loaded</p>
        <p className="mt-1 text-xs text-[#5A5852]">
          Upload a PDF or CBZ in the Files tab to inspect pages, split lines, and reorder or rotate frames.
        </p>
      </div>
    );
  }

  const device = resolveDeviceDimensions(settings);
  const frameAspect =
    overviewOrientation === 'landscape'
      ? `${device.landscapeWidth} / ${device.landscapeHeight}`
      : `${device.portraitWidth} / ${device.portraitHeight}`;

  const totalOutputSlices = document.pages.reduce((sum, page) => {
    if (!page.included) return sum;
    return (
      sum +
      getPreviewSplitOverlays(
        page.width,
        page.height,
        page.extraRotation,
        settings,
        page.isCover
      ).length
    );
  }, 0);

  const movePage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= document.pages.length || fromIndex === toIndex) return;
    onUpdatePages(document.id, (pages) => {
      const next = [...pages];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3DFD6] bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Overview Orientation Switch */}
          <div className="flex items-center rounded-lg border border-[#E3DFD6] bg-[#F6F4EF] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeOverviewOrientation('portrait')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                overviewOrientation === 'portrait'
                  ? 'bg-white text-[#1A1A18] shadow-xs'
                  : 'text-[#5A5852] hover:text-[#1A1A18]'
              }`}
            >
              <RectangleVertical className="h-3.5 w-3.5" />
              Portrait View
            </button>
            <button
              type="button"
              onClick={() => onChangeOverviewOrientation('landscape')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                overviewOrientation === 'landscape'
                  ? 'bg-white text-[#1A1A18] shadow-xs'
                  : 'text-[#5A5852] hover:text-[#1A1A18]'
              }`}
            >
              <RectangleHorizontal className="h-3.5 w-3.5" />
              Landscape View
            </button>
          </div>

          <span className="rounded-md bg-[#F6F4EF] px-2.5 py-1 font-mono text-[11px] text-[#5A5852]">
            {document.pages.filter((p) => p.included).length}/{document.pages.length} src →{' '}
            <strong className="text-[#1A1A18]">{totalOutputSlices} output pages</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            <input
              type="text"
              placeholder="Range e.g. 1-10, 15"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              className="w-36 rounded-md border border-[#E3DFD6] bg-[#FAF9F6] px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const keep = parsePageRange(rangeText, document.pages.length);
                if (keep.size === 0) return;
                onUpdatePages(document.id, (pages) =>
                  pages.map((p, idx) => ({ ...p, included: keep.has(idx + 1) }))
                );
              }}
              className="rounded-md border border-[#E3DFD6] bg-[#FAF9F6] px-2 py-1 font-medium hover:bg-white"
            >
              Apply Range
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdatePages(document.id, (pages) =>
                pages.map((p) => ({ ...p, included: true }))
              )
            }
            className="flex items-center gap-1 rounded-md border border-[#E3DFD6] px-2 py-1 font-medium hover:bg-[#FAF9F6]"
          >
            <CheckSquare className="h-3.5 w-3.5" /> All
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePages(document.id, (pages) =>
                pages.map((p) => ({ ...p, included: false }))
              )
            }
            className="flex items-center gap-1 rounded-md border border-[#E3DFD6] px-2 py-1 font-medium hover:bg-[#FAF9F6]"
          >
            <Square className="h-3.5 w-3.5" /> None
          </button>
        </div>
      </div>

      {/* Grid of Pages */}
      <div
        className={`grid gap-3 ${
          overviewOrientation === 'landscape'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
        }`}
      >
        {document.pages.map((page, idx) => {
          const overlays = getPreviewSplitOverlays(
            page.width,
            page.height,
            page.extraRotation,
            settings,
            page.isCover
          );
          const isSelected = selectedPageId === page.id;

          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDraggedIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedIdx !== null) {
                  movePage(draggedIdx, idx);
                  setDraggedIdx(null);
                }
              }}
              className={`group flex flex-col rounded-xl border bg-white p-2 transition ${
                isSelected
                  ? 'border-[#C84B31] ring-1 ring-[#C84B31]'
                  : 'border-[#E3DFD6] hover:border-[#B9B2A3]'
              } ${!page.included ? 'opacity-45' : ''}`}
            >
              {/* Frame Preview Matching Overview Orientation */}
              <div
                onClick={() => onSelectPageForPreview(page.id)}
                style={{ aspectRatio: frameAspect }}
                className="relative w-full cursor-pointer overflow-hidden rounded-lg border border-[#E3DFD6] bg-[#F6F4EF]"
              >
                <div className="relative flex h-full w-full items-center justify-center p-1">
                  <div className="relative flex max-h-full max-w-full items-center justify-center">
                    <img
                      src={page.thumbnailUrl}
                      alt={page.label}
                      style={{
                        transform: `rotate(${page.extraRotation}deg)`,
                      }}
                      className="max-h-full max-w-full object-contain shadow-xs transition-transform"
                    />

                    {/* Split Zone Overlay Boxes */}
                    {page.included && overlays.length > 1 && (
                      <div className="pointer-events-none absolute inset-0">
                        {overlays.map((ov) => (
                          <div
                            key={ov.sliceNumber}
                            style={{
                              left: `${ov.x * 100}%`,
                              top: `${ov.y * 100}%`,
                              width: `${ov.w * 100}%`,
                              height: `${ov.h * 100}%`,
                            }}
                            className="absolute border border-dashed border-[#C84B31] bg-[#C84B31]/[0.06]"
                          >
                            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-br bg-[#C84B31] px-1 font-mono text-[10px] font-bold text-white">
                              {ov.sliceNumber}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Top Badges */}
                <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                  <span className="rounded bg-[#1A1A18]/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    #{idx + 1}
                  </span>
                  {page.isCover && (
                    <span className="rounded bg-[#C84B31] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      COVER
                    </span>
                  )}
                </div>

                {overlays.length > 1 && (
                  <span className="absolute right-1.5 bottom-1.5 rounded bg-[#1F2937]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {overlays.length} slices
                  </span>
                )}
              </div>

              {/* Card Controls */}
              <div className="mt-2 flex items-center justify-between gap-1 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1 font-medium text-[#1A1A18]">
                  <input
                    type="checkbox"
                    checked={page.included}
                    onChange={(e) =>
                      onUpdatePages(document.id, (pages) =>
                        pages.map((p) =>
                          p.id === page.id ? { ...p, included: e.target.checked } : p
                        )
                      )
                    }
                    className="h-3.5 w-3.5 rounded accent-[#C84B31]"
                  />
                  <span className="max-w-[75px] truncate">{page.label}</span>
                </label>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="Move left"
                    disabled={idx === 0}
                    onClick={() => movePage(idx, idx - 1)}
                    className="rounded p-1 text-[#5A5852] hover:bg-[#F6F4EF] disabled:opacity-30"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Move right"
                    disabled={idx === document.pages.length - 1}
                    onClick={() => movePage(idx, idx + 1)}
                    className="rounded p-1 text-[#5A5852] hover:bg-[#F6F4EF] disabled:opacity-30"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Rotate +90° CW"
                    onClick={() =>
                      onUpdatePages(document.id, (pages) =>
                        pages.map((p) =>
                          p.id === page.id
                            ? {
                                ...p,
                                extraRotation: ((p.extraRotation + 90) % 360) as
                                  | 0
                                  | 90
                                  | 180
                                  | 270,
                              }
                            : p
                        )
                      )
                    }
                    className="rounded p-1 text-[#5A5852] hover:bg-[#F6F4EF]"
                  >
                    <RotateCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Set as Cover"
                    onClick={() =>
                      onUpdatePages(document.id, (pages) =>
                        pages.map((p) => ({
                          ...p,
                          isCover: p.id === page.id,
                        }))
                      )
                    }
                    className={`rounded p-1 ${
                      page.isCover
                        ? 'text-[#C84B31]'
                        : 'text-[#5A5852] hover:bg-[#F6F4EF]'
                    }`}
                  >
                    <Bookmark className="h-3 w-3 fill-current" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
