/**
 * Swipe to turn pages in the two-page spread (text reader and PDF book), beside the arrow buttons
 * and keys (2.8.0): a finger or pen flicked sideways across the book, or a two-finger sideways
 * swipe on a trackpad. A mouse drag stays a text selection; so does any swipe that ends with text
 * selected. Swiping left (towards the spine) turns forward, as in a paper book.
 */

import { useEffect, useRef, type RefObject } from 'react';

/** Below this the movement was a tap or a wobble, not a swipe (a clear sideways movement). */
export const SWIPE_MIN_PX = 60;
/** A swipe slower than this is a drag. */
export const SWIPE_MAX_MS = 800;
const IS_APPLE = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
/**
 * Sideways trackpad scrolling, summed, that counts as one swipe: `first` for a new gesture, `more` for
 * one that runs on without a pause after a turn (its own momentum must not add up to a second one).
 * Windows sends far fewer pixels for the same swipe: no speeding up, and divided by the display's scale.
 */
export const APPLE_REACH = { first: 90, more: 90 };
export const WINDOWS_REACH = { first: 45, more: 180 };
/** After a turn, further sideways scrolling is the same gesture's momentum, not a second swipe. */
export const WHEEL_COOLDOWN_MS = 700;
/** Without a wheel event for this long, the next one starts a new gesture. */
export const WHEEL_PAUSE_MS = 200;
/** How long the browser gets to scroll a strip itself before `createWheelPush` steps in. */
export const PUSH_AFTER_MS = 80;

/** +1 next, -1 previous, 0 not a swipe. Mostly sideways, far enough, quick enough. */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < 1.5 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

type WheelLike = Pick<WheelEvent, 'ctrlKey' | 'deltaX' | 'deltaY' | 'timeStamp' | 'preventDefault'>;

/**
 * How far sideways movement is ahead of up/down after this event, never below 0. Judged over the
 * gesture, not per event, so a few slanting events do not break up a sideways swipe.
 */
const leadAfter = (lead: number, e: WheelLike) => Math.max(0, lead + Math.abs(e.deltaX) - Math.abs(e.deltaY));

/** Content that may be wider than its scroller: a swipe pans it, and turns only when it starts at the edge. */
export interface SwipeEdge {
  /** There is something left to pan to that way (1 = towards the right edge). */
  room: (step: 1 | -1) => boolean;
  /** No sideways panning from now for this long, in place of any hold before; 0 ends it. For the momentum left after a turn. */
  hold: (ms: number) => void;
}
/** Movement the other way below this, as fingers land, does not make a swipe at the edge a pan. */
const PAN_MIN_PX = 4;

/**
 * A wheel listener that sums sideways trackpad scrolling into one swipe. While `blocked()` (a tool
 * armed, text selected) the wheel event is left alone, so the page can still scroll sideways; so is
 * a gesture that has room to pan (`edge`), to its end.
 */
