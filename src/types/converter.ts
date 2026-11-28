export type OutputBitDepth = '1bit' | '2bit';
export type OrientationMode = 'portrait' | 'landscape';
export type LandscapeRotation = 'cw90' | 'ccw90' | 'none';
export type ReadingDirection = 'rtl' | 'ltr';
export type FitMode = 'contain' | 'cover';
export type PadColor = 'white' | 'black';
export type SplitMode = 'none' | 'half' | 'thirds';
export type DitheringAlgorithm =
  | 'none'
  | 'floyd-steinberg'
  | 'atkinson'
  | 'sierra-lite'
  | 'ordered';
export type EpubImageFormat = 'png' | 'jpeg';
export type EpubComicProfile =
  | 'eink-16gray'
  | 'eink-4gray'
  | 'eink-1bit'
  | 'full-color';

export interface DevicePreset {
  id: string;
  name: string;
  tagline: string;
  portraitWidth: number;
  portraitHeight: number;
  screenInches: number;
  ppi: number;
  panelInfo: string;
  recommendedFormat: 'xtch' | 'xtc' | 'epub';
  supportsGrayscale: boolean;
  badge?: string;
  isCustom?: boolean;
}

export interface ConversionSettings {
  deviceId: string;
  customWidth: number;
  customHeight: number;
  customPpi: number;

  outputFormats: {
    epub: boolean;
    xtc: boolean;
  };
  xtcBitDepth: OutputBitDepth;
  epubImageFormat: EpubImageFormat;
  epubJpegQuality: number;
  epubApplyDithering: boolean;
  epubComicProfile: EpubComicProfile;

  orientation: OrientationMode;
  landscapeRotation: LandscapeRotation;
  keepCoverPortrait: boolean;
  readingDirection: ReadingDirection;
  fitMode: FitMode;
  padColor: PadColor;

  splitMode: SplitMode;
  splitOverlapPercent: number;
  splitWidePages: boolean;
  wideAspectThreshold: number;
  includeFullSpread: boolean;
  webtoonMode: boolean;

  dithering: DitheringAlgorithm;
  autoLevels: boolean;
  contrast: number;
  brightness: number;
  gamma: number;
  sharpen: number;
  invert: boolean;

  autoCrop: boolean;
  autoCropThreshold: number;
  autoCropPadding: number;

  showLivePreview: boolean;
  pdfRenderScale: number;
  preserveXtcLossless: boolean;
}

export type PageRotation = 0 | 90 | 180 | 270;

export interface PageItem {
  id: string;
  sourceIndex: number;
  label: string;
  width: number;
  height: number;
  included: boolean;
  isCover: boolean;
  extraRotation: PageRotation;
  thumbnailUrl: string;
  epubChapterIdref?: string;
  chapterTitle?: string;
}

export interface LoadedDocumentHandle {
  renderPage: (
    sourceIndex: number,
    minWidth: number,
    minHeight: number
  ) => Promise<HTMLCanvasElement>;
  dispose: () => void;
}

export interface QueuedDocument {
  id: string;
  file: File;
  type: 'pdf' | 'cbz' | 'zip' | 'images' | 'xtc' | 'xtch' | 'epub';
  epubKind?: 'comic' | 'reflowable';
  sourceBytes?: Uint8Array;
  title: string;
  author: string;
  publisher: string;
  language: string;
  pageCount: number;
  pages: PageItem[];
  status: 'loading' | 'ready' | 'converting' | 'done' | 'error';
  error?: string;
  handle?: LoadedDocumentHandle;
}

export interface GeneratedArtifact {
  id: string;
  filename: string;
  format: 'epub' | 'xtc' | 'xtch';
  blob: Blob;
  sizeBytes: number;
  pageCount: number;
  dimensionsLabel: string;
}

export interface ConversionProgress {
  docIndex: number;
  docTotal: number;
  docTitle: string;
  pageIndex: number;
  pageTotal: number;
  sliceIndex: number;
  sliceTotal: number;
  overallPercent: number;
  stageLabel: string;
  previewDataUrl?: string;
  previewWidth?: number;
  previewHeight?: number;
  previewLabel?: string;
}
