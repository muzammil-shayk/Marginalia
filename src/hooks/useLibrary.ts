/**
 * The library as every screen sees it: the documents, the folders, and what can be done to them. One
 * copy, held by App, so the sidebar, My Collections, a folder and the tracker never disagree.
 *
 * Changes show at once and are put back if the store refuses them. Undo puts back what the action
 * itself changed. Folders are always told apart by id: two may share a name after an Undo.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  createFolder,
  deleteFolder,
  deleteStoredDocument,
  fetchDocuments,
  fetchFolders,
  moveDocumentToFolder,
  renameFolder,
  renameStoredDocument,
  restoreFolder,
  type DocumentFolder,
  type StoredDocumentMeta
} from '../utils/documentStorage';
import type { LibrarySort } from '../utils/library';
import { plural } from '../utils/plural';
import type { MenuAnchor } from '../components/ui/PopMenu';
import type { ToastMessage } from '../components/ui/Toast';

/** The one menu or dialog that is open over the library. */
export type LibraryOverlay =
  | { kind: 'bookMenu'; docId: string; anchor: MenuAnchor }
  | { kind: 'folderMenu'; docId: string; anchor: MenuAnchor }
  /** `docId`: the book it is made for; without one, the dialog offers every book. */
  | { kind: 'newFolder'; docId?: string }
  | { kind: 'folderBooks'; folderId: string }
  | { kind: 'renameBook'; docId: string }
  | { kind: 'deleteBook'; docId: string };

interface LibraryEvents {
  onBookDeleted: (id: string) => void;
  onBookRenamed: (id: string, title: string) => void;
  /** A folder made on its own (not for one book) opens. */
  onFolderCreated: (id: string) => void;
}

