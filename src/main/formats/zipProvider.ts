import path from 'node:path';
import yauzl from 'yauzl';
import type { ComicMetadata, ComicPageMeta } from '../../shared/types';
import { isComicInfoEntry, parseComicInfoXml } from './comicInfoParser';
import { ARCHIVE_LIMITS, LruBufferCache, streamToBuffer } from './helpers';
import {
  getImageMimeType,
  isComicImageEntry,
  normalizeArchivePath,
  sortImageEntries,
} from './naturalSort';
import type { ComicSessionProvider } from './types';

interface IndexedZipEntry {
  entry: yauzl.Entry;
  archivePath: string;
}

function isZipSymlink(entry: yauzl.Entry): boolean {
  const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
  return unixMode === 0o120000;
}

function openZip(filePath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(
      filePath,
      { lazyEntries: true, autoClose: false, decodeStrings: true },
      (err, zipfile) => {
        if (err || !zipfile) {
          reject(err ?? new Error('Unable to open CBZ/ZIP archive.'));
          return;
        }
        resolve(zipfile);
      }
    );
  });
}

function collectZipEntries(zipFile: yauzl.ZipFile): Promise<{
  items: IndexedZipEntry[];
  comicInfoEntry?: yauzl.Entry;
}> {
  return new Promise((resolve, reject) => {
    const items: IndexedZipEntry[] = [];
    let comicInfoEntry: yauzl.Entry | undefined;
    let totalEntries = 0;
    let totalUncompressed = 0;
    let settled = false;

    const fail = (err: unknown) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    zipFile.on('error', fail);
    zipFile.on('entry', (entry: yauzl.Entry) => {
      totalEntries++;
      if (totalEntries > ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES) {
        fail(new Error('CBZ archive exceeds maximum supported entry count limit.'));
        return;
      }

      if (!/\/$/.test(entry.fileName) && !isZipSymlink(entry)) {
        if (isComicImageEntry(entry.fileName)) {
          if (entry.uncompressedSize > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
            fail(new Error('CBZ archive contains a page exceeding the maximum 100 MB limit.'));
            return;
          }
          totalUncompressed += entry.uncompressedSize;
          if (totalUncompressed > ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES) {
            fail(new Error('CBZ archive exceeds maximum total extracted size limit (2 GB).'));
            return;
          }
          if (items.length >= ARCHIVE_LIMITS.MAX_COMIC_PAGES) {
            fail(new Error('CBZ archive exceeds maximum supported comic page count.'));
            return;
          }
          items.push({
            entry,
            archivePath: normalizeArchivePath(entry.fileName),
          });
        } else if (
          !comicInfoEntry &&
          isComicInfoEntry(entry.fileName) &&
          entry.uncompressedSize <= ARCHIVE_LIMITS.MAX_METADATA_BYTES
        ) {
          comicInfoEntry = entry;
        }
      }
      zipFile.readEntry();
    });
    zipFile.on('end', () => {
      if (!settled) {
        settled = true;
        resolve({ items, comicInfoEntry });
      }
    });

    zipFile.readEntry();
  });
}

function readZipEntryBuffer(
  zipFile: yauzl.ZipFile,
  entry: yauzl.Entry,
  maxBytes: number = ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (entry.isEncrypted()) {
      reject(new Error('This CBZ archive contains encrypted entries and cannot be opened.'));
      return;
    }
    zipFile.openReadStream(entry, (err, readStream) => {
      if (err || !readStream) {
        reject(err ?? new Error(`Failed to extract CBZ entry: ${entry.fileName}`));
        return;
      }
      streamToBuffer(readStream, maxBytes).then(resolve, reject);
    });
  });
}

export class ZipComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'cbz' as const;
  readonly totalPages: number;
  readonly isPdf = false;
  readonly pages: ComicPageMeta[];
  readonly metadata?: ComicMetadata;

  private zipFile: yauzl.ZipFile;
  private readonly entries: IndexedZipEntry[];
  private readonly cache = new LruBufferCache();
  private closed = false;

  private constructor(
    sessionId: string,
    filePath: string,
    zipFile: yauzl.ZipFile,
    sortedEntries: IndexedZipEntry[],
    metadata?: ComicMetadata
  ) {
    this.sessionId = sessionId;
    this.filePath = filePath;
    this.title = path.parse(filePath).name;
    this.zipFile = zipFile;
    this.entries = sortedEntries;
    this.totalPages = sortedEntries.length;
    this.metadata = metadata;
    this.pages = sortedEntries.map((item, idx) => ({
      index: idx,
      name: path.posix.basename(item.archivePath),
      archivePath: item.archivePath,
      mimeType: getImageMimeType(item.archivePath),
    }));
  }

  static async open(sessionId: string, filePath: string): Promise<ZipComicProvider> {
    const zipFile = await openZip(filePath);
    try {
      const { items: rawEntries, comicInfoEntry } = await collectZipEntries(zipFile);
      if (rawEntries.length === 0) {
        throw new Error('No comic image pages (JPG, PNG, WEBP, etc.) were found inside this CBZ archive.');
      }
      let metadata: ComicMetadata | undefined;
      if (comicInfoEntry && !comicInfoEntry.isEncrypted()) {
        try {
          const xmlBuf = await readZipEntryBuffer(
            zipFile,
            comicInfoEntry,
            ARCHIVE_LIMITS.MAX_METADATA_BYTES
          );
          metadata = parseComicInfoXml(xmlBuf);
        } catch {
          // ignore malformed ComicInfo.xml
        }
      }
      const sorted = sortImageEntries(rawEntries, (item) => item.archivePath);
      return new ZipComicProvider(sessionId, filePath, zipFile, sorted, metadata);
    } catch (err) {
      try {
        zipFile.close();
      } catch {
        // ignore
      }
      throw err;
    }
  }

  async getPageBuffer(pageIndex: number): Promise<Buffer> {
    if (this.closed) {
      throw new Error('Comic session is closed.');
    }
    const target = this.entries[pageIndex];
    if (!target) {
      throw new Error(`Page index out of range: ${pageIndex}`);
    }

    const cached = this.cache.get(pageIndex);
    if (cached) {
      return cached;
    }

    const buf = await readZipEntryBuffer(
      this.zipFile,
      target.entry,
      ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES
    );
    this.cache.set(pageIndex, buf);
    return buf;
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.cache.clear();
    try {
      if (this.zipFile.isOpen) {
        this.zipFile.close();
      }
    } catch {
      // ignore
    }
  }
}
