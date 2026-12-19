import {
  BookOpenCheck,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Sun,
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
  { mode: 'fit-screen', label: 'Fit Screen' },
  { mode: 'fit-width', label: 'Fit Width' },
  { mode: 'fit-height', label: 'Fit Height' },
  { mode: 'actual-size', label: '1:1 Actual' },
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
        className="fixed top-12 right-3 w-80 rounded-2xl bg-[#0d0d13]/96 backdrop-blur-2xl border border-white/[0.11] shadow-[0_24px_75px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)] p-4 space-y-4 animate-page-fade"
      >
        {/* Fit Modes */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-500 mb-2">
            Scaling & Fit
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {FIT_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                onClick={() => onSelectFitMode(opt.mode)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                  fitMode === opt.mode
                    ? 'bg-amber-400 text-zinc-950 border-amber-300 font-semibold'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Reading Tools */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-500 mb-2">
            Reader Tools
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onRotate}
              title="Rotate 90° clockwise (R)"
              className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition cursor-pointer ${
                rotation !== 0
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate {rotation > 0 ? `${rotation}°` : '(R)'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLoupe}
              title="Toggle 2.2x Magnifier Loupe (L)"
              className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition cursor-pointer ${
                loupeActive
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Loupe (L)</span>
            </button>

            <button
              type="button"
              disabled={layoutMode !== 'double'}
              onClick={onToggleCoverOffset}
              title="Keep Page 1 solo as cover in Double-Page mode"
              className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                coverOffset
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span>Solo Cover</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoRead}
              title="Toggle Hands-free Auto-Read (A)"
              className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition cursor-pointer ${
                autoReadActive
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
              }`}
            >
              {autoReadActive ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>Auto-Read (A)</span>
            </button>
          </div>

          {autoReadActive && (
            <div className="mt-2 flex items-center justify-between gap-1 bg-white/[0.04] border border-white/[0.07] rounded-lg p-1">
              <span className="text-[10px] text-zinc-400 pl-1.5">Speed</span>
              <div className="flex items-center gap-1">
                {(['slow', 'medium', 'fast'] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onChangeAutoReadSpeed(spd)}
                    className={`px-2 py-0.5 rounded text-[10px] capitalize transition cursor-pointer ${
                      autoReadSpeed === spd
                        ? 'bg-amber-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {spd}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Non-Destructive Image Filters */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-500">
              <Sun className="w-3 h-3 text-amber-400" />
              <span>Color & Eye Comfort</span>
            </div>
            {isFiltered && (
              <button
                type="button"
                onClick={onResetAll}
                className="flex items-center gap-1 text-[10px] text-amber-300 hover:text-amber-200 transition cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            <label className="block">
              <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                <span>Brightness</span>
                <span className="font-mono text-zinc-400">{filters.brightness}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={150}
                value={filters.brightness}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, brightness: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                <span>Contrast</span>
                <span className="font-mono text-zinc-400">{filters.contrast}%</span>
              </div>
              <input
                type="range"
                min={70}
                max={160}
                value={filters.contrast}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, contrast: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                <span>Saturation</span>
                <span className="font-mono text-zinc-400">{filters.saturation}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={filters.saturation}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, saturation: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                <span>Night Warmth</span>
                <span className="font-mono text-zinc-400">{filters.warmth}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={filters.warmth}
                onChange={(e) =>
                  onUpdateFilters({ ...filters, warmth: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateFilters({ ...filters, grayscale: !filters.grayscale })
              }
              className={`w-full h-8 px-3 rounded-lg text-[11px] font-medium flex items-center justify-between border transition cursor-pointer ${
                filters.grayscale
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.07]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>B&W Manga Ink Mode</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider">
                {filters.grayscale ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
