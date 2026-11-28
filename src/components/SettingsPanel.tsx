import {
  BookOpen,
  Contrast,
  Crop,
  Eye,
  Play,
  RotateCw,
  Scissors,
  Sparkles,
} from 'lucide-react';
import { DEFAULT_SETTINGS, resolveDeviceDimensions } from '../constants/devices';
import { getTargetFrameDimensions } from '../lib/pageSplitter';
import type {
  ConversionSettings,
  DitheringAlgorithm,
  EpubComicProfile,
  LandscapeRotation,
  SplitMode,
} from '../types/converter';

interface SettingsPanelProps {
  settings: ConversionSettings;
  onChange: (patch: Partial<ConversionSettings>) => void;
  onConvert: () => void;
  canConvert: boolean;
  isConverting: boolean;
  estimatedOutputPages: number;
  readyDocCount: number;
  hasXtcInput: boolean;
}

const DITHER_OPTIONS: Array<{
  value: DitheringAlgorithm;
  label: string;
  hint: string;
}> = [
  { value: 'atkinson', label: 'Atkinson', hint: 'Crisp manga line art & clean whites' },
  {
    value: 'floyd-steinberg',
    label: 'Floyd-Steinberg',
    hint: 'Smooth halftone & photo gradients',
  },
  { value: 'sierra-lite', label: 'Sierra Lite', hint: 'Fast balanced diffusion' },
  { value: 'ordered', label: 'Ordered (Bayer 4×4)', hint: 'Classic comic screentone grid' },
  { value: 'none', label: 'None (Threshold)', hint: 'Sharp hard quantization' },
];

