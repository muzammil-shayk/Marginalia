/**
 * What My Collections shows and in what order: search, format filter and sort, the folder groups on
 * the shelf, the month bookends, and the book to continue. Pure, tested in library.test.ts.
 */

import type { DocumentFolder, StoredDocumentMeta } from './documentStorage';

export type LibrarySort = 'recent' | 'title' | 'marks' | 'words';
export type LibraryFormat = 'all' | 'pdf' | 'epub' | 'docx' | 'txt';

export function filterDocuments(
  docs: StoredDocumentMeta[],
  { query = '', format = 'all', sort = 'recent' }: { query?: string; format?: LibraryFormat; sort?: LibrarySort }
): StoredDocumentMeta[] {
  const needle = query.trim().toLowerCase();
  const by: Record<LibrarySort, (a: StoredDocumentMeta, b: StoredDocumentMeta) => number> = {
    recent: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
    marks: (a, b) => (b.annotationCount || 0) - (a.annotationCount || 0),
    words: (a, b) => (b.wordCount || 0) - (a.wordCount || 0)
  };
  return docs
    .filter(
      (d) =>
        (format === 'all' || d.format.toLowerCase() === format) &&
        (!needle || `${d.title} ${d.format}`.toLowerCase().includes(needle))
    )
    .sort(by[sort]);
}

export interface ShelfGroup {
  /** Null for the loose books, which stand after every folder. */
  folder: DocumentFolder | null;
  docs: StoredDocumentMeta[];
}

/**
 * The shelf from left to right: each folder's books together, in the folders' own order, then the loose
 * ones. A folder with no book to show has no place on the shelf. A book whose folder is not in the list
 * (folders could not be read, or it was just deleted) stands with the loose ones, so none disappears.
 */
export function shelfGroups(docs: StoredDocumentMeta[], folders: DocumentFolder[]): ShelfGroup[] {
  const byFolder = new Map<string, StoredDocumentMeta[]>(folders.map((f) => [f.id, []]));
  const loose: StoredDocumentMeta[] = [];
  for (const d of docs) ((d.folderId && byFolder.get(d.folderId)) || loose).push(d);
  const groups: ShelfGroup[] = folders.map((folder) => ({ folder, docs: byFolder.get(folder.id)! }));
  return [...groups, { folder: null, docs: loose }].filter((g) => g.docs.length > 0);
}

/** Terminology is a flag on a mark rather than a theme; this stands for it among the theme ids. */
export const TERM = 'term';
/** A book's marks under a theme, or under terminology. */
export const marksUnder = (d: StoredDocumentMeta, themeId: string): number => (themeId === TERM ? d.terminologyCount : d.themeCounts?.[themeId]) || 0;

/** How many books each folder holds, by folder id. */
export function folderCounts(docs: StoredDocumentMeta[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const d of docs) if (d.folderId) counts.set(d.folderId, (counts.get(d.folderId) ?? 0) + 1);
  return counts;
}

/** The book for Continue reading: the one opened last, else the newest one that is part read. */
export function continueDocument(docs: StoredDocumentMeta[], lastOpenedId?: string): StoredDocumentMeta | null {
  const partRead = (d: StoredDocumentMeta) => (d.progressPercent ?? 0) > 0 && (d.progressPercent ?? 0) < 100;
  return docs.find((d) => d.id === lastOpenedId) ?? filterDocuments(docs.filter(partRead), {})[0] ?? null;
}
