import JSZip from 'jszip';
import type { EpubImageFormat, OrientationMode, ReadingDirection } from '../types/converter';

export interface EpubPageAsset {
  filename: string;
  imageBytes: Uint8Array;
  width: number;
  height: number;
  label: string;
  chapterTitle?: string;
}

export interface EpubBuildOptions {
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  readDirection: ReadingDirection;
  orientation: OrientationMode;
  imageFormat: EpubImageFormat;
  padColor?: 'white' | 'black';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function padNum(n: number): string {
  return String(n).padStart(4, '0');
}

/**
 * Builds a Fixed-Layout (pre-paginated) Comic EPUB 3 archive with exact device viewport dimensions.
 */
export async function buildFixedLayoutEpub(
  pages: EpubPageAsset[],
  options: EpubBuildOptions
): Promise<Uint8Array> {
  const zip = new JSZip();

  // EPUB spec requires 'mimetype' as the very first entry, uncompressed (STORE)
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`
  );

  const bgHex = options.padColor === 'black' ? '#000000' : '#ffffff';

  zip.file(
    'OEBPS/styles/page.css',
    `@page { margin: 0; padding: 0; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: ${bgHex};
}
.page-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
`
  );

  const uuid = `urn:uuid:${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const title = escapeXml(options.title || 'Untitled Comic');
  const author = escapeXml(options.author || 'Unknown');
  const publisher = escapeXml(options.publisher || 'Ereader Studio');
  const language = escapeXml(options.language || 'en');
  const mediaType = options.imageFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = options.imageFormat === 'jpeg' ? 'jpg' : 'png';
  const renditionOrientation =
    options.orientation === 'landscape' ? 'landscape' : 'portrait';

  const manifestItems: string[] = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `    <item id="css" href="styles/page.css" media-type="text/css"/>`,
  ];
  const spineItems: string[] = [];
  const navItems: string[] = [];
  const ncxPoints: string[] = [];

  const hasExplicitChapters = pages.some((p) => Boolean(p.chapterTitle));
  let playOrder = 1;

  pages.forEach((p, idx) => {
    const num = padNum(idx + 1);
    const imgId = `img-${num}`;
    const pageId = `page-${num}`;
    const imgHref = `images/page-${num}.${ext}`;
    const pageHref = `pages/page-${num}.xhtml`;
    const isCover = idx === 0;

    zip.file(`OEBPS/${imgHref}`, p.imageBytes);

    zip.file(
      `OEBPS/${pageHref}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(p.label || `Page ${idx + 1}`)}</title>
  <meta name="viewport" content="width=${p.width}, height=${p.height}"/>
  <link rel="stylesheet" type="text/css" href="../styles/page.css"/>
</head>
<body>
  <div class="page-wrap">
    <img src="../${imgHref}" alt="${escapeXml(p.label || `Page ${idx + 1}`)}"/>
  </div>
</body>
</html>
`
    );

    manifestItems.push(
      `    <item id="${imgId}" href="${imgHref}" media-type="${mediaType}"${
        isCover ? ' properties="cover-image"' : ''
      }/>`
    );
    manifestItems.push(
      `    <item id="${pageId}" href="${pageHref}" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`    <itemref idref="${pageId}"/>`);

    const shouldAddToc = hasExplicitChapters
      ? Boolean(p.chapterTitle) || idx === 0
      : idx === 0 || idx === pages.length - 1 || idx % 10 === 0;

    if (shouldAddToc) {
      const tocLabel = escapeXml(
        p.chapterTitle || (idx === 0 ? 'Cover' : p.label || `Page ${idx + 1}`)
      );
      navItems.push(`      <li><a href="${pageHref}">${tocLabel}</a></li>`);
      ncxPoints.push(
        `    <navPoint id="navPoint-${playOrder}" playOrder="${playOrder}">
      <navLabel><text>${tocLabel}</text></navLabel>
      <content src="${pageHref}"/>
    </navPoint>`
      );
      playOrder++;
    }
  });

  const firstW = pages[0]?.width ?? 684;
  const firstH = pages[0]?.height ?? 1216;
  const writingMode =
    options.readDirection === 'rtl' ? 'horizontal-rl' : 'horizontal-lr';
  const coverMeta =
    pages.length > 0 ? `    <meta name="cover" content="img-0001"/>\n` : '';

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" prefix="rendition: http://www.idpf.org/vocab/rendition/#">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">
    <dc:identifier id="BookId">${uuid}</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:publisher>${publisher}</dc:publisher>
    <dc:language>${language}</dc:language>
    <meta property="dcterms:modified">${modifiedIso}</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">${renditionOrientation}</meta>
    <meta property="rendition:spread">none</meta>
    <meta name="fixed-layout" content="true"/>
    <meta name="original-resolution" content="${firstW}x${firstH}"/>
    <meta name="book-type" content="comic"/>
    <meta name="primary-writing-mode" content="${writingMode}"/>
    <meta name="zero-gutter" content="true"/>
    <meta name="zero-margin" content="true"/>
    <meta name="ke-border-color" content="${bgHex}"/>
    <meta name="ke-border-width" content="0"/>
${coverMeta}  </metadata>
  <manifest>
${manifestItems.join('\n')}
  </manifest>
  <spine page-progression-direction="${options.readDirection}" toc="ncx">
${spineItems.join('\n')}
  </spine>
</package>
`
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8"/>
  <title>Table of Contents</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${navItems.join('\n')}
    </ol>
  </nav>
</body>
</html>
`
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${uuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="${pages.length}"/>
    <meta name="dtb:maxPageNumber" content="${pages.length}"/>
  </head>
  <docTitle><text>${title}</text></docTitle>
  <navMap>
${ncxPoints.join('\n')}
  </navMap>
</ncx>
`
  );

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
