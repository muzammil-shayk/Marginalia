/**
 * The marks of the book on the desk: its paper tabs, standing out of the open page, and the list of
 * them on the note beside it. Read from disk once the book is taken off the shelf.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from '../icons';
import type { AnnotationFocus, UserSettings } from '../../types';
import type { Annotation } from '../pdf/annotationModel';
import { fetchAnnotations, type StoredDocumentMeta } from '../../utils/documentStorage';
import { isAnnotatableFormat } from '../../utils/annotatableFormats';
import { migrateTextEntries } from '../../utils/textMarks';
import { withoutHiddenWords } from '../../utils/marksExport';
import { textMarkViews } from '../../utils/textMarkView';
import { mergeRuns, tabMarks, type TabLook } from '../../utils/paperTabs';
import { plural } from '../../utils/plural';
import { PaperTabs, TabList } from '../ui/PaperTabs';

export interface BookTabs {
  /** In reading order; null until they are read. */
  marks: Annotation[] | null;
  failed: boolean;
  look: TabLook;
}

export function useBookTabs(doc: StoredDocumentMeta | undefined, settings: Pick<UserSettings, 'activeThemes' | 'terminologyColor'>): BookTabs {
  const { activeThemes, terminologyColor } = settings;
  const [read, setRead] = useState<{ id: string; marks: Annotation[] | null } | null>(null);
  const id = doc?.id;
  const count = doc?.annotationCount;
  // The same test that decides which reader opens it (App's `handleOpenStoredDocument`).
  const paged = doc ? isAnnotatableFormat(doc.format) && doc.originalBytes > 0 : false;
  useEffect(() => {
    if (!id) return;
    let live = true;
    void (count ? fetchAnnotations(id) : Promise.resolve({ annotations: [] })).then((set) => {
      if (!live) return;
      const all = set && (paged ? (withoutHiddenWords(set.annotations as unknown as Parameters<typeof withoutHiddenWords>[0]) as unknown as Annotation[]) : textMarkViews(migrateTextEntries(set.annotations as unknown as Parameters<typeof migrateTextEntries>[0]).marks, [], terminologyColor));
      setRead({ id, marks: all && tabMarks(all) });
    });
    return () => {
      live = false;
    };
  }, [id, count, paged, terminologyColor]);
  const look = useMemo<TabLook>(() => ({ themes: activeThemes, terminologyColor, unit: paged ? 'Page' : 'Paragraph' }), [activeThemes, terminologyColor, paged]);
  const mine = read && read.id === id ? read : null;
  return { marks: mine?.marks ?? null, failed: mine !== null && mine.marks === null, look };
}

/** The tabs down the open page's edge, in reading order from the top. */
export const DeskEdge: React.FC<{ tabs: BookTabs; onOpen: (mark: Annotation) => void }> = ({ tabs, onOpen }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [H, setH] = useState(0);
  useLayoutEffect(() => {
    const measure = () => setH(ref.current!.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const placed = useMemo(() => {
    const runs = mergeRuns(tabs.marks ?? [], Math.floor(H / 20));
    const step = Math.max(20, Math.min(25, H / runs.length));
    return runs.map((marks, i) => ({ y: i * step, marks }));
  }, [tabs.marks, H]);
  return (
    <div ref={ref} className="shelf-desk-tabs">
      {H > 0 && <PaperTabs tabs={placed} look={tabs.look} H={H} h={16} out={16} label="Tabs on this book" onOpen={onOpen} />}
    </div>
  );
};

/** Every tab as a row, with a choice of one theme: its rows, and reading the book through it. */
export const DeskList: React.FC<{ tabs: BookTabs; onOpen: (mark: Annotation) => void; onOpenFocused: (focus: AnnotationFocus) => void }> = ({ tabs, onOpen, onOpenFocused }) => {
  const { failed, look } = tabs;
  const marks = tabs.marks ?? [];
  const [picked, setPicked] = useState('');
  const options: { id: string; focus: AnnotationFocus; has: (a: Annotation) => boolean }[] = [
    ...look.themes.map((t) => ({ id: t.id, focus: { kind: 'theme' as const, themeId: t.id, label: t.name, color: t.color }, has: (a: Annotation) => (a.themeIds ?? []).includes(t.id) })),
    { id: 'term', focus: { kind: 'terminology' as const, label: 'Terminology', color: look.terminologyColor }, has: (a: Annotation) => Boolean(a.isTerminology) }
  ].filter((o) => marks.some(o.has));
  const only = options.find((o) => o.id === picked) ?? (options.length === 1 ? options[0] : undefined);
  const shown = only && picked ? marks.filter(only.has) : marks;
  return (
    <>
      <div className="desk-marks-head">
        <h4>{shown.length ? plural(shown.length, 'tab') : 'Tabs'}</h4>
        {only && (
          <button type="button" className="btn plain" title={`Read, stepping through ${only.focus.label}`} onClick={() => onOpenFocused(only.focus)}>
            Step through
          </button>
        )}
        {options.length > 1 && (
          <span className="pick small">
            <select value={only ? picked : ''} onChange={(e) => setPicked(e.target.value)} aria-label="Show tabs of one theme">
              <option value="">All themes</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.focus.label}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        )}
      </div>
      <div className="desk-marks">
        <TabList marks={shown} look={look} onOpen={onOpen} />
        {failed && <p className="desk-empty">Its marks could not be read just now. They are safe, and show when you open the book.</p>}
        {tabs.marks?.length === 0 && <p className="desk-empty">No marks yet. When you mark a passage, its tab shows here and on the edge of the book.</p>}
      </div>
    </>
  );
};
