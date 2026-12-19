import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { AlertCircle, Pause, Play, UploadCloud, X } from 'lucide-react';
import {
  DEFAULT_IMAGE_FILTERS,
  type FitMode,
  type ImageFilters,
  type OpenComicResult,
  type PageLayoutMode,
  type RecentComicEntry,
  type RotationDegrees,
} from '../shared/types';
import { BottomScrubber } from './components/BottomScrubber';
import { ComicInfoModal } from './components/ComicInfoModal';
import { ComicViewport, type NavDirection } from './components/ComicViewport';
import {
  type AutoScrollSpeed,
  DisplayToolsPopover,
} from './components/DisplayToolsPopover';
import { PageGridModal } from './components/PageGridModal';
import { RecentDrawer } from './components/RecentDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TopToolbar } from './components/TopToolbar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { loadPdfDocument } from './pdf/pdfClient';
import { stepNextPage, stepPrevPage } from './utils/pageLayout';

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 4.0;
const ZOOM_STEP = 0.2;

const PAGED_AUTO_ADVANCE_MS: Record<AutoScrollSpeed, number> = {
  slow: 8000,
  medium: 5000,
  fast: 3000,
};

function cleanIpcError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '');
}

function describePdfError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : String(err);
  if (name === 'PasswordException' || /password/i.test(message)) {
    return 'This PDF is password-protected, which COMIX does not support.';
  }
  if (name === 'InvalidPDFException' || /invalid pdf|pdf header|xref/i.test(message)) {
    return 'This PDF file is damaged or is not a valid PDF document.';
  }
  return 'COMIX could not open this PDF document.';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

async function generateCoverThumbnailFromImage(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const targetW = 240;
      const targetH = Math.max(
        120,
        Math.round((bitmap.height / Math.max(1, bitmap.width)) * targetW)
      );
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.82);
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

