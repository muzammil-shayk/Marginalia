/**
 * My Collections, and one folder of it: the same bar (search, format, sort, shelf or list) over the
 * same books. My Collections adds the book to continue; a folder adds what can be done to it.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Books, ChevronDown, List, Plus, Search } from './icons';
import { AnnotationFocus, ReaderJump, Screen, TransitionType, UserSettings } from '../types';
import type { Library } from '../hooks/useLibrary';
import type { DocumentFolder, StoredDocumentMeta } from '../utils/documentStorage';
import { continueDocument, filterDocuments, shelfGroups, type LibraryFormat, type LibrarySort } from '../utils/library';
import { plural } from '../utils/plural';
import { Bookshelf } from './Bookshelf';
import { HoverTooltip } from './HoverTooltip';
import { HomeTutorials } from './help/HomeTutorials';
import { ContinueReading } from './home/ContinueReading';
import { LibraryTable } from './home/LibraryTable';
import { isTypingTarget } from './pdf/workspaceKeys';
import { InlineName } from './ui/InlineName';

interface HomeScreenProps {
  library: Library;
  /** The folder shown; without one, the whole library. */
  folder?: DocumentFolder;
  settings: UserSettings;
  /** The document this session has open, if any. */
  activeDocument: { title: string; text: string; docId?: string };
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  onOpenFolder: (id: string) => void;
  /** Leaves the folder by its crumb, for My Collections. */
  onCloseFolder: () => void;
  onOpenDocument: (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => void;
  /** Goes back to where the reader stopped; without a book, to the open text that was never saved. */
  onResume: (doc: StoredDocumentMeta | null) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ library, folder, settings, activeDocument, onNavigate, onOpenFolder, onCloseFolder, onOpenDocument, onResume }) => {
  const { status, docs, folders, foldersFailed, view, setView, sort, setSort } = library;
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<LibraryFormat>('all');
  /** The folder's name is a field. */
  const [renaming, setRenaming] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" goes to the search box from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A control that vanished under the reader's focus (the last book deleted, a notice answered) leaves it
  // on the page, unless the shelf or the list has already passed it on.
  const mainRef = useRef<HTMLElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (touched.current && document.activeElement === document.body) mainRef.current?.focus({ preventScroll: true });
  });

  const here = useMemo(() => (folder ? docs.filter((d) => d.folderId === folder.id) : docs), [docs, folder]);
  const visible = useMemo(() => filterDocuments(here, { query, format, sort }), [here, query, format, sort]);
  const groups = useMemo(() => (folder ? [{ folder: null, docs: visible }] : shelfGroups(visible, folders)), [visible, folder, folders]);

  // Text that was never saved has no book of its own to continue.
  const unsaved = !activeDocument.docId && Boolean(activeDocument.text.trim());
  const last = unsaved ? null : continueDocument(docs, activeDocument.docId || settings.lastOpenedId);

  const resumable = !folder && status === 'ready' && (unsaved || Boolean(last));

  const empty = status === 'ready' && docs.length === 0;
  const place = folder ? 'Search this folder' : 'Search my readings';

  return (
    <main ref={mainRef} className={`screen ${folder ? '' : 'is-home'}`} tabIndex={-1} onFocus={() => (touched.current = true)}>
      {folder && (
        <button type="button" className="crumb" onClick={onCloseFolder}>
          <ArrowLeft />
          My Collections
        </button>
      )}
      <header className={`app-drag home-top ${folder || resumable ? '' : 'mb-5'}`}>
        {folder ? (
          <FolderTitle folder={folder} library={library} renaming={renaming} onDone={() => setRenaming(false)} />
        ) : (
          <div className="home-title">
            <h1 className="title-hand">My Collections</h1>
            <p>Personal Atelier for Margins</p>
          </div>
        )}
        {!empty && status !== 'error' && (
          <div className={`home-bar ${status === 'loading' ? 'invisible' : ''}`}>
            <div className="search-field">
              <Search />
              <input
                ref={searchRef}
                id="library-search"
                className="field"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return;
                  if (query) setQuery('');
                  else e.currentTarget.blur();
                }}
                placeholder={place}
                aria-label={place}
                aria-keyshortcuts="/"
                autoComplete="off"
              />
              {!query && <kbd aria-hidden="true">/</kbd>}
            </div>
            <span className="pick">
              <select value={format} onChange={(e) => setFormat(e.target.value as LibraryFormat)} aria-label="Format">
                <option value="all">All formats</option>
                <option value="pdf">PDF</option>
                <option value="epub">EPUB</option>
                <option value="docx">DOCX</option>
                <option value="txt">TXT</option>
              </select>
              <ChevronDown />
            </span>
            <span className="pick">
              <select value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)} aria-label="Sort by">
                <option value="recent">Recent</option>
                <option value="title">Title</option>
                <option value="marks">Most marks</option>
                <option value="words">Longest</option>
              </select>
              <ChevronDown />
            </span>
            <ViewSwitch view={view} onChange={setView} />
            <button type="button" className="btn primary" onClick={() => onNavigate('upload', 'push')}>
              <Plus />
              Add Document
            </button>
          </div>
        )}
      </header>

      {folder && (
        <div className="folder-line">
          <span>{plural(here.length, 'book')}</span>
          <button type="button" className="btn plain small" onClick={() => library.setOverlay({ kind: 'folderBooks', folderId: folder.id })}>
            <Plus />
            Add books
          </button>
          <button type="button" className="btn plain small" onClick={() => setRenaming(true)}>
            Rename
          </button>
          <button
            type="button"
            className="btn plain small"
            title="Its books go back to the open shelf"
            onClick={() => {
              onNavigate('home', 'push_back');
              void library.deleteFolder(folder.id);
            }}
          >
            Delete folder
          </button>
        </div>
      )}

      {resumable && (
        <ContinueReading doc={last} title={last?.title ?? (activeDocument.title || 'Untitled Document')} onResume={() => onResume(last)} />
      )}

      {!folder && foldersFailed && status === 'ready' && !empty && (
        <p className="notice" role="status">
          Your folders could not be read, so every book stands on the open shelf for now.
          <button type="button" className="btn small" onClick={() => void library.refresh()}>
            Try again
          </button>
        </p>
      )}

      {status === 'loading' ? (
        <BareShelf>
          <p className="shelf-wait" role="status">
            Getting your books…
          </p>
        </BareShelf>
      ) : status === 'error' ? (
        <div className="none" role="alert">
          <p>Your library could not be read. Your documents are still on this computer.</p>
          <button type="button" className="btn" onClick={() => void library.refresh()}>
            Try again
          </button>
        </div>
      ) : empty ? (
        <BareShelf>
          <h2 className="title-hand">Your shelf is empty</h2>
          <p>Add a PDF, EPUB, DOCX or text file. It stays on this computer.</p>
          <div className="flex gap-2">
            <button type="button" className="btn primary" onClick={() => onNavigate('upload', 'push')}>
              <Plus />
              Add Document
            </button>
            <button type="button" className="btn" onClick={() => onNavigate('help', 'push')}>
              See how it works
            </button>
          </div>
        </BareShelf>
      ) : here.length === 0 ? (
        <div className="none">
          <p>No books in this folder yet. Add several at once here, or drag them onto its name in the sidebar.</p>
          <button type="button" className="btn" onClick={() => library.setOverlay({ kind: 'folderBooks', folderId: folder!.id })}>
            Add books
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="none">
          <p role="status">No books match your search and filters.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setQuery('');
              setFormat('all');
              searchRef.current?.focus();
            }}
          >
            Clear search and filters
          </button>
        </div>
      ) : view === 'shelf' ? (
        <Bookshelf
          title={folder ? undefined : 'My Readings'}
          groups={groups}
          byMonth={!folder && sort === 'recent'}
          settings={settings}
          library={library}
          onOpen={onOpenDocument}
          onOpenFolder={folder ? undefined : onOpenFolder}
        />
      ) : (
        <>
          {!folder && (
            <div className="sec-head">
              <h2 className="title-hand sec-title">My Readings</h2>
              <span className="sec-count">{visible.length.toLocaleString()}</span>
            </div>
          )}
          <LibraryTable docs={visible} settings={settings} library={library} onOpen={onOpenDocument} onOpenFolder={folder ? undefined : onOpenFolder} />
        </>
      )}

      {/* Out of the way of a search. Hidden, not removed, so a demo already watched does not start over. */}
      {!folder && status === 'ready' && (
        <div hidden={query.trim() !== '' || format !== 'all'}>
          <HomeTutorials onSeeAll={() => onNavigate('help', 'push')} />
        </div>
      )}
    </main>
  );
};

