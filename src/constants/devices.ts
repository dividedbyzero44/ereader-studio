import type { ConversionSettings, DevicePreset } from '../types/converter';

export const DEVICE_PRESETS: DevicePreset[] = [
  {
    id: 'metalio-4-plus',
    name: 'Metalio E-Ink 4 Plus',
    tagline: 'Primary Target · 4.7" Pocket Manga & Reader',
    portraitWidth: 684,
    portraitHeight: 1216,
    screenInches: 4.7,
    ppi: 297,
    panelInfo: 'ED047TC2_1216 · Native 1216×684 / UI 684×1216 · EPDiy 8-bit · ESP32-S31',
    recommendedFormat: 'xtch',
    supportsGrayscale: true,
    badge: 'Recommended Target',
  },
  {
    id: 'xteink-x4',
    name: 'Xteink X4',
    tagline: '4.26" Ultra-Compact Reader',
    portraitWidth: 480,
    portraitHeight: 800,
    screenInches: 4.26,
    ppi: 220,
    panelInfo: '480×800 Monochrome / 2-bit · CrossPoint / Xteink Native',
    recommendedFormat: 'xtch',
    supportsGrayscale: true,
  },
  {
    id: 'xteink-x3',
    name: 'Xteink X3',
    tagline: '4.26" Classic Mini Reader',
    portraitWidth: 528,
    portraitHeight: 792,
    screenInches: 4.26,
    ppi: 224,
    panelInfo: '528×792 Monochrome / 2-bit · CrossPoint / Xteink Native',
    recommendedFormat: 'xtch',
    supportsGrayscale: true,
  },
  {
    id: 'boox-palma',
    name: 'Boox Palma / Palma 2',
    tagline: '6.13" Phone-Form E-Ink',
    portraitWidth: 824,
    portraitHeight: 1648,
    screenInches: 6.13,
    ppi: 300,
    panelInfo: '824×1648 Carta 1200 · Android / EPUB Fixed-Layout',
    recommendedFormat: 'epub',
    supportsGrayscale: true,
  },
  {
    id: 'kindle-pw',
    name: 'Kindle Paperwhite',
    tagline: '6.8"–7" 300 PPI Carta',
    portraitWidth: 1236,
    portraitHeight: 1648,
    screenInches: 6.8,
    ppi: 300,
    panelInfo: '1236×1648 · 300 PPI · EPUB (Send to Kindle / Calibre)',
    recommendedFormat: 'epub',
    supportsGrayscale: true,
  },
  {
    id: 'kobo-clara',
    name: 'Kobo Clara / Libra',
    tagline: '6" 300 PPI E-Ink',
    portraitWidth: 1072,
    portraitHeight: 1448,
    screenInches: 6.0,
    ppi: 300,
    panelInfo: '1072×1448 · 300 PPI · EPUB / Kepub',
    recommendedFormat: 'epub',
    supportsGrayscale: true,
  },
  {
    id: 'custom',
    name: 'Custom Display',
    tagline: 'Define any exact panel resolution',
    portraitWidth: 684,
    portraitHeight: 1216,
    screenInches: 4.7,
    ppi: 297,
    panelInfo: 'Custom portrait width × height in pixels',
    recommendedFormat: 'xtch',
    supportsGrayscale: true,
    isCustom: true,
  },
];

export function resolveDeviceDimensions(settings: ConversionSettings): {
  preset: DevicePreset;
  portraitWidth: number;
  portraitHeight: number;
  landscapeWidth: number;
  landscapeHeight: number;
  ppi: number;
} {
  const preset =
    DEVICE_PRESETS.find((d) => d.id === settings.deviceId) ?? DEVICE_PRESETS[0];

  const portraitWidth = preset.isCustom
    ? Math.max(120, Math.min(4096, Math.round(settings.customWidth || 684)))
    : preset.portraitWidth;
  const portraitHeight = preset.isCustom
    ? Math.max(120, Math.min(4096, Math.round(settings.customHeight || 1216)))
    : preset.portraitHeight;
  const ppi = preset.isCustom
    ? Math.max(72, Math.min(600, Math.round(settings.customPpi || 297)))
    : preset.ppi;

  return {
    preset,
    portraitWidth,
    portraitHeight,
    landscapeWidth: portraitHeight,
    landscapeHeight: portraitWidth,
    ppi,
  };
}

export const DEFAULT_SETTINGS: ConversionSettings = {
  deviceId: 'metalio-4-plus',
  customWidth: 684,
  customHeight: 1216,
  customPpi: 297,

  outputFormats: {
    epub: false,
    xtc: true,
  },
  xtcBitDepth: '2bit',
  epubImageFormat: 'png',
  epubJpegQuality: 0.9,
  epubApplyDithering: true,
  epubComicProfile: 'eink-16gray',

  orientation: 'portrait',
  landscapeRotation: 'cw90',
  keepCoverPortrait: true,
  readingDirection: 'rtl',
  fitMode: 'contain',
  padColor: 'white',

  splitMode: 'none',
  splitOverlapPercent: 12,
  splitWidePages: true,
  wideAspectThreshold: 1.15,
  includeFullSpread: false,
  webtoonMode: false,

  dithering: 'atkinson',
  autoLevels: true,
  contrast: 12,
  brightness: 0,
  gamma: 1.0,
  sharpen: 15,
  invert: false,

  autoCrop: true,
  autoCropThreshold: 20,
  autoCropPadding: 4,

  showLivePreview: true,
  pdfRenderScale: 2.5,
  preserveXtcLossless: true,
};
