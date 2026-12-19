import { BookOpen, FileWarning, Trash2, X } from 'lucide-react';
import type { RecentComicEntry } from '../../shared/types';

interface RecentDrawerProps {
  open: boolean;
  recentFiles: RecentComicEntry[];
  activeFilePath?: string;
  onClose: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
  onClearAll: () => void;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function RecentDrawer({
  open,
  recentFiles,
  activeFilePath,
  onClose,
  onOpenRecent,
  onRemoveRecent,
  onClearAll,
}: RecentDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-start pt-12 pl-4 pr-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#0d0d13]/95 backdrop-blur-2xl border border-white/[0.11] shadow-[0_28px_90px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden animate-page-fade"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Recently Read</h2>
          </div>
          <div className="flex items-center gap-2">
            {recentFiles.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-[11px] text-zinc-400 hover:text-red-300 px-2 py-1 rounded-md hover:bg-white/[0.06] transition cursor-pointer"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recent files"
              className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[68vh] overflow-y-auto p-2 space-y-1">
          {recentFiles.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No recently read comics yet.
            </div>
          ) : (
            recentFiles.map((entry) => {
              const isCurrent =
                activeFilePath &&
                entry.filePath.toLowerCase() === activeFilePath.toLowerCase();
              const missing = entry.exists === false;
              const pct =
                entry.totalPages > 0
                  ? Math.min(100, Math.round(((entry.lastPage + 1) / entry.totalPages) * 100))
                  : 0;

              return (
                <div
                  key={entry.filePath}
                  className={`group flex items-center gap-3 p-2.5 rounded-xl border transition ${
                    isCurrent
                      ? 'bg-amber-500/12 border-amber-400/35'
                      : 'bg-white/[0.02] hover:bg-white/[0.06] border-transparent hover:border-white/[0.07]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={missing}
                    onClick={() => {
                      onOpenRecent(entry.filePath);
                      onClose();
                    }}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {/* Miniature Cover */}
                    <div className="relative w-10 h-14 rounded-md overflow-hidden bg-zinc-900 ring-1 ring-white/[0.1] shrink-0">
                      {entry.coverUrl ? (
                        <img
                          src={entry.coverUrl}
                          alt=""
                          draggable={false}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-950 flex items-center justify-center">
                          <BookOpen className="w-3.5 h-3.5 text-amber-400/70" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-semibold uppercase tracking-wider text-amber-300 shrink-0">
                          {entry.format}
                        </span>
                        <span className="text-xs font-medium text-zinc-100 truncate">
                          {entry.title}
                        </span>
                        {missing && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-red-300 shrink-0">
                            <FileWarning className="w-3 h-3" />
                            Missing
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-zinc-400">
                        <span className="tabular-nums font-mono">
                          Page {entry.lastPage + 1} / {entry.totalPages} ({pct}%)
                        </span>
                        <span>·</span>
                        <span>{formatRelativeTime(entry.lastOpenedAt)}</span>
                      </div>
                      <div className="mt-1.5 h-1 rounded-full bg-white/[0.07] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveRecent(entry.filePath)}
                    title="Remove from recent list"
                    aria-label={`Remove ${entry.title} from recent`}
                    className="w-7 h-7 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-white/[0.1] flex items-center justify-center text-zinc-400 hover:text-red-300 transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
