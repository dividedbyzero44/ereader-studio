import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildFixedLayoutEpub } from '../epubEncoder';
import { parseEpubArchive, repackReflowableEpub, resolveZipPath } from '../epubParser';

describe('epubParser', () => {
  it('resolves relative and encoded zip paths accurately', () => {
    expect(resolveZipPath('OEBPS/pages/page-0001.xhtml', '../images/page%201.png')).toBe(
      'OEBPS/images/page 1.png'
    );
    expect(resolveZipPath('content.opf', './chapters/ch1.xhtml#top')).toBe(
      'chapters/ch1.xhtml'
    );
  });

  it('parses a fixed-layout comic EPUB with metadata, RTL direction, and ordered image pages', async () => {
    const dummyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const epubBytes = await buildFixedLayoutEpub(
      [
        { filename: 'p1', imageBytes: dummyPng, width: 684, height: 1216, label: 'Cover' },
        { filename: 'p2', imageBytes: dummyPng, width: 684, height: 1216, label: 'Page 2' },
      ],
      {
        title: 'Comic EPUB Test',
        author: 'Mangaka',
        publisher: 'Ereader Studio',
        language: 'ja',
        readDirection: 'rtl',
        orientation: 'portrait',
        imageFormat: 'png',
      }
    );

    const parsed = await parseEpubArchive(epubBytes);
    expect(parsed.kind).toBe('comic');
    expect(parsed.title).toBe('Comic EPUB Test');
    expect(parsed.author).toBe('Mangaka');
    expect(parsed.readDirection).toBe('rtl');
    expect(parsed.imagePages).toHaveLength(2);
    expect(parsed.imagePages[0].zipPath).toBe('OEBPS/images/page-0001.png');
    expect(parsed.imagePages[0].isCover).toBe(true);
    expect(parsed.imagePages[1].zipPath).toBe('OEBPS/images/page-0002.png');
  });

  it('parses and repacks a reflowable text EPUB with edited metadata, direction, and chapter order', async () => {
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
    );
    zip.file(
      'OEBPS/content.opf',
      `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:1234</dc:identifier>
    <dc:title>Original Title</dc:title>
    <dc:creator>Original Author</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="ch3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine page-progression-direction="ltr">
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`
    );
    zip.file('OEBPS/ch1.xhtml', '<html><body><h1>Prologue</h1><p>Text 1</p></body></html>');
    zip.file('OEBPS/ch2.xhtml', '<html><body><h1>Chapter One</h1><p>Text 2</p></body></html>');
    zip.file('OEBPS/ch3.xhtml', '<html><body><h1>Epilogue</h1><p>Text 3</p></body></html>');

    const rawBytes = await zip.generateAsync({ type: 'uint8array' });
    const parsed = await parseEpubArchive(rawBytes);
    expect(parsed.kind).toBe('reflowable');
    expect(parsed.chapters.map((c) => c.label)).toEqual([
      'Prologue',
      'Chapter One',
      'Epilogue',
    ]);

    // Edit: rename title/author, flip to RTL, drop ch1, swap ch3 before ch2
    const repacked = await repackReflowableEpub(rawBytes, {
      title: 'Edited Novel',
      author: 'New Author',
      publisher: 'Ereader Studio',
      language: 'vi',
      readDirection: 'rtl',
      orderedIdrefs: ['ch3', 'ch2'],
    });

    const reparsed = await parseEpubArchive(repacked);
    expect(reparsed.kind).toBe('reflowable');
    expect(reparsed.title).toBe('Edited Novel');
    expect(reparsed.author).toBe('New Author');
    expect(reparsed.publisher).toBe('Ereader Studio');
    expect(reparsed.language).toBe('vi');
    expect(reparsed.readDirection).toBe('rtl');
    expect(reparsed.chapters.map((c) => c.idref)).toEqual(['ch3', 'ch2']);
  });
});
