import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import zlib from 'node:zlib';
import tar from 'tar-stream';
import type { ComicMetadata, ComicPageMeta } from '../../shared/types';
import { isComicInfoEntry, parseComicInfoXml } from './comicInfoParser';
import {
  ARCHIVE_LIMITS,
  createSessionTempDir,
  formatBytesLimit,
  LruBufferCache,
  removeSessionTempDir,
  resolveSafeChildPath,
  streamToBuffer,
} from './helpers';
import {
  getImageMimeType,
  isComicImageEntry,
  normalizeArchivePath,
  sortImageEntries,
} from './naturalSort';
import { run7z, sandboxPath } from './sevenZipEngine';
import type { ComicSessionProvider } from './types';

interface TarExtractedPage {
  normalizedPath: string;
  tempFileName: string;
}

type TarCompression = 'none' | 'gzip' | 'bzip2' | 'xz';

async function detectTarCompression(filePath: string): Promise<TarCompression> {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(6);
    const { bytesRead } = await fh.read(buf, 0, 6, 0);
    if (bytesRead >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      return 'gzip';
    }
    if (bytesRead >= 3 && buf[0] === 0x42 && buf[1] === 0x5a && buf[2] === 0x68) {
      return 'bzip2';
    }
    if (
      bytesRead >= 6 &&
      buf[0] === 0xfd &&
      buf[1] === 0x37 &&
      buf[2] === 0x7a &&
      buf[3] === 0x58 &&
      buf[4] === 0x5a &&
      buf[5] === 0x00
    ) {
      return 'xz';
    }
    return 'none';
  } finally {
    await fh.close();
  }
}

