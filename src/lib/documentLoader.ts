import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { LoadedDocumentHandle, PageItem } from '../types/converter';
import { grayToRgba } from './imageProcessing';
import { decodeXtcPage, parseXtcContainer } from './xtcEncoder';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

function stripExtension(name: string): string {
  return name.replace(/\.(pdf|cbz|zip|xtc|xtch)$/i, '');
}

function makeThumbCanvas(
  source: HTMLCanvasElement | ImageBitmap | HTMLImageElement,
  srcW: number,
  srcH: number,
  maxSide = 320
): string {
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH, 1));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
  }
  return canvas.toDataURL('image/jpeg', 0.82);
}

export interface LoadedDocumentResult {
  type: 'pdf' | 'cbz' | 'xtc' | 'xtch';
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  pages: PageItem[];
  handle: LoadedDocumentHandle;
}

export async function loadDocumentFile(
  file: File,
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return loadPdfFile(file, onThumbProgress);
  }
  if (lower.endsWith('.cbz') || lower.endsWith('.zip')) {
    return loadCbzFile(file, onThumbProgress);
  }
  if (lower.endsWith('.xtc') || lower.endsWith('.xtch')) {
    return loadXtcFile(file, onThumbProgress);
  }
  throw new Error(
    `Unsupported file type "${file.name}". Please upload a .pdf, .cbz, .xtc, or .xtch file.`
  );
}

async function loadPdfFile(
  file: File,
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  let title = stripExtension(file.name);
  let author = '';
  try {
    const meta = await pdf.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;
    if (info && typeof info.Title === 'string' && info.Title.trim()) {
      title = info.Title.trim();
    }
    if (info && typeof info.Author === 'string' && info.Author.trim()) {
      author = info.Author.trim();
    }
  } catch {
    // Metadata optional
  }

  const total = pdf.numPages;
  const pages: PageItem[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const vp1 = page.getViewport({ scale: 1 });
    const thumbScale = Math.min(1.5, 320 / Math.max(vp1.width, vp1.height, 1));
    const thumbVp = page.getViewport({ scale: thumbScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(thumbVp.width));
    canvas.height = Math.max(1, Math.round(thumbVp.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: thumbVp }).promise;
    }

    const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.82);
    pages.push({
      id: `${file.name}-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
      sourceIndex: i, // 1-based for PDF.js
      label: `Page ${i}`,
      width: Math.round(vp1.width),
      height: Math.round(vp1.height),
      included: true,
      isCover: i === 1,
      extraRotation: 0,
      thumbnailUrl,
    });

    page.cleanup();
    onThumbProgress?.(i, total);
  }

  const handle: LoadedDocumentHandle = {
    async renderPage(sourceIndex: number, minWidth: number, minHeight: number) {
      const page = await pdf.getPage(sourceIndex);
      const vp1 = page.getViewport({ scale: 1 });
      const scaleW = minWidth / Math.max(1, vp1.width);
      const scaleH = minHeight / Math.max(1, vp1.height);
      // Ensure at least 2.0x scale or enough resolution to cover target device without upscaling blur
      const renderScale = Math.min(4.5, Math.max(2.0, scaleW * 1.4, scaleH * 1.4));
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Failed to create 2D canvas context');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      page.cleanup();
      return canvas;
    },
    dispose() {
      void pdf.destroy();
    },
  };

  return {
    type: 'pdf',
    title,
    author,
    pages,
    handle,
  };
}

function getImageMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

async function decodeImageFromBlob(blob: Blob): Promise<{
  width: number;
  height: number;
  drawToCanvas: (canvas: HTMLCanvasElement) => void;
  thumbUrl: string;
}> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode CBZ page image'));
      el.src = url;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const thumbUrl = makeThumbCanvas(img, width, height, 320);
    return {
      width,
      height,
      thumbUrl,
      drawToCanvas(canvas: HTMLCanvasElement) {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0);
        }
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadCbzFile(
  file: File,
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const imageEntries = Object.values(zip.files)
    .filter((entry) => {
      if (entry.dir) return false;
      if (entry.name.startsWith('__MACOSX/')) return false;
      const base = entry.name.split('/').pop() ?? '';
      if (base.startsWith('.')) return false;
      return IMAGE_EXT_REGEX.test(entry.name);
    })
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

  if (imageEntries.length === 0) {
    throw new Error(`No comic images found inside "${file.name}".`);
  }

  const total = imageEntries.length;
  const pages: PageItem[] = [];

  for (let i = 0; i < total; i++) {
    const entry = imageEntries[i];
    const data = await entry.async('uint8array');
    const blob = new Blob([new Uint8Array(data)], {
      type: getImageMimeFromName(entry.name),
    });
    const decoded = await decodeImageFromBlob(blob);
    const shortName = entry.name.split('/').pop() ?? `Page ${i + 1}`;

    pages.push({
      id: `${file.name}-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
      sourceIndex: i, // 0-based into imageEntries
      label: shortName,
      width: decoded.width,
      height: decoded.height,
      included: true,
      isCover: i === 0,
      extraRotation: 0,
      thumbnailUrl: decoded.thumbUrl,
    });
    onThumbProgress?.(i + 1, total);
  }

  const handle: LoadedDocumentHandle = {
    async renderPage(sourceIndex: number) {
      const entry = imageEntries[sourceIndex];
      if (!entry) throw new Error(`Missing CBZ entry index ${sourceIndex}`);
      const data = await entry.async('uint8array');
      const blob = new Blob([new Uint8Array(data)], {
        type: getImageMimeFromName(entry.name),
      });
      const url = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error(`Failed to decode "${entry.name}"`));
          el.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Failed to create 2D canvas context');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        return canvas;
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    dispose() {
      // JSZip holds compressed bytes; cleared when handle goes out of scope
    },
  };

  return {
    type: 'cbz',
    title: stripExtension(file.name),
    author: '',
    pages,
    handle,
  };
}

