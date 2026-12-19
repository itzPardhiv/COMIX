import { Info, X } from 'lucide-react';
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
    { label: 'Pages', value: `${totalPages} (currently on ${currentPage + 1})` },
    { label: 'File Size', value: formatFileSize(comic.fileSizeBytes) },
    { label: 'Bookmarks', value: String(bookmarksCount) },
    { label: 'Current Entry', value: pageName },
    { label: 'Series', value: meta?.series },
    { label: 'Issue Title', value: meta?.title },
    { label: 'Issue #', value: meta?.number },
    { label: 'Volume', value: meta?.volume },
    { label: 'Writer', value: meta?.writer },
    { label: 'Penciller', value: meta?.penciller },
    { label: 'Publisher', value: meta?.publisher },
    { label: 'Year', value: meta?.year },
  ].filter((r) => Boolean(r.value));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#0d0d13]/96 backdrop-blur-2xl border border-white/[0.11] shadow-[0_28px_90px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden animate-page-fade"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-sm font-semibold text-zinc-100 truncate">
              {comic.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comic info"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-1 gap-2">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-4 py-1 border-b border-white/[0.04] text-xs"
              >
                <span className="text-zinc-500 shrink-0">{row.label}</span>
                <span className="text-zinc-200 font-medium text-right break-all">
                  {row.value}
                </span>
              </div>
            ))}
          </div>

          {meta?.summary && (
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 text-xs text-zinc-300 leading-relaxed">
              {meta.summary}
            </div>
          )}

          <div className="rounded-xl bg-white/[0.025] border border-white/[0.05] px-3 py-2 text-[11px] font-mono text-zinc-400 break-all">
            {comic.filePath}
          </div>
        </div>
      </div>
    </div>
  );
}
