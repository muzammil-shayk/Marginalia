/**
 * My Collections, and one folder of it: the bookcase, with the open page "Where you stopped" and the
 * margins tracker under it. The case carries the filter, format, sort and the switch to a list; a folder
 * adds what can be done to it.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Books, ChevronDown, Filter, List, Plus } from './icons';
import { AnnotationFocus, ReaderJump, Screen, TransitionType, UserSettings } from '../types';
import type { Library } from '../hooks/useLibrary';
import type { DocumentFolder, StoredDocumentMeta } from '../utils/documentStorage';
import { continueDocument, filterDocuments, marksUnder, shelfGroups, TERM, type LibraryFormat, type LibrarySort } from '../utils/library';
import { plural } from '../utils/plural';
import { Bookshelf } from './Bookshelf';
import { HomeTutorials } from './help/HomeTutorials';
import { LibraryTable } from './home/LibraryTable';
import { MarginsTracker } from './home/MarginsTracker';
import { WhereYouStopped } from './home/WhereYouStopped';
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
  /** Opens the motif tracer (across every document). */
  onOpenMotifTracer: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ library, folder, settings, activeDocument, onNavigate, onOpenFolder, onCloseFolder, onOpenDocument, onResume, onOpenMotifTracer }) => {
  const { status, docs, folders, foldersFailed, view, setView, sort, setSort } = library;
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<LibraryFormat>('all');
  /** The theme whose books stand forward: chosen in the tracker, or only pointed at there. */
  const [picked, setPicked] = useState<string | null>(null);
  const [pointedTheme, setPointedTheme] = useState<string | null>(null);
  const chosen = picked === TERM || settings.activeThemes.some((t) => t.id === picked) ? picked : null;
  /** The folder's name is a field. */
  const [renaming, setRenaming] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" goes to the filter from anywhere on the page.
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

  // Text that was never saved has no book of its own to continue; it belongs to no folder either.
  const unsaved = !folder && !activeDocument.docId && Boolean(activeDocument.text.trim());
  const last = unsaved ? null : continueDocument(here, activeDocument.docId || settings.lastOpenedId);

  const ready = status === 'ready';
  const empty = ready && docs.length === 0;
  const bareFolder = ready && !empty && here.length === 0;
  const noMatch = ready && here.length > 0 && visible.length === 0;
  const asList = view === 'list' && ready && here.length > 0;
  const place = folder ? 'Filter this folder by title' : 'Filter by title';

  const clearFilters = (
    <button
      type="button"
      className="btn"
      onClick={() => {
        setQuery('');
        setFormat('all');
        searchRef.current?.focus();
      }}
    >
      Show every book
    </button>
  );

  /** Why there are no books on the shelf, and the way on. */
  const blank =
    status === 'loading' ? (
      <p className="shelf-wait" role="status">
        Getting your books…
      </p>
    ) : status === 'error' ? (
      <div role="alert">
        <h2 className="title-hand">Your library could not be read</h2>
        <p>Your documents are still on this computer.</p>
        <button type="button" className="btn primary" onClick={() => void library.refresh()}>
          Try again
        </button>
      </div>
    ) : empty ? (
      <>
        <h2 className="title-hand">Your shelf is empty</h2>
        <p>Add a PDF, EPUB, DOCX or text file. It stays on this computer.</p>
        <button type="button" className="btn primary" onClick={() => onNavigate('upload', 'push')}>
          <Plus />
          Add Document
        </button>
        <button type="button" className="btn" onClick={() => onNavigate('help', 'push')}>
          See how it works
        </button>
      </>
    ) : bareFolder ? (
      <>
        <h2 className="title-hand">No books in this folder yet</h2>
        <p>Add several at once here, or drag them onto its name in the sidebar.</p>
        <button type="button" className="btn primary" onClick={() => library.setOverlay({ kind: 'folderBooks', folderId: folder!.id })}>
          Add books
        </button>
      </>
    ) : noMatch ? (
      <>
        <h2 className="title-hand" role="status">
          No books match
        </h2>
        <p>Nothing on this shelf has that title and format.</p>
        {clearFilters}
      </>
    ) : null;

  const tracker = (
    <MarginsTracker
      docs={here}
      inFolder={Boolean(folder)}
      settings={settings}
      chosen={chosen}
      onChoose={setPicked}
      onPoint={setPointedTheme}
      onTrace={onOpenMotifTracer}
      onOpenTracker={() => onNavigate('tracker', 'push')}
    />
  );
  const stopped = (short?: boolean) => (
    <WhereYouStopped
      doc={last}
      title={last?.title ?? (unsaved ? activeDocument.title || 'Untitled Document' : null)}
      short={short}
      onResume={() => onResume(last)}
    />
  );
  // In the list there is no stepping forward: a chosen theme's books come first.
  const rows = chosen ? [...visible.filter((d) => marksUnder(d, chosen)), ...visible.filter((d) => !marksUnder(d, chosen))] : visible;

  return (
    <main ref={mainRef} className={`screen ${folder ? 'is-folder' : 'is-home'}`} tabIndex={-1} onFocus={() => (touched.current = true)}>
      {folder && (
        <div className="folder-line">
          <button type="button" className="crumb" onClick={onCloseFolder}>
            <ArrowLeft />
            My Collections
          </button>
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

      {!folder && foldersFailed && ready && !empty && (
        <p className="notice" role="status">
          Your folders could not be read, so every book stands on the open shelf for now.
          <button type="button" className="btn small" onClick={() => void library.refresh()}>
            Try again
          </button>
        </p>
      )}

      <Bookshelf
        title={
          <div className="case-title">
            {folder ? <FolderTitle folder={folder} library={library} renaming={renaming} onDone={() => setRenaming(false)} /> : <h1 className="title-hand">My Readings</h1>}
            {ready && here.length > 0 && <span data-all={visible.length === here.length || undefined}>{plural(visible.length, 'book')}</span>}
          </div>
        }
        tools={
          here.length > 0 && (
            <>
              <label className="case-filter">
                <Filter />
                <input
                  ref={searchRef}
                  id="library-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape') return;
                    if (query) setQuery('');
                    else e.currentTarget.blur();
                  }}
                  placeholder="Filter"
                  title={`${place} ( / )`}
                  aria-label={place}
                  aria-keyshortcuts="/"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <span className="case-pick">
                <select value={format} onChange={(e) => setFormat(e.target.value as LibraryFormat)} aria-label="Format">
                  <option value="all">All formats</option>
                  <option value="pdf">PDF</option>
                  <option value="epub">EPUB</option>
                  <option value="docx">DOCX</option>
                  <option value="txt">TXT</option>
                </select>
                <ChevronDown />
              </span>
              <span className="case-pick">
                <select value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)} aria-label="Sort by">
                  <option value="recent">Recent</option>
                  <option value="title">Title</option>
                  <option value="marks">Most marks</option>
                  <option value="words">Longest</option>
                </select>
                <ChevronDown />
              </span>
              <ViewSwitch view={view} onChange={setView} />
            </>
          )
        }
        groups={groups}
        byMonth={!folder && sort === 'recent'}
        settings={settings}
        library={library}
        onOpen={onOpenDocument}
        onOpenFolder={folder ? undefined : onOpenFolder}
        theme={pointedTheme ?? chosen}
        chosen={!pointedTheme && chosen !== null}
        blank={blank}
        stopped={ready ? (here.length > 0 || unsaved) && stopped() : status === 'loading' && <></>}
        tracker={ready && tracker}
        list={
          asList && (
            <div className="below is-list">
              <div className="list-sheet">
                {noMatch ? (
                  <div className="none">
                    <p role="status">No books match that title and format.</p>
                    {clearFilters}
                  </div>
                ) : (
                  <LibraryTable docs={rows} settings={settings} library={library} onOpen={onOpenDocument} onOpenFolder={folder ? undefined : onOpenFolder} />
                )}
              </div>
              <div className="list-side">
                {tracker}
                {stopped(true)}
              </div>
            </div>
          )
        }
      />

      {/* Out of the way of a search. Hidden, not removed, so a demo already watched does not start over. */}
      {!folder && ready && (
        <div hidden={query.trim() !== '' || format !== 'all'}>
          <HomeTutorials onSeeAll={() => onNavigate('help', 'push')} />
        </div>
      )}
    </main>
  );
};

const FolderTitle: React.FC<{ folder: DocumentFolder; library: Library; renaming: boolean; onDone: () => void }> = ({ folder, library, renaming, onDone }) => {
  const [error, setError] = useState<string | null>(null);
  if (!renaming)
    return (
      <h1 className="title-hand" title={folder.name}>
        {folder.name}
      </h1>
    );
  return (
    <>
      <InlineName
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
      {error && (
        <p id="folder-name-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
};

const VIEWS = [
  { id: 'shelf', icon: Books, label: 'Shelf view' },
  { id: 'list', icon: List, label: 'List view' }
] as const;

const ViewSwitch: React.FC<{ view: Library['view']; onChange: Library['setView'] }> = ({ view, onChange }) => (
  <span
    className="case-view"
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
