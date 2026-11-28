import JSZip from 'jszip';
import type { ReadingDirection } from '../types/converter';

export interface ParsedEpubImagePage {
  zipPath: string;
  label: string;
  isCover: boolean;
}

export interface ParsedEpubChapter {
  idref: string;
  zipPath: string;
  label: string;
}

export interface ParsedEpubArchive {
  kind: 'comic' | 'reflowable';
  opfPath: string;
  title: string;
  author: string;
  publisher: string;
  language: string;
  readDirection: ReadingDirection;
  imagePages: ParsedEpubImagePage[];
  chapters: ParsedEpubChapter[];
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

/**
 * Resolves a relative href inside an EPUB ZIP against a base file's path.
 */
export function resolveZipPath(baseFilePath: string, relativeHref: string): string {
  const cleanHref = relativeHref.split('#')[0].split('?')[0].trim();
  let decoded = cleanHref;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    // Keep raw string if malformed URI escape
  }
  if (decoded.startsWith('/')) {
    decoded = decoded.slice(1);
  }
  const baseDirParts = baseFilePath.split('/').slice(0, -1);
  const relParts = decoded.split('/');
  const stack = [...baseDirParts];

  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

function unescapeXml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttributes(tagAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(tagAttrs)) !== null) {
    attrs[m[1].toLowerCase()] = unescapeXml(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function extractDcTag(xml: string, localName: string): string {
  const re = new RegExp(
    `<(?:dc:)?${localName}\\b[^>]*>([\\s\\S]*?)<\\/(?:dc:)?${localName}>`,
    'i'
  );
  const m = re.exec(xml);
  return m ? unescapeXml(m[1].replace(/<[^>]+>/g, '').trim()) : '';
}

function extractChapterTitle(xhtml: string, fallbackIndex: number): string {
  const hMatch = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(xhtml);
  if (hMatch) {
    const clean = unescapeXml(hMatch[1].replace(/<[^>]+>/g, '').trim());
    if (clean) return clean;
  }
  const tMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(xhtml);
  if (tMatch) {
    const clean = unescapeXml(tMatch[1].replace(/<[^>]+>/g, '').trim());
    if (clean && !/^page[- ]?\d+$/i.test(clean)) return clean;
  }
  return `Chapter ${fallbackIndex}`;
}

function findZipEntryCaseInsensitive(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const lower = targetPath.toLowerCase();
  for (const key of Object.keys(zip.files)) {
    if (!zip.files[key].dir && key.toLowerCase() === lower) {
      return zip.files[key];
    }
  }
  return null;
}

async function locateOpfPath(zip: JSZip): Promise<string> {
  const container = zip.file('META-INF/container.xml');
  if (container) {
    const xml = await container.async('string');
    const m = /<rootfile\b([^>]*)\/?>/i.exec(xml);
    if (m) {
      const attrs = parseAttributes(m[1]);
      if (attrs['full-path']) {
        return attrs['full-path'];
      }
    }
  }
  const opfKey = Object.keys(zip.files).find(
    (k) => !zip.files[k].dir && k.toLowerCase().endsWith('.opf')
  );
  if (!opfKey) {
    throw new Error('Invalid EPUB: could not locate package .opf file.');
  }
  return opfKey;
}

/**
 * Parses an EPUB archive and classifies it as either a comic/image EPUB or a reflowable text EPUB.
 */
export async function parseEpubArchive(bytes: Uint8Array): Promise<ParsedEpubArchive> {
  const zip = await JSZip.loadAsync(bytes);
  const opfPath = await locateOpfPath(zip);
  const opfFile = findZipEntryCaseInsensitive(zip, opfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: missing OPF at "${opfPath}".`);
  }
  const opfXml = await opfFile.async('string');

  const title = extractDcTag(opfXml, 'title');
  const author = extractDcTag(opfXml, 'creator');
  const publisher = extractDcTag(opfXml, 'publisher');
  const language = extractDcTag(opfXml, 'language') || 'en';

  // Manifest items
  const manifest = new Map<
    string,
    { id: string; fullPath: string; mediaType: string; properties: string }
  >();
  let coverIdFromMeta = '';
  const metaRe = /<meta\b([^>]*)\/?>/gi;
  let mm: RegExpExecArray | null;
  while ((mm = metaRe.exec(opfXml)) !== null) {
    const attrs = parseAttributes(mm[1]);
    if (attrs.name?.toLowerCase() === 'cover' && attrs.content) {
      coverIdFromMeta = attrs.content;
    }
  }

  let coverImagePath = '';
  const itemRe = /<item\b([^>]*)\/?>/gi;
  let im: RegExpExecArray | null;
  while ((im = itemRe.exec(opfXml)) !== null) {
    const attrs = parseAttributes(im[1]);
    if (!attrs.id || !attrs.href) continue;
    const fullPath = resolveZipPath(opfPath, attrs.href);
    const props = attrs.properties || '';
    const mediaType = attrs['media-type'] || '';
    manifest.set(attrs.id, { id: attrs.id, fullPath, mediaType, properties: props });

    if (
      props.split(/\s+/).includes('cover-image') ||
      (coverIdFromMeta && attrs.id === coverIdFromMeta && mediaType.startsWith('image/'))
    ) {
      coverImagePath = fullPath;
    }
  }

  // Spine direction & itemrefs
  const spineTagMatch = /<spine\b([^>]*)>/i.exec(opfXml);
  const spineAttrs = spineTagMatch ? parseAttributes(spineTagMatch[1]) : {};
  const readDirection: ReadingDirection =
    spineAttrs['page-progression-direction']?.toLowerCase() === 'rtl' ? 'rtl' : 'ltr';

  const spineIds: string[] = [];
  const itemrefRe = /<itemref\b([^>]*)\/?>/gi;
  let rm: RegExpExecArray | null;
  while ((rm = itemrefRe.exec(opfXml)) !== null) {
    const attrs = parseAttributes(rm[1]);
    if (attrs.idref) spineIds.push(attrs.idref);
  }

  const imagePages: ParsedEpubImagePage[] = [];
  const seenImages = new Set<string>();
  const chapters: ParsedEpubChapter[] = [];

  for (let i = 0; i < spineIds.length; i++) {
    const idref = spineIds[i];
    const entry = manifest.get(idref);
    if (!entry) continue;

    // Skip EPUB nav document from chapter/comic page list unless it's the only content
    const isNav = entry.properties.split(/\s+/).includes('nav');
    const zipObj = findZipEntryCaseInsensitive(zip, entry.fullPath);
    if (!zipObj) continue;

    if (entry.mediaType.startsWith('image/')) {
      if (!seenImages.has(entry.fullPath)) {
        seenImages.add(entry.fullPath);
        imagePages.push({
          zipPath: entry.fullPath,
          label: entry.fullPath.split('/').pop() || `Page ${imagePages.length + 1}`,
          isCover:
            coverImagePath === entry.fullPath ||
            (imagePages.length === 0 && !coverImagePath),
        });
      }
      continue;
    }

    const xhtml = await zipObj.async('string');
    if (!isNav) {
      chapters.push({
        idref,
        zipPath: entry.fullPath,
        label: extractChapterTitle(xhtml, chapters.length + 1),
      });
    }

    // Look for embedded comic images inside spine XHTML
    const imgSrcRe = /<(?:img|image)\b([^>]*)\/?>/gi;
    let imgMatch: RegExpExecArray | null;
    const pageImages: string[] = [];
    while ((imgMatch = imgSrcRe.exec(xhtml)) !== null) {
      const attrs = parseAttributes(imgMatch[1]);
      const rawSrc = attrs.src || attrs.href || attrs['xlink:href'];
      if (!rawSrc || rawSrc.startsWith('data:')) continue;
      const resolved = resolveZipPath(entry.fullPath, rawSrc);
      if (findZipEntryCaseInsensitive(zip, resolved)) {
        pageImages.push(resolved);
      }
    }

    // Strip tags to gauge whether this XHTML page is image-first (comic page) vs prose chapter
    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(xhtml);
    const bodyText = (bodyMatch ? bodyMatch[1] : xhtml)
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (pageImages.length > 0 && bodyText.length < 180) {
      for (const imgPath of pageImages) {
        if (!seenImages.has(imgPath)) {
          seenImages.add(imgPath);
          imagePages.push({
            zipPath: imgPath,
            label: imgPath.split('/').pop() || `Page ${imagePages.length + 1}`,
            isCover:
              coverImagePath === imgPath ||
              (imagePages.length === 0 && !coverImagePath),
          });
        }
      }
    }
  }

  // Fallback: if spine didn't list images cleanly (e.g. direct image manifest), collect image files
  const isComic =
    imagePages.length > 0 &&
    (chapters.length === 0 || imagePages.length >= Math.max(1, Math.floor(chapters.length * 0.6)));

  if (!isComic && chapters.length === 0) {
    const fallbackImgs = Object.keys(zip.files)
      .filter((k) => !zip.files[k].dir && IMAGE_EXT_REGEX.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    for (const imgPath of fallbackImgs) {
      imagePages.push({
        zipPath: imgPath,
        label: imgPath.split('/').pop() || `Page ${imagePages.length + 1}`,
        isCover: coverImagePath === imgPath || imagePages.length === 0,
      });
    }
  }

  // Ensure at least one cover flag if comic pages exist
  if (imagePages.length > 0 && !imagePages.some((p) => p.isCover)) {
    imagePages[0].isCover = true;
  }

  return {
    kind: imagePages.length > 0 && (isComic || chapters.length === 0) ? 'comic' : 'reflowable',
    opfPath,
    title,
    author,
    publisher,
    language,
    readDirection,
    imagePages,
    chapters,
  };
}

function upsertDcMetadataTag(metadataInner: string, tag: string, value: string): string {
  const escaped = escapeXml(value);
  const re = new RegExp(`<(?:dc:)?${tag}\\b([^>]*)>[\\s\\S]*?<\\/(?:dc:)?${tag}>`, 'i');
  if (re.test(metadataInner)) {
    return metadataInner.replace(re, `<dc:${tag}$1>${escaped}</dc:${tag}>`);
  }
  return `${metadataInner.trimEnd()}\n    <dc:${tag}>${escaped}</dc:${tag}>\n  `;
}

export interface ReflowableEpubEdits {
  title: string;
  author: string;
  publisher: string;
  language: string;
  readDirection: ReadingDirection;
  orderedIdrefs: string[];
}

/**
 * Repacks a reflowable text EPUB with updated metadata, reading direction, and reordered/filtered spine chapters.
 */
export async function repackReflowableEpub(
  originalBytes: Uint8Array,
  edits: ReflowableEpubEdits
): Promise<Uint8Array> {
  const srcZip = await JSZip.loadAsync(originalBytes);
  const opfPath = await locateOpfPath(srcZip);
  const opfObj = findZipEntryCaseInsensitive(srcZip, opfPath);
  if (!opfObj) throw new Error(`Missing OPF at "${opfPath}"`);

  let opfXml = await opfObj.async('string');

  // 1. Update <metadata>
  opfXml = opfXml.replace(
    /(<metadata\b[^>]*>)([\s\S]*?)(<\/metadata>)/i,
    (_full, open: string, inner: string, close: string) => {
      let next = inner;
      next = upsertDcMetadataTag(next, 'title', edits.title || 'Untitled');
      if (edits.author) next = upsertDcMetadataTag(next, 'creator', edits.author);
      if (edits.publisher) next = upsertDcMetadataTag(next, 'publisher', edits.publisher);
      if (edits.language) next = upsertDcMetadataTag(next, 'language', edits.language);
      return `${open}${next}${close}`;
    }
  );

  // 2. Update <spine> page-progression-direction & ordered <itemref>s
  opfXml = opfXml.replace(
    /(<spine\b)([^>]*)(>)([\s\S]*?)(<\/spine>)/i,
    (_full, openStart: string, attrsStr: string, openEnd: string, inner: string, close: string) => {
      // Preserve existing itemref elements by idref so attributes like linear="no" aren't lost
      const existingByRef = new Map<string, string>();
      const refRe = /<itemref\b([^>]*)\/?>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = refRe.exec(inner)) !== null) {
        const attrs = parseAttributes(rm[1]);
        if (attrs.idref && !existingByRef.has(attrs.idref)) {
          existingByRef.set(attrs.idref, rm[0]);
        }
      }

      let updatedAttrs = attrsStr;
      if (/page-progression-direction\s*=/i.test(updatedAttrs)) {
        updatedAttrs = updatedAttrs.replace(
          /page-progression-direction\s*=\s*(?:"[^"]*"|'[^']*')/i,
          `page-progression-direction="${edits.readDirection}"`
        );
      } else {
        updatedAttrs = `${updatedAttrs} page-progression-direction="${edits.readDirection}"`;
      }

      const newItemrefs = edits.orderedIdrefs
        .map(
          (idref) =>
            existingByRef.get(idref) ||
            `<itemref idref="${escapeXml(idref)}"/>`
        )
        .join('\n    ');

      return `${openStart}${updatedAttrs}${openEnd}\n    ${newItemrefs}\n  ${close}`;
    }
  );

  // Rebuild clean ZIP with mimetype stored uncompressed first
  const outZip = new JSZip();
  outZip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  for (const key of Object.keys(srcZip.files)) {
    const entry = srcZip.files[key];
    if (entry.dir) continue;
    if (key === 'mimetype') continue;
    if (key.toLowerCase() === opfPath.toLowerCase()) {
      outZip.file(key, opfXml);
    } else {
      outZip.file(key, await entry.async('uint8array'));
    }
  }

  return outZip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
