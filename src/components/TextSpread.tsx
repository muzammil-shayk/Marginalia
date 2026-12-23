/**
 * The reader's two-page spread: the document's paragraphs flowed through CSS columns, one column
 * per page, two pages in view, turned like the desk book's cover (see `pageTurn.ts`).
 *
 * The paragraphs stay the reader's own live elements, in one flow, so selection, marks, notes and
 * the selection menu work exactly as in the scrolling view; only the window onto them moves.
 */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight } from './icons';
import { clampSpread, columnAt, isLiveMutation, pageCountFor, playTurn, snapshotPage, turnDirection, TurnPrep, watchReflow, type PageBox, type TurnDirection, type TurnOptions } from './pageTurn';
import { isTypingTarget } from './pdf/workspaceKeys';
import { playPageTurn } from '../audio/engine';
import { useSwipeTurn } from './swipeTurn';
import { BookEdges, type PaperTabsProps } from './ui/PaperTabs';
import type { Annotation } from './pdf/annotationModel';

export interface TextSpreadHandle {
  /** Turns to the spread holding `el` (a paragraph or a mark inside one); false while the pages are not laid out yet. */
  showElement: (el: Element | Range, animate?: boolean) => boolean;
  /** Index of the first paragraph (top-level flow child) on the current spread. */
  firstChildInView: () => Element | null;
  /** The open pages as they look now, in their place on the screen (`paperFold.ts`). */
  snapshot: () => HTMLElement | null;
}

interface TextSpreadProps {
  children: React.ReactNode;
  /** The column flow, for the reader's own lookups (it is the same element the scrolling view uses). */
  flowRef: (el: HTMLDivElement | null) => void;
  className?: string;
  /** Shown first, without a turn, once the flow is laid out. */
  initialElement?: () => Element | null;
  reduced: boolean;
  /** A turn is starting: drop whatever was selected on the page being left. */
  onTurn?: () => void;
  /** After each turn: the first flow child now in view, so the reader can return to it. */
  onSettle?: (first: Element | null) => void;
  /** The marks that get a tab, in reading order, and how to find a mark's words. */
  tabs?: Pick<PaperTabsProps, 'look' | 'lit' | 'onOpen'> & { marks: Annotation[]; find: (root: HTMLElement, mark: Annotation) => Element | null };
}

/** A place in the text that outlasts a reflow: a character of one of the flow's children. */
interface Anchor {
  child: Element;
  offset: number;
}

/** The character `offset` into `el`, as a range; `el` itself when it holds no text. */
function charAt(el: Element, offset: number): Element | Range {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
    if (left < node.length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.setEnd(node, left + 1);
      return range;
    }
    left -= node.length;
  }
  return el;
}

const MAX_BOOK = 1120;
/** Below this a page column is too narrow to read; the reader falls back to one page. */
export const MIN_SPREAD_WIDTH = 860;

interface Geometry {
  bookW: number;
  bookH: number;
  pageW: number;
  padX: number;
  padTop: number;
  padBottom: number;
}

const sameGeometry = (a: Geometry | null, b: Geometry) =>
  !!a && a.bookW === b.bookW && a.bookH === b.bookH && a.padX === b.padX;

