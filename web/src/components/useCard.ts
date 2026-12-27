import { useCallback, useEffect, useRef, useState } from 'react';
import { endsOpen, resist } from './cardMotion';

/** The same width as the phone layout in styles.css. */
const isPhone = () => window.matchMedia('(max-width: 900px)').matches;

const START_DISTANCE = 8;
/** A browser toolbar is smaller than this. A keyboard is larger. */
const KEYBOARD_MIN_HEIGHT = 120;

/**
 * On a phone the lookup panel is a card at the bottom of the screen. A tap or a swipe up opens it.
 * A swipe down or a tap outside closes it. `content` changes when the card shows something new.
 */
export function useCard(content: unknown) {
  const card = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const openNow = useRef(open);
  openNow.current = open;

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const el = card.current;
    if (!el) return;
    let drag: { x: number; y: number; from: number; max: number; inBody: boolean; claimed: boolean } | null = null;
    let samples: Array<{ y: number; t: number }> = [];

    const reset = () => {
      drag = null;
      delete el.dataset.dragging;
      el.style.transform = '';
    };

    const start = (e: TouchEvent) => {
      reset();
      if (e.touches.length !== 1 || !isPhone()) return;
      const { clientX: x, clientY: y } = e.touches[0];
      // The computed position is correct also while the card still moves.
      const from = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
      const max = el.offsetHeight - parseFloat(getComputedStyle(el).getPropertyValue('--peek'));
      drag = { x, y, from, max, inBody: !!body.current?.contains(e.target as Node), claimed: false };
      samples = [{ y, t: e.timeStamp }];
    };

    const move = (e: TouchEvent) => {
      if (!drag) return;
      const { clientX: x, clientY: y } = e.touches[0];
      const dy = y - drag.y;
      if (!drag.claimed) {
        const scrolls = openNow.current && drag.inBody && (dy < 0 || body.current!.scrollTop > 0);
        const sideways = Math.abs(x - drag.x) > Math.abs(dy);
        if (scrolls || (sideways && Math.abs(x - drag.x) >= START_DISTANCE)) return reset();
        // Stop the page from scrolling before the drag is long enough to claim.
        if (e.cancelable && !sideways) e.preventDefault();
        if (Math.abs(dy) < START_DISTANCE) return;
        drag.claimed = true;
        el.dataset.dragging = 'true';
      }
      if (e.cancelable) e.preventDefault();
      samples = [...samples.filter((s) => e.timeStamp - s.t < 100), { y, t: e.timeStamp }];
      el.style.transform = `translateY(${resist(drag.from + dy, drag.max)}px)`;
    };

    const end = (e: TouchEvent) => {
      if (!drag?.claimed) return reset();
      // A drag must not also count as a tap.
      if (e.cancelable) e.preventDefault();
      const y = e.changedTouches[0].clientY;
      const first = samples.find((s) => e.timeStamp - s.t < 100);
      const velocity = first ? (y - first.y) / Math.max(1, e.timeStamp - first.t) : 0;
      setOpen(endsOpen(openNow.current, y - drag.y, velocity));
      reset();
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', reset);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', reset);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (body.current && isPhone()) body.current.scrollTop = 0;
      return;
    }
    // Close the keyboard so the open card can use the full screen.
    const active = document.activeElement;
    if (isPhone() && active instanceof HTMLElement && !card.current?.contains(active)) active.blur();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // A short jump tells the reader that the closed card has a new result.
  useEffect(() => {
    if (!content || openNow.current || !isPhone()) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    card.current?.animate([{ translate: '0 0' }, { translate: '0 -12px' }, { translate: '0 0' }], {
      duration: 240,
      easing: 'ease-out',
    });
  }, [content]);

  // iOS does not move fixed elements above the keyboard, so the card must do it.
  useEffect(() => {
    const viewport = window.visualViewport;
    const el = card.current;
    if (!viewport || !el) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      const keyboard = viewport.scale < 1.01 && covered > KEYBOARD_MIN_HEIGHT;
      el.toggleAttribute('data-keyboard', keyboard);
      el.style.setProperty('--keyboard', `${keyboard ? covered : 0}px`);
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return { card, body, open, setOpen, close };
}
