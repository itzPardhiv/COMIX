import { X } from 'lucide-react';
import type { RecentComicEntry } from '../../shared/types';
import { formatRelativeTime } from './RecentDrawer';

interface WelcomeScreenProps {
  recentFiles: RecentComicEntry[];
  isLoading: boolean;
  onOpenFile: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
}

const KEYS = [
  { action: 'Turn the page', keys: 'Arrow keys or Space' },
  { action: 'One page, two pages, scroll', keys: '1, 2, 3' },
  { action: 'Manga, right to left', keys: 'M' },
  { action: 'Full screen', keys: 'F' },
];

function OpenButton({ isLoading, onOpenFile }: { isLoading: boolean; onOpenFile: () => void }) {
  return (
    <button
      type="button"
      disabled={isLoading}
      onClick={onOpenFile}
      className="h-10 px-5 rounded bg-paper hover:bg-white text-ink text-sm font-semibold disabled:opacity-60 shrink-0"
    >
      {isLoading ? 'Opening…' : 'Open comic file'}
    </button>
  );
}

/** A drawn comic page. Its speech balloon carries the drag-and-drop instruction. */
function EmptyPageDrawing() {
  return (
    <svg
      viewBox="0 0 400 560"
      role="img"
      aria-label="Drop a comic, PDF, picture or folder anywhere in this window"
      className="h-full max-h-[600px] w-auto"
    >
      <rect width="400" height="560" className="fill-paper" />

      {/* Panel 1: rooftops, a full moon and the balloon */}
      <path d="M20 20h360v250H20z" className="fill-red" />
      <circle cx="318" cy="92" r="38" className="fill-paper" />
      <path
        d="M20 270v-62h42v-40h48v58h34v-34h46v50h36v-84h58v64h38v-36h58v84z"
        className="fill-ink"
      />
      <path
        d="M74 184h8v10h-8zM90 184h8v10h-8zM74 204h8v10h-8zM246 176h8v10h-8zM264 176h8v10h-8zM246 198h8v10h-8zM264 218h8v10h-8zM344 204h8v10h-8zM160 210h8v10h-8z"
        className="fill-paper"
      />
      <path
        d="M40 40h206v78h-96l-22 34 2-34H40z"
        className="fill-paper stroke-ink"
        strokeWidth="3"
      />
      <text x="143" y="74" textAnchor="middle" className="fill-ink" fontSize="17" fontWeight="700">
        Drop a comic
      </text>
      <text x="143" y="97" textAnchor="middle" className="fill-ink" fontSize="17" fontWeight="700">
        anywhere in here
      </text>

      {/* Panel 2: someone reading */}
      <path d="M20 286h196l-46 254H20z" className="fill-ink" />
      <circle cx="98" cy="372" r="28" className="fill-paper" />
      <path d="M48 540v-70c0-34 22-56 50-56s50 22 50 56v70z" className="fill-paper" />
      <path
        d="M56 452l42 12 42-12v54l-42 12-42-12z"
        className="fill-red stroke-ink"
        strokeWidth="3"
      />
      <path d="M98 464v54" className="stroke-ink" strokeWidth="3" />

      {/* Panel 3: the reading pile, with a mug on top */}
      <path d="M233 286h147v254H187z" className="fill-red" />
      <path d="M194 502h186v38H187z" className="fill-ink" />
      <path d="M222 484h126v18H222zM234 448h118v18H234zM228 412h116v18H228z" className="fill-paper" />
      <path d="M230 466h124v18H230zM222 430h120v18H222z" className="fill-ink" />
      <path d="M338 360h14c14 0 14 32 0 32h-14" fill="none" className="stroke-paper" strokeWidth="8" />
      <path d="M284 348h56v64h-56z" className="fill-paper" />
      <path d="M284 366h56v10h-56z" className="fill-ink" />
    </svg>
  );
}

export function WelcomeScreen({
  recentFiles,
  isLoading,
  onOpenFile,
  onOpenRecent,
  onRemoveRecent,
}: WelcomeScreenProps) {
  if (recentFiles.length === 0) {
    return (
      <div className="h-full w-full overflow-y-auto pt-10">
        <div className="min-h-full mx-auto max-w-5xl px-10 py-8 flex items-center justify-between gap-12">
          <div className="max-w-sm w-full">
            <h1 className="text-5xl font-bold tracking-tight">COMIX</h1>
            <p className="mt-3 text-lg text-soft">Your comics. Your privacy. Your control.</p>

            <div className="mt-8 flex items-center gap-4">
              <OpenButton isLoading={isLoading} onOpenFile={onOpenFile} />
              <span className="text-sm text-dim">Ctrl+O</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-dim">
              Opens CBR, CBZ, CB7, CBT and PDF files, and JPG, PNG or WEBP pictures.
            </p>

            <dl className="mt-10 border-t border-line text-sm">
              {KEYS.map((row) => (
                <div key={row.keys} className="flex justify-between gap-6 border-b border-line py-2">
                  <dt className="text-soft">{row.action}</dt>
                  <dd className="text-dim">{row.keys}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="hidden md:flex h-[calc(100vh-120px)] items-center shrink-0">
            <EmptyPageDrawing />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-y-auto pt-10">
      <div className="mx-auto max-w-6xl px-8 py-8">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Continue reading</h1>
            <p className="mt-1 text-sm text-dim">Or drop another comic anywhere in this window.</p>
          </div>
          <OpenButton isLoading={isLoading} onOpenFile={onOpenFile} />
        </div>

        <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-x-5 gap-y-8">
          {recentFiles.map((entry) => {
            const missing = entry.exists === false;
            const pct =
              entry.totalPages > 0
                ? Math.min(100, Math.round(((entry.lastPage + 1) / entry.totalPages) * 100))
                : 0;

            return (
              <div key={entry.filePath} className="group relative min-w-0">
                <button
                  type="button"
                  disabled={missing || isLoading}
                  onClick={() => onOpenRecent(entry.filePath)}
                  title={entry.title}
                  className="block w-full text-left disabled:opacity-50"
                >
                  <div className="aspect-[2/3] bg-raised overflow-hidden outline outline-1 outline-line group-hover:outline-2 group-hover:outline-paper">
                    {entry.coverUrl ? (
                      <img
                        src={entry.coverUrl}
                        alt=""
                        draggable={false}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-lg font-bold uppercase text-dim">
                        {entry.format}
                      </div>
                    )}
                  </div>
                  <div className="mt-2 h-1 bg-hover">
                    <div className="h-full bg-red" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 text-sm font-semibold truncate">{entry.title}</div>
                  <div className="mt-0.5 text-xs text-dim tabular-nums truncate">
                    {missing
                      ? 'File moved or deleted'
                      : `Page ${entry.lastPage + 1} of ${entry.totalPages}, ${formatRelativeTime(entry.lastOpenedAt)}`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveRecent(entry.filePath)}
                  title="Remove from this list"
                  aria-label={`Remove ${entry.title} from this list`}
                  className="absolute top-2 right-2 w-7 h-7 rounded bg-ink text-paper hover:bg-paper hover:text-ink flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
