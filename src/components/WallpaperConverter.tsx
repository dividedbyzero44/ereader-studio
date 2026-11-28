import JSZip from 'jszip';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crop,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  Package,
  Palette,
  RotateCcw,
  RotateCw,
  Sliders,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEVICE_PRESETS } from '../constants/devices';
import { exportWallpaperBlob, renderWallpaperCanvas } from '../lib/wallpaperProcessor';
import type { DitheringAlgorithm, PageRotation } from '../types/converter';
import {
  DEFAULT_WALLPAPER_SETTINGS,
  DEFAULT_WALLPAPER_TRANSFORM,
  type AlignHorizontal,
  type AlignVertical,
  type BmpEncoding,
  type ToneDepth,
  type WallpaperFit,
  type WallpaperItem,
  type WallpaperSettings,
  type WallpaperTransform,
} from '../types/wallpaper';

const BG_SWATCHES = ['#FFFFFF', '#000000', '#E5E7EB', '#F6F4EF'];

const DITHER_OPTIONS: Array<{ value: DitheringAlgorithm; label: string }> = [
  { value: 'atkinson', label: 'Atkinson' },
  { value: 'floyd-steinberg', label: 'Floyd-Steinberg' },
  { value: 'sierra-lite', label: 'Sierra Lite' },
  { value: 'ordered', label: 'Ordered (Bayer 4×4)' },
  { value: 'none', label: 'None' },
];

