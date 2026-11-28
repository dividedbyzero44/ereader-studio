import type { OutputBitDepth, ReadingDirection } from '../types/converter';

export const XTC_MAGIC = 0x00435458; // "XTC\0"
export const XTCH_MAGIC = 0x48435458; // "XTCH"
export const XTG_MAGIC = 0x00475458; // "XTG\0"
export const XTH_MAGIC = 0x00485458; // "XTH\0"

export interface XtcMetadata {
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  createTime?: number;
  coverPage?: number;
}

export interface XtcEncodedPage {
  blob: Uint8Array;
  width: number;
  height: number;
}

function writeFixedUtf8(
  target: Uint8Array,
  offset: number,
  maxBytes: number,
  value: string
): void {
  const encoder = new TextEncoder();
  const encoded = encoder.encode(value);
  const copyLen = Math.min(encoded.length, maxBytes - 1);
  target.set(encoded.subarray(0, copyLen), offset);
  target[offset + copyLen] = 0;
}

function readFixedUtf8(source: Uint8Array, offset: number, maxBytes: number): string {
  let end = offset;
  const limit = offset + maxBytes;
  while (end < limit && source[end] !== 0) {
    end++;
  }
  return new TextDecoder().decode(source.subarray(offset, end));
}

/**
 * Encodes a 1-bit monochrome page into XTG format.
 * - Header: 22 bytes ("XTG\0", width, height, colorMode=0, compression=0, dataSize, 8B zero)
 * - Pixels: row-major top-to-bottom, left-to-right, 8 pixels per byte, MSB=leftmost
 * - Bit values: 1 = White (>= 128), 0 = Black (< 128)
 * - Uses Math.ceil(width / 8) so widths like 684 (86 bytes/row) are handled accurately.
 */
export function encodeXtgPage(
  gray: Uint8Array,
  width: number,
  height: number
): XtcEncodedPage {
  const rowBytes = Math.ceil(width / 8);
  const dataSize = rowBytes * height;
  const totalBytes = 22 + dataSize;
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  view.setUint32(0x00, XTG_MAGIC, true);
  view.setUint16(0x04, width, true);
  view.setUint16(0x06, height, true);
  view.setUint8(0x08, 0); // monochrome
  view.setUint8(0x09, 0); // uncompressed
  view.setUint32(0x0a, dataSize, true);
  // 0x0E..0x15 remain 0

  const dataOffset = 22;
  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const dstRow = dataOffset + y * rowBytes;
    for (let byteX = 0; byteX < rowBytes; byteX++) {
      let packed = 0;
      const baseX = byteX * 8;
      for (let bit = 0; bit < 8; bit++) {
        const x = baseX + bit;
        // Pad trailing bits past width with white (1)
        const isWhite = x >= width ? true : gray[srcRow + x] >= 128;
        if (isWhite) {
          packed |= 1 << (7 - bit);
        }
      }
      out[dstRow + byteX] = packed;
    }
  }

  return { blob: out, width, height };
}

/**
 * Decodes an XTG page blob back into [0, 255] grayscale values (for verification & tests).
 */
export function decodeXtgPage(blob: Uint8Array): {
  width: number;
  height: number;
  gray: Uint8Array;
} {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const magic = view.getUint32(0x00, true);
  if (magic !== XTG_MAGIC) {
    throw new Error(`Invalid XTG magic: 0x${magic.toString(16)}`);
  }
  const width = view.getUint16(0x04, true);
  const height = view.getUint16(0x06, true);
  const rowBytes = Math.ceil(width / 8);
  const gray = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    const dstRow = y * width;
    const srcRow = 22 + y * rowBytes;
    for (let x = 0; x < width; x++) {
      const b = blob[srcRow + (x >>> 3)];
      const bit = (b >> (7 - (x & 7))) & 1;
      gray[dstRow + x] = bit ? 255 : 0;
    }
  }
  return { width, height, gray };
}

