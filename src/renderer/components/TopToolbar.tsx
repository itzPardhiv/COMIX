import {
  ArrowLeftRight,
  Bookmark,
  BookOpen,
  Clock,
  FileImage,
  FolderOpen,
  HelpCircle,
  Info,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Rows3,
  Scan,
  SlidersHorizontal,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FitMode, OpenComicResult, PageLayoutMode } from '../../shared/types';

interface TopToolbarProps {
  comic: OpenComicResult | null;
  currentPage: number;
  totalPages: number;
  visible: boolean;
  layoutMode: PageLayoutMode;
  rtl: boolean;
  fitMode: FitMode;
  zoom: number;
  isFullscreen: boolean;
  recentCount: number;
  isBookmarked: boolean;
  hasActiveTools: boolean;
  onOpenFile: () => void;
  onLoadSiblingImages: () => void;
  onToggleRecents: () => void;
  onLayoutChange: (mode: PageLayoutMode) => void;
  onToggleRtl: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitScreen: () => void;
  onToggleFitWidth: () => void;
  onToggleBookmark: () => void;
  onTogglePageGrid: () => void;
  onToggleDisplayTools: () => void;
  onToggleInfo: () => void;
  onToggleFullscreen: () => void;
  onToggleShortcuts: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

const FORMAT_LABELS: Record<string, string> = {
  cbr: 'CBR',
  cbz: 'CBZ',
  cb7: 'CB7',
  cbt: 'CBT',
  pdf: 'PDF',
  images: 'IMG',
};

export function TopToolbar({
  comic,
  currentPage,
  totalPages,
  visible,
  layoutMode,
  rtl,
  fitMode,
  zoom,
  isFullscreen,
  recentCount,
  isBookmarked,
  hasActiveTools,
  onOpenFile,
  onLoadSiblingImages,
  onToggleRecents,
  onLayoutChange,
  onToggleRtl,
  onZoomIn,
  onZoomOut,
  onFitScreen,
  onToggleFitWidth,
  onToggleBookmark,
  onTogglePageGrid,
  onToggleDisplayTools,
  onToggleInfo,
  onToggleFullscreen,
  onToggleShortcuts,
  onPointerEnter,
  onPointerLeave,
}: TopToolbarProps) {
  const zoomLabel =
    fitMode === 'fit-screen'
      ? 'Fit'
      : fitMode === 'fit-width'
        ? 'Width'
        : fitMode === 'fit-height'
          ? 'Height'
          : fitMode === 'actual-size'
            ? '1:1'
            : `${Math.round(zoom * 100)}%`;

  const progressPct =
    comic && totalPages > 0
      ? Math.min(100, Math.round(((currentPage + 1) / totalPages) * 100))
      : 0;

  return (
    <header
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`fixed top-0 left-0 right-0 z-40 h-10 flex items-center justify-between px-3 transition-all duration-200 border-b ${
        isFullscreen ? 'pr-3' : 'pr-[140px]'
      } ${
        visible || !comic
          ? 'opacity-100 translate-y-0 bg-[#09090e]/82 backdrop-blur-2xl border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.45)]'
          : 'opacity-0 -translate-y-2 pointer-events-none border-transparent'
      } app-drag-region`}
    >
      {/* Left: Brand + File Open + Recent + Title */}
      <div className="flex items-center gap-2 min-w-0 app-no-drag">
        <div className="flex items-center gap-1.5 pr-1 select-none">
          <div className="w-5 h-5 rounded-md bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 flex items-center justify-center shadow-[0_0_14px_rgba(245,158,11,0.38),inset_0_1px_0_rgba(255,255,255,0.4)]">
            <span className="text-[10px] font-black tracking-tighter text-zinc-950">C</span>
          </div>
          <span className={`text-xs font-bold tracking-[0.18em] text-zinc-100 hidden ${comic ? 'xl:inline' : 'sm:inline'}`}>
            COMIX
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenFile();
          }}
          title="Open Comic File (Ctrl+O)"
          className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] active:scale-[0.98] text-zinc-100 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
          <span className={comic ? 'hidden xl:inline' : ''}>Open</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleRecents();
          }}
          title="Recently Read Comics"
          className="h-7 px-2 rounded-lg hover:bg-white/[0.08] text-zinc-300 hover:text-zinc-100 text-xs flex items-center gap-1.5 transition cursor-pointer"
        >
          <Clock className="w-3.5 h-3.5 text-zinc-400" />
          <span className={comic ? 'hidden lg:inline' : 'hidden md:inline'}>Recent</span>
          {recentCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/[0.08] text-zinc-400 tabular-nums">
              {recentCount}
            </span>
          )}
        </button>

        {comic && (
          <div className="flex items-center gap-2 pl-2 border-l border-white/[0.08] min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/25 text-amber-300 text-[10px] font-semibold tracking-wider shrink-0">
              {FORMAT_LABELS[comic.format] ?? comic.format.toUpperCase()}
            </span>
            <span
              className="text-xs font-medium text-zinc-200 truncate min-w-[64px] max-w-[140px] lg:max-w-[260px]"
              title={comic.filePath}
            >
              {comic.title}
            </span>
            {comic.siblingImageCount && comic.siblingImageCount > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLoadSiblingImages();
                }}
                title={`Load all ${comic.siblingImageCount} images in this folder`}
                className="h-6 px-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <FileImage className="w-3 h-3 text-amber-400" />
                <span className="hidden xl:inline">Folder ({comic.siblingImageCount})</span>
                <span className="xl:hidden tabular-nums">{comic.siblingImageCount}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Reader Mode + RTL + Zoom/Fit + Tools + Fullscreen */}
      <div className="flex items-center gap-1.5 app-no-drag shrink-0">
        {comic && (
          <>
            {/* Reading Layout Segmented Switch */}
            <div
              className="flex items-center bg-white/[0.045] border border-white/[0.08] rounded-lg p-0.5"
              role="group"
              aria-label="Page Layout Mode"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLayoutChange('single');
                }}
                title="Single Page Mode (1)"
                className={`h-6 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors duration-75 cursor-pointer ${
                  layoutMode === 'single'
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Square className="w-3 h-3" />
                <span className="hidden xl:inline">Single</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLayoutChange('double');
                }}
                title="Double Page Mode (2)"
                className={`h-6 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors duration-75 cursor-pointer ${
                  layoutMode === 'double'
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <BookOpen className="w-3 h-3" />
                <span className="hidden xl:inline">Double</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLayoutChange('vertical');
                }}
                title="Vertical Scrolling Mode (3)"
                className={`h-6 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors duration-75 cursor-pointer ${
                  layoutMode === 'vertical'
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Rows3 className="w-3 h-3" />
                <span className="hidden xl:inline">Vertical</span>
              </button>
            </div>

            {/* RTL Manga Mode Toggle */}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleRtl();
              }}
              title={
                rtl
                  ? 'Right-to-Left Manga Mode Active (M)'
                  : 'Switch to Right-to-Left Manga Mode (M)'
              }
              className={`h-7 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                rtl
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.18)]'
                  : 'bg-white/[0.045] border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08]'
              }`}
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span className="hidden lg:inline">{rtl ? 'RTL' : 'LTR'}</span>
            </button>

            {/* Zoom & Fit Controls */}
            <div className="flex items-center bg-white/[0.045] border border-white/[0.08] rounded-lg p-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onZoomOut();
                }}
                title="Zoom Out (-)"
                aria-label="Zoom Out"
                className="h-6 w-6 rounded-md hidden lg:flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (fitMode === 'fit-screen') {
                    onToggleFitWidth();
                  } else {
                    onFitScreen();
                  }
                }}
                title={
                  fitMode === 'fit-screen'
                    ? 'Click for Fit Width (or press 0 for Fit to Screen)'
                    : 'Reset to Fit to Screen (0)'
                }
                className="h-6 px-2 rounded-md text-[11px] font-mono text-zinc-200 hover:bg-white/[0.08] transition cursor-pointer min-w-[44px] text-center"
              >
                {zoomLabel}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onZoomIn();
                }}
                title="Zoom In (+)"
                aria-label="Zoom In"
                className="h-6 w-6 rounded-md hidden lg:flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFitScreen();
                }}
                title="Fit to Screen (0)"
                aria-label="Fit to Screen"
                className={`h-6 px-1.5 rounded-md flex items-center gap-1 text-[11px] transition cursor-pointer ${
                  fitMode === 'fit-screen'
                    ? 'text-amber-300 bg-amber-500/15'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Scan className="w-3 h-3" />
                <span className="hidden 2xl:inline">Fit</span>
              </button>
            </div>

            {/* Bookmark, Pages Grid, Display Tools, Comic Info */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBookmark();
                }}
                title={isBookmarked ? 'Remove Bookmark (B)' : 'Bookmark Page (B)'}
                aria-label="Toggle Bookmark"
                className={`h-7 w-7 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                  isBookmarked
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                    : 'bg-white/[0.045] hover:bg-white/[0.11] border-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePageGrid();
                }}
                title="Pages & Bookmarks Grid (G)"
                aria-label="Pages Grid"
                className="h-7 w-7 rounded-lg bg-white/[0.045] hover:bg-white/[0.11] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleDisplayTools();
                }}
                title="Display, Color & Reader Tools"
                aria-label="Display Tools"
                className={`h-7 w-7 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                  hasActiveTools
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                    : 'bg-white/[0.045] hover:bg-white/[0.11] border-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleInfo();
                }}
                title="Comic Info & Metadata (I)"
                aria-label="Comic Info"
                className="h-7 w-7 rounded-lg bg-white/[0.045] hover:bg-white/[0.11] border border-white/[0.08] hidden lg:flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFullscreen();
          }}
          title={isFullscreen ? 'Exit Full Screen (F / Esc)' : 'Full Screen (F)'}
          aria-label="Toggle Full Screen"
          className="h-7 w-7 rounded-lg bg-white/[0.045] hover:bg-white/[0.11] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleShortcuts();
          }}
          title="Keyboard Shortcuts"
          aria-label="Keyboard Shortcuts"
          className="h-7 w-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Subtle reading progress hairline along bottom edge of toolbar */}
      {comic && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-white/[0.03]">
          <div
            className={`h-full bg-gradient-to-r from-amber-500/80 to-amber-300/90 transition-all duration-200 ${
              rtl ? 'ml-auto' : ''
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </header>
  );
}
