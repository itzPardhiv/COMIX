import { BookOpen, Clock, FileWarning, FolderOpen, Sparkles, Trash2 } from 'lucide-react';
import type { RecentComicEntry } from '../../shared/types';
import { formatRelativeTime } from './RecentDrawer';

interface WelcomeScreenProps {
  recentFiles: RecentComicEntry[];
  isLoading: boolean;
  onOpenFile: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
}

const FORMAT_PILLS = ['CBR', 'CBZ', 'CB7', 'CBT', 'PDF', 'JPG', 'PNG', 'WEBP'];

export function WelcomeScreen({
  recentFiles,
  isLoading,
  onOpenFile,
  onOpenRecent,
  onRemoveRecent,
}: WelcomeScreenProps) {
  const hasRecents = recentFiles.length > 0;

  return (
    <div className="relative h-full w-full overflow-y-auto pt-14 pb-10 px-6 flex flex-col items-center justify-center">
      {/* Layered obsidian cinematic lighting + subtle comic halftone texture */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 44% at 50% 16%, rgba(245, 158, 11, 0.10), transparent 72%), radial-gradient(ellipse 50% 38% at 82% 84%, rgba(251, 191, 36, 0.035), transparent 70%), radial-gradient(ellipse 45% 35% at 15% 78%, rgba(99, 102, 241, 0.035), transparent 70%)',
        }}
      />
      <div className="pointer-events-none fixed inset-0 bg-comix-halftone" />

      <div
        className={`relative z-10 w-full flex flex-col items-center text-center transition-all ${
          hasRecents ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        {/* Emblem */}
        <div className="relative mb-5">
          <div className="absolute -inset-3 rounded-3xl bg-amber-500/20 blur-xl pointer-events-none" />
          <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 flex items-center justify-center shadow-[0_14px_45px_rgba(245,158,11,0.35),inset_0_1px_0_rgba(255,255,255,0.45)] ring-1 ring-amber-200/30">
            <BookOpen className="w-8 h-8 text-zinc-950 stroke-[2.2]" />
          </div>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-[0.24em] text-zinc-50 pl-[0.24em]">
          COMIX
        </h1>
        <p className="mt-2.5 text-sm text-zinc-300 max-w-md leading-relaxed">
          Your comics. Your privacy. Your control.
        </p>
        <p className="mt-1 text-xs text-zinc-500 max-w-md leading-relaxed">
          Works offline · No account · No tracking · Your files are never modified
        </p>

        {/* Primary CTA */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={onOpenFile}
            className="group relative h-11 px-6 rounded-xl bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:to-amber-400 active:scale-[0.985] text-zinc-950 font-semibold text-sm flex items-center gap-2.5 shadow-[0_10px_35px_rgba(245,158,11,0.32),inset_0_1px_0_rgba(255,255,255,0.55)] ring-1 ring-amber-200/40 transition-all duration-150 cursor-pointer disabled:opacity-60"
          >
            <FolderOpen className="w-4 h-4 stroke-[2.3] transition-transform duration-150 group-hover:-translate-y-0.5" />
            <span>{isLoading ? 'Opening Comic...' : 'Open Comic File'}</span>
            <kbd className="ml-1 px-1.5 py-0.5 rounded-md bg-zinc-950/15 border border-zinc-950/15 text-[11px] font-mono">
              Ctrl+O
            </kbd>
          </button>
        </div>

        <p className="mt-3.5 text-xs text-zinc-500 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400/75" />
          <span>Drag and drop a comic archive, PDF, image, or folder anywhere</span>
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
          {FORMAT_PILLS.map((fmt) => (
            <span
              key={fmt}
              className="px-2.5 py-0.5 rounded-full bg-white/[0.035] border border-white/[0.07] text-[10px] font-semibold tracking-widest text-zinc-400"
            >
              {fmt}
            </span>
          ))}
        </div>

        {/* Continue Reading Showcase with real cover art */}
        {hasRecents && (
          <div className="mt-10 w-full text-left">
            <div className="flex items-center justify-between mb-3.5 px-1">
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  Continue Reading
                </h2>
              </div>
              <span className="text-[11px] text-zinc-500">
                Resumes right where you left off
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentFiles.slice(0, 6).map((entry) => {
                const missing = entry.exists === false;
                const pct =
                  entry.totalPages > 0
                    ? Math.min(100, Math.round(((entry.lastPage + 1) / entry.totalPages) * 100))
                    : 0;

                return (
                  <div
                    key={entry.filePath}
                    className="group relative rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] hover:border-amber-400/35 shadow-[0_8px_28px_rgba(0,0,0,0.45)] hover:shadow-[0_14px_38px_rgba(0,0,0,0.65)] transition-all duration-200 overflow-hidden"
                  >
                    <button
                      type="button"
                      disabled={missing || isLoading}
                      onClick={() => onOpenRecent(entry.filePath)}
                      className="w-full p-3 flex items-center gap-3.5 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {/* Miniature Cover Poster */}
                      <div className="relative w-14 h-20 rounded-lg overflow-hidden bg-zinc-900/90 ring-1 ring-white/[0.1] shrink-0 shadow-md">
                        {entry.coverUrl ? (
                          <img
                            src={entry.coverUrl}
                            alt=""
                            draggable={false}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-950 flex flex-col items-center justify-center gap-1">
                            <BookOpen className="w-4 h-4 text-amber-400/70" />
                            <span className="text-[8px] font-bold uppercase tracking-wider text-zinc-400">
                              {entry.format}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
                          <div
                            className="h-full bg-amber-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {/* Metadata */}
                      <div className="flex-1 min-w-0 pr-5">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/20 text-[9px] font-bold uppercase tracking-wider text-amber-300 shrink-0">
                            {entry.format}
                          </span>
                          <span className="text-[10px] text-zinc-500 truncate">
                            {formatRelativeTime(entry.lastOpenedAt)}
                          </span>
                        </div>

                        <div
                          className="mt-1.5 text-xs font-semibold text-zinc-100 group-hover:text-white truncate"
                          title={entry.title}
                        >
                          {entry.title}
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                          {missing ? (
                            <span className="inline-flex items-center gap-1 text-red-300">
                              <FileWarning className="w-3 h-3" />
                              File missing
                            </span>
                          ) : (
                            <span className="tabular-nums font-mono text-[11px] text-zinc-300">
                              Page {entry.lastPage + 1}
                              <span className="text-zinc-500"> / {entry.totalPages}</span>
                            </span>
                          )}
                          {!missing && (
                            <span className="text-[10px] font-mono text-amber-300/80">
                              {pct}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveRecent(entry.filePath)}
                      title="Remove from recent"
                      aria-label={`Remove ${entry.title}`}
                      className="absolute top-2.5 right-2.5 w-6 h-6 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-white/[0.12] flex items-center justify-center text-zinc-500 hover:text-red-300 transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Subtle Keyboard Quick Reference Footer */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-300">
              Arrows / Space
            </kbd>
            <span>Turn pages</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-300">
              +/-
            </kbd>
            <span>Zoom</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-300">
              M
            </kbd>
            <span>Manga RTL</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-300">
              F
            </kbd>
            <span>Fullscreen</span>
          </span>
        </div>
      </div>
    </div>
  );
}