function grayCanvasFromDecoded(
  gray: Uint8Array,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D canvas context');
  const rgba = grayToRgba(gray);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvas;
}

async function loadXtcFile(
  file: File,
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  const parsed = parseXtcContainer(buffer);

  if (parsed.pageCount === 0) {
    throw new Error(`No pages found inside "${file.name}".`);
  }

  const coverIdx =
    parsed.metadata.coverPage !== undefined &&
    parsed.metadata.coverPage < parsed.pageCount
      ? parsed.metadata.coverPage
      : 0;

  const pages: PageItem[] = [];
  for (let i = 0; i < parsed.pageCount; i++) {
    const entry = parsed.pages[i];
    const decoded = decodeXtcPage(entry.blob);
    const fullCanvas = grayCanvasFromDecoded(decoded.gray, decoded.width, decoded.height);
    const thumbnailUrl = makeThumbCanvas(fullCanvas, decoded.width, decoded.height, 320);

    pages.push({
      id: `${file.name}-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
      sourceIndex: i,
      label: `Page ${i + 1}`,
      width: decoded.width,
      height: decoded.height,
      included: true,
      isCover: i === coverIdx,
      extraRotation: 0,
      thumbnailUrl,
    });
    onThumbProgress?.(i + 1, parsed.pageCount);
  }

  const handle: LoadedDocumentHandle = {
    async renderPage(sourceIndex: number) {
      const entry = parsed.pages[sourceIndex];
      if (!entry) throw new Error(`Missing XTC page index ${sourceIndex}`);
      const decoded = decodeXtcPage(entry.blob);
      return grayCanvasFromDecoded(decoded.gray, decoded.width, decoded.height);
    },
    dispose() {
      // Container buffer is released when handle is discarded
    },
  };

  return {
    type: parsed.bitDepth === '2bit' ? 'xtch' : 'xtc',
    title: parsed.metadata.title?.trim() || stripExtension(file.name),
    author: parsed.metadata.author?.trim() || '',
    publisher: parsed.metadata.publisher?.trim() || undefined,
    language: parsed.metadata.language?.trim() || undefined,
    pages,
    handle,
  };
}
