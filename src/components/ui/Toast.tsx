/**
 * One line of news at the foot of the window ("Moved to Gothic"), with Undo where there is one: its
 * button, or Cmd/Ctrl+Z while it shows. It leaves by itself, but never while the pointer or the
 * keyboard is on it.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isTypingTarget } from '../pdf/workspaceKeys';

export interface ToastMessage {
  /** Fresh for every message, so the same words said twice start a new count. */
  key: number;
  text: string;
  undo?: () => void;
}

export const Toast: React.FC<{
  message: ToastMessage | null;
  /** Off while reading, where Cmd/Ctrl+Z takes back a mark. */
  undoKey: boolean;
  onClose: () => void;
}> = ({ message, undoKey, onClose }) => {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  /** While Undo holds focus: what had it before. */
  const before = useRef<{ el: Element | null } | null>(null);

  useLayoutEffect(() => {
    setHovered(false);
    setFocused(false);
    // Undo went with its message: focus goes back where it came from.
    const from = before.current;
    before.current = null;
    if (!from || document.activeElement !== document.body) return;
    const to = from.el?.isConnected ? from.el : document.querySelector('main.screen');
    (to as HTMLElement | null)?.focus({ preventScroll: true });
  }, [message]);

  useEffect(() => {
    if (!message || held) return;
    const timer = window.setTimeout(() => closeRef.current(), message.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [message, held]);

  const undo = () => {
    message?.undo?.();
    closeRef.current();
  };
  useEffect(() => {
    if (!message?.undo || !undoKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, undoKey]);

  return (
    // The live region is always there: one that arrives with its words is not read out.
    <div role="status">
      {message && (
        <div
          key={message.key}
          className="toast"
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={(e) => {
            before.current = { el: e.relatedTarget };
            setFocused(true);
          }}
          onBlur={(e) => {
            setFocused(false);
            // Moved on by the reader; without a target, the button was taken away.
            if (e.relatedTarget) before.current = null;
          }}
        >
          <span>{message.text}</span>
          {message.undo && (
            <button type="button" aria-keyshortcuts={undoKey ? 'Meta+Z Control+Z' : undefined} title={undoKey ? 'Undo (Cmd/Ctrl+Z)' : undefined} onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
};
