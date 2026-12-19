import type { ImageFilters, PageLayoutMode } from '../../shared/types';

export function getDoubleSpreadIndices(
  currentPage: number,
  totalPages: number,
  rtl: boolean,
  coverOffset: boolean
): number[] {
  if (totalPages <= 0) return [0];
  const clamped = Math.max(0, Math.min(totalPages - 1, currentPage));

  if (coverOffset) {
    if (clamped === 0) {
      return [0];
    }
    const anchor = clamped % 2 === 1 ? clamped : clamped - 1;
    const second = anchor + 1 < totalPages ? anchor + 1 : null;
    if (second === null) return [anchor];
    return rtl ? [second, anchor] : [anchor, second];
  }

  const second = clamped + 1 < totalPages ? clamped + 1 : null;
  if (second === null) return [clamped];
  return rtl ? [second, clamped] : [clamped, second];
}

export function stepNextPage(
  currentPage: number,
  totalPages: number,
  layoutMode: PageLayoutMode,
  coverOffset: boolean
): number {
  const maxPage = Math.max(0, totalPages - 1);
  if (layoutMode !== 'double') {
    return Math.min(maxPage, currentPage + 1);
  }
  if (coverOffset) {
    if (currentPage === 0) {
      return Math.min(maxPage, 1);
    }
    const anchor = currentPage % 2 === 1 ? currentPage : currentPage - 1;
    return Math.min(maxPage, anchor + 2);
  }
  return Math.min(maxPage, currentPage + 2);
}

export function stepPrevPage(
  currentPage: number,
  layoutMode: PageLayoutMode,
  coverOffset: boolean
): number {
  if (layoutMode !== 'double') {
    return Math.max(0, currentPage - 1);
  }
  if (coverOffset) {
    if (currentPage <= 1) {
      return 0;
    }
    const anchor = currentPage % 2 === 1 ? currentPage : currentPage - 1;
    return Math.max(0, anchor - 2);
  }
  return Math.max(0, currentPage - 2);
}

export function buildCssFilterString(filters: ImageFilters): string | undefined {
  const parts: string[] = [];
  if (filters.brightness !== 100) parts.push(`brightness(${filters.brightness}%)`);
  if (filters.contrast !== 100) parts.push(`contrast(${filters.contrast}%)`);
  if (filters.saturation !== 100) parts.push(`saturate(${filters.saturation}%)`);
  if (filters.warmth > 0) parts.push(`sepia(${filters.warmth}%)`);
  if (filters.grayscale) parts.push('grayscale(100%)');
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
