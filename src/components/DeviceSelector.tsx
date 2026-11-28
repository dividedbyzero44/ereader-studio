import { Check, Cpu, Monitor, Sliders, Tablet } from 'lucide-react';
import { DEVICE_PRESETS, resolveDeviceDimensions } from '../constants/devices';
import type { ConversionSettings } from '../types/converter';

interface DeviceSelectorProps {
  settings: ConversionSettings;
  onChange: (patch: Partial<ConversionSettings>) => void;
}

export function DeviceSelector({ settings, onChange }: DeviceSelectorProps) {
  const resolved = resolveDeviceDimensions(settings);

  return (
    <section
      aria-label="Step 1: Target E-Ink Device"
      className="rounded-xl border border-[#E3DFD6] bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 items-center rounded-md bg-[#C84B31] px-2 text-xs font-bold tracking-wide text-white uppercase">
            Step 1 · Target Device
          </span>
          <h2 className="text-sm font-semibold text-[#1A1A18]">
            Choose your E-Ink reader first — every page is fitted 1:1 to its panel
          </h2>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-[#E3DFD6] bg-[#F6F4EF] px-2.5 py-1 text-xs">
          <Cpu className="h-3.5 w-3.5 text-[#C84B31]" />
          <span className="font-medium text-[#1A1A18]">{resolved.preset.name}:</span>
          <span className="font-mono text-[#5A5852]">
            {resolved.portraitWidth}×{resolved.portraitHeight} portrait ·{' '}
            {resolved.landscapeWidth}×{resolved.landscapeHeight} landscape · {resolved.ppi} PPI
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {DEVICE_PRESETS.map((device) => {
          const isSelected = settings.deviceId === device.id;
          const isMetalio = device.id === 'metalio-4-plus';

          return (
            <button
              key={device.id}
              type="button"
              onClick={() => {
                const patch: Partial<ConversionSettings> = { deviceId: device.id };
                if (device.recommendedFormat === 'epub') {
                  patch.outputFormats = { epub: true, xtc: settings.outputFormats.xtc };
                } else {
                  patch.outputFormats = {
                    epub: settings.outputFormats.epub,
                    xtc: true,
                  };
                  patch.xtcBitDepth = device.recommendedFormat === 'xtch' ? '2bit' : '1bit';
                }
                onChange(patch);
              }}
              className={`group relative flex flex-col justify-between rounded-lg border p-3 text-left transition-all ${
                isSelected
                  ? 'border-[#C84B31] bg-[#C84B31]/[0.04] ring-1 ring-[#C84B31]'
                  : 'border-[#E3DFD6] bg-[#FAF9F6] hover:border-[#B9B2A3] hover:bg-white'
              }`}
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-1">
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
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#C84B31] text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                {isMetalio && (
                  <span className="mb-1.5 inline-block rounded bg-[#1F2937] px-1.5 py-0.5 text-[10px] font-medium text-white">
                    ED047TC2_1216 · 4.7"
                  </span>
                )}

                <p className="line-clamp-2 text-[11px] leading-snug text-[#5A5852]">
                  {device.tagline}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-[#E3DFD6]/80 pt-2 font-mono text-[11px] text-[#1A1A18]">
                <span>
                  {device.isCustom
                    ? `${resolved.portraitWidth}×${resolved.portraitHeight}`
                    : `${device.portraitWidth}×${device.portraitHeight}`}
                </span>
                <span className="text-[#5A5852]">{device.ppi} PPI</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Hardware Spec Strip for Selected Device / Custom Inputs */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F6F4EF] px-3 py-2 text-xs text-[#5A5852]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[#1A1A18]">Panel Spec:</span>
          <span className="font-mono">{resolved.preset.panelInfo}</span>
        </div>

        {resolved.preset.isCustom && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#1A1A18]">
              Width (px)
              <input
                type="number"
                min={120}
                max={4096}
                value={settings.customWidth}
                onChange={(e) =>
                  onChange({ customWidth: Number(e.target.value) || 684 })
                }
                className="w-20 rounded border border-[#E3DFD6] bg-white px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#1A1A18]">
              Height (px)
              <input
                type="number"
                min={120}
                max={4096}
                value={settings.customHeight}
                onChange={(e) =>
                  onChange({ customHeight: Number(e.target.value) || 1216 })
                }
                className="w-20 rounded border border-[#E3DFD6] bg-white px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#1A1A18]">
              PPI
              <input
                type="number"
                min={72}
                max={600}
                value={settings.customPpi}
                onChange={(e) =>
                  onChange({ customPpi: Number(e.target.value) || 297 })
                }
                className="w-16 rounded border border-[#E3DFD6] bg-white px-2 py-1 font-mono text-xs"
              />
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
