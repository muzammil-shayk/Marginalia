/**
 * Navigation and zoom: the book view and its page turns, keys and swipe, going to a page, restoring
 * the reading position, fit width, pages in view and wheel zoom (moved verbatim from PdfWorkspace).
 */

import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { useReducedMotion } from 'motion/react';
import { afterFirstFrame, isLiveMutation, playTurn, snapshotPage, turnDirection, waitFor, pointEase, DRAW_NOW_EVENT, STEP_WAIT_MAX_MS, TURN_MS, TURN_WAIT_MAX_MS, TurnPrep, type PageBox, type TurnDirection, type TurnOptions } from '../../pageTurn';
import { bookStep } from './bookStep';
import { keptDepth, pairStart, rowStart, sizedUpTo, stepRow } from './pageInView';
import { pageRects, type Place } from './usePageInView';
import { isTypingTarget } from '../workspaceKeys';
import { isTextAnchored, type PdfTool } from '../annotationModel';
import { playPageTurn } from '../../../audio/engine';
import { useSwipeTurn, type SwipeEdge } from '../../swipeTurn';
import { createDebouncedSaver } from '../../../hooks/debouncedSaver';
import { registerUnloadFlush } from '../../../hooks/unloadFlush';
import {
  retryReadingState,
  saveReadingState,
  ReadingState,
  type PdfViewMode
} from '../../../utils/documentStorage';
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_BOOK_WIDTH,
  MIN_ZOOM,
  SAVE_DEBOUNCE_MS,
  StoredDocState,
  loadDocState,
  saveDocState
} from './docState';
import { fitScale, openingZoom } from './viewFit';
import { openPageAt } from './openPage';
import type { WorkspaceView } from './workspaceState';

/** The keys that scroll a page up or down. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export interface UsePdfNavigationDeps {
  docId: string;
  jumpToPage: number | undefined;
  resumeReading: boolean;
  zoomTouchedRef: React.RefObject<boolean>;
  view: Pick<WorkspaceView, 'currentPage' | 'fittedRef' | 'pageCount' | 'pdf' | 'restoredPageRef' | 'scale' | 'scrollRef' | 'setCurrentPage' | 'setReached' | 'setLayoutSettled' | 'setScale' | 'setViewMode' | 'viewMode'>;
  /** The armed tool: a drawing tool (pen, shapes, notes…) turns swiping off. */
  tool?: PdfTool;
}

/** Closer than this is at the edge: scroll positions are fractions at Windows' display scales. */
const EDGE_PX = 2;
/** Zoomed in wider than the window, there is something left to pan to that way (1 = right). */
const hasRoom = (el: HTMLElement, step: 1 | -1) => (step === 1 ? el.scrollWidth - el.clientWidth - el.scrollLeft : el.scrollLeft) > EDGE_PX;
/** The new pair's edge where reading goes on after a swipe at the old one's: left going forward, right going back. */
const toFarEdge = (el: HTMLElement, step: 1 | -1) => (step === 1 ? 0 : el.scrollWidth - el.clientWidth);