const FolderTitle: React.FC<{ folder: DocumentFolder; library: Library; renaming: boolean; onDone: () => void }> = ({ folder, library, renaming, onDone }) => {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="home-title">
      {renaming ? (
        <InlineName
          className="folder-title-input"
          value={folder.name}
          label="Folder name"
          maxLength={60}
          describedBy={error ? 'folder-name-error' : undefined}
          onChange={() => setError(null)}
          onSave={async (name) => {
            const problem = await library.renameFolder(folder.id, name);
            setError(problem);
            return !problem;
          }}
          onDone={() => {
            setError(null);
            onDone();
          }}
        />
      ) : (
        <h1 className="title-hand folder-title" title={folder.name}>
          {folder.name}
        </h1>
      )}
      {error && (
        <p id="folder-name-error" role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
};

const VIEWS = [
  { id: 'shelf', icon: Books, label: 'Shelf view' },
  { id: 'list', icon: List, label: 'List view' }
] as const;

const ViewSwitch: React.FC<{ view: Library['view']; onChange: Library['setView'] }> = ({ view, onChange }) => (
  <span
    className="seg"
    role="radiogroup"
    aria-label="View"
    onKeyDown={(e) => {
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      const next = view === 'shelf' ? 1 : 0;
      onChange(VIEWS[next].id);
      e.currentTarget.querySelectorAll('button')[next].focus();
    }}
  >
    {VIEWS.map(({ id, icon: Icon, label }) => (
      <button
        key={id}
        type="button"
        role="radio"
        aria-checked={view === id}
        tabIndex={view === id ? 0 : -1}
        aria-label={label}
        title={label}
        onClick={() => onChange(id)}
      >
        <Icon />
      </button>
    ))}
  </span>
);

/** The shelf with nothing on it, and a word on why. */
const BareShelf: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="shelf-stage">
    <div className="shelf-bare">
      <div>{children}</div>
      <div aria-hidden="true" className="shelf-plank">
        <span className="shelf-bracket left-[6%]" />
        <span className="shelf-bracket right-[6%] -scale-x-100" />
      </div>
    </div>
  </div>
);
