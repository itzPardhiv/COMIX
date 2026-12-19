import fs from 'node:fs';
import path from 'node:path';
import type { ComicMetadata, ComicPageMeta } from '../../shared/types';
import { isComicInfoEntry, parseComicInfoXml } from './comicInfoParser';
import {
  ARCHIVE_LIMITS,
  createSessionTempDir,
  LruBufferCache,
  removeSessionTempDir,
  resolveSafeChildPath,
} from './helpers';
import {
  getImageMimeType,
  isComicImageEntry,
  normalizeArchivePath,
  sortImageEntries,
} from './naturalSort';
import type { ComicSessionProvider } from './types';
import { extractRar, listRar } from './unrarEngine';
import type { WorkerJobError } from './workerHost';

interface RarEntryMeta {
  rawName: string;
  normalizedPath: string;
  encrypted: boolean;
  solid: boolean;
}

function formatUnrarError(err: unknown): Error {
  const reason = (err as WorkerJobError | undefined)?.reason;
  if (reason === 'ERAR_MISSING_PASSWORD' || reason === 'ERAR_BAD_PASSWORD') {
    return new Error('This CBR archive is password-protected or encrypted, which is not supported.');
  }
  if (reason === 'ERAR_BAD_ARCHIVE' || reason === 'ERAR_UNKNOWN_FORMAT') {
    return new Error('This file is not a valid RAR/CBR archive.');
  }
  if (reason === 'ERAR_BAD_DATA' || reason === 'ERAR_EOPEN' || reason === 'ERAR_EREAD') {
    return new Error('This CBR file is damaged or incomplete, so COMIX could not read it.');
  }
  if (reason) {
    return new Error(`Failed to read CBR archive (${(err as Error).message}).`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

async function readBoundedFile(filePath: string, maxBytes: number): Promise<Buffer> {
  const stat = await fs.promises.lstat(filePath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error('Unsafe archive entry type rejected.');
  }
  if (stat.size > maxBytes) {
    throw new Error('Extracted CBR page exceeds maximum safe size limit.');
  }
  return fs.promises.readFile(filePath);
}

export class RarComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'cbr' as const;
  readonly totalPages: number;
  readonly isPdf = false;
  readonly pages: ComicPageMeta[];
  readonly metadata?: ComicMetadata;

  private readonly entries: RarEntryMeta[];
  private readonly rawToTempName = new Map<string, string>();
  private readonly tempDir: string;
  private readonly isSolid: boolean;
  private readonly cache = new LruBufferCache();
  private solidExtractPromise: Promise<void> | null = null;
  private closed = false;

  private constructor(
    sessionId: string,
    filePath: string,
    tempDir: string,
    sortedEntries: RarEntryMeta[],
    isSolid: boolean,
    metadata?: ComicMetadata
  ) {
    this.sessionId = sessionId;
    this.filePath = filePath;
    this.title = path.parse(filePath).name;
    this.tempDir = tempDir;
    this.entries = sortedEntries;
    this.totalPages = sortedEntries.length;
    this.isSolid = isSolid;
    this.metadata = metadata;
    this.pages = sortedEntries.map((entry, idx) => {
      const safeFile = `p_${idx}.bin`;
      this.rawToTempName.set(entry.rawName, safeFile);
      return {
        index: idx,
        name: path.posix.basename(entry.normalizedPath),
        archivePath: entry.normalizedPath,
        mimeType: getImageMimeType(entry.normalizedPath),
      };
    });
  }

  static async open(sessionId: string, filePath: string): Promise<RarComicProvider> {
    const tempDir = await createSessionTempDir(sessionId);
    try {
      const listed = await listRar(filePath, ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES);

      if (listed.totalEntries > ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES) {
        throw new Error('CBR archive exceeds maximum supported entry count limit.');
      }
      if (listed.arcFlags.headerEncrypted) {
        throw new Error('This CBR archive has encrypted headers and cannot be opened.');
      }

      const imageEntries: RarEntryMeta[] = [];
      let anySolid = listed.arcFlags.solid;
      let comicInfoName: string | undefined;
      let totalUnpBytes = 0;

      for (const h of listed.headers) {
        if (h.flags.directory) {
          continue;
        }
        if (h.flags.solid) {
          anySolid = true;
        }
        if (isComicImageEntry(h.name)) {
          if (h.unpSize > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
            throw new Error('CBR archive contains a page exceeding the maximum 100 MB limit.');
          }
          totalUnpBytes += h.unpSize;
          if (totalUnpBytes > ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES) {
            throw new Error('CBR archive exceeds maximum total extracted size limit (2 GB).');
          }
          if (imageEntries.length >= ARCHIVE_LIMITS.MAX_COMIC_PAGES) {
            throw new Error('CBR archive exceeds maximum supported comic page count.');
          }
          imageEntries.push({
            rawName: h.name,
            normalizedPath: normalizeArchivePath(h.name),
            encrypted: h.flags.encrypted,
            solid: h.flags.solid,
          });
        } else if (
          !comicInfoName &&
          isComicInfoEntry(h.name) &&
          !h.flags.encrypted &&
          h.unpSize <= ARCHIVE_LIMITS.MAX_METADATA_BYTES
        ) {
          comicInfoName = h.name;
        }
      }

      if (imageEntries.length === 0) {
        throw new Error('No comic image pages (JPG, PNG, WEBP, etc.) were found inside this CBR archive.');
      }

      if (imageEntries.every((e) => e.encrypted)) {
        throw new Error('This CBR archive is encrypted and cannot be opened.');
      }

      let metadata: ComicMetadata | undefined;
      if (comicInfoName && !anySolid) {
        try {
          await extractRar(filePath, tempDir, { [comicInfoName]: '_comicinfo.xml' });
          const xmlPath = resolveSafeChildPath(tempDir, '_comicinfo.xml');
          if (fs.existsSync(xmlPath)) {
            metadata = parseComicInfoXml(
              await readBoundedFile(xmlPath, ARCHIVE_LIMITS.MAX_METADATA_BYTES)
            );
          }
        } catch {
          // ignore malformed ComicInfo.xml
        }
      }

      const sorted = sortImageEntries(imageEntries, (e) => e.normalizedPath);
      return new RarComicProvider(sessionId, filePath, tempDir, sorted, anySolid, metadata);
    } catch (err) {
      await removeSessionTempDir(tempDir);
      throw formatUnrarError(err);
    }
  }

  private extractSolidAll(): Promise<void> {
    if (!this.solidExtractPromise) {
      const nameMap = Object.fromEntries(
        this.entries.filter((e) => !e.encrypted).map((e) => [e.rawName, this.rawToTempName.get(e.rawName)!])
      );
      this.solidExtractPromise = extractRar(this.filePath, this.tempDir, nameMap).catch((err) => {
        this.solidExtractPromise = null;
        throw formatUnrarError(err);
      });
    }
    return this.solidExtractPromise;
  }

  private async extractSinglePage(pageIndex: number): Promise<Buffer> {
    const entry = this.entries[pageIndex];
    const safeName = this.rawToTempName.get(entry.rawName)!;
    const outPath = resolveSafeChildPath(this.tempDir, safeName);

    if (!fs.existsSync(outPath)) {
      await extractRar(this.filePath, this.tempDir, { [entry.rawName]: safeName }).catch((err) => {
        throw formatUnrarError(err);
      });
    }

    return readBoundedFile(outPath, ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES);
  }

  async getPageBuffer(pageIndex: number): Promise<Buffer> {
    if (this.closed) {
      throw new Error('Comic session is closed.');
    }
    const entry = this.entries[pageIndex];
    if (!entry) {
      throw new Error(`Page index out of range: ${pageIndex}`);
    }
    if (entry.encrypted) {
      throw new Error('This comic page is encrypted and cannot be extracted.');
    }

    const cached = this.cache.get(pageIndex);
    if (cached) {
      return cached;
    }

    if (this.isSolid) {
      await this.extractSolidAll();
      const safeName = this.rawToTempName.get(entry.rawName)!;
      const outPath = resolveSafeChildPath(this.tempDir, safeName);
      const buf = await readBoundedFile(outPath, ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES);
      this.cache.set(pageIndex, buf);
      return buf;
    }

    const buf = await this.extractSinglePage(pageIndex);
    this.cache.set(pageIndex, buf);
    return buf;
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.cache.clear();
    await removeSessionTempDir(this.tempDir);
  }
}
