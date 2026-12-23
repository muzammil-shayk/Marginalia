/**
 * My Margins Tracker: every mark in the library by theme. The chosen theme's books and their marks are
 * the main column, with the themes listed beside it. The counts come with the library list; the marks
 * themselves are read from disk only for the books on show.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, MotifPath } from './icons';
import { AnnotationFocus, ReaderJump, Screen, TransitionType, UserSettings } from '../types';
import type { Library } from '../hooks/useLibrary';
import { isAnnotatableFormat } from '../utils/annotatableFormats';
import { fetchAnnotations, type Annotation, type StoredDocumentMeta } from '../utils/documentStorage';
import { withoutHiddenWords } from '../utils/marksExport';
import { hasTheme } from '../utils/markThemes';
import { plural } from '../utils/plural';
import { groupHeads, migrateTextEntries, sortTextMarks, type TextMark } from '../utils/textMarks';
import { ThemeFlag } from './ui/ThemeFlag';

/** How many books show their marks at once; the rest wait for a click, so a big library stays quick. */
const OPEN_BOOKS = 4;
/** Marks shown per book before "Show all". */
const FIRST_MARKS = 12;

interface TrackerScreenProps {
  library: Library;
  settings: UserSettings;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  onOpenDocument: (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => void;
  /** Opens the motif tracer (across every document). */
  onOpenMotifTracer: () => void;
}

export const TrackerScreen: React.FC<TrackerScreenProps> = ({ library, settings, onNavigate, onOpenDocument, onOpenMotifTracer }) => {
  const { docs, status } = library;
  const themes = settings.activeThemes;
  /** A theme's id, or null for terminology, which is a flag on a mark rather than a theme. */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  const marksIn = (d: StoredDocumentMeta, themeId: string | null) => (themeId === null ? d.terminologyCount : d.themeCounts?.[themeId]) || 0;
  const total = (themeId: string | null) => docs.reduce((sum, d) => sum + marksIn(d, themeId), 0);

  // Until the reader chooses: the first theme that has marks.
  const theme = themes.find((t) => t.id === picked) ?? themes.find((t) => total(t.id) > 0) ?? themes[0];
  const chosen = picked === null ? null : theme.id;
  const books = docs.filter((d) => marksIn(d, chosen) > 0);
  const marks = total(chosen);
  const focus: AnnotationFocus =
    chosen === null
      ? { kind: 'terminology', label: 'Terminology', color: settings.terminologyColor }
      : { kind: 'theme', themeId: theme.id, label: theme.name, color: theme.color };

  const goToThemeSettings = () => {
    onNavigate('settings', 'push');
    window.setTimeout(() => {
      document.getElementById('settings-active-themes-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 350);
  };
  const pick = (id: string | null, name: string, flag: React.ReactNode) => (
    <button key={id ?? 'term'} type="button" className="tracker-pick" title={name} aria-current={chosen === id} onClick={() => setPicked(id)}>
      {flag}
      <span>{name}</span>
      <span>{total(id).toLocaleString()}</span>
    </button>
  );

  return (
    <main className="screen" tabIndex={-1}>
      <div className="page-col">
        <header className="app-drag page-head">
          <h1 className="title-hand">My Margins Tracker</h1>
          <button type="button" className="btn" title="Follow an image or idea across every document" onClick={onOpenMotifTracer}>
            <MotifPath />
            Trace a motif
          </button>
        </header>

        {status === 'error' ? (
          <div className="none" role="alert">
            <p>Your library could not be read. Your documents are still on this computer.</p>
            <button type="button" className="btn" onClick={() => void library.refresh()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="tracker">
            <section aria-labelledby="tracker-theme">
              <h2 id="tracker-theme" className="title-hand">
                {chosen === null ? 'Terminologies' : theme.name}
              </h2>
              <p className="sec-count">
                {marks > 0
                  ? `${plural(marks, 'mark')} in ${plural(books.length, 'book')}`
                  : status === 'loading'
                    ? ''
                    : chosen === null
                      ? 'No terms yet. Select a word in any book and tag it as Terminology.'
                      : 'No marks under this theme yet.'}
              </p>
              {books.map((d, i) => (
                <BookMarks
                  key={`${chosen}:${d.id}`}
                  doc={d}
                  themeId={chosen}
                  count={marksIn(d, chosen)}
                  startOpen={i < OPEN_BOOKS}
                  onStep={() => onOpenDocument(d, focus)}
                  // Not both: stepping through a theme goes to its first mark on opening, and would win over the place.
                  onOpenMark={(place) => (place ? onOpenDocument(d, undefined, { paragraphIndex: place - 1 }) : onOpenDocument(d, focus))}
                />
              ))}
            </section>

            <nav className="tracker-list" aria-label="Themes">
              {themes.map((t, i) => pick(t.id, t.name, <ThemeFlag color={t.color} cut={i} />))}
              <hr />
              {pick(null, 'Terminologies', <ThemeFlag color={settings.terminologyColor} cut="term" />)}
              <button type="button" className="btn small mt-3 ml-2.5" onClick={goToThemeSettings}>
                Edit themes
              </button>
            </nav>
          </div>
        )}
      </div>
    </main>
  );
};

/** One book's marks under the chosen theme. */
const BookMarks: React.FC<{
  doc: StoredDocumentMeta;
  themeId: string | null;
  count: number;
  startOpen: boolean;
  onStep: () => void;
  /** The mark's page (a PDF) or paragraph (a text), from 1; without one, the theme's first mark. */
  onOpenMark: (place?: number) => void;
}> = ({ doc, themeId, count, startOpen, onStep, onOpenMark }) => {
  const [open, setOpen] = useState(startOpen);
  const [all, setAll] = useState(false);
  const [marks, setMarks] = useState<Annotation[] | null>(null);
  const [failed, setFailed] = useState(false);

  // "Show all" removes itself: the first of the rows it brought takes the focus it had.
  const firstMore = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (all) firstMore.current?.focus();
  }, [all]);

  useEffect(() => {
    if (!open || marks) return;
    let cancelled = false;
    void fetchAnnotations(doc.id).then((stored) => {
      if (cancelled) return;
      setFailed(!stored);
      if (!stored) return;
      const keep = (a: { isTerminology?: unknown; themeId?: unknown; themeIds?: unknown; id: string }) =>
        themeId === null ? a.isTerminology === true : hasTheme(a, themeId);
      // Text documents store a mark across several paragraphs as one range per paragraph; the count
      // is per mark, so the rows are too (one per group, in reading order).
      const { marks: text, others } = migrateTextEntries(withoutHiddenWords(stored.annotations));
      const paged = others.filter(keep).sort((a, b) => (Number(a.page) || 0) - (Number(b.page) || 0));
      setMarks([...paged, ...textRows(text.filter(keep))]);
    });
    return () => {
      cancelled = true;
    };
  }, [open, marks, doc.id, themeId]);

  const toggle = open ? `Hide marks in ${doc.title}` : `Show marks in ${doc.title}`;
  return (
    <div className="tracker-book">
      <div className="tracker-book-head">
        <h3 title={doc.title}>{doc.title}</h3>
        <span>{count.toLocaleString()}</span>
        <button type="button" className="icon-btn small -ml-2" aria-expanded={open} aria-label={toggle} title={toggle} onClick={() => setOpen((o) => !o)}>
          <ChevronRight />
        </button>
        <button type="button" className="btn plain small ml-auto" aria-label={`Step through the marks in ${doc.title}`} onClick={onStep}>
          Step through
        </button>
      </div>
      {open &&
        (failed ? (
          <p className="hint pt-2">These marks could not be read.</p>
        ) : !marks ? (
          <p className="hint shelf-wait pt-2">Reading…</p>
        ) : marks.length === 0 ? (
          <p className="hint pt-2">Nothing filed here any more.</p>
        ) : (
          <>
            {marks.slice(0, all ? undefined : FIRST_MARKS).map((a, i) => (
              <button ref={i === FIRST_MARKS ? firstMore : undefined} key={String(a.id)} type="button" className="mark-row" onClick={() => onOpenMark(markPlace(doc, a))}>
                <span>{a.paragraph ? `¶ ${String(a.paragraph)}` : `p. ${String(a.page ?? '?')}`}</span>
                <MarkWords mark={a} />
              </button>
            ))}
            {marks.length > FIRST_MARKS && !all && (
              <button type="button" className="btn plain small -ml-2.5 mt-1" onClick={() => setAll(true)}>
                Show all {marks.length.toLocaleString()}
              </button>
            )}
          </>
        ))}
    </div>
  );
};

const markPlace = (doc: StoredDocumentMeta, a: Annotation) =>
  Number(isAnnotatableFormat(doc.format) && doc.originalBytes > 0 ? a.page : a.paragraph) || undefined;

/** The passage a mark covers with what was written on it; for a mark with no words, what it is. */
const MarkWords: React.FC<{ mark: Annotation }> = ({ mark }) => {
  const quote = typeof mark.quote === 'string' ? mark.quote.trim() : '';
  const note = [mark.text, mark.title].map((t) => (typeof t === 'string' ? t.trim() : '')).find((t) => t && t !== quote) ?? '';
  return (
    <span>
      {quote && <q>{quote}</q>}
      {note && <span className="hand">{note}</span>}
      {!quote && !note && <span className="hint capitalize">{String(mark.kind ?? 'Mark')}</span>}
    </span>
  );
};

/** A text-document mark as a row: located by paragraph, since it has no page. */
const textRows = (marks: TextMark[]): Annotation[] => {
  const sorted = sortTextMarks(marks);
  return groupHeads(sorted).map((head) => ({
    ...head,
    paragraph: head.anchor.paragraphIndex + 1,
    // A mark across paragraphs reads as one passage: every range's words, in order.
    quote: (head.groupId ? sorted.filter((m) => m.groupId === head.groupId) : [head])
      .map((m) => m.quote)
      .filter(Boolean)
      .join(' '),
    page: undefined
  }));
};
