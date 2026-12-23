/**
 * Collapse to marks in the PDF workspace (see utils/collapse.ts): the document folded shut around
 * what the reader marked. Each marked page shows only strips of itself, a band around each mark
 * with a little context above and below, still the real page (its marks can be clicked, changed
 * and added to); pages with nothing marked fold into one "N pages hidden" row per run.
 *
 * C or the toolbar button opens and shuts it. "Open page" and "Read from here" show the whole
 * document again at that page.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { UserSettings } from '../../../types';
import type { Annotation } from '../annotationModel';
import { PDF_CONTEXT, collapseSegments, markExtent, markMatches, pageBands, readPageSizes, shownCount, type Band, type CollapseSegment } from '../../../utils/collapse';
import { themeIdsOf } from '../../../utils/markThemes';
import { plural } from '../../../utils/plural';
import { isTypingTarget } from '../workspaceKeys';
import { COLLAPSE_HOTKEY, useCollapseState, type ReaderCollapseFilter } from '../../reader/useReaderCollapse';
import { CollapseBar, CollapseFold } from '../../reader/CollapseParts';
import type { PdfNavigation } from './usePdfNavigation';
import { attemptFold, startFold, type PaperFold } from '../../paperFold';
import { pagesView, stripsView, type FoldCuts } from './pdfFold';

export function usePdfCollapse(deps: {
  annotations: Annotation[];
  pageCount: number;
  currentPage: number;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** One page in view: the pages lie down one column, as the strips do. */
  single: boolean;
  nav: Pick<PdfNavigation, 'holdAt' | 'holdStill' | 'isHome' | 'landOn' | 'landOnStrip' | 'place' | 'reduceMotion'>;
}) {
  const { annotations, pageCount, currentPage, scrollRef, single } = deps;
  const { holdAt, holdStill, isHome, landOn, landOnStrip, place, reduceMotion } = deps.nav;
  const state = useCollapseState();
  const { on, setOn, filter, context, opened, setOpened } = state;

  const matching = useCallback(
    (f: ReaderCollapseFilter) =>
      annotations.filter((a) => f.type !== 'find' && markMatches({ kind: a.kind, themeIds: themeIdsOf(a), isTerminology: a.isTerminology, blackout: a.blackout }, f)),
    [annotations]
  );
  /** Pages (1-based) holding marks under a filter. */
  const pagesFor = useCallback((f: ReaderCollapseFilter) => new Set(matching(f).map((a) => a.page)), [matching]);

  /** The document collapsed, with `opened` folds open. */
  const planOf = (opened: ReadonlySet<string>) => {
    const marks = matching(filter);
    const keep = new Set(marks.map((a) => a.page - 1));
    const segments = collapseSegments(pageCount, keep, 0, opened);
    const bands = new Map<number, Band[]>();
    const extents = new Map<number, Band[]>();
    for (const a of marks) {
      const e = markExtent(a);
      if (e) (extents.get(a.page) ?? extents.set(a.page, []).get(a.page)!).push(e);
    }
    for (const s of segments) {
      if (s.kind !== 'show') continue;
      for (let i = s.from; i <= s.to; i++) {
        const page = i + 1;
        const ext = extents.get(page);
        // A page opened from a fold, or one whose marks have no shape, shows whole.
        bands.set(page, ext?.length ? pageBands(ext, PDF_CONTEXT[context] ?? PDF_CONTEXT[0]) : [{ top: 0, bottom: 1 }]);
      }
    }
    return { segments, bands, shown: shownCount(segments) };
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (on ? planOf(opened) : null), [on, matching, filter, pageCount, opened, context]);

  // ── The paper fold (paperFold.ts) ──
  const fold = useRef<PaperFold | null>(null);
  /** What it folds along, and whether to: a new filter or context fades. */
  const cuts = useRef<FoldCuts | null>(null);
  /** Where the fold in play came from, and, turning back, where it goes until it has landed there. `top` null: the page's own top. */
  const leftAt = useRef<{ page: number; top: number | null; opened: ReadonlySet<string> }>({ page: currentPage, top: 0, opened });
  const turningTo = useRef<typeof leftAt.current | null>(null);
  useEffect(() => () => fold.current?.finish(), []);
  /** Where the reader is, or, while that is still being landed on, where they are going: the scroll of the moment is no place. */
  const placeNow = () => {
    const { pending } = place.current;
    if (pending) return { page: pending.page, top: null, ...turningTo.current, opened };
    return { page: currentPage, top: scrollRef.current?.scrollTop ?? 0, opened };
  };
  /** Lays the pages as they are now over the change about to be made. Without `along`, they will fade. */
  const startFrom = (along: FoldCuts | null) => {
    fold.current?.finish();
    const root = scrollRef.current;
    if (reduceMotion || !root?.parentElement || !pageCount) return;
    cuts.current = along;
    leftAt.current = placeNow();
    const { left, top } = root.getBoundingClientRect();
    const win = { left, top, right: left + root.clientWidth, bottom: top + root.clientHeight };
    const host = root.parentElement;
    fold.current = attemptFold(null, () => startFold({ host, win, view: plan ? stripsView(root, plan) : pagesView(root, along!, single) }));
  };
  /** The change is on the page, scrolled to its place: folds to it. */
  const settle = () => {
    const root = scrollRef.current;
    const paper = fold.current;
    if (!root || !paper?.waiting) return;
    attemptFold(paper, () => paper.play(!cuts.current ? null : plan ? stripsView(root, plan) : pagesView(root, cuts.current, single)));
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  /** The page to show on going in: where the reader was, or the next marked page after it. */
  const enterAt = useRef<number | null>(null);
  const cameFrom = useRef(currentPage);
  const toggle = () => {
    const paper = fold.current;
    if (paper?.folding) {
      // Again before it is done: the paper turns round, back to the very place it left.
      const back = leftAt.current;
      leftAt.current = placeNow();
      turningTo.current = back;
      attemptFold(paper, paper.reverse);
      setOpened(back.opened);
      setOn(!on);
      if (on)
        landOn(back.page, 0, true, () => {
          turningTo.current = null;
          if (back.top !== null) holdAt(back.page, back.top);
          fold.current?.landed();
        });
      else {
        holdStill();
        enterAt.current = back.page;
      }
      return;
    }
    turningTo.current = null;
    startFrom(plan ?? planOf(new Set()));
    if (on) {
      // Out: the whole document again, at the page moved to, or where the reader came from.
      setOn(false);
      const unmoved = isHome(currentPage);
      landOn(unmoved ? cameFrom.current : currentPage, 0, unmoved, () => settleRef.current());
    } else {
      enterAt.current = cameFrom.current = currentPage;
      holdStill();
      setOn(true);
    }
    setOpened(new Set());
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  /** Lands on `enterAt`; PdfCollapsed calls it once the strips have their real sizes. */
  const land = useCallback(() => {
    const target = enterAt.current;
    const root = scrollRef.current;
    if (target == null || !root) return;
    enterAt.current = null;
    const back = turningTo.current;
    turningTo.current = null;
    if (back && back.top !== null) {
      root.scrollTop = back.top;
      landOnStrip(back.page);
      fold.current?.landed();
      return;
    }
    const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-collapse-page]'));
    const el = sections.find((s) => Number(s.dataset.collapsePage) >= target) ?? sections[sections.length - 1];
    if (el) root.scrollTop += el.getBoundingClientRect().top - root.getBoundingClientRect().top - 12;
    else root.scrollTop = 0;
    landOnStrip(el ? Number(el.dataset.collapsePage) : target);
    fold.current?.landed();
  }, [scrollRef, landOnStrip]);

  /** `atOnce`: Find is going on to a match, so nothing folds. */
  const readFrom = (page: number, atOnce = false) => {
    if (atOnce) fold.current?.finish();
    else startFrom(plan);
    setOn(false);
    setOpened(new Set());
    landOn(page, 0, false, () => settleRef.current());
  };
  const openFold = (s: Pick<CollapseSegment, 'from' | 'to'>) => {
    startFrom(plan);
    state.openFold(s);
  };
  const setFilter = (f: ReaderCollapseFilter) => {
    startFrom(null);
    state.setFilter(f);
  };
  const setContext = (n: number) => {
    startFrom(null);
    state.setContext(n);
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

  return { ...state, setFilter, setContext, openFold, toggle, readFrom, land, settle: settleRef, pagesFor, plan, pageCount };
}

export type PdfCollapse = ReturnType<typeof usePdfCollapse>;

const NO_SIZES = new Map<number, { w: number; h: number }>();

/**
 * Each page's size at the current zoom, read from pdf.js as pages come into the plan. `ready` once
 * every page in the plan has been asked, even if some failed (those keep placeholder strips).
 */
function usePageSizes(pdf: PDFDocumentProxy, scale: number, pages: number[]) {
  const [read, setRead] = useState<{ pdf: PDFDocumentProxy | null; for: string; sizes: Map<number, { w: number; h: number }> }>({
    pdf: null,
    for: '',
    sizes: new Map()
  });
  const key = `${scale}|${pages.join(',')}`;
  useEffect(() => {
    let cancelled = false;
    void readPageSizes(pdf, scale, pages).then((sizes) => {
      if (!cancelled) setRead({ pdf, for: key, sizes });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, key]);
  // Another document's sizes are never shown or counted as ready, even at the same zoom and pages.
  const same = read.pdf === pdf;
  return { sizes: same ? read.sizes : NO_SIZES, ready: same && read.for === key };
}

export const PdfCollapsed: React.FC<{
  collapse: PdfCollapse;
  pdf: PDFDocumentProxy;
  scale: number;
  renderPage: (page: number) => React.ReactNode;
  settings: UserSettings;
}> = ({ collapse, pdf, scale, renderPage, settings }) => {
  const { plan, filter, context, pageCount } = collapse;
  const pages = useMemo(() => (plan ? [...plan.bands.keys()] : []), [plan]);
  const { sizes, ready: sized } = usePageSizes(pdf, scale, pages);
  // Strips are measured before landing: placeholders above the target would push it away after.
  const { land, settle } = collapse;
  useLayoutEffect(() => {
    if (!sized) return;
    land();
    settle.current();
  }, [sized, land, settle, plan]);
  if (!plan) return null;

  const band = (page: number, b: Band, i: number) => {
    const size = sizes.get(page);
    if (!size) return <div key={i} className="pdf-band pdf-band-loading" style={{ height: 120 }} />;
    return (
      <div key={i} className="pdf-band" data-band-top={b.top} data-band-bottom={b.bottom} style={{ width: size.w, height: Math.max(24, (b.bottom - b.top) * size.h) }}>
        <div style={{ marginTop: -b.top * size.h }}>{renderPage(page)}</div>
      </div>
    );
  };

  const section = (page: number) => {
    const bands = plan.bands.get(page) ?? [];
    return (
      <section key={page} data-collapse-page={page} className="flex flex-col items-center gap-1.5" aria-label={`Page ${page}`}>
        <div className="on-room flex items-center gap-3 self-stretch max-w-full mx-auto" style={{ width: sizes.get(page)?.w }}>
          <span className="caps caps-sm text-gold">Page {page}</span>
          <button type="button" onClick={() => collapse.readFrom(page)} className="collapse-fold-read ml-auto" title="Show the whole document, at this page">
            Open page
          </button>
        </div>
        {bands.map((b, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="pdf-band-gap" aria-hidden />}
            {band(page, b, i)}
          </React.Fragment>
        ))}
      </section>
    );
  };

  return (
    <div className="space-y-5 max-w-full">
      <div className="on-room mx-auto" style={{ maxWidth: 760 }}>
        <CollapseBar
          filter={filter}
          context={context}
          summary={`${plural(plan.shown, 'page')} of ${pageCount} shown, as strips around the marks`}
          countFor={(f) => collapse.pagesFor(f).size}
          contextText={(n) => ['about a line around each mark', 'a few lines around each mark', 'a paragraph around each mark', 'more of the page around each mark'][n] ?? ''}
          onFilter={collapse.setFilter}
          onContext={collapse.setContext}
          onExit={collapse.toggle}
          themes={settings.activeThemes}
          terminologyColor={settings.terminologyColor}
        />
      </div>
      {plan.segments.map((s: CollapseSegment) =>
        s.kind === 'show' ? (
          <React.Fragment key={`show-${s.from}`}>{Array.from({ length: s.to - s.from + 1 }, (_, i) => section(s.from + i + 1))}</React.Fragment>
        ) : (
          <div key={`fold-${s.from}-${s.to}`} className="on-room mx-auto" style={{ maxWidth: 760 }}>
            <CollapseFold from={s.from} to={s.to} total={pageCount} unit="page" onOpen={() => collapse.openFold(s)} onReadFrom={() => collapse.readFrom(s.from + 1)} />
          </div>
        )
      )}
    </div>
  );
};