async function generateCoverThumbnailFromPdf(doc: PDFDocumentProxy): Promise<string | null> {
  try {
    const page = await doc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = 240 / Math.max(1, vp1.width);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    await page.render({ canvas, viewport: vp }).promise;
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

export function App() {
  const [comic, setComic] = useState<OpenComicResult | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [layoutMode, setLayoutMode] = useState<PageLayoutMode>('single');
  const [rtl, setRtl] = useState(false);
  const [fitMode, setFitMode] = useState<FitMode>('fit-screen');
  const [zoom, setZoom] = useState(1);
  const [navDirection, setNavDirection] = useState<NavDirection>('jump');

  // Advanced reader state
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [coverOffset, setCoverOffset] = useState(false);
  const [rotation, setRotation] = useState<RotationDegrees>(0);
  const [filters, setFilters] = useState<ImageFilters>(DEFAULT_IMAGE_FILTERS);
  const [loupeActive, setLoupeActive] = useState(false);
  const [autoReadActive, setAutoReadActive] = useState(false);
  const [autoReadSpeed, setAutoReadSpeed] = useState<AutoScrollSpeed>('medium');

  // Overlays & modals
  const [recentFiles, setRecentFiles] = useState<RecentComicEntry[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pageGridOpen, setPageGridOpen] = useState(false);
  const [displayToolsOpen, setDisplayToolsOpen] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const hudHoveringRef = useRef(false);
  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const activePdfCleanupRef = useRef<(() => Promise<void>) | null>(null);
  const dragCounterRef = useRef(0);

  const anyModalOpen =
    recentsOpen || shortcutsOpen || pageGridOpen || displayToolsOpen || infoModalOpen;

  const showStatusToast = useCallback((label: string) => {
    setStatusToast(label);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, 1150);
  }, []);

  const refreshRecentFiles = useCallback(async () => {
    try {
      const list = await window.comix.getRecentFiles();
      setRecentFiles(list);
    } catch {
      // ignore
    }
  }, []);

  const bumpHudVisibility = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
    if (!comic || hudHoveringRef.current || anyModalOpen) {
      return;
    }
    hudTimerRef.current = window.setTimeout(() => {
      if (!hudHoveringRef.current && !anyModalOpen) {
        setHudVisible(false);
      }
    }, 2600);
  }, [comic, anyModalOpen]);

  useEffect(() => {
    bumpHudVisibility();
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
    };
  }, [bumpHudVisibility]);

  const applyOpenedComic = useCallback(
    async (result: OpenComicResult) => {
      if (activePdfCleanupRef.current) {
        try {
          await activePdfCleanupRef.current();
        } catch {
          // ignore
        }
        activePdfCleanupRef.current = null;
      }
      setPdfDoc(null);
      setErrorBanner(null);
      setAutoReadActive(false);
      setLoupeActive(false);
      setPageGridOpen(false);
      setDisplayToolsOpen(false);
      setInfoModalOpen(false);

      const saved = result.savedProgress;
      const nextLayout = saved?.layoutMode ?? 'single';
      const nextRtl = saved?.rtl ?? Boolean(result.metadata?.mangaRtl);
      const nextFit = saved?.fitMode ?? 'fit-screen';
      const nextZoom = saved?.zoom ?? 1;
      const nextBookmarks = saved?.bookmarks ?? [];
      const nextCoverOffset = Boolean(saved?.coverOffset);
      const nextRotation: RotationDegrees = saved?.rotation ?? 0;
      const nextFilters: ImageFilters = saved?.filters
        ? { ...DEFAULT_IMAGE_FILTERS, ...saved.filters }
        : DEFAULT_IMAGE_FILTERS;

      if (result.isPdf && result.pdfUrl) {
        let loaded: Awaited<ReturnType<typeof loadPdfDocument>>;
        try {
          loaded = await loadPdfDocument(result.pdfUrl);
        } catch (err) {
          void window.comix.closeSession(result.sessionId).catch(() => undefined);
          throw new Error(describePdfError(err));
        }
        activePdfCleanupRef.current = loaded.destroy;
        const doc = loaded.doc;
        const pageCount = Math.max(1, doc.numPages);
        const startPage = Math.min(pageCount - 1, Math.max(0, saved?.lastPage ?? 0));
        setPdfDoc(doc);
        setComic({ ...result, totalPages: pageCount });
        setTotalPages(pageCount);
        setCurrentPage(startPage);
        setLayoutMode(nextLayout);
        setRtl(nextRtl);
        setFitMode(nextFit);
        setZoom(nextZoom);
        setBookmarks(nextBookmarks.filter((b) => b >= 0 && b < pageCount));
        setCoverOffset(nextCoverOffset);
        setRotation(nextRotation);
        setFilters(nextFilters);
        setNavDirection('jump');
        await window.comix.saveProgress({
          filePath: result.filePath,
          title: result.title,
          format: result.format,
          lastPage: startPage,
          totalPages: pageCount,
          layoutMode: nextLayout,
          rtl: nextRtl,
          fitMode: nextFit,
          zoom: nextZoom,
          bookmarks: nextBookmarks,
          coverOffset: nextCoverOffset,
          rotation: nextRotation,
          filters: nextFilters,
        });

        void generateCoverThumbnailFromPdf(doc).then(async (dataUrl) => {
          if (dataUrl) {
            await window.comix.saveCover(result.filePath, dataUrl);
            await refreshRecentFiles();
          }
        });
      } else {
        const pageCount = Math.max(1, result.totalPages);
        const preferredStart =
          typeof result.initialPage === 'number'
            ? result.initialPage
            : saved?.lastPage ?? 0;
        const startPage = Math.min(pageCount - 1, Math.max(0, preferredStart));
        setComic(result);
        setTotalPages(pageCount);
        setCurrentPage(startPage);
        setLayoutMode(nextLayout);
        setRtl(nextRtl);
        setFitMode(nextFit);
        setZoom(nextZoom);
        setBookmarks(nextBookmarks.filter((b) => b >= 0 && b < pageCount));
        setCoverOffset(nextCoverOffset);
        setRotation(nextRotation);
        setFilters(nextFilters);
        setNavDirection('jump');
        await window.comix.saveProgress({
          filePath: result.filePath,
          title: result.title,
          format: result.format,
          lastPage: startPage,
          totalPages: pageCount,
          layoutMode: nextLayout,
          rtl: nextRtl,
          fitMode: nextFit,
          zoom: nextZoom,
          bookmarks: nextBookmarks,
          coverOffset: nextCoverOffset,
          rotation: nextRotation,
          filters: nextFilters,
        });

        const coverPageUrl = `comix-page://session/${result.sessionId}/page/0`;
        void generateCoverThumbnailFromImage(coverPageUrl).then(async (dataUrl) => {
          if (dataUrl) {
            await window.comix.saveCover(result.filePath, dataUrl);
            await refreshRecentFiles();
          }
        });
      }

      if (!saved && result.metadata?.mangaRtl) {
        showStatusToast('Manga Mode · RTL');
      }

      await refreshRecentFiles();
      setHudVisible(true);
    },
    [refreshRecentFiles, showStatusToast]
  );

  const openFromDialog = useCallback(async () => {
    if (isLoading) return;
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const result = await window.comix.openFileDialog();
      if (result) {
        await applyOpenedComic(result);
      }
    } catch (err) {
      setErrorBanner(cleanIpcError(err));
    } finally {
      setIsLoading(false);
    }
  }, [applyOpenedComic, isLoading]);

  const openFromPaths = useCallback(
    async (paths: string[]) => {
      if (isLoading || paths.length === 0) return;
      setIsLoading(true);
      setErrorBanner(null);
      try {
        const result = await window.comix.openPaths(paths);
        if (result) {
          await applyOpenedComic(result);
        }
      } catch (err) {
        setErrorBanner(cleanIpcError(err));
      } finally {
        setIsLoading(false);
      }
    },
    [applyOpenedComic, isLoading]
  );

  const handleLoadSiblingImages = useCallback(async () => {
    if (!comic || isLoading) return;
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const result = await window.comix.loadSiblingImages(comic.filePath);
      if (result) {
        await applyOpenedComic(result);
      }
    } catch (err) {
      setErrorBanner(cleanIpcError(err));
    } finally {
      setIsLoading(false);
    }
  }, [applyOpenedComic, comic, isLoading]);

  useEffect(() => {
    void refreshRecentFiles();
    void window.comix.isFullscreen().then(setIsFullscreen);

    const unsubFs = window.comix.onFullscreenChanged((fs) => {
      setIsFullscreen(fs);
    });
    const unsubExt = window.comix.onOpenExternalFile((filePath) => {
      void openFromPaths([filePath]);
    });

    void window.comix.getInitialFile().then((initial) => {
      if (initial) {
        void openFromPaths([initial]);
      }
    });

    return () => {
      unsubFs();
      unsubExt();
    };
  }, [openFromPaths, refreshRecentFiles]);

  useEffect(() => {
    if (!comic) return;
    const handle = window.setTimeout(() => {
      void window.comix
        .saveProgress({
          filePath: comic.filePath,
          title: comic.title,
          format: comic.format,
          lastPage: currentPage,
          totalPages,
          layoutMode,
          rtl,
          fitMode,
          zoom,
          bookmarks,
          coverOffset,
          rotation,
          filters,
        })
        .then(() => refreshRecentFiles());
    }, 260);
    return () => window.clearTimeout(handle);
  }, [
    comic,
    currentPage,
    totalPages,
    layoutMode,
    rtl,
    fitMode,
    zoom,
    bookmarks,
    coverOffset,
    rotation,
    filters,
    refreshRecentFiles,
  ]);

  const handleNextPage = useCallback(() => {
    if (!comic) return;
    setNavDirection('next');
    setCurrentPage((prev) => stepNextPage(prev, totalPages, layoutMode, coverOffset));
  }, [comic, totalPages, layoutMode, coverOffset]);

  const handlePrevPage = useCallback(() => {
    if (!comic) return;
    setNavDirection('prev');
    setCurrentPage((prev) => stepPrevPage(prev, layoutMode, coverOffset));
  }, [comic, layoutMode, coverOffset]);

  const handleGoToPage = useCallback(
    (pageIndex: number) => {
      if (!comic) return;
      const clamped = Math.min(totalPages - 1, Math.max(0, pageIndex));
      setNavDirection('jump');
      setCurrentPage(clamped);
    },
    [comic, totalPages]
  );

  // Timed Auto-Read for Single / Double mode
  useEffect(() => {
    if (!comic || !autoReadActive || layoutMode === 'vertical' || anyModalOpen) {
      return;
    }
    const timer = window.setInterval(() => {
      setCurrentPage((prev) => {
        const next = stepNextPage(prev, totalPages, layoutMode, coverOffset);
        if (next === prev) {
          setAutoReadActive(false);
          return prev;
        }
        setNavDirection('next');
        return next;
      });
    }, PAGED_AUTO_ADVANCE_MS[autoReadSpeed]);
    return () => window.clearInterval(timer);
  }, [comic, autoReadActive, autoReadSpeed, layoutMode, totalPages, coverOffset, anyModalOpen]);

  const handlePageChangeFromScroll = useCallback((pageIndex: number) => {
    setCurrentPage(pageIndex);
  }, []);

  const handleZoomIn = useCallback(() => {
    setFitMode('custom');
    setZoom((prev) => {
      const base = fitMode === 'custom' ? prev : 1;
      const next = Math.min(MAX_ZOOM, Math.round((base + ZOOM_STEP) * 100) / 100);
      showStatusToast(`${Math.round(next * 100)}%`);
      return next;
    });
    bumpHudVisibility();
  }, [fitMode, bumpHudVisibility, showStatusToast]);

  const handleZoomOut = useCallback(() => {
    setFitMode('custom');
    setZoom((prev) => {
      const base = fitMode === 'custom' ? prev : 1;
      const next = Math.max(MIN_ZOOM, Math.round((base - ZOOM_STEP) * 100) / 100);
      showStatusToast(`${Math.round(next * 100)}%`);
      return next;
    });
    bumpHudVisibility();
  }, [fitMode, bumpHudVisibility, showStatusToast]);

  const handleFitScreen = useCallback(() => {
    setFitMode('fit-screen');
    setZoom(1);
    showStatusToast('Fit to Screen');
    bumpHudVisibility();
  }, [bumpHudVisibility, showStatusToast]);

  const handleToggleFitWidth = useCallback(() => {
    setFitMode('fit-width');
    setZoom(1);
    showStatusToast('Fit Width');
    bumpHudVisibility();
  }, [bumpHudVisibility, showStatusToast]);

  const handleSelectFitMode = useCallback(
    (mode: FitMode) => {
      setFitMode(mode);
      setZoom(1);
      const label =
        mode === 'fit-screen'
          ? 'Fit to Screen'
          : mode === 'fit-width'
            ? 'Fit Width'
            : mode === 'fit-height'
              ? 'Fit Height'
              : 'Actual Size (1:1)';
      showStatusToast(label);
      bumpHudVisibility();
    },
    [bumpHudVisibility, showStatusToast]
  );

  const handleLayoutChange = useCallback(
    (mode: PageLayoutMode) => {
      setLayoutMode(mode);
      const label =
        mode === 'single'
          ? 'Single Page'
          : mode === 'double'
            ? 'Double Spread'
            : 'Vertical Scroll';
      showStatusToast(label);
      bumpHudVisibility();
    },
    [bumpHudVisibility, showStatusToast]
  );

  const handleToggleRtl = useCallback(() => {
    setRtl((prev) => {
      const next = !prev;
      showStatusToast(next ? 'Manga Mode · RTL' : 'Western · LTR');
      return next;
    });
    bumpHudVisibility();
  }, [bumpHudVisibility, showStatusToast]);

  const handleToggleBookmarkAt = useCallback(
    (pageIndex: number) => {
      setBookmarks((prev) => {
        const exists = prev.includes(pageIndex);
        const next = exists
          ? prev.filter((p) => p !== pageIndex)
          : [...prev, pageIndex].sort((a, b) => a - b);
        showStatusToast(
          exists ? `Removed bookmark on page ${pageIndex + 1}` : `Bookmarked page ${pageIndex + 1}`
        );
        return next;
      });
    },
    [showStatusToast]
  );

  const handleRotate = useCallback(() => {
    setRotation((prev) => {
      const next = ((prev + 90) % 360) as RotationDegrees;
      showStatusToast(next === 0 ? 'Rotation Reset (0°)' : `Rotated ${next}°`);
      return next;
    });
  }, [showStatusToast]);

  const handleToggleLoupe = useCallback(() => {
    setLoupeActive((prev) => {
      const next = !prev;
      showStatusToast(next ? 'Magnifier Loupe On' : 'Magnifier Loupe Off');
      return next;
    });
  }, [showStatusToast]);

  const handleToggleAutoRead = useCallback(() => {
    setAutoReadActive((prev) => {
      const next = !prev;
      showStatusToast(next ? 'Auto-Read Active' : 'Auto-Read Paused');
      return next;
    });
  }, [showStatusToast]);

  const handleToggleFullscreen = useCallback(async () => {
    const next = await window.comix.toggleFullscreen();
    setIsFullscreen(next);
  }, []);

  const isCurrentBookmarked = useMemo(
    () => bookmarks.includes(currentPage),
    [bookmarks, currentPage]
  );

  const hasActiveTools = useMemo(
    () =>
      displayToolsOpen ||
      loupeActive ||
      autoReadActive ||
      coverOffset ||
      rotation !== 0 ||
      filters.brightness !== DEFAULT_IMAGE_FILTERS.brightness ||
      filters.contrast !== DEFAULT_IMAGE_FILTERS.contrast ||
      filters.saturation !== DEFAULT_IMAGE_FILTERS.saturation ||
      filters.warmth !== DEFAULT_IMAGE_FILTERS.warmth ||
      filters.grayscale !== DEFAULT_IMAGE_FILTERS.grayscale,
    [displayToolsOpen, loupeActive, autoReadActive, coverOffset, rotation, filters]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void openFromDialog();
        return;
      }

      if (e.key === 'Escape') {
        if (infoModalOpen) {
          e.preventDefault();
          setInfoModalOpen(false);
          return;
        }
        if (pageGridOpen) {
          e.preventDefault();
          setPageGridOpen(false);
          return;
        }
        if (displayToolsOpen) {
          e.preventDefault();
          setDisplayToolsOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (recentsOpen) {
          e.preventDefault();
          setRecentsOpen(false);
          return;
        }
        if (loupeActive) {
          e.preventDefault();
          setLoupeActive(false);
          return;
        }
        if (autoReadActive) {
          e.preventDefault();
          setAutoReadActive(false);
          return;
        }
        if (isFullscreen) {
          e.preventDefault();
          void window.comix.setFullscreen(false);
        } else {
          void window.comix.isFullscreen().then((fs) => {
            if (fs) {
              void window.comix.setFullscreen(false);
            }
          });
        }
        return;
      }

      if (isEditableTarget(e.target)) {
        return;
      }

      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void handleToggleFullscreen();
        return;
      }

      if (!comic) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        // In right-to-left (manga) mode the next page lies to the left, matching the
        // click zones and the mirrored page slider.
        if (rtl) handlePrevPage();
        else handleNextPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (rtl) handleNextPage();
        else handlePrevPage();
      } else if (e.key === ' ') {
        e.preventDefault();
        if (e.shiftKey) {
          handlePrevPage();
        } else {
          handleNextPage();
        }
      } else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        handleFitScreen();
      } else if (e.key === '1') {
        handleLayoutChange('single');
      } else if (e.key === '2') {
        handleLayoutChange('double');
      } else if (e.key === '3') {
        handleLayoutChange('vertical');
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleRtl();
      } else if (e.key.toLowerCase() === 'b') {
        handleToggleBookmarkAt(currentPage);
      } else if (e.key.toLowerCase() === 'g') {
        setPageGridOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'r') {
        handleRotate();
      } else if (e.key.toLowerCase() === 'l') {
        handleToggleLoupe();
      } else if (e.key.toLowerCase() === 'a') {
        handleToggleAutoRead();
      } else if (e.key.toLowerCase() === 'i') {
        setInfoModalOpen((prev) => !prev);
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleGoToPage(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        handleGoToPage(totalPages - 1);
      } else if (e.key.toLowerCase() === 'h') {
        setHudVisible((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    comic,
    currentPage,
    totalPages,
    isFullscreen,
    recentsOpen,
    shortcutsOpen,
    pageGridOpen,
    displayToolsOpen,
    infoModalOpen,
    loupeActive,
    autoReadActive,
    openFromDialog,
    handleToggleFullscreen,
    handleNextPage,
    handlePrevPage,
    handleZoomIn,
    handleZoomOut,
    handleFitScreen,
    handleLayoutChange,
    handleToggleRtl,
    rtl,
    handleToggleBookmarkAt,
    handleRotate,
    handleToggleLoupe,
    handleToggleAutoRead,
    handleGoToPage,
  ]);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setDragOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setDragOver(false);

    const droppedFiles = Array.from(e.dataTransfer.files);
    const paths = droppedFiles
      .map((file) => window.comix.getPathForFile(file))
      .filter(Boolean);

    if (paths.length > 0) {
      void openFromPaths(paths);
    }
  };

  return (
    <div
      onMouseMove={bumpHudVisibility}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative h-screen w-screen overflow-hidden bg-[#070709] text-zinc-100"
    >
      <TopToolbar
        comic={comic}
        currentPage={currentPage}
        totalPages={totalPages}
        visible={hudVisible}
        layoutMode={layoutMode}
        rtl={rtl}
        fitMode={fitMode}
        zoom={zoom}
        isFullscreen={isFullscreen}
        recentCount={recentFiles.length}
        isBookmarked={isCurrentBookmarked}
        hasActiveTools={hasActiveTools}
        onOpenFile={() => void openFromDialog()}
        onLoadSiblingImages={() => void handleLoadSiblingImages()}
        onToggleRecents={() => setRecentsOpen((prev) => !prev)}
        onLayoutChange={handleLayoutChange}
        onToggleRtl={handleToggleRtl}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitScreen={handleFitScreen}
        onToggleFitWidth={handleToggleFitWidth}
        onToggleBookmark={() => handleToggleBookmarkAt(currentPage)}
        onTogglePageGrid={() => setPageGridOpen((prev) => !prev)}
        onToggleDisplayTools={() => setDisplayToolsOpen((prev) => !prev)}
        onToggleInfo={() => setInfoModalOpen((prev) => !prev)}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onToggleShortcuts={() => setShortcutsOpen((prev) => !prev)}
        onPointerEnter={() => {
          hudHoveringRef.current = true;
          if (hudTimerRef.current !== null) {
            window.clearTimeout(hudTimerRef.current);
            hudTimerRef.current = null;
          }
          setHudVisible(true);
        }}
        onPointerLeave={() => {
          hudHoveringRef.current = false;
          bumpHudVisibility();
        }}
      />

      {comic ? (
        <>
          <ComicViewport
            comic={comic}
            pdfDoc={pdfDoc}
            currentPage={currentPage}
            totalPages={totalPages}
            layoutMode={layoutMode}
            rtl={rtl}
            coverOffset={coverOffset}
            fitMode={fitMode}
            zoom={zoom}
            rotation={rotation}
            filters={filters}
            loupeActive={loupeActive}
            autoReadActive={autoReadActive && !anyModalOpen}
            autoReadSpeed={autoReadSpeed}
            navDirection={navDirection}
            onPageChangeFromScroll={handlePageChangeFromScroll}
            onNextPage={handleNextPage}
            onPrevPage={handlePrevPage}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onToggleHud={() => setHudVisible((prev) => !prev)}
            onStopAutoRead={() => setAutoReadActive(false)}
          />

          <BottomScrubber
            visible={hudVisible}
            currentPage={currentPage}
            totalPages={totalPages}
            layoutMode={layoutMode}
            rtl={rtl}
            coverOffset={coverOffset}
            bookmarks={bookmarks}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
            onGoToPage={handleGoToPage}
            onPointerEnter={() => {
              hudHoveringRef.current = true;
              if (hudTimerRef.current !== null) {
                window.clearTimeout(hudTimerRef.current);
                hudTimerRef.current = null;
              }
              setHudVisible(true);
            }}
            onPointerLeave={() => {
              hudHoveringRef.current = false;
              bumpHudVisibility();
            }}
          />

          {/* Compact Auto-Read Live Controller Pill */}
          {autoReadActive && (
            <div className="fixed bottom-18 right-4 z-40 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0d0d13]/92 backdrop-blur-xl border border-amber-400/35 shadow-xl text-xs">
              <Play className="w-3 h-3 text-amber-400 fill-current animate-pulse" />
              <span className="text-amber-200 font-medium capitalize">{autoReadSpeed}</span>
              <button
                type="button"
                onClick={() => setAutoReadActive(false)}
                title="Pause Auto-Read (A)"
                className="p-1 rounded-full hover:bg-white/[0.1] text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <Pause className="w-3 h-3" />
              </button>
            </div>
          )}

          <DisplayToolsPopover
            open={displayToolsOpen}
            layoutMode={layoutMode}
            fitMode={fitMode}
            coverOffset={coverOffset}
            rotation={rotation}
            loupeActive={loupeActive}
            autoReadActive={autoReadActive}
            autoReadSpeed={autoReadSpeed}
            filters={filters}
            onSelectFitMode={handleSelectFitMode}
            onToggleCoverOffset={() => {
              setCoverOffset((prev) => {
                const next = !prev;
                showStatusToast(next ? 'Solo Cover Pairing On' : 'Solo Cover Pairing Off');
                return next;
              });
            }}
            onRotate={handleRotate}
            onToggleLoupe={handleToggleLoupe}
            onToggleAutoRead={handleToggleAutoRead}
            onChangeAutoReadSpeed={setAutoReadSpeed}
            onUpdateFilters={setFilters}
            onResetAll={() => {
              setFilters(DEFAULT_IMAGE_FILTERS);
              setRotation(0);
              showStatusToast('Display Reset');
            }}
            onClose={() => setDisplayToolsOpen(false)}
          />

          <PageGridModal
            open={pageGridOpen}
            comic={comic}
            pdfDoc={pdfDoc}
            currentPage={currentPage}
            totalPages={totalPages}
            bookmarks={bookmarks}
            onClose={() => setPageGridOpen(false)}
            onSelectPage={handleGoToPage}
            onToggleBookmark={handleToggleBookmarkAt}
          />

          <ComicInfoModal
            open={infoModalOpen}
            comic={comic}
            totalPages={totalPages}
            currentPage={currentPage}
            bookmarksCount={bookmarks.length}
            onClose={() => setInfoModalOpen(false)}
          />
        </>
      ) : (
        <WelcomeScreen
          recentFiles={recentFiles}
          isLoading={isLoading}
          onOpenFile={() => void openFromDialog()}
          onOpenRecent={(filePath) => void openFromPaths([filePath])}
          onRemoveRecent={(filePath) => {
            void window.comix.removeRecentFile(filePath).then(setRecentFiles);
          }}
        />
      )}

      {/* Brief Floating Feedback Toast */}
      {statusToast && (
        <div className="pointer-events-none fixed top-14 left-1/2 z-40 px-3.5 py-1.5 rounded-full bg-[#0d0d13]/90 backdrop-blur-xl border border-white/[0.12] shadow-[0_10px_30px_rgba(0,0,0,0.75)] text-xs font-medium tracking-wide text-amber-200 animate-toast-pop">
          {statusToast}
        </div>
      )}

      <RecentDrawer
        open={recentsOpen}
        recentFiles={recentFiles}
        activeFilePath={comic?.filePath}
        onClose={() => setRecentsOpen(false)}
        onOpenRecent={(filePath) => void openFromPaths([filePath])}
        onRemoveRecent={(filePath) => {
          void window.comix.removeRecentFile(filePath).then(setRecentFiles);
        }}
        onClearAll={() => {
          void window.comix.clearRecentFiles().then(() => setRecentFiles([]));
        }}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {dragOver && (
        <div className="fixed inset-0 z-50 bg-[#070709]/88 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="w-full max-w-md rounded-3xl border-2 border-dashed border-amber-400/75 bg-amber-500/[0.06] p-10 text-center shadow-[0_0_90px_rgba(245,158,11,0.2)]">
            <UploadCloud className="w-12 h-12 text-amber-400 mx-auto mb-3" />
            <p className="text-base font-semibold text-zinc-100">Drop to Read in COMIX</p>
            <p className="mt-1 text-xs text-zinc-400">
              CBR, CBZ, CB7, CBT, PDF, JPG, PNG, WEBP or image folder
            </p>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100vw-32px)] rounded-xl bg-red-950/90 border border-red-400/35 backdrop-blur-xl px-4 py-3 shadow-2xl flex items-start gap-3 animate-page-fade">
          <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
          <p className="text-xs text-red-100 flex-1 leading-relaxed">{errorBanner}</p>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
export default App;
