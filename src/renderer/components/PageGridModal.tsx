import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, LayoutGrid, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { OpenComicResult } from '../../shared/types';

interface PageGridModalProps {
  open: boolean;
  comic: OpenComicResult;
  pdfDoc: PDFDocumentProxy | null;
  currentPage: number;
  totalPages: number;
  bookmarks: number[];
  onClose: () => void;
  onSelectPage: (pageIndex: number) => void;
  onToggleBookmark: (pageIndex: number) => void;
}

function PdfThumbnail({
  pdfDoc,
  pageIndex,
}: {
  pdfDoc: PDFDocumentProxy;
  pageIndex: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function draw() {
      try {
        const page = await pdfDoc.getPage(pageIndex + 1);
        if (cancelled) return;
        const vp1 = page.getViewport({ scale: 1 });
        const scale = 190 / Math.max(1, vp1.width);
        const vp = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        renderTask = page.render({ canvas, viewport: vp });
        await renderTask.promise;
      } catch {
        // ignore canceled or error
      }
    }

    void draw();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageIndex]);

  return <canvas ref={canvasRef} className="w-full h-full object-cover bg-white" />;
}

function GridThumbnailTile({
  comic,
  pdfDoc,
  pageIndex,
  isCurrent,
  isBookmarked,
  onSelect,
  onToggleBookmark,
}: {
  comic: OpenComicResult;
  pdfDoc: PDFDocumentProxy | null;
  pageIndex: number;
  isCurrent: boolean;
  isBookmarked: boolean;
  onSelect: () => void;
  onToggleBookmark: () => void;
}) {
  const tileRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = tileRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={tileRef}
      className={`group relative rounded-xl overflow-hidden bg-zinc-900/80 border transition-all ${
        isCurrent
          ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-[0_0_24px_rgba(245,158,11,0.25)]'
          : 'border-white/[0.08] hover:border-white/[0.22]'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="block w-full aspect-[2/3] overflow-hidden cursor-pointer bg-zinc-950"
      >
        {visible ? (
          comic.isPdf ? (
            pdfDoc ? (
              <PdfThumbnail pdfDoc={pdfDoc} pageIndex={pageIndex} />
            ) : (
              <div className="w-full h-full bg-zinc-900 animate-pulse" />
            )
          ) : (
            <img
              src={`comix-page://session/${comic.sessionId}/page/${pageIndex}`}
              alt={`Page ${pageIndex + 1}`}
              loading="lazy"
              draggable={false}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          )
        ) : (
          <div className="w-full h-full bg-zinc-900/70" />
        )}
      </button>

      {/* Page Number Footer */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pt-5 pb-1.5 flex items-center justify-between">
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums ${
            isCurrent ? 'text-amber-300' : 'text-zinc-200'
          }`}
        >
          {pageIndex + 1}
        </span>
        {isCurrent && (
          <span className="text-[9px] uppercase tracking-wider font-bold text-amber-300">
            Current
          </span>
        )}
      </div>

      {/* Bookmark Ribbon Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark();
        }}
        title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
        aria-label={`Toggle bookmark on page ${pageIndex + 1}`}
        className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-lg flex items-center justify-center backdrop-blur-md transition cursor-pointer ${
          isBookmarked
            ? 'bg-amber-500 text-zinc-950 shadow-lg opacity-100'
            : 'bg-black/60 text-zinc-300 hover:text-white opacity-0 group-hover:opacity-100'
        }`}
      >
        <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
      </button>
    </div>
  );
}

export function PageGridModal({
  open,
  comic,
  pdfDoc,
  currentPage,
  totalPages,
  bookmarks,
  onClose,
  onSelectPage,
  onToggleBookmark,
}: PageGridModalProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'bookmarks'>('all');

  useEffect(() => {
    if (!open) {
      setFilterMode('all');
    }
  }, [open]);

  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const visibleIndices = useMemo(() => {
    if (filterMode === 'bookmarks') {
      return [...bookmarks].filter((idx) => idx >= 0 && idx < totalPages).sort((a, b) => a - b);
    }
    return Array.from({ length: totalPages }, (_, i) => i);
  }, [filterMode, bookmarks, totalPages]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[85vh] rounded-2xl bg-[#0c0c12]/96 border border-white/[0.11] shadow-[0_32px_100px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col overflow-hidden animate-page-fade"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3">
            <LayoutGrid className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Pages & Bookmarks</h2>

            <div className="flex items-center bg-white/[0.05] rounded-lg p-0.5 border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                All ({totalPages})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('bookmarks')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition cursor-pointer ${
                  filterMode === 'bookmarks'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Bookmark className="w-3 h-3" />
                <span>Bookmarks ({bookmarks.length})</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close page grid"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {visibleIndices.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-xs text-zinc-500 gap-2">
              <Bookmark className="w-6 h-6 text-zinc-600" />
              <p>No bookmarked pages yet. Press <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300 font-mono">B</kbd> while reading to bookmark a page.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
              {visibleIndices.map((idx) => (
                <GridThumbnailTile
                  key={idx}
                  comic={comic}
                  pdfDoc={pdfDoc}
                  pageIndex={idx}
                  isCurrent={idx === currentPage}
                  isBookmarked={bookmarkSet.has(idx)}
                  onSelect={() => {
                    onSelectPage(idx);
                    onClose();
                  }}
                  onToggleBookmark={() => onToggleBookmark(idx)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
