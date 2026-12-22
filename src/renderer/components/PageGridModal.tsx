import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, X } from 'lucide-react';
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
      className="group relative"
    >
      <button
        type="button"
        onClick={onSelect}
        className={`block w-full aspect-[2/3] overflow-hidden bg-ink outline ${
          isCurrent
            ? 'outline-[3px] outline-paper'
            : 'outline-1 outline-line hover:outline-2 hover:outline-soft'
        }`}
      >
        {visible ? (
          comic.isPdf ? (
            pdfDoc ? (
              <PdfThumbnail pdfDoc={pdfDoc} pageIndex={pageIndex} />
            ) : (
              <div className="w-full h-full bg-ink" />
            )
          ) : (
            <img
              src={`comix-page://session/${comic.sessionId}/page/${pageIndex}`}
              alt={`Page ${pageIndex + 1}`}
              loading="lazy"
              draggable={false}
              className="w-full h-full object-cover"
            />
          )
        ) : (
          <div className="w-full h-full bg-ink" />
        )}
      </button>

      <div
        className={`mt-1.5 text-xs tabular-nums ${isCurrent ? 'font-semibold' : 'text-dim'}`}
      >
        {pageIndex + 1}
        {isCurrent && ', you are here'}
      </div>

      {/* Bookmark ribbon */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark();
        }}
        title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
        aria-label={`Toggle bookmark on page ${pageIndex + 1}`}
        className={`absolute top-0 right-2 w-7 h-8 flex items-center justify-center ${
          isBookmarked
            ? 'bg-red text-paper'
            : 'bg-ink text-paper opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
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
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="dialog w-full max-w-5xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pl-5 pr-2 py-2 border-b border-line shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold">Pages</h2>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`h-7 px-2.5 rounded text-xs ${
                  filterMode === 'all'
                    ? 'bg-paper text-ink font-semibold'
                    : 'text-soft hover:bg-hover hover:text-paper'
                }`}
              >
                All ({totalPages})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('bookmarks')}
                className={`h-7 px-2.5 rounded text-xs ${
                  filterMode === 'bookmarks'
                    ? 'bg-paper text-ink font-semibold'
                    : 'text-soft hover:bg-hover hover:text-paper'
                }`}
              >
                Bookmarks ({bookmarks.length})
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close page grid"
            className="w-8 h-8 rounded hover:bg-hover flex items-center justify-center text-soft hover:text-paper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {visibleIndices.length === 0 ? (
            <p className="text-sm text-dim">
              No bookmarks yet. Press <kbd className="key font-sans">B</kbd> while reading to add one.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-4 gap-y-5">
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
