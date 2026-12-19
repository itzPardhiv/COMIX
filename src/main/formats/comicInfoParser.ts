import type { ComicMetadata } from '../../shared/types';

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number.parseInt(code, 10)))
    .trim();
}

function readTag(xml: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = re.exec(xml);
  if (!match) return undefined;
  const cleaned = decodeXmlEntities(match[1]);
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
