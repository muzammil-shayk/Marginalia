/**
 * The calm look's menu: a short list of actions under the control that opened it, or where a book was
 * right-clicked. Arrow keys, Home and End move along it; Escape or a press elsewhere closes it, and
 * focus goes back to the opener. Rows are `<button role="menuitem" | "menuitemradio" className="pop-row">`.
 */

import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDismiss } from '../pdf/useDismiss';
import { appRoot } from './Dialog';

/** Opened from something on focus mode's room, a panel is on it too. */
export const popClass = (opener: Element | null) => (opener?.closest('.on-room') ? 'pop on-room' : 'pop');

export interface MenuAnchor {
  /** What opened the menu: it is placed against it and gets focus back. */
  el: HTMLElement;
  /** A right-click's own spot, when the menu belongs there instead. */
  at?: { x: number; y: number };
}

export const PopMenu: React.FC<{ anchor: MenuAnchor; label: string; onClose: () => void; children: React.ReactNode }> = ({
  anchor,
  label,
  onClose,
  children
}) => {
  const ref = useRef<HTMLDivElement>(null);

  const close = (refocus: boolean) => {
    onClose();
    if (refocus && anchor.el.isConnected) anchor.el.focus({ preventScroll: true });
  };
  // The opener marks itself `data-open`, and its own click closes the menu (not a press that would reopen it).
  useDismiss(ref, true, () => close(Boolean(ref.current?.contains(document.activeElement))), '[data-open]');

  useLayoutEffect(() => {
    const el = ref.current!;
    const r = anchor.at ? { left: anchor.at.x, right: anchor.at.x + el.offsetWidth, top: anchor.at.y, bottom: anchor.at.y - 6 } : anchor.el.getBoundingClientRect();
    const below = r.bottom + 6;
    const top = below + el.offsetHeight <= window.innerHeight - 10 ? below : Math.max(10, r.top - el.offsetHeight - 6);
    // Under its opener's left edge, unless that would hang it off the window: then from the right edge.
    const left = r.left + el.offsetWidth <= window.innerWidth - 8 ? r.left : r.right - el.offsetWidth;
    el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${top}px`;
    (el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
    // It would be left behind by a page that moves under it.
    const placedAt = anchor.el.getBoundingClientRect().top;
    const gone = () => onClose();
    // The last tick of a scroll that was already over arrives late, with nothing moved.
    const scrolled = () => Math.abs(anchor.el.getBoundingClientRect().top - placedAt) > 4 && onClose();
    window.addEventListener('resize', gone);
    window.addEventListener('scroll', scrolled);
    return () => {
      window.removeEventListener('resize', gone);
      window.removeEventListener('scroll', scrolled);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={popClass(anchor.el)}
      onKeyDown={(e) => {
        if (e.key === 'Tab') return close(true);
        const rows = [...ref.current!.querySelectorAll<HTMLElement>('button')];
        const at = rows.indexOf(document.activeElement as HTMLElement);
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        document.documentElement.dataset.input = 'keyboard';
        rows[(to + rows.length) % rows.length].focus();
      }}
    >
      {children}
    </div>,
    appRoot()
  );
};
