import fs from 'node:fs';
import path from 'node:path';
import type { ComicPageMeta } from '../../shared/types';
import type { ComicSessionProvider } from './types';

export class PdfComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'pdf' as const;
  readonly totalPages = 1; // Authoritative count updated in renderer via pdfjs-dist on load
  readonly isPdf = true;
  readonly pages: ComicPageMeta[] = [];

  private constructor(sessionId: string, filePath: string) {
    this.sessionId = sessionId;
    this.filePath = path.resolve(filePath);
    this.title = path.parse(this.filePath).name;
  }

  static async open(sessionId: string, filePath: string): Promise<PdfComicProvider> {
    const resolved = path.resolve(filePath);
    const fh = await fs.promises.open(resolved, 'r');
    try {
      const header = Buffer.alloc(1024);
      const { bytesRead } = await fh.read(header, 0, 1024, 0);
      const slice = header.subarray(0, bytesRead).toString('latin1');
      if (!slice.includes('%PDF-')) {
        throw new Error('This file does not appear to be a valid PDF document.');
      }
    } finally {
      await fh.close();
    }
    return new PdfComicProvider(sessionId, resolved);
  }

  getPdfFilePath(): string {
    return this.filePath;
  }

  async getPageBuffer(): Promise<Buffer> {
    throw new Error('PDF pages are rendered directly via PDF.js.');
  }

  async close(): Promise<void> {
    // Nothing to dispose on disk
  }
}
