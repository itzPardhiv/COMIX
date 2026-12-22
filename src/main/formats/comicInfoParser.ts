import type { ComicMetadata } from '../../shared/types';

const NAMED_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** Decodes each entity once, in a single pass, so "&amp;lt;" becomes "&lt;" and not "<". */
export function decodeXmlEntities(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(lt|gt|amp|quot|apos));/gi, (match, hex, dec, name) => {
    if (name) {
      return NAMED_ENTITIES[name.toLowerCase()];
    }
    const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(dec, 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function readTag(xml: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = re.exec(xml);
  if (!match) return undefined;
  const cleaned = decodeXmlEntities(match[1]).trim();
  return cleaned || undefined;
}

export function isComicInfoEntry(archivePath: string): boolean {
  const normalized = archivePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return normalized.split('/').pop()?.toLowerCase() === 'comicinfo.xml';
}

export function parseComicInfoXml(buffer: Buffer): ComicMetadata | undefined {
  try {
    const xml = buffer.toString('utf-8');
    if (!xml.includes('<ComicInfo')) {
      return undefined;
    }

    const mangaVal = readTag(xml, 'Manga')?.toLowerCase();
    const metadata: ComicMetadata = {
      series: readTag(xml, 'Series'),
      title: readTag(xml, 'Title'),
      number: readTag(xml, 'Number'),
      volume: readTag(xml, 'Volume'),
      writer: readTag(xml, 'Writer'),
      penciller: readTag(xml, 'Penciller'),
      publisher: readTag(xml, 'Publisher'),
      year: readTag(xml, 'Year'),
      summary: readTag(xml, 'Summary'),
      mangaRtl:
        mangaVal === 'yesandrighttoleft' ? true : mangaVal === 'no' ? false : undefined,
    };

    const hasAnyField = Object.values(metadata).some((v) => v !== undefined);
    return hasAnyField ? metadata : undefined;
  } catch {
    return undefined;
  }
}