const ALIGN_GRID: Array<{ h: AlignHorizontal; v: AlignVertical; label: string }> = [
  { h: 'left', v: 'top', label: '↖' },
  { h: 'center', v: 'top', label: '↑' },
  { h: 'right', v: 'top', label: '↗' },
  { h: 'left', v: 'center', label: '←' },
  { h: 'center', v: 'center', label: '•' },
  { h: 'right', v: 'center', label: '→' },
  { h: 'left', v: 'bottom', label: '↙' },
  { h: 'center', v: 'bottom', label: '↓' },
  { h: 'right', v: 'bottom', label: '↘' },
];

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'wallpaper';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export function WallpaperConverter() {
  const [settings, setSettings] = useState<WallpaperSettings>(DEFAULT_WALLPAPER_SETTINGS);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCropControls, setShowCropControls] = useState(false);
  const [items, setItems] = useState<WallpaperItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draggingFiles, setDraggingFiles] = useState(false);

  const [zoomOneToOne, setZoomOneToOne] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const dragPanRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.objectUrl);
      }
    };
  }, []);

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeId) ?? items[0],
    [items, activeId]
  );

  const activePreset = useMemo(
    () =>
      DEVICE_PRESETS.find((d) => d.id === settings.deviceId) ?? DEVICE_PRESETS[0],
    [settings.deviceId]
  );

  const patchSettings = (patch: Partial<WallpaperSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const patchActiveTransform = (patch: Partial<WallpaperTransform>) => {
    if (!activeItem) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === activeItem.id
          ? { ...it, transform: { ...it.transform, ...patch } }
          : it
      )
    );
  };

  const handleApplyTransformToAll = () => {
    if (!activeItem) return;
    const tpl = activeItem.transform;
    setItems((prev) => prev.map((it) => ({ ...it, transform: { ...tpl } })));
  };

  const handleAddImages = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|bmp|gif|avif|svg)$/i.test(f.name)
    );
    const added: WallpaperItem[] = [];

    for (const file of files) {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await loadImageElement(objectUrl);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          objectUrl,
          transform: { ...DEFAULT_WALLPAPER_TRANSFORM },
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
      setActiveId((cur) => cur ?? added[0].id);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.objectUrl);
      const next = prev.filter((i) => i.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    for (const it of items) URL.revokeObjectURL(it.objectUrl);
    setItems([]);
    setActiveId(null);
    setPreviewDataUrl(null);
  };

  // Live preview rendering after every setting or active image transform change
  useEffect(() => {
    if (!activeItem) {
      setPreviewDataUrl(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setRenderingPreview(true);
      try {
        const img = await loadImageElement(activeItem.objectUrl);
        if (cancelled) return;
        const rendered = renderWallpaperCanvas(img, activeItem.transform, settings);
        if (cancelled) return;
        setPreviewDataUrl(rendered.previewCanvas.toDataURL('image/png'));
      } catch {
        if (!cancelled) setPreviewDataUrl(null);
      } finally {
        if (!cancelled) setRenderingPreview(false);
      }
    }, 35);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeItem, settings]);

  // Non-passive mouse wheel zoom on preview canvas
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || !activeItem) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      const nextZoom = Math.max(
        0.25,
        Math.min(4.0, Number((activeItem.transform.zoom + delta).toFixed(2)))
      );
      patchActiveTransform({ zoom: nextZoom });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [activeItem]);

  const handleConvertAll = async () => {
    if (items.length === 0) return;
    setExporting(true);
    setExportProgress({ done: 0, total: items.length });

    try {
      const prefix = settings.filenamePrefix.trim();
      const padDigits = String(items.length).length < 2 ? 2 : String(items.length).length;

      if (items.length === 1) {
        const item = items[0];
        const img = await loadImageElement(item.objectUrl);
        const { exportCanvas } = renderWallpaperCanvas(img, item.transform, settings);
        const { blob, ext } = await exportWallpaperBlob(exportCanvas, settings);
        const outName = prefix
          ? `${prefix}01.${ext}`
          : `${stripExt(item.name)} [${settings.screenWidth}x${settings.screenHeight}].${ext}`;
        triggerDownload(blob, outName);
        setExportProgress({ done: 1, total: 1 });
        return;
      }

      const zip = new JSZip();
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const img = await loadImageElement(item.objectUrl);
        const { exportCanvas } = renderWallpaperCanvas(img, item.transform, settings);
        const { blob, ext } = await exportWallpaperBlob(exportCanvas, settings);
        const num = String(i + 1).padStart(padDigits, '0');
        const outName = prefix
          ? `${prefix}${num}.${ext}`
          : `${num}_${stripExt(item.name)}_${settings.screenWidth}x${settings.screenHeight}.${ext}`;
        zip.file(outName, blob);
        setExportProgress({ done: i + 1, total: items.length });
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = prefix
        ? `${prefix.replace(/[_-]+$/, '')}_wallpapers.zip`
        : `Ereader-Studio-Wallpapers-${settings.screenWidth}x${settings.screenHeight}.zip`;
      triggerDownload(zipBlob, zipName);
    } finally {
      setExporting(false);
      setTimeout(() => setExportProgress(null), 1500);
    }
  };

  return (
    <div className="space-y-4">
      {/* Step 1: Device Choosing */}
      <section className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 items-center rounded-md bg-[#C84B31] px-2 text-xs font-bold tracking-wide text-white uppercase">
              Target Device
            </span>
            <h2 className="text-sm font-semibold text-[#1A1A18]">
              Pick your e-reader to fit the exact wallpaper screen resolution
            </h2>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-[#E3DFD6] bg-[#F6F4EF] px-2.5 py-1 text-xs">
            <Cpu className="h-3.5 w-3.5 text-[#C84B31]" />
            <span className="font-medium text-[#1A1A18]">{activePreset.name}:</span>
            <span className="font-mono text-[#5A5852]">
              {settings.screenWidth}×{settings.screenHeight} px ({settings.orientation})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {DEVICE_PRESETS.map((device) => {
            const isSelected = settings.deviceId === device.id;
            const targetW =
              settings.orientation === 'landscape'
                ? device.portraitHeight
                : device.portraitWidth;
            const targetH =
              settings.orientation === 'landscape'
                ? device.portraitWidth
                : device.portraitHeight;

            return (
              <button
                key={device.id}
                type="button"
                onClick={() =>
                  patchSettings({
                    deviceId: device.id,
                    screenWidth: device.isCustom ? settings.screenWidth : targetW,
                    screenHeight: device.isCustom ? settings.screenHeight : targetH,
                  })
                }
                className={`flex flex-col justify-between rounded-lg border p-3 text-left transition-all ${
                  isSelected
                    ? 'border-[#C84B31] bg-[#C84B31]/[0.04] ring-1 ring-[#C84B31]'
                    : 'border-[#E3DFD6] bg-[#FAF9F6] hover:border-[#B9B2A3] hover:bg-white'
                }`}
              >
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1A18]">
                      {device.isCustom ? (
                        <Sliders className="h-3.5 w-3.5 text-[#5A5852]" />
                      ) : device.screenInches >= 6 ? (
                        <Tablet className="h-3.5 w-3.5 text-[#5A5852]" />
                      ) : (
                        <Monitor className="h-3.5 w-3.5 text-[#C84B31]" />
                      )}
                      <span className="truncate">{device.name}</span>
                    </span>
                    {isSelected && (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-none bg-[#C84B31] text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-1 text-[11px] text-[#5A5852]">
                    {device.tagline}
                  </p>
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-[#E3DFD6]/80 pt-1.5 font-mono text-[11px]">
                  <span>
                    {device.isCustom
                      ? `${settings.screenWidth}×${settings.screenHeight}`
                      : `${targetW}×${targetH}`}
                  </span>
                  <span className="text-[#5A5852]">{device.ppi} PPI</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Wallpaper Studio */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Controls Sidebar */}
        <aside className="flex flex-col gap-3 lg:col-span-4 xl:col-span-3">
          {/* File Type */}
          <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
              <ImageIcon className="h-4 w-4 text-[#C84B31]" />
              File Type
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'bmp', label: 'BMP', hint: 'Standard 24-bit / Indexed' },
                  { value: 'png', label: 'PNG', hint: 'Lossless compressed' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.value}
                  type="button"
                  onClick={() => patchSettings({ fileType: fmt.value })}
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    settings.fileType === fmt.value
                      ? 'border-[#1F2937] bg-[#1F2937] text-white'
                      : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18] hover:border-[#B9B2A3]'
                  }`}
                >
                  <div className="text-xs font-bold">.{fmt.label}</div>
                  <div
                    className={`text-[10px] ${
                      settings.fileType === fmt.value ? 'text-gray-300' : 'text-[#5A5852]'
                    }`}
                  >
                    {fmt.hint}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Image: Fit, Background Colour + (Advanced) Align */}
          <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
              <Palette className="h-4 w-4 text-[#C84B31]" />
              Image
            </h3>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-[#1A1A18]">Fit Mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 'fit', label: 'Fit' },
                      { value: 'fill', label: 'Fill' },
                      { value: 'stretch', label: 'Stretch' },
                    ] as Array<{ value: WallpaperFit; label: string }>
                  ).map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => patchSettings({ fit: m.value })}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                        settings.fit === m.value
                          ? 'border-[#C84B31] bg-[#C84B31]/10 text-[#C84B31]'
                          : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#5A5852] hover:text-[#1A1A18]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#1A1A18]">
                  <span>Background Colour</span>
                  <span className="font-mono text-[#5A5852]">
                    {settings.backgroundColor.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {BG_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={hex}
                      onClick={() => patchSettings({ backgroundColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 rounded-md border transition ${
                        settings.backgroundColor.toUpperCase() === hex
                          ? 'border-[#C84B31] ring-2 ring-[#C84B31]/40'
                          : 'border-[#CBC5B9]'
                      }`}
                    />
                  ))}
                  <label className="ml-auto flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E3DFD6] bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={settings.backgroundColor}
                      onChange={(e) =>
                        patchSettings({ backgroundColor: e.target.value })
                      }
                      className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                </div>
              </div>

              {/* Align (enabled by Advanced button, inside Image section) */}
              {showAdvanced && (
                <div className="border-t border-[#E3DFD6] pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#1A1A18]">
                    <span>Align (Advanced)</span>
                    <span className="font-mono text-[#5A5852]">
                      {settings.alignV}-{settings.alignH}
                    </span>
                  </div>
                  <div className="grid w-32 grid-cols-3 gap-1">
                    {ALIGN_GRID.map((cell) => {
                      const active =
                        settings.alignH === cell.h && settings.alignV === cell.v;
                      return (
                        <button
                          key={`${cell.h}-${cell.v}`}
                          type="button"
                          onClick={() =>
                            patchSettings({ alignH: cell.h, alignV: cell.v })
                          }
                          className={`flex h-8 items-center justify-center rounded border text-xs font-bold transition ${
                            active
                              ? 'border-[#C84B31] bg-[#C84B31] text-white'
                              : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18] hover:bg-white'
                          }`}
                        >
                          {cell.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Crop, Turn Left / Right, Zooming (Per-image + Apply to All) */}
          <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
                <Crop className="h-4 w-4 text-[#C84B31]" />
                Crop, Rotate & Zoom
              </h3>
              {activeItem && (
                <button
                  type="button"
                  onClick={() =>
                    patchActiveTransform({ ...DEFAULT_WALLPAPER_TRANSFORM })
                  }
                  className="text-[11px] font-medium text-[#5A5852] hover:text-[#1A1A18] hover:underline"
                >
                  Reset framing
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!activeItem}
                  onClick={() =>
                    activeItem &&
                    patchActiveTransform({
                      rotation: ((activeItem.transform.rotation + 270) %
                        360) as PageRotation,
                    })
                  }
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-2 font-semibold text-[#1A1A18] hover:bg-white disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Turn Left
                </button>
                <button
                  type="button"
                  disabled={!activeItem}
                  onClick={() =>
                    activeItem &&
                    patchActiveTransform({
                      rotation: ((activeItem.transform.rotation + 90) %
                        360) as PageRotation,
                    })
                  }
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-2 font-semibold text-[#1A1A18] hover:bg-white disabled:opacity-40"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Turn Right
                </button>
              </div>

              <label className="block">
                <div className="mb-1 flex items-center justify-between font-medium">
                  <span>Zoom</span>
                  <span className="font-mono text-[#5A5852]">
                    {activeItem ? `${Math.round(activeItem.transform.zoom * 100)}%` : '100%'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  disabled={!activeItem}
                  value={activeItem?.transform.zoom ?? 1}
                  onChange={(e) =>
                    patchActiveTransform({ zoom: Number(e.target.value) })
                  }
                  className="w-full accent-[#C84B31]"
                />
              </label>

              <button
                type="button"
                disabled={!activeItem}
                onClick={() => setShowCropControls((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1A1A18] hover:bg-white disabled:opacity-40"
              >
                <span className="flex items-center gap-1.5">
                  <Crop className="h-3.5 w-3.5 text-[#C84B31]" />
                  Crop Edges (%)
                </span>
                {showCropControls ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showCropControls && activeItem && (
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F6F4EF] p-2.5 text-[11px]">
                  {(
                    [
                      ['cropTop', 'Top'],
                      ['cropBottom', 'Bottom'],
                      ['cropLeft', 'Left'],
                      ['cropRight', 'Right'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="block">
                      <div className="flex justify-between font-medium">
                        <span>{label}</span>
                        <span className="font-mono">{activeItem.transform[key]}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={45}
                        step={1}
                        value={activeItem.transform[key]}
                        onChange={(e) =>
                          patchActiveTransform({ [key]: Number(e.target.value) })
                        }
                        className="w-full accent-[#C84B31]"
                      />
                    </label>
                  ))}
                </div>
              )}

              {items.length > 1 && activeItem && (
                <button
                  type="button"
                  onClick={handleApplyTransformToAll}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1F2937] bg-white px-3 py-1.5 text-[11px] font-bold text-[#1F2937] hover:bg-[#1F2937] hover:text-white"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Apply Framing to All {items.length} Images
                </button>
              )}
            </div>
          </div>

          {/* Advanced Button */}
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold transition ${
              showAdvanced
                ? 'border-[#1F2937] bg-[#1F2937] text-white'
                : 'border-[#E3DFD6] bg-white text-[#1A1A18] hover:border-[#C84B31]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#C84B31]" />
              Advanced Settings (Screen, Align, Tone, E-Ink Sim)
            </span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showAdvanced && (
            <div className="space-y-3 rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
              {/* Screen: Size & Colour (Grayscale / Colour) */}
              <div>
                <h4 className="mb-2 text-[11px] font-bold tracking-wider text-[#1A1A18] uppercase">
                  Screen
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#5A5852]">Width (px)</span>
                    <input
                      type="number"
                      min={64}
                      max={4096}
                      value={settings.screenWidth}
                      onChange={(e) =>
                        patchSettings({
                          deviceId: 'custom',
                          screenWidth: Math.max(64, Number(e.target.value) || 684),
                        })
                      }
                      className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#5A5852]">Height (px)</span>
                    <input
                      type="number"
                      min={64}
                      max={4096}
                      value={settings.screenHeight}
                      onChange={(e) =>
                        patchSettings({
                          deviceId: 'custom',
                          screenHeight: Math.max(64, Number(e.target.value) || 1216),
                        })
                      }
                      className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-[#F6F4EF] p-1 text-xs">
                  {(['portrait', 'landscape'] as const).map((orient) => (
                    <button
                      key={orient}
                      type="button"
                      onClick={() => {
                        if (settings.orientation === orient) return;
                        patchSettings({
                          orientation: orient,
                          screenWidth: settings.screenHeight,
                          screenHeight: settings.screenWidth,
                        });
                      }}
                      className={`rounded py-1 font-semibold capitalize ${
                        settings.orientation === orient
                          ? 'bg-white text-[#1A1A18] shadow-xs'
                          : 'text-[#5A5852]'
                      }`}
                    >
                      {orient}
                    </button>
                  ))}
                </div>

                <div className="mt-2.5">
                  <div className="mb-1 text-[11px] font-semibold text-[#1A1A18]">
                    Screen Colour
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: 'grayscale', label: 'Grayscale' },
                        { value: 'color', label: 'Colour' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => patchSettings({ screenColor: c.value })}
                        className={`rounded-lg border py-1.5 text-xs font-semibold ${
                          settings.screenColor === c.value
                            ? 'border-[#C84B31] bg-[#C84B31]/10 text-[#C84B31]'
                            : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#5A5852]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Tone: Keep Original Tone, Contrast/Brightness/Gamma, Depth, Dithering, Invert */}
              <div className="space-y-2.5 border-t border-[#E3DFD6] pt-3">
                <h4 className="text-[11px] font-bold tracking-wider text-[#1A1A18] uppercase">
                  Tone & Dithering
                </h4>

                <button
                  type="button"
                  onClick={() =>
                    patchSettings({ keepOriginalTone: !settings.keepOriginalTone })
                  }
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                    settings.keepOriginalTone
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18]'
                  }`}
                >
                  <div>
                    <div className="font-bold">Keep Original Tone</div>
                    <div className="text-[10px] opacity-80">
                      Keeps original exposure; Dithering, Depth, Invert & Colour still apply
                    </div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      settings.keepOriginalTone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#E3DFD6] text-[#5A5852]'
                    }`}
                  >
                    {settings.keepOriginalTone ? 'ON' : 'OFF'}
                  </span>
                </button>

                {!settings.keepOriginalTone && (
                  <div className="space-y-2 rounded-lg bg-[#F6F4EF] p-2.5 text-xs">
                    <label className="block">
                      <div className="flex justify-between font-medium">
                        <span>Contrast</span>
                        <span className="font-mono">{settings.contrast}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={2}
                        value={settings.contrast}
                        onChange={(e) =>
                          patchSettings({ contrast: Number(e.target.value) })
                        }
                        className="w-full accent-[#C84B31]"
                      />
                    </label>
                    <label className="block">
                      <div className="flex justify-between font-medium">
                        <span>Brightness</span>
                        <span className="font-mono">{settings.brightness}</span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        step={2}
                        value={settings.brightness}
                        onChange={(e) =>
                          patchSettings({ brightness: Number(e.target.value) })
                        }
                        className="w-full accent-[#C84B31]"
                      />
                    </label>
                    <label className="block">
                      <div className="flex justify-between font-medium">
                        <span>Gamma</span>
                        <span className="font-mono">{settings.gamma.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.4}
                        step={0.05}
                        value={settings.gamma}
                        onChange={(e) =>
                          patchSettings({ gamma: Number(e.target.value) })
                        }
                        className="w-full accent-[#C84B31]"
                      />
                    </label>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] font-semibold text-[#1A1A18]">
                    Depth
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { value: 1, label: '1-bit' },
                        { value: 2, label: '2-bit' },
                        { value: 4, label: '4-bit' },
                        { value: 8, label: '8-bit' },
                      ] as Array<{ value: ToneDepth; label: string }>
                    ).map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => patchSettings({ depth: d.value })}
                        className={`rounded border py-1 text-[11px] font-semibold ${
                          settings.depth === d.value
                            ? 'border-[#C84B31] bg-[#C84B31]/10 text-[#C84B31]'
                            : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#5A5852]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-xs">
                  <span className="mb-1 block text-[11px] font-semibold text-[#1A1A18]">
                    Dithering
                  </span>
                  <select
                    value={settings.dithering}
                    onChange={(e) =>
                      patchSettings({
                        dithering: e.target.value as DitheringAlgorithm,
                      })
                    }
                    className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium"
                  >
                    {DITHER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex cursor-pointer items-center justify-between text-xs">
                  <span className="font-medium text-[#1A1A18]">Invert Colours</span>
                  <input
                    type="checkbox"
                    checked={settings.invert}
                    onChange={(e) => patchSettings({ invert: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#C84B31]"
                  />
                </label>

                {settings.fileType === 'bmp' && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[#1A1A18]">
                      BMP Encoding
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { value: '24bit', label: '24-bit Std' },
                          { value: '8bit', label: '8-bit Gray' },
                          { value: '1bit', label: '1-bit Mono' },
                        ] as Array<{ value: BmpEncoding; label: string }>
                      ).map((b) => (
                        <button
                          key={b.value}
                          type="button"
                          onClick={() => patchSettings({ bmpEncoding: b.value })}
                          className={`rounded border py-1 text-[11px] font-semibold ${
                            settings.bmpEncoding === b.value
                              ? 'border-[#1F2937] bg-[#1F2937] text-white'
                              : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#5A5852]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* E-Ink Simulation & Optional Sleep-Screen Overlay */}
              <div className="space-y-2 border-t border-[#E3DFD6] pt-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-[#1A1A18]">
                      <Sparkles className="h-3.5 w-3.5 text-[#C84B31]" />
                      E-Ink Simulation
                    </div>
                    <div className="text-[10px] text-[#5A5852]">
                      Preview only — exported file keeps exact pixels
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.einkSimulation}
                    onChange={(e) =>
                      patchSettings({ einkSimulation: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-[#C84B31]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="font-medium text-[#1A1A18]">
                    Sleep-Screen Text Overlay
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.overlayEnabled}
                    onChange={(e) =>
                      patchSettings({ overlayEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-[#C84B31]"
                  />
                </label>

                {settings.overlayEnabled && (
                  <div className="space-y-2 rounded-lg bg-[#F6F4EF] p-2.5 text-[11px]">
                    <input
                      type="text"
                      placeholder="Owner info or quote (e.g. If found, call...)"
                      value={settings.overlayText}
                      onChange={(e) =>
                        patchSettings({ overlayText: e.target.value })
                      }
                      className="w-full rounded border border-[#E3DFD6] bg-white px-2 py-1 text-xs"
                    />
                    <div className="flex gap-2">
                      <select
                        value={settings.overlayPosition}
                        onChange={(e) =>
                          patchSettings({
                            overlayPosition: e.target.value as 'bottom' | 'top',
                          })
                        }
                        className="flex-1 rounded border border-[#E3DFD6] bg-white px-1.5 py-1"
                      >
                        <option value="bottom">Bottom bar</option>
                        <option value="top">Top bar</option>
                      </select>
                      <select
                        value={settings.overlayStyle}
                        onChange={(e) =>
                          patchSettings({
                            overlayStyle: e.target.value as 'light' | 'dark',
                          })
                        }
                        className="flex-1 rounded border border-[#E3DFD6] bg-white px-1.5 py-1"
                      >
                        <option value="light">Light bar</option>
                        <option value="dark">Dark bar</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Export Card */}
          <div className="sticky bottom-3 rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-sm">
            {items.length > 1 && (
              <label className="mb-2.5 block text-xs">
                <span className="mb-1 block text-[11px] font-medium text-[#5A5852]">
                  Batch Filename Prefix (optional)
                </span>
                <input
                  type="text"
                  placeholder="e.g. wallpaper_ → wallpaper_01.bmp"
                  value={settings.filenamePrefix}
                  onChange={(e) =>
                    patchSettings({ filenamePrefix: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs"
                />
              </label>
            )}

            <button
              type="button"
              disabled={items.length === 0 || exporting}
              onClick={handleConvertAll}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B31] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#b03e26] disabled:cursor-not-allowed disabled:bg-[#CBC5B9]"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Exporting {exportProgress?.done ?? 0}/{exportProgress?.total ?? items.length}...
                </>
              ) : items.length > 1 ? (
                <>
                  <Package className="h-4 w-4" />
                  Convert & Download {items.length} (.ZIP)
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  {items.length === 1
                    ? `Convert & Download (.${settings.fileType.toUpperCase()})`
                    : 'Upload Images to Convert'}
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Right Workspace: Multi-Image Dropzone + Queue + Instant Live Preview */}
        <section className="space-y-3 lg:col-span-8 xl:col-span-9">
          {/* Upload Dropzone / Queue Strip */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingFiles(true);
            }}
            onDragLeave={() => setDraggingFiles(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDraggingFiles(false);
              if (e.dataTransfer.files?.length) {
                void handleAddImages(e.dataTransfer.files);
              }
            }}
            className={`rounded-xl border bg-white p-4 transition ${
              draggingFiles
                ? 'border-[#C84B31] bg-[#C84B31]/[0.04]'
                : 'border-[#E3DFD6]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleAddImages(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            {items.length === 0 ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#CBC5B9] bg-[#FAF9F6] p-8 text-center hover:border-[#C84B31]/70 hover:bg-white"
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-none bg-[#C84B31]/10 text-[#C84B31]">
                  <Upload className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-bold text-[#1A1A18]">
                  Drop one or many pictures here, or click to browse
                </h3>
                <p className="mt-1 text-xs text-[#5A5852]">
                  Supports PNG, JPG, WebP, BMP, GIF, AVIF · Batch convert multiple wallpapers at once
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
                    Selected Pictures ({items.length})
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1 font-semibold hover:bg-white"
                    >
                      + Add More
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="rounded-lg border border-[#E3DFD6] px-2.5 py-1 font-medium text-[#5A5852] hover:bg-red-50 hover:text-red-600"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {items.map((item) => {
                    const selected = activeItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => setActiveId(item.id)}
                        className={`group relative flex w-28 shrink-0 cursor-pointer flex-col rounded-lg border p-1.5 transition ${
                          selected
                            ? 'border-[#C84B31] bg-[#C84B31]/[0.05] ring-1 ring-[#C84B31]'
                            : 'border-[#E3DFD6] bg-[#FAF9F6] hover:bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          title="Remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveItem(item.id);
                          }}
                          className="absolute top-1 right-1 z-10 hidden rounded bg-white/90 p-0.5 text-[#5A5852] shadow group-hover:block hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                        <img
                          src={item.objectUrl}
                          alt={item.name}
                          className="h-20 w-full rounded object-cover bg-white"
                        />
                        <div className="mt-1 truncate text-[10px] font-semibold text-[#1A1A18]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[9px] text-[#5A5852]">
                          {item.width}×{item.height}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Live Preview Stage */}
          <div className="rounded-xl border border-[#E3DFD6] bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[#1A1A18]">Live Wallpaper Preview</span>
                <span className="rounded bg-[#F6F4EF] px-2 py-0.5 font-mono text-[11px] text-[#5A5852]">
                  {settings.screenWidth}×{settings.screenHeight} px ·{' '}
                  {settings.fileType.toUpperCase()}
                  {settings.fileType === 'bmp' ? ` (${settings.bmpEncoding})` : ''} ·{' '}
                  {settings.screenColor === 'grayscale' ? 'Grayscale' : 'Colour'} ·{' '}
                  {settings.depth}-bit · {settings.dithering}
                </span>
                {settings.einkSimulation && (
                  <span className="rounded bg-[#1F2937] px-2 py-0.5 text-[10px] font-bold text-white">
                    E-INK SIM
                  </span>
                )}
                {renderingPreview && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C84B31]" />
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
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
                  {zoomOneToOne ? '1:1 Pixel' : 'Fit View'}
                </button>
                <button
                  type="button"
                  onClick={() => patchSettings({ showBezel: !settings.showBezel })}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 font-medium ${
                    settings.showBezel
                      ? 'border-[#1F2937] bg-[#1F2937] text-white'
                      : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Device Bezel
                </button>
              </div>
            </div>

            {!activeItem ? (
              <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl bg-[#EAE6DD] p-8 text-center text-xs text-[#5A5852]">
                Upload an image above to preview your wallpaper at exact{' '}
                <span className="font-mono font-bold text-[#1A1A18]">
                  {settings.screenWidth}×{settings.screenHeight}
                </span>{' '}
                resolution.
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center overflow-auto rounded-xl bg-[#EAE6DD] p-6">
                <p className="mb-2 text-[11px] text-[#5A5852]">
                  Tip: Drag directly on the preview to pan, or scroll wheel to zoom.
                </p>

                <div
                  className={
                    settings.showBezel
                      ? 'rounded-none border-[6px] border-[#262624] bg-[#1A1A18] p-4 shadow-xl'
                      : 'shadow-md'
                  }
                >
                  {settings.showBezel && (
                    <div className="mb-2 flex items-center justify-between px-1 font-mono text-[10px] text-gray-400">
                      <span>{activePreset.name}</span>
                      <span>
                        {settings.screenWidth}×{settings.screenHeight}
                      </span>
                    </div>
                  )}

                  <div
                    ref={previewContainerRef}
                    onMouseDown={(e) => {
                      dragPanRef.current = {
                        startX: e.clientX,
                        startY: e.clientY,
                        origPanX: activeItem.transform.panX,
                        origPanY: activeItem.transform.panY,
                      };
                    }}
                    onMouseMove={(e) => {
                      if (!dragPanRef.current) return;
                      const el = previewContainerRef.current;
                      const scaleFactor = el
                        ? settings.screenWidth / Math.max(1, el.clientWidth)
                        : 1;
                      const dx =
                        (e.clientX - dragPanRef.current.startX) * scaleFactor;
                      const dy =
                        (e.clientY - dragPanRef.current.startY) * scaleFactor;
                      patchActiveTransform({
                        panX: Math.round(dragPanRef.current.origPanX + dx),
                        panY: Math.round(dragPanRef.current.origPanY + dy),
                      });
                    }}
                    onMouseUp={() => {
                      dragPanRef.current = null;
                    }}
                    onMouseLeave={() => {
                      dragPanRef.current = null;
                    }}
                    style={
                      zoomOneToOne
                        ? {
                            width: settings.screenWidth,
                            height: settings.screenHeight,
                          }
                        : {
                            width:
                              settings.screenWidth > settings.screenHeight
                                ? 'min(100%, 560px)'
                                : 'min(100%, 380px)',
                            aspectRatio: `${settings.screenWidth} / ${settings.screenHeight}`,
                          }
                    }
                    className="keep-paper-bg relative cursor-grab overflow-hidden bg-white select-none active:cursor-grabbing"
                  >
                    {previewDataUrl && (
                      <img
                        src={previewDataUrl}
                        alt="Wallpaper preview"
                        draggable={false}
                        className="pixelated block h-full w-full object-contain"
                      />
                    )}
                  </div>

                  {settings.showBezel && (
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
        </section>
      </div>
    </div>
  );
}
