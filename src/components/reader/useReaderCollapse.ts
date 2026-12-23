/**
 * Collapse to marks in the text reader (see `utils/collapse.ts`): the document folded shut around
 * the paragraphs that hold marks, with a little context either side, so a whole reading can be
 * gone over at once. What counts is chosen in the collapse bar: every mark, one theme,
 * terminology, notes, or the current Find hits. Each fold opens on its own; C or the toolbar
 * button opens and shuts the whole thing.
 *
 * Two parts, because the layout (which turns the two-page spread off while collapsed) is worked
 * out before Find exists: `useCollapseState` holds the choices, `useReaderCollapse` works out the
 * folds and keeps the reader's place across the change.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { collapseSegments, foldKey, markMatches, shownCount, type CollapseFilter, type CollapseSegment } from '../../utils/collapse';
import { isTypingTarget } from '../pdf/workspaceKeys';
import type { TextMark } from '../../utils/textMarks';
import { attemptFold, startFold, type PaperFold } from '../paperFold';
import { textView } from './textFold';

export const COLLAPSE_HOTKEY = 'C';

/** What the document collapses to: a mark filter, or what Find has found. */
export type ReaderCollapseFilter = CollapseFilter | { type: 'find' };
const ALL_MARKS: ReaderCollapseFilter = { type: 'all' };

export function useCollapseState() {
  const [on, setOn] = useState(false);
  const [filter, setFilterState] = useState<ReaderCollapseFilter>({ type: 'all' });
  const [context, setContextState] = useState(0);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // Opened folds belong to one way of collapsing; a new filter or context starts them shut.
  const setFilter = useCallback((f: ReaderCollapseFilter) => {
    setFilterState(f);
    setOpened(new Set());
  }, []);
  const setContext = useCallback((n: number) => {
    setContextState(n);
    setOpened(new Set());
  }, []);
  const openFold = useCallback((s: Pick<CollapseSegment, 'from' | 'to'>) => setOpened((prev) => new Set(prev).add(foldKey(s))), []);
  return { on, setOn, filter, setFilter, context, setContext, opened, setOpened, openFold };
}

export type CollapseState = ReturnType<typeof useCollapseState>;

/** The reader's first paragraph still on screen below the bars: where the reader is. */
function paragraphInView(topInset: number): { idx: number; top: number } | null {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[id^="reader-para-"]:not([id^="reader-para-text-"])'));
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.bottom > topInset + 8) return { idx: Number(el.id.slice('reader-para-'.length)), top: r.top };
  }
  return null;
}

