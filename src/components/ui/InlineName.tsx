/**
 * A title turned into a field where it stands. Enter or leaving it saves, Escape puts the old name
 * back, and focus returns to the control that opened it. A save that is refused keeps the field and
 * the draft.
 */

import React, { useEffect, useRef, useState } from 'react';

export const InlineName: React.FC<{
  value: string;
  label: string;
  maxLength: number;
  className?: string;
  /** Answers true once the name is kept. Called only with a new, non-empty name. */
  onSave: (name: string) => Promise<boolean>;
  onDone: () => void;
  onChange?: () => void;
  describedBy?: string;
}> = ({ value, label, maxLength, className = '', onSave, onDone, onChange, describedBy }) => {
  const [draft, setDraft] = useState(value);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const over = useRef(false);

  useEffect(
    () => () => {
      if (document.activeElement === document.body && opener?.isConnected) opener.focus({ preventScroll: true });
    },
    [opener]
  );

  const end = async (keep: boolean) => {
    if (over.current) return;
    over.current = true;
    const name = draft.trim();
    if (keep && name && name !== value && !(await onSave(name))) over.current = false;
    else onDone();
  };

  return (
    <input
      autoFocus
      className={`title-hand ${className}`}
      maxLength={maxLength}
      value={draft}
      aria-label={label}
      aria-invalid={Boolean(describedBy)}
      aria-describedby={describedBy}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange?.();
      }}
      onFocus={(e) => e.target.select()}
      onBlur={() => void end(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void end(true);
        if (e.key !== 'Escape') return;
        // Only the field closes, not the desk it stands on.
        e.stopPropagation();
        void end(false);
      }}
    />
  );
};
