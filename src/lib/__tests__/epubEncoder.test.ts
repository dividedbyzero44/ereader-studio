import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildFixedLayoutEpub } from '../epubEncoder';

describe('epubEncoder', () => {
  it('builds a valid Fixed-Layout Comic EPUB 3 archive matching Metalio 684x1216', async () => {
    const dummyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const epubBytes = await buildFixedLayoutEpub(
      [
        {
          filename: 'page-1',
          imageBytes: dummyPng,
          width: 684,
          height: 1216,
          label: 'Cover',
          chapterTitle: 'Chapter 1',
        },
        {
          filename: 'page-2',
          imageBytes: dummyPng,
          width: 684,
          height: 1216,
          label: 'Page 2',
          chapterTitle: 'Chapter 2',
        },
      ],
      {
        title: 'Metalio Comic Test',
        author: 'Tester',
        publisher: 'Ereader Studio',
        language: 'en-US',
        readDirection: 'rtl',
        orientation: 'portrait',
        imageFormat: 'png',
        padColor: 'white',
      }
    );

    const zip = await JSZip.loadAsync(epubBytes);
    const mimetype = await zip.file('mimetype')?.async('string');
    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    const opf = await zip.file('OEBPS/content.opf')?.async('string');
    const nav = await zip.file('OEBPS/nav.xhtml')?.async('string');
    const page1 = await zip.file('OEBPS/pages/page-0001.xhtml')?.async('string');

    expect(mimetype).toBe('application/epub+zip');
    expect(containerXml).toContain('OEBPS/content.opf');
    expect(opf).toContain('page-progression-direction="rtl"');
    expect(opf).toContain('rendition:layout');
    expect(opf).toContain('properties="cover-image"');
    expect(opf).toContain('name="fixed-layout" content="true"');
    expect(opf).toContain('name="original-resolution" content="684x1216"');
    expect(opf).toContain('name="book-type" content="comic"');
    expect(opf).toContain('name="zero-margin" content="true"');
    expect(nav).toContain('Chapter 1');
    expect(nav).toContain('Chapter 2');
    expect(page1).toContain('content="width=684, height=1216"');
    expect(zip.file('OEBPS/images/page-0001.png')).not.toBeNull();
    expect(zip.file('OEBPS/images/page-0002.png')).not.toBeNull();
  });
});
