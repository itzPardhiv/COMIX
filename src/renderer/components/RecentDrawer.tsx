import { X } from 'lucide-react';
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
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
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
    <div className="fixed inset-0 z-50 bg-black/60 pt-12 px-3" onClick={onClose}>
      <div className="dialog w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pl-4 pr-2 py-2 border-b border-line">
          <h2 className="text-sm font-semibold">Recently read</h2>
          <div className="flex items-center gap-1">
            {recentFiles.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="h-8 px-2.5 rounded text-xs text-soft hover:bg-hover hover:text-paper"
              >
                Clear list
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recent files"
              className="w-8 h-8 rounded hover:bg-hover flex items-center justify-center text-soft hover:text-paper"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[68vh] overflow-y-auto">
          {recentFiles.length === 0 ? (
            <p className="px-4 py-10 text-sm text-dim">Comics you open will be listed here.</p>
          ) : (
            recentFiles.map((entry) => {
              const isCurrent =
                activeFilePath && entry.filePath.toLowerCase() === activeFilePath.toLowerCase();
              const missing = entry.exists === false;
              const pct =
                entry.totalPages > 0
                  ? Math.min(100, Math.round(((entry.lastPage + 1) / entry.totalPages) * 100))
                  : 0;

              return (
                <div
                  key={entry.filePath}
                  className={`group flex items-center gap-2 pl-4 pr-2 border-b border-line last:border-b-0 ${
                    isCurrent ? 'bg-hover' : 'hover:bg-hover'
                  }`}
                >
                  <button
                    type="button"
                    disabled={missing}
                    onClick={() => {
                      onOpenRecent(entry.filePath);
                      onClose();
                    }}
                    className="flex-1 min-w-0 py-3 flex items-center gap-3 text-left disabled:opacity-50"
                  >
                    <div className="w-10 h-[60px] bg-ink overflow-hidden shrink-0 flex items-center justify-center text-[11px] font-semibold uppercase text-dim">
                      {entry.coverUrl ? (
                        <img
                          src={entry.coverUrl}
                          alt=""
                          draggable={false}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        entry.format
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{entry.title}</div>
                      <div className="mt-0.5 text-xs text-dim tabular-nums">
                        {missing
                          ? 'File moved or deleted'
                          : `${entry.format.toUpperCase()}, page ${entry.lastPage + 1} of ${entry.totalPages}, ${formatRelativeTime(entry.lastOpenedAt)}`}
                      </div>
                      <div className="mt-2 h-[3px] bg-line">
                        <div className="h-full bg-red" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveRecent(entry.filePath)}
                    title="Remove from this list"
                    aria-label={`Remove ${entry.title} from this list`}
                    className="w-8 h-8 rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-line flex items-center justify-center text-soft hover:text-paper shrink-0"
                  >
                    <X className="w-4 h-4" />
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
