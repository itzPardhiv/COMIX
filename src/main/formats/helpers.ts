import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ARCHIVE_LIMITS = {
  MAX_ARCHIVE_FILE_BYTES: 1.5 * 1024 * 1024 * 1024, // 1.5 GB
  MAX_ARCHIVE_ENTRIES: 5000,
  MAX_COMIC_PAGES: 2500,
  MAX_SINGLE_PAGE_BYTES: 100 * 1024 * 1024, // 100 MB
  MAX_TOTAL_EXTRACTED_BYTES: 2 * 1024 * 1024 * 1024, // 2 GB
  MAX_METADATA_BYTES: 512 * 1024, // 512 KB
} as const;

export class LruBufferCache {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly map = new Map<number, Buffer>();
  private totalBytes = 0;

  constructor(maxEntries = 18, maxBytes = 150 * 1024 * 1024) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  get(key: number): Buffer | undefined {
    const val = this.map.get(key);
    if (val === undefined) {
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: number, buf: Buffer): void {
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.byteLength;
      this.map.delete(key);
    }
    if (buf.byteLength > this.maxBytes) {
      return;
    }
    this.map.set(key, buf);
    this.totalBytes += buf.byteLength;

    while (this.map.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      const oldestVal = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestVal) {
        this.totalBytes -= oldestVal.byteLength;
      }
    }
  }

  clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }
}

export function getComixCacheRoot(): string {
  return path.join(os.tmpdir(), 'comix-cache');
}

export async function createSessionTempDir(sessionId: string): Promise<string> {
  const dir = path.join(getComixCacheRoot(), sessionId);
  await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export async function removeSessionTempDir(dirPath: string | null | undefined): Promise<void> {
  if (!dirPath) {
    return;
  }
  try {
    await fs.promises.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }
}

export async function cleanupStaleTempDirs(maxAgeMs = 6 * 60 * 60 * 1000): Promise<void> {
  const root = getComixCacheRoot();
  try {
    const entries = await fs.promises.readdir(root, { withFileTypes: true });
    const now = Date.now();
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.isDirectory()) {
          return;
        }
        const fullPath = path.join(root, entry.name);
        try {
          const stat = await fs.promises.stat(fullPath);
          if (now - stat.mtimeMs > maxAgeMs) {
            await fs.promises.rm(fullPath, { recursive: true, force: true });
          }
        } catch {
          // ignore
        }
      })
    );
  } catch {
    // Cache root doesn't exist yet
  }
}

export function resolveSafeChildPath(baseDir: string, relativePath: string): string {
  const baseResolved = path.resolve(baseDir);
  const target = path.resolve(baseResolved, relativePath);
  if (target !== baseResolved && !target.startsWith(baseResolved + path.sep)) {
    throw new Error(`Unsafe archive path traversal blocked: ${relativePath}`);
  }
  return target;
}

export function formatBytesLimit(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/**
 * Reads a file that an archive engine extracted into `baseDir`, refusing anything that
 * escapes the folder, is a link or other non-regular file, or exceeds `maxBytes`.
 */
export async function readRegularFileInside(
  baseDir: string,
  relativePath: string,
  maxBytes: number
): Promise<Buffer> {
  const target = resolveSafeChildPath(baseDir, relativePath);
  const lstat = await fs.promises.lstat(target);
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error('Unsafe archive entry type rejected.');
  }
  if (lstat.size > maxBytes) {
    throw new Error(`Archive entry exceeds maximum safe size (${formatBytesLimit(maxBytes)}).`);
  }
  const realBase = await fs.promises.realpath(baseDir);
  const realTarget = await fs.promises.realpath(target);
  if (!realTarget.startsWith(realBase + path.sep)) {
    throw new Error('Unsafe archive path traversal blocked.');
  }
  return fs.promises.readFile(target);
}

export async function streamToBuffer(
  stream: AsyncIterable<unknown>,
  maxBytes: number = ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const rawChunk of stream) {
    const chunk = Buffer.isBuffer(rawChunk)
      ? rawChunk
      : rawChunk instanceof Uint8Array
        ? Buffer.from(rawChunk)
        : Buffer.from(String(rawChunk));
    totalBytes += chunk.byteLength;
    if (totalBytes > maxBytes) {
      const destroyable = stream as { destroy?: (err?: Error) => void };
      destroyable.destroy?.();
      throw new Error(
        `Archive entry exceeds maximum safe size (${Math.round(maxBytes / (1024 * 1024))} MB).`
      );
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
