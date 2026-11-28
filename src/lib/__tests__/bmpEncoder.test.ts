import { describe, expect, it } from 'vitest';
import { encodeBmp, parseBmpHeader } from '../bmpEncoder';

describe('bmpEncoder', () => {
  it('encodes 24-bit, 8-bit, and 1-bit BMPs at Metalio 684x1216 and odd width 683x10 with valid 4-byte padding', () => {
    const cases: Array<{
      encoding: '24bit' | '8bit' | '1bit';
      w: number;
      h: number;
      expectedBpp: number;
      expectedOffset: number;
    }> = [
      { encoding: '24bit', w: 684, h: 1216, expectedBpp: 24, expectedOffset: 54 },
      { encoding: '24bit', w: 683, h: 10, expectedBpp: 24, expectedOffset: 54 },
      { encoding: '8bit', w: 683, h: 10, expectedBpp: 8, expectedOffset: 54 + 1024 },
      { encoding: '1bit', w: 684, h: 1216, expectedBpp: 1, expectedOffset: 54 + 8 },
    ];

    for (const c of cases) {
      const rgba = new Uint8ClampedArray(c.w * c.h * 4);
      for (let i = 0; i < c.w * c.h; i++) {
        rgba[i * 4] = 200;
        rgba[i * 4 + 1] = 100;
        rgba[i * 4 + 2] = 50;
        rgba[i * 4 + 3] = 255;
      }

      const bmp = encodeBmp(rgba, c.w, c.h, c.encoding);
      const hdr = parseBmpHeader(bmp);
      expect(hdr.magic).toBe('BM');
      expect(hdr.width).toBe(c.w);
      expect(hdr.height).toBe(c.h);
      expect(hdr.bitsPerPixel).toBe(c.expectedBpp);
      expect(hdr.pixelDataOffset).toBe(c.expectedOffset);

      const expectedStride = Math.ceil((c.w * c.expectedBpp) / 32) * 4;
      expect(hdr.fileSize).toBe(c.expectedOffset + expectedStride * c.h);
      expect(bmp.byteLength).toBe(hdr.fileSize);
    }
  });

  it('writes bottom-up BGR pixel data accurately in 24-bit mode', () => {
    // 2x2 image: top-left red (255,0,0), bottom-right blue (0,0,255)
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,   0, 255, 0, 255,
      10, 20, 30, 255,  0, 0, 255, 255,
    ]);
    const bmp = encodeBmp(rgba, 2, 2, '24bit');
    // Row 0 in BMP = bottom row (y=1): (10,20,30) -> BGR 30,20,10; (0,0,255) -> BGR 255,0,0
    // Stride for 2px * 3B = 6 -> padded to 8 bytes
    expect(bmp[54]).toBe(30);
    expect(bmp[55]).toBe(20);
    expect(bmp[56]).toBe(10);
    expect(bmp[57]).toBe(255);
    expect(bmp[58]).toBe(0);
    expect(bmp[59]).toBe(0);
    // Row 1 in BMP = top row (y=0) starts at offset 54 + 8 = 62: (255,0,0) -> BGR 0,0,255
    expect(bmp[62]).toBe(0);
    expect(bmp[63]).toBe(0);
    expect(bmp[64]).toBe(255);
  });
});
