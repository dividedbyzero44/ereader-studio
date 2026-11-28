import { describe, expect, it } from 'vitest';
import { encodeGrayscalePng, parsePngHeader } from '../pngEncoder';

async function decompressZlib(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const outputPromise = new Response(ds.readable).arrayBuffer();
  const writer = ds.writable.getWriter();
  void writer.write(new Uint8Array(compressed)).then(() => writer.close());
  return new Uint8Array(await outputPromise);
}

describe('pngEncoder', () => {
  it('encodes valid true-grayscale PNGs (1-bit, 2-bit, 4-bit, 8-bit) with valid CRCs and scanline lengths', async () => {
    for (const [w, h, bitDepth] of [
      [684, 1216, 4],
      [683, 17, 1],
      [683, 17, 2],
      [683, 17, 8],
    ] as const) {
      const gray = new Uint8Array(w * h);
      for (let i = 0; i < gray.length; i++) {
        gray[i] = (i * 17) % 256;
      }

      const png = await encodeGrayscalePng(gray, w, h, bitDepth);
      const parsed = parsePngHeader(png);

      expect(parsed.allCrcsValid).toBe(true);
      expect(parsed.width).toBe(w);
      expect(parsed.height).toBe(h);
      expect(parsed.bitDepth).toBe(bitDepth);
      expect(parsed.colorType).toBe(0); // Grayscale

      const raw = await decompressZlib(parsed.idatCompressed);
      const payloadBytes =
        bitDepth === 8 ? w : Math.ceil((w * bitDepth) / 8);
      expect(raw.length).toBe((1 + payloadBytes) * h);
    }
  });
});