/**
 * Quantizes 0..255 luminance into XTH 2-bit code:
 * - White (255): 0b00 (bit1=0, bit2=0)
 * - Light Gray (170): 0b10 (bit1=1, bit2=0)
 * - Dark Gray (85): 0b01 (bit1=0, bit2=1)
 * - Black (0): 0b11 (bit1=1, bit2=1)
 */
function grayToXthCode(val: number): number {
  if (val >= 213) return 0b00; // White
  if (val >= 128) return 0b10; // Light Gray
  if (val >= 43) return 0b01; // Dark Gray
  return 0b11; // Black
}

function xthCodeToGray(code: number): number {
  switch (code & 0b11) {
    case 0b00:
      return 255;
    case 0b10:
      return 170;
    case 0b01:
      return 85;
    case 0b11:
    default:
      return 0;
  }
}

/**
 * Encodes a 2-bit 4-level grayscale page into XTH format.
 * - Header: 22 bytes ("XTH\0", width, height, colorMode=0, compression=0, dataSize, 8B zero)
 * - Column-major right-to-left (x = width - 1 down to 0), 8 vertical pixels per byte (MSB=topmost)
 * - Plane 1 (bit1) followed sequentially by Plane 2 (bit2)
 * - Uses Math.ceil(height / 8) so landscape heights like 684 (86 bytes/col) work cleanly.
 */
export function encodeXthPage(
  gray: Uint8Array,
  width: number,
  height: number
): XtcEncodedPage {
  const colBytes = Math.ceil(height / 8);
  const planeSize = width * colBytes;
  const dataSize = planeSize * 2;
  const out = new Uint8Array(22 + dataSize);
  const view = new DataView(out.buffer);

  view.setUint32(0x00, XTH_MAGIC, true);
  view.setUint16(0x04, width, true);
  view.setUint16(0x06, height, true);
  view.setUint8(0x08, 0);
  view.setUint8(0x09, 0);
  view.setUint32(0x0a, dataSize, true);

  const plane1Offset = 22;
  const plane2Offset = 22 + planeSize;

  for (let colIdx = 0; colIdx < width; colIdx++) {
    // Right-to-left scan order
    const x = width - 1 - colIdx;
    const colBase = colIdx * colBytes;

    for (let byteY = 0; byteY < colBytes; byteY++) {
      let p1 = 0;
      let p2 = 0;
      const baseY = byteY * 8;
      for (let bit = 0; bit < 8; bit++) {
        const y = baseY + bit;
        // Pad trailing bits past height with White (0b00)
        const code = y >= height ? 0b00 : grayToXthCode(gray[y * width + x]);
        const bit1 = (code >> 1) & 1;
        const bit2 = code & 1;
        const shift = 7 - bit;
        if (bit1) p1 |= 1 << shift;
        if (bit2) p2 |= 1 << shift;
      }
      out[plane1Offset + colBase + byteY] = p1;
      out[plane2Offset + colBase + byteY] = p2;
    }
  }

  return { blob: out, width, height };
}

/**
 * Decodes an XTH page blob back into [0, 85, 170, 255] grayscale values (for verification & tests).
 */
export function decodeXthPage(blob: Uint8Array): {
  width: number;
  height: number;
  gray: Uint8Array;
} {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const magic = view.getUint32(0x00, true);
  if (magic !== XTH_MAGIC) {
    throw new Error(`Invalid XTH magic: 0x${magic.toString(16)}`);
  }
  const width = view.getUint16(0x04, true);
  const height = view.getUint16(0x06, true);
  const colBytes = Math.ceil(height / 8);
  const planeSize = width * colBytes;
  const plane1Offset = 22;
  const plane2Offset = 22 + planeSize;
  const gray = new Uint8Array(width * height);

  for (let colIdx = 0; colIdx < width; colIdx++) {
    const x = width - 1 - colIdx;
    const colBase = colIdx * colBytes;
    for (let y = 0; y < height; y++) {
      const byteY = y >>> 3;
      const shift = 7 - (y & 7);
      const bit1 = (blob[plane1Offset + colBase + byteY] >> shift) & 1;
      const bit2 = (blob[plane2Offset + colBase + byteY] >> shift) & 1;
      gray[y * width + x] = xthCodeToGray((bit1 << 1) | bit2);
    }
  }

  return { width, height, gray };
}

