import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ComicSavedSettings,
  ImageFilters,
  ProgressUpdatePayload,
  RecentComicEntry,
} from '../../shared/types';

interface StoredSchema {
  version: 1;
  recent: RecentComicEntry[];
}

const MAX_RECENT_ENTRIES = 25;

export function normalizeProgressKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function getCoverIdForPath(filePath: string): string {
  return crypto.createHash('sha1').update(normalizeProgressKey(filePath)).digest('hex');
}

export class ProgressStore {
  private readonly storePath: string;
  private readonly coversDir: string;
  private data: StoredSchema;

  constructor(storePath: string) {
    this.storePath = storePath;
    this.coversDir = path.join(path.dirname(storePath), 'covers');
    this.data = this.loadFromDisk();
  }

  private loadFromDisk(): StoredSchema {
    try {
      if (!fs.existsSync(this.storePath)) {
        return { version: 1, recent: [] };
      }
      const raw = fs.readFileSync(this.storePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoredSchema>;
      if (parsed && Array.isArray(parsed.recent)) {
        return {
          version: 1,
          recent: parsed.recent.filter(
            (entry): entry is RecentComicEntry =>
              Boolean(entry && typeof entry.filePath === 'string' && typeof entry.lastPage === 'number')
          ),
        };
      }
    } catch {
      // Corrupt or unreadable state file resets gracefully
    }
    return { version: 1, recent: [] };
  }

  private persist(): void {
    const dir = path.dirname(this.storePath);
    fs.mkdirSync(dir, { recursive: true });
    const serialized = JSON.stringify(this.data, null, 2);
    const tmpPath = `${this.storePath}.tmp`;
    try {
      fs.writeFileSync(tmpPath, serialized, 'utf-8');
      fs.renameSync(tmpPath, this.storePath);
    } catch {
      fs.writeFileSync(this.storePath, serialized, 'utf-8');
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
      }
    }
  }

  getCoverFilePath(coverId: string): string | null {
    if (!/^[a-f0-9]{40}$/i.test(coverId)) {
      return null;
    }
    const target = path.join(this.coversDir, `${coverId}.jpg`);
    return fs.existsSync(target) ? target : null;
  }

  saveCoverDataUrl(filePath: string, dataUrl: string): void {
    const match = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      return;
    }
    const buf = Buffer.from(match[1], 'base64');
    if (buf.byteLength === 0 || buf.byteLength > 2 * 1024 * 1024) {
      return;
    }
    fs.mkdirSync(this.coversDir, { recursive: true });
    const coverId = getCoverIdForPath(filePath);
    fs.writeFileSync(path.join(this.coversDir, `${coverId}.jpg`), buf);
  }

  private deleteCoverForPath(filePath: string): void {
    const coverId = getCoverIdForPath(filePath);
    const coverFile = path.join(this.coversDir, `${coverId}.jpg`);
    if (fs.existsSync(coverFile)) {
      try {
        fs.unlinkSync(coverFile);
      } catch {
        // ignore
      }
    }
  }

  getSavedSettings(filePath: string): ComicSavedSettings | undefined {
    const key = normalizeProgressKey(filePath);
    const found = this.data.recent.find((item) => normalizeProgressKey(item.filePath) === key);
    if (!found) {
      return undefined;
    }
    return {
      lastPage: Math.max(0, found.lastPage),
      totalPages: Math.max(1, found.totalPages),
      layoutMode: found.layoutMode ?? 'single',
      rtl: Boolean(found.rtl),
      fitMode: found.fitMode ?? 'fit-screen',
      zoom: typeof found.zoom === 'number' && found.zoom > 0 ? found.zoom : 1,
      bookmarks: Array.isArray(found.bookmarks) ? found.bookmarks : undefined,
      coverOffset: found.coverOffset,
      rotation: found.rotation,
      filters: found.filters as ImageFilters | undefined,
    };
  }

  saveProgress(payload: ProgressUpdatePayload): void {
    const key = normalizeProgressKey(payload.filePath);
    const existingIndex = this.data.recent.findIndex(
      (item) => normalizeProgressKey(item.filePath) === key
    );

    const entry: RecentComicEntry = {
      filePath: path.resolve(payload.filePath),
      title: payload.title,
      format: payload.format,
      lastPage: Math.max(0, payload.lastPage),
      totalPages: Math.max(1, payload.totalPages),
      lastOpenedAt: Date.now(),
      layoutMode: payload.layoutMode,
      rtl: payload.rtl,
      fitMode: payload.fitMode,
      zoom: payload.zoom,
      bookmarks: payload.bookmarks?.length ? [...new Set(payload.bookmarks)].sort((a, b) => a - b) : undefined,
      coverOffset: payload.coverOffset || undefined,
      rotation: payload.rotation || undefined,
      filters: payload.filters,
    };

    if (existingIndex >= 0) {
      this.data.recent.splice(existingIndex, 1);
    }
    this.data.recent.unshift(entry);
    if (this.data.recent.length > MAX_RECENT_ENTRIES) {
      const removed = this.data.recent.slice(MAX_RECENT_ENTRIES);
      this.data.recent.length = MAX_RECENT_ENTRIES;
      for (const old of removed) {
        this.deleteCoverForPath(old.filePath);
      }
    }
    this.persist();
  }

  getRecentFiles(): RecentComicEntry[] {
    return this.data.recent.map((entry) => {
      const coverId = getCoverIdForPath(entry.filePath);
      const coverPath = path.join(this.coversDir, `${coverId}.jpg`);
      let coverUrl: string | undefined;
      if (fs.existsSync(coverPath)) {
        try {
          const stat = fs.statSync(coverPath);
          coverUrl = `comix-page://cover/${coverId}?t=${Math.floor(stat.mtimeMs)}`;
        } catch {
          coverUrl = `comix-page://cover/${coverId}`;
        }
      }
      return {
        ...entry,
        exists: fs.existsSync(entry.filePath),
        coverUrl,
      };
    });
  }

  removeRecentFile(filePath: string): RecentComicEntry[] {
    const key = normalizeProgressKey(filePath);
    this.data.recent = this.data.recent.filter(
      (item) => normalizeProgressKey(item.filePath) !== key
    );
    this.deleteCoverForPath(filePath);
    this.persist();
    return this.getRecentFiles();
  }

  clearRecentFiles(): void {
    this.data.recent = [];
    try {
      fs.rmSync(this.coversDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    this.persist();
  }
}
