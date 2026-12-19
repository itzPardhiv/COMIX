import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ComicFormat,
  FitMode,
  ImageFilters,
  PageLayoutMode,
  ProgressUpdatePayload,
  RotationDegrees,
} from '../../shared/types';

const ALLOWED_FORMATS = new Set<ComicFormat>(['cbr', 'cbz', 'cb7', 'cbt', 'pdf', 'images']);
const ALLOWED_LAYOUTS = new Set<PageLayoutMode>(['single', 'double', 'vertical']);
const ALLOWED_FIT_MODES = new Set<FitMode>([
  'fit-screen',
  'fit-width',
  'fit-height',
  'actual-size',
  'custom',
]);
const ALLOWED_ROTATIONS = new Set<RotationDegrees>([0, 90, 180, 270]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAllowedAppOrigin(
  senderUrl: string | undefined,
  expectedIndexFileUrl: string,
  devServerUrl?: string
): boolean {
  if (!senderUrl) {
    return false;
  }
  try {
    const parsed = new URL(senderUrl);
    if (devServerUrl) {
      const devParsed = new URL(devServerUrl);
      if (parsed.origin === devParsed.origin) {
        return true;
      }
    }
    if (parsed.protocol !== 'file:') {
      return false;
    }
    // Compare decoded file paths, not encoded URL text: Node's pathToFileURL and Chromium
    // percent-encode some characters differently (e.g. "~" in Windows short names such as
    // RUNNER~1, brackets, "#"), which would otherwise reject the app's own window.
    const actualPath = comparableFilePath(parsed);
    const expectedPath = comparableFilePath(new URL(expectedIndexFileUrl));
    return actualPath !== null && actualPath === expectedPath;
  } catch {
    return false;
  }
}

function comparableFilePath(url: URL): string | null {
  if (url.protocol !== 'file:' || (url.host !== '' && url.host !== 'localhost')) {
    return null;
  }
  const bare = new URL(url.href);
  bare.search = '';
  bare.hash = '';
  try {
    const resolved = path.resolve(fileURLToPath(bare));
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  } catch {
    return null;
  }
}

export function isBlockedOutboundUrl(rawUrl: string, allowedDevOrigin?: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (allowedDevOrigin && parsed.origin === allowedDevOrigin) {
      return false;
    }
    // Only allow strictly local application protocols
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'ws:' ||
      parsed.protocol === 'wss:' ||
      parsed.protocol === 'ftp:'
    );
  } catch {
    return true;
  }
}

export function validateSessionId(raw: unknown): string {
  if (typeof raw !== 'string' || !UUID_RE.test(raw)) {
    throw new Error('Invalid session identifier.');
  }
  return raw;
}

export function validateFilePathArg(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Invalid file path argument.');
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096 || trimmed.includes('\0')) {
    throw new Error('Invalid file path format.');
  }
  return path.resolve(trimmed);
}

export function validateOpenPathsArg(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) {
    throw new Error('Invalid file list argument.');
  }
  return raw.map((item) => validateFilePathArg(item));
}

export function validateSaveCoverArgs(
  rawFilePath: unknown,
  rawDataUrl: unknown
): { filePath: string; dataUrl: string } {
  const filePath = validateFilePathArg(rawFilePath);
  if (
    typeof rawDataUrl !== 'string' ||
    rawDataUrl.length > 3 * 1024 * 1024 ||
    !/^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawDataUrl)
  ) {
    throw new Error('Invalid cover image payload.');
  }
  return { filePath, dataUrl: rawDataUrl };
}

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, val));
}

export function validateProgressPayload(raw: unknown): ProgressUpdatePayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid progress payload.');
  }
  const obj = raw as Record<string, unknown>;
  const filePath = validateFilePathArg(obj.filePath);

  if (typeof obj.title !== 'string' || obj.title.length === 0 || obj.title.length > 512) {
    throw new Error('Invalid comic title in progress payload.');
  }
  if (typeof obj.format !== 'string' || !ALLOWED_FORMATS.has(obj.format as ComicFormat)) {
    throw new Error('Invalid comic format in progress payload.');
  }

  const totalPages = Math.max(1, Math.min(50000, Math.floor(clampNumber(obj.totalPages, 1, 1, 50000))));
  const lastPage = Math.max(0, Math.min(totalPages - 1, Math.floor(clampNumber(obj.lastPage, 0, 0, totalPages - 1))));
  const layoutMode = ALLOWED_LAYOUTS.has(obj.layoutMode as PageLayoutMode)
    ? (obj.layoutMode as PageLayoutMode)
    : 'single';
  const fitMode = ALLOWED_FIT_MODES.has(obj.fitMode as FitMode)
    ? (obj.fitMode as FitMode)
    : 'fit-screen';
  const zoom = clampNumber(obj.zoom, 1, 0.25, 4.0);
  const rtl = Boolean(obj.rtl);
  const coverOffset = Boolean(obj.coverOffset);
  const rotation = ALLOWED_ROTATIONS.has(obj.rotation as RotationDegrees)
    ? (obj.rotation as RotationDegrees)
    : 0;

  let bookmarks: number[] | undefined;
  if (Array.isArray(obj.bookmarks)) {
    bookmarks = obj.bookmarks
      .filter((b): b is number => typeof b === 'number' && Number.isInteger(b) && b >= 0 && b < totalPages)
      .slice(0, 5000);
  }

  let filters: ImageFilters | undefined;
  if (obj.filters && typeof obj.filters === 'object') {
    const f = obj.filters as Record<string, unknown>;
    filters = {
      brightness: clampNumber(f.brightness, 100, 60, 150),
      contrast: clampNumber(f.contrast, 100, 70, 160),
      saturation: clampNumber(f.saturation, 100, 0, 150),
      warmth: clampNumber(f.warmth, 0, 0, 45),
      grayscale: Boolean(f.grayscale),
    };
  }

  return {
    filePath,
    title: obj.title,
    format: obj.format as ComicFormat,
    lastPage,
    totalPages,
    layoutMode,
    rtl,
    fitMode,
    zoom,
    bookmarks,
    coverOffset,
    rotation,
    filters,
  };
}