export const TextSpread = forwardRef<TextSpreadHandle, TextSpreadProps>(function TextSpread(
  { children, flowRef, className = '', initialElement, reduced, onTurn, onSettle, tabs },
  ref
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const flowEl = useRef<HTMLDivElement | null>(null);
  // One function for good: a new one every render would tell the reader the flow left and came back.
  const setFlow = useCallback(
    (el: HTMLDivElement | null) => {
      flowEl.current = el;
      flowRef(el);
    },
    [flowRef]
  );
  const [geo, setGeo] = useState<Geometry | null>(null);
  const [pages, setPages] = useState(1);
  const [spread, setSpread] = useState(0);
  const spreadRef = useRef(0);
  /** A turn's target until the leaf lands and `setSpread` runs; re-renders before then must not undo it. */
  const pendingSpread = useRef<number | null>(null);
  spreadRef.current = pendingSpread.current ?? spread;
  const turning = useRef<{ finish: () => void } | null>(null);
  const placedInitial = useRef(false);
  /** The first words of the spread the reader turned to: a resize or a new font size reflows the pages, and the book stays open at them. */
  const anchor = useRef<Anchor | null>(null);
  const turned = useRef(true);
  const [tick, setTick] = useState(0);

  useEffect(() => watchReflow(() => setTick((n) => n + 1)), []);

  // Geometry and page count follow the window and the content; read after every render (cheap:
  // the layout they read is the one the browser computes anyway).
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Its place in the layout, not on screen: the tab opens with a scaling animation, under which
    // the book's height moves its own top, and the two could chase each other without end.
    let top = -window.scrollY;
    for (let el: HTMLElement | null = host; el; el = el.offsetParent as HTMLElement | null) top += el.offsetTop;
    const bookW = Math.floor(Math.min(MAX_BOOK, host.offsetWidth) / 2) * 2;
    // 24: breathing room under the book; the window never scrolls in spread view.
    const bookH = Math.max(320, Math.floor(window.innerHeight - top - 24));
    const pageW = bookW / 2;
    const padX = Math.round(Math.min(64, Math.max(32, pageW * 0.09)));
    const next: Geometry = { bookW, bookH, pageW, padX, padTop: 44, padBottom: 52 };
    if (!sameGeometry(geo, next)) {
      setGeo(next);
      return;
    }
    const flow = flowEl.current;
    if (!flow) return;
    const n = pageCountFor(flow.scrollWidth, pageW, 2 * padX);
    if (n !== pages) setPages(n);
    // A leaf is on its way: the flow still shows the pages it leaves.
    if (!placedInitial.current || pendingSpread.current !== null) return;
    if (turned.current || !anchor.current?.child.isConnected) {
      turned.current = false;
      anchor.current = firstWordsIn(2 * spread);
      return;
    }
    const at = clampSpread(Math.floor(columnOf(charAt(anchor.current.child, anchor.current.offset)) / 2), Math.max(1, Math.ceil(n / 2)));
    if (at !== spread) setSpread(at);
  });

  const spreads = Math.max(1, Math.ceil(pages / 2));
  // A shorter document after a font change keeps the reader on a page that exists.
  useEffect(() => {
    if (spread > spreads - 1) setSpread(spreads - 1);
  }, [spread, spreads]);

  // The selection menu, mark toolbar and progress all re-measure on scroll; a turn moves the
  // page under them the same way, so tell them.
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;
  useEffect(() => {
    window.dispatchEvent(new Event('scroll'));
  }, [spread, tick, geo]);

  const columnOfRect = useCallback(
    (r: DOMRect): number => (flowEl.current && geo ? columnAt(r.left + r.width / 2, flowEl.current.getBoundingClientRect().left, geo.pageW) : 0),
    [geo]
  );
  const columnOf = useCallback((el: Element | Range): number => columnOfRect(el.getClientRects()[0] ?? el.getBoundingClientRect()), [columnOfRect]);

  /** The first character in column `col` or after it. */
  const firstWordsIn = (col: number): Anchor | null => {
    const child = Array.from(flowEl.current?.children ?? []).find((k) => Array.from(k.getClientRects()).some((r) => columnOfRect(r) >= col));
    if (!child) return null;
    let lo = 0;
    let hi = child.textContent?.length ?? 0;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (columnOf(charAt(child, mid)) >= col) hi = mid;
      else lo = mid + 1;
    }
    return { child, offset: lo };
  };

  /** A copy of page `p` as it looks now: paper, gutter, folio and its lines of text. */
  const snapshotText = useCallback(
    (p: number): HTMLElement | null => {
      const flow = flowEl.current;
      if (!flow || !geo) return null;
      const { pageW, padX, padTop, padBottom, bookH } = geo;
      const origin = flow.getBoundingClientRect();
      const kids = Array.from(flow.children) as HTMLElement[];
      // The children with a fragment in column p, and the column the first of them began in.
      let first = -1;
      let last = -1;
      let startCol = p;
      let startTop = 0;
      kids.forEach((k, i) => {
        const rects = Array.from(k.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
        if (!rects.length) return;
        const cols = rects.map((r) => columnAt(r.left + r.width / 2, origin.left, pageW));
        if (Math.min(...cols) <= p && Math.max(...cols) >= p) {
          if (first < 0) {
            first = i;
            const c0 = Math.min(...cols);
            startCol = c0;
            startTop = rects[cols.indexOf(c0)].top - origin.top;
          }
          last = i;
        }
      });

      const page = document.createElement('div');
      page.className = 'spread-page';
      page.dataset.side = p % 2 ? 'right' : 'left';
      page.style.cssText = 'left:0;right:0;width:100%;';
      const win = document.createElement('div');
      win.className = 'spread-window';
      win.style.cssText = `left:${padX}px;top:${padTop}px;width:${pageW - 2 * padX}px;height:${bookH - padTop - padBottom}px;`;
      if (first >= 0) {
        // The same columns from where the first child began, so its lines break exactly as on the page.
        const span = p - startCol + 1;
        const inner = document.createElement('div');
        inner.className = flow.className;
        // A fixed column count, not the flow's column-width: with fractional widths the browser can
        // round `span` columns down to one wide column, which put the wrong text on the turning leaf.
        inner.style.cssText = `${flow.style.cssText};width:${span * pageW - 2 * padX}px;column-width:auto;column-count:${span};transform:translateX(${-(p - startCol) * pageW}px);`;
        kids.slice(first, last + 1).forEach((k, i) => {
          const c = snapshotPage(k);
          if (i === 0) c.style.marginTop = `${Math.max(0, startTop)}px`;
          inner.appendChild(c);
        });
        win.appendChild(inner);
      }
      page.appendChild(win);
      const folio = document.createElement('div');
      folio.className = 'spread-folio';
      folio.textContent = String(p + 1);
      folio.style.cssText = 'left:0;right:0;text-align:center;';
      if (p < pages) page.appendChild(folio);
      return page;
    },
    [geo, pages]
  );

  /** The turn from spread `from` to `to`, built from copies of the pages as they are now. */
  const turnOptions = useCallback(
    (from: number, to: number, dir: TurnDirection): TurnOptions | null => {
      const book = bookRef.current;
      if (!book || !geo) return null;
      const left: PageBox = { left: 0, top: 0, width: geo.pageW, height: geo.bookH };
      const right: PageBox = { ...left, left: geo.pageW };
      return {
        layer: book,
        left,
        right,
        dir,
        front: snapshotText(dir === 1 ? 2 * from + 1 : 2 * from),
        cover: snapshotText(dir === 1 ? 2 * from : 2 * from + 1),
        back: () => snapshotText(dir === 1 ? 2 * to : 2 * to + 1),
        under: () => snapshotText(dir === 1 ? 2 * to + 1 : 2 * to),
        reduced
      };
    },
    [geo, snapshotText, reduced]
  );
  const turnKey = useCallback(
    (from: number, to: number) => (geo ? `${from}>${to}|${geo.bookW}x${geo.bookH}|${pages}` : ''),
    [geo, pages]
  );

  // The turns either way from the open spread, built ahead so a click only starts one.
  const [prep] = useState(() => new TurnPrep());
  useEffect(() => () => prep.dispose(), [prep]);
  useEffect(() => {
    const flow = flowEl.current;
    if (!flow) return;
    // Marks, notes, hover tints and font changes all show on the copies: rebuild after them.
    const observer = new MutationObserver((records) => {
      if (records.some(isLiveMutation)) prep.invalidate();
    });
    observer.observe(flow, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    return () => observer.disconnect();
  }, [prep, geo]);
  useEffect(() => {
    if (reduced || !geo) return;
    const at = spread;
    const target = (dir: TurnDirection) => (at + dir >= 0 && at + dir < spreads ? at + dir : null);
    prep.schedule({
      key: (dir) => {
        const to = target(dir);
        return to === null ? null : turnKey(at, to);
      },
      options: (dir) => {
        const to = target(dir);
        return to === null ? null : turnOptions(at, to, dir);
      }
    });
  }, [prep, spread, spreads, geo, reduced, turnKey, turnOptions]);

  const turnTo = useCallback(
    (target: number, animate = true) => {
      const to = clampSpread(target, spreads);
      const from = spreadRef.current;
      const dir = turnDirection(from, to);
      if (!dir) return;
      turning.current?.finish();
      onTurn?.();
      if (animate) playPageTurn();
      window.getSelection()?.removeAllRanges();
      // The overlay shows the whole new spread (its under page and back), so the flow moves to it as
      // the leaf lands: React's re-render then never runs during the turn.
      const land = () => {
        if (pendingSpread.current !== to) return;
        pendingSpread.current = null;
        flushSync(() => setSpread(to));
      };
      let folding = false;
      if (animate) {
        const ready = reduced ? null : prep.take(dir, turnKey(from, to));
        const options = ready ? null : turnOptions(from, to, dir);
        const t = ready ? ready.start(land) : options ? playTurn(options, land) : null;
        if (t) {
          folding = !reduced;
          turning.current = t;
          prep.after(t.done);
          void t.done.then(() => {
            if (turning.current === t) turning.current = null;
          });
        }
      }
      spreadRef.current = to;
      turned.current = true;
      if (folding) pendingSpread.current = to;
      else {
        pendingSpread.current = null;
        setSpread(to);
      }
    },
    [spreads, reduced, onTurn, prep, turnKey, turnOptions]
  );

  useEffect(() => () => turning.current?.finish(), []);

  // The page the reader was on in the scrolling view, once the columns exist.
  useLayoutEffect(() => {
    if (placedInitial.current || !geo || !flowEl.current) return;
    const el = initialElement?.();
    placedInitial.current = true;
    if (!el) return;
    const s = Math.floor(columnOf(el) / 2);
    spreadRef.current = s;
    setSpread(s);
  }, [geo, columnOf, initialElement]);

  const firstChildInView = useCallback(
    (): Element | null => Array.from(flowEl.current?.children ?? []).find((k) => Array.from(k.getClientRects()).some((r) => columnOfRect(r) >= 2 * spreadRef.current)) ?? null,
    [columnOfRect]
  );

  useImperativeHandle(
    ref,
    () => ({
      showElement: (el, animate = true) => {
        const to = Math.floor(columnOf(el) / 2);
        if (!placedInitial.current || to >= spreads) return false;
        turnTo(to, animate);
        return true;
      },
      firstChildInView,
      snapshot: () => {
        const book = bookRef.current;
        if (!book || !geo) return null;
        const { left, top } = book.getBoundingClientRect();
        const copy = document.createElement('div');
        copy.className = 'spread-book';
        copy.style.cssText = `left:${left}px;top:${top}px;width:${geo.bookW}px;height:${geo.bookH}px;`;
        [0, 1].forEach((side) => {
          const face = document.createElement('div');
          face.className = 'page-turn-face';
          face.style.cssText = `position:absolute;left:${side * geo.pageW}px;top:0;width:${geo.pageW}px;height:${geo.bookH}px;`;
          face.append(snapshotText(2 * spreadRef.current + side) ?? '');
          copy.append(face);
        });
        return copy;
      }
    }),
    [turnTo, columnOf, firstChildInView, spreads, geo, snapshotText]
  );

  useEffect(() => {
    if (placedInitial.current) settleRef.current?.(anchor.current?.child ?? firstChildInView());
  }, [spread, geo, firstChildInView]);

  // Arrow keys and Page Up / Down turn; never while typing, in a dialog, or with a modifier
  // (Shift+Arrow extends a selection).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const step = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      turnTo(spreadRef.current + step);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [turnTo]);

  // A sideways swipe (finger, pen, trackpad) turns too.
  const swipe = useCallback((step: 1 | -1) => turnTo(spreadRef.current + step), [turnTo]);
  useSwipeTurn(hostRef, swipe);

  // Which page each mark's words are on, and how far down it: read once the pages are laid out.
  const [places, setPlaces] = useState<Map<string, { page: number; y: number }>>(new Map());
  const marks = tabs?.marks;
  useLayoutEffect(() => {
    const flow = flowEl.current;
    const book = bookRef.current;
    if (!flow || !book || !geo || !marks || !tabs) return;
    const top = book.getBoundingClientRect().top;
    const found = new Map<string, { page: number; y: number }>();
    for (const a of marks) {
      const r = tabs.find(flow, a)?.getClientRects()[0];
      if (r) found.set(a.id, { page: columnOfRect(r) + 1, y: (r.top - top) / geo.bookH });
    }
    setPlaces(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, geo, pages, tick, columnOfRect]);
  const placed = useMemo(() => marks?.filter((a) => places.has(a.id)) ?? [], [marks, places]);
  const placeOf = useCallback((a: Annotation) => places.get(a.id)!, [places]);
  const boxes = useMemo(() => (geo ? [{ top: 0, height: geo.bookH }, { top: 0, height: geo.bookH }] : []), [geo]);

  const g = geo;
  const colW = g ? g.pageW - 2 * g.padX : 0;
  const winH = g ? g.bookH - g.padTop - g.padBottom : 0;
  const leftPage = 2 * spread + 1;
  return (
    <div ref={hostRef} className={`w-full touch-pan-y touch-pinch-zoom ${className}`}>
      {g && (
        <div className="book-edges relative isolate mx-auto" style={{ width: g.bookW }}>
          {tabs && <BookEdges marks={placed} at={placeOf} first={leftPage} boxes={boxes} look={tabs.look} lit={tabs.lit} onOpen={tabs.onOpen} />}
          <div ref={bookRef} className="spread-book" style={{ width: g.bookW, height: g.bookH }}>
            <div className="spread-page" data-side="left" aria-hidden />
            <div className="spread-page" data-side="right" aria-hidden />
            <div
              className="spread-window"
              style={{ left: g.padX, top: g.padTop, width: g.bookW - 2 * g.padX, height: winH }}
            >
              <div
                ref={setFlow}
                className="spread-flow relative space-y-6"
                style={{
                  height: winH,
                  columnWidth: colW,
                  columnGap: 2 * g.padX,
                  transform: `translateX(${-spread * g.bookW}px)`
                }}
              >
                {children}
              </div>
            </div>
            <span className="spread-folio" style={{ left: 0, width: g.pageW, textAlign: 'center' }} aria-hidden>
              {leftPage}
            </span>
            {leftPage + 1 <= pages && (
              <span className="spread-folio" style={{ left: g.pageW, width: g.pageW, textAlign: 'center' }} aria-hidden>
                {leftPage + 1}
              </span>
            )}
            <button
              type="button"
              className="spread-edge left-0"
              style={{ width: g.padX }}
              onClick={() => turnTo(spreadRef.current - 1)}
              disabled={spread === 0}
              aria-label="Previous pages (Left arrow)"
              title="Previous pages (←)"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              className="spread-edge right-0"
              style={{ width: g.padX }}
              onClick={() => turnTo(spreadRef.current + 1)}
              disabled={spread >= spreads - 1}
              aria-label="Next pages (Right arrow)"
              title="Next pages (→)"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <p className="sr-only" aria-live="polite">
              {`Pages ${leftPage}${leftPage + 1 <= pages ? `–${leftPage + 1}` : ''} of ${pages}`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
