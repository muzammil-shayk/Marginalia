/**
 * Search across the whole library: documents, and every mark inside them.
 *
 * Server-backed, because the browser holds only metadata — document bodies and annotations live
 * on disk. A search done here in the renderer could only ever cover whatever happened to be open,
 * which is exactly what the old version did.
 *
 * A mark is a better answer than a word, so marks come first. Opening one takes the reader to
 * that passage rather than to page one of the book it is in.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Search, X, FileText, Loader2 } from './icons';
import { Dialog } from './ui/Dialog';
import { ThemeFlag } from './ui/ThemeFlag';
import { plural } from '../utils/plural';
import { AnnotationFocus, Screen, TransitionType } from '../types';
import {
  searchLibrary,
  listStoredDocuments,
  type SearchHit,
  type StoredDocumentMeta
} from '../utils/documentStorage';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens a stored document, optionally stepping straight to a kind of mark inside it. */
  onOpenStoredDocument?: (meta: StoredDocumentMeta, focus?: AnnotationFocus) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  onOpenStoredDocument
}) => {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [library, setLibrary] = useState<StoredDocumentMeta[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setHits([]);
    void listStoredDocuments().then(setLibrary);
  }, [isOpen]);

  // Debounced: the search reads every document on disk, so it should not run per keystroke.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const found = await searchLibrary(q);
      if (cancelled) return;
      setHits(found);
      setSearching(false);
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const grouped = useMemo(
    () => ({
      marks: hits.filter((h) => h.kind === 'mark').slice(0, 40),
      documents: hits.filter((h) => h.kind === 'document').slice(0, 20)
    }),
    [hits]
  );

  const open = (hit: SearchHit) => {
    const meta = library.find((d) => d.id === hit.id);
    if (!meta) return;
    onClose();
    // A mark hit opens the book already stepping through marks of its kind, so the passage that
    // matched is the first thing on screen.
    const focus: AnnotationFocus | undefined =
      hit.kind !== 'mark'
        ? undefined
        : hit.isTerminology
          ? { kind: 'terminology', label: 'Terminology', color: hit.themeColor ?? '#7c7c79' }
          : hit.themeId
            ? {
                kind: 'theme',
                themeId: hit.themeId,
                label: hit.themeName ?? 'Theme',
                color: hit.themeColor ?? '#7c7c79'
              }
            : undefined;
    onOpenStoredDocument?.(meta, focus);
  };

  if (!isOpen) return null;

  return (
    <Dialog
      title="Search My Collections"
      onClose={onClose}
      className="wide sheet"
      header={
        <div className="sheet-head items-center">
          <div className="search-field">
            <Search />
            <input
              data-autofocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search everything"
              placeholder="Search marks, themes, terminology and text…"
              className="field"
            />
          </div>
          {searching && <Loader2 className="w-4 h-4 animate-spin text-[var(--muted)] shrink-0" />}
          <button type="button" onClick={onClose} aria-label="Close search" className="icon-btn">
            <X />
          </button>
        </div>
      }
    >
      <div className="sheet-body results !px-2 !py-2">
        <p role="status" className="sr-only">
          {query.trim().length >= 2 && !searching ? plural(grouped.marks.length + grouped.documents.length, 'result') : ''}
        </p>
        {query.trim().length < 2 ? (
          <p className="px-3 py-5 text-[var(--muted)]">
            Type to search everything on this computer — the words you highlighted, your notes, a theme's name, terminology, and the
            full text of every book.
          </p>
        ) : !searching && hits.length === 0 ? (
          <p className="px-3 py-5 text-[var(--muted)] [overflow-wrap:anywhere]">Nothing matches “{query.trim()}”.</p>
        ) : (
          <>
            {grouped.marks.length > 0 && (
              <section>
                <h3 className="pop-head">Marks · {grouped.marks.length}</h3>
                {grouped.marks.map((hit) => (
                  <button key={`${hit.id}-${hit.annotationId}`} type="button" onClick={() => open(hit)} className="pop-row">
                    <ThemeFlag color={hit.themeColor ?? '#7c7c79'} cut={hit.isTerminology ? 'term' : 0} />
                    <span>
                      <span className="block line-clamp-2 [overflow-wrap:anywhere]">{hit.snippet}</span>
                      <span className="block text-[12px] text-[var(--muted)] truncate">
                        {hit.title}
                        {hit.page ? ` · page ${hit.page}` : ''}
                        {hit.isTerminology ? ' · Terminology' : hit.themeName ? ` · ${hit.themeName}` : ''}
                      </span>
                    </span>
                  </button>
                ))}
              </section>
            )}

            {grouped.documents.length > 0 && (
              <section>
                <h3 className="pop-head">In the text · {grouped.documents.length}</h3>
                {grouped.documents.map((hit) => (
                  <button key={hit.id} type="button" onClick={() => open(hit)} className="pop-row">
                    <FileText />
                    <span>
                      <span className="block font-semibold truncate">{hit.title}</span>
                      <span className="block text-[12px] text-[var(--muted)] line-clamp-2 [overflow-wrap:anywhere]">{hit.snippet}</span>
                    </span>
                    <small>{hit.matches}</small>
                  </button>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
};
