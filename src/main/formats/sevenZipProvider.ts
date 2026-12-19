import fs from 'node:fs';
import path from 'node:path';
import type { ComicMetadata, ComicPageMeta } from '../../shared/types';
import { isComicInfoEntry, parseComicInfoXml } from './comicInfoParser';
import {
  ARCHIVE_LIMITS,
  createSessionTempDir,
  formatBytesLimit,
  LruBufferCache,
  readRegularFileInside,
  removeSessionTempDir,
  resolveSafeChildPath,
} from './helpers';
import {
  getImageMimeType,
  isComicImageEntry,
  normalizeArchivePath,
  sortImageEntries,
} from './naturalSort';
import { run7z, sandboxPath, type SevenZipResult } from './sevenZipEngine';
import type { ComicSessionProvider } from './types';

interface SevenZipEntry {
  rawPath: string;
  normalizedPath: string;
  encrypted: boolean;
  size: number;
}

export interface ParsedSevenZipListing {
  isSolid: boolean;
  entries: SevenZipEntry[];
  totalEntries: number;
  comicInfo?: { rawPath: string; size: number };
}

const IN_MOUNT = '/in';
const OUT_MOUNT = '/out';
const LIST_FILE = '_comix_extract_list.txt';

/** 7-Zip prints link entries with attributes such as "A lrwxrwxrwx" (or an L reparse flag). */
function isLinkEntry(fields: Map<string, string>): boolean {
  const attributes = (fields.get('Attributes') ?? '').trim();
  const [first = '', second = ''] = attributes.split(/\s+/);
  const unixPart = second || (/^[-dlbcps][-rwxsStT]{9}$/.test(first) ? first : '');
  const windowsPart = second ? first : unixPart ? '' : first;
  return (
    unixPart.startsWith('l') ||
    windowsPart.includes('L') ||
    (fields.get('Mode') ?? '').startsWith('l') ||
    fields.has('Symbolic Link') ||
    fields.has('Hard Link')
  );
}

/** Parses `7zz l -slt` output and enforces COMIX's entry, page and size limits. */
export function parse7zTechnicalList(output: string): ParsedSevenZipListing {
  const separatorIndex = output.indexOf('----------');
  const headerPart = separatorIndex >= 0 ? output.slice(0, separatorIndex) : output;
  const bodyPart = separatorIndex >= 0 ? output.slice(separatorIndex + 10) : '';

  const isSolid = /^Solid\s*=\s*\+/m.test(headerPart);
  const entries: SevenZipEntry[] = [];
  let comicInfo: ParsedSevenZipListing['comicInfo'];
  let totalEntries = 0;
  let totalSize = 0;

  for (const block of bodyPart.split(/\r?\n\r?\n/)) {
    if (!block.trim()) {
      continue;
    }
    const fields = new Map<string, string>();
    for (const line of block.split(/\r?\n/)) {
      const eq = line.indexOf(' = ');
      if (eq > 0) {
        fields.set(line.slice(0, eq).trim(), line.slice(eq + 3));
      } else if (line.endsWith(' =')) {
        fields.set(line.slice(0, -2).trim(), '');
      }
    }

    const rawPath = fields.get('Path');
    if (!rawPath) {
      continue;
    }
    totalEntries += 1;
    if (totalEntries > ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES) {
      throw new Error(
        `This CB7 archive contains more than ${ARCHIVE_LIMITS.MAX_ARCHIVE_ENTRIES.toLocaleString('en-US')} files, which exceeds COMIX's safety limit.`
      );
    }

    const isFolder =
      fields.get('Folder') === '+' || (fields.get('Attributes') ?? '').trim().startsWith('D');
    if (isFolder || isLinkEntry(fields)) {
      // Folders are implicit; links are never treated as pages and are never extracted.
      continue;
    }

    const sizeRaw = Number.parseInt(fields.get('Size') ?? '', 10);
    const size = Number.isFinite(sizeRaw) && sizeRaw >= 0 ? sizeRaw : 0;
    const encrypted = fields.get('Encrypted') === '+';

    if (isComicImageEntry(rawPath)) {
      if (size > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
        throw new Error(
          `A page inside this CB7 archive is larger than ${formatBytesLimit(ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES)}, which exceeds COMIX's safety limit.`
        );
      }
      totalSize += size;
      if (totalSize > ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES) {
        throw new Error(
          `This CB7 archive would expand to more than ${formatBytesLimit(ARCHIVE_LIMITS.MAX_TOTAL_EXTRACTED_BYTES)}, which exceeds COMIX's safety limit.`
        );
      }
      if (entries.length >= ARCHIVE_LIMITS.MAX_COMIC_PAGES) {
        throw new Error(
          `This CB7 archive has more than ${ARCHIVE_LIMITS.MAX_COMIC_PAGES.toLocaleString('en-US')} pages, which exceeds COMIX's limit.`
        );
      }
      entries.push({
        rawPath,
        normalizedPath: normalizeArchivePath(rawPath),
        encrypted,
        size,
      });
    } else if (
      !comicInfo &&
      isComicInfoEntry(rawPath) &&
      !encrypted &&
      size > 0 &&
      size <= ARCHIVE_LIMITS.MAX_METADATA_BYTES
    ) {
      comicInfo = { rawPath, size };
    }
  }

  return { isSolid, entries, totalEntries, comicInfo };
}

