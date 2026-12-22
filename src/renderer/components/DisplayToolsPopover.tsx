import {
  BookOpenCheck,
  Play,
  RotateCw,
  Search,
  Square,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_FILTERS,
  type FitMode,
  type ImageFilters,
  type PageLayoutMode,
  type RotationDegrees,
} from '../../shared/types';

export type AutoScrollSpeed = 'slow' | 'medium' | 'fast';

interface DisplayToolsPopoverProps {
  open: boolean;
  layoutMode: PageLayoutMode;
  fitMode: FitMode;
  coverOffset: boolean;
  rotation: RotationDegrees;
  loupeActive: boolean;
  autoReadActive: boolean;
  autoReadSpeed: AutoScrollSpeed;
  filters: ImageFilters;
  onSelectFitMode: (mode: FitMode) => void;
  onToggleCoverOffset: () => void;
  onRotate: () => void;
  onToggleLoupe: () => void;
  onToggleAutoRead: () => void;
  onChangeAutoReadSpeed: (speed: AutoScrollSpeed) => void;
  onUpdateFilters: (next: ImageFilters) => void;
  onResetAll: () => void;
  onClose: () => void;
}

const FIT_OPTIONS: { mode: FitMode; label: string }[] = [
  { mode: 'fit-screen', label: 'Fit screen' },
  { mode: 'fit-width', label: 'Fit width' },
  { mode: 'fit-height', label: 'Fit height' },
  { mode: 'actual-size', label: 'Actual size' },
];

export function DisplayToolsPopover({
  open,
  layoutMode,
  fitMode,
  coverOffset,
  rotation,
  loupeActive,
  autoReadActive,
  autoReadSpeed,
  filters,
  onSelectFitMode,
  onToggleCoverOffset,
  onRotate,
  onToggleLoupe,
  onToggleAutoRead,
  onChangeAutoReadSpeed,
  onUpdateFilters,
  onResetAll,
  onClose,
}: DisplayToolsPopoverProps) {
  if (!open) return null;

  const isFiltered =
    filters.brightness !== DEFAULT_IMAGE_FILTERS.brightness ||
    filters.contrast !== DEFAULT_IMAGE_FILTERS.contrast ||
    filters.saturation !== DEFAULT_IMAGE_FILTERS.saturation ||
    filters.warmth !== DEFAULT_IMAGE_FILTERS.warmth ||
    filters.grayscale !== DEFAULT_IMAGE_FILTERS.grayscale ||
    rotation !== 0;

  return (
    <div
      className="fixed inset-0 z-40"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="dialog fixed top-12 right-3 w-80 max-h-[calc(100vh-64px)] overflow-y-auto p-4 space-y-5"
      >
        {/* Fit Modes */}
        <div>
          <div className="text-sm font-semibold mb-2">
            Page size
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {FIT_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                onClick={() => onSelectFitMode(opt.mode)}
                className={`h-7 px-2.5 rounded text-xs border ${
                  fitMode === opt.mode
                    ? 'bg-paper text-ink border-paper font-semibold'
                    : 'border-line text-soft hover:bg-hover hover:text-paper'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Reading Tools */}
        <div>
          <div className="text-sm font-semibold mb-2">
            Reading
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onRotate}
              title="Rotate 90° (R)"
              className={`h-8 px-2.5 rounded text-xs flex items-center gap-2 border ${
                rotation !== 0
                  ? 'bg-paper text-ink border-paper font-semibold'
                  : 'border-line text-soft hover:bg-hover hover:text-paper'
              }`}
            >
              <RotateCw className="w-4 h-4" />
              <span>Rotate {rotation > 0 ? `${rotation}°` : ''}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLoupe}
              title="Magnifier (L)"
              className={`h-8 px-2.5 rounded text-xs flex items-center gap-2 border ${
                loupeActive
                  ? 'bg-paper text-ink border-paper font-semibold'
                  : 'border-line text-soft hover:bg-hover hover:text-paper'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Magnifier</span>
            </button>

            <button
              type="button"
              disabled={layoutMode !== 'double'}
              onClick={onToggleCoverOffset}
              title="Show page 1 on its own in two-page view"
              className={`h-8 px-2.5 rounded text-xs flex items-center gap-2 border disabled:opacity-40 disabled:pointer-events-none ${
                coverOffset
                  ? 'bg-paper text-ink border-paper font-semibold'
                  : 'border-line text-soft hover:bg-hover hover:text-paper'
              }`}
            >
              <BookOpenCheck className="w-4 h-4" />
              <span>Cover alone</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoRead}
              title="Turn pages automatically (A)"
              className={`h-8 px-2.5 rounded text-xs flex items-center gap-2 border ${
                autoReadActive
                  ? 'bg-paper text-ink border-paper font-semibold'
                  : 'border-line text-soft hover:bg-hover hover:text-paper'
              }`}
            >
              {autoReadActive ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>Auto-turn</span>
            </button>
          </div>

          {autoReadActive && (
            <div className="mt-2 flex items-center justify-between gap-1">
              <span className="text-xs text-soft">Speed</span>
              <div className="flex items-center gap-1">
                {(['slow', 'medium', 'fast'] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onChangeAutoReadSpeed(spd)}
                    className={`h-7 px-2.5 rounded text-xs capitalize ${
                      autoReadSpeed === spd
                        ? 'bg-paper text-ink font-semibold'
                        : 'text-soft hover:bg-hover hover:text-paper'
                    }`}
                  >
                    {spd}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Colour adjustments. These only change the view, never the file. */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold">Colour</div>
            {isFiltered && (
              <button
                type="button"
                onClick={onResetAll}
                className="text-xs text-soft underline underline-offset-2 hover:text-paper"
              >
                Reset
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            <label className="block">
              <div className="flex justify-between text-xs text-soft mb-1">
                <span>Brightness</span>
                <span className="tabular-nums text-dim">{filters.brightness}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={150}
                value={filters.brightness}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, brightness: Number(e.target.value) })
                }
                className="comix-range"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-soft mb-1">
                <span>Contrast</span>
                <span className="tabular-nums text-dim">{filters.contrast}%</span>
              </div>
              <input
                type="range"
                min={70}
                max={160}
                value={filters.contrast}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, contrast: Number(e.target.value) })
                }
                className="comix-range"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-soft mb-1">
                <span>Saturation</span>
                <span className="tabular-nums text-dim">{filters.saturation}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={filters.saturation}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, saturation: Number(e.target.value) })
                }
                className="comix-range"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-soft mb-1">
                <span>Warmth</span>
                <span className="tabular-nums text-dim">{filters.warmth}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={filters.warmth}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, warmth: Number(e.target.value) })
                }
                className="comix-range"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateFilters({ ...filters, grayscale: !filters.grayscale })
              }
              className={`w-full h-8 px-3 rounded text-xs flex items-center justify-between border ${
                filters.grayscale
                  ? 'bg-paper text-ink border-paper font-semibold'
                  : 'border-line text-soft hover:bg-hover hover:text-paper'
              }`}
            >
              <span>Black and white</span>
              <span>{filters.grayscale ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
