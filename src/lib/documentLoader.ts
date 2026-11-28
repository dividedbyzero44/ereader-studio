import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { LoadedDocumentHandle, PageItem } from '../types/converter';
import { parseEpubArchive } from './epubParser';
import { grayToRgba } from './imageProcessing';
import { decodeXtcPage, parseXtcContainer } from './xtcEncoder';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

function stripExtension(name: string): string {
  return name.replace(/\.(pdf|cbz|zip|epub|xtc|xtch)$/i, '');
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
  type: 'pdf' | 'cbz' | 'zip' | 'images' | 'xtc' | 'xtch' | 'epub';
  epubKind?: 'comic' | 'reflowable';
  sourceBytes?: Uint8Array;
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  pages: PageItem[];
  handle: LoadedDocumentHandle;
}

/**
 * Detects chapter boundaries when a raw .zip / .cbz organizes PNGs into subfolders (e.g. Ch01/001.png).
 */
export function extractSubfolderChapters(paths: string[]): Map<number, string> {
  const chapters = new Map<number, string>();
  if (paths.length === 0) return chapters;

  const splitPaths = paths.map((p) => p.split('/').filter(Boolean));
  // Strip a single common root wrapper directory if every file is nested under it
  let stripCommon = splitPaths.every((parts) => parts.length >= 2);
  if (stripCommon) {
    const firstRoot = splitPaths[0][0];
    stripCommon = splitPaths.every((parts) => parts[0] === firstRoot);
  }
  const normalized = stripCommon
    ? splitPaths.map((parts) => parts.slice(1))
    : splitPaths;

  let prevFolder = '';
  for (let i = 0; i < normalized.length; i++) {
    const parts = normalized[i];
    if (parts.length < 2) continue;
    const folder = parts.slice(0, -1).join(' / ');
    if (folder && folder !== prevFolder) {
      chapters.set(i, folder.replace(/[_]+/g, ' ').trim());
      prevFolder = folder;
    }
  }
  return chapters;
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
  if (lower.endsWith('.epub')) {
    return loadEpubFile(file, onThumbProgress);
  }
  if (lower.endsWith('.xtc') || lower.endsWith('.xtch')) {
    return loadXtcFile(file, onThumbProgress);
  }
  throw new Error(
    `Unsupported file type "${file.name}". Please upload a .pdf, .cbz, .zip, .epub, .xtc, .xtch, or PNG/JPG images.`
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

  const isRawZip = file.name.toLowerCase().endsWith('.zip');
  const total = imageEntries.length;
  const chapterStarts = extractSubfolderChapters(imageEntries.map((e) => e.name));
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
      chapterTitle: chapterStarts.get(i),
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
    type: isRawZip ? 'zip' : 'cbz',
    title: stripExtension(file.name),
    author: '',
    pages,
    handle,
  };
}

/**
 * Bundles raw PNG/JPG/WebP image files directly into a comic document without requiring a .zip first.
 */
