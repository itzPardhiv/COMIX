import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PageLayoutMode } from '../../shared/types';
import { getDoubleSpreadIndices } from '../utils/pageLayout';

interface BottomScrubberProps {
  visible: boolean;
  currentPage: number; // 0-based
  totalPages: number;
  layoutMode: PageLayoutMode;
  rtl: boolean;
  coverOffset: boolean;
  bookmarks: number[];
  onPrevPage: () => void;
  onNextPage: () => void;
  onGoToPage: (pageIndex: number) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

export function BottomScrubber({
  visible,
  currentPage,
  totalPages,
  layoutMode,
  rtl,
  coverOffset,
  bookmarks,
  onPrevPage,
  onNextPage,
  onGoToPage,
  onPointerEnter,
  onPointerLeave,
}: BottomScrubberProps) {
  const [editing, setEditing] = useState(false);
  const [draftPage, setDraftPage] = useState('');
  const [hoverPreview, setHoverPreview] = useState<{ page: number; pct: number } | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEditing(false);
  }, [currentPage, totalPages]);

  const canGoPrev = currentPage > 0;
  const canGoNext = currentPage + 1 < totalPages;

  const progressPercent =
    totalPages > 1 ? Math.round((currentPage / (totalPages - 1)) * 100) : 100;

  let pageLabel = `${currentPage + 1}`;
  if (layoutMode === 'double') {
    const spread = getDoubleSpreadIndices(currentPage, totalPages, false, coverOffset);
    if (spread.length === 2) {
      pageLabel = `${spread[0] + 1}–${spread[1] + 1}`;
    } else if (spread.length === 1) {
      pageLabel = `${spread[0] + 1}`;
    }
  }

  const submitJump = () => {
    const parsed = Number.parseInt(draftPage.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= totalPages) {
      onGoToPage(parsed - 1);
    }
    setEditing(false);
  };

  const handleTrackMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (totalPages <= 1 || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const rawPct = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const logicalRatio = rtl ? 1 - rawPct : rawPct;
    const hoveredIndex = Math.round(logicalRatio * (totalPages - 1));
    setHoverPreview({
      page: hoveredIndex + 1,
      pct: rawPct * 100,
    });
  };

  return (
    <div
      onPointerEnter={onPointerEnter}
      onPointerLeave={() => {
        setHoverPreview(null);
        onPointerLeave();
      }}
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(640px,calc(100vw-32px))] transition-all duration-200 ${
        visible
          ? 'opacity-100 translate-y-0'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <div className="h-11 px-3 rounded-2xl bg-[#0b0b11]/88 backdrop-blur-2xl border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_54px_rgba(0,0,0,0.85)] flex items-center gap-2.5">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={(e) => {
            e.currentTarget.blur();
            onPrevPage();
          }}
          title="Previous Page (Left Arrow)"
          aria-label="Previous Page"
          className="h-7 px-2 rounded-lg flex items-center gap-1 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {/* Scrubber track (respects RTL manga direction visually + hover preview + bookmark ticks) */}
        <div
          ref={trackRef}
          onMouseMove={handleTrackMouseMove}
          onMouseLeave={() => setHoverPreview(null)}
          className="relative flex-1 flex items-center h-6"
        >
          {hoverPreview && (
            <div
              style={{ left: `${hoverPreview.pct}%` }}
              className="pointer-events-none absolute -top-8 -translate-x-1/2 px-2 py-0.5 rounded-md bg-zinc-900/95 border border-white/[0.12] text-[10px] font-mono text-amber-200 shadow-lg whitespace-nowrap"
            >
              Page {hoverPreview.page}
            </div>
          )}

          <div className="absolute inset-x-0 h-1 rounded-full bg-white/[0.11] overflow-hidden pointer-events-none">
            <div
              className={`h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-150 ${
                rtl ? 'ml-auto' : ''
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Bookmark Ticks */}
          {totalPages > 1 &&
            bookmarks.map((bmIdx) => {
              const ratio = Math.min(1, Math.max(0, bmIdx / (totalPages - 1)));
              const leftPct = (rtl ? 1 - ratio : ratio) * 100;
              return (
                <div
                  key={bmIdx}
                  style={{ left: `${leftPct}%` }}
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-2.5 rounded-full bg-amber-300/85"
                />
              );
            })}

          <input
            type="range"
            min={0}
            max={Math.max(0, totalPages - 1)}
            value={currentPage}
            dir={rtl ? 'rtl' : 'ltr'}
            aria-label="Page Scrubber"
            onChange={(e) => {
              onGoToPage(Number.parseInt(e.target.value, 10));
            }}
            onMouseUp={(e) => e.currentTarget.blur()}
            className="comix-scrubber relative z-10 w-full"
          />
        </div>

        {/* Page Counter / Direct Jump */}
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitJump();
            }}
            className="flex items-center shrink-0"
          >
            <input
              type="text"
              autoFocus
              value={draftPage}
              onChange={(e) => setDraftPage(e.target.value.replace(/[^0-9]/g, ''))}
              onBlur={submitJump}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              aria-label="Jump to page number"
              className="w-12 h-6 px-1.5 text-center font-mono text-xs bg-zinc-900 border border-amber-400/50 rounded-md text-zinc-100 outline-none"
            />
            <span className="ml-1.5 font-mono text-xs text-zinc-400 tabular-nums">
              / {totalPages}
            </span>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftPage(String(currentPage + 1));
              setEditing(true);
            }}
            title="Click to jump to page"
            className="h-7 px-2 rounded-lg hover:bg-white/[0.08] font-mono text-xs text-zinc-200 tabular-nums transition cursor-pointer shrink-0"
          >
            <span>{pageLabel}</span>
            <span className="text-zinc-500"> / {totalPages}</span>
          </button>
        )}

        <button
          type="button"
          disabled={!canGoNext}
          onClick={(e) => {
            e.currentTarget.blur();
            onNextPage();
          }}
          title="Next Page (Right Arrow / Space)"
          aria-label="Next Page"
          className="h-7 px-2 rounded-lg flex items-center gap-1 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer shrink-0"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
