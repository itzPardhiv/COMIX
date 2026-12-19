import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  FitMode,
  ImageFilters,
  OpenComicResult,
  PageLayoutMode,
  RotationDegrees,
} from '../../shared/types';
import { buildCssFilterString, getDoubleSpreadIndices } from '../utils/pageLayout';
import type { AutoScrollSpeed } from './DisplayToolsPopover';
import { PdfPageCanvas } from './PdfPageCanvas';

export type NavDirection = 'next' | 'prev' | 'jump';

interface ComicViewportProps {
  comic: OpenComicResult;
  pdfDoc: PDFDocumentProxy | null;
  currentPage: number;
  totalPages: number;
  layoutMode: PageLayoutMode;
  rtl: boolean;
  coverOffset: boolean;
  fitMode: FitMode;
  zoom: number;
  rotation: RotationDegrees;
  filters: ImageFilters;
  loupeActive: boolean;
  autoReadActive: boolean;
  autoReadSpeed: AutoScrollSpeed;
  navDirection: NavDirection;
  onPageChangeFromScroll: (pageIndex: number) => void;
  onNextPage: () => void;
  onPrevPage: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleHud: () => void;
  onStopAutoRead: () => void;
}

interface Size {
  w: number;
  h: number;
}

type LoupeState =
  | {
      kind: 'img';
      clientX: number;
      clientY: number;
      src: string;
      bgW: number;
      bgH: number;
      bgX: number;
      bgY: number;
    }
  | {
      kind: 'canvas';
      clientX: number;
      clientY: number;
      sourceCanvas: HTMLCanvasElement;
      sx: number;
      sy: number;
      sw: number;
      sh: number;
    };

const LOUPE_SIZE = 196;
const LOUPE_ZOOM = 2.2;

const VERTICAL_PX_PER_SEC: Record<AutoScrollSpeed, number> = {
  slow: 48,
  medium: 88,
  fast: 150,
};

function getPageImageUrl(sessionId: string, pageIndex: number): string {
  return `comix-page://session/${sessionId}/page/${pageIndex}`;
}

function computeDisplaySizes(
  nat: Size | undefined,
  slotW: number,
  slotH: number,
  fitMode: FitMode,
  zoom: number,
  rotation: RotationDegrees
): { innerW: number; innerH: number; outerW: number; outerH: number } | null {
  if (!nat || nat.w <= 0 || nat.h <= 0) {
    return null;
  }
  const rotated = rotation === 90 || rotation === 270;
  const visW = rotated ? nat.h : nat.w;
  const visH = rotated ? nat.w : nat.h;

  const fitScreenScale = Math.min(slotW / visW, slotH / visH);
  let scale = fitScreenScale;
  if (fitMode === 'fit-width') {
    scale = slotW / visW;
  } else if (fitMode === 'fit-height') {
    scale = slotH / visH;
  } else if (fitMode === 'actual-size') {
    scale = 1;
  } else if (fitMode === 'custom') {
    scale = fitScreenScale * zoom;
  }

  const innerW = Math.max(40, Math.round(nat.w * scale));
  const innerH = Math.max(40, Math.round(nat.h * scale));
  return {
    innerW,
    innerH,
    outerW: rotated ? innerH : innerW,
    outerH: rotated ? innerW : innerH,
  };
}

function PdfLoupeCanvas({
  loupe,
  cssFilter,
}: {
  loupe: Extract<LoupeState, { kind: 'canvas' }>;
  cssFilter?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    try {
      ctx.drawImage(
        loupe.sourceCanvas,
        loupe.sx,
        loupe.sy,
        loupe.sw,
        loupe.sh,
        0,
        0,
        LOUPE_SIZE,
        LOUPE_SIZE
      );
    } catch {
      // ignore if canvas not ready
    }
  }, [loupe]);

  return (
    <canvas
      ref={ref}
      width={LOUPE_SIZE}
      height={LOUPE_SIZE}
      style={cssFilter ? { filter: cssFilter } : undefined}
      className="w-full h-full block"
    />
  );
}

