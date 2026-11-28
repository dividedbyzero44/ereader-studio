import type { DitheringAlgorithm, PageRotation } from './converter';

export type WallpaperFileType = 'bmp' | 'png';
export type BmpEncoding = '24bit' | '8bit' | '1bit';
export type WallpaperFit = 'fit' | 'fill' | 'stretch';
export type AlignHorizontal = 'left' | 'center' | 'right';
export type AlignVertical = 'top' | 'center' | 'bottom';
export type ScreenColorMode = 'grayscale' | 'color';
export type ToneDepth = 1 | 2 | 4 | 8;

export interface WallpaperTransform {
  rotation: PageRotation;
  zoom: number;
  panX: number;
  panY: number;
  cropTop: number;
  cropBottom: number;
  cropLeft: number;
  cropRight: number;
}

export interface WallpaperItem {
  id: string;
  file: File;
  name: string;
  width: number;
  height: number;
  objectUrl: string;
  transform: WallpaperTransform;
}

export interface WallpaperSettings {
  deviceId: string;
  screenWidth: number;
  screenHeight: number;
  orientation: 'portrait' | 'landscape';

  fileType: WallpaperFileType;
  bmpEncoding: BmpEncoding;

  fit: WallpaperFit;
  backgroundColor: string;
  alignH: AlignHorizontal;
  alignV: AlignVertical;

  screenColor: ScreenColorMode;

  keepOriginalTone: boolean;
  contrast: number;
  brightness: number;
  gamma: number;
  depth: ToneDepth;
  dithering: DitheringAlgorithm;
  invert: boolean;

  einkSimulation: boolean;
  showBezel: boolean;

  overlayEnabled: boolean;
  overlayText: string;
  overlayPosition: 'bottom' | 'top';
  overlayStyle: 'light' | 'dark';
  overlayFontSize: number;

  filenamePrefix: string;
}

export const DEFAULT_WALLPAPER_TRANSFORM: WallpaperTransform = {
  rotation: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
  cropTop: 0,
  cropBottom: 0,
  cropLeft: 0,
  cropRight: 0,
};

export const DEFAULT_WALLPAPER_SETTINGS: WallpaperSettings = {
  deviceId: 'metalio-4-plus',
  screenWidth: 684,
  screenHeight: 1216,
  orientation: 'portrait',

  fileType: 'bmp',
  bmpEncoding: '24bit',

  fit: 'fill',
  backgroundColor: '#FFFFFF',
  alignH: 'center',
  alignV: 'center',

  screenColor: 'grayscale',

  keepOriginalTone: true,
  contrast: 0,
  brightness: 0,
  gamma: 1.0,
  depth: 4,
  dithering: 'atkinson',
  invert: false,

  einkSimulation: false,
  showBezel: true,

  overlayEnabled: false,
  overlayText: '',
  overlayPosition: 'bottom',
  overlayStyle: 'light',
  overlayFontSize: 20,

  filenamePrefix: '',
};
