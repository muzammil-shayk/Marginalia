/**
 * Scrolling to a mark, the annotated-PDF export, Find in document, linked marks and the marks
 * archive (moved verbatim from PdfWorkspace).
 */

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { useDocumentFind } from '../../FindBar';
import { UserSettings } from '../../../types';
import { Annotation, annotationBounds, asPdfMarks } from '../annotationModel';
import { blackoutsByPage, WORDS_HIDDEN } from '../export/redaction';
import { excerpt, useMarksArchive } from '../../MarksArchive';
import type { LinkOption, MarkLinks } from '../MarkProperties';
import { linkMarks, linkedIds, unlinkMarks } from '../../../utils/markLinks';
import { isAreaHighlight } from '../../../utils/areaMark';
import type { DebouncedSaver } from '../../../hooks/debouncedSaver';
import type { WorkspaceMarks, WorkspaceSelection, WorkspaceStatus, WorkspaceView } from './workspaceState';
import type { PdfNavigation } from './usePdfNavigation';
import { ocrStore } from '../ocr/usePageOcr';
import { ocrPageText } from '../../../utils/ocrWords';
import { pageSearchText, unreadScanPages } from '../ocrView';
import { hasReadableText } from '../textMarking';
import { hiddenRanges, maskRanges, ocrGlyphs, pageGlyphs, type TextRange } from '../hiddenText';
import { pageElementAt } from './pageElement';
import type { PdfCollapse } from './PdfCollapsed';

export interface UseWorkspaceExtrasDeps {
  docId: string;
  documentTitle: string;
  isDark: boolean;
  onAddThemes: ((themes: UserSettings["activeThemes"]) => void) | undefined;
  saver: DebouncedSaver<Annotation[]>;
  settings: UserSettings;
  marks: Pick<WorkspaceMarks, 'annotations' | 'shown' | 'resetAnnotations' | 'setAnnotations'>;
  selection: Pick<WorkspaceSelection, 'editingId' | 'setHoveredId' | 'setSelectedId'>;
  view: Pick<WorkspaceView, 'setShowNotes' | 'currentPage' | 'pdf' | 'scrollRef' | 'viewMode'>;
  status: Pick<WorkspaceStatus, 'fileUrl' | 'isLoaded' | 'setFailure' | 'setIsExporting'>;
  nav: Pick<PdfNavigation, 'turnOf' | 'goToPage' | 'handleViewModeChange' | 'landOn' | 'pageRef' | 'reduceMotion' | 'scrollAnimation' | 'yieldLanding'>;
  collapse: Pick<PdfCollapse, 'on' | 'readFrom'>;
}

