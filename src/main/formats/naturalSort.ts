import path from 'node:path';

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
};

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function normalizeArchivePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

export function isSafeArchivePath(rawPath: string): boolean {
  if (!rawPath || rawPath.length > 512) {
    return false;
  }
  // Reject null bytes, control chars, drive letters, and ADS colons
  if (/[\x00-\x1f:]/.test(rawPath)) {
    return false;
  }
  // Reject UNC paths or Windows root prefixes
  if (rawPath.startsWith('\\\\') || rawPath.startsWith('//') || /^[a-zA-Z]:/.test(rawPath)) {
    return false;
  }

  const normalized = normalizeArchivePath(rawPath);
  if (!normalized || normalized.endsWith('/')) {
    return false;
  }
  const segments = normalized.split('/');
  if (segments.length > 32) {
    return false;
  }
  return !segments.some(
    (seg) =>
      seg === '..' ||
      seg === '.' ||
      seg === '' ||
      WINDOWS_RESERVED_NAME_RE.test(seg)
  );
}

export function isComicImageEntry(rawPath: string): boolean {
  if (!isSafeArchivePath(rawPath)) {
    return false;
  }
  const normalized = normalizeArchivePath(rawPath);
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (seg === '__MACOSX') {
      return false;
    }
  }

  const baseName = segments[segments.length - 1];
  if (
    !baseName ||
    baseName.startsWith('._') ||
    baseName.startsWith('.') ||
    baseName.toLowerCase() === 'thumbs.db' ||
    baseName.toLowerCase() === 'desktop.ini'
  ) {
    return false;
  }

  const ext = path.extname(baseName).toLowerCase();
  return ext in IMAGE_MIME_TYPES;
}

export function getImageMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return IMAGE_MIME_TYPES[ext] ?? 'application/octet-stream';
}

export function compareNaturalPaths(a: string, b: string): number {
  const normA = normalizeArchivePath(a);
  const normB = normalizeArchivePath(b);

  const segA = normA.split('/');
  const segB = normB.split('/');
  const len = Math.min(segA.length, segB.length);

  for (let i = 0; i < len; i++) {
    const cmp = collator.compare(segA[i], segB[i]);
    if (cmp !== 0) {
      return cmp;
    }
  }

  if (segA.length !== segB.length) {
    return segA.length - segB.length;
  }

  return normA.localeCompare(normB);
}

export function sortImageEntries<T>(items: T[], getPath: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareNaturalPaths(getPath(a), getPath(b)));
}