export function useLibrary(events: LibraryEvents) {
  const eventsRef = useRef(events);
  eventsRef.current = events;

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [docs, setDocs] = useState<StoredDocumentMeta[]>([]);
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  /** The folders could not be read, which is not the same as there being none. */
  const [foldersFailed, setFoldersFailed] = useState(false);
  const [overlay, setOverlay] = useState<LibraryOverlay | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // How the shelf is shown, shared by My Collections and every folder.
  const [view, setView] = useState<'shelf' | 'list'>('shelf');
  const [sort, setSort] = useState<LibrarySort>('recent');
  /** A book the shelf should take down to the desk ("Look at it on the desk"). */
  const [deskRequest, setDeskRequest] = useState<string | null>(null);

  const docsRef = useRef(docs);
  docsRef.current = docs;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;

  /** Only the newest read may land: an older one would put back what was changed since it began. */
  const reads = useRef(0);
  /** Answers with the books as read; null when they could not be, or a newer read took over. */
  const refresh = useCallback(async () => {
    const read = ++reads.current;
    const [nextDocs, nextFolders] = await Promise.all([fetchDocuments(), fetchFolders()]);
    if (read !== reads.current) return null;
    if (nextDocs) setDocs(nextDocs);
    setStatus((was) => (nextDocs ? 'ready' : was === 'ready' ? was : 'error'));
    if (nextFolders) setFolders(nextFolders);
    setFoldersFailed(!nextFolders);
    return nextDocs;
  }, []);

  const say = useCallback((text: string, undo?: () => void) => setToast({ key: Date.now(), text, undo }), []);

  /**
   * Files books, each in its own place; answers with the ones that could not be moved, and whether each
   * is still in the library (then it stays put).
   */
  const place = useCallback(
    async (moves: { id: string; folderId: string | null }[]) => {
      reads.current++;
      const to = new Map(moves.map((m) => [m.id, m.folderId]));
      setDocs((all) => all.map((d) => (to.has(d.id) ? { ...d, folderId: to.get(d.id)! } : d)));
      const done = await Promise.all(moves.map((m) => moveDocumentToFolder(m.id, m.folderId)));
      const now = await refresh();
      return moves.filter((_, i) => !done[i]).map(({ id }) => ({ id, gone: Boolean(now) && !now!.some((d) => d.id === id) }));
    },
    [refresh]
  );

  const actions = useMemo(() => {
    const doc = (id: string) => docsRef.current.find((d) => d.id === id);
    const folder = (id: string | null | undefined) => foldersRef.current.find((f) => f.id === id);
    /** What must change for `ids` to be in `folderId`, and what puts it back. */
    const plan = (ids: string[], folderId: string | null) => {
      const from = ids.flatMap((id) => {
        const d = doc(id);
        return d && (d.folderId ?? null) !== folderId ? [{ id, folderId: d.folderId ?? null }] : [];
      });
      return { from, to: from.map(({ id }) => ({ id, folderId })) };
    };
    const notMoved = (failed: Awaited<ReturnType<typeof place>>) => {
      const gone = failed.filter((f) => f.gone).length;
      const kept = failed.length - gone;
      const books = (n: number) => (n === 1 ? 'A book' : plural(n, 'book'));
      setFailure(
        [
          gone && `${books(gone)} could not be moved: ${gone === 1 ? 'it is' : 'they are'} no longer in your library.`,
          kept && `${books(kept)} could not be moved, and ${kept === 1 ? 'is where it was' : 'are where they were'}. Try again in a moment.`
        ]
          .filter(Boolean)
          .join(' ')
      );
    };
    const placeBack = async (moves: { id: string; folderId: string | null }[]) => {
      const failed = await place(moves);
      if (failed.length) notMoved(failed);
    };

    return {
      async moveBook(id: string, folderId: string | null) {
        const { from, to } = plan([id], folderId);
        if (!to.length) return;
        const failed = await place(to);
        if (failed.length) return notMoved(failed);
        say(folderId ? `Moved to ${folder(folderId)?.name ?? 'the folder'}` : 'Back on the open shelf', () => void placeBack(from));
      },

      /** Makes `ids` exactly the books of a folder. */
      async setFolderBooks(folderId: string, ids: string[]) {
        const into = plan(ids, folderId);
        const out = plan(docsRef.current.filter((d) => d.folderId === folderId && !ids.includes(d.id)).map((d) => d.id), null);
        const to = [...into.to, ...out.to];
        if (!to.length) return;
        const failed = await place(to);
        if (failed.length) return notMoved(failed);
        say(`${folder(folderId)?.name ?? 'The folder'} saved`, () => void placeBack([...into.from, ...out.from]));
      },

      /** Answers with why it could not be made, or null once it is. */
      async createFolder(name: string, ids: string[], open: boolean): Promise<string | null> {
        const made = await createFolder(name);
        if ('error' in made) return made.error;
        reads.current++;
        setFolders((all) => [...all, made]);
        if (open) eventsRef.current.onFolderCreated(made.id);
        const { from, to } = plan(ids, made.id);
        const failed = await place(to);
        if (failed.length) {
          notMoved(failed);
          return null;
        }
        say(`${made.name} created${to.length ? ` with ${plural(to.length, 'book')}` : ''}`, () => {
          void (async () => {
            await placeBack(from);
            if (!(await deleteFolder(made.id))) setFailure('That folder could not be removed. Try again in a moment.');
            await refresh();
          })();
        });
        return null;
      },

      /** Answers with why it could not be renamed, or null once it is. */
      async renameFolder(id: string, name: string): Promise<string | null> {
        const saved = await renameFolder(id, name);
        if ('error' in saved) return saved.error;
        reads.current++;
        setFolders((all) => all.map((f) => (f.id === id ? saved : f)));
        void refresh();
        return null;
      },

      async deleteFolder(id: string) {
        const gone = folder(id);
        const held = docsRef.current.some((d) => d.folderId === id);
        if (!gone) return;
        if (!(await deleteFolder(id))) return setFailure(`${gone.name} could not be deleted. It is still here, with its books.`);
        reads.current++;
        setFolders((all) => all.filter((f) => f.id !== id));
        setDocs((all) => all.map((d) => (d.folderId === id ? { ...d, folderId: null } : d)));
        void refresh();
        say(`${gone.name} deleted.${held ? ' Its books are back on the open shelf.' : ''}`, () => {
          void (async () => {
            if (!(await restoreFolder(id))) setFailure(`${gone.name} could not be brought back. Its books are still on the open shelf.`);
            await refresh();
          })();
        });
      },

      async renameBook(id: string, title: string) {
        const saved = await renameStoredDocument(id, title);
        if (!saved) {
          setFailure('Could not rename that document. Its name on disk is unchanged.');
          return false;
        }
        reads.current++;
        setDocs((all) => all.map((d) => (d.id === id ? { ...d, ...saved } : d)));
        eventsRef.current.onBookRenamed(id, saved.title);
        void refresh();
        return true;
      },

      async deleteBook(id: string) {
        const title = doc(id)?.title;
        const deleted = await deleteStoredDocument(id);
        if (!deleted) return setFailure('Could not delete that document. It is still in My Collections.');
        reads.current++;
        setDocs((all) => all.filter((d) => d.id !== id));
        eventsRef.current.onBookDeleted(id);
        void refresh();
        say(`${title} deleted`);
      }
    };
  }, [place, refresh, say]);

  return {
    status, docs, folders, foldersFailed, refresh,
    overlay, setOverlay, toast, setToast, failure, setFailure,
    view, setView, sort, setSort, deskRequest, setDeskRequest,
    ...actions
  };
}

export type Library = ReturnType<typeof useLibrary>;
