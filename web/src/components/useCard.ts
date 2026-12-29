import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { endsOpen, resist } from './cardMotion';

/** The same width as the phone layout in styles.css. */
const isPhone = () => window.matchMedia('(max-width: 900px)').matches;

const START_DISTANCE = 8;
/** A browser toolbar is smaller than this. A keyboard is larger. */
const KEYBOARD_MIN_HEIGHT = 120;
/** Longer than the keyboard animation of iOS. */
const SETTLE_MS = 500;

/** Changes the layout, then lets the card slide from its old place on the screen to its new place. */
function glide(el: HTMLElement, change: () => void) {
  const before = el.getBoundingClientRect().top;
  change();
  if (el.dataset.dragging) return;
  el.style.transition = 'none';
  el.style.transform = '';
  const target = el.getBoundingClientRect().top;
  const { m42 } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  el.style.transform = `translateY(${m42 + before - target}px)`;
  el.getBoundingClientRect(); // The browser must see the start position, or it does not animate.
  el.style.transition = '';
  el.style.transform = '';
}

/** Scrolls the script so that the keyboard and the card do not hide the cursor. */
function showCursor() {
  const page = document.activeElement?.closest('.page');
  const selection = window.getSelection();
  if (!page || !selection?.focusNode) return;
  const node = selection.focusNode;
  const range = document.createRange();
  range.setStart(node, selection.focusOffset);
  // An empty line gives an empty rectangle, so use the line itself.
  const own = range.getBoundingClientRect();
  const line = node instanceof Element ? node : node.parentElement!;
  const bottom = own.height ? own.bottom : line.getBoundingClientRect().bottom;
  const hidden = bottom + 16 - page.getBoundingClientRect().bottom;
  if (hidden > 0) page.scrollTop += hidden;
}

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

  /**
   * On a phone the app is as high as the area that the keyboard leaves free (see styles.css), and iOS must
   * not move the page. The open card ignores the keyboard, because the keyboard closes at that moment.
   */
  const settling = useRef<number>(undefined);
  const fitScreen = useCallback(() => {
    const viewport = window.visualViewport;
    const el = card.current;
    const root = document.documentElement;
    if (!viewport || !el || viewport.scale > 1.01) return;
    if (isPhone() && (window.scrollY || viewport.offsetTop)) window.scrollTo(0, 0);
    const covered = Math.max(window.innerHeight, root.clientHeight) - viewport.height;
    const keyboard = isPhone() && !openNow.current && covered > KEYBOARD_MIN_HEIGHT;
    const height = keyboard ? `${viewport.height}px` : '';
    const style = root.style;
    // While the keyboard opens, iOS reports a page movement that is not on the screen, and takes it back.
    // So follow the page only if it is still at the wrong place when all events have stopped.
    window.clearTimeout(settling.current);
    if (!keyboard || !viewport.offsetTop) style.setProperty('--app-top', '');
    else {
      settling.current = window.setTimeout(
        () => style.setProperty('--app-top', viewport.offsetTop ? `${viewport.offsetTop}px` : ''),
        SETTLE_MS,
      );
    }
    if (style.getPropertyValue('--app-height') === height) return;
    glide(el, () => {
      style.setProperty('--app-height', height);
      root.toggleAttribute('data-keyboard', keyboard);
    });
    if (keyboard) showCursor();
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', fitScreen);
    viewport?.addEventListener('scroll', fitScreen);
    return () => {
      viewport?.removeEventListener('resize', fitScreen);
      viewport?.removeEventListener('scroll', fitScreen);
      window.clearTimeout(settling.current);
      const root = document.documentElement;
      root.removeAttribute('data-keyboard');
      root.style.removeProperty('--app-height');
      root.style.removeProperty('--app-top');
    };
  }, [fitScreen]);

  // Before the browser paints, so the card never shows at a wrong place.
  useLayoutEffect(() => {
    fitScreen();
    if (!open || !isPhone()) return;
    // Close the keyboard, and clear the selection: iOS draws its Cut/Copy menu above every card.
    // The editor keeps its own selection and marks it.
    const active = document.activeElement;
    if (active instanceof HTMLElement && !card.current?.contains(active)) active.blur();
    window.getSelection()?.removeAllRanges();
  }, [open, fitScreen]);

  return { card, body, open, setOpen, close };
}
