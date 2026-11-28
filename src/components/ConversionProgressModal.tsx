import JSZip from 'jszip';
import { CheckCircle2, Download, Loader2, Package, X } from 'lucide-react';
import type { ConversionProgress, GeneratedArtifact } from '../types/converter';

interface ConversionProgressModalProps {
  isOpen: boolean;
  isConverting: boolean;
  progress: ConversionProgress | null;
  artifacts: GeneratedArtifact[];
  error: string | null;
  showLivePreview: boolean;
  onCancel: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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

export function ConversionProgressModal({
  isOpen,
  isConverting,
  progress,
  artifacts,
  error,
  showLivePreview,
  onCancel,
  onClose,
}: ConversionProgressModalProps) {
  if (!isOpen) return null;

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    for (const art of artifacts) {
      zip.file(art.filename, art.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerDownload(zipBlob, 'Ereader-Studio-Bundle.zip');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3DFD6] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E3DFD6] bg-[#FAF9F6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {isConverting ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#C84B31]" />
            ) : error ? (
              <X className="h-5 w-5 text-red-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            )}
            <h3 className="text-sm font-bold text-[#1A1A18]">
              {isConverting
                ? 'Converting for E-Ink Display...'
                : error
                  ? 'Conversion Failed'
                  : 'Conversion Complete'}
            </h3>
          </div>

          {!isConverting && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[#5A5852] hover:bg-[#E3DFD6]/50"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          {progress && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1A1A18]">
                  {progress.docTitle} ({progress.docIndex + 1}/{progress.docTotal})
                </span>
                <span className="font-mono font-bold text-[#C84B31]">
                  {isConverting ? `${progress.overallPercent}%` : '100%'}
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-none bg-[#EFECE5]">
                <div
                  className="h-full rounded-none bg-[#C84B31] transition-all duration-150"
                  style={{
                    width: `${isConverting ? progress.overallPercent : 100}%`,
                  }}
                />
              </div>

              <div className="flex justify-between text-[11px] text-[#5A5852]">
                <span>{progress.stageLabel}</span>
                <span className="font-mono">
                  Page {progress.pageIndex}/{progress.pageTotal}
                </span>
              </div>
            </div>
          )}

          {/* Live Conversion Preview */}
          {showLivePreview && progress?.previewDataUrl && (
            <div className="rounded-xl border border-[#E3DFD6] bg-[#F6F4EF] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-bold tracking-wider text-[#1A1A18] uppercase">
                  Live Output Frame Preview
                </span>
                <span className="font-mono text-[#5A5852]">
                  {progress.previewLabel}
                </span>
              </div>
              <div className="flex justify-center">
                <img
                  src={progress.previewDataUrl}
                  alt="Live conversion frame"
                  className="pixelated keep-paper-bg max-h-[300px] border border-[#CBC5B9] bg-white object-contain shadow-sm"
                />
              </div>
            </div>
          )}

          {/* Generated Artifacts */}
          {!isConverting && artifacts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
                  Ready to Download ({artifacts.length})
                </h4>
                {artifacts.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F2937] px-3 py-1.5 text-xs font-semibold text-white hover:bg-black"
                  >
                    <Package className="h-3.5 w-3.5" />
                    Download All (.ZIP)
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {artifacts.map((art) => (
                  <div
                    key={art.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E3DFD6] bg-[#FAF9F6] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#1A1A18]">
                        {art.filename}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#5A5852]">
                        <span className="rounded bg-[#1F2937] px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                          .{art.format}
                        </span>
                        <span>{art.dimensionsLabel} px</span>
                        <span>·</span>
                        <span>{art.pageCount} pages</span>
                        <span>·</span>
                        <span>{formatBytes(art.sizeBytes)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => triggerDownload(art.blob, art.filename)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#C84B31] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b03e26]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 border-t border-[#E3DFD6] bg-[#FAF9F6] px-5 py-3">
          {isConverting ? (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[#CBC5B9] bg-white px-4 py-1.5 text-xs font-semibold text-[#1A1A18] hover:bg-gray-50"
            >
              Cancel Conversion
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#1F2937] px-4 py-1.5 text-xs font-semibold text-white hover:bg-black"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
