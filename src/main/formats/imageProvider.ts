import fs from 'node:fs';
import path from 'node:path';
import type { ComicPageMeta } from '../../shared/types';
import { ARCHIVE_LIMITS } from './helpers';
import {
  getImageMimeType,
  isComicImageEntry,
  sortImageEntries,
} from './naturalSort';
import type { ComicSessionProvider } from './types';

export class ImageComicProvider implements ComicSessionProvider {
  readonly sessionId: string;
  readonly title: string;
  readonly filePath: string;
  readonly format = 'images' as const;
  readonly totalPages: number;
  readonly isPdf = false;
  readonly pages: ComicPageMeta[];
  readonly initialPage?: number;
  readonly siblingImageCount?: number;
  readonly sourcePaths: string[];

  private readonly imagePaths: string[];
  private closed = false;

  private constructor(
    sessionId: string,
    primaryPath: string,
    title: string,
    imagePaths: string[],
    siblingImageCount?: number,
    initialPage?: number
  ) {
    this.sessionId = sessionId;
    this.filePath = primaryPath;
    this.title = title;
    this.imagePaths = imagePaths;
    this.sourcePaths = imagePaths;
    this.totalPages = imagePaths.length;
    this.initialPage = initialPage;
    this.siblingImageCount = siblingImageCount;
    this.pages = imagePaths.map((imgPath, idx) => ({
      index: idx,
      name: path.basename(imgPath),
      archivePath: path.basename(imgPath),
      mimeType: getImageMimeType(imgPath),
    }));
  }

  static async listSiblingImages(filePath: string): Promise<string[]> {
    const dir = path.dirname(filePath);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const siblingPaths = entries
      .filter((entry) => entry.isFile() && isComicImageEntry(entry.name))
      .map((entry) => path.join(dir, entry.name));
    return sortImageEntries(siblingPaths, (p) => path.basename(p));
  }

  static async openSingleOrMulti(sessionId: string, filePaths: string[]): Promise<ImageComicProvider> {
    const resolved = filePaths.map((p) => path.resolve(p));
    if (resolved.length === 0) {
      throw new Error('No image files provided.');
    }

    if (resolved.length === 1) {
      const target = resolved[0];
      await fs.promises.access(target, fs.constants.R_OK);
      const siblings = await ImageComicProvider.listSiblingImages(target);
      return new ImageComicProvider(
        sessionId,
        target,
        path.basename(target),
        [target],
        siblings.length > 1 ? siblings.length : undefined
      );
    }

    const valid = resolved.filter((p) => isComicImageEntry(path.basename(p)));
    const sorted = sortImageEntries(valid, (p) => path.basename(p));
    if (sorted.length === 0) {
      throw new Error('None of the selected files are supported image formats (JPG, PNG, WEBP).');
    }
    const parentDirName = path.basename(path.dirname(sorted[0])) || 'Images';
    return new ImageComicProvider(sessionId, sorted[0], parentDirName, sorted);
  }

  static async openFolderFromImage(sessionId: string, filePath: string): Promise<ImageComicProvider> {
    const resolved = path.resolve(filePath);
    const siblings = await ImageComicProvider.listSiblingImages(resolved);
    const pathsToUse = siblings.length > 0 ? siblings : [resolved];
    const startIdx = pathsToUse.findIndex(
      (p) => p.toLowerCase() === resolved.toLowerCase()
    );
    const folderName = path.basename(path.dirname(resolved)) || path.basename(resolved);
    return new ImageComicProvider(
      sessionId,
      path.dirname(resolved),
      folderName,
      pathsToUse,
      undefined,
      startIdx >= 0 ? startIdx : 0
    );
  }

  static async openDirectory(sessionId: string, dirPath: string): Promise<ImageComicProvider> {
    const resolvedDir = path.resolve(dirPath);
    const entries = await fs.promises.readdir(resolvedDir, { withFileTypes: true });
    const images = sortImageEntries(
      entries
        .filter((e) => e.isFile() && isComicImageEntry(e.name))
        .map((e) => path.join(resolvedDir, e.name)),
      (p) => path.basename(p)
    );
    if (images.length === 0) {
      throw new Error('No comic images (JPG, PNG, WEBP) found in this folder.');
    }
    return new ImageComicProvider(
      sessionId,
      resolvedDir,
      path.basename(resolvedDir) || 'Comic Folder',
      images
    );
  }

  async getPageBuffer(pageIndex: number): Promise<Buffer> {
    if (this.closed) {
      throw new Error('Comic session is closed.');
    }
    const target = this.imagePaths[pageIndex];
    if (!target) {
      throw new Error(`Page index out of range: ${pageIndex}`);
    }
    const stat = await fs.promises.stat(target);
    if (!stat.isFile() || stat.size > ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES) {
      throw new Error('Image file exceeds maximum supported size limit (100 MB).');
    }
    return fs.promises.readFile(target);
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}
