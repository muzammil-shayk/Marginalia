/**
 * Keyboard rules for a modal dialog: Escape calls `onEscape`, Tab and Shift+Tab cycle
 * inside the dialog, and closing gives focus back to whatever had it when the dialog opened (or
 * to `fallback()` when that element is gone, e.g. a popover button that closed with the dialog).
 * Open dialogs form a stack and only the topmost hears Escape and Tab. A `top` one (the update
 * prompt) stays above every dialog, also one that opens after it, and keeps the focus.
 */

import { RefObject, useEffect, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])';

type Layer = {
  el: () => HTMLElement | null;
  /** The panel as it was when the dialog opened: `el()` is already null while it unmounts. */
  node: HTMLElement | null;
  opener: HTMLElement | null;
  openerLabel: string | null;
  key: (e: KeyboardEvent) => void;
  top?: boolean;
  /** What last had focus inside. */
  last?: HTMLElement;
};

const layers: Layer[] = [];

export const dialogKey = (e: KeyboardEvent) => layers[layers.length - 1]?.key(e);

// Not what a closed <details> hides: focusing it does nothing and Tab would stick.
const stopsIn = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((s) => s.checkVisibility?.() ?? true);

const onFocusIn = (e: FocusEvent) => {
  const target = e.target as HTMLElement;
  const holder = layers.find((l) => l.el()?.contains(target));
  if (holder) holder.last = target;
  // Behind the update prompt's veil nothing may hold the keyboard.
  const front = layers[layers.length - 1];
  const el = front?.top ? front.el() : null;
  if (el && !el.contains(target)) (front.last ?? stopsIn(el)[0])?.focus();
};

/** Adds an open dialog; the returned remover says whether it was the topmost one. */
export function pushLayer(layer: Layer) {
  if (layers.length === 0) {
    // Capture, so the page's own Escape and shortcut handlers never see a key meant for the dialog.
    globalThis.document?.addEventListener('keydown', dialogKey, true);
    globalThis.document?.addEventListener('focusin', onFocusIn, true);
  }
  const above = layer.top ? -1 : layers.findIndex((l) => l.top);
  if (above < 0) layers.push(layer);
  else {
    // Opened underneath: it returns to what had focus before the prompt, not to the prompt.
    layer.opener = layers[above].opener;
    layer.openerLabel = layers[above].openerLabel;
    layers.splice(above, 0, layer);
  }
  return () => {
    const at = layers.indexOf(layer);
    const wasTop = at === layers.length - 1;
    for (const l of layers.slice(at + 1)) {
      if (!l.opener || !layer.node?.contains(l.opener)) continue;
      l.opener = layer.opener;
      l.openerLabel = layer.openerLabel;
    }
    layers.splice(at, 1);
    if (layers.length === 0) {
      globalThis.document?.removeEventListener('keydown', dialogKey, true);
      globalThis.document?.removeEventListener('focusin', onFocusIn, true);
    }
    return wasTop;
  };
}

export function useDialogFocus(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onEscape: () => void,
  fallback?: () => HTMLElement | null | undefined,
  top?: boolean
) {
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const layer: Layer = {
      el: () => ref.current,
      node: ref.current,
      opener,
      openerLabel: opener?.getAttribute('aria-label') ?? null,
      top,
      key: (e) => {
        const el = ref.current;
        if (!el) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          escapeRef.current();
          return;
        }
        if (e.key !== 'Tab') return;
        e.preventDefault();
        const stops = stopsIn(el);
        if (stops.length === 0) return;
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
        stops[next].focus();
      }
    };
    const remove = pushLayer(layer);
    return () => {
      if (!remove()) return;
      // A frame later, so a toolbar that hid behind the dialog has mounted its buttons again.
      requestAnimationFrame(() => {
        let target = returnFocusTarget(layer.opener, layer.openerLabel, (sel) => document.querySelector<HTMLElement>(sel), fallbackRef.current);
        const under = layers[layers.length - 1];
        const el = under?.el();
        if (el && !(target && el.contains(target))) target = under.last?.isConnected ? under.last : stopsIn(el)[0];
        target?.focus({ preventScroll: true });
      });
    };
  }, [open, ref, top]);
}

/**
 * Where focus goes when a dialog closes: the opener if it is still on the page; else the same
 * control re-mounted (found by its aria-label, e.g. a toolbar's comment button); else `fallback`.
 */
export function returnFocusTarget(
  opener: HTMLElement | null,
  openerLabel: string | null,
  query: (selector: string) => HTMLElement | null,
  fallback?: () => HTMLElement | null | undefined
): HTMLElement | null | undefined {
  if (opener?.isConnected && opener.tagName !== 'BODY') return opener;
  const twin = openerLabel ? query(`[aria-label="${openerLabel.replace(/["\\]/g, '\\$&')}"]`) : null;
  return twin ?? fallback?.();
}