/**
 * Builds an .xtc (1-bit) or .xtch (2-bit) binary container file.
 * - 56-byte XtcHeader
 * - 256-byte XtcMetadata
 * - pageCount * 16-byte Page Index Table
 * - Concatenated XTG / XTH page blobs
 */
export function buildXtcContainer(
  pages: XtcEncodedPage[],
  metadata: XtcMetadata,
  bitDepth: OutputBitDepth,
  readDirection: ReadingDirection
): Uint8Array {
  const pageCount = pages.length;
  const headerSize = 56;
  const metadataSize = 256;
  const indexTableSize = pageCount * 16;

  const metadataOffset = headerSize;
  const pageTableOffset = metadataOffset + metadataSize;
  const dataOffset = pageTableOffset + indexTableSize;

  let totalDataBytes = 0;
  for (const p of pages) {
    totalDataBytes += p.blob.byteLength;
  }

  const totalSize = dataOffset + totalDataBytes;
  const buffer = new Uint8Array(totalSize);
  const view = new DataView(buffer.buffer);

  // 1. 56-byte XtcHeader
  view.setUint32(0x00, bitDepth === '2bit' ? XTCH_MAGIC : XTC_MAGIC, true);
  view.setUint8(0x04, 1); // versionMajor
  view.setUint8(0x05, 0); // versionMinor
  view.setUint16(0x06, pageCount, true);
  view.setUint8(0x08, readDirection === 'rtl' ? 1 : 0);
  view.setUint8(0x09, 1); // hasMetadata
  view.setUint8(0x0a, 0); // hasThumbnails
  view.setUint8(0x0b, 0); // hasChapters
  view.setUint32(0x0c, 0, true); // currentPage
  view.setBigUint64(0x10, BigInt(metadataOffset), true);
  view.setBigUint64(0x18, BigInt(pageTableOffset), true);
  view.setBigUint64(0x20, BigInt(dataOffset), true);
  view.setBigUint64(0x28, 0n, true); // thumbOffset
  view.setUint32(0x30, 0, true); // chapterOffset
  view.setUint32(0x34, 0, true); // padding

  // 2. 256-byte XtcMetadata
  writeFixedUtf8(buffer, metadataOffset + 0x00, 128, metadata.title || 'Untitled');
  writeFixedUtf8(buffer, metadataOffset + 0x80, 64, metadata.author || 'Unknown');
  writeFixedUtf8(buffer, metadataOffset + 0xc0, 32, metadata.publisher || 'Ereader Studio');
  writeFixedUtf8(buffer, metadataOffset + 0xe0, 16, metadata.language || 'en-US');
  const unixNow = metadata.createTime ?? Math.floor(Date.now() / 1000);
  view.setUint32(metadataOffset + 0xf0, unixNow >>> 0, true);
  view.setUint16(
    metadataOffset + 0xf4,
    metadata.coverPage !== undefined ? metadata.coverPage : pageCount > 0 ? 0 : 0xffff,
    true
  );
  view.setUint16(metadataOffset + 0xf6, 0, true); // chapterCount
  view.setBigUint64(metadataOffset + 0xf8, 0n, true);

  // 3. Page Index Table + Page Data
  let cursor = dataOffset;
  for (let i = 0; i < pageCount; i++) {
    const p = pages[i];
    const entryOffset = pageTableOffset + i * 16;
    view.setBigUint64(entryOffset + 0x00, BigInt(cursor), true);
    view.setUint32(entryOffset + 0x08, p.blob.byteLength, true);
    view.setUint16(entryOffset + 0x0c, p.width, true);
    view.setUint16(entryOffset + 0x0e, p.height, true);

    buffer.set(p.blob, cursor);
    cursor += p.blob.byteLength;
  }

  return buffer;
}

