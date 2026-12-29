import { useEffect, useRef, useState, type ReactNode } from 'react';

/** On a phone the buttons are in a "⋯" menu. On a wide screen they stand in the top bar. See styles.css. */
export function Menu({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onPress = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="menu">
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-label="More"
        aria-expanded={open}
        aria-controls="menu-items"
        onClick={() => setOpen(!open)}
      >
        <svg width="20" height="4" viewBox="0 0 20 4" fill="currentColor" aria-hidden="true">
          <circle cx="2" cy="2" r="2" />
          <circle cx="10" cy="2" r="2" />
          <circle cx="18" cy="2" r="2" />
        </svg>
      </button>
      <div
        id="menu-items"
        className="menu-items"
        data-open={open}
        onClick={() => {
          if (!open) return;
          setOpen(false);
          // The chosen button goes away, so a dialog gives the focus back to this one.
          // Do not take the focus from the title: on a phone that closes the keyboard.
          if (root.current?.contains(document.activeElement)) button.current?.focus();
        }}
      >
        {children}
      </div>
    </div>
  );
}
