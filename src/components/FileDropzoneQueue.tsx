import { FileArchive, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { QueuedDocument } from '../types/converter';

interface FileDropzoneQueueProps {
  documents: QueuedDocument[];
  activeDocId: string | null;
  onAddFiles: (files: FileList | File[]) => void;
  onSelectDoc: (id: string) => void;
  onRemoveDoc: (id: string) => void;
  onUpdateDocMeta: (
    id: string,
    patch: Partial<Pick<QueuedDocument, 'title' | 'author' | 'publisher' | 'language'>>
  ) => void;
}

export function FileDropzoneQueue({
  documents,
  activeDocId,
  onAddFiles,
  onSelectDoc,
  onRemoveDoc,
  onUpdateDocMeta,
}: FileDropzoneQueueProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? documents[0];

  return (
    <div className="space-y-4">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            onAddFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
          dragging
            ? 'border-[#C84B31] bg-[#C84B31]/[0.06]'
            : 'border-[#CBC5B9] bg-[#FAF9F6] hover:border-[#C84B31]/70 hover:bg-white'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.cbz,.zip,.epub,.xtc,.xtch,image/png,image/jpeg,image/webp,image/gif,image/bmp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              onAddFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-none bg-[#C84B31]/10 text-[#C84B31]">
          <Upload className="h-6 w-6" />
        </div>
        <h3 className="text-sm font-bold text-[#1A1A18]">
          Drop PDF, CBZ, ZIP (of PNGs), raw PNG/JPG images, EPUB, or XTC / XTCH here
        </h3>
        <p className="mt-1 text-xs text-[#5A5852]">
          Raw ZIPs & image bundles auto-sort naturally, detect subfolder chapters, and optimize 1:1 for your target e-reader.
        </p>
      </div>

      {/* Queue List */}
      {documents.length > 0 && (
        <div className="rounded-xl border border-[#E3DFD6] bg-white p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h4 className="text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
              Batch Queue ({documents.length})
            </h4>
            <span className="text-[11px] text-[#5A5852]">
              Click a file to inspect pages & edit metadata
            </span>
          </div>

          <div className="space-y-2">
            {documents.map((doc) => {
              const selected = activeDoc?.id === doc.id;
              const includedCount = doc.pages.filter((p) => p.included).length;

              return (
                <div
                  key={doc.id}
                  onClick={() => onSelectDoc(doc.id)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition ${
                    selected
                      ? 'border-[#C84B31] bg-[#C84B31]/[0.04]'
                      : 'border-[#E3DFD6] bg-[#FAF9F6] hover:bg-white'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {doc.type === 'pdf' ? (
                      <FileText className="h-5 w-5 shrink-0 text-[#C84B31]" />
                    ) : (
                      <FileArchive className="h-5 w-5 shrink-0 text-[#1F2937]" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#1A1A18]">
                        {doc.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5A5852]">
                        <span className="uppercase">
                          {doc.type === 'epub'
                            ? `EPUB (${doc.epubKind === 'reflowable' ? 'Text' : 'Comic'})`
                            : doc.type === 'images'
                              ? 'PNG/IMG'
                              : doc.type}
                        </span>
                        <span>·</span>
                        <span>
                          {(doc.file.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                        {doc.status === 'loading' ? (
                          <span className="inline-flex items-center gap-1 text-[#C84B31]">
                            <Loader2 className="h-3 w-3 animate-spin" /> Loading pages...
                          </span>
                        ) : doc.status === 'error' ? (
                          <span className="text-red-600">{doc.error}</span>
                        ) : (
                          <span>
                            {includedCount}/{doc.pageCount} pages included
                            {(() => {
                              const chCount = doc.pages.filter((p) =>
                                Boolean(p.chapterTitle)
                              ).length;
                              return chCount > 0 ? ` · ${chCount} chapters` : '';
                            })()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    title="Remove from queue"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveDoc(doc.id);
                    }}
                    className="rounded p-1.5 text-[#5A5852] hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Metadata Editor for Active Document */}
          {activeDoc && activeDoc.status !== 'loading' && (
            <div className="mt-4 border-t border-[#E3DFD6] pt-4">
              <h4 className="mb-2.5 text-xs font-bold tracking-wider text-[#1A1A18] uppercase">
                Book / Comic Metadata (embedded in EPUB & XTC/XTCH)
              </h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="mb-1 block font-medium text-[#5A5852]">Title</span>
                  <input
                    type="text"
                    value={activeDoc.title}
                    onChange={(e) =>
                      onUpdateDocMeta(activeDoc.id, { title: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1A1A18]"
                  />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-medium text-[#5A5852]">Author / Mangaka</span>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={activeDoc.author}
                    onChange={(e) =>
                      onUpdateDocMeta(activeDoc.id, { author: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1A1A18]"
                  />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-medium text-[#5A5852]">Publisher</span>
                  <input
                    type="text"
                    placeholder="Ereader Studio"
                    value={activeDoc.publisher}
                    onChange={(e) =>
                      onUpdateDocMeta(activeDoc.id, { publisher: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1A1A18]"
                  />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-medium text-[#5A5852]">Language</span>
                  <input
                    type="text"
                    placeholder="en-US"
                    value={activeDoc.language}
                    onChange={(e) =>
                      onUpdateDocMeta(activeDoc.id, { language: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#E3DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1A1A18]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
