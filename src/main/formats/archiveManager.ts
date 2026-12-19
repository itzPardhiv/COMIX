import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { OpenComicResult } from '../../shared/types';
import type { ProgressStore } from '../storage/progressStore';
import { ARCHIVE_LIMITS } from './helpers';
import { ImageComicProvider } from './imageProvider';
import { isComicImageEntry } from './naturalSort';
import { PdfComicProvider } from './pdfProvider';
import { RarComicProvider } from './rarProvider';
import { SevenZipComicProvider } from './sevenZipProvider';
import { TarComicProvider } from './tarProvider';
import type { ComicSessionProvider } from './types';
import { ZipComicProvider } from './zipProvider';

type DetectedArchiveKind = 'rar' | 'zip' | '7z' | 'pdf' | 'tar' | 'image' | 'unknown';

async function sniffFileHeader(filePath: string): Promise<DetectedArchiveKind> {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(300);
    const { bytesRead } = await fh.read(buf, 0, 300, 0);
    if (bytesRead >= 6 && buf.subarray(0, 6).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]))) {
      return 'rar';
    }
    if (
      bytesRead >= 4 &&
      ((buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) ||
        (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x05 && buf[3] === 0x06))
    ) {
      return 'zip';
    }
    if (bytesRead >= 6 && buf.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))) {
      return '7z';
    }
    if (bytesRead >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') {
      return 'pdf';
    }
    if (bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image';
    }
    if (
      bytesRead >= 8 &&
      buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ) {
      return 'image';
    }
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
      buf.subarray(8, 12).toString('latin1') === 'WEBP'
    ) {
      return 'image';
    }
    if (bytesRead >= 263 && buf.subarray(257, 262).toString('latin1') === 'ustar') {
      return 'tar';
    }
    if (bytesRead >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      return 'tar';
    }
    if (bytesRead >= 3 && buf[0] === 0x42 && buf[1] === 0x5a && buf[2] === 0x68) {
      return 'tar';
    }
    if (
      bytesRead >= 6 &&
      buf.subarray(0, 6).equals(Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]))
    ) {
      return 'tar';
    }
    return 'unknown';
  } finally {
    await fh.close();
  }
}

/**
 * Converts low-level library and file-system errors into messages a reader can act on.
 * Messages COMIX already wrote for people are passed through unchanged.
 */
export function toUserFacingError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ENOENT') {
    return new Error('The comic file could not be found. It may have been moved or deleted.');
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new Error('COMIX does not have permission to read this file.');
  }
  if (code === 'EBUSY') {
    return new Error('This file is in use by another program. Close it there and try again.');
  }
  if (/invalid relative path|absolute path|invalid characters in fileName/i.test(raw)) {
    return new Error('This archive contains unsafe file paths, so COMIX did not open it.');
  }
  if (
    /end of central directory|central directory|invalid comment length|invalid local file header|unexpected eof|unexpected end of (data|file)|invalid tar header|incorrect header check|invalid (stored block|block type|distance)|too many length/i.test(
      raw
    )
  ) {
    return new Error('This comic file is damaged or incomplete, so COMIX could not read it.');
  }
  if (/encrypted|password/i.test(raw) && !/not supported|cannot be/i.test(raw)) {
    return new Error('This comic file is password-protected or encrypted, which is not supported.');
  }
  return err instanceof Error ? err : new Error(raw);
}

export class ArchiveManager {
  private readonly sessions = new Map<string, ComicSessionProvider>();
  private readonly progressStore?: ProgressStore;

  constructor(progressStore?: ProgressStore) {
    this.progressStore = progressStore;
  }

  getSession(sessionId: string): ComicSessionProvider | undefined {
    return this.sessions.get(sessionId);
  }