const SEVEN_ZIP_SIGNATURE = Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
const AES_CODER_ID = Buffer.from([0x06, 0xf1, 0x07, 0x01]);

/**
 * Detects 7z archives whose file list itself is encrypted (7-Zip's "-mhe"). The 7-Zip engine
 * cannot list those without the password, so COMIX recognises them from the end header:
 * an encoded header (0x17) whose coder is 7-Zip's AES coder.
 */
export async function has7zEncryptedHeaders(filePath: string): Promise<boolean> {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const start = Buffer.alloc(32);
    const { bytesRead } = await fh.read(start, 0, 32, 0);
    if (bytesRead < 32 || !start.subarray(0, 6).equals(SEVEN_ZIP_SIGNATURE)) {
      return false;
    }
    const nextOffset = start.readBigUInt64LE(12);
    const nextSize = start.readBigUInt64LE(20);
    if (nextSize === 0n || nextSize > 1024n * 1024n) {
      return false;
    }
    const header = Buffer.alloc(Number(nextSize));
    const read = await fh.read(header, 0, header.length, 32 + Number(nextOffset));
    return read.bytesRead > 0 && header[0] === 0x17 && header.includes(AES_CODER_ID);
  } catch {
    return false;
  } finally {
    await fh.close();
  }
}

function describe7zFailure(res: SevenZipResult, action: string): Error {
  const msg = `${res.stderr}\n${res.stdout}`;
  if (/wrong password|encrypted|password/i.test(msg)) {
    return new Error('This CB7 archive is password-protected or encrypted, which is not supported.');
  }
  if (/can ?not open the file as|is not archive|unexpected end|headers error|data error|crc failed|unsupported method/i.test(msg)) {
    return new Error('This CB7 file is damaged or is not a valid 7-Zip archive.');
  }
  if (/can't allocate|out of memory|cannot allocate/i.test(msg)) {
    return new Error('This CB7 archive needs more memory to decompress than COMIX allows.');
  }
  if (res.code === -1) {
    // The engine aborted (the WASM build cannot recover from some internal errors).
    return new Error('This CB7 file is damaged or uses features COMIX cannot read.');
  }
  return new Error(`Unable to ${action} this CB7 archive (7-Zip exit code ${res.code}).`);
}

function sourceMount(filePath: string): {
  archiveArg: string;
  mount: { hostDir: string; mountPoint: string };
} {
  return {
    archiveArg: sandboxPath(IN_MOUNT, path.basename(filePath)),
    mount: { hostDir: path.dirname(filePath), mountPoint: IN_MOUNT },
  };
}

/**
 * Extracts exactly the named entries (no wildcards) into `outDir` using the sandboxed engine.
 * The comic's folder is mounted read-only; only `outDir` is writable.
 */
async function extractEntries(
  archivePath: string,
  outDir: string,
  rawPaths: string[]
): Promise<SevenZipResult> {
  if (rawPaths.some((p) => /[\r\n]/.test(p))) {
    throw new Error('This CB7 archive contains page names that COMIX cannot extract safely.');
  }
  const { archiveArg, mount } = sourceMount(archivePath);
  const listPath = path.join(outDir, LIST_FILE);
  await fs.promises.writeFile(listPath, rawPaths.join('\n'), 'utf-8');
  try {
    return await run7z({
      args: [
        'x',
        '-t7z', // never let 7-Zip guess a different container format
        '-y',
        '-p', // empty password: fail on encrypted data instead of prompting
        '-spd', // names are literal, not wildcards
        '-scsUTF-8',
        '-sccUTF-8',
        `-o${OUT_MOUNT}`,
        archiveArg,
        `@${sandboxPath(OUT_MOUNT, LIST_FILE)}`,
      ],
      readOnlyMounts: [mount],
      writableMounts: [{ hostDir: outDir, mountPoint: OUT_MOUNT }],
    });
  } finally {
    await fs.promises.rm(listPath, { force: true });
  }
}

