import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Pages',
    items: [
      { keys: 'Right Arrow / Space', action: 'Next page (Left Arrow in manga mode)' },
      { keys: 'Left Arrow / Shift+Space', action: 'Previous page (Right Arrow in manga mode)' },
      { keys: 'Home / End', action: 'First or last page' },
      { keys: 'G', action: 'All pages and bookmarks' },
      { keys: 'B', action: 'Bookmark this page' },
    ],
  },
  {
    title: 'View',
    items: [
      { keys: '1 / 2 / 3', action: 'One page, two pages, scroll' },
      { keys: 'M', action: 'Manga mode, right to left' },
      { keys: '+ / -', action: 'Zoom in or out' },
      { keys: 'Ctrl + wheel', action: 'Smooth zoom' },
      { keys: '0', action: 'Fit to screen' },
      { keys: 'R', action: 'Rotate 90°' },
      { keys: 'L', action: 'Magnifier' },
      { keys: 'A', action: 'Turn pages automatically' },
    ],
  },
  {
    title: 'Window',
    items: [
      { keys: 'Ctrl + O', action: 'Open a comic' },
      { keys: 'I', action: 'About this comic' },
      { keys: 'F', action: 'Full screen' },
      { keys: 'H', action: 'Show or hide the toolbar' },
      { keys: 'Esc', action: 'Leave full screen or close a panel' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="dialog w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pl-5 pr-2 py-2 border-b border-line">
          <h2 className="text-sm font-semibold">Keyboard shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="w-8 h-8 rounded hover:bg-hover flex items-center justify-center text-soft hover:text-paper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="text-sm font-semibold mb-1">{group.title}</h3>
              {group.items.map((item) => (
                <div key={item.keys} className="flex items-center justify-between gap-4 py-1.5">
                  <span className="text-sm text-soft">{item.action}</span>
                  <kbd className="key font-sans">{item.keys}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