  async closeSession(sessionId: string): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (!existing) {
      return;
    }
    this.sessions.delete(sessionId);
    await existing.close();
  }

  async closeAllSessions(): Promise<void> {
    const entries = [...this.sessions.entries()];
    this.sessions.clear();
    await Promise.all(entries.map(([, provider]) => provider.close()));
  }

  private async createProviderForSingleFile(
    sessionId: string,
    filePath: string
  ): Promise<ComicSessionProvider> {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File not found: ${resolved}`);
    }

    const stat = await fs.promises.stat(resolved);
    if (stat.isDirectory()) {
      return ImageComicProvider.openDirectory(sessionId, resolved);
    }
    if (!stat.isFile()) {
      throw new Error('Selected path is not a regular file.');
    }
    if (stat.size <= 0) {
      throw new Error('Selected comic file is empty (0 bytes).');
    }
    if (stat.size > ARCHIVE_LIMITS.MAX_ARCHIVE_FILE_BYTES) {
      throw new Error('Comic file exceeds the maximum supported size limit (1.5 GB).');
    }

    const ext = path.extname(resolved).toLowerCase();
    const magic = await sniffFileHeader(resolved);

    // Check magic signature first so mislabeled real-world archives open reliably
    // while genuine extensions use their primary native extractors.
    if (ext === '.cbr' || ext === '.rar') {
      if (magic === 'zip') {
        return ZipComicProvider.open(sessionId, resolved);
      }
      if (magic === '7z') {
        return SevenZipComicProvider.open(sessionId, resolved);
      }
      return RarComicProvider.open(sessionId, resolved);
    }

    if (ext === '.cbz' || ext === '.zip') {
      if (magic === 'rar') {
        return RarComicProvider.open(sessionId, resolved);
      }
      if (magic === '7z') {
        return SevenZipComicProvider.open(sessionId, resolved);
      }
      return ZipComicProvider.open(sessionId, resolved);
    }

    if (ext === '.cb7' || ext === '.7z') {
      if (magic === 'rar') {
        return RarComicProvider.open(sessionId, resolved);
      }
      if (magic === 'zip') {
        return ZipComicProvider.open(sessionId, resolved);
      }
      return SevenZipComicProvider.open(sessionId, resolved);
    }

    if (ext === '.cbt' || ext === '.tar' || ext === '.tgz') {
      return TarComicProvider.open(sessionId, resolved);
    }

    if (ext === '.pdf' || magic === 'pdf') {
      return PdfComicProvider.open(sessionId, resolved);
    }

    if (isComicImageEntry(path.basename(resolved)) || magic === 'image') {
      return ImageComicProvider.openSingleOrMulti(sessionId, [resolved]);
    }

    if (magic === 'rar') return RarComicProvider.open(sessionId, resolved);
    if (magic === 'zip') return ZipComicProvider.open(sessionId, resolved);
    if (magic === '7z') return SevenZipComicProvider.open(sessionId, resolved);
    if (magic === 'tar') return TarComicProvider.open(sessionId, resolved);

    throw new Error(
      `Unsupported comic format "${ext || 'unknown'}". Supported formats: CBR, CBZ, CB7, CBT, PDF, JPG, PNG, WEBP.`
    );
  }

  private async toOpenResult(provider: ComicSessionProvider): Promise<OpenComicResult> {
    const savedProgress = this.progressStore?.getSavedSettings(provider.filePath);
    let fileSizeBytes: number | undefined;
    try {
      const stat = await fs.promises.stat(provider.filePath);
      if (stat.isFile()) {
        fileSizeBytes = stat.size;
      }
    } catch {
      // ignore
    }
    return {
      sessionId: provider.sessionId,
      title: provider.title,
      filePath: provider.filePath,
      format: provider.format,
      totalPages: provider.totalPages,
      isPdf: provider.isPdf,
      pdfUrl: provider.isPdf ? `comix-page://session/${provider.sessionId}/pdf` : undefined,
      pages: provider.pages,
      savedProgress,
      initialPage: provider.initialPage,
      siblingImageCount: provider.siblingImageCount,
      sourcePaths: provider.sourcePaths,
      fileSizeBytes,
      metadata: provider.metadata,
    };
  }

  async openPaths(rawPaths: string[]): Promise<OpenComicResult> {
    const cleanPaths = rawPaths
      .map((p) => path.resolve(p))
      .filter((p) => fs.existsSync(p));

    if (cleanPaths.length === 0) {
      throw new Error('Selected comic file could not be found.');
    }

    const sessionId = crypto.randomUUID();
    let provider: ComicSessionProvider;

    if (cleanPaths.length > 1 && cleanPaths.every((p) => isComicImageEntry(path.basename(p)))) {
      provider = await ImageComicProvider.openSingleOrMulti(sessionId, cleanPaths);
    } else {
      try {
        provider = await this.createProviderForSingleFile(sessionId, cleanPaths[0]);
      } catch (err) {
        throw toUserFacingError(err);
      }
    }

    // Close older active sessions only after the new provider opens cleanly
    const oldSessionIds = [...this.sessions.keys()];
    this.sessions.set(sessionId, provider);
    for (const oldId of oldSessionIds) {
      void this.closeSession(oldId);
    }

    return this.toOpenResult(provider);
  }

  async openFolderFromImage(filePath: string): Promise<OpenComicResult> {
    const sessionId = crypto.randomUUID();
    const provider = await ImageComicProvider.openFolderFromImage(sessionId, filePath);
    const oldSessionIds = [...this.sessions.keys()];
    this.sessions.set(sessionId, provider);
    for (const oldId of oldSessionIds) {
      void this.closeSession(oldId);
    }
    return this.toOpenResult(provider);
  }
}
