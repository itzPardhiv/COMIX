import { X } from 'lucide-react';
import type { OpenComicResult } from '../../shared/types';
import { formatFileSize } from '../utils/pageLayout';

interface ComicInfoModalProps {
  open: boolean;
  comic: OpenComicResult;
  totalPages: number;
  currentPage: number;
  bookmarksCount: number;
  onClose: () => void;
}

export function ComicInfoModal({
  open,
  comic,
  totalPages,
  currentPage,
  bookmarksCount,
  onClose,
}: ComicInfoModalProps) {
  if (!open) return null;

  const meta = comic.metadata;
  const pageName = comic.pages[currentPage]?.archivePath;

  const rows: Array<{ label: string; value?: string }> = [
    { label: 'Format', value: comic.format.toUpperCase() },
    { label: 'Pages', value: `${totalPages}, now on ${currentPage + 1}` },
    { label: 'File size', value: formatFileSize(comic.fileSizeBytes) },
    { label: 'Bookmarks', value: String(bookmarksCount) },
    { label: 'This page', value: pageName },
    { label: 'Series', value: meta?.series },
    { label: 'Issue title', value: meta?.title },
    { label: 'Issue number', value: meta?.number },
    { label: 'Volume', value: meta?.volume },
    { label: 'Writer', value: meta?.writer },
    { label: 'Penciller', value: meta?.penciller },
    { label: 'Publisher', value: meta?.publisher },
    { label: 'Year', value: meta?.year },
    { label: 'Location', value: comic.filePath },
  ].filter((r) => Boolean(r.value));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="dialog w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 pl-5 pr-2 py-2 border-b border-line">
          <h2 className="text-sm font-semibold truncate">{comic.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comic info"
            className="w-8 h-8 rounded hover:bg-hover flex items-center justify-center text-soft hover:text-paper shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 max-h-[75vh] overflow-y-auto text-sm">
          {meta?.summary && <p className="pt-1 pb-3 leading-relaxed text-soft">{meta.summary}</p>}
          <dl>
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-6 py-2 border-b border-line last:border-b-0"
              >
                <dt className="text-dim shrink-0">{row.label}</dt>
                <dd className="text-right break-all">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
