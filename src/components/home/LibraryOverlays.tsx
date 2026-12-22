/**
 * The menus and dialogs over the library: a book's menu, its folder menu, and the dialogs to make a
 * folder, fill one, rename a book and delete one. Drawn once, by App, so the sidebar, the shelf and
 * the list all open the same ones.
 */

import React, { useState } from 'react';
import { BookOpen, Books, Check, Folder, FolderPlus, Pencil, Trash2, X } from '../icons';
import type { Library, LibraryOverlay } from '../../hooks/useLibrary';
import type { StoredDocumentMeta } from '../../utils/documentStorage';
import { filterDocuments, folderCounts } from '../../utils/library';
import { plural } from '../../utils/plural';
import { ErrorDialog } from '../ErrorDialog';
import { Dialog } from '../ui/Dialog';
import { PopMenu, type MenuAnchor } from '../ui/PopMenu';

const NAME_MAX = 60;

/** Gives focus back to what opened the menu. A dialog that follows the menu then returns there too. */
const toOpener = (overlay: Extract<LibraryOverlay, { anchor: MenuAnchor }>) => {
  if (overlay.anchor.el.isConnected) overlay.anchor.el.focus({ preventScroll: true });
};

export const LibraryOverlays: React.FC<{ library: Library; onRead: (doc: StoredDocumentMeta) => void; onShowOnDesk: (id: string) => void }> = ({
  library,
  onRead,
  onShowOnDesk
}) => {
  const { overlay, setOverlay, docs, folders } = library;
  const close = () => setOverlay(null);
  const book = overlay && 'docId' in overlay ? docs.find((d) => d.id === overlay.docId) : undefined;

  return (
    <>
      <ErrorDialog open={Boolean(library.failure)} message={library.failure ?? ''} onClose={() => library.setFailure(null)} />
      {overlay?.kind === 'bookMenu' && book && (
        <PopMenu key={book.id} anchor={overlay.anchor} label={book.title} onClose={close}>
          <Row icon={BookOpen} onClick={() => (close(), onRead(book))}>Read</Row>
          <Row icon={Books} onClick={() => (close(), onShowOnDesk(book.id))}>Look at it on the desk</Row>
          <Row icon={Folder} onClick={() => setOverlay({ ...overlay, kind: 'folderMenu' })}>Move to folder…</Row>
          <hr />
          <Row icon={Pencil} onClick={() => (toOpener(overlay), setOverlay({ kind: 'renameBook', docId: book.id }))}>Rename…</Row>
          <Row icon={Trash2} danger onClick={() => (toOpener(overlay), setOverlay({ kind: 'deleteBook', docId: book.id }))}>Delete…</Row>
        </PopMenu>
      )}
      {overlay?.kind === 'folderMenu' && book && <FolderMenu library={library} overlay={overlay} book={book} />}
      {overlay?.kind === 'newFolder' && <NewFolderDialog library={library} book={book} onClose={close} />}
      {overlay?.kind === 'folderBooks' && folders.some((f) => f.id === overlay.folderId) && (
        <FolderBooksDialog library={library} folderId={overlay.folderId} onClose={close} />
      )}
      {overlay?.kind === 'renameBook' && book && <RenameBookDialog library={library} book={book} onClose={close} />}
      {overlay?.kind === 'deleteBook' && book && (
        <Dialog title={`Delete ${book.title}?`} onClose={close}>
          <p>
            The document{book.annotationCount > 0 ? ` and its ${plural(book.annotationCount, 'mark')}` : ''} will be removed from this computer. This cannot be undone.
          </p>
          <div className="dialog-foot">
            <button type="button" className="btn" data-autofocus onClick={close}>
              Keep it
            </button>
            <button type="button" className="btn danger" onClick={() => (close(), void library.deleteBook(book.id))}>
              Delete
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
};

const Row: React.FC<{ icon: React.ElementType; danger?: boolean; onClick: () => void; children: React.ReactNode }> = ({ icon: Icon, danger, onClick, children }) => (
  <button type="button" role="menuitem" tabIndex={-1} className={`pop-row ${danger ? 'danger' : ''}`} onClick={onClick}>
    <Icon />
    <span>{children}</span>
  </button>
);

const FolderMenu: React.FC<{ library: Library; overlay: Extract<LibraryOverlay, { kind: 'folderMenu' }>; book: StoredDocumentMeta }> = ({ library, overlay, book }) => {
  const { folders, docs, setOverlay, moveBook } = library;
  const counts = folderCounts(docs);
  const inside = folders.find((f) => f.id === book.folderId);
  const move = (folderId: string | null) => {
    setOverlay(null);
    // The book's button on the shelf moves with it; the desk's own button stays put.
    toOpener(overlay);
    void moveBook(book.id, folderId);
  };
  return (
    <PopMenu key={`folders-${book.id}`} anchor={overlay.anchor} label={`Move ${book.title} to a folder`} onClose={() => setOverlay(null)}>
      <p className="pop-head">Move to folder</p>
      {library.foldersFailed && <p className="pop-head">Your folders could not be read.</p>}
      {folders.map((f) => (
        <button key={f.id} type="button" role="menuitemradio" tabIndex={-1} aria-checked={f.id === inside?.id} className="pop-row" onClick={() => move(f.id)}>
          {f.id === inside?.id ? <Check /> : <Folder />}
          <span>{f.name}</span>
          <small>{counts.get(f.id) ?? 0}</small>
        </button>
      ))}
      {folders.length > 0 && <hr />}
      {inside && <Row icon={X} onClick={() => move(null)}>Take out of {inside.name}</Row>}
      <Row icon={FolderPlus} onClick={() => (toOpener(overlay), setOverlay({ kind: 'newFolder', docId: book.id }))}>New folder…</Row>
    </PopMenu>
  );
};

/** Every book, with the folder's own ticked. A book in another folder says so: ticking it moves it here. */
const BookChecks: React.FC<{ library: Library; folderId?: string; picked: Set<string>; onPick: (next: Set<string>) => void; label: string }> = ({
  library,
  folderId,
  picked,
  onPick,
  label
}) => {
  const names = new Map(library.folders.map((f) => [f.id, f.name]));
  return (
    <fieldset className="mt-3.5 min-w-0">
      <legend className="hint">{label}</legend>
      <div className="checks">
        {filterDocuments(library.docs, { sort: 'title' }).map((d) => (
          <label key={d.id}>
            <input
              type="checkbox"
              checked={picked.has(d.id)}
              onChange={(e) => {
                const next = new Set(picked);
                if (e.target.checked) next.add(d.id);
                else next.delete(d.id);
                onPick(next);
              }}
            />
            <span title={d.title}>{d.title}</span>
            {d.folderId && d.folderId !== folderId && names.has(d.folderId) && <small>in {names.get(d.folderId)}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

const NewFolderDialog: React.FC<{ library: Library; book?: StoredDocumentMeta; onClose: () => void }> = ({ library, book, onClose }) => {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <Dialog title="New folder" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (saving) return;
          setSaving(true);
          const problem = await library.createFolder(name.trim(), book ? [book.id] : [...picked], !book);
          setSaving(false);
          if (problem) setError(problem);
          else onClose();
        }}
      >
        <label className="hint" htmlFor="new-folder-name">
          Name
        </label>
        <input
          id="new-folder-name"
          data-autofocus
          className="field mt-1"
          maxLength={NAME_MAX}
          autoComplete="off"
          value={name}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'new-folder-error' : undefined}
          onChange={(e) => (setName(e.target.value), setError(null))}
        />
        {error && (
          <p id="new-folder-error" role="alert" className="field-error">
            {error}
          </p>
        )}
        {book ? (
          <p className="hint mt-3">{book.title} goes in it.</p>
        ) : (
          library.docs.length > 0 && <BookChecks library={library} picked={picked} onPick={setPicked} label="Books to put in it" />
        )}
        <div className="dialog-foot">
          <button type="button" className="btn plain" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={saving}>
            Create folder
          </button>
        </div>
      </form>
    </Dialog>
  );
};

const FolderBooksDialog: React.FC<{ library: Library; folderId: string; onClose: () => void }> = ({ library, folderId, onClose }) => {
  const [picked, setPicked] = useState(() => new Set(library.docs.filter((d) => d.folderId === folderId).map((d) => d.id)));
  return (
    <Dialog title={library.folders.find((f) => f.id === folderId)!.name} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onClose();
          void library.setFolderBooks(folderId, [...picked]);
        }}
      >
        <BookChecks library={library} folderId={folderId} picked={picked} onPick={setPicked} label="Books in this folder" />
        <div className="dialog-foot">
          <button type="button" className="btn plain" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Dialog>
  );
};

const RenameBookDialog: React.FC<{ library: Library; book: StoredDocumentMeta; onClose: () => void }> = ({ library, book, onClose }) => {
  const [title, setTitle] = useState(book.title);
  return (
    <Dialog title="Rename" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = title.trim();
          if (!next) return;
          onClose();
          if (next !== book.title) void library.renameBook(book.id, next);
        }}
      >
        <label className="hint" htmlFor="rename-book">
          Title
        </label>
        <input id="rename-book" data-autofocus className="field mt-1" required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.target.select()} />
        <div className="dialog-foot">
          <button type="button" className="btn plain" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Dialog>
  );
};
