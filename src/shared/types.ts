export type ComicFormat =
  | 'cbr'
  | 'cbz'
  | 'cb7'
  | 'cbt'
  | 'pdf'
  | 'images';

export type PageLayoutMode = 'single' | 'double' | 'vertical';

export type FitMode = 'fit-screen' | 'fit-width' | 'fit-height' | 'actual-size' | 'custom';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface ImageFilters {
  brightness: number; // 100 = default (60..150)
  contrast: number; // 100 = default (70..160)
  saturation: number; // 100 = default (0..150)
  warmth: number; // 0 = default (0..45)
  grayscale: boolean;
}

export const DEFAULT_IMAGE_FILTERS: ImageFilters = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  grayscale: false,
};

export interface ComicMetadata {
  series?: string;
  title?: string;
  number?: string;
  volume?: string;
  writer?: string;
  penciller?: string;
  publisher?: string;
  year?: string;
  summary?: string;
  mangaRtl?: boolean;
}

export interface ComicPageMeta {
  index: number;
  name: string;
  archivePath: string;
  mimeType: string;
}

export interface ComicSavedSettings {
  lastPage: number;
  totalPages: number;
  layoutMode: PageLayoutMode;
  rtl: boolean;
  fitMode: FitMode;
  zoom: number;
  bookmarks?: number[];
  coverOffset?: boolean;
  rotation?: RotationDegrees;
  filters?: ImageFilters;
}

export interface OpenComicResult {
  sessionId: string;
  title: string;
  filePath: string;
  format: ComicFormat;
  totalPages: number;
  isPdf: boolean;
  pdfUrl?: string;
  pages: ComicPageMeta[];
  savedProgress?: ComicSavedSettings;
  initialPage?: number;
  siblingImageCount?: number;
  sourcePaths?: string[];
  fileSizeBytes?: number;
  metadata?: ComicMetadata;
}

export interface RecentComicEntry {
  filePath: string;
  title: string;
  format: ComicFormat;
  lastPage: number;
  totalPages: number;
  lastOpenedAt: number;
  layoutMode?: PageLayoutMode;
  rtl?: boolean;
  fitMode?: FitMode;
  zoom?: number;
  bookmarks?: number[];
  coverOffset?: boolean;
  rotation?: RotationDegrees;
  filters?: ImageFilters;
  exists?: boolean;
  coverUrl?: string;
}

export interface ProgressUpdatePayload {
  filePath: string;
  title: string;
  format: ComicFormat;
  lastPage: number;
  totalPages: number;
  layoutMode: PageLayoutMode;
  rtl: boolean;
  fitMode: FitMode;
  zoom: number;
  bookmarks?: number[];
  coverOffset?: boolean;
  rotation?: RotationDegrees;
  filters?: ImageFilters;
}

export interface ComixApi {
  openFileDialog: () => Promise<OpenComicResult | null>;
  openPaths: (paths: string[]) => Promise<OpenComicResult | null>;
  loadSiblingImages: (filePath: string) => Promise<OpenComicResult | null>;
  closeSession: (sessionId: string) => Promise<void>;
  getRecentFiles: () => Promise<RecentComicEntry[]>;
  removeRecentFile: (filePath: string) => Promise<RecentComicEntry[]>;
  clearRecentFiles: () => Promise<void>;
  saveProgress: (payload: ProgressUpdatePayload) => Promise<void>;
  saveCover: (filePath: string, jpegDataUrl: string) => Promise<void>;
  toggleFullscreen: () => Promise<boolean>;
  setFullscreen: (fullscreen: boolean) => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
  onFullscreenChanged: (callback: (fullscreen: boolean) => void) => () => void;
  onOpenExternalFile: (callback: (filePath: string) => void) => () => void;
  getInitialFile: () => Promise<string | null>;
  getPathForFile: (file: File) => string;
}

declare global {
  interface Window {
    comix: ComixApi;
  }
}
