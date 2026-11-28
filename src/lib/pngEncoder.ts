export type GrayscalePngBitDepth = 1 | 2 | 4 | 8;

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk, 4, 8 + data.byteLength);
  view.setUint32(8 + data.byteLength, crc, false);
  return chunk;
}

function adler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < data.length; i++) {
    s1 = (s1 + data[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function zlibStoredFallback(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  let offset = 0;
  do {
    const len = Math.min(maxBlock, raw.length - offset);
    const isFinal = offset + len >= raw.length ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(offset, offset + len), pos);
    pos += len;
    offset += len;
  } while (offset < raw.length);

  const adler = adler32(raw);
  const view = new DataView(out.buffer);
  view.setUint32(pos, adler, false);
  return out;
}

async function compressZlib(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate');
      const outputPromise = new Response(cs.readable).arrayBuffer();
      const writer = cs.writable.getWriter();
      void writer.write(new Uint8Array(raw)).then(() => writer.close());
      const buf = await outputPromise;
      return new Uint8Array(buf);
    } catch {
      // Fall back to stored zlib blocks if deflate stream is unavailable
    }
  }
  return zlibStoredFallback(raw);
}

/**
 * Encodes quantized grayscale values [0..255] into a compact true-grayscale PNG (Color Type 0).
 * Significantly smaller than RGBA PNGs and faster for E-Ink firmware decoders (Metalio/Kindle/KOReader).
 */
export async function encodeGrayscalePng(
  gray: Uint8Array,
  width: number,
  height: number,
  bitDepth: GrayscalePngBitDepth
): Promise<Uint8Array> {
  if (width <= 0 || height <= 0) {
    throw new Error('PNG dimensions must be positive.');
  }
  if (gray.length < width * height) {
    throw new Error('Grayscale buffer smaller than width * height.');
  }

  let rowPayloadBytes = width;
  if (bitDepth === 1) rowPayloadBytes = Math.ceil(width / 8);
  else if (bitDepth === 2) rowPayloadBytes = Math.ceil(width / 4);
  else if (bitDepth === 4) rowPayloadBytes = Math.ceil(width / 2);

  const stride = 1 + rowPayloadBytes;
  const rawScanlines = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const dstRow = y * stride;

    if (bitDepth === 8) {
      // Sub filter (type 1) improves deflate compression on smooth 8-bit grayscale
      rawScanlines[dstRow] = 1;
      let prev = 0;
      for (let x = 0; x < width; x++) {
        const val = gray[srcRow + x];
        rawScanlines[dstRow + 1 + x] = (val - prev) & 0xff;
        prev = val;
      }
    } else if (bitDepth === 4) {
      rawScanlines[dstRow] = 0;
      for (let bx = 0; bx < rowPayloadBytes; bx++) {
        const x0 = bx * 2;
        const x1 = x0 + 1;
        const n0 = Math.round((gray[srcRow + x0] * 15) / 255) & 0x0f;
        const n1 =
          x1 < width ? Math.round((gray[srcRow + x1] * 15) / 255) & 0x0f : 0;
        rawScanlines[dstRow + 1 + bx] = (n0 << 4) | n1;
      }
    } else if (bitDepth === 2) {
      rawScanlines[dstRow] = 0;
      for (let bx = 0; bx < rowPayloadBytes; bx++) {
        let packed = 0;
        for (let k = 0; k < 4; k++) {
          const x = bx * 4 + k;
          if (x < width) {
            const q = Math.round((gray[srcRow + x] * 3) / 255) & 0x03;
            packed |= q << (6 - k * 2);
          }
        }
        rawScanlines[dstRow + 1 + bx] = packed;
      }
    } else {
      // 1-bit MSB-first (1 = white, 0 = black)
      rawScanlines[dstRow] = 0;
      for (let bx = 0; bx < rowPayloadBytes; bx++) {
        let packed = 0;
        for (let k = 0; k < 8; k++) {
          const x = bx * 8 + k;
          if (x < width && gray[srcRow + x] >= 128) {
            packed |= 1 << (7 - k);
          }
        }
        rawScanlines[dstRow + 1 + bx] = packed;
      }
    }
  }

  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = bitDepth;
  ihdrData[9] = 0; // Color Type 0 = Grayscale
  ihdrData[10] = 0; // Compression method 0
  ihdrData[11] = 0; // Filter method 0
  ihdrData[12] = 0; // Non-interlaced

  const compressed = await compressZlib(rawScanlines);

  const ihdrChunk = makePngChunk('IHDR', ihdrData);
  const idatChunk = makePngChunk('IDAT', compressed);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let pos = 0;
  out.set(PNG_SIGNATURE, pos);
  pos += PNG_SIGNATURE.length;
  out.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  out.set(idatChunk, pos);
  pos += idatChunk.length;
  out.set(iendChunk, pos);

  return out;
}

export function parsePngHeader(bytes: Uint8Array): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  idatCompressed: Uint8Array;
  allCrcsValid: boolean;
} {
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('Invalid PNG signature');
    }
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts: Uint8Array[] = [];
  let allCrcsValid = true;

  while (pos + 12 <= bytes.length) {
    const len = view.getUint32(pos, false);
    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7]
    );
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    const expectedCrc = view.getUint32(dataEnd, false);
    const actualCrc = crc32(bytes, pos + 4, dataEnd);
    if (expectedCrc !== actualCrc) allCrcsValid = false;

    if (type === 'IHDR' && len === 13) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
    } else if (type === 'IDAT') {
      idatParts.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  const totalIdat = idatParts.reduce((s, p) => s + p.length, 0);
  const idatCompressed = new Uint8Array(totalIdat);
  let offset = 0;
  for (const part of idatParts) {
    idatCompressed.set(part, offset);
    offset += part.length;
  }

  return { width, height, bitDepth, colorType, idatCompressed, allCrcsValid };
}
