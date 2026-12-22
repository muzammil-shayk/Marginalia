/** The slim row over the shelf: the book opened last, how far it has got, and Resume. */

import React, { useEffect, useState } from 'react';
import { isAnnotatableFormat } from '../../utils/annotatableFormats';
import { fetchReadingState, type StoredDocumentMeta } from '../../utils/documentStorage';
import { clothVars, monogram, spineLook } from '../shelf/shelfLook';

export const ContinueReading: React.FC<{
  /** The stored book; `null` for text that was never saved, which has a title and nothing else. */
  doc: StoredDocumentMeta | null;
  title: string;
  onResume: () => void;
}> = ({ doc, title, onResume }) => {
  const [page, setPage] = useState<number | null>(null);
  const paged = doc && isAnnotatableFormat(doc.format) && doc.originalBytes > 0 ? doc.id : null;
  useEffect(() => {
    setPage(null);
    if (!paged) return;
    let cancelled = false;
    void fetchReadingState(paged).then((state) => !cancelled && setPage(state?.page ?? null));
    return () => {
      cancelled = true;
    };
  }, [paged]);

  const percent = doc?.progressPercent == null ? null : Math.round(doc.progressPercent);
  const where = [page && `Page ${page}`, percent !== null && `${percent}% read`].filter(Boolean).join(' · ');

  return (
    <section className="continue" aria-label="Continue reading">
      <span aria-hidden="true" className="mini-cover" style={clothVars(spineLook({ id: doc?.id ?? title, wordCount: 0 }))}>
        <span className="shelf-spine-badge">{monogram(title)}</span>
      </span>
      <div className="continue-text">
        <h2>Continue reading</h2>
        <button type="button" className="title-hand" title={title} onClick={onResume}>
          {title}
        </button>
      </div>
      {where && (
        <div className="continue-where">
          {where}
          {percent !== null && (
            <span className="meter" aria-hidden="true">
              <i style={{ width: `${Math.max(2, percent)}%` }} />
            </span>
          )}
        </div>
      )}
      <button type="button" className="btn" onClick={onResume}>
        Resume<span className="sr-only"> Reading</span>
      </button>
    </section>
  );
};
