/** The COMIX mark: one comic page, three panels, a slanted gutter. Same drawing as build/icon.png. */
export function ComixMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 32" className={className} aria-hidden="true">
      <rect width="24" height="32" className="fill-paper" />
      <path d="M3 3h18v11H3z" className="fill-red" />
      <path d="M3 16.5h9.6L9.4 29H3zM15.2 16.5H21V29h-9z" className="fill-ink" />
    </svg>
  );
}
