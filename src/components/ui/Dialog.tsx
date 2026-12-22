/**
 * The calm look's dialog: a veil over the window and one plain panel. Drawn into the app's root, so it
 * takes the dark theme and no moving screen above it can become its frame. Escape, the veil and
 * Cancel close it; Tab stays inside; focus goes to `[data-autofocus]` and returns to the opener.
 */

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../../hooks/useDialogFocus';

export const appRoot = () => document.getElementById('app-container') ?? document.body;

export const Dialog: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Names the dialog by its heading instead of `aria-label`. */
  titleId?: string;
  describedBy?: string;
  role?: 'dialog' | 'alertdialog';
  className?: string;
  /** Replaces the plain heading; `null` for none. */
  header?: React.ReactNode;
}> = ({ title, onClose, children, titleId, describedBy, role = 'dialog', className = '', header }) => {
  const ref = useRef<HTMLDivElement>(null);
  // The opener may be gone by then (a deleted book): stay where the page has put focus since, else on the page itself.
  useDialogFocus(ref, true, onClose, () =>
    document.activeElement === document.body ? document.querySelector<HTMLElement>('main.screen') : (document.activeElement as HTMLElement)
  );
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);
  return createPortal(
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-label={titleId ? undefined : title}
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className={`dialog ${className}`}
      >
        {header === undefined ? (
          <h2 id={titleId} className="title-hand">
            {title}
          </h2>
        ) : (
          header
        )}
        {children}
      </div>
    </div>,
    appRoot()
  );
};