export class SevenZipComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'cb7' as const;
  readonly totalPages: number;
  readonly isPdf = false;
  readonly pages: ComicPageMeta[];
  readonly metadata?: ComicMetadata;

  private readonly entries: SevenZipEntry[];
  private readonly tempDir: string;
  private readonly isSolid: boolean;
  private readonly cache = new LruBufferCache();
  private batchExtractPromise: Promise<void> | null = null;
  private closed = false;

  private constructor(
    sessionId: string,
    filePath: string,
    tempDir: string,
    sortedEntries: SevenZipEntry[],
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
    this.pages = sortedEntries.map((item, idx) => ({
      index: idx,
      name: path.posix.basename(item.normalizedPath),
      archivePath: item.normalizedPath,
      mimeType: getImageMimeType(item.normalizedPath),
    }));
  }

  static async open(sessionId: string, filePath: string): Promise<SevenZipComicProvider> {
    const resolved = path.resolve(filePath);
    const { archiveArg, mount } = sourceMount(resolved);
    const res = await run7z({
      args: ['l', '-slt', '-t7z', '-p', '-sccUTF-8', archiveArg],
      readOnlyMounts: [mount],
      timeoutMs: 60_000,
    });
    if (res.code !== 0) {
      if (await has7zEncryptedHeaders(resolved)) {
        throw new Error('This CB7 archive is password-protected or encrypted, which is not supported.');
      }
      throw describe7zFailure(res, 'read');
    }

    const parsed = parse7zTechnicalList(res.stdout);
    if (parsed.entries.length === 0) {
      throw new Error('No comic image pages (JPG, PNG, WEBP, etc.) were found inside this CB7 archive.');
    }
    if (parsed.entries.every((e) => e.encrypted)) {
      throw new Error('This CB7 archive is encrypted and cannot be opened.');
    }

    const tempDir = await createSessionTempDir(sessionId);
    try {
      let metadata: ComicMetadata | undefined;
      if (!parsed.isSolid && parsed.comicInfo) {
        const metaDir = resolveSafeChildPath(tempDir, '_meta');
        try {
          await fs.promises.mkdir(metaDir, { recursive: true });
          const metaRes = await extractEntries(resolved, metaDir, [parsed.comicInfo.rawPath]);
          if (metaRes.code === 0) {
            metadata = parseComicInfoXml(
              await readRegularFileInside(
                metaDir,
                normalizeArchivePath(parsed.comicInfo.rawPath),
                ARCHIVE_LIMITS.MAX_METADATA_BYTES
              )
            );
          }
        } catch {
          // ignore malformed or unreadable ComicInfo.xml
        } finally {
          await removeSessionTempDir(metaDir);
        }
      }

      const sorted = sortImageEntries(parsed.entries, (e) => e.normalizedPath);
      return new SevenZipComicProvider(sessionId, resolved, tempDir, sorted, parsed.isSolid, metadata);
    } catch (err) {
      await removeSessionTempDir(tempDir);
      throw err;
    }
  }

  private extractAllToTemp(): Promise<void> {
    if (!this.batchExtractPromise) {
      const wanted = this.entries.filter((e) => !e.encrypted).map((e) => e.rawPath);
      this.batchExtractPromise = extractEntries(this.filePath, this.tempDir, wanted)
        .then((res) => {
          if (res.code !== 0) {
            throw describe7zFailure(res, 'extract pages from');
          }
        })
        .catch((err) => {
          this.batchExtractPromise = null;
          throw err;
        });
    }
    return this.batchExtractPromise;
  }

  private async readExtractedPage(entry: SevenZipEntry): Promise<Buffer> {
    return readRegularFileInside(this.tempDir, entry.normalizedPath, ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES);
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
      throw new Error('This comic page is encrypted and cannot be opened.');
    }

    const cached = this.cache.get(pageIndex);
    if (cached) {
      return cached;
    }

    let buf: Buffer;
    if (this.isSolid || this.totalPages <= 150) {
      // Solid archives (the common case) and normal-sized CB7s are extracted in one pass,
      // avoiding re-decompressing the solid block for every page.
      await this.extractAllToTemp();
      buf = await this.readExtractedPage(entry);
    } else {
      try {
        buf = await this.readExtractedPage(entry);
      } catch {
        const res = await extractEntries(this.filePath, this.tempDir, [entry.rawPath]);
        if (res.code !== 0) {
          throw describe7zFailure(res, 'extract a page from');
        }
        buf = await this.readExtractedPage(entry);
      }
    }
    if (this.closed) {
      throw new Error('Comic session is closed.');
    }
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
