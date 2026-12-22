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
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(640px,calc(100vw-32px))] ${
        visible ? '' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div className="h-11 px-2 rounded-md bg-ink border border-line flex items-center gap-2.5">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={(e) => {
            e.currentTarget.blur();
            onPrevPage();
          }}
          title="Previous page"
          aria-label="Previous page"
          className="h-7 w-7 rounded flex items-center justify-center text-soft hover:bg-hover hover:text-paper disabled:opacity-30 disabled:pointer-events-none shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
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
              className="pointer-events-none absolute -top-8 -translate-x-1/2 px-2 py-0.5 rounded bg-paper text-ink text-xs font-semibold tabular-nums whitespace-nowrap"
            >
              Page {hoverPreview.page}
            </div>
          )}

          <div className="absolute inset-x-0 h-1 bg-line overflow-hidden pointer-events-none">
            <div
              className={`h-full bg-red ${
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
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[3px] h-3.5 bg-red"
                />
              );
            })}

          <input
            type="range"
            min={0}
            max={Math.max(0, totalPages - 1)}
            value={currentPage}
            dir={rtl ? 'rtl' : 'ltr'}
            aria-label="Page slider"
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
              className="w-12 h-7 px-1.5 text-center text-xs tabular-nums bg-raised border border-paper rounded text-paper outline-none"
            />
            <span className="ml-1.5 text-xs text-dim tabular-nums">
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
            className="h-7 px-2 rounded hover:bg-hover text-xs tabular-nums shrink-0"
          >
            <span>{pageLabel}</span>
            <span className="text-dim"> / {totalPages}</span>
          </button>
        )}

        <button
          type="button"
          disabled={!canGoNext}
          onClick={(e) => {
            e.currentTarget.blur();
            onNextPage();
          }}
          title="Next page"
          aria-label="Next page"
          className="h-7 w-7 rounded flex items-center justify-center text-soft hover:bg-hover hover:text-paper disabled:opacity-30 disabled:pointer-events-none shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