export class TarComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'cbt' as const;
  readonly totalPages: number;
  readonly isPdf = false;
  readonly pages: ComicPageMeta[];
  readonly metadata?: ComicMetadata;

  private readonly tempDir: string;
  private readonly items: TarExtractedPage[];
  private readonly cache = new LruBufferCache();
  private closed = false;

  private constructor(
    sessionId: string,
    filePath: string,
    tempDir: string,
    sortedItems: TarExtractedPage[],
    metadata?: ComicMetadata
  ) {
    this.sessionId = sessionId;
    this.filePath = filePath;
    this.title = path.parse(filePath).name;
    this.tempDir = tempDir;
    this.items = sortedItems;
    this.totalPages = sortedItems.length;
    this.metadata = metadata;
    this.pages = sortedItems.map((item, idx) => ({
      index: idx,
      name: path.posix.basename(item.normalizedPath),
      archivePath: item.normalizedPath,
      mimeType: getImageMimeType(item.normalizedPath),
    }));
  }

  static async open(sessionId: string, filePath: string): Promise<TarComicProvider> {
    const tempDir = await createSessionTempDir(sessionId);
    try {
      const compression = await detectTarCompression(filePath);
      let tarPath = filePath;
      let tarCompression: 'none' | 'gzip' = compression === 'gzip' ? 'gzip' : 'none';
      if (compression === 'bzip2' || compression === 'xz') {
        tarPath = await TarComicProvider.decompressOuterLayer(filePath, tempDir, compression);
        tarCompression = 'none';
      }
      const { items: extracted, metadata } = await TarComicProvider.extractTarImages(
        tarPath,
        tempDir,
        tarCompression
      );
      if (tarPath !== filePath) {
        await fs.promises.rm(tarPath, { force: true });
      }
      if (extracted.length === 0) {
        throw new Error('No comic image pages (JPG, PNG, WEBP, etc.) were found inside this CBT archive.');
      }
      const sorted = sortImageEntries(extracted, (item) => item.normalizedPath);
      return new TarComicProvider(sessionId, filePath, tempDir, sorted, metadata);
    } catch (err) {
      await removeSessionTempDir(tempDir);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  /**
   * Decompresses a bzip2/xz-wrapped CBT into a temporary plain tar using the sandboxed
   * 7-Zip engine, stopping as soon as the output exceeds COMIX's total extraction limit.
   */
  private static async decompressOuterLayer(
    filePath: string,
    tempDir: string,
    compression: 'bzip2' | 'xz'
  ): Promise<string> {
    const outFile = resolveSafeChildPath(tempDir, '_decompressed.tar');
    const res = await run7z({
      args: ['x', compression === 'bzip2' ? '-tbzip2' : '-txz', '-so', '-y', '-p', sandboxPath('/in', path.basename(filePath))],
      readOnlyMounts: [{ hostDir: path.dirname(filePath), mountPoint: '/in' }],
      stdoutFile: outFile,
      stdoutMaxBytes: ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES,
    });
    if (res.stdoutLimitExceeded) {
      await fs.promises.rm(outFile, { force: true });
      throw new Error(
        `This CBT archive would expand to more than ${formatBytesLimit(ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES)}, which exceeds COMIX's safety limit.`
      );
    }
    if (res.code !== 0) {
      await fs.promises.rm(outFile, { force: true });
      throw new Error(`This ${compression}-compressed CBT file is damaged or could not be decompressed.`);
    }
    return outFile;
  }

  private static extractTarImages(
    filePath: string,
    tempDir: string,
    compression: 'none' | 'gzip'
  ): Promise<{ items: TarExtractedPage[]; metadata?: ComicMetadata }> {
    return new Promise((resolve, reject) => {
      const extract = tar.extract();
      const items: TarExtractedPage[] = [];
      let metadata: ComicMetadata | undefined;
      let fileCounter = 0;
      let entryCount = 0;
      let totalExtractedBytes = 0;
      let settled = false;
      const cleanupStreams: Array<{ destroy: () => void }> = [];

      const fail = (err: unknown) => {
        if (!settled) {
          settled = true;
          for (const s of cleanupStreams) {
            try {
              s.destroy();
            } catch {
              // ignore
            }
          }
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      extract.on('entry', (header, stream, next) => {
        entryCount++;
        if (entryCount > ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES) {
          stream.resume();
          fail(new Error('CBT archive exceeds maximum supported entry count limit.'));
          return;
        }

        const isFile = !header.type || header.type === 'file' || header.type === 'contiguous-file';
        const declaredSize = header.size ?? 0;

        if (isFile && isComicImageEntry(header.name)) {
          if (items.length >= ARCHIVE_LIMITS.MAX_COMIC_PAGES) {
            stream.resume();
            fail(new Error('CBT archive exceeds maximum supported comic page count.'));
            return;
          }
          if (declaredSize > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
            stream.resume();
            fail(new Error('CBT archive contains a page exceeding the maximum 100 MB limit.'));
            return;
          }

          const tempFileName = `t_${fileCounter++}.bin`;
          const outPath = resolveSafeChildPath(tempDir, tempFileName);
          const normalizedPath = normalizeArchivePath(header.name);
          const remainingBudget = Math.max(
            0,
            ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES - totalExtractedBytes
          );
          const entryMax = Math.min(ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES, remainingBudget);

          streamToBuffer(stream, entryMax)
            .then((buf) => {
              totalExtractedBytes += buf.byteLength;
              if (totalExtractedBytes > ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES) {
                throw new Error('CBT archive exceeds maximum total extracted size limit (2 GB).');
              }
              return fs.promises.writeFile(outPath, buf);
            })
            .then(() => {
              items.push({ normalizedPath, tempFileName });
              next();
            })
            .catch((err) => {
              fail(err);
            });
        } else if (
          isFile &&
          !metadata &&
          isComicInfoEntry(header.name) &&
          declaredSize <= ARCHIVE_LIMITS.MAX_METADATA_BYTES
        ) {
          streamToBuffer(stream, ARCHIVE_LIMITS.MAX_METADATA_BYTES)
            .then((buf) => {
              metadata = parseComicInfoXml(buf);
              next();
            })
            .catch(() => next());
        } else {
          stream.resume();
          stream.on('end', () => next());
          stream.on('error', (err) => fail(err));
        }
      });

      extract.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve({ items, metadata });
        }
      });

      extract.on('error', fail);

      if (compression === 'none') {
        const fileStream = fs.createReadStream(filePath);
        cleanupStreams.push(fileStream);
        fileStream.on('error', fail);
        fileStream.pipe(extract);
      } else if (compression === 'gzip') {
        const fileStream = fs.createReadStream(filePath);
        const gunzip = zlib.createGunzip();
        // Stream-level guard: gzip bombs are stopped once the decompressed tar exceeds the
        // total extraction limit, even if the oversized data sits in skipped entries.
        let decompressedBytes = 0;
        const limiter = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            decompressedBytes += chunk.byteLength;
            if (decompressedBytes > ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES) {
              cb(
                new Error(
                  `This CBT archive would expand to more than ${formatBytesLimit(ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES)}, which exceeds COMIX's safety limit.`
                )
              );
              return;
            }
            cb(null, chunk);
          },
        });
        cleanupStreams.push(fileStream, gunzip, limiter);
        fileStream.on('error', fail);
        gunzip.on('error', () => fail(new Error('This gzip-compressed CBT file is damaged.')));
        limiter.on('error', fail);
        fileStream.pipe(gunzip).pipe(limiter).pipe(extract);
      }
    });
  }

  async getPageBuffer(pageIndex: number): Promise<Buffer> {
    if (this.closed) {
      throw new Error('Comic session is closed.');
    }
    const item = this.items[pageIndex];
    if (!item) {
      throw new Error(`Page index out of range: ${pageIndex}`);
    }
    const cached = this.cache.get(pageIndex);
    if (cached) {
      return cached;
    }
    const outPath = resolveSafeChildPath(this.tempDir, item.tempFileName);
    const lstat = await fs.promises.lstat(outPath);
    if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
      throw new Error('Unsafe extracted CBT entry rejected.');
    }
    const buf = await fs.promises.readFile(outPath);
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
