/**
 * The page number that rides the scrollbar.
 *
 * Scrolling a seven-hundred-page book by dragging is a guess: the bar moves, pages blur past, and
 * the only page number on screen is in the toolbar at the top, nowhere near the hand doing the
 * work. This puts the number where the eye already is — beside the scrollbar, at the scroll
 * position — and takes it away again once the reader stops.
 *
 * The number is the workspace's own (measured on every scroll, workspace/pageInView.ts), so it
 * always matches the toolbar. Only its height beside the thumb comes from the scroll offset.
 */

import React, { useEffect, useRef, useState } from 'react';

interface ScrollPageIndicatorProps {
  /** The element that scrolls. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  page: number;
  pageCount: number;
  isDark?: boolean;
}

/** How long the indicator lingers after the last scroll event. */
const LINGER_MS = 900;

export const ScrollPageIndicator: React.FC<ScrollPageIndicatorProps> = ({
  containerRef,
  page,
  pageCount,
  isDark = false
}) => {
  const [offset, setOffset] = useState<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || pageCount === 0) return;

    const onScroll = () => {
      const scrollable = container.scrollHeight - container.clientHeight;
      if (scrollable <= 0) return;
      const progress = Math.min(1, Math.max(0, container.scrollTop / scrollable));

      // Tracked against the container's own box so the pill sits beside the thumb wherever the
      // viewer is on screen, not against the window.
      const box = container.getBoundingClientRect();
      setOffset(box.top + progress * (box.height - 40) + 8);

      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setOffset(null), LINGER_MS);
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [containerRef, pageCount]);

  if (offset === null) return null;

  const container = containerRef.current;
  const right = container ? window.innerWidth - container.getBoundingClientRect().right + 14 : 14;

  return (
    <div
      className={`fixed z-40 px-2.5 py-1 rounded-lg text-[12px] font-semibold tabular-nums select-none shadow-lg border pointer-events-none transition-opacity ${
        isDark
          ? 'bg-night-4 border-stone-700 text-stone-100'
          : 'bg-white/95 border-stone-200 text-stone-800'
      }`}
      style={{ top: offset, right }}
      aria-hidden
    >
      {page} / {pageCount}
    </div>
  );
};