/**
 * Decodes either an XTG (1-bit) or XTH (2-bit) page blob automatically by magic bytes.
 */
export function decodeXtcPage(blob: Uint8Array): {
  width: number;
  height: number;
  gray: Uint8Array;
  bitDepth: OutputBitDepth;
} {
  if (blob.byteLength < 22) {
    throw new Error('Truncated XTC page blob (< 22 bytes)');
  }
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const magic = view.getUint32(0x00, true);
  if (magic === XTG_MAGIC) {
    return { ...decodeXtgPage(blob), bitDepth: '1bit' };
  }
  if (magic === XTH_MAGIC) {
    return { ...decodeXthPage(blob), bitDepth: '2bit' };
  }
  throw new Error(`Unsupported XTC page magic: 0x${magic.toString(16)}`);
}

/**
 * Parses an .xtc / .xtch container buffer for validation, inspection, and lossless conversion.
 */
export function parseXtcContainer(buffer: Uint8Array): {
  magic: number;
  bitDepth: OutputBitDepth;
  pageCount: number;
  readDirection: ReadingDirection;
  metadata: XtcMetadata;
  pages: Array<{ offset: number; size: number; width: number; height: number; blob: Uint8Array }>;
} {
  if (buffer.byteLength < 56) {
    throw new Error('Invalid XTC/XTCH file: smaller than 56-byte header.');
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magic = view.getUint32(0x00, true);
  if (magic !== XTC_MAGIC && magic !== XTCH_MAGIC) {
    throw new Error(`Invalid XTC/XTCH magic: 0x${magic.toString(16)}`);
  }

  const pageCount = view.getUint16(0x06, true);
  const readDirByte = view.getUint8(0x08);
  const hasMetadata = view.getUint8(0x09) !== 0;
  const metadataOffset = Number(view.getBigUint64(0x10, true));
  const pageTableOffset = Number(view.getBigUint64(0x18, true));

  const metadata: XtcMetadata =
    hasMetadata && metadataOffset > 0 && metadataOffset + 256 <= buffer.byteLength
      ? {
          title: readFixedUtf8(buffer, metadataOffset + 0x00, 128),
          author: readFixedUtf8(buffer, metadataOffset + 0x80, 64),
          publisher: readFixedUtf8(buffer, metadataOffset + 0xc0, 32),
          language: readFixedUtf8(buffer, metadataOffset + 0xe0, 16),
          createTime: view.getUint32(metadataOffset + 0xf0, true),
          coverPage: view.getUint16(metadataOffset + 0xf4, true),
        }
      : {
          title: '',
          author: '',
          publisher: '',
          language: 'en-US',
          coverPage: 0xffff,
        };

  if (pageTableOffset + pageCount * 16 > buffer.byteLength) {
    throw new Error('Invalid XTC/XTCH file: page index table exceeds file bounds.');
  }

  const pages = [];
  for (let i = 0; i < pageCount; i++) {
    const entryOff = pageTableOffset + i * 16;
    const offset = Number(view.getBigUint64(entryOff + 0x00, true));
    const size = view.getUint32(entryOff + 0x08, true);
    const width = view.getUint16(entryOff + 0x0c, true);
    const height = view.getUint16(entryOff + 0x0e, true);
    if (offset + size > buffer.byteLength) {
      throw new Error(`Invalid XTC/XTCH page ${i + 1}: payload exceeds file bounds.`);
    }
    pages.push({
      offset,
      size,
      width,
      height,
      blob: buffer.subarray(offset, offset + size),
    });
  }

  return {
    magic,
    bitDepth: magic === XTCH_MAGIC ? '2bit' : '1bit',
    pageCount,
    readDirection: readDirByte === 1 ? 'rtl' : 'ltr',
    metadata,
    pages,
  };
}
