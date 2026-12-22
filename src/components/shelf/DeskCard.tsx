/**
 * The note on the desk beside an open book: its title (renamed in place), what it is, Read and the
 * other things to do with it, and its tabs. Every book gets the same fixed height.
 */

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Folder, Pencil, Trash2 } from '../icons';
import type { AnnotationFocus } from '../../types';
import type { Annotation } from '../pdf/annotationModel';
import { type StoredDocumentMeta } from '../../utils/documentStorage';
import { plural } from '../../utils/plural';
import { HoverTooltip } from '../HoverTooltip';
import { InlineName } from '../ui/InlineName';
import { DeskList, type BookTabs } from './DeskTabs';
import { formatBytes, progressLabel } from './shelfLook';

export const DeskCard: React.FC<{
  doc: StoredDocumentMeta;
  tabs: BookTabs;
  /** The folder the book is in, if any. */
  folderName?: string;
  folderMenuOpen: boolean;
  canStep: boolean;
  readRef: React.Ref<HTMLButtonElement>;
  onOpen: () => void;
  /** Opens the book at one of its marks. */
  onOpenMark: (mark: Annotation) => void;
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

  return (
    <div className="desk-note" onKeyDown={(e) => e.key === 'Escape' && p.onShelve()}>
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
        <HoverTooltip label="Rename">
          <button type="button" className="icon-btn" aria-label="Rename" onClick={() => setRenaming(true)}>
            <Pencil />
          </button>
        </HoverTooltip>
        <HoverTooltip label="Delete">
          <button type="button" className="icon-btn" aria-label="Delete" onClick={p.onDelete}>
            <Trash2 />
          </button>
        </HoverTooltip>
      </div>

      <DeskList tabs={p.tabs} onOpen={p.onOpenMark} onOpenFocused={p.onOpenFocused} />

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
