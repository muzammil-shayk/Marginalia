/**
 * The reader's exports, Find in document, copy quote and linked marks, the marks archive, the excerpt
 * board's items, and arriving from a motif trace (moved verbatim from ReaderScreen).
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { paragraphHits } from '../../utils/motifTrace';
import { paintHighlight, rangeFor, readPieces } from '../findHighlight';
import { copyText, excerpt, useMarksArchive } from '../MarksArchive';
import { useDocumentFind } from '../FindBar';
import type { MarkLinks } from '../pdf/MarkProperties';
import { formatQuoteRef, markLocation } from '../../utils/quoteRef';
import { linkMarks, linkedIds, unlinkMarks } from '../../utils/markLinks';
import { ReaderJump, UserSettings } from '../../types';
import { ParagraphRange } from '../../utils/textFormatting';
import type { PlainTextAnnotations } from '../../hooks/usePlainTextAnnotations';
import {
  exportToPDF,
  generateMarkdown,
  generatePlainText,
  downloadTextFile,
  getFilteredAnnotations,
  textMarksForExport,
  ExportOptions
} from '../../utils/exportAnnotations';
import { PARA_TEXT_ID_PREFIX, isReactionKind } from './readerParts';
import type { ReaderDoc, ReaderPanels, ReaderRefs } from './readerState';
import type { ReaderMarkViews } from './useReaderMarkViews';
import type { ReaderMarkUi } from './useReaderMarkUi';
import type { ReaderLayout } from './useReaderLayout';

export interface UseReaderExtrasDeps {
  settings: UserSettings;
  isDark: boolean;
  reduceMotion: boolean | null;
  jump: ReaderJump | undefined;
  onAddThemes: ((themes: UserSettings["activeThemes"]) => void) | undefined;
  annotations: PlainTextAnnotations;
  doc: Pick<ReaderDoc, 'content' | 'displayAuthor' | 'displayTitle' | 'docId' | 'paragraphs'>;
  views: Pick<ReaderMarkViews, 'colorOf' | 'editorOpen' | 'heads' | 'markById' | 'viewById' | 'views'>;
  panels: Pick<ReaderPanels, 'activeControlTab' | 'bottomInset' | 'selectedThemeFilter' | 'setActiveParagraphIndex'>;
  refs: Pick<ReaderRefs, 'controlBarRef' | 'spreadHandle' | 'textRef'>;
  markUi: Pick<ReaderMarkUi, 'openMark' | 'scrollToMark'>;
  layout: Pick<ReaderLayout, 'measured' | 'spreadOn'>;
}

export function useReaderExtras(deps: UseReaderExtrasDeps) {
  const { settings, isDark, reduceMotion, jump, onAddThemes, annotations } = deps;
  const { marks, select } = annotations;
  const { content, displayAuthor, displayTitle, docId, paragraphs } = deps.doc;
  const { colorOf, editorOpen, heads, markById, viewById, views } = deps.views;
  const { activeControlTab, bottomInset, selectedThemeFilter, setActiveParagraphIndex } = deps.panels;
  const { controlBarRef, spreadHandle, textRef } = deps.refs;
  const { openMark, scrollToMark } = deps.markUi;
  const { measured, spreadOn } = deps.layout;

  // What the export tab writes: every mark (highlights included), one entry per mark.
  const exportEntries = useMemo(() => textMarksForExport(marks, paragraphs), [marks, paragraphs]);
  const exportable = getFilteredAnnotations(exportEntries, selectedThemeFilter);
  const runExport = (format: ExportOptions['format']) => {
    const opts: ExportOptions = {
      bookTitle: displayTitle,
      bookAuthor: displayAuthor,
      themeFilter: selectedThemeFilter,
      themes: settings.activeThemes,
      format,
      includeQuotes: true
    };
    if (format === 'pdf') void exportToPDF(exportable, opts);
    else if (format === 'markdown') downloadTextFile(generateMarkdown(exportable, opts), `${displayTitle}-annotations.md`, 'text/markdown');
    else downloadTextFile(generatePlainText(exportable, opts), `${displayTitle}-annotations.txt`, 'text/plain');
  };

  // ── Find in document (Cmd+F) ──
  const paraEl = (i: number) => document.getElementById(`${PARA_TEXT_ID_PREFIX}${i}`);
  const find = useDocumentFind({
    enabled: activeControlTab === 'notes' && !editorOpen && paragraphs.length > 0,
    units: paragraphs,
    unitElement: paraEl,
    root: () => textRef.current,
    startUnit: () => {
      // The first paragraph whose foot is below the control bar (binary search: they run down the page).
      const top = controlBarRef.current?.getBoundingClientRect().bottom ?? 0;
      let lo = 0;
      let hi = paragraphs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        const r = paraEl(mid)?.getBoundingClientRect();
        if (r && r.bottom < top) lo = mid + 1;
        else hi = mid;
      }
      return spreadOn ? 0 : lo;
    },
    reveal: (i, range) => {
      const el = paraEl(i);
      if (!el) return;
      if (spreadHandle.current) return void spreadHandle.current.showElement(range ?? el);
      const box = (range ?? el).getBoundingClientRect();
      const top = (controlBarRef.current?.getBoundingClientRect().bottom ?? 0) + 24;
      const bottom = window.innerHeight - bottomInset - 48;
      if (box.top >= top && box.bottom <= bottom) return;
      window.scrollBy({ top: box.top - (top + bottom) / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  });

  // ── Copy quote and linked marks ──
  const cite = (quote: string, anchor: { paragraphIndex: number; start: number; end: number }) =>
    formatQuoteRef(quote, displayTitle, markLocation({ id: '', anchor }, { paragraphs, layout: content?.layout }));
  const copyQuoteOf = (id: string, quote: string) => {
    const m = markById.get(id);
    return copyText(m ? cite(quote, m.anchor) : formatQuoteRef(quote, displayTitle, null));
  };
  const copySelectionQuote = (ranges: ParagraphRange[]) => {
    const quote = ranges.map((r) => (paragraphs[r.paraIdx] ?? '').slice(r.start, r.end)).join('\n');
    const first = ranges[0];
    return copyText(cite(quote, { paragraphIndex: first.paraIdx, start: first.start, end: first.end }));
  };
  const linkOption = (v: (typeof views)[number]) => ({
    id: v.id,
    label: excerpt(v.quote || v.text || 'Mark'),
    where: `para. ${v.page}`
  });
  const markLinksFor = (id: string): MarkLinks => {
    const linked = new Set(linkedIds(marks, id));
    return {
      linked: views.filter((v) => linked.has(v.id)).map(linkOption),
      candidates: views.filter((v) => v.id !== id).map(linkOption),
      onLink: (other) => annotations.commit((prev) => linkMarks(prev, id, other)),
      onUnlink: (other) => annotations.commit((prev) => unlinkMarks(prev, id, other)),
      onJump: (other) => {
        select([other]);
        scrollToMark(other);
      }
    };
  };

  // Every mark, for keeping: full Markdown/JSON, the commonplace book, import and restore.
  const archive = useMarksArchive({
    docId,
    doc: { id: docId, title: displayTitle, layout: content?.layout, paragraphs },
    entries: annotations.entries,
    themes: settings.activeThemes,
    saver: annotations.saver,
    loaded: annotations.isLoaded,
    reset: annotations.reset,
    onAddThemes: (t) => onAddThemes?.(t),
    isDark,
    teacher: settings.name
  });

  // ── Excerpt board ──
  const boardItems = useMemo(
    () =>
      heads
        .filter((m) => !isReactionKind(m.kind))
        .map((m) => ({ mark: m, quote: viewById.get(m.id)?.quote ?? '', color: colorOf(m) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heads, viewById, settings.terminologyColor]
  );

  // ── Arriving from a motif trace: show the passage and paint the traced words ──
  const [activeJump, setActiveJump] = useState<ReaderJump | null>(jump && !jump.markId ? jump : null);
  // From a tab on the shelf's desk: the mark itself, once the text is in and one page or two is settled.
  const openedMark = useRef(false);
  useEffect(() => {
    if (openedMark.current || !jump?.markId || !measured || paragraphs.length === 0 || !viewById.has(jump.markId)) return;
    openedMark.current = true;
    openMark({ id: jump.markId });
  }, [jump, measured, paragraphs, viewById, openMark]);
  const jumpDone = useRef(false);
  useEffect(() => {
    if (!activeJump || paragraphs.length === 0 || activeControlTab !== 'notes') {
      paintHighlight('motif-hit', []);
      return;
    }
    const paint = () => {
      const ranges: Range[] = [];
      paragraphs.forEach((text, i) => {
        const hits = paragraphHits(text, activeJump.terms ?? []);
        if (!hits.length) return;
        const el = document.getElementById(`${PARA_TEXT_ID_PREFIX}${i}`);
        if (!el) return;
        const pieces = readPieces(el);
        for (const h of hits) {
          const r = rangeFor(pieces, h.start, h.end);
          if (r) ranges.push(r);
        }
      });
      paintHighlight('motif-hit', ranges);
    };
    const t = window.setTimeout(() => {
      paint();
      if (jumpDone.current) return;
      jumpDone.current = true;
      const el = document.getElementById(`reader-para-${activeJump.paragraphIndex}`);
      if (!el) return;
      if (spreadHandle.current) spreadHandle.current.showElement(el);
      else el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      setActiveParagraphIndex(activeJump.paragraphIndex);
    }, 350);
    return () => {
      window.clearTimeout(t);
      paintHighlight('motif-hit', []);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJump, paragraphs, activeControlTab, marks, spreadOn]);

  return { activeJump, archive, boardItems, copyQuoteOf, copySelectionQuote, exportEntries, exportable, find, markLinksFor, runExport, setActiveJump };
}

export type ReaderExtras = ReturnType<typeof useReaderExtras>;