export async function loadRawImageFiles(
  files: File[],
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const sorted = [...files]
    .filter((f) => IMAGE_EXT_REGEX.test(f.name) || f.type.startsWith('image/'))
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

  if (sorted.length === 0) {
    throw new Error('No supported image files found.');
  }

  const pages: PageItem[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const imgFile = sorted[i];
    const decoded = await decodeImageFromBlob(imgFile);
    pages.push({
      id: `raw-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
      sourceIndex: i,
      label: imgFile.name,
      width: decoded.width,
      height: decoded.height,
      included: true,
      isCover: i === 0,
      extraRotation: 0,
      thumbnailUrl: decoded.thumbUrl,
    });
    onThumbProgress?.(i + 1, sorted.length);
  }

  const handle: LoadedDocumentHandle = {
    async renderPage(sourceIndex: number) {
      const imgFile = sorted[sourceIndex];
      if (!imgFile) throw new Error(`Missing image index ${sourceIndex}`);
      const url = URL.createObjectURL(imgFile);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error(`Failed to decode "${imgFile.name}"`));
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
      // Released when removed from queue
    },
  };

  const title =
    sorted.length === 1
      ? sorted[0].name.replace(/\.[^.]+$/, '')
      : `Comic Images (${sorted.length} pages)`;

  return {
    type: 'images',
    title,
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

function makeChapterCardCanvas(
  chapterIndex: number,
  chapterTitle: string,
  bookTitle: string,
  width = 342,
  height = 608
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#FAF9F6';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#E3DFD6';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  ctx.fillStyle = '#C84B31';
  ctx.fillRect(28, 36, 96, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 12px ui-monospace, monospace';
  ctx.fillText(`CH ${String(chapterIndex).padStart(2, '0')}`, 38, 52);

  ctx.fillStyle = '#5A5852';
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('REFLOWABLE TEXT CHAPTER', 28, 86);

  ctx.fillStyle = '#1A1A18';
  ctx.font = 'bold 20px ui-sans-serif, system-ui, sans-serif';
  const words = chapterTitle.split(/\s+/);
  let line = '';
  let y = 140;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > width - 56) {
      ctx.fillText(line, 28, y);
      line = word;
      y += 28;
      if (y > height - 90) break;
    } else {
      line = test;
    }
  }
  if (line && y <= height - 90) ctx.fillText(line, 28, y);

  ctx.fillStyle = '#5A5852';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(bookTitle.slice(0, 36), 28, height - 34);
  return canvas;
}

async function loadEpubFile(
  file: File,
  onThumbProgress?: (done: number, total: number) => void
): Promise<LoadedDocumentResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = await parseEpubArchive(bytes);
  const title = parsed.title?.trim() || stripExtension(file.name);

  if (parsed.kind === 'comic') {
    const zip = await JSZip.loadAsync(bytes);
    const total = parsed.imagePages.length;
    const pages: PageItem[] = [];

    for (let i = 0; i < total; i++) {
      const item = parsed.imagePages[i];
      const zipObj = zip.file(item.zipPath);
      if (!zipObj) continue;
      const imgData = await zipObj.async('uint8array');
      const blob = new Blob([new Uint8Array(imgData)], {
        type: getImageMimeFromName(item.zipPath),
      });
      const decoded = await decodeImageFromBlob(blob);

      pages.push({
        id: `${file.name}-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
        sourceIndex: i,
        label: item.label,
        width: decoded.width,
        height: decoded.height,
        included: true,
        isCover: item.isCover,
        extraRotation: 0,
        thumbnailUrl: decoded.thumbUrl,
      });
      onThumbProgress?.(i + 1, total);
    }

    if (pages.length === 0) {
      throw new Error(`No readable image pages found inside "${file.name}".`);
    }

    const handle: LoadedDocumentHandle = {
      async renderPage(sourceIndex: number) {
        const item = parsed.imagePages[sourceIndex];
        if (!item) throw new Error(`Missing EPUB page index ${sourceIndex}`);
        const zipObj = zip.file(item.zipPath);
        if (!zipObj) throw new Error(`Missing EPUB image "${item.zipPath}"`);
        const imgData = await zipObj.async('uint8array');
        const blob = new Blob([new Uint8Array(imgData)], {
          type: getImageMimeFromName(item.zipPath),
        });
        const url = URL.createObjectURL(blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error(`Failed to decode "${item.zipPath}"`));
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
        // Released on removal
      },
    };

    return {
      type: 'epub',
      epubKind: 'comic',
      title,
      author: parsed.author,
      publisher: parsed.publisher || undefined,
      language: parsed.language || undefined,
      pages,
      handle,
    };
  }

  // Reflowable Text EPUB
  const total = parsed.chapters.length;
  if (total === 0) {
    throw new Error(`No chapters or images found inside "${file.name}".`);
  }

  const pages: PageItem[] = parsed.chapters.map((ch, i) => {
    const card = makeChapterCardCanvas(i + 1, ch.label, title);
    onThumbProgress?.(i + 1, total);
    return {
      id: `${file.name}-ch-${i}-${crypto.randomUUID ? crypto.randomUUID() : i}`,
      sourceIndex: i,
      label: ch.label,
      width: card.width,
      height: card.height,
      included: true,
      isCover: i === 0,
      extraRotation: 0,
      thumbnailUrl: card.toDataURL('image/png'),
      epubChapterIdref: ch.idref,
    };
  });

  const handle: LoadedDocumentHandle = {
    async renderPage(sourceIndex: number) {
      const ch = parsed.chapters[sourceIndex];
      return makeChapterCardCanvas(
        sourceIndex + 1,
        ch?.label || `Chapter ${sourceIndex + 1}`,
        title,
        684,
        1216
      );
    },
    dispose() {
      // Released on removal
    },
  };

  return {
    type: 'epub',
    epubKind: 'reflowable',
    sourceBytes: bytes,
    title,
    author: parsed.author,
    publisher: parsed.publisher || undefined,
    language: parsed.language || undefined,
    pages,
    handle,
  };
}