export function createWheelTurn(
  onStep: (step: 1 | -1) => void,
  blocked: () => boolean,
  reach = IS_APPLE ? APPLE_REACH : WINDOWS_REACH,
  edge?: SwipeEdge
) {
  /** Whether there was room as the sideways movement began, by direction: a pan may reach the edge before we hear of it. */
  let began = { 1: false, [-1]: false };
  let panning = false;
  let x = 0;
  let lead = 0;
  let last = -Infinity;
  let turned = false;
  let cooldownUntil = 0;
  return (e: WheelLike) => {
    if (e.ctrlKey || blocked()) return;
    // When it was made, not when it is handled: a slow machine must not stretch one swipe into two.
    const t = e.timeStamp;
    if (t - last > WHEEL_PAUSE_MS) {
      x = lead = 0;
      turned = panning = false;
    }
    last = t;
    if (turned) edge?.hold(Math.max(WHEEL_PAUSE_MS, cooldownUntil - t));
    if (edge && !lead) began = { 1: edge.room(1), [-1]: edge.room(-1) };
    lead = leadAfter(lead, e);
    if (!lead) {
      x = 0;
      return;
    }
    if (edge && !turned) {
      const net = x + e.deltaX;
      const way = net > 0 ? 1 : -1;
      if (panning || began[way]) {
        panning ||= Math.abs(net) >= PAN_MIN_PX;
        x = net;
        return;
      }
    }
    e.preventDefault();
    if (t < cooldownUntil) {
      lead = 0;
      return;
    }
    x += e.deltaX;
    if (Math.abs(x) < (turned ? reach.more : reach.first)) return;
    const step = x > 0 ? 1 : -1;
    x = lead = 0;
    // Too much for momentum: a new swipe with no pause after the turn, and the new pages have room.
    if (turned && edge?.room(step)) {
      turned = false;
      panning = true;
      edge.hold(0);
      return;
    }
    onStep(step);
    // All through the cooldown: a stutter in the turning swipe must not let the rest of it pan.
    edge?.hold(WHEEL_COOLDOWN_MS);
    turned = true;
    cooldownUntil = t + WHEEL_COOLDOWN_MS;
  };
}

/**
 * A wheel listener for a strip that scrolls sideways inside a page that scrolls up and down. The
 * browser gives a whole gesture to whatever its first event could scroll: when a sideways swipe
 * starts with a pixel up or down (Windows sends whole pixels), that is the page, and the strip
 * stands still. This scrolls the strip then, and only then: it stops as soon as the browser does.
 */
export function createWheelPush(el: { scrollLeft: number }, now: () => number = () => performance.now()) {
  let lead = 0;
  let last = -Infinity;
  let since = 0;
  /** Where the strip was left; elsewhere now, the browser is scrolling it. */
  let at = 0;
  let native = false;
  return (e: WheelLike) => {
    if (e.ctrlKey) return;
    const t = now();
    if (t - last > WHEEL_PAUSE_MS) lead = 0;
    last = t;
    const before = lead;
    lead = leadAfter(lead, e);
    if (!lead) return;
    if (!before) {
      since = t;
      at = el.scrollLeft;
      native = false;
    }
    if (Math.abs(el.scrollLeft - at) >= 1) native = true;
    if (native || t - since < PUSH_AFTER_MS) return;
    el.scrollLeft += e.deltaX;
    at = el.scrollLeft;
  };
}

/**
 * Turns `step` pages when the element under `ref` is swiped. `enabled` false detaches it.
 * For a finger, the element needs `touch-action: pan-y pinch-zoom`: otherwise the browser takes the
 * sideways movement as a pan and cancels the pointer.
 * `blocked` (read at the moment of the gesture) is true while a swipe must not turn, such as a
 * drawing tool being armed; text being selected always blocks it.
 * `edge` (keep it stable): for content that can be wider than the element; see `SwipeEdge`.
 */
export function useSwipeTurn(
  ref: RefObject<HTMLElement | null>,
  onStep: (step: 1 | -1) => void,
  enabled = true,
  blocked?: () => boolean,
  edge?: SwipeEdge
): void {
  // Read late, so a turn that makes a new `onStep` does not start the listeners, and their cooldown, afresh.
  const latest = useRef({ onStep, blocked });
  latest.current = { onStep, blocked };
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { x: number; y: number; t: number; id: number } | null = null;
    const selecting = () => Boolean(window.getSelection()?.toString().trim());
    const isBlocked = () => Boolean(latest.current.blocked?.());

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || !e.isPrimary || isBlocked() || selecting()) return;
      start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const step = swipeStep(e.clientX - start.x, e.clientY - start.y, performance.now() - start.t);
      start = null;
      if (step && !edge?.room(step) && !selecting() && !isBlocked()) latest.current.onStep(step);
    };
    const onCancel = () => (start = null);
    const onWheel = createWheelTurn((step) => latest.current.onStep(step), () => isBlocked() || selecting(), undefined, edge);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('wheel', onWheel);
    };
  }, [ref, enabled, edge]);
}
