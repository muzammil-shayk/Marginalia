/**
 * The open page under the shelf: the book opened last, the passage marked in it last, how far it has got,
 * and the way back in. Everything on it is the reader's own; a book with no marks shows its title instead.
 */

import React, { useEffect, useState } from 'react';
import { isAnnotatableFormat } from '../../utils/annotatableFormats';
import { fetchReadingState, type StoredDocumentMeta } from '../../utils/documentStorage';
import { readLastWords, type LastWords } from '../../utils/lastWords';

export const WhereYouStopped: React.FC<{
  /** The stored book; null for text that was never saved, which has a title and nothing else. */
  doc: StoredDocumentMeta | null;
  /** Null when nothing has been opened yet. */
  title: string | null;
  /** Beside the list: only the title, the place and the button. */
  short?: boolean;
  onResume: () => void;
}> = ({ doc, title, short, onResume }) => {
  const [read, setRead] = useState<{ id: string; page: number | null; words: LastWords } | null>(null);
  const id = doc?.id;
  const paged = Boolean(doc && isAnnotatableFormat(doc.format) && doc.originalBytes > 0);
  const marked = !short && Boolean(doc?.annotationCount);
  useEffect(() => {
    if (!id) return;
    const stop = new AbortController();
    void Promise.all([paged ? fetchReadingState(id) : null, marked ? readLastWords(id, stop.signal) : null]).then(([state, words]) => {
      if (!stop.signal.aborted) setRead({ id, page: state?.page ?? null, words: words ?? {} });
    });
    return () => stop.abort();
  }, [id, paged, marked]);

  const mine = read && read.id === id ? read : null;
  const { note, highlight } = mine?.words ?? {};
  const percent = doc?.progressPercent == null ? null : Math.round(doc.progressPercent);
  const where = [mine?.page && `page ${mine.page}`, percent !== null && `${percent}% read`].filter(Boolean).join(', ');
  const place = where.charAt(0).toUpperCase() + where.slice(1);
  /** Its marks are still being read (a few ms): nothing is said in their place that would be taken back. */
  const waiting = marked && !mine;

  const meter = percent !== null && (
    <span className="meter" aria-hidden="true">
      <i style={{ width: `${Math.max(1, percent)}%` }} />
    </span>
  );
  const keep = (
    <button type="button" className="btn primary" onClick={onResume}>
      Keep reading
    </button>
  );

  if (short)
    return title === null ? null : (
      <section className="stopped-short" aria-labelledby="stopped-title">
        <h2 id="stopped-title" className="title-hand">
          Where you stopped
        </h2>
        <p title={title}>{title}</p>
        {place && <small>{place}</small>}
        {meter}
        {keep}
      </section>
    );

  return (
    <section className="stopped" aria-labelledby="stopped-title" data-waiting={waiting || undefined}>
      <div className="stopped-left">
        <h2 id="stopped-title" className="title-hand">
          Where you stopped
        </h2>
        {note && <p className="hand">{note}</p>}
      </div>
      {title === null ? (
        <div className="stopped-right">
          <p className="passage">Take a book off the shelf and it opens on this page.</p>
          <p className="meta">Once you have read in one, this page keeps your place.</p>
        </div>
      ) : (
        <div className="stopped-right">
          {highlight ? (
            <blockquote className="passage">
              <mark>{highlight}</mark>
            </blockquote>
          ) : (
            <p className="stopped-book" title={title}>
              {title}
            </p>
          )}
          <div className="stopped-acts">
            {keep}
            <div className="meta">
              {highlight && <b title={title}>{title}</b>}
              {place && <span>{place}</span>}
              {meter}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
