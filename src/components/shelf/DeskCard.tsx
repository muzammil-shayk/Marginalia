/**
 * The note on the desk beside an open book: its title (renamed in place), what it is, Read and the
 * other things to do with it, and its marks by theme. Every book gets the same fixed height.
 */

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Folder } from '../icons';
import type { AnnotationFocus } from '../../types';
import { type StoredDocumentMeta } from '../../utils/documentStorage';
import { plural } from '../../utils/plural';
import { InlineName } from '../ui/InlineName';
import { ThemeFlag } from '../ui/ThemeFlag';
import { formatBytes, progressLabel } from './shelfLook';

export const DeskCard: React.FC<{
  doc: StoredDocumentMeta;
  themes: { id: string; name: string; color: string }[];
  terminologyColor: string;
  /** The folder the book is in, if any. */
  folderName?: string;
  folderMenuOpen: boolean;
  canStep: boolean;
  readRef: React.Ref<HTMLButtonElement>;
  onOpen: () => void;
  /** Opens the book stepping through the marks of one theme. */
  onOpenFocused: (focus: AnnotationFocus) => void;
  onFolderMenu: (button: HTMLElement) => void;
  onRename: (title: string) => Promise<boolean>;
  onDelete: () => void;
  onPrev: () => void;
  onNext: () => void;
  onShelve: () => void;
}> = (p) => {
  const { doc } = p;
  const [renaming, setRenaming] = useState(false);
  const added = new Date(doc.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const meta = [
    doc.format,
    progressLabel(doc),
    plural(doc.wordCount, 'word'),
    doc.originalBytes > 0 && formatBytes(doc.originalBytes),
    `added ${added}`
  ]
    .filter(Boolean)
    .join(' · ');
  const rows = p.themes.flatMap((t, i) => (doc.themeCounts?.[t.id] ? [{ ...t, cut: i, count: doc.themeCounts[t.id] }] : []));

  return (
    <div onKeyDown={(e) => e.key === 'Escape' && p.onShelve()}>
      <div className="desk-title title-hand">
        {renaming ? (
          <InlineName value={doc.title} label="New title" maxLength={300} onSave={p.onRename} onDone={() => setRenaming(false)} />
        ) : (
          <h3 title={doc.title}>{doc.title}</h3>
        )}
      </div>
      <p className="desk-meta" title={meta}>
        {meta}
      </p>

      <div className="desk-actions">
        <button ref={p.readRef} type="button" className="btn primary" onClick={p.onOpen}>
          Read
        </button>
        <button
          type="button"
          className="btn"
          aria-haspopup="menu"
          aria-expanded={p.folderMenuOpen}
          aria-label={p.folderName ? `In ${p.folderName}. Move to another folder` : undefined}
          title={p.folderName}
          data-open={p.folderMenuOpen || undefined}
          onClick={(e) => p.onFolderMenu(e.currentTarget)}
        >
          <Folder />
          <span>{p.folderName ?? 'Add to folder'}</span>
        </button>
        <button type="button" className="btn plain" onClick={() => setRenaming(true)}>
          Rename
        </button>
        <button type="button" className="btn plain" onClick={p.onDelete}>
          Delete
        </button>
      </div>

      <h4 className="desk-marks-head">{doc.annotationCount > 0 ? plural(doc.annotationCount, 'mark') : 'Marks'}</h4>
      <div className="desk-marks">
        {rows.map((t) => (
          <button
            key={t.id}
            type="button"
            className="desk-mark"
            title={`Read, stepping through ${t.name}`}
            onClick={() => p.onOpenFocused({ kind: 'theme', themeId: t.id, label: t.name, color: t.color })}
          >
            <ThemeFlag color={t.color} cut={t.cut} />
            <span>{t.name}</span>
            <span>{t.count.toLocaleString()}</span>
          </button>
        ))}
        {doc.terminologyCount > 0 && (
          <button
            type="button"
            className="desk-mark"
            title="Read, stepping through Terminology"
            onClick={() => p.onOpenFocused({ kind: 'terminology', label: 'Terminology', color: p.terminologyColor })}
          >
            <ThemeFlag color={p.terminologyColor} cut="term" />
            <span>Terminology</span>
            <span>{doc.terminologyCount.toLocaleString()}</span>
          </button>
        )}
        {doc.annotationCount === 0 ? (
          <p className="desk-empty">No marks yet. Open it to start annotating.</p>
        ) : (
          rows.length === 0 && !doc.terminologyCount && <p className="desk-empty">None of its marks is under a theme yet.</p>
        )}
      </div>

      <div className="desk-foot">
        <button type="button" className="btn plain" data-step="prev" disabled={!p.canStep} onClick={p.onPrev}>
          <ChevronLeft />
          Previous
        </button>
        <button type="button" className="btn plain" data-step="next" disabled={!p.canStep} onClick={p.onNext}>
          Next
          <ChevronRight />
        </button>
        <button type="button" className="btn plain" onClick={p.onShelve}>
          Shelve it
        </button>
      </div>
    </div>
  );
};