export function usePdfNavigation(deps: UsePdfNavigationDeps) {
  const { tool, docId, jumpToPage, resumeReading, zoomTouchedRef } = deps;
  const { currentPage, fittedRef, pageCount, pdf, restoredPageRef, scale, scrollRef, setCurrentPage, setReached, setLayoutSettled, setScale, setViewMode, viewMode } = deps.view;

  // ── Navigation & zoom ──
  /**
   * The spread as a book: only the open pair is drawn, and moving to another pair turns a leaf
   * (`pageTurn.ts`). Narrower than two readable pages, spread view keeps its old scrolling pairs.
   */
  const reduceMotion = useReducedMotion();
  const [areaWidth, setAreaWidth] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setAreaWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [pdf]);
  const bookOn = viewMode === 'spread' && areaWidth >= MIN_BOOK_WIDTH;
  const bookOnRef = useRef(bookOn);
  bookOnRef.current = bookOn;
  const bookRef = useRef<HTMLDivElement | null>(null);
  /** The same element as state: collapsing to marks removes the book, and reopening makes a new one. */
  const [bookEl, setBookEl] = useState<HTMLDivElement | null>(null);
  const holdBook = useCallback((el: HTMLDivElement | null) => {
    bookRef.current = el;
    setBookEl(el);
  }, []);
  const turnRef = useRef<{ finish: () => void } | null>(null);
  useEffect(() => () => turnRef.current?.finish(), []);
  const pageRef = useRef(currentPage);
  /** A turn's page until the leaf lands and `setCurrentPage` runs; re-renders before then must not undo it. */
  const pendingPage = useRef<number | null>(null);
  pageRef.current = pendingPage.current ?? currentPage;
  /**
   * The page the app itself put the reader on (page one on opening, a restored place, the next
   * marked page on collapsing), until they leave it; then null. It is shown but never saved: only
   * the reader changes the saved place.
   */
  const [home, setHome] = useState<number | null>(1);
  const homeRef = useRef(home);
  homeRef.current = home;
  /** Whether `page` is where the app put the reader (in the book, the same pair). */
  const isHome = useCallback(
    (page: number) => homeRef.current !== null && (bookOnRef.current ? pairStart(page) === pairStart(homeRef.current) : page === homeRef.current),
    []
  );
  /** A turn waiting for its pages to paint: where it is going. Keys and swipes step on from here. */
  const pendingRef = useRef<{ page: number; cancel: () => void } | null>(null);
  useEffect(() => () => pendingRef.current?.cancel(), []);
  const pageEl = (n: number) => bookRef.current?.querySelector<HTMLElement>(`[data-page-number="${n}"]`) ?? null;
  const turnToPage = (page: number, animate: boolean, now = false) => {
    landing.current?.();
    // The last turn's page has not reached React yet: render it now, so the pages this turn needs
    // (its neighbours) exist and the wait for paint below can see them.
    const pending = pendingPage.current;
    if (pending !== null) {
      pendingPage.current = null;
      flushSync(() => setCurrentPage(pending));
    }
    const book = bookRef.current;
    pendingRef.current?.cancel();
    pendingRef.current = null;
    // Saved now, not once the leaf lands: the book may be closed before that.
    if (animate) remember(pairStart(page));
    const to = Math.floor((page - 1) / 2);
    const targets = [2 * to + 1, 2 * to + 2].filter((n) => n <= pageCount).map(pageEl);
    const ready = () => targets.every((el) => el?.dataset.painted);
    // Turn only onto finished pages: while they paint, the book shows it is turning (cursor and
    // a status for screen readers), then turns. Never longer than TURN_WAIT_MAX_MS. The pages
    // are told to draw at once rather than after their usual wait (PdfPage, DRAW_NOW_EVENT).
    // A second press the same way (`now`) still never turns onto an unpainted page: it waits on,
    // but only STEP_WAIT_MAX_MS more.
    if (animate && book && targets.every(Boolean) && !ready()) {
      const drawNow = () => targets.forEach((el) => el?.dispatchEvent(new Event(DRAW_NOW_EVENT)));
      drawNow();
      // Pages just mounted (flushSync above) listen only once they know their size: ask again.
      const again = window.setInterval(drawNow, 50);
      book.dataset.turning = 'true';
      book.setAttribute('aria-busy', 'true');
      const stop = waitFor(book, ready, now ? STEP_WAIT_MAX_MS : TURN_WAIT_MAX_MS, () => {
        window.clearInterval(again);
        pendingRef.current = null;
        delete book.dataset.turning;
        book.removeAttribute('aria-busy');
        startTurn(page, true);
      });
      pendingRef.current = {
        page,
        cancel: () => {
          window.clearInterval(again);
          stop();
          delete book.dataset.turning;
          book.removeAttribute('aria-busy');
        }
      };
      return;
    }
    startTurn(page, animate);
  };
  /** The pages of pair `p` (0-based), left then right; right may be missing. */
  const pairEls = (p: number) => [pageEl(2 * p + 1), pageEl(2 * p + 2)] as const;
  /** Which turn this is and what it shows: rebuilt when a page involved paints or the zoom changes. */
  const turnKey = (from: number, to: number) => {
    const dir = turnDirection(from, to) ?? 1;
    const [L, R] = pairEls(from);
    const back = pageEl(dir === 1 ? 2 * to + 1 : 2 * to + 2);
    const under = pageEl(dir === 1 ? 2 * to + 2 : 2 * to + 1);
    const painted = [L, R, back, under].map((el) => (el?.dataset.painted ? 1 : 0)).join('');
    return `${from}>${to}|${scale}|${painted}`;
  };
  /** A copy of a page drawn offstage: it takes a face's place, not the offstage spot. */
  const offstageCopy = (n: number) => {
    const el = pageEl(n);
    if (!el) return null;
    const copy = snapshotPage(el);
    for (const p of ['position', 'left', 'top', 'visibility', 'pointer-events']) copy.style.removeProperty(p);
    return copy;
  };
  /** The turn from pair `from` to pair `to`, built from copies of the pages as they are now. */
  const turnOptions = (from: number, to: number, dir: TurnDirection): TurnOptions | null => {
    const book = bookRef.current;
    if (!book) return null;
    const origin = book.getBoundingClientRect();
    const boxOf = (el: HTMLElement): PageBox => {
      const r = el.getBoundingClientRect();
      return { left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height };
    };
    const [L, R] = pairEls(from);
    if (!L) return null;
    const left = boxOf(L);
    const right = R ? boxOf(R) : { ...left, left: left.left + left.width };
    const turning = dir === 1 ? R : L;
    const staying = dir === 1 ? L : R;
    return {
      layer: book,
      left,
      right,
      dir,
      front: turning ? snapshotPage(turning) : null,
      cover: staying ? snapshotPage(staying) : null,
      back: () => offstageCopy(dir === 1 ? 2 * to + 1 : 2 * to + 2),
      under: () => offstageCopy(dir === 1 ? 2 * to + 2 : 2 * to + 1),
      reduced: Boolean(reduceMotion)
    };
  };
  /** The turn a swipe at the edge asked for: it also moves the view to the new pair's far edge. */
  const edgeTurn = useRef<{ page: number; step: 1 | -1 } | null>(null);
  const startTurn = (page: number, animate: boolean) => {
    const swiped = edgeTurn.current?.page === page ? edgeTurn.current.step : null;
    edgeTurn.current = null;
    const scroller = scrollRef.current;
    const from = Math.floor((pageRef.current - 1) / 2);
    const to = Math.floor((page - 1) / 2);
    const dir = turnDirection(from, to);
    pageRef.current = page;
    const settle = () => {
      pendingPage.current = null;
      setCurrentPage(page);
    };
    if (!dir || !bookRef.current || !animate) return settle();
    playPageTurn();
    turnRef.current?.finish();
    // With the new page under the leaf the overlay shows the whole new pair, so React re-renders as
    // the leaf lands. A last pair with no page on that side falls back to one frame in.
    const whole = Boolean(pageEl(dir === 1 ? 2 * to + 2 : 2 * to + 1));
    const land = () => {
      if (pendingPage.current !== page) return;
      pendingPage.current = null;
      flushSync(() => setCurrentPage(page));
    };
    const ready = reduceMotion ? null : prep.take(dir, turnKey(from, to));
    const options = ready ? null : turnOptions(from, to, dir);
    const t = ready ? ready.start(land) : options ? playTurn(options, land) : null;
    if (!t || reduceMotion) {
      if (!swiped || !scroller) return settle();
      flushSync(settle);
      scroller.scrollLeft = toFarEdge(scroller, swiped);
      return;
    }
    turnRef.current = t;
    if (swiped && scroller) {
      // Along with the leaf, which would otherwise land out of sight.
      const x0 = scroller.scrollLeft;
      const t0 = performance.now();
      let frame = 0;
      const glide = () => {
        scroller.scrollLeft = x0 + (toFarEdge(scroller, swiped) - x0) * pointEase((performance.now() - t0) / TURN_MS);
        frame = requestAnimationFrame(glide);
      };
      glide();
      void t.done.then(() => {
        cancelAnimationFrame(frame);
        scroller.scrollLeft = toFarEdge(scroller, swiped);
      });
    }
    prep.after(t.done);
    pendingPage.current = page;
    if (!whole) afterFirstFrame(land);
  };

  // The turns either way from the open pair, built ahead so a key or click only starts one.
  const [prep] = useState(() => new TurnPrep());
  useEffect(() => () => prep.dispose(), [prep]);
  useEffect(() => {
    // Turns built on another book element are no use here.
    prep.invalidate();
    if (!bookEl) return;
    // A page painting, a mark drawn or edited: the copies are out of date.
    const observer = new MutationObserver((records) => {
      if (records.some(isLiveMutation)) prep.invalidate();
    });
    observer.observe(bookEl, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-painted', 'class', 'style', 'width', 'height'] });
    return () => observer.disconnect();
  }, [prep, bookEl, pdf]);
  const buildRef = useRef({ turnKey, turnOptions });
  useEffect(() => {
    buildRef.current = { turnKey, turnOptions };
  });
  useEffect(() => {
    if (!bookEl || reduceMotion) return;
    const at = Math.floor((currentPage - 1) / 2);
    const pairs = Math.ceil(pageCount / 2);
    const target = (dir: TurnDirection) => (at + dir >= 0 && at + dir < pairs ? at + dir : null);
    prep.schedule({
      key: (dir) => {
        const to = target(dir);
        return to === null ? null : buildRef.current.turnKey(at, to);
      },
      options: (dir) => {
        const to = target(dir);
        return to === null ? null : buildRef.current.turnOptions(at, to, dir);
      }
    });
  }, [prep, bookEl, reduceMotion, currentPage, pageCount, scale]);
  const bookTurnRef = useRef<((page: number, animate: boolean, now?: boolean) => void) | null>(null);
  bookTurnRef.current = bookOn ? turnToPage : null;
  /** The book's turn, while the book is what is on screen: collapsed to marks, a page is scrolled to. */
  const turnOf = () => (bookRef.current ? bookTurnRef.current : null);
  /** One key press or swipe: see `bookStep`. */
  const stepBook = useCallback(
    (step: 1 | -1, swiped = false) => {
      const next = bookStep(pageRef.current, pendingRef.current?.page ?? null, step, pageCount);
      edgeTurn.current = swiped && next ? { page: next.page, step } : null;
      if (next) turnOf()?.(next.page, true, next.now);
    },
    [pageCount]
  );

  // Arrow keys and Page Up / Down turn the book; never while typing or in a dialog.
  useEffect(() => {
    if (!bookOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (!bookRef.current) return;
      const step = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      stepBook(step);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [bookOn, stepBook]);
  // Not while a drawing tool is armed (the finger is drawing).
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const swipeBlocked = useCallback(() => {
    const t = toolRef.current;
    return !bookRef.current || Boolean(t && t !== 'select' && !isTextAnchored(t));
  }, []);
  const [swipeEdge] = useState<SwipeEdge>(() => {
    let timer = 0;
    return {
      room: (step) => Boolean(scrollRef.current && hasRoom(scrollRef.current, step)),
      // By style, not by swallowing the wheel: once a gesture has scrolled, its events cannot be cancelled.
      hold: (ms) => {
        const el = scrollRef.current;
        window.clearTimeout(timer);
        if (!el) return;
        el.style.overflowX = ms ? 'hidden' : '';
        if (ms) timer = window.setTimeout(() => (el.style.overflowX = ''), ms);
      }
    };
  });
  // A sideways swipe (finger, pen, trackpad) turns the book too; zoomed in wider than the window, only from its edge.
  useSwipeTurn(scrollRef, (step) => stepBook(step, true), bookOn, swipeBlocked, swipeEdge);
  // The browser pans a finger where there is room that way; at an edge the finger is left to the swipe.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el?.firstElementChild || !bookOn || !bookEl) return;
    const update = () => {
      const right = hasRoom(el, 1);
      const left = hasRoom(el, -1);
      el.style.touchAction = right && left ? '' : `pan-y pinch-zoom${right ? ' pan-right' : ''}${left ? ' pan-left' : ''}`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    observer.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
      el.style.touchAction = '';
    };
  }, [bookOn, bookEl]);

  // In the book the page number is the open pair's left page, however the page was asked for.
  useLayoutEffect(() => {
    if (!bookOn) return;
    setCurrentPage(pairStart);
    // Progress counts the pair's right page too.
    setReached(Math.min(pageCount, pairStart(currentPage) + 1));
  }, [bookOn, currentPage, pageCount]);

  const place = useRef<Place>({ pending: null, held: null, gliding: false, last: null });
  /** Cancels the landing in wait. */
  const landing = useRef<(() => void) | null>(null);

  /** The scroller is now where a jump to `page` leaves it: it stays the page shown there. */
  const hold = useCallback((page: number, top?: number) => {
    const root = scrollRef.current;
    if (!root) return;
    place.current.held = { page, top: top ?? root.scrollTop, width: root.clientWidth, height: root.clientHeight };
    place.current.gliding = false;
    place.current.last = { page, fy: 0 };
    setCurrentPage(page);
  }, []);

  const goToPage = useCallback((page: number, animate = true) => {
    const turn = turnOf();
    if (turn) {
      turn(page, animate);
      return page;
    }
    landing.current?.();
    const root = scrollRef.current;
    // Collapsed to marks, the page's section: a strip's own page element starts above the strip.
    const el = root?.querySelector(`[data-collapse-page="${page}"]`) ?? root?.querySelector(`[data-page-number="${page}"]`);
    // The row's first page, as the scroll will report it (and there may be no scroll at all).
    const row = rowStart(pageRects(root), page);
    if (root && el) {
      const to = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const top = Math.max(0, Math.min(to, root.scrollHeight - root.clientHeight));
      hold(row, top);
      place.current.gliding = animate && Math.abs(top - root.scrollTop) >= 2;
      el.scrollIntoView({ behavior: animate ? 'smooth' : 'auto', block: 'start' });
    } else setCurrentPage(row);
    return row;
  }, [hold]);

  /** The toolbar's previous / next: one turn of the book, or one row of pages. */
  const stepPage = useCallback(
    (step: 1 | -1) => {
      if (turnOf()) return stepBook(step);
      // Collapsed, the page scrolled to: `pageRef` may be a book pair's left page, which has no strip. Only there:
      // during a slow restore nothing has been scrolled to yet, and `last` is still page 1.
      const collapsed = scrollRef.current?.querySelector('[data-collapse-page]');
      const page = stepRow(pageRects(scrollRef.current), (collapsed && place.current.last?.page) || pageRef.current, step);
      if (page !== null) goToPage(page);
    },
    [stepBook, goToPage]
  );

  /**
   * Jumps to a page once the pages above it have their size at this zoom (at most 3 s): on open,
   * and to keep the reading place across a zoom or a change of view. `fy`: how far down the page
   * the window's top was. `unmoved`: the app's doing, not the reader's, so not saved (see `home`).
   * `then`: it has landed (not when the reader scrolled away first).
   */
  useEffect(() => () => landing.current?.(), []);
  /** The reader scrolls away during the wait: the page shown is measured again from here on. */
  const yieldLanding = useCallback(() => {
    place.current.gliding = false;
    if (!landing.current) return;
    landing.current();
    scrollRef.current?.dispatchEvent(new Event('scroll'));
  }, []);
  const landOn = useCallback(
    (page: number, fy = 0, unmoved = false, then?: () => void) => {
      landing.current?.();
      const root = scrollRef.current;
      if (!root) return;
      place.current.pending = { page, fy };
      setHome(unmoved ? page : null);
      // Shown and saved from now on, not only once landed. In the book this also draws its pair.
      setCurrentPage(page);
      // The reader scrolling first wins (not a mere click or key, which would lose the place).
      const moved = ['wheel', 'touchmove'] as const;
      // A key counts once it does scroll. (There are no scrollbars to drag: index.css hides them.)
      let keyAt = -Infinity;
      const onKey = (e: KeyboardEvent) => {
        if (SCROLL_KEYS.has(e.key) && !isTypingTarget(e.target)) keyAt = performance.now();
      };
      const onScroll = () => {
        if (performance.now() - keyAt < 500) yieldLanding();
      };
      let stop = () => {};
      const cancel = () => {
        stop();
        place.current.pending = null;
        landing.current = null;
        moved.forEach((type) => root.removeEventListener(type, onMove, true));
        window.removeEventListener('keydown', onKey, true);
        root.removeEventListener('scroll', onScroll, true);
      };
      // Ctrl+wheel is a zoom, not a scroll; up from the very top goes nowhere.
      const onMove = (e: Event) => {
        const { ctrlKey, deltaY } = e as WheelEvent;
        if (!ctrlKey && !(deltaY < 0 && root.scrollTop === 0)) yieldLanding();
      };
      moved.forEach((type) => root.addEventListener(type, onMove, true));
      window.addEventListener('keydown', onKey, true);
      root.addEventListener('scroll', onScroll, true);
      // A frame first, so the page elements exist.
      const frame = requestAnimationFrame(() => {
        stop = waitFor(root, () => sizedUpTo(root, page), 3000, () => {
          cancel();
          const row = goToPage(page, false);
          if (unmoved) setHome(row);
          const box = pageRects(root).find((b) => b.page === page);
          if (fy && box) {
            root.scrollTop += keptDepth(fy, box.bottom - box.top, root.clientHeight);
            if (place.current.held) place.current.held.top = root.scrollTop;
          }
          // Measured now, moved or not (nothing was while the landing waited).
          root.dispatchEvent(new Event('scroll'));
          then?.();
        });
      });
      stop = () => cancelAnimationFrame(frame);
      landing.current = cancel;
    },
    [goToPage]
  );

  /** A pinch or Ctrl+wheel in progress: keeps the point under the pointer where it is. */
  const pointer = useRef<{ release: () => void; timer: number } | null>(null);
  useEffect(() => () => pointer.current?.release(), []);

  // Zoom, fit and view switches (and the book folding into scrolling pairs in a narrow window)
  // keep the page shown. The pointer's zoom keeps its own point.
  const layoutKey = `${scale}|${viewMode}|${bookOn}`;
  const zoomed = useRef(layoutKey);
  useLayoutEffect(() => {
    if (zoomed.current === layoutKey) return;
    zoomed.current = layoutKey;
    const root = scrollRef.current;
    if (!root || !pdf || pointer.current) return;
    const { pending, last } = place.current;
    if (pending) return landOn(pending.page, pending.fy, isHome(pending.page));
    const page = pageRef.current;
    if (page === 1 && root.scrollTop === 0) return;
    landOn(page, last?.page === page ? last.fy : 0, isHome(page));
  }, [layoutKey]);

  /**
   * Opens a document at 125% zoom — the size most letter/A4-ish pages read comfortably at —
   * unless a zoom was already remembered for this document, in which case that wins.
   *
   * The 125% default is clamped by a fit-to-width fallback for pages whose own geometry makes it
   * a bad fit: an Urdu collection scanned at 122x173 points once came out as postage stamps three
   * fingers wide at a fixed zoom, unreadable and impossible to annotate, and an oversized page box
   * would just as wrongly spill far past the viewer. Fitting the width in either of those cases
   * makes the page as large as there is room for, given its own dimensions. Done once per
   * document, so a zoom the reader sets afterwards is never overridden.
   */
  useEffect(() => {
    if (!pdf || fittedRef.current === docId) return;
    const container = scrollRef.current;
    if (!container || container.clientWidth === 0) return;

    const stored = loadDocState(docId);
    if (stored) {
      fittedRef.current = docId;
      setScale(stored.scale);
      setViewMode(stored.viewMode);
      setLayoutSettled(true);
      clampToWindow(stored.viewMode, stored.scale);
      return;
    }

    let cancelled = false;
    void pdf.getPage(1).then((page) => {
      // The server's saved zoom may have landed while pdf.js was answering: it wins.
      if (cancelled || fittedRef.current === docId) return;
      const unscaled = page.getViewport({ scale: 1 });
      fittedRef.current = docId;
      setScale(openingZoom(unscaled.width, container.clientWidth, DEFAULT_ZOOM));
      setLayoutSettled(true);
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, docId]);

  /** Restores the page the reader was last on, once per document, after that zoom is settled. */
  useEffect(() => {
    if (!pdf || pageCount === 0 || restoredPageRef.current === docId) return;
    restoredPageRef.current = docId;
    if (jumpToPage && jumpToPage >= 1 && jumpToPage <= pageCount) {
      landOn(jumpToPage);
      return;
    }
    if (!resumeReading) return;
    const stored = loadDocState(docId);
    if (stored && stored.page > 1) landOn(Math.min(stored.page, pageCount), 0, true);
  }, [pdf, pageCount, docId, landOn, resumeReading, jumpToPage]);

  /**
   * Fetches the server's saved reading position once per document — the durable copy, since it
   * lives outside the browser's localStorage (see `ReadingState`'s doc comment). Applied by the
   * effect below once the page count is known, so an out-of-range page can be validated exactly
   * as the local restore effect above already does.
   */
  /** Undefined until the library answers (it may never); null when it has nothing saved. */
  const [remoteReadingState, setRemoteReadingState] = useState<ReadingState | null>();
  useEffect(() => {
    let closed = false;
    void retryReadingState(docId, () => closed).then((state) => !closed && setRemoteReadingState(state));
    return () => {
      closed = true;
    };
  }, [docId]);

  const appliedReadingStateFor = useRef<string | null>(null);
  useEffect(() => {
    if (!remoteReadingState || !docId || pageCount === 0 || appliedReadingStateFor.current === docId) return;
    appliedReadingStateFor.current = docId;
    fittedRef.current = docId;
    restoredPageRef.current = docId;
    // Not applied over a zoom the reader set while the fetch was in flight — pressing Zoom In
    // twice on open used to snap back to the stored value when the response landed.
    if (!zoomTouchedRef.current) {
      setScale(remoteReadingState.scale);
      setViewMode(remoteReadingState.viewMode);
      clampToWindow(remoteReadingState.viewMode, remoteReadingState.scale);
    }
    setLayoutSettled(true);
    // A move the reader made before the answer came wins over it.
    if (!isHome(pageRef.current) || pendingRef.current) return;
    keptPage.current = remoteReadingState.page;
    // Past the end (the book lost pages): its last page, which is then the place.
    if (resumeReading && remoteReadingState.page > 1) landOn(Math.min(remoteReadingState.page, pageCount), 0, remoteReadingState.page <= pageCount);
    // The stored position is left as it is on a fresh open — the reader has not moved yet, and
    // overwriting page 1 over it here would destroy the very position Continue annotating needs.
    saveDocState(docId, remoteReadingState);
  }, [remoteReadingState, pageCount, docId, landOn, resumeReading]);

  /**
   * Remembers this document's zoom, page and view mode so reopening it resumes where the reader
   * left off — to localStorage immediately (fast, same-session cache) and to the server,
   * debounced, so scrolling through a book doesn't fire a write on every frame.
   */
  /** The grid and its zoom, saved in place of a one-page view opened only to show a tab's mark. */
  const [heldView, setHeldView] = useState<Pick<StoredDocState, 'scale' | 'viewMode'> | null>(null);
  /** The reader's own place: the page last saved, or the one the library answered with. */
  const keptPage = useRef<number | null>(null);
  const [saver] = useState(() => createDebouncedSaver<StoredDocState>({ save: (state) => saveReadingState(docId, state), delayMs: SAVE_DEBOUNCE_MS }));
  // Closing the book (it mounts anew per document) or the window saves the last move at once.
  useEffect(() => {
    const unregister = registerUnloadFlush(saver, (readingState) => ({ url: `/api/documents/${docId}/reading-state`, body: JSON.stringify({ readingState }) }));
    return () => {
      unregister();
      void saver.flush();
    };
  }, [saver, docId]);
  /** Saves the zoom, the view and the page; without a page, the reader's own place stays. */
  const remember = (page?: number) => {
    keptPage.current = page ?? keptPage.current ?? loadDocState(docId)?.page ?? currentPage;
    const state: StoredDocState = { scale, viewMode, ...heldView, page: keptPage.current };
    saveDocState(docId, state);
    saver.schedule(state);
  };
  useEffect(() => {
    const moved = !isHome(currentPage);
    if (moved) setHome(null);
    if (fittedRef.current !== docId) return;
    if (moved) return remember(currentPage);
    // Where the app put the reader is not their place: writing it would erase wherever they
    // stopped, all the more before the library has said where that was. Zoom and view mode are
    // still recorded once the reader changes them.
    if (remoteReadingState === null || (remoteReadingState && zoomTouchedRef.current)) remember();
  }, [scale, currentPage, viewMode, heldView, docId, remoteReadingState, saver, home]);

  /**
   * A book or grid saved on a bigger screen opened too large on a small one (at 1366×768 the left
   * page sat under the sidebar): on open, its zoom is never more than fits the whole set.
   */
  const clampToWindow = (mode: PdfViewMode, stored: number) => {
    const container = scrollRef.current;
    if (!pdf || !container) return;
    void pdf.getPage(1).then((page) => {
      const fit = fitScale(mode, page.getViewport({ scale: 1 }), { width: container.clientWidth, height: container.clientHeight });
      // One page may be zoomed past the window on purpose. But a width fit saved before the tabs had their room (24px a side) is one still.
      if (mode === 'single' && stored * page.getViewport({ scale: 1 }).width > container.clientWidth - 47) return;
      if (!zoomTouchedRef.current && fit < stored) setScale(Math.max(MIN_ZOOM, fit));
    });
  };

  /** Fit page: the whole page (or the book's pair, or the grid) in the window, width and height. */
  const fitPage = useCallback(async () => {
    if (!pdf || !scrollRef.current) return;
    zoomTouchedRef.current = true;
    const page = await pdf.getPage(currentPage);
    const container = scrollRef.current;
    const fit = fitScale(viewMode, page.getViewport({ scale: 1 }), { width: container.clientWidth, height: container.clientHeight }, true);
    setScale(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, fit)));
  }, [pdf, currentPage, viewMode]);

  const fitWidth = useCallback(async () => {
    if (!pdf || !scrollRef.current) return;
    zoomTouchedRef.current = true;
    const page = await pdf.getPage(currentPage);
    const { clientWidth: width, clientHeight: height } = scrollRef.current;
    setScale(Math.max(0.25, Math.min(5, fitScale(viewMode, page.getViewport({ scale: 1 }), { width, height }, false))));
  }, [pdf, currentPage, viewMode]);

  /**
   * Switching to spread view without also shrinking the zoom left two full-width pages competing
   * for the window's width — they simply wrapped onto separate lines via `flex-wrap`, so the
   * layout looked unchanged and the toggle read as broken. Real two-page views solve this the
   * same way "Fit to width" already solves the one-page case: compute a scale two pages plus the
   * gap between them actually fit at, and apply it the moment the mode is switched on.
   */
  const handleViewModeChange = useCallback(
    /** `forNow`: the app's own change of view, not the reader's choice, so it is not saved. */
    (mode: PdfViewMode, forNow = false) => {
      zoomTouchedRef.current = true;
      setHeldView((held) => (forNow ? held ?? { viewMode, scale } : null));
      setViewMode(mode);
      if (!pdf || !scrollRef.current) return;
      const container = scrollRef.current;
      void pdf.getPage(currentPage).then((page) => {
        const unscaled = page.getViewport({ scale: 1 });
        // Spread halves the width each page gets, so it refits to two-up. Going back refits to
        // one — without that the document stayed at the shrunken spread zoom, half the size of
        // the window, and the reader had to zoom back by hand. The book and the grids fit their
        // whole set, across and down (viewFit.ts); one page fits the width.
        const fit = fitScale(mode, unscaled, { width: container.clientWidth, height: container.clientHeight });
        setScale(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, fit)));
      });
    },
    [pdf, currentPage, viewMode, scale]
  );

  /**
   * Ctrl+wheel and trackpad pinch both zoom the page under the cursor — Chromium reports a
   * trackpad pinch as a wheel event with `ctrlKey` set, indistinguishable from a physical
   * Ctrl+scroll, so one handler covers both. The browser's own page-zoom gesture is suppressed
   * with `preventDefault` so it doesn't fight this one; `{ passive: false }` is required for that
   * to have any effect.
   *
   * The exponential response (`Math.exp` rather than a fixed step) keeps the feel proportionate
   * whether `deltaY` arrives as the small fractional values a trackpad sends many times a second
   * or the larger, coarser notches a physical mouse wheel sends — unlike the toolbar's zoom
   * buttons, which deliberately snap to fixed steps instead.
   */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    /** Remembers the spot under the pointer and puts it back each time the pages resize. */
    const holdPoint = (x: number, y: number) => {
      const pages = Array.from(el.querySelectorAll<HTMLElement>('[data-page-number]:not([data-offstage])'));
      // The page under the pointer, else the nearest.
      const away = (p: HTMLElement) => {
        const r = p.getBoundingClientRect();
        return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      };
      const page = pages.sort((a, b) => away(a) - away(b))[0];
      if (!page || !el.firstElementChild) return null;
      const r = page.getBoundingClientRect();
      const fx = (x - r.left) / r.width;
      const fy = (y - r.top) / r.height;
      const sizes = new ResizeObserver(() => {
        const now = page.getBoundingClientRect();
        el.scrollLeft += now.left + fx * now.width - x;
        el.scrollTop += now.top + fy * now.height - y;
      });
      sizes.observe(el.firstElementChild);
      return () => {
        sizes.disconnect();
        pointer.current = null;
      };
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTouchedRef.current = true;
      if (pointer.current) window.clearTimeout(pointer.current.timer);
      // During a restore there is no spot to hold yet: it lands at the new zoom instead.
      const release = pointer.current?.release ?? (landing.current ? null : holdPoint(e.clientX, e.clientY));
      // Held until the gesture pauses and the last resize has landed.
      if (release) pointer.current = { release, timer: window.setTimeout(release, 500) };
      setScale((prev) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev * Math.exp(-e.deltaY * 0.01))));
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** Pages moved or resized without a scroll: whatever shows now, the reader has not moved. */
  const onRelayout = useCallback((page: number, before: number) => {
    if (isHome(before)) setHome(page);
    setCurrentPage(page);
  }, []);

  /** The pages are about to be replaced (collapsed, or the PDF changed): nothing is measured until the next landing. */
  const holdStill = useCallback(() => {
    landing.current?.();
    place.current.pending = { page: pageRef.current, fy: 0 };
  }, []);

  /** Back at the very spot the reader was, on `page` (a paper fold turned back). */
  const holdAt = useCallback(
    (page: number, top: number) => {
      if (scrollRef.current) scrollRef.current.scrollTop = top;
      if (!turnOf()) hold(page);
    },
    [hold]
  );

  /** Collapsed: `page` is the strip shown. */
  const landOnStrip = useCallback(
    (page: number) => {
      landing.current?.();
      place.current.pending = null;
      hold(page);
      setHome(page);
    },
    [hold]
  );

  /** The scroll animation in flight, so a new jump replaces it rather than fighting it. */
  const scrollAnimation = useRef<number | null>(null);

  /** From a grid: that page at reading size, one page in view (fit to width). */
  const openPage = useCallback(
    (page: number) => {
      landing.current?.();
      openPageAt(page, { showSingle: () => handleViewModeChange('single'), setCurrentPage, scrollRoot: () => scrollRef.current });
    },
    [handleViewModeChange]
  );

  return { bookOn, bookEl, holdBook, turnOf, fitPage, openPage, fitWidth, goToPage, holdAt, holdStill, isHome, landOn, landOnStrip, onRelayout, stepPage, handleViewModeChange, pageRef, place, reduceMotion, scrollAnimation, yieldLanding };
}

export type PdfNavigation = ReturnType<typeof usePdfNavigation>;