export function useWorkspaceExtras(deps: UseWorkspaceExtrasDeps) {
  const { docId, documentTitle, isDark, onAddThemes, saver, settings } = deps;
  const { annotations, shown, resetAnnotations, setAnnotations } = deps.marks;
  const { editingId, setHoveredId, setSelectedId } = deps.selection;
  const { currentPage, pdf, scrollRef, setShowNotes, viewMode } = deps.view;
  const { fileUrl, isLoaded, setFailure, setIsExporting } = deps.status;
  const { turnOf, goToPage, handleViewModeChange, landOn, pageRef, reduceMotion, scrollAnimation, yieldLanding } = deps.nav;
  const { collapse } = deps;

  /**
   * Brings a mark into view, reporting whether it could.
   *
   * Animated by hand rather than with `scrollTo({ behavior: 'smooth' })`, because the target
   * moves while the scroll runs: pages above are still settling to their real heights, which at
   * high zoom in a long book is centimetres of drift. The browser's smooth scroll commits to the
   * distance it was given and lands short, so this used to fire two corrective jumps after it —
   * a glide, then a stutter, then another. Recomputing the destination every frame absorbs that
   * drift continuously instead, and the mark simply arrives.
   *
   * Cubic ease-out over 380ms: fast at the start, where the eye is watching, settling at the end.
   * A jump already on screen is left alone — re-centring something the reader can already see is
   * movement for its own sake — and `prefers-reduced-motion` gets the destination with no travel.
   *
   * The boolean matters for the instance navigator, which jumps to the first match the moment the
   * document loads, when the page elements may not exist yet. Returning false rather than failing
   * silently is what lets the caller try again on the next frame.
   */
  const scrollToAnnotation = useCallback((a: Annotation): boolean => {
    // Asked for by name (the marks panel, a tab, a link): hidden notes come back.
    if (a.kind === 'note') setShowNotes(true);
    // In the book, a mark on another pair turns there first; the caller retries once it is drawn.
    const turn = turnOf();
    if (turn && Math.floor((a.page - 1) / 2) !== Math.floor((pageRef.current - 1) / 2)) {
      turn(a.page, true);
      return false;
    }
    const container = scrollRef.current;
    const bounds = annotationBounds(a);
    const pageEl = pageElementAt(container, a.page, bounds ? bounds.y + bounds.h / 2 : 0);
    // A page that has not been measured yet still has a height — `PdfPage` gives it a 60vh
    // placeholder — so "it rendered" is not the same as "it is the right size". Jumping against a
    // placeholder lands near the mark rather than on it, and the caller's retry never fired
    // because this reported success.
    if (!container || !pageEl || pageEl.dataset.pageSized !== 'true') return false;

    // Measured on screen: `offsetTop` counts from a grid cell or a strip, not the scroll container.
    const pageTop = () => pageEl.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    const destination = () => {
      const raw = bounds
        ? pageTop() + bounds.y * pageEl.offsetHeight - container.clientHeight / 3
        : pageTop();
      return Math.max(0, Math.min(raw, container.scrollHeight - container.clientHeight));
    };

    // A jump replaces whatever is in flight — including on the paths that return early below,
    // or a half-finished glide would carry on to the previous mark after arriving at this one.
    if (scrollAnimation.current !== null) {
      cancelAnimationFrame(scrollAnimation.current);
      scrollAnimation.current = null;
    }

    yieldLanding();

    // Already comfortably in view: leave it where it is.
    if (bounds) {
      const markTop = pageTop() + bounds.y * pageEl.offsetHeight - container.scrollTop;
      const markBottom = markTop + bounds.h * pageEl.offsetHeight;
      const margin = container.clientHeight * 0.12;
      if (markTop > margin && markBottom < container.clientHeight - margin) return true;
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      container.scrollTop = destination();
      return true;
    }

    const from = container.scrollTop;
    const startedAt = performance.now();
    const DURATION_MS = 380;
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / DURATION_MS);
      container.scrollTop = from + (destination() - from) * easeOut(t);
      scrollAnimation.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    scrollAnimation.current = requestAnimationFrame(step);
    return true;
  }, []);

  /** A tab's mark: shown at reading size, brought into view, and lit for a moment with its tab. */
  const opening = useRef(0);
  useEffect(() => () => window.clearTimeout(opening.current), []);
  const openMark = useCallback(
    (a: Annotation) => {
      window.clearTimeout(opening.current);
      setHoveredId(a.id);
      if (viewMode === 'grid4' || viewMode === 'grid6') {
        if (a.kind === 'note') setShowNotes(true);
        handleViewModeChange('single', true);
        landOn(a.page, Math.max(0, (annotationBounds(a)?.y ?? 0) - 0.15));
      } else {
        // Again until the page has turned, or has its size.
        let tries = 0;
        const go = () => {
          if (!scrollToAnnotation(a) && ++tries < 40) opening.current = window.setTimeout(go, 60);
          else opening.current = window.setTimeout(() => setHoveredId((now) => (now === a.id ? null : now)), 1800);
        };
        return go();
      }
      opening.current = window.setTimeout(() => setHoveredId((now) => (now === a.id ? null : now)), 2400);
    },
    [viewMode, handleViewModeChange, landOn, scrollToAnnotation, setHoveredId]
  );

  // A workspace torn down mid-jump must not leave a frame callback writing to a dead node.
  useEffect(
    () => () => {
      if (scrollAnimation.current !== null) cancelAnimationFrame(scrollAnimation.current);
    },
    []
  );

  /**
   * Pages with words blacked out: asked first whether to remove the hidden text too (a true
   * redaction) or keep it underneath, said plainly (BlackoutExportDialog).
   */
  const blackouts = useMemo(() => blackoutsByPage(annotations), [annotations]);
  const blackoutPages = blackouts.size;
  const [askRedact, setAskRedact] = useState(false);
  const handleExport = useCallback(async () => {
    if (blackoutPages) setAskRedact(true);
    else await exportPdf(false);
    // `exportPdf` is declared below (naming it here would read it before it exists), so its own inputs are listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blackoutPages, fileUrl, annotations, documentTitle, settings.terminologyColor, settings.activeThemes]);

  const exportPdf = useCallback(async (redact: boolean) => {
    setAskRedact(false);
    setIsExporting(true);
    try {
      const safe = (documentTitle || 'document').replace(/[^a-z0-9]+/gi, '_').slice(0, 60);
      const name = `${safe}_${redact ? 'redacted' : 'annotated'}.pdf`;
      // Loaded on first export: pdf-lib and fontkit stay out of the start-up bundle.
      const { exportAnnotatedPdf, downloadBlob } = await import('../exportAnnotatedPdf');
      const blob = await exportAnnotatedPdf(fileUrl, annotations, name, settings.terminologyColor, settings.activeThemes, { redact });
      downloadBlob(blob, name);
    } catch (err) {
      console.error('PDF export failed:', err);
      setFailure(
        'Could not build the annotated PDF. The source file may have changed on disk since this document was opened. Press Export PDF again to retry.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [fileUrl, annotations, documentTitle, settings.terminologyColor, settings.activeThemes]);

  // ── Find in document (Cmd+F) ──
  /** Each page's text-layer string, read from pdf.js the first time find opens on this file. */
  const [pageTexts, setPageTexts] = useState<string[] | null>(null);
  /** The same, as pdf.js has them (no OCR words): which pages are pictures Find cannot search yet. */
  const [rawTexts, setRawTexts] = useState<string[] | null>(null);
  useEffect(() => {
    setPageTexts(null);
    setRawTexts(null);
  }, [pdf]);
  /** Where each blacked-out page hides words of its own text; null while that is being worked out. */
  const [hiddenOn, setHiddenOn] = useState<{ blackouts: typeof blackouts; pages: Map<number, { ranges: TextRange[]; aspect: number }> } | null>(null);
  const searching = pageTexts !== null;
  useEffect(() => {
    if (!searching || !pdf || !blackouts.size) return;
    let cancelled = false;
    void Promise.all(
      [...blackouts].map(async ([n, marks]) => {
        try {
          const page = await pdf.getPage(n);
          const view = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const aspect = view.width / view.height;
          return [n, { ranges: hiddenRanges(pageGlyphs(content.items, content.styles, view), marks, aspect), aspect }] as const;
        } catch {
          return [n, { ranges: [[0, Infinity]] as TextRange[], aspect: 1 }] as const;
        }
      })
    ).then((pages) => {
      if (!cancelled) setHiddenOn({ blackouts, pages: new Map(pages) });
    });
    return () => {
      cancelled = true;
    };
  }, [searching, pdf, blackouts]);
  /** What Find searches: every page without the words under its black-outs. */
  const findTexts = useMemo(() => {
    if (!pageTexts || !rawTexts || !blackouts.size) return pageTexts;
    if (hiddenOn?.blackouts !== blackouts) return null;
    return pageTexts.map((text, i) => {
      const page = hiddenOn.pages.get(i + 1);
      if (!page) return text;
      const own = hasReadableText(rawTexts[i]);
      return maskRanges(text, own ? page.ranges : hiddenRanges(ocrGlyphs(ocrStore.page(docId, i + 1).words), blackouts.get(i + 1)!, page.aspect));
    });
  }, [pageTexts, rawTexts, blackouts, hiddenOn, docId]);
  const pageTextLayer = (i: number) =>
    scrollRef.current?.querySelector(`[data-page-number="${i + 1}"] .marginalia-text-layer`) ?? null;
  // A page can be drawn more than once: the book's hidden neighbours, strips when collapsed.
  const pageTextLayers = (i: number) =>
    Array.from(scrollRef.current?.querySelectorAll(`[data-page-number="${i + 1}"] .marginalia-text-layer`) ?? []);
  /** A hit the reader can see: not on a hidden book page, and inside its strip when collapsed. */
  const hitShown = (range: Range) => {
    const el = range.startContainer.parentElement;
    if (!el || el.closest('[data-offstage]')) return false;
    const band = el.closest('.pdf-band');
    if (!band) return true;
    const r = range.getBoundingClientRect();
    const b = band.getBoundingClientRect();
    return r.top >= b.top && r.bottom <= b.bottom;
  };
  const find = useDocumentFind({
    enabled: Boolean(pdf) && !editingId,
    units: findTexts,
    unitElement: pageTextLayer,
    unitElements: pageTextLayers,
    shown: hitShown,
    root: () => scrollRef.current,
    startUnit: () => currentPage - 1,
    reveal: (i, range) => {
      const box = scrollRef.current?.getBoundingClientRect();
      // Not in sight: collapsed to marks, the document opens at that page; otherwise go (or turn) there.
      if (!range && collapse.on) return collapse.readFrom(i + 1, true);
      if (!range || !box) return goToPage(i + 1);
      yieldLanding();
      const r = range.getBoundingClientRect();
      if (r.top >= box.top + 24 && r.bottom <= box.bottom - 72 && r.left >= box.left && r.right <= box.right) return;
      scrollRef.current!.scrollBy({
        top: r.top - (box.top + box.bottom) / 2,
        left: r.right > box.right || r.left < box.left ? r.left - (box.left + box.right) / 2 : 0,
        behavior: reduceMotion ? 'auto' : 'smooth'
      });
    }
  });
  useEffect(() => {
    if (!find.open || pageTexts || !pdf) return;
    let cancelled = false;
    void Promise.all(
      Array.from({ length: pdf.numPages }, (_, i) =>
        pdf
          .getPage(i + 1)
          .then((page) => page.getTextContent())
          // A line end is a space, as the text layer's <br> is read back (findHighlight.ts).
          .then((tc) => tc.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? ' ' : '') : '')).join(''))
          .catch(() => '')
      )
    ).then((texts) => {
      if (cancelled) return;
      setRawTexts(texts);
      setPageTexts(withOcrText(texts));
    });
    return () => {
      cancelled = true;
    };
  }, [find.open, pageTexts, pdf]);
  /** A scanned page has no text of its own; once read by OCR, its OCR words are what Find searches. */
  const withOcrText = useCallback(
    (texts: string[]) => texts.map((t, i) => pageSearchText(t, () => ocrPageText(ocrStore.page(docId, i + 1).words))),
    [docId]
  );
  // A page read while Find is open joins the search.
  useEffect(() => {
    if (!find.open || !pageTexts) return;
    return ocrStore.subscribe(() =>
      setPageTexts((prev) => {
        if (!prev) return prev;
        const next = withOcrText(prev);
        return next.some((t, i) => t !== prev[i]) ? next : prev;
      })
    );
  }, [find.open, pageTexts, withOcrText]);

  const unreadScans = useSyncExternalStore(ocrStore.subscribe, () =>
    rawTexts ? unreadScanPages(rawTexts, (n) => ocrStore.page(docId, n).status === 'done' || ocrStore.refused(docId, n)) : 0
  );

  // ── Linked marks ──
  const linkOption = (a: Annotation): LinkOption => ({
    id: a.id,
    label: excerpt(a.quote || a.text || (a.wordsHidden && WORDS_HIDDEN) || (isAreaHighlight(a) ? 'Area highlight' : a.kind)),
    where: `p. ${a.page}`
  });
  const markLinksFor = (id: string): MarkLinks => {
    const linked = new Set(linkedIds(annotations, id));
    const ordered = [...shown].sort((x, y) => x.page - y.page);
    return {
      linked: ordered.filter((a) => linked.has(a.id)).map(linkOption),
      candidates: ordered.filter((a) => a.id !== id).map(linkOption),
      onLink: (other) => setAnnotations((prev) => linkMarks(prev, id, other)),
      onUnlink: (other) => setAnnotations((prev) => unlinkMarks(prev, id, other)),
      onJump: (other) => {
        const target = annotations.find((a) => a.id === other);
        if (!target) return;
        setSelectedId(other);
        scrollToAnnotation(target);
      }
    };
  };

  // ── Marks archive (Markdown/JSON, commonplace book, import, restore) ──
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  const archive = useMarksArchive({
    docId,
    doc: { id: docId, title: documentTitle || 'document', format: 'PDF' },
    entries: () => annotationsRef.current,
    themes: settings.activeThemes,
    saver,
    loaded: isLoaded,
    reset: (entries) => resetAnnotations(asPdfMarks(entries)),
    onAddThemes: (t) => onAddThemes?.(t),
    isDark,
    teacher: settings.name
  });

  return { askRedact, setAskRedact, exportPdf, blackoutPages, archive, find, unreadScans, handleExport, markLinksFor, openMark, scrollToAnnotation };
}

export type WorkspaceExtras = ReturnType<typeof useWorkspaceExtras>;
