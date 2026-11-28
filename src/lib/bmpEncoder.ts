import type { BmpEncoding } from '../types/wallpaper';

/**
 * Encodes an RGBA pixel buffer into a standard uncompressed Windows BMP file.
 * Supports 24-bit RGB, 8-bit grayscale indexed, and 1-bit monochrome indexed.
 */
export function encodeBmp(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  encoding: BmpEncoding = '24bit'
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error('BMP width and height must be positive');
  }

  const fileHeaderSize = 14;
  const infoHeaderSize = 40;

  let bitsPerPixel = 24;
  let paletteBytes = 0;
  let colorsUsed = 0;

  if (encoding === '8bit') {
    bitsPerPixel = 8;
    colorsUsed = 256;
    paletteBytes = 256 * 4;
  } else if (encoding === '1bit') {
    bitsPerPixel = 1;
    colorsUsed = 2;
    paletteBytes = 2 * 4;
  }

  const rowStride = Math.ceil((width * bitsPerPixel) / 32) * 4;
  const pixelArraySize = rowStride * height;
  const pixelDataOffset = fileHeaderSize + infoHeaderSize + paletteBytes;
  const fileSize = pixelDataOffset + pixelArraySize;

  const out = new Uint8Array(fileSize);
  const view = new DataView(out.buffer);

  // BITMAPFILEHEADER (14 bytes)
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, pixelDataOffset, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, infoHeaderSize, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // Positive = bottom-up DIB
  view.setUint16(26, 1, true); // Planes
  view.setUint16(28, bitsPerPixel, true);
  view.setUint32(30, 0, true); // BI_RGB (uncompressed)
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // ~72 DPI X
  view.setInt32(42, 2835, true); // ~72 DPI Y
  view.setUint32(46, colorsUsed, true);
  view.setUint32(50, colorsUsed, true);

  // Optional Color Palette (BGRA)
  let paletteOffset = fileHeaderSize + infoHeaderSize;
  if (encoding === '8bit') {
    for (let i = 0; i < 256; i++) {
      out[paletteOffset++] = i;
      out[paletteOffset++] = i;
      out[paletteOffset++] = i;
      out[paletteOffset++] = 0;
    }
  } else if (encoding === '1bit') {
    // 0 = Black, 1 = White
    out[paletteOffset++] = 0;
    out[paletteOffset++] = 0;
    out[paletteOffset++] = 0;
    out[paletteOffset++] = 0;
    out[paletteOffset++] = 255;
    out[paletteOffset++] = 255;
    out[paletteOffset++] = 255;
    out[paletteOffset++] = 0;
  }

  // Pixel data (bottom-up scanlines)
  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const srcRow = srcY * width * 4;
    const dstRow = pixelDataOffset + y * rowStride;

    if (encoding === '24bit') {
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 4;
        const d = dstRow + x * 3;
        out[d] = rgba[s + 2]; // B
        out[d + 1] = rgba[s + 1]; // G
        out[d + 2] = rgba[s]; // R
      }
    } else if (encoding === '8bit') {
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 4;
        const luma = Math.round(
          0.299 * rgba[s] + 0.587 * rgba[s + 1] + 0.114 * rgba[s + 2]
        );
        out[dstRow + x] = luma < 0 ? 0 : luma > 255 ? 255 : luma;
      }
    } else {
      // 1-bit MSB-first
      const byteCount = Math.ceil(width / 8);
      for (let bx = 0; bx < byteCount; bx++) {
        let packed = 0;
        const baseX = bx * 8;
        for (let bit = 0; bit < 8; bit++) {
          const x = baseX + bit;
          if (x < width) {
            const s = srcRow + x * 4;
            const luma = 0.299 * rgba[s] + 0.587 * rgba[s + 1] + 0.114 * rgba[s + 2];
            if (luma >= 128) {
              packed |= 1 << (7 - bit);
            }
          }
        }
        out[dstRow + bx] = packed;
      }
    }
  }

  return out;
}

export function parseBmpHeader(bytes: Uint8Array): {
  magic: string;
  fileSize: number;
  pixelDataOffset: number;
  width: number;
  height: number;
  bitsPerPixel: number;
  colorsUsed: number;
} {
  if (bytes.byteLength < 54) {
    throw new Error('Invalid BMP: shorter than 54 bytes');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1]);
  return {
    magic,
    fileSize: view.getUint32(2, true),
    pixelDataOffset: view.getUint32(10, true),
    width: view.getInt32(18, true),
    height: view.getInt32(22, true),
    bitsPerPixel: view.getUint16(28, true),
    colorsUsed: view.getUint32(46, true),
  };
}
