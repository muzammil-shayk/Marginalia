/** Feeds `pageInView` from the scroller: on every scroll, and when the pages move or resize. */

import { useEffect, useRef } from 'react';
import { nearWindow, pageInView, progressPage, stillThere, type Held, type PageRect } from './pageInView';

/** What the navigation and the measuring share. */
export interface Place {
  /** A jump waiting for pages to size: nothing is measured until it has landed. */
  pending: { page: number; fy: number } | null;
  /** Where the last jump went. */
  held: Held | null;
  /** That jump is still scrolling there. */
  gliding: boolean;
  /** The page shown, and how far down it the window's top was (0 to 1). */
  last: { page: number; fy: number } | null;
}

/**
 * The pages' boxes; collapsed to marks, one per page section (a page can show as several strips).
 * With `view`, only those around it (every scroll); without, all of them (a click).
 */
export function pageRects(root: ParentNode | null, view?: { top: number; bottom: number }): PageRect[] {
  if (!root) return [];
  const sections = root.querySelectorAll<HTMLElement>('[data-collapse-page]');
  const els = sections.length ? sections : root.querySelectorAll<HTMLElement>('[data-page-number]:not([data-offstage])');
  const [from, to] = view ? nearWindow(els.length, (i) => els[i].getBoundingClientRect().top, view) : [0, els.length];
  return Array.from(els).slice(from, to).map((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return { page: Number(el.dataset.collapsePage ?? el.dataset.pageNumber), top, bottom };
  });
}

/** `enabled` is off in the book view, where only turns set the page. */
export function usePageInView(
  scrollRef: React.RefObject<HTMLElement | null>,
  place: React.RefObject<Place>,
  setCurrentPage: (page: number) => void,
  setReached: (page: number) => void,
  /** The page shown now and the one before, when the pages moved or resized rather than the reader scrolling. */
  onRelayout: (page: number, before: number) => void,
  enabled: boolean,
  /** Anything that swaps the scroller's content, so the new content is watched. */
  layout: string
) {
  const report = useRef({ setCurrentPage, setReached, onRelayout });
  report.current = { setCurrentPage, setReached, onRelayout };
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !enabled) return;
    const measure = (relayout: boolean) => {
      if (place.current.pending) return;
      // On its way to a page: that page, not those passing by.
      if (place.current.gliding && !stillThere(place.current.held, root)) return;
      place.current.gliding = false;
      const view = root.getBoundingClientRect();
      const boxes = pageRects(root, view);
      const end = root.scrollHeight - root.clientHeight;
      const measured = pageInView(boxes, view, root.scrollTop > 0 && root.scrollTop >= end - 1);
      if (measured === null) return;
      const held = place.current.held;
      const page = stillThere(held, root) ? held!.page : measured;
      const box = boxes.find((b) => b.page === page);
      const before = place.current.last?.page ?? page;
      place.current.last = { page, fy: box ? Math.max(0, (view.top - box.top) / (box.bottom - box.top)) : 0 };
      if (relayout) report.current.onRelayout(page, before);
      else report.current.setCurrentPage(page);
      // Collapsed to marks, several far-apart pages show at once: count only the one shown.
      const collapsed = root.querySelector('[data-collapse-page]');
      report.current.setReached(collapsed ? page : progressPage(boxes, view, page, root.scrollTop >= end - 1));
    };
    const scrolled = () => measure(false);
    // It has arrived, or something stopped it; the reader scrolling stops it at once.
    const stopped = () => {
      place.current.gliding = false;
      scrolled();
    };
    const taken = () => {
      place.current.gliding = false;
    };
    root.addEventListener('scroll', scrolled, { passive: true });
    root.addEventListener('scrollend', stopped);
    root.addEventListener('wheel', taken, { passive: true });
    root.addEventListener('touchmove', taken, { passive: true });
    // Pages learn their size one by one, and the window resizes: both move pages without a scroll.
    const sizes = new ResizeObserver(() => measure(true));
    sizes.observe(root);
    if (root.firstElementChild) sizes.observe(root.firstElementChild);
    return () => {
      root.removeEventListener('scroll', scrolled);
      root.removeEventListener('scrollend', stopped);
      root.removeEventListener('wheel', taken);
      root.removeEventListener('touchmove', taken);
      sizes.disconnect();
    };
  }, [scrollRef, place, enabled, layout]);
}
