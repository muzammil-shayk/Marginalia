/** The library as a list: the same books as the shelf, with their folder, marks and progress. */

import React, { useLayoutEffect, useRef } from 'react';
import { Folder, MoreHorizontal } from '../icons';
import type { UserSettings } from '../../types';
import type { Library } from '../../hooks/useLibrary';
import type { StoredDocumentMeta } from '../../utils/documentStorage';
import { plural } from '../../utils/plural';
import { clothVars, spineLook } from '../shelf/shelfLook';
import { ThemeFlag } from '../ui/ThemeFlag';

export const LibraryTable: React.FC<{
  docs: StoredDocumentMeta[];
  settings: UserSettings;
  library: Library;
  onOpen: (doc: StoredDocumentMeta) => void;
  /** Opens a book's folder; absent inside one, where the column would say the same thing on every row. */
  onOpenFolder?: (id: string) => void;
}> = ({ docs, settings, library, onOpen, onOpenFolder }) => {
  const folders = new Map(library.folders.map((f) => [f.id, f]));
  const { overlay, setOverlay } = library;
  const year = new Date().getFullYear();
  const day = (iso: string) => {
    const at = new Date(iso);
    return at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(at.getFullYear() !== year && { year: '2-digit' }) });
  };

  // A focused row that leaves the list (its book deleted, or moved out of this folder) hands focus to
  // the row that took its place.
  const body = useRef<HTMLTableSectionElement>(null);
  const inHand = useRef<string | null>(null);
  const order = useRef(docs);
  useLayoutEffect(() => {
    const at = order.current.findIndex((d) => d.id === inHand.current);
    order.current = docs;
    if (at < 0 || document.activeElement !== document.body || docs.some((d) => d.id === inHand.current)) return;
    body.current?.rows[Math.min(at, docs.length - 1)]?.querySelector<HTMLElement>('.c-actions button')?.focus();
  }, [docs]);

  return (
    <table className="lib-table">
      <thead>
        <tr>
          <th className="c-title">Title</th>
          {onOpenFolder && <th className="c-folder">Folder</th>}
          <th className="c-marks">Marks</th>
          <th className="c-progress">Progress</th>
          <th className="c-date">Changed</th>
          <th className="c-actions">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody ref={body}>
        {docs.map((d) => {
          const folder = d.folderId ? folders.get(d.folderId) : undefined;
          const percent = d.progressPercent == null ? null : Math.round(d.progressPercent);
          const open = Boolean(overlay && 'anchor' in overlay && overlay.docId === d.id);
          return (
            <tr key={d.id} onFocus={() => (inHand.current = d.id)}>
              <td className="c-title">
                <div className="lib-title">
                  <i aria-hidden="true" style={clothVars(spineLook(d))} />
                  <span>
                    <button type="button" title={d.title} onClick={() => onOpen(d)}>
                      {d.title}
                    </button>
                    <small>
                      {d.format} · {plural(d.wordCount, 'word')}
                    </small>
                  </span>
                </div>
              </td>
              {onOpenFolder && (
                <td className="c-folder">
                  {folder && (
                    <button type="button" className="lib-folder" data-opens={folder.id} title={folder.name} onClick={() => onOpenFolder(folder.id)}>
                      <Folder />
                      <span>{folder.name}</span>
                    </button>
                  )}
                </td>
              )}
              <td className="c-marks">
                {d.annotationCount > 0 ? d.annotationCount.toLocaleString() : <span className="hint">None</span>}
                <span className="lib-flags">
                  {settings.activeThemes
                    .map((t, i) => d.themeCounts?.[t.id] > 0 && <ThemeFlag key={t.id} color={t.color} cut={i} />)
                    .filter(Boolean)
                    .slice(0, 4)}
                </span>
              </td>
              <td className="c-progress">
                {percent === null ? (
                  <span className="hint">Not started</span>
                ) : (
                  <span className="lib-progress">
                    <span className="meter" aria-hidden="true">
                      <i style={{ width: `${percent}%` }} />
                    </span>
                    {percent}%
                  </span>
                )}
              </td>
              <td className="c-date">{day(d.updatedAt)}</td>
              <td className="c-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Actions for ${d.title}`}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  data-open={open || undefined}
                  onClick={(e) => setOverlay(open ? null : { kind: 'bookMenu', docId: d.id, anchor: { el: e.currentTarget } })}
                >
                  <MoreHorizontal />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
