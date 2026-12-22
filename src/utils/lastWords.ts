/**
 * What a book last heard from its reader: the newest note written in it and the newest passage marked.
 * Shown over the shelf and on the "Where you stopped" page. Only words that are really there. Pure.
 */

import { fetchAnnotations, type Annotation } from './documentStorage';
import { withoutHiddenWords } from './marksExport';
import { migrateTextEntries } from './textMarks';

export interface LastWords {
  note?: string;
  highlight?: string;
}

type Entry = { kind?: unknown; text?: unknown; title?: unknown; quote?: unknown; groupId?: unknown; isTerminology?: unknown; fromClassPack?: unknown; createdAt?: unknown; updatedAt?: unknown };

const said = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const when = (e: Entry) => said(e.updatedAt) || said(e.createdAt);

export function lastWords(stored: Annotation[]): LastWords {
  // Words under a black-out are never quoted back.
  const shown = withoutHiddenWords(stored as unknown as Parameters<typeof withoutHiddenWords>[0]);
  const { marks, others } = migrateTextEntries(shown as unknown as Annotation[]);
  const all = [...others, ...marks] as Entry[];
  /** The newest that qualifies; between equals (older marks have no time) the one stored last. */
  const newest = (ok: (e: Entry) => boolean) => all.reduce<Entry | undefined>((best, e) => (ok(e) && (!best || when(e) >= when(best)) ? e : best), undefined);

  // A teacher's note from a class pack is not the reader's own.
  const note = newest((e) => !e.fromClassPack && Boolean(said(e.text) || (e.kind === 'note' && said(e.title))));
  // A single tagged term says little about where the reading stopped.
  const mark = newest((e) => (e.kind === 'highlight' || e.kind === 'underline') && !e.isTerminology && Boolean(said(e.quote)));
  // One mark across several paragraphs is stored as one range for each.
  const passage = mark && (mark.groupId ? all.filter((e) => e.groupId === mark.groupId) : [mark]);
  return {
    note: note && (said(note.text) || said(note.title)),
    highlight: passage?.map((e) => said(e.quote)).filter(Boolean).join(' ')
  };
}

/** Reads one book's last words from the library on this computer; null when it could not be read, or `signal` stopped it. */
export async function readLastWords(id: string, signal?: AbortSignal): Promise<LastWords | null> {
  const set = await fetchAnnotations(id, signal);
  return set && lastWords(set.annotations);
}
