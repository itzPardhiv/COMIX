import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Navigation',
    items: [
      { keys: 'Right Arrow / Space', action: 'Next page (Left Arrow in manga mode)' },
      { keys: 'Left Arrow / Shift+Space', action: 'Previous page (Right Arrow in manga mode)' },
      { keys: 'Home / End', action: 'First / Last page' },
      { keys: 'G', action: 'Pages & bookmarks grid' },
      { keys: 'B', action: 'Bookmark current page' },
    ],
  },
  {
    title: 'View, Zoom & Tools',
    items: [
      { keys: '+ / =', action: 'Zoom in' },
      { keys: '-', action: 'Zoom out' },
      { keys: '0', action: 'Fit to screen' },
      { keys: 'Ctrl + Wheel', action: 'Smooth zoom' },
      { keys: '1 / 2 / 3', action: 'Single / Double / Vertical' },
      { keys: 'M', action: 'Toggle RTL Manga mode' },
      { keys: 'R', action: 'Rotate 90° clockwise' },
      { keys: 'L', action: 'Magnifier loupe' },
      { keys: 'A', action: 'Auto-read / auto-scroll' },
    ],
  },
  {
    title: 'Window & Files',
    items: [
      { keys: 'Ctrl + O', action: 'Open comic file' },
      { keys: 'I', action: 'Comic info & metadata' },
      { keys: 'F', action: 'Toggle full screen' },
      { keys: 'Escape', action: 'Exit full screen / close' },
      { keys: 'H', action: 'Show / hide toolbar' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#0d0d13]/95 backdrop-blur-2xl border border-white/[0.11] shadow-[0_28px_90px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden animate-page-fade"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500 px-2 mb-1.5">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-lg hover:bg-white/[0.04] transition-colors"
                  >
                    <span className="text-xs text-zinc-200">{item.action}</span>
                    <kbd className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/[0.11] border-b-2 border-b-white/[0.18] font-mono text-[11px] text-amber-200">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
