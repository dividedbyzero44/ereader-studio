import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildFixedLayoutEpub } from '../epubEncoder';
import {
  buildXtcContainer,
  decodeXtcPage,
  decodeXtgPage,
  decodeXthPage,
  encodeXtgPage,
  encodeXthPage,
  parseXtcContainer,
  XTCH_MAGIC,
  XTC_MAGIC,
  XTG_MAGIC,
  XTH_MAGIC,
} from '../xtcEncoder';

function expectBytesEqual(actual: Uint8Array, expected: Uint8Array) {
  expect(actual.length).toBe(expected.length);
  let mismatch = -1;
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i]) {
      mismatch = i;
      break;
    }
  }
  expect(mismatch).toBe(-1);
}

describe('xtcEncoder', () => {
  it('encodes and decodes 1-bit XTG at Metalio portrait resolution (684x1216, non-multiple-of-8 width)', () => {
    const width = 684;
    const height = 1216;
    const gray = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        gray[y * width + x] = (x + y) % 2 === 0 ? 255 : 0;
      }
    }

    const encoded = encodeXtgPage(gray, width, height);
    const view = new DataView(encoded.blob.buffer);
    expect(view.getUint32(0x00, true)).toBe(XTG_MAGIC);
    expect(view.getUint16(0x04, true)).toBe(684);
    expect(view.getUint16(0x06, true)).toBe(1216);
    // 684 / 8 = 85.5 -> ceil = 86 bytes per row
    expect(view.getUint32(0x0a, true)).toBe(86 * 1216);
    expect(encoded.blob.byteLength).toBe(22 + 86 * 1216);

    const decoded = decodeXtgPage(encoded.blob);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    expectBytesEqual(decoded.gray, gray);
  });

  it('encodes and decodes 2-bit XTH across all 4 grayscale levels at Metalio portrait (684x1216) & native landscape (1216x684)', () => {
    const palette = [0, 85, 170, 255];

    for (const [width, height] of [
      [684, 1216],
      [1216, 684],
      [480, 800],
    ]) {
      const gray = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          gray[y * width + x] = palette[(x * 3 + y) % 4];
        }
      }

      const encoded = encodeXthPage(gray, width, height);
      const view = new DataView(encoded.blob.buffer);
      expect(view.getUint32(0x00, true)).toBe(XTH_MAGIC);
      expect(view.getUint16(0x04, true)).toBe(width);
      expect(view.getUint16(0x06, true)).toBe(height);

      const expectedColBytes = Math.ceil(height / 8);
      expect(view.getUint32(0x0a, true)).toBe(2 * width * expectedColBytes);

      const decoded = decodeXthPage(encoded.blob);
      expect(decoded.width).toBe(width);
      expect(decoded.height).toBe(height);
      expectBytesEqual(decoded.gray, gray);
    }
  });

  it('packs valid 56-byte XTC/XTCH header, 256-byte metadata, and 16-byte page index table', () => {
    const page1 = encodeXthPage(new Uint8Array(684 * 1216).fill(255), 684, 1216);
    const page2 = encodeXthPage(new Uint8Array(684 * 1216).fill(85), 684, 1216);

    const container = buildXtcContainer(
      [page1, page2],
      {
        title: 'Akira Vol. 1',
        author: 'Katsuhiro Otomo',
        publisher: 'InkPress',
        language: 'ja-JP',
        createTime: 1700000000,
        coverPage: 0,
      },
      '2bit',
      'rtl'
    );

    const parsed = parseXtcContainer(container);
    expect(parsed.magic).toBe(XTCH_MAGIC);
    expect(parsed.bitDepth).toBe('2bit');
    expect(parsed.pageCount).toBe(2);
    expect(parsed.readDirection).toBe('rtl');
    expect(parsed.metadata.title).toBe('Akira Vol. 1');
    expect(parsed.metadata.author).toBe('Katsuhiro Otomo');
    expect(parsed.metadata.coverPage).toBe(0);
    expect(parsed.pages).toHaveLength(2);
    expect(parsed.pages[0].width).toBe(684);
    expect(parsed.pages[0].height).toBe(1216);
    expect(parsed.pages[0].offset).toBe(56 + 256 + 2 * 16);

    // Also test 1-bit XTC magic
    const page1bit = encodeXtgPage(new Uint8Array(480 * 800).fill(0), 480, 800);
    const xtc1 = buildXtcContainer(
      [page1bit],
      { title: 'Test 1bit', author: 'Tester' },
      '1bit',
      'ltr'
    );
    const parsed1 = parseXtcContainer(xtc1);
    expect(parsed1.magic).toBe(XTC_MAGIC);
    expect(parsed1.bitDepth).toBe('1bit');
    expect(parsed1.readDirection).toBe('ltr');
  });

  it('auto-detects XTG/XTH via decodeXtcPage, handles hasMetadata=0, and preserves pixels into EPUB', async () => {
    const w = 684;
    const h = 1216;
    const gray = new Uint8Array(w * h);
    const palette = [0, 85, 170, 255];
    for (let i = 0; i < gray.length; i++) {
      gray[i] = palette[i % 4];
    }

    const encoded2 = encodeXthPage(gray, w, h);
    const decoded2 = decodeXtcPage(encoded2.blob);
    expect(decoded2.bitDepth).toBe('2bit');
    expectBytesEqual(decoded2.gray, gray);

    const encoded1 = encodeXtgPage(new Uint8Array(w * h).fill(255), w, h);
    const decoded1 = decodeXtcPage(encoded1.blob);
    expect(decoded1.bitDepth).toBe('1bit');
    expect(decoded1.gray[0]).toBe(255);

    // Test container with hasMetadata = 0
    const container = buildXtcContainer(
      [encoded2],
      { title: 'Lossless Test', author: 'Author' },
      '2bit',
      'rtl'
    );
    const noMetaCopy = new Uint8Array(container);
    const view = new DataView(noMetaCopy.buffer);
    view.setUint8(0x09, 0);
    view.setBigUint64(0x10, 0n, true);
    const parsedNoMeta = parseXtcContainer(noMetaCopy);
    expect(parsedNoMeta.metadata.title).toBe('');
    expect(parsedNoMeta.pages).toHaveLength(1);

    // Round-trip decoded page into Fixed-Layout EPUB preserving exact dimensions
    const roundDecoded = decodeXtcPage(parsedNoMeta.pages[0].blob);
    const epubBytes = await buildFixedLayoutEpub(
      [
        {
          filename: 'page-1',
          imageBytes: roundDecoded.gray,
          width: roundDecoded.width,
          height: roundDecoded.height,
          label: 'Page 1',
        },
      ],
      {
        title: 'Lossless EPUB',
        author: 'Author',
        readDirection: parsedNoMeta.readDirection,
        orientation: 'portrait',
        imageFormat: 'png',
      }
    );
    const zip = await JSZip.loadAsync(epubBytes);
    const opf = await zip.file('OEBPS/content.opf')?.async('string');
    const page1 = await zip.file('OEBPS/pages/page-0001.xhtml')?.async('string');
    expect(opf).toContain('page-progression-direction="rtl"');
    expect(page1).toContain('content="width=684, height=1216"');
  });
});
