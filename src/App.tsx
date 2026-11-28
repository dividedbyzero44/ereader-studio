import {
  BookMarked,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Moon,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConversionProgressModal } from './components/ConversionProgressModal';
import { DeviceSelector } from './components/DeviceSelector';
import { FileDropzoneQueue } from './components/FileDropzoneQueue';
import { LiveComparePreview } from './components/LiveComparePreview';
import { PageOverview } from './components/PageOverview';
import { SettingsPanel } from './components/SettingsPanel';
import { WallpaperConverter } from './components/WallpaperConverter';
import { DEFAULT_SETTINGS } from './constants/devices';
import { runConversionBatch } from './lib/conversionPipeline';
import { loadDocumentFile, loadRawImageFiles } from './lib/documentLoader';
import { getPreviewSplitOverlays } from './lib/pageSplitter';
import type {
  ConversionProgress,
  ConversionSettings,
  GeneratedArtifact,
  OrientationMode,
  PageItem,
  QueuedDocument,
} from './types/converter';

type AppMode = 'files' | 'wallpaper';
type WorkspaceTab = 'files' | 'overview' | 'preview';

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>('files');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ereader-studio-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('ereader-studio-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);
  const [settings, setSettings] = useState<ConversionSettings>(DEFAULT_SETTINGS);
  const [documents, setDocuments] = useState<QueuedDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('files');
  const [overviewOrientation, setOverviewOrientation] =
    useState<OrientationMode>('portrait');

  const [modalOpen, setModalOpen] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState<ConversionProgress | null>(null);
  const [artifacts, setArtifacts] = useState<GeneratedArtifact[]>([]);
  const [convertError, setConvertError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const patchSettings = (patch: Partial<ConversionSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.orientation) {
        setOverviewOrientation(patch.orientation);
      }
      return next;
    });
  };

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0],
    [documents, activeDocId]
  );

  const selectedPage = useMemo(() => {
    if (!activeDoc || activeDoc.pages.length === 0) return undefined;
    return (
      activeDoc.pages.find((p) => p.id === selectedPageId) ?? activeDoc.pages[0]
    );
  }, [activeDoc, selectedPageId]);

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const allFiles = Array.from(fileList);
    const imageExt = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
    const rawImages = allFiles.filter(
      (f) => imageExt.test(f.name) || f.type.startsWith('image/')
    );
    const docFiles = allFiles.filter(
      (f) => !imageExt.test(f.name) && !f.type.startsWith('image/')
    );

    if (rawImages.length > 0) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const placeholder: QueuedDocument = {
        id,
        file: rawImages[0],
        type: 'images',
        title:
          rawImages.length === 1
            ? rawImages[0].name.replace(/\.[^.]+$/, '')
            : `Comic Images (${rawImages.length} pages)`,
        author: '',
        publisher: 'Ereader Studio',
        language: 'en-US',
        pageCount: rawImages.length,
        pages: [],
        status: 'loading',
      };
      setDocuments((prev) => [...prev, placeholder]);
      setActiveDocId((cur) => cur ?? id);
      setSettings((prev) =>
        prev.outputFormats.epub
          ? prev
          : { ...prev, outputFormats: { ...prev.outputFormats, epub: true } }
      );

      try {
        const loaded = await loadRawImageFiles(rawImages);
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  type: loaded.type,
                  title: loaded.title,
                  author: loaded.author,
                  pageCount: loaded.pages.length,
                  pages: loaded.pages,
                  handle: loaded.handle,
                  status: 'ready',
                }
              : doc
          )
        );
        if (loaded.pages.length > 0) {
          setSelectedPageId((cur) => cur ?? loaded.pages[0].id);
        }
      } catch (err) {
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  status: 'error',
                  error:
                    err instanceof Error ? err.message : 'Failed to load images',
                }
              : doc
          )
        );
      }
    }

    for (const file of docFiles) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const lower = file.name.toLowerCase();
      const docType: QueuedDocument['type'] = lower.endsWith('.pdf')
        ? 'pdf'
        : lower.endsWith('.epub')
          ? 'epub'
          : lower.endsWith('.xtch')
            ? 'xtch'
            : lower.endsWith('.xtc')
              ? 'xtc'
              : lower.endsWith('.zip')
                ? 'zip'
                : 'cbz';
      const placeholder: QueuedDocument = {
        id,
        file,
        type: docType,
        title: file.name.replace(/\.(pdf|cbz|zip|epub|xtc|xtch)$/i, ''),
        author: '',
        publisher: 'Ereader Studio',
        language: 'en-US',
        pageCount: 0,
        pages: [],
        status: 'loading',
      };

      setDocuments((prev) => [...prev, placeholder]);
      setActiveDocId((cur) => cur ?? id);

      if (docType === 'xtc' || docType === 'xtch' || docType === 'epub') {
        setSettings((prev) =>
          prev.outputFormats.epub
            ? prev
            : {
                ...prev,
                outputFormats: { epub: true, xtc: false },
              }
        );
      } else if (docType === 'zip') {
        setSettings((prev) =>
          prev.outputFormats.epub
            ? prev
            : {
                ...prev,
                outputFormats: { ...prev.outputFormats, epub: true },
              }
        );
      }

      try {
        const loaded = await loadDocumentFile(file);
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  type: loaded.type,
                  epubKind: loaded.epubKind,
                  sourceBytes: loaded.sourceBytes,
                  title: loaded.title,
                  author: loaded.author,
                  publisher: loaded.publisher || doc.publisher,
                  language: loaded.language || doc.language,
                  pageCount: loaded.pages.length,
                  pages: loaded.pages,
                  handle: loaded.handle,
                  status: 'ready',
                }
              : doc
          )
        );
        if (loaded.pages.length > 0) {
          setSelectedPageId((cur) => cur ?? loaded.pages[0].id);
        }
      } catch (err) {
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  status: 'error',
                  error:
                    err instanceof Error ? err.message : 'Failed to load document',
                }
              : doc
          )
        );
      }
    }
  };

  const handleRemoveDoc = (id: string) => {
    setDocuments((prev) => {
      const target = prev.find((d) => d.id === id);
      target?.handle?.dispose();
      const remaining = prev.filter((d) => d.id !== id);
      if (activeDocId === id) {
        setActiveDocId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleUpdateDocMeta = (
    id: string,
    patch: Partial<Pick<QueuedDocument, 'title' | 'author' | 'publisher' | 'language'>>
  ) => {
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc))
    );
  };

  const handleUpdatePages = (
    docId: string,
    updater: (pages: PageItem[]) => PageItem[]
  ) => {
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.id === docId ? { ...doc, pages: updater(doc.pages) } : doc
      )
    );
  };

  const readyDocs = documents.filter(
    (d) =>
      (d.status === 'ready' || d.status === 'done') &&
      d.pages.some((p) => p.included)
  );

  const hasXtcInput = documents.some(
    (d) => d.type === 'xtc' || d.type === 'xtch'
  );

  const estimatedOutputPages = useMemo(() => {
    return readyDocs.reduce((total, doc) => {
      const isLosslessXtc =
        (doc.type === 'xtc' || doc.type === 'xtch') &&
        settings.outputFormats.epub &&
        !settings.outputFormats.xtc &&
        settings.preserveXtcLossless;

      return (
        total +
        doc.pages.reduce((docSum, page) => {
          if (!page.included) return docSum;
          if (isLosslessXtc) return docSum + 1;
          return (
            docSum +
            getPreviewSplitOverlays(
              page.width,
              page.height,
              page.extraRotation,
              settings,
              page.isCover
            ).length
          );
        }, 0)
      );
    }, 0);
  }, [readyDocs, settings]);

  const handleConvert = async () => {
    if (readyDocs.length === 0) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setArtifacts([]);
    setConvertError(null);
    setProgress(null);
    setIsConverting(true);
    setModalOpen(true);

    try {
      const out = await runConversionBatch(
        readyDocs,
        settings,
        (prog) => setProgress(prog),
        controller.signal
      );
      setArtifacts(out);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setConvertError('Conversion cancelled.');
      } else {
        setConvertError(
          err instanceof Error ? err.message : 'Unexpected conversion error.'
        );
      }
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#1A1A18]">
      {/* Top Header */}
      <header className="border-b border-[#E3DFD6] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1A1A18] text-white">
              <BookMarked className="h-5 w-5 text-[#C84B31]" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-[#1A1A18]">
                Ereader Studio
              </h1>
              <p className="text-xs text-[#5A5852]">
                E-Ink File Converter & Wallpaper Tool · PDF, CBZ, ZIP (PNGs), EPUB, XTC ↔ EPUB / XTC / XTCH & BMP / PNG
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav
              aria-label="Studio Mode"
              className="flex items-center gap-1 border border-[#E3DFD6] bg-[#F6F4EF] p-1"
            >
              <button
                type="button"
                onClick={() => setAppMode('files')}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition ${
                  appMode === 'files'
                    ? 'bg-[#1F2937] text-white shadow-xs'
                    : 'text-[#5A5852] hover:text-[#1A1A18]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                File Converter
              </button>
              <button
                type="button"
                onClick={() => setAppMode('wallpaper')}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition ${
                  appMode === 'wallpaper'
                    ? 'bg-[#C84B31] text-white shadow-xs'
                    : 'text-[#5A5852] hover:text-[#1A1A18]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Wallpaper Tool
              </button>
            </nav>

            <button
              type="button"
              aria-label="Toggle dark theme"
              onClick={() => setDarkMode((v) => !v)}
              className="flex items-center gap-1.5 border border-[#E3DFD6] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#1A1A18] transition hover:border-[#C84B31]"
            >
              {darkMode ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#C84B31]" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#5A5852]" />
                  Dark
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6">
        <div className={appMode === 'wallpaper' ? '' : 'hidden'}>
          <WallpaperConverter />
        </div>

        <div className={appMode === 'files' ? 'space-y-4' : 'hidden'}>
        {/* Step 1: Target Device First */}
        <DeviceSelector settings={settings} onChange={patchSettings} />

        {/* Main 2-Column Studio */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Settings Column */}
          <div className="lg:col-span-4 xl:col-span-3">
            <SettingsPanel
              settings={settings}
              onChange={patchSettings}
              onConvert={handleConvert}
              canConvert={readyDocs.length > 0}
              isConverting={isConverting}
              estimatedOutputPages={estimatedOutputPages}
              readyDocCount={readyDocs.length}
              hasXtcInput={hasXtcInput}
            />
          </div>

          {/* Right Workspace Column */}
          <div className="space-y-3 lg:col-span-8 xl:col-span-9">
            {/* Workspace Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3DFD6] bg-white p-2">
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('files')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    activeTab === 'files'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-[#5A5852] hover:bg-[#F6F4EF] hover:text-[#1A1A18]'
                  }`}
                >
                  <FolderOpen className="h-4 w-4" />
                  Files & Metadata
                  {documents.length > 0 && (
                    <span className="rounded-none bg-[#C84B31] px-1.5 py-0.5 text-[10px] text-white">
                      {documents.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    activeTab === 'overview'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-[#5A5852] hover:bg-[#F6F4EF] hover:text-[#1A1A18]'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                  Page Overview ({overviewOrientation === 'portrait' ? 'Portrait' : 'Landscape'})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    activeTab === 'preview'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-[#5A5852] hover:bg-[#F6F4EF] hover:text-[#1A1A18]'
                  }`}
                >
                  <Eye className="h-4 w-4" />
                  Before / After Inspector
                </button>
              </div>

              {activeDoc && (
                <div className="px-2 text-xs text-[#5A5852]">
                  Active:{' '}
                  <strong className="text-[#1A1A18]">{activeDoc.title}</strong>
                </div>
              )}
            </div>

            {activeTab === 'files' && (
              <FileDropzoneQueue
                documents={documents}
                activeDocId={activeDoc?.id ?? null}
                onAddFiles={handleAddFiles}
                onSelectDoc={(id) => {
                  setActiveDocId(id);
                  const found = documents.find((d) => d.id === id);
                  if (found?.pages[0]) setSelectedPageId(found.pages[0].id);
                }}
                onRemoveDoc={handleRemoveDoc}
                onUpdateDocMeta={handleUpdateDocMeta}
              />
            )}

            {activeTab === 'overview' && (
              <PageOverview
                document={activeDoc}
                settings={settings}
                overviewOrientation={overviewOrientation}
                onChangeOverviewOrientation={setOverviewOrientation}
                selectedPageId={selectedPage?.id ?? null}
                onSelectPageForPreview={(pageId) => {
                  setSelectedPageId(pageId);
                  setActiveTab('preview');
                }}
                onUpdatePages={handleUpdatePages}
              />
            )}

            {activeTab === 'preview' && (
              <LiveComparePreview
                document={activeDoc}
                page={selectedPage}
                settings={settings}
              />
            )}
          </div>
        </div>
        </div>
      </main>

      <ConversionProgressModal
        isOpen={modalOpen}
        isConverting={isConverting}
        progress={progress}
        artifacts={artifacts}
        error={convertError}
        showLivePreview={settings.showLivePreview}
        onCancel={() => abortControllerRef.current?.abort()}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
