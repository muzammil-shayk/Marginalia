/**
 * The app's one error dialog.
 *
 * Errors used to appear as inline banners tucked into whichever screen produced them, which is
 * fine for a validation hint and wrong for a failure the reader has to act on — a banner above
 * the fold of a scrolled page is a failure nobody sees. This blocks instead, states what happened
 * in a sentence someone can act on, and offers only the actions that make sense:
 *
 *   - `onRetry` given: **Dismiss** and **Retry**, for failures that clear on their own — a rate
 *     limit, an overloaded model, a dropped connection.
 *   - `onRetry` absent: **OK**, for everything that will fail identically until something changes.
 */

import React from 'react';
import { RotateCcw } from './icons';
import { Dialog } from './ui/Dialog';

interface ErrorDialogProps {
  open: boolean;
  /** A short noun phrase for what failed, e.g. "Analysis failed". */
  title?: string;
  message: string;
  onClose: () => void;
  /** Supplied only when trying again could plausibly work. Adds the Retry button. */
  onRetry?: () => void;
}

export const ErrorDialog: React.FC<ErrorDialogProps> = ({
  open,
  title = 'Something went wrong',
  message,
  onClose,
  onRetry
}) =>
  open ? (
    <Dialog title={title} titleId="error-dialog-title" describedBy="error-dialog-message" role="alertdialog" onClose={onClose}>
      <p id="error-dialog-message" className="text-[var(--text-2)] [overflow-wrap:anywhere]">
        {message}
      </p>
      <div className="dialog-foot">
        {/* The safe action has focus, so Enter dismisses rather than repeating a failed request. */}
        <button type="button" data-autofocus onClick={onClose} className={`btn ${onRetry ? 'plain' : 'primary'}`}>
          {onRetry ? 'Dismiss' : 'OK'}
        </button>
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn primary">
            <RotateCcw />
            Retry
          </button>
        )}
      </div>
    </Dialog>
  ) : null;