export function SettingsPanel({
  settings,
  onChange,
  onConvert,
  canConvert,
  isConverting,
  estimatedOutputPages,
  readyDocCount,
  hasXtcInput,
}: SettingsPanelProps) {
  const device = resolveDeviceDimensions(settings);
  const frame = getTargetFrameDimensions(settings, false);
  const noFormatSelected = !settings.outputFormats.epub && !settings.outputFormats.xtc;

  return (
    <aside className="flex flex-col gap-3">
      {/* Output Formats */}
      <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
            <BookOpen className="h-4 w-4 text-[#C84B31]" />
            Output Format
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...DEFAULT_SETTINGS,
                deviceId: settings.deviceId,
                customWidth: settings.customWidth,
                customHeight: settings.customHeight,
                customPpi: settings.customPpi,
              })
            }
            className="text-[11px] font-medium text-[#5A5852] underline-offset-2 hover:text-[#1A1A18] hover:underline"
          >
            Reset defaults
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              onChange({
                outputFormats: {
                  ...settings.outputFormats,
                  xtc: !settings.outputFormats.xtc,
                },
              })
            }
            className={`rounded-lg border px-3 py-2 text-left transition ${
              settings.outputFormats.xtc
                ? 'border-[#1F2937] bg-[#1F2937] text-white'
                : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18] hover:border-[#B9B2A3]'
            }`}
          >
            <div className="text-xs font-bold">
              {settings.xtcBitDepth === '2bit' ? '.XTCH (2-bit)' : '.XTC (1-bit)'}
            </div>
            <div
              className={`text-[10px] ${
                settings.outputFormats.xtc ? 'text-gray-300' : 'text-[#5A5852]'
              }`}
            >
              Native Metalio / Xteink
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                outputFormats: {
                  ...settings.outputFormats,
                  epub: !settings.outputFormats.epub,
                },
              })
            }
            className={`rounded-lg border px-3 py-2 text-left transition ${
              settings.outputFormats.epub
                ? 'border-[#1F2937] bg-[#1F2937] text-white'
                : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#1A1A18] hover:border-[#B9B2A3]'
            }`}
          >
            <div className="text-xs font-bold">.EPUB 3</div>
            <div
              className={`text-[10px] ${
                settings.outputFormats.epub ? 'text-gray-300' : 'text-[#5A5852]'
              }`}
            >
              Fixed-Layout Comic
            </div>
          </button>
        </div>

        {settings.outputFormats.xtc && (
          <div className="mt-3 rounded-lg bg-[#F6F4EF] p-2.5">
            <div className="mb-1.5 text-[11px] font-semibold text-[#1A1A18]">
              XTC Bit Depth
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ xtcBitDepth: '2bit' })}
                className={`rounded px-2 py-1.5 text-xs font-medium transition ${
                  settings.xtcBitDepth === '2bit'
                    ? 'bg-white text-[#1A1A18] shadow-xs ring-1 ring-[#C84B31]'
                    : 'text-[#5A5852] hover:bg-white/60'
                }`}
              >
                .xtch · 4-Level Gray
              </button>
              <button
                type="button"
                onClick={() => onChange({ xtcBitDepth: '1bit' })}
                className={`rounded px-2 py-1.5 text-xs font-medium transition ${
                  settings.xtcBitDepth === '1bit'
                    ? 'bg-white text-[#1A1A18] shadow-xs ring-1 ring-[#C84B31]'
                    : 'text-[#5A5852] hover:bg-white/60'
                }`}
              >
                .xtc · 1-bit B&W
              </button>
            </div>
          </div>
        )}

        {settings.outputFormats.epub && (
          <div className="mt-2.5 space-y-2.5 rounded-lg bg-[#F6F4EF] p-2.5">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-[#1A1A18]">
                Comic EPUB Profile
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'eink-16gray', label: 'E-Ink 16-Gray' },
                    { value: 'eink-4gray', label: 'Crisp 4-Gray' },
                    { value: 'eink-1bit', label: '1-bit B&W' },
                    { value: 'full-color', label: 'Full Color' },
                  ] as Array<{ value: EpubComicProfile; label: string }>
                ).map((prof) => {
                  const active =
                    (settings.epubApplyDithering
                      ? settings.epubComicProfile
                      : 'full-color') === prof.value;
                  return (
                    <button
                      key={prof.value}
                      type="button"
                      onClick={() =>
                        onChange({
                          epubComicProfile: prof.value,
                          epubApplyDithering: prof.value !== 'full-color',
                        })
                      }
                      className={`rounded px-2 py-1.5 text-[11px] font-medium transition ${
                        active
                          ? 'bg-white text-[#1A1A18] shadow-xs ring-1 ring-[#C84B31]'
                          : 'text-[#5A5852] hover:bg-white/60'
                      }`}
                    >
                      {prof.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#E3DFD6] pt-2 text-[11px] font-semibold text-[#1A1A18]">
              <span>EPUB Image Codec</span>
              <div className="flex gap-1">
                {(['png', 'jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onChange({ epubImageFormat: fmt })}
                    className={`rounded px-2 py-0.5 uppercase ${
                      settings.epubImageFormat === fmt
                        ? 'bg-[#1F2937] text-white'
                        : 'bg-white text-[#5A5852]'
                    }`}
                  >
                    {fmt === 'png' ? 'Compact PNG' : 'JPEG'}
                  </button>
                ))}
              </div>
            </div>
            {settings.epubImageFormat === 'png' &&
              settings.epubApplyDithering &&
              settings.epubComicProfile !== 'full-color' && (
                <div className="text-[10px] leading-snug text-[#5A5852]">
                  Uses true{' '}
                  {settings.epubComicProfile === 'eink-1bit'
                    ? '1-bit'
                    : settings.epubComicProfile === 'eink-4gray'
                      ? '2-bit'
                      : '4-bit'}{' '}
                  grayscale PNG for smaller files & faster E-Ink page turns.
                </div>
              )}
            {settings.epubImageFormat === 'jpeg' && (
              <label className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#5A5852]">
                <span>JPEG Quality ({Math.round(settings.epubJpegQuality * 100)}%)</span>
                <input
                  type="range"
                  min={0.6}
                  max={1}
                  step={0.05}
                  value={settings.epubJpegQuality}
                  onChange={(e) =>
                    onChange({ epubJpegQuality: Number(e.target.value) })
                  }
                  className="w-28 accent-[#C84B31]"
                />
              </label>
            )}
          </div>
        )}

        {hasXtcInput && settings.outputFormats.epub && !settings.outputFormats.xtc && (
          <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
            <label className="flex cursor-pointer items-start justify-between gap-2">
              <div>
                <div className="font-bold text-emerald-950">
                  Preserve Original XTC Pixels (Lossless PNG)
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-emerald-800">
                  Exports bit-for-bit identical PNG pages at native XTC resolution without re-dithering or scaling. Uncheck to re-fit for the Target Device above.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.preserveXtcLossless}
                onChange={(e) =>
                  onChange({ preserveXtcLossless: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-700"
              />
            </label>
          </div>
        )}

        <div className="mt-3 rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-2 text-[11px]">
          <div className="font-semibold text-[#1A1A18]">
            Exact Display Fit Guaranteed
          </div>
          <div className="mt-0.5 font-mono text-[#5A5852]">
            Page frame: {frame.outputWidth}×{frame.outputHeight} px
            {frame.postRotation !== 0 &&
              ` (rotated ${frame.postRotation}° from ${frame.logicalWidth}×${frame.logicalHeight})`}
          </div>
        </div>
      </div>

      {/* Orientation & Layout */}
      <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
          <RotateCw className="h-4 w-4 text-[#C84B31]" />
          Orientation & Layout
        </h3>

        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F6F4EF] p-1">
          {(['portrait', 'landscape'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ orientation: mode })}
              className={`rounded-md py-1.5 text-xs font-semibold capitalize transition ${
                settings.orientation === mode
                  ? 'bg-white text-[#1A1A18] shadow-xs'
                  : 'text-[#5A5852] hover:text-[#1A1A18]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {settings.orientation === 'landscape' && (
          <div className="mt-3 space-y-2 rounded-lg bg-[#F6F4EF] p-2.5">
            <div className="text-[11px] font-semibold text-[#1A1A18]">
              Landscape Frame Rotation
            </div>
            <div className="grid grid-cols-1 gap-1">
              {(
                [
                  {
                    value: 'cw90',
                    label: `Flip Landscape Clockwise (90° CW → ${device.portraitWidth}×${device.portraitHeight})`,
                  },
                  {
                    value: 'ccw90',
                    label: `Flip Counter-Clockwise (90° CCW → ${device.portraitWidth}×${device.portraitHeight})`,
                  },
                  {
                    value: 'none',
                    label: `Native Landscape (${device.landscapeWidth}×${device.landscapeHeight})`,
                  },
                ] as Array<{ value: LandscapeRotation; label: string }>
              ).map((opt) => (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-[#1A1A18] hover:bg-white/70"
                >
                  <input
                    type="radio"
                    name="landscapeRotation"
                    checked={settings.landscapeRotation === opt.value}
                    onChange={() => onChange({ landscapeRotation: opt.value })}
                    className="accent-[#C84B31]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="mt-3 space-y-2 text-xs">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span className="font-medium text-[#1A1A18]">Keep Cover Portrait</span>
            <input
              type="checkbox"
              checked={settings.keepCoverPortrait}
              onChange={(e) => onChange({ keepCoverPortrait: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>

          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#1A1A18]">Reading Direction</span>
            <div className="flex rounded-md border border-[#E3DFD6] bg-[#FAF9F6] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChange({ readingDirection: 'rtl' })}
                className={`rounded px-2 py-0.5 font-semibold ${
                  settings.readingDirection === 'rtl'
                    ? 'bg-[#1F2937] text-white'
                    : 'text-[#5A5852]'
                }`}
              >
                Manga RTL
              </button>
              <button
                type="button"
                onClick={() => onChange({ readingDirection: 'ltr' })}
                className={`rounded px-2 py-0.5 font-semibold ${
                  settings.readingDirection === 'ltr'
                    ? 'bg-[#1F2937] text-white'
                    : 'text-[#5A5852]'
                }`}
              >
                Western LTR
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#1A1A18]">Panel Fit & Margin</span>
            <div className="flex gap-1 text-[11px]">
              <select
                value={settings.fitMode}
                onChange={(e) =>
                  onChange({ fitMode: e.target.value as 'contain' | 'cover' })
                }
                className="rounded border border-[#E3DFD6] bg-white px-1.5 py-1 text-xs"
              >
                <option value="contain">Contain (No crop)</option>
                <option value="cover">Cover (Fill screen)</option>
              </select>
              <select
                value={settings.padColor}
                onChange={(e) =>
                  onChange({ padColor: e.target.value as 'white' | 'black' })
                }
                className="rounded border border-[#E3DFD6] bg-white px-1.5 py-1 text-xs"
              >
                <option value="white">White pad</option>
                <option value="black">Black pad</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Page Splitting */}
      <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
          <Scissors className="h-4 w-4 text-[#C84B31]" />
          Page Splitting
        </h3>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { value: 'none', label: 'No Split' },
              { value: 'half', label: 'Split Half' },
              { value: 'thirds', label: 'Overlap ⅓' },
            ] as Array<{ value: SplitMode; label: string }>
          ).map((mode) => (
            <button
              key={mode.value}
              type="button"
              onClick={() => onChange({ splitMode: mode.value })}
              className={`rounded-lg border px-2 py-2 text-center text-xs font-semibold transition ${
                settings.splitMode === mode.value
                  ? 'border-[#C84B31] bg-[#C84B31]/10 text-[#C84B31]'
                  : 'border-[#E3DFD6] bg-[#FAF9F6] text-[#5A5852] hover:text-[#1A1A18]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {settings.splitMode !== 'none' && (
          <label className="mt-3 block text-xs">
            <div className="mb-1 flex justify-between font-medium text-[#1A1A18]">
              <span>Overlap Band</span>
              <span className="font-mono text-[#5A5852]">
                {settings.splitOverlapPercent}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={30}
              step={2}
              value={settings.splitOverlapPercent}
              onChange={(e) =>
                onChange({ splitOverlapPercent: Number(e.target.value) })
              }
              className="w-full accent-[#C84B31]"
            />
          </label>
        )}

        <div className="mt-3 space-y-2 border-t border-[#E3DFD6] pt-3 text-xs">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <div>
              <div className="font-medium text-[#1A1A18]">Split Wide Pages</div>
              <div className="text-[11px] text-[#5A5852]">
                Auto-split 2-page comic spreads ({settings.readingDirection.toUpperCase()})
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.splitWidePages}
              onChange={(e) => onChange({ splitWidePages: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>

          {settings.splitWidePages && (
            <label className="flex cursor-pointer items-center justify-between gap-2 pl-2 text-[11px] text-[#5A5852]">
              <span>Also keep full spread overview page</span>
              <input
                type="checkbox"
                checked={settings.includeFullSpread}
                onChange={(e) =>
                  onChange({ includeFullSpread: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-[#C84B31]"
              />
            </label>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-2 pt-1">
            <div>
              <div className="font-medium text-[#1A1A18]">Webtoon / Long-Strip Mode</div>
              <div className="text-[11px] text-[#5A5852]">
                Auto-slice extra-tall PNG strips into device-height pages
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.webtoonMode}
              onChange={(e) => onChange({ webtoonMode: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>
        </div>
      </div>

      {/* Dithering & Image Processing */}
      <div className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
          <Contrast className="h-4 w-4 text-[#C84B31]" />
          Dithering & Tone
        </h3>

        <label className="block text-xs">
          <span className="mb-1 block font-medium text-[#1A1A18]">
            Dithering Algorithm
          </span>
          <select
            value={settings.dithering}
            onChange={(e) =>
              onChange({ dithering: e.target.value as DitheringAlgorithm })
            }
            className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-2 text-xs font-medium text-[#1A1A18]"
          >
            {DITHER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.hint}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-3 space-y-2.5 text-xs">
          <label className="block">
            <div className="mb-0.5 flex justify-between font-medium">
              <span>Contrast</span>
              <span className="font-mono text-[#5A5852]">
                {settings.contrast > 0 ? `+${settings.contrast}` : settings.contrast}
              </span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={2}
              value={settings.contrast}
              onChange={(e) => onChange({ contrast: Number(e.target.value) })}
              className="w-full accent-[#C84B31]"
            />
          </label>

          <label className="block">
            <div className="mb-0.5 flex justify-between font-medium">
              <span>Gamma</span>
              <span className="font-mono text-[#5A5852]">
                {settings.gamma.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.4}
              step={0.05}
              value={settings.gamma}
              onChange={(e) => onChange({ gamma: Number(e.target.value) })}
              className="w-full accent-[#C84B31]"
            />
          </label>

          <label className="block">
            <div className="mb-0.5 flex justify-between font-medium">
              <span>Brightness</span>
              <span className="font-mono text-[#5A5852]">
                {settings.brightness > 0
                  ? `+${settings.brightness}`
                  : settings.brightness}
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={50}
              step={2}
              value={settings.brightness}
              onChange={(e) => onChange({ brightness: Number(e.target.value) })}
              className="w-full accent-[#C84B31]"
            />
          </label>

          <label className="block">
            <div className="mb-0.5 flex justify-between font-medium">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#C84B31]" /> Line Sharpen
              </span>
              <span className="font-mono text-[#5A5852]">{settings.sharpen}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.sharpen}
              onChange={(e) => onChange({ sharpen: Number(e.target.value) })}
              className="w-full accent-[#C84B31]"
            />
          </label>
        </div>

        <div className="mt-3 space-y-2 border-t border-[#E3DFD6] pt-3 text-xs">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <div>
              <div className="font-medium text-[#1A1A18]">Auto-Levels (Clean Paper)</div>
              <div className="text-[11px] text-[#5A5852]">
                Turns off-white scans crisp white & deepens blacks
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoLevels}
              onChange={(e) => onChange({ autoLevels: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-[#1A1A18]">
              <Crop className="h-3.5 w-3.5 text-[#5A5852]" />
              Auto White-Margin Crop
            </span>
            <input
              type="checkbox"
              checked={settings.autoCrop}
              onChange={(e) => onChange({ autoCrop: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>

          {settings.autoCrop && (
            <label className="block pl-5 text-[11px] text-[#5A5852]">
              <div className="flex justify-between">
                <span>Crop Sensitivity</span>
                <span className="font-mono">{settings.autoCropThreshold}</span>
              </div>
              <input
                type="range"
                min={5}
                max={60}
                step={1}
                value={settings.autoCropThreshold}
                onChange={(e) =>
                  onChange({ autoCropThreshold: Number(e.target.value) })
                }
                className="w-full accent-[#C84B31]"
              />
            </label>
          )}

          <label className="flex cursor-pointer items-center justify-between">
            <span className="font-medium text-[#1A1A18]">
              Invert Colors (Dark Mode)
            </span>
            <input
              type="checkbox"
              checked={settings.invert}
              onChange={(e) => onChange({ invert: e.target.checked })}
              className="h-4 w-4 rounded accent-[#C84B31]"
            />
          </label>
        </div>
      </div>

      {/* Live Preview Option + Primary Convert Action */}
      <div className="sticky bottom-3 rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-sm">
        <label className="mb-3 flex cursor-pointer items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-medium text-[#1A1A18]">
            <Eye className="h-3.5 w-3.5 text-[#C84B31]" />
            Show Live Progress Preview
          </span>
          <input
            type="checkbox"
            checked={settings.showLivePreview}
            onChange={(e) => onChange({ showLivePreview: e.target.checked })}
            className="h-4 w-4 rounded accent-[#C84B31]"
          />
        </label>

        {noFormatSelected && (
          <p className="mb-2 text-xs font-medium text-[#C84B31]">
            Select at least one output format (.XTC/.XTCH or .EPUB).
          </p>
        )}

        <button
          type="button"
          disabled={!canConvert || isConverting || noFormatSelected}
          onClick={onConvert}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B31] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#b03e26] disabled:cursor-not-allowed disabled:bg-[#CBC5B9]"
        >
          <Play className="h-4 w-4 fill-current" />
          {isConverting
            ? 'Converting...'
            : readyDocCount > 0
              ? `Convert ${readyDocCount} File${readyDocCount > 1 ? 's' : ''} (~${estimatedOutputPages} pages)`
              : 'Upload PDF or CBZ to Convert'}
        </button>
      </div>
    </aside>
  );
}