export function useReaderCollapse(deps: {
  state: CollapseState;
  paragraphCount: number;
  marks: TextMark[];
  findHits: { paragraphIndex: number }[];
  /** The bottom of the sticky bars, so "in view" means below them. */
  topInset: () => number;
  textRef: React.RefObject<HTMLElement | null>;
  /** The open spread as it looks now, when the text is in two pages. */
  spread: () => HTMLElement | null;
  reduced: boolean;
}) {
  const { state, paragraphCount, marks, findHits, topInset, textRef, reduced } = deps;
  const { on, setOn, context, opened, setOpened } = state;
  // Collapsed to Find hits, then Find closed (or nothing found): every mark again, not a blank page.
  const filter: ReaderCollapseFilter = state.filter.type === 'find' && !findHits.length ? ALL_MARKS : state.filter;

  /** Which paragraphs each filter would keep, so the bar can show counts. */
  const keepFor = useCallback(
    (f: ReaderCollapseFilter): Set<number> => {
      if (f.type === 'find') return new Set(findHits.map((h) => h.paragraphIndex));
      const out = new Set<number>();
      for (const m of marks) if (markMatches(m, f)) out.add(m.anchor.paragraphIndex);
      return out;
    },
    [marks, findHits]
  );
  const keep = useMemo(() => keepFor(filter), [keepFor, filter]);
  const segments = useMemo(
    () => (on ? collapseSegments(paragraphCount, keep, context, opened) : null),
    [on, paragraphCount, keep, context, opened]
  );
  const shown = segments ? shownCount(segments) : paragraphCount;

  // ── The paper fold (paperFold.ts) ──
  const fold = useRef<PaperFold | null>(null);
  /** What the fold plays to: the new view, or a fade where the two have little in common. */
  const folds = useRef(true);
  /** Where the fold in play came from, and, turning back, where it goes. */
  const cameFrom = useRef({ y: 0, opened });
  const turningTo = useRef<typeof cameFrom.current | null>(null);
  useEffect(() => () => fold.current?.finish(), []);
  /** Lays the page as it is now over the change about to be made. */
  const startFrom = (kind: 'fold' | 'fade') => {
    fold.current?.finish();
    const main = textRef.current;
    const column = main?.parentElement?.parentElement;
    if (reduced || !main || !column) return;
    const { left, right } = column.getBoundingClientRect();
    const win = { left, right, top: topInset(), bottom: window.innerHeight };
    folds.current = kind === 'fold';
    cameFrom.current = { y: window.scrollY, opened };
    fold.current = attemptFold(null, () => startFold({ host: column, win, view: deps.spread() ?? textView(main, segments, win) }));
  };
  /** The change is on the page, scrolled to its place: folds to it. */
  const foldTo = () => {
    const main = textRef.current;
    const paper = fold.current;
    if (!paper?.waiting || !main) return;
    const win = { top: topInset(), bottom: window.innerHeight };
    attemptFold(paper, () => paper.play(folds.current && !main.querySelector('.spread-book') ? textView(main, segments, win) : null));
  };

  // Keeping the reader's place: the paragraph at the top before the change stays where it was
  // after it, or, when it folded away, the next one shown takes its place.
  const anchor = useRef<{ idx: number; top: number } | null>(null);
  const remember = () => {
    const at = paragraphInView(topInset());
    // At the very start of the document there is no place to keep: it stays at the top, where
    // the collapse bar is in sight.
    anchor.current = at && at.idx > 0 ? at : null;
  };
  const settle = () => {
    const back = turningTo.current;
    if (back) {
      turningTo.current = null;
      window.scrollTo({ top: back.y, behavior: 'instant' });
      fold.current?.landed();
      return;
    }
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    let el: HTMLElement | null = null;
    for (let i = a.idx; i < paragraphCount && !el; i++) el = document.getElementById(`reader-para-${i}`);
    for (let i = a.idx - 1; i >= 0 && !el; i--) el = document.getElementById(`reader-para-${i}`);
    if (!el) return;
    window.scrollBy({ top: el.getBoundingClientRect().top - a.top });
  };
  useLayoutEffect(() => {
    settle();
    // Once the tabs have followed the text, before anything is painted.
    queueMicrotask(foldTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segments, paragraphCount]);

  const toggle = () => {
    const paper = fold.current;
    if (paper?.folding) {
      // Again before it is done: the paper turns round, back to the very place it left.
      turningTo.current = cameFrom.current;
      cameFrom.current = { y: window.scrollY, opened };
      attemptFold(paper, paper.reverse);
      setOpened(turningTo.current.opened);
    } else {
      startFrom('fold');
      remember();
      setOpened(new Set());
    }
    setOn((v) => !v);
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  const openFold = (s: Pick<CollapseSegment, 'from' | 'to'>) => {
    startFrom('fold');
    state.openFold(s);
  };
  const setFilter = (f: ReaderCollapseFilter) => {
    startFrom('fade');
    remember();
    state.setFilter(f);
  };
  const setContext = (n: number) => {
    startFrom('fade');
    remember();
    state.setContext(n);
  };
  /** Shows the whole document again at a paragraph (a fold's "read from here"). */
  const expandAt = (idx: number) => {
    startFrom('fold');
    anchor.current = { idx, top: topInset() + 16 };
    setOn(false);
  };

  // C opens and shuts it; never while typing, in a dialog, or with a modifier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat) return;
      if (isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (e.key.toLowerCase() !== COLLAPSE_HOTKEY.toLowerCase()) return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return { ...state, filter, setFilter, setContext, toggle, openFold, expandAt, keepFor, segments, shown, total: paragraphCount };
}

export type ReaderCollapse = ReturnType<typeof useReaderCollapse>;
