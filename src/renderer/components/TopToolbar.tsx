import type { ReactNode } from 'react';
import {
  Bookmark,
  BookOpen,
  CircleHelp,
  Info,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Rows3,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type { FitMode, OpenComicResult, PageLayoutMode } from '../../shared/types';
import { ComixMark } from './ComixMark';

interface TopToolbarProps {
  comic: OpenComicResult | null;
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

const LAYOUTS: { mode: PageLayoutMode; title: string; label: string; icon: ReactNode }[] = [
  { mode: 'single', title: 'One page (1)', label: 'One', icon: <Square className="w-4 h-4" /> },
  { mode: 'double', title: 'Two pages (2)', label: 'Two', icon: <BookOpen className="w-4 h-4" /> },
  { mode: 'vertical', title: 'Scroll (3)', label: 'Scroll', icon: <Rows3 className="w-4 h-4" /> },
];

/** Every toolbar control. Pressed buttons are solid paper; everything else is plain. */
function BarButton({
  title,
  pressed,
  className = '',
  onClick,
  children,
}: {
  title: string;
  pressed?: boolean;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      onClick={(e) => {
        // Give the keyboard back to the reader, so Space keeps turning pages.
        e.currentTarget.blur();
        onClick();
      }}
      className={`h-7 min-w-7 px-1.5 rounded items-center justify-center gap-1.5 text-xs shrink-0 ${
        pressed ? 'bg-paper text-ink font-semibold' : 'text-soft hover:bg-hover hover:text-paper'
      } ${className.includes('hidden') ? '' : 'flex'} ${className}`}
    >
      {children}
    </button>
  );
}

export function TopToolbar({
  comic,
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

  return (
    <header
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`fixed top-0 left-0 right-0 z-40 h-10 flex items-center justify-between gap-3 pl-3 bg-ink border-b border-line ${
        isFullscreen ? 'pr-3' : 'pr-[140px]'
      } ${visible || !comic ? '' : 'opacity-0 pointer-events-none'} app-drag-region`}
    >
      <div className="flex items-center gap-1 min-w-0 app-no-drag">
        <ComixMark className="h-5 w-auto mr-1.5 shrink-0" />

        <BarButton title="Open a comic (Ctrl+O)" onClick={onOpenFile}>
          Open
        </BarButton>
        <BarButton title="Recently read" onClick={onToggleRecents}>
          Recent
          {recentCount > 0 && <span className="text-dim tabular-nums">{recentCount}</span>}
        </BarButton>

        {comic && (
          <div className="flex items-baseline gap-2 pl-3 ml-1 border-l border-line min-w-0">
            <span
              className="text-[13px] font-semibold truncate min-w-[64px] max-w-[150px] lg:max-w-[300px]"
              title={comic.filePath}
            >
              {comic.title}
            </span>
            <span className="text-xs text-dim shrink-0">
              {FORMAT_LABELS[comic.format] ?? comic.format.toUpperCase()}
            </span>
          </div>
        )}
        {comic?.siblingImageCount && comic.siblingImageCount > 1 ? (
          <BarButton
            title={`Open all ${comic.siblingImageCount} pictures in this folder`}
            onClick={onLoadSiblingImages}
          >
            <span className="hidden xl:inline">Open all {comic.siblingImageCount} in folder</span>
            <span className="xl:hidden tabular-nums">+{comic.siblingImageCount - 1}</span>
          </BarButton>
        ) : null}
      </div>

      <div className="flex items-center gap-0.5 app-no-drag shrink-0">
        {comic && (
          <>
            <div className="flex items-center gap-0.5" role="group" aria-label="Page layout">
              {LAYOUTS.map((layout) => (
                <BarButton
                  key={layout.mode}
                  title={layout.title}
                  pressed={layoutMode === layout.mode}
                  onClick={() => onLayoutChange(layout.mode)}
                >
                  {layout.icon}
                  <span className="hidden xl:inline">{layout.label}</span>
                </BarButton>
              ))}
            </div>
            <BarButton
              title={rtl ? 'Manga mode is on, right to left (M)' : 'Manga mode, right to left (M)'}
              pressed={rtl}
              onClick={onToggleRtl}
            >
              Manga
            </BarButton>

            <span className="w-px h-4 bg-line mx-1.5" />

            <BarButton title="Zoom out (-)" className="hidden lg:flex" onClick={onZoomOut}>
              <Minus className="w-4 h-4" />
            </BarButton>
            <BarButton
              title={
                fitMode === 'fit-screen' ? 'Fit to width instead' : 'Back to fit to screen (0)'
              }
              className="min-w-[46px] tabular-nums"
              onClick={fitMode === 'fit-screen' ? onToggleFitWidth : onFitScreen}
            >
              {zoomLabel}
            </BarButton>
            <BarButton title="Zoom in (+)" className="hidden lg:flex" onClick={onZoomIn}>
              <Plus className="w-4 h-4" />
            </BarButton>

            <span className="w-px h-4 bg-line mx-1.5" />

            <BarButton
              title={isBookmarked ? 'Remove bookmark (B)' : 'Bookmark this page (B)'}
              onClick={onToggleBookmark}
            >
              <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-red text-red' : ''}`} />
            </BarButton>
            <BarButton title="All pages and bookmarks (G)" onClick={onTogglePageGrid}>
              <LayoutGrid className="w-4 h-4" />
            </BarButton>
            <BarButton
              title="Picture and reading tools"
              pressed={hasActiveTools}
              onClick={onToggleDisplayTools}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </BarButton>
            <BarButton
              title="About this comic (I)"
              className="hidden lg:flex"
              onClick={onToggleInfo}
            >
              <Info className="w-4 h-4" />
            </BarButton>
          </>
        )}

        <BarButton
          title={isFullscreen ? 'Leave full screen (F)' : 'Full screen (F)'}
          onClick={onToggleFullscreen}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </BarButton>
        <BarButton title="Keyboard shortcuts" onClick={onToggleShortcuts}>
          <CircleHelp className="w-4 h-4" />
        </BarButton>
      </div>
    </header>
  );
}