export function ComicViewport({
  comic,
  pdfDoc,
  currentPage,
  totalPages,
  layoutMode,
  rtl,
  coverOffset,
  fitMode,
  zoom,
  rotation,
  filters,
  loupeActive,
  autoReadActive,
  autoReadSpeed,
  navDirection,
  onPageChangeFromScroll,
  onNextPage,
  onPrevPage,
  onZoomIn,
  onZoomOut,
  onToggleHud,
  onStopAutoRead,
}: ComicViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<Size>({ w: 1200, h: 800 });
  const [naturalSizes, setNaturalSizes] = useState<Record<number, Size>>({});
  const [pageErrors, setPageErrors] = useState<Record<number, boolean>>({});
  const [verticalCenterPage, setVerticalCenterPage] = useState(currentPage);
  const [hoverEdge, setHoverEdge] = useState<'left' | 'right' | null>(null);
  const [loupeState, setLoupeState] = useState<LoupeState | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  const verticalPageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const suppressScrollSyncUntilRef = useRef<number>(0);
  const lastScrolledSessionRef = useRef<string>('');
  const lastLayoutModeRef = useRef<PageLayoutMode>(layoutMode);
  const lastScrollReportedPageRef = useRef<number>(currentPage);

  const cssFilter = useMemo(() => buildCssFilterString(filters), [filters]);

  useEffect(() => {
    setNaturalSizes({});
    setPageErrors({});
    setVerticalCenterPage(currentPage);
    lastScrollReportedPageRef.current = currentPage;
  }, [comic.sessionId]);

  useEffect(() => {
    if (!loupeActive) {
      setLoupeState(null);
    }
  }, [loupeActive]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setContainerSize({
        w: Math.max(200, el.clientWidth),
        h: Math.max(200, el.clientHeight),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (comic.isPdf) return;
    const toPreload = [currentPage - 1, currentPage + 1, currentPage + 2, currentPage + 3];
    for (const idx of toPreload) {
      if (idx >= 0 && idx < totalPages) {
        const img = new Image();
        img.src = getPageImageUrl(comic.sessionId, idx);
      }
    }
  }, [comic.sessionId, comic.isPdf, currentPage, totalPages]);

  const recordNaturalSize = useCallback((idx: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) return;
    setNaturalSizes((prev) => {
      const existing = prev[idx];
      if (existing && existing.w === w && existing.h === h) {
        return prev;
      }
      return { ...prev, [idx]: { w, h } };
    });
  }, []);

  useEffect(() => {
    if (layoutMode !== 'vertical') {
      lastLayoutModeRef.current = layoutMode;
      return;
    }

    const sessionChanged = lastScrolledSessionRef.current !== comic.sessionId;
    const switchedIntoVertical = lastLayoutModeRef.current !== 'vertical';
    const externallyNavigated = lastScrollReportedPageRef.current !== currentPage;

    lastScrolledSessionRef.current = comic.sessionId;
    lastLayoutModeRef.current = layoutMode;

    if (sessionChanged || switchedIntoVertical || externallyNavigated) {
      setVerticalCenterPage(currentPage);
      lastScrollReportedPageRef.current = currentPage;
      const targetEl = verticalPageRefs.current.get(currentPage);
      if (targetEl) {
        suppressScrollSyncUntilRef.current = Date.now() + 350;
        targetEl.scrollIntoView({
          behavior: sessionChanged || switchedIntoVertical ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    }
  }, [comic.sessionId, currentPage, layoutMode]);

  // Vertical Auto-Scroll loop
  useEffect(() => {
    if (!autoReadActive || layoutMode !== 'vertical' || isDragging) {
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let rafId = 0;
    let lastTime = performance.now();
    let remainder = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const delta = VERTICAL_PX_PER_SEC[autoReadSpeed] * dt + remainder;
      const step = Math.floor(delta);
      remainder = delta - step;

      if (step > 0) {
        const maxTop = container.scrollHeight - container.clientHeight;
        if (container.scrollTop >= maxTop - 2) {
          onStopAutoRead();
          return;
        }
        container.scrollTop = Math.min(maxTop, container.scrollTop + step);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [autoReadActive, autoReadSpeed, layoutMode, isDragging, onStopAutoRead]);

  const handleScroll = useCallback(() => {
    if (layoutMode !== 'vertical') return;
    if (Date.now() < suppressScrollSyncUntilRef.current) return;
    const container = containerRef.current;
    if (!container) return;

    const midY = container.scrollTop + container.clientHeight * 0.42;
    let bestIndex = verticalCenterPage;
    let bestDist = Number.POSITIVE_INFINITY;

    verticalPageRefs.current.forEach((el, idx) => {
      const center = el.offsetTop + el.offsetHeight / 2;
      const dist = Math.abs(center - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = idx;
      }
    });

    if (bestIndex !== verticalCenterPage) {
      setVerticalCenterPage(bestIndex);
    }
    if (bestIndex !== lastScrollReportedPageRef.current) {
      lastScrollReportedPageRef.current = bestIndex;
      onPageChangeFromScroll(bestIndex);
    }
  }, [layoutMode, verticalCenterPage, onPageChangeFromScroll]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
          onZoomIn();
        } else if (e.deltaY > 0) {
          onZoomOut();
        }
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [onZoomIn, onZoomOut]);

  useEffect(() => {
    if (layoutMode === 'vertical') return;
    const el = containerRef.current;
    if (el) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
  }, [comic.sessionId, currentPage, layoutMode]);

  const availW = Math.max(180, containerSize.w - 16);
  const availH = Math.max(180, containerSize.h - 16);

  const transitionClass = useMemo(() => {
    if (navDirection === 'jump') return 'animate-page-fade';
    if (navDirection === 'next') {
      return rtl ? 'animate-page-prev-ltr' : 'animate-page-next-ltr';
    }
    return rtl ? 'animate-page-next-ltr' : 'animate-page-prev-ltr';
  }, [navDirection, rtl]);

  const updateLoupeAt = (clientX: number, clientY: number) => {
    if (!loupeActive || rotation !== 0) {
      if (loupeState) setLoupeState(null);
      return;
    }
    const elements = document.elementsFromPoint(clientX, clientY);
    const imgEl = elements.find((el): el is HTMLImageElement => el instanceof HTMLImageElement);
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      const rect = imgEl.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        setLoupeState({
          kind: 'img',
          clientX,
          clientY,
          src: imgEl.src,
          bgW: rect.width * LOUPE_ZOOM,
          bgH: rect.height * LOUPE_ZOOM,
          bgX: LOUPE_SIZE / 2 - relX * LOUPE_ZOOM,
          bgY: LOUPE_SIZE / 2 - relY * LOUPE_ZOOM,
        });
        return;
      }
    }

    const canvasEl = elements.find(
      (el): el is HTMLCanvasElement =>
        el instanceof HTMLCanvasElement && el.dataset.comixPdfPage === 'true'
    );
    if (canvasEl && canvasEl.width > 10 && canvasEl.height > 10) {
      const rect = canvasEl.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const scaleX = canvasEl.width / rect.width;
        const scaleY = canvasEl.height / rect.height;
        const sw = (LOUPE_SIZE / LOUPE_ZOOM) * scaleX;
        const sh = (LOUPE_SIZE / LOUPE_ZOOM) * scaleY;
        const cx = (clientX - rect.left) * scaleX;
        const cy = (clientY - rect.top) * scaleY;
        setLoupeState({
          kind: 'canvas',
          clientX,
          clientY,
          sourceCanvas: canvasEl,
          sx: cx - sw / 2,
          sy: cy - sh / 2,
          sw,
          sh,
        });
        return;
      }
    }

    setLoupeState(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = containerRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (el && layoutMode !== 'vertical' && !dragRef.current.active) {
      const rect = el.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.11) setHoverEdge('left');
      else if (relX > 0.89) setHoverEdge('right');
      else if (hoverEdge !== null) setHoverEdge(null);
    }

    if (loupeActive && !dragRef.current.active) {
      updateLoupeAt(e.clientX, e.clientY);
    }

    if (!dragRef.current.active || !el) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    const canPan =
      el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2;

    if (Math.hypot(dx, dy) >= 6) {
      dragRef.current.moved = true;
      if (canPan) {
        if (!isDragging) setIsDragging(true);
        el.scrollLeft = dragRef.current.scrollLeft - dx;
        el.scrollTop = dragRef.current.scrollTop - dy;
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (isDragging) setIsDragging(false);

    if (wasMoved || e.button !== 0) return;

    const el = containerRef.current;
    if (!el) return;

    if (layoutMode === 'vertical') {
      onToggleHud();
      return;
    }

    const rect = el.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);

    if (relX < 0.25) {
      if (rtl) onNextPage();
      else onPrevPage();
    } else if (relX > 0.75) {
      if (rtl) onPrevPage();
      else onNextPage();
    } else {
      onToggleHud();
    }
  };

  const renderPageVisual = (
    pageIndex: number,
    slotW: number,
    slotH: number,
    extraClass = ''
  ) => {
    const computed = computeDisplaySizes(
      naturalSizes[pageIndex],
      slotW,
      slotH,
      fitMode,
      zoom,
      rotation
    );

    if (comic.isPdf) {
      if (!pdfDoc) {
        return (
          <div className="w-64 h-96 rounded-lg bg-zinc-900/70 border border-white/[0.06] animate-pulse" />
        );
      }
      const rotated = rotation === 90 || rotation === 270;
      const pdfMaxW = rotated ? slotH : slotW;
      const pdfMaxH = rotated ? slotW : fitMode === 'fit-width' ? undefined : slotH;
      const pdfZoom =
        fitMode === 'fit-screen' ? 1 : fitMode === 'actual-size' ? 1.5 : zoom;

      return (
        <div
          style={
            computed
              ? {
                  width: `${computed.outerW}px`,
                  height: `${computed.outerH}px`,
                  filter: cssFilter,
                }
              : { filter: cssFilter }
          }
          className="relative flex items-center justify-center shrink-0"
        >
          <div
            style={
              rotation !== 0 ? { transform: `rotate(${rotation}deg)` } : undefined
            }
          >
            <PdfPageCanvas
              pdfDoc={pdfDoc}
              pageIndex={pageIndex}
              maxWidth={pdfMaxW}
              maxHeight={pdfMaxH}
              zoom={pdfZoom}
              className={`ring-1 ring-white/[0.07] ${extraClass}`}
              onPageMeasured={recordNaturalSize}
            />
          </div>
        </div>
      );
    }

    if (pageErrors[pageIndex]) {
      return (
        <div className="flex flex-col items-center justify-center rounded-xl bg-zinc-900/80 border border-red-500/20 px-8 py-12 text-xs text-red-300">
          Failed to decode page {pageIndex + 1}
        </div>
      );
    }

    const zoomMultiplier = fitMode === 'custom' ? zoom : 1;

    return (
      <div
        style={
          computed
            ? { width: `${computed.outerW}px`, height: `${computed.outerH}px` }
            : undefined
        }
        className="relative flex items-center justify-center shrink-0"
      >
        <img
          src={getPageImageUrl(comic.sessionId, pageIndex)}
          alt={`Page ${pageIndex + 1}`}
          draggable={false}
          onLoad={(e) => {
            recordNaturalSize(
              pageIndex,
              e.currentTarget.naturalWidth,
              e.currentTarget.naturalHeight
            );
          }}
          onError={() => {
            setPageErrors((prev) => ({ ...prev, [pageIndex]: true }));
          }}
          style={{
            ...(computed
              ? { width: `${computed.innerW}px`, height: `${computed.innerH}px` }
              : {
                  maxWidth: `${Math.round(slotW * zoomMultiplier)}px`,
                  maxHeight:
                    fitMode === 'fit-width'
                      ? undefined
                      : `${Math.round(slotH * zoomMultiplier)}px`,
                }),
            filter: cssFilter,
            transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
          }}
          className={`block object-contain select-none ring-1 ring-white/[0.06] shadow-[0_28px_90px_rgba(0,0,0,0.92)] shrink-0 ${extraClass}`}
        />
      </div>
    );
  };

  const doubleIndices = useMemo(
    () => getDoubleSpreadIndices(currentPage, totalPages, rtl, coverOffset),
    [currentPage, totalPages, rtl, coverOffset]
  );

  const verticalTargetWidth = useMemo(() => {
    const base = Math.min(availW * 0.94, 1080);
    if (fitMode === 'fit-width') return availW;
    if (fitMode === 'custom') return Math.max(220, Math.round(base * zoom));
    return Math.round(base);
  }, [availW, fitMode, zoom]);

  const verticalMountMin = Math.max(0, verticalCenterPage - 6);
  const verticalMountMax = Math.min(totalPages - 1, verticalCenterPage + 6);

  const leftActionPossible = rtl ? currentPage + 1 < totalPages : currentPage > 0;
  const rightActionPossible = rtl ? currentPage > 0 : currentPage + 1 < totalPages;

  return (
    <div className="relative h-full w-full bg-[#070709]">
      {/* Subtle hover edge navigation pills in Single/Double modes */}
      {layoutMode !== 'vertical' && leftActionPossible && (
        <div
          className={`pointer-events-none fixed left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-14 rounded-2xl bg-black/55 backdrop-blur-xl border border-white/[0.1] flex items-center justify-center text-zinc-200 shadow-2xl transition-all duration-200 ${
            hoverEdge === 'left' ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2'
          }`}
        >
          <ChevronLeft className="w-5 h-5" />
        </div>
      )}
      {layoutMode !== 'vertical' && rightActionPossible && (
        <div
          className={`pointer-events-none fixed right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-14 rounded-2xl bg-black/55 backdrop-blur-xl border border-white/[0.1] flex items-center justify-center text-zinc-200 shadow-2xl transition-all duration-200 ${
            hoverEdge === 'right' ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-2'
          }`}
        >
          <ChevronRight className="w-5 h-5" />
        </div>
      )}

      {/* Magnifier Loupe Lens */}
      {loupeActive && loupeState && (
        <div
          style={{
            width: `${LOUPE_SIZE}px`,
            height: `${LOUPE_SIZE}px`,
            left: `${loupeState.clientX - LOUPE_SIZE / 2}px`,
            top: `${loupeState.clientY - LOUPE_SIZE / 2}px`,
            ...(loupeState.kind === 'img'
              ? {
                  backgroundImage: `url("${loupeState.src}")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: `${loupeState.bgW}px ${loupeState.bgH}px`,
                  backgroundPosition: `${loupeState.bgX}px ${loupeState.bgY}px`,
                  filter: cssFilter,
                }
              : undefined),
          }}
          className="pointer-events-none fixed z-50 rounded-full overflow-hidden border-2 border-amber-400/80 shadow-[0_20px_60px_rgba(0,0,0,0.9),0_0_0_1px_rgba(0,0,0,0.6)] bg-[#070709]"
        >
          {loupeState.kind === 'canvas' && (
            <PdfLoupeCanvas loupe={loupeState} cssFilter={cssFilter} />
          )}
        </div>
      )}

      <div
        ref={containerRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverEdge(null);
          setLoupeState(null);
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
          setIsDragging(false);
        }}
        className={`h-full w-full overflow-auto bg-[#070709] select-none ${
          isDragging
            ? 'cursor-grabbing'
            : loupeActive
              ? 'cursor-crosshair'
              : 'cursor-default'
        }`}
      >
        {layoutMode === 'single' && (
          <div className="min-h-full min-w-full flex items-center justify-center p-2">
            <div
              key={`${comic.sessionId}-single-${currentPage}`}
              className={`flex items-center justify-center ${transitionClass}`}
            >
              {renderPageVisual(currentPage, availW, availH)}
            </div>
          </div>
        )}

        {layoutMode === 'double' && (
          <div className="min-h-full min-w-full flex items-center justify-center p-2">
            <div
              key={`${comic.sessionId}-double-${currentPage}-${rtl}-${coverOffset}`}
              className={`relative flex items-center justify-center ${transitionClass}`}
            >
              {doubleIndices.length === 1 ? (
                renderPageVisual(doubleIndices[0], availW, availH)
              ) : (
                <div className="relative flex items-center justify-center shadow-[0_28px_90px_rgba(0,0,0,0.92)]">
                  <div className="flex items-center justify-center">
                    {renderPageVisual(
                      doubleIndices[0],
                      Math.floor((availW - 4) / 2),
                      availH,
                      'shadow-none'
                    )}
                  </div>
                  <div className="flex items-center justify-center">
                    {renderPageVisual(
                      doubleIndices[1],
                      Math.floor((availW - 4) / 2),
                      availH,
                      'shadow-none'
                    )}
                  </div>
                  {/* Authentic book spine crease shadow down the center */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-8"
                    style={{
                      background:
                        'linear-gradient(to right, transparent, rgba(0,0,0,0.34) 40%, rgba(0,0,0,0.68) 50%, rgba(0,0,0,0.34) 60%, transparent)',
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {layoutMode === 'vertical' && (
          <div className="w-full flex flex-col items-center gap-3 pt-14 pb-20 px-2">
            {Array.from({ length: totalPages }, (_, idx) => {
              const shouldMount = idx >= verticalMountMin && idx <= verticalMountMax;
              const nat = naturalSizes[idx];
              const estimatedHeight = nat
                ? Math.round((verticalTargetWidth / nat.w) * nat.h)
                : Math.round(verticalTargetWidth * 1.42);

              return (
                <div
                  key={`${comic.sessionId}-v-${idx}`}
                  ref={(node) => {
                    if (node) {
                      verticalPageRefs.current.set(idx, node);
                    } else {
                      verticalPageRefs.current.delete(idx);
                    }
                  }}
                  style={{
                    width: `${verticalTargetWidth}px`,
                    minHeight: shouldMount ? undefined : `${estimatedHeight}px`,
                  }}
                  className="flex items-center justify-center"
                >
                  {shouldMount ? (
                    comic.isPdf ? (
                      pdfDoc ? (
                        <div style={cssFilter ? { filter: cssFilter } : undefined}>
                          <PdfPageCanvas
                            pdfDoc={pdfDoc}
                            pageIndex={idx}
                            maxWidth={verticalTargetWidth}
                            zoom={1}
                            className="ring-1 ring-white/[0.07]"
                            onPageMeasured={recordNaturalSize}
                          />
                        </div>
                      ) : (
                        <div
                          style={{
                            width: `${verticalTargetWidth}px`,
                            height: `${estimatedHeight}px`,
                          }}
                          className="bg-zinc-900/70 rounded-lg animate-pulse"
                        />
                      )
                    ) : (
                      <img
                        src={getPageImageUrl(comic.sessionId, idx)}
                        alt={`Page ${idx + 1}`}
                        draggable={false}
                        onLoad={(e) => {
                          recordNaturalSize(
                            idx,
                            e.currentTarget.naturalWidth,
                            e.currentTarget.naturalHeight
                          );
                        }}
                        style={{
                          width: `${verticalTargetWidth}px`,
                          filter: cssFilter,
                        }}
                        className="block h-auto object-contain ring-1 ring-white/[0.06] shadow-[0_18px_55px_rgba(0,0,0,0.78)]"
                      />
                    )
                  ) : (
                    <div
                      style={{
                        width: `${verticalTargetWidth}px`,
                        height: `${estimatedHeight}px`,
                      }}
                      className="bg-zinc-950/60 border border-white/[0.03] rounded-sm flex items-center justify-center text-[11px] font-mono text-zinc-700"
                    >
                      {idx + 1}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
