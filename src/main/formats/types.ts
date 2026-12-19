import type { ComicFormat, ComicMetadata, ComicPageMeta } from '../../shared/types';

export interface ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format: ComicFormat;
  readonly totalPages: number;
  readonly isPdf: boolean;
  readonly pages: ComicPageMeta[];
  readonly initialPage?: number;
  readonly siblingImageCount?: number;
  readonly sourcePaths?: string[];
  readonly metadata?: ComicMetadata;

  /**
   * Returns raw bytes for a given 0-based page index (non-PDF sessions).
   */
  getPageBuffer(pageIndex: number): Promise<Buffer>;

  /**
   * Returns the file path for PDF streaming (PDF sessions only).
   */
  getPdfFilePath?(): string;

  /**
   * Releases any file handles, caches, or temp directories for this session.
   */
  close(): Promise<void>;
}
